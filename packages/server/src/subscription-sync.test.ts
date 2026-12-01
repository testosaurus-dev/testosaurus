import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { AccountAccessError, setInternalAccess } from './db/account-access';
import { upsertStripeCustomer } from './db/billing';
import { markSubscriptionChecked, startSubscription, updateSubscription } from './db/subscriptions';
import { loadStripeFixture } from './fixtures/stripe-fixtures';
import {
  SUBSCRIPTION_FORGET_AFTER_MS,
  checkoutGrantsPro,
  managedPlan,
  planForSubscriptionStatus,
  readStripeSubscription,
  reconcileSubscriptions,
  subscriptionEnded,
  subscriptionSnapshot
} from './subscription-sync';
import type { Env } from './types';

const NOW = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LONG_AGO = new Date(NOW.getTime() - 25 * HOUR).toISOString();
const FIXTURE = loadStripeFixture('subscriptionActive');
const FIXTURE_PERIOD_END = new Date(1798785800 * 1000).toISOString();
const FIXTURE_PRICE = 'price_1Ug4spAohu96XBgtFQaJaLQE';

type FixtureObject = Record<string, any>;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function operatorEnv(db: D1Database | undefined, overrides: Record<string, unknown> = {}): { env: Env; send: ReturnType<typeof vi.fn> } {
  const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
  return { env: { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', ...overrides } as unknown as Env, send };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function subscriptionBody(id: string, status: string): FixtureObject {
  return { ...loadStripeFixture('subscriptionActive'), id, status };
}

function stubStripe(reply: (id: string) => string | number | Promise<string | number>): string[] {
  const requested: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    requested.push(id);
    const outcome = await reply(id);
    if (typeof outcome === 'number') return jsonResponse({ error: { message: 'stripe said no' } }, outcome);
    return jsonResponse(subscriptionBody(id, outcome));
  }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return requested;
}

interface SeedOptions {
  checkedAt?: string | null;
  status?: string | null;
}

async function seedHeld(db: D1Database, name: string, subscriptionId: string, options: SeedOptions = {}): Promise<string> {
  const { checkedAt = LONG_AGO, status = 'active' } = options;
  const uid = await seedUser(db, `${name}@x.test`, 'password123', name);
  await upsertStripeCustomer(db, uid, `cus_${name}`);
  await startSubscription(db, uid, { subscriptionId, status: 'active', currentPeriodEnd: null });
  if (status !== 'active' && status !== null) {
    await updateSubscription(db, uid, subscriptionId, { plan: planForSubscriptionStatus(status), subscriptionId, status, currentPeriodEnd: null, missingSince: null }, null);
  }
  if (status === null) await db.prepare('UPDATE billing_state SET subscription_status = NULL WHERE user_id = ?').bind(uid).run();
  if (checkedAt !== null) await markSubscriptionChecked(db, uid, subscriptionId, checkedAt);
  return uid;
}

interface BillingFacts {
  plan: string;
  userPlan: string;
  subscriptionId: string | null;
  status: string | null;
  periodEnd: string | null;
  checkedAt: string | null;
  missingSince: string | null;
}

async function factsOf(db: D1Database, uid: string): Promise<BillingFacts> {
  const row = await db.prepare(
    `SELECT b.plan AS plan, u.plan AS userPlan, b.stripe_subscription_id AS subscriptionId, b.subscription_status AS status,
            b.subscription_period_end AS periodEnd, b.subscription_checked_at AS checkedAt, b.subscription_missing_since AS missingSince
     FROM billing_state b JOIN user u ON u.id = b.user_id WHERE b.user_id = ?`
  ).bind(uid).first<BillingFacts>();
  if (!row) throw new Error('no billing row');
  return row;
}

async function reconcileAudits(db: D1Database): Promise<FixtureObject[]> {
  const rows = await db.prepare("SELECT user_id, payload_json FROM billing_audit WHERE action = 'stripe.reconcile' ORDER BY rowid").all<{ user_id: string; payload_json: string }>();
  return rows.results.map((row) => ({ userId: row.user_id, ...(JSON.parse(row.payload_json) as FixtureObject) }));
}

function mailOf(send: ReturnType<typeof vi.fn>, index = 0): { to: string; subject: string; text: string } {
  return send.mock.calls[index][0] as { to: string; subject: string; text: string };
}

describe('status mapping', () => {
  it.each([
    ['active', 'pro'],
    ['trialing', 'pro'],
    ['past_due', 'pro'],
    ['unpaid', 'free'],
    ['paused', 'free'],
    ['incomplete', 'free'],
    ['incomplete_expired', 'free'],
    ['canceled', 'free'],
    ['missing', 'free'],
    ['something_stripe_adds_later', 'free']
  ])('maps %s to %s', (status, plan) => {
    expect(planForSubscriptionStatus(status)).toBe(plan);
  });

  it('ends only canceled and incomplete_expired subscriptions', () => {
    expect(['canceled', 'incomplete_expired'].every(subscriptionEnded)).toBe(true);
    expect(['active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete', 'missing'].some(subscriptionEnded)).toBe(false);
  });

  it('grants Pro at checkout only for active and trialing', () => {
    expect(['active', 'trialing'].every(checkoutGrantsPro)).toBe(true);
    expect(['past_due', 'unpaid', 'paused', 'incomplete', 'incomplete_expired', 'canceled', 'missing'].some(checkoutGrantsPro)).toBe(false);
  });

  it('manages only the free and pro plans', () => {
    expect(managedPlan('free')).toBe(true);
    expect(managedPlan('pro')).toBe(true);
    expect(managedPlan('enterprise')).toBe(false);
    expect(managedPlan('')).toBe(false);
  });
});

describe('subscriptionSnapshot', () => {
  it('reads the real sandbox subscription: items carry the period end and the price', () => {
    expect(FIXTURE.current_period_end).toBeUndefined();
    expect(subscriptionSnapshot(loadStripeFixture('subscriptionActive'))).toEqual({
      id: 'sub_1UhkmcAohu96XBgto3T7QC73',
      status: 'active',
      currentPeriodEnd: FIXTURE_PERIOD_END,
      priceIds: [FIXTURE_PRICE]
    });
  });

  it('takes the earliest positive period end and every price across items', () => {
    const body = {
      id: 'sub_two',
      status: 'trialing',
      items: {
        data: [
          { current_period_end: 1800000000, price: { id: 'price_a' } },
          { current_period_end: 1799000000, price: { id: 'price_b' } },
          { current_period_end: 0, price: {} },
          { current_period_end: 1.5, price: { id: 7 } },
          { current_period_end: 'soon', price: null }
        ]
      }
    };
    expect(subscriptionSnapshot(body)).toEqual({ id: 'sub_two', status: 'trialing', currentPeriodEnd: new Date(1799000000 * 1000).toISOString(), priceIds: ['price_a', 'price_b'] });
  });

  it('has no period end and no prices when items are absent', () => {
    expect(subscriptionSnapshot({ id: 'sub_bare', status: 'active' })).toEqual({ id: 'sub_bare', status: 'active', currentPeriodEnd: null, priceIds: [] });
  });

  it.each([
    ['no id', { status: 'active' }],
    ['an empty id', { id: '', status: 'active' }],
    ['no status', { id: 'sub_x' }],
    ['a non-string status', { id: 'sub_x', status: 3 }]
  ])('returns null for %s', (_name, body) => {
    expect(subscriptionSnapshot(body)).toBeNull();
  });
});

describe('readStripeSubscription', () => {
  it('requests the encoded subscription id and parses the response', async () => {
    const requested = stubStripe(() => 'active');
    const snapshot = await readStripeSubscription(operatorEnv(undefined).env, 'sub_a/b');
    expect(requested).toEqual(['sub_a/b']);
    expect(snapshot).toMatchObject({ id: 'sub_a/b', status: 'active' });
  });

  it('returns null when Stripe answers 404', async () => {
    stubStripe(() => 404);
    expect(await readStripeSubscription(operatorEnv(undefined).env, 'sub_gone')).toBeNull();
  });

  it('lets other Stripe errors propagate', async () => {
    stubStripe(() => 500);
    await expect(readStripeSubscription(operatorEnv(undefined).env, 'sub_down')).rejects.toThrow('stripe request failed: 500');
  });

  it('throws when the body names a different subscription or has no status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(subscriptionBody('sub_other', 'active'))));
    await expect(readStripeSubscription(operatorEnv(undefined).env, 'sub_asked')).rejects.toThrow('Stripe returned an unreadable subscription');
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ id: 'sub_asked', livemode: false })));
    await expect(readStripeSubscription(operatorEnv(undefined).env, 'sub_asked')).rejects.toThrow('Stripe returned an unreadable subscription');
  });

  it('throws when the response belongs to the live environment', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ...subscriptionBody('sub_live', 'active'), livemode: true })));
    await expect(readStripeSubscription(operatorEnv(undefined).env, 'sub_live')).rejects.toThrow('different billing environment');
  });
});

