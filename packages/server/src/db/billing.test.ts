import { describe, expect, it } from 'vitest';
import type { D1PreparedStatement } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from '../test-env';
import {
  addTopupCredit,
  applyPlanSync,
  drawBalance,
  findUserIdByStripeCustomer,
  getBillingState,
  isEventProcessed,
  recordBillingAudit,
  upsertStripeCustomer
} from './billing';

describe('db/billing', () => {
  it('upsertStripeCustomer inserts then overwrites the customer id', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill1@x.test', 'password123', 'Bill');
    await upsertStripeCustomer(db, uid, 'cus_1');
    let state = await getBillingState(db, uid);
    expect(state).toMatchObject({ userId: uid, stripeCustomerId: 'cus_1', plan: 'free', balanceMicros: 0 });
    await expect(findUserIdByStripeCustomer(db, 'cus_1')).resolves.toBe(uid);
    await upsertStripeCustomer(db, uid, 'cus_2');
    state = await getBillingState(db, uid);
    expect(state?.stripeCustomerId).toBe('cus_2');
    expect(await findUserIdByStripeCustomer(db, 'cus_1')).toBeNull();
    expect(await findUserIdByStripeCustomer(db, 'cus_2')).toBe(uid);
  });

  it('applyPlanSync writes billing_state and user.plan together', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill2@x.test', 'password123', 'Bill');
    await applyPlanSync(db, uid, 'pro', 'sub_123');
    const state = await getBillingState(db, uid);
    expect(state).toMatchObject({ userId: uid, plan: 'pro', stripeSubscriptionId: 'sub_123' });
    const user = (await db.prepare('SELECT plan FROM user WHERE id = ?').bind(uid).first()) as { plan: string };
    expect(user.plan).toBe('pro');
  });

  it('applyPlanSync preserves balance and customer and clears the subscription on downgrade', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill3@x.test', 'password123', 'Bill');
    await upsertStripeCustomer(db, uid, 'cus_9');
    expect(await addTopupCredit(db, uid, 5000000, 'cs_topup_1')).toBe(true);
    await applyPlanSync(db, uid, 'pro', 'sub_9');
    await applyPlanSync(db, uid, 'free', null);
    const state = await getBillingState(db, uid);
    expect(state).toMatchObject({
      plan: 'free',
      stripeSubscriptionId: null,
      stripeCustomerId: 'cus_9',
      balanceMicros: 5000000
    });
  });

  it('addTopupCredit writes the payment intent as the purchase row source_key', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill-source@x.test', 'password123', 'Bill');
    expect(await addTopupCredit(db, uid, 10_000_000, 'cs_source', 'pi_source')).toBe(true);
    expect(await addTopupCredit(db, uid, 10_000_000, 'cs_source', 'pi_other')).toBe(false);
    const rows = (await db.prepare("SELECT reference, source_key FROM accounting_credit_journal WHERE owner_id = ? AND kind = 'purchase'").bind(uid).all()) as {
      results: Array<{ reference: string; source_key: string | null }>;
    };
    expect(rows.results).toEqual([{ reference: 'cs_source', source_key: 'pi_source' }]);
  });

  it('addTopupCredit credits once per session and accumulates across sessions', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill4@x.test', 'password123', 'Bill');
    expect(await addTopupCredit(db, uid, 1000000, 'cs_1')).toBe(true);
    expect(await addTopupCredit(db, uid, 1000000, 'cs_1')).toBe(false);
    expect(await addTopupCredit(db, uid, 2000000, 'cs_2')).toBe(true);
    const state = await getBillingState(db, uid);
    expect(state?.balanceMicros).toBe(3000000);
    const topups = (await db.prepare('SELECT stripe_session_id, micros FROM billing_topups WHERE user_id = ? ORDER BY created_at').bind(uid).all()) as {
      results: Array<{ stripe_session_id: string; micros: number }>;
    };
    expect(topups.results).toEqual([
      { stripe_session_id: 'cs_1', micros: 1000000 },
      { stripe_session_id: 'cs_2', micros: 2000000 }
    ]);
    const journal = (await db.prepare("SELECT reference, available_delta_micros FROM accounting_credit_journal WHERE owner_id = ? AND kind = 'purchase' ORDER BY reference").bind(uid).all()) as {
      results: Array<{ reference: string; available_delta_micros: number }>;
    };
    expect(journal.results).toEqual([
      { reference: 'cs_1', available_delta_micros: 1000000 },
      { reference: 'cs_2', available_delta_micros: 2000000 }
    ]);
  });

  it('rolls back the ledger insert when the credit fails, so a retried topup credits exactly once', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill6@x.test', 'password123', 'Bill');
    const failingBatch = {
      prepare: (sql: string) => db.prepare(sql),
      batch: (statements: D1PreparedStatement[]) =>
        db.batch([statements[0], db.prepare('UPDATE billing_topups SET missing_column = 1 WHERE id = ?').bind('nope')])
    } as unknown as Awaited<ReturnType<typeof createTestD1>>;
    await expect(addTopupCredit(failingBatch, uid, 5_000_000, 'cs_retry')).rejects.toThrow();
    const before = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number } | null;
    expect(before).toBeNull();
    const ledgerBefore = (await db.prepare("SELECT COUNT(*) AS c FROM billing_topups WHERE stripe_session_id = 'cs_retry'").bind().first()) as { c: number };
    expect(Number(ledgerBefore.c)).toBe(0);
    expect(await addTopupCredit(db, uid, 5_000_000, 'cs_retry')).toBe(true);
    expect(await addTopupCredit(db, uid, 5_000_000, 'cs_retry')).toBe(false);
    const after = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(after.balance_micros)).toBe(5_000_000);
    const ledgerAfter = (await db.prepare("SELECT COUNT(*) AS c FROM billing_topups WHERE stripe_session_id = 'cs_retry'").bind().first()) as { c: number };
    expect(Number(ledgerAfter.c)).toBe(1);
  });

  it('drawBalance deducts when the balance covers the amount', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'draw1@x.test', 'password123', 'Draw');
    await addTopupCredit(db, uid, 50_000, 'cs_draw1');
    expect(await drawBalance(db, uid, 20_000, 'ai:sub_1')).toBe(true);
    const state = await getBillingState(db, uid);
    expect(state?.balanceMicros).toBe(30_000);
    const journal = (await db.prepare("SELECT kind, reference, available_delta_micros FROM accounting_credit_journal WHERE owner_id = ? AND kind = 'consumption'").bind(uid).all()) as {
      results: Array<{ kind: string; reference: string; available_delta_micros: number }>;
    };
    expect(journal.results).toEqual([{ kind: 'consumption', reference: 'ai:sub_1', available_delta_micros: -20_000 }]);
  });

  it('drawBalance refuses an amount above the balance and leaves it untouched', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'draw2@x.test', 'password123', 'Draw');
    await addTopupCredit(db, uid, 5_000, 'cs_draw2');
    expect(await drawBalance(db, uid, 6_000, 'ai:sub_2')).toBe(false);
    const state = await getBillingState(db, uid);
    expect(state?.balanceMicros).toBe(5_000);
    const journal = (await db.prepare("SELECT COUNT(*) AS c FROM accounting_credit_journal WHERE owner_id = ? AND kind = 'consumption'").bind(uid).first()) as { c: number };
    expect(Number(journal.c)).toBe(0);
  });

  it('drawBalance succeeds at the exact balance and leaves zero', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'draw3@x.test', 'password123', 'Draw');
    await addTopupCredit(db, uid, 5_000, 'cs_draw3');
    expect(await drawBalance(db, uid, 5_000, 'ai:sub_3')).toBe(true);
    const state = await getBillingState(db, uid);
    expect(state?.balanceMicros).toBe(0);
    expect(await drawBalance(db, uid, 1, 'ai:sub_4')).toBe(false);
  });

  it('drawBalance fails for a user without a billing_state row', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'draw4@x.test', 'password123', 'Draw');
    expect(await drawBalance(db, uid, 1, 'ai:sub_5')).toBe(false);
  });

  it('drawBalance and addTopupCredit reject invalid amounts and empty references', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'draw5@x.test', 'password123', 'Draw');
    await addTopupCredit(db, uid, 5_000, 'cs_draw5');
    await expect(drawBalance(db, uid, 0, 'ai:sub_6')).rejects.toThrow('Invalid purchased-credit consumption');
    await expect(drawBalance(db, uid, 1.5, 'ai:sub_6')).rejects.toThrow('Invalid purchased-credit consumption');
    await expect(drawBalance(db, uid, 1, '')).rejects.toThrow('Invalid purchased-credit consumption');
    await expect(addTopupCredit(db, uid, -1, 'cs_bad')).rejects.toThrow('Invalid purchased-credit topup');
    await expect(addTopupCredit(db, uid, 1, '')).rejects.toThrow('Invalid purchased-credit topup');
    expect((await getBillingState(db, uid))?.balanceMicros).toBe(5_000);
  });

  it('recordBillingAudit stores JSON and isEventProcessed matches recorded event ids', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'bill5@x.test', 'password123', 'Bill');
    await recordBillingAudit(db, uid, 'stripe.event', { eventId: 'evt_abc', type: 'checkout.session.completed' });
    await recordBillingAudit(db, null, 'stripe.event', { eventId: 'evt_def', type: 'unknown.thing', outcome: 'ignored' });
    await recordBillingAudit(db, uid, 'stripe.topup', { note: 'other action with evt_abc mentioned' });
    expect(await isEventProcessed(db, 'evt_abc')).toBe(true);
    expect(await isEventProcessed(db, 'evt_def')).toBe(true);
    expect(await isEventProcessed(db, 'evt_ghi')).toBe(false);
    expect(await isEventProcessed(db, 'evt_ab')).toBe(false);
    const rows = (await db.prepare("SELECT user_id, action, payload_json FROM billing_audit WHERE action = 'stripe.event' ORDER BY payload_json").bind().all()) as {
      results: Array<{ user_id: string | null; action: string; payload_json: string }>;
    };
    expect(rows.results).toHaveLength(2);
    expect(rows.results[1]).toMatchObject({ user_id: null, action: 'stripe.event' });
    expect(JSON.parse(rows.results[1].payload_json)).toEqual({ eventId: 'evt_def', type: 'unknown.thing', outcome: 'ignored' });
  });
});