describe('reconcileSubscriptions gating', () => {
  it('does nothing in beta mode', async () => {
    const requested = stubStripe(() => 'active');
    const { env, send } = operatorEnv(undefined, { BILLING_MODE: undefined });
    await expect(reconcileSubscriptions(env, NOW)).resolves.toBeNull();
    expect(requested).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('does nothing in live mode with a test key', async () => {
    const requested = stubStripe(() => 'active');
    const { env, send } = operatorEnv(undefined, { BILLING_MODE: 'live', STRIPE_SECRET_KEY: 'sk_test_123' });
    await expect(reconcileSubscriptions(env, NOW)).resolves.toBeNull();
    expect(requested).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('reconcileSubscriptions', () => {
  it('keeps an active Pro account, stores the period end and the check time, and stays quiet', async () => {
    const db = await createTestD1();
    const legacy = await seedHeld(db, 'legacy', 'sub_legacy', { status: null });
    const known = await seedHeld(db, 'known', 'sub_known');
    stubStripe(() => 'active');
    const { env, send } = operatorEnv(db);
    expect(await reconcileSubscriptions(env, NOW)).toEqual({ checked: 2, failures: [], changes: [] });
    for (const uid of [legacy, known]) {
      expect(await factsOf(db, uid)).toMatchObject({ plan: 'pro', userPlan: 'pro', status: 'active', periodEnd: FIXTURE_PERIOD_END, checkedAt: NOW.toISOString(), missingSince: null });
    }
    expect(send).not.toHaveBeenCalled();
    const audits = await reconcileAudits(db);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ userId: legacy, subscription: 'sub_legacy', previousStatus: null, status: 'active', outcome: 'status-changed' });
  });

  it('keeps Pro while a subscription is past due, audits the status and sends no email', async () => {
    const db = await createTestD1();
    const uid = await seedHeld(db, 'pastdue', 'sub_pd');
    stubStripe(() => 'past_due');
    const { env, send } = operatorEnv(db);
    expect((await reconcileSubscriptions(env, NOW))?.changes).toEqual([]);
    expect(await factsOf(db, uid)).toMatchObject({ plan: 'pro', userPlan: 'pro', subscriptionId: 'sub_pd', status: 'past_due' });
    expect(send).not.toHaveBeenCalled();
    expect(await reconcileAudits(db)).toMatchObject([{ userId: uid, previousStatus: 'active', status: 'past_due', fromPlan: 'pro', toPlan: 'pro', outcome: 'status-changed' }]);
  });

  it.each([
    ['unpaid', 'sub_keep'],
    ['paused', 'sub_keep'],
    ['incomplete', 'sub_keep'],
    ['canceled', null],
    ['incomplete_expired', null]
  ])('drops a Pro account to Free on %s, keeps the id %s and emails the operator', async (status, keptId) => {
    const db = await createTestD1();
    const uid = await seedHeld(db, 'dropped', 'sub_keep');
    stubStripe(() => status);
    const { env, send } = operatorEnv(db);
    const result = await reconcileSubscriptions(env, NOW);
    expect(result?.changes).toEqual([{ userId: uid, subscriptionId: 'sub_keep', fromPlan: 'pro', toPlan: 'free', status, forgotten: false }]);
    expect(await factsOf(db, uid)).toMatchObject({ plan: 'free', userPlan: 'free', subscriptionId: keptId, status, checkedAt: NOW.toISOString() });
    expect(send).toHaveBeenCalledTimes(1);
    expect(mailOf(send)).toMatchObject({ to: 'ops@x.test', subject: 'Stripe subscriptions reconciled' });
    expect(mailOf(send).text).toContain(`${uid}`);
    expect(mailOf(send).text).toContain('sub_keep');
    expect(mailOf(send).text).toContain('pro to free');
    expect(mailOf(send).text).toContain(status);
    expect(await reconcileAudits(db)).toMatchObject([{ userId: uid, fromPlan: 'pro', toPlan: 'free', status, outcome: 'plan-changed' }]);
  });

  it('restores Pro to a held unpaid account that Stripe now reports active, and lists it in the email', async () => {
    const db = await createTestD1();
    const uid = await seedHeld(db, 'recovered', 'sub_rec', { status: 'unpaid' });
    expect(await factsOf(db, uid)).toMatchObject({ plan: 'free', userPlan: 'free', subscriptionId: 'sub_rec' });
    stubStripe(() => 'active');
    const { env, send } = operatorEnv(db);
    const result = await reconcileSubscriptions(env, NOW);
    expect(result?.changes).toEqual([{ userId: uid, subscriptionId: 'sub_rec', fromPlan: 'free', toPlan: 'pro', status: 'active', forgotten: false }]);
    expect(await factsOf(db, uid)).toMatchObject({ plan: 'pro', userPlan: 'pro', subscriptionId: 'sub_rec', status: 'active' });
    expect(mailOf(send).text).toContain('free to pro');
  });

  it('sends one summary email with a line per changed account', async () => {
    const db = await createTestD1();
    const first = await seedHeld(db, 'first', 'sub_1');
    const second = await seedHeld(db, 'second', 'sub_2');
    await seedHeld(db, 'third', 'sub_3');
    stubStripe((id) => (id === 'sub_3' ? 'active' : 'canceled'));
    const { env, send } = operatorEnv(db);
    await reconcileSubscriptions(env, NOW);
    expect(send).toHaveBeenCalledTimes(1);
    const lines = mailOf(send).text.split('\n').filter((line) => line.includes('pro to free'));
    expect(lines).toHaveLength(2);
    expect(lines.some((line) => line.includes(first) && line.includes('sub_1'))).toBe(true);
    expect(lines.some((line) => line.includes(second) && line.includes('sub_2'))).toBe(true);
  });

  describe('a subscription Stripe does not know', () => {
    it('drops the account to Free, keeps the id and starts the missing clock; a recovery clears it', async () => {
      const db = await createTestD1();
      const uid = await seedHeld(db, 'missing', 'sub_missing');
      stubStripe(() => 404);
      const { env, send } = operatorEnv(db);
      const result = await reconcileSubscriptions(env, NOW);
      expect(result?.changes).toEqual([{ userId: uid, subscriptionId: 'sub_missing', fromPlan: 'pro', toPlan: 'free', status: 'missing', forgotten: false }]);
      expect(await factsOf(db, uid)).toMatchObject({ plan: 'free', userPlan: 'free', subscriptionId: 'sub_missing', status: 'missing', checkedAt: NOW.toISOString(), missingSince: NOW.toISOString() });
      expect(send).toHaveBeenCalledTimes(1);
      stubStripe(() => 'active');
      const later = new Date(NOW.getTime() + 21 * HOUR);
      await reconcileSubscriptions(env, later);
      expect(await factsOf(db, uid)).toMatchObject({ plan: 'pro', userPlan: 'pro', subscriptionId: 'sub_missing', status: 'active', missingSince: null, checkedAt: later.toISOString() });
    });

    it('keeps the original missing time while Stripe keeps answering 404 inside the 7 days', async () => {
      const db = await createTestD1();
      const uid = await seedHeld(db, 'still', 'sub_still');
      stubStripe(() => 404);
      const { env, send } = operatorEnv(db);
      await reconcileSubscriptions(env, NOW);
      await reconcileSubscriptions(env, new Date(NOW.getTime() + 3 * DAY));
      expect(await factsOf(db, uid)).toMatchObject({ plan: 'free', subscriptionId: 'sub_still', status: 'missing', missingSince: NOW.toISOString() });
      expect(send).toHaveBeenCalledTimes(1);
      expect(await reconcileAudits(db)).toHaveLength(1);
    });

    it('forgets the id after 7 days, stops reading it and no longer counts the account as paying', async () => {
      const db = await createTestD1();
      const uid = await seedHeld(db, 'forgotten', 'sub_forgot');
      const requested = stubStripe(() => 404);
      const { env, send } = operatorEnv(db);
      await reconcileSubscriptions(env, NOW);
      const refusal = await setInternalAccess(db, { ownerId: uid, operatorId: 'operator-1', reason: 'check paying', idempotencyKey: 'check-paying-1' }, NOW).then(() => null, (error: unknown) => error);
      expect(refusal).toBeInstanceOf(AccountAccessError);
      const eight = new Date(NOW.getTime() + SUBSCRIPTION_FORGET_AFTER_MS + DAY);
      const result = await reconcileSubscriptions(env, eight);
      expect(result?.changes).toEqual([{ userId: uid, subscriptionId: 'sub_forgot', fromPlan: 'free', toPlan: 'free', status: 'missing', forgotten: true }]);
      expect(await factsOf(db, uid)).toMatchObject({ plan: 'free', userPlan: 'free', subscriptionId: null, status: 'missing' });
      expect((await reconcileAudits(db)).map((audit) => audit.outcome)).toEqual(['plan-changed', 'subscription-forgotten']);
      expect(send).toHaveBeenCalledTimes(2);
      expect(mailOf(send, 1).text).toContain('subscription forgotten');
      const fetched = requested.length;
      await reconcileSubscriptions(env, new Date(eight.getTime() + 2 * DAY));
      expect(requested).toHaveLength(fetched);
      await expect(setInternalAccess(db, { ownerId: uid, operatorId: 'operator-1', reason: 'check paying', idempotencyKey: 'check-paying-2' }, eight)).resolves.toMatchObject({ internal: true });
    });
  });

  it('reads a fresh grant (no check time) before older due rows', async () => {
    const db = await createTestD1();
    await seedHeld(db, 'oldest', 'sub_old', { checkedAt: new Date(NOW.getTime() - 48 * HOUR).toISOString() });
    await seedHeld(db, 'fresh', 'sub_fresh', { checkedAt: null });
    const requested = stubStripe(() => 'active');
    const { env } = operatorEnv(db);
    await reconcileSubscriptions(env, NOW, 1);
    expect(requested).toEqual(['sub_fresh']);
  });

  it('pages through due rows over repeated runs and rereads them 21 hours later', async () => {
    const db = await createTestD1();
    await seedHeld(db, 'null-a', 'sub_a', { checkedAt: null });
    await seedHeld(db, 'null-b', 'sub_b', { checkedAt: null });
    await seedHeld(db, 'stale', 'sub_c');
    const requested = stubStripe(() => 'active');
    const { env } = operatorEnv(db);
    const runOne = await reconcileSubscriptions(env, NOW, 2);
    expect(runOne?.checked).toBe(2);
    expect(requested.slice().sort()).toEqual(['sub_a', 'sub_b']);
    requested.length = 0;
    expect((await reconcileSubscriptions(env, NOW, 2))?.checked).toBe(1);
    expect(requested).toEqual(['sub_c']);
    requested.length = 0;
    expect((await reconcileSubscriptions(env, NOW, 2))?.checked).toBe(0);
    expect(requested).toEqual([]);
    expect((await reconcileSubscriptions(env, new Date(NOW.getTime() + 21 * HOUR), 2))?.checked).toBe(2);
  });

  it('reads nothing, audits nothing and sends nothing on a second run the same day', async () => {
    const db = await createTestD1();
    await seedHeld(db, 'once', 'sub_once');
    const requested = stubStripe(() => 'canceled');
    const { env, send } = operatorEnv(db);
    await reconcileSubscriptions(env, NOW);
    const audits = (await reconcileAudits(db)).length;
    expect(requested).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await reconcileSubscriptions(env, new Date(NOW.getTime() + HOUR))).toEqual({ checked: 0, failures: [], changes: [] });
    expect(requested).toHaveLength(1);
    expect(await reconcileAudits(db)).toHaveLength(audits);
    expect(send).toHaveBeenCalledTimes(1);
  });

  describe('read failures', () => {
    it('stops after 3 failures, emails each one, throws when nothing could be read and leaves plans alone', async () => {
      const db = await createTestD1();
      const uids: string[] = [];
      for (let i = 1; i <= 5; i += 1) uids.push(await seedHeld(db, `down${i}`, `sub_down${i}`, { checkedAt: null }));
      const requested = stubStripe(() => 500);
      const { env, send } = operatorEnv(db);
      await expect(reconcileSubscriptions(env, NOW)).rejects.toThrow(/No subscription could be read/);
      expect(requested).toHaveLength(3);
      expect(send).toHaveBeenCalledTimes(1);
      const lines = mailOf(send).text.split('\n').filter((line) => line.includes('Could not read'));
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain('stripe request failed: 500');
      const facts = await Promise.all(uids.map((uid) => factsOf(db, uid)));
      expect(facts.every((fact) => fact.plan === 'pro' && fact.status === 'active')).toBe(true);
      expect(facts.filter((fact) => fact.checkedAt === NOW.toISOString())).toHaveLength(3);
      expect(facts.filter((fact) => fact.checkedAt === null)).toHaveLength(2);
    });

    it('reports one failure among successes without throwing, even when no plan changed', async () => {
      const db = await createTestD1();
      await seedHeld(db, 'fine', 'sub_fine');
      const broken = await seedHeld(db, 'broken', 'sub_broken');
      stubStripe((id) => (id === 'sub_broken' ? 500 : 'active'));
      const { env, send } = operatorEnv(db);
      const result = await reconcileSubscriptions(env, NOW);
      expect(result).toMatchObject({ checked: 1, changes: [], failures: [{ userId: broken, subscriptionId: 'sub_broken' }] });
      expect(send).toHaveBeenCalledTimes(1);
      expect(mailOf(send).text).toContain('sub_broken');
      expect(mailOf(send).text).toContain(broken);
      expect(await factsOf(db, broken)).toMatchObject({ plan: 'pro', checkedAt: NOW.toISOString() });
    });

    it('logs the failure without secrets', async () => {
      const db = await createTestD1();
      await seedHeld(db, 'logged', 'sub_logged');
      stubStripe(() => 500);
      const { env } = operatorEnv(db);
      await expect(reconcileSubscriptions(env, NOW)).rejects.toThrow();
      const logged = vi.mocked(console.error).mock.calls.map((call) => String(call[0]));
      expect(logged.some((line) => line.includes('billing.subscription_reconcile_read_failed') && line.includes('sub_logged'))).toBe(true);
      expect(logged.join('\n')).not.toContain('sk_test_123');
    });
  });

  it('does not overwrite a row that moved to another subscription while Stripe was read', async () => {
    const db = await createTestD1();
    const uid = await seedHeld(db, 'raced', 'sub_A');
    stubStripe(async (id) => {
      if (id === 'sub_A') await startSubscription(db, uid, { subscriptionId: 'sub_B', status: 'active', currentPeriodEnd: null });
      return 'canceled';
    });
    const { env, send } = operatorEnv(db);
    const result = await reconcileSubscriptions(env, NOW);
    expect(result?.changes).toEqual([]);
    expect(await factsOf(db, uid)).toMatchObject({ plan: 'pro', userPlan: 'pro', subscriptionId: 'sub_B', status: 'active', checkedAt: null });
    expect(send).not.toHaveBeenCalled();
    expect(await reconcileAudits(db)).toEqual([]);
  });

  it('never reads a Pro row without a subscription id or a plan it does not manage', async () => {
    const db = await createTestD1();
    const legacy = await seedUser(db, 'nosub@x.test', 'password123', 'NoSub');
    await db.prepare("INSERT INTO billing_state (user_id, plan, updated_at) VALUES (?, 'pro', ?)").bind(legacy, LONG_AGO).run();
    const enterprise = await seedHeld(db, 'enterprise', 'sub_ent');
    await db.prepare("UPDATE billing_state SET plan = 'enterprise' WHERE user_id = ?").bind(enterprise).run();
    const requested = stubStripe(() => 'canceled');
    const { env, send } = operatorEnv(db);
    expect(await reconcileSubscriptions(env, NOW)).toEqual({ checked: 0, failures: [], changes: [] });
    expect(requested).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(await factsOf(db, enterprise)).toMatchObject({ plan: 'enterprise', subscriptionId: 'sub_ent' });
  });
});
