import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { checkBalanceAlerts, DEFAULT_BALANCE_WARN_MICROS } from './balance-alerts';
import { currentPeriod } from './db/usage';
import { applyPlanSync, addTopupCredit } from './db/billing';
import { setResourceSettings } from './db/metering';
import type { Env } from './types';

interface SentMail {
  to: string;
  from: { email: string; name: string };
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

function emailStub(): { send: ReturnType<typeof vi.fn> } {
  return { send: vi.fn(async () => undefined) };
}

function sentMail(email: { send: ReturnType<typeof vi.fn> }, index = 0): SentMail {
  return email.send.mock.calls[index][0] as SentMail;
}

async function seedBuyer(db: D1Database, email: string, balanceMicros: number, options: { plan?: 'free' | 'pro' | 'enterprise'; verified?: boolean } = {}): Promise<string> {
  const ownerId = await seedUser(db, email, 'password123', 'O');
  await db.prepare('UPDATE user SET emailVerified = ? WHERE id = ?').bind(options.verified === false ? 0 : 1, ownerId).run();
  if (options.plan && options.plan !== 'free') await applyPlanSync(db, ownerId, options.plan, `sub_${email}`);
  await addTopupCredit(db, ownerId, 10_000_000, `cs_${email}`, `pi_${email}`);
  await db.prepare('UPDATE billing_state SET balance_micros = ? WHERE user_id = ?').bind(balanceMicros, ownerId).run();
  return ownerId;
}

async function balanceEventKeys(db: D1Database): Promise<string[]> {
  const res = (await db.prepare("SELECT idempotency_key FROM usage_events WHERE idempotency_key LIKE 'alert:balance:%'").all()) as {
    results: Array<{ idempotency_key: string }>;
  };
  return res.results.map((row) => row.idempotency_key).sort();
}

describe('checkBalanceAlerts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emails once when the balance drops below the warn threshold and stays silent on the next run', async () => {
    const db = await createTestD1();
    const ownerId = await seedBuyer(db, 'balance-low@x.test', 1_000_000);
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(1);
    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);

    expect(email.send).toHaveBeenCalledTimes(1);
    const arg = sentMail(email);
    expect(arg.to).toBe('balance-low@x.test');
    expect(arg.from.email).toBe('alerts@testosaurus.dev');
    expect(arg.replyTo).toBe('support@testosaurus.dev');
    expect(arg.subject).toBe('Testosaurus: managed-run credit is running low');
    expect(arg.html).toContain('>billing</p>');
    expect(arg.html).toContain('testo-loading.png');
    expect(arg.html).toContain('width="88"');
    expect(arg.html).toContain('You get this because balance alerts are on.');
    expect(arg.text.split('You get this because balance alerts are on.')).toHaveLength(2);
    expect(arg.text).toContain('Your managed-run credit is down to €1.00. Managed coding runs use credit granted by the Testosaurus team; write to support@');
    expect(arg.html).toContain('>open usage</a>');
    expect(arg.text).toContain('https://testosaurus.dev/dashboard/?view=usage');
    expect(arg.text).toContain('Manage email alerts: https://testosaurus.dev/dashboard/?view=usage');
    expect(arg.headers).toEqual({ 'List-Unsubscribe': '<https://testosaurus.dev/dashboard/?view=usage>' });
    expect(await balanceEventKeys(db)).toEqual([`alert:balance:${ownerId}:${currentPeriod()}:low`]);
  });

  it('sends the low and zero mails to a Free owner who bought credit and kept the toggle on', async () => {
    const db = await createTestD1();
    const lowOwner = await seedBuyer(db, 'balance-free-low@x.test', 1_000_000);
    const zeroOwner = await seedBuyer(db, 'balance-free-zero@x.test', 0);
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(2);
    const mails = email.send.mock.calls.map((call) => call[0] as SentMail);
    expect(mails.map((mail) => `${mail.to}:${mail.subject}`).sort()).toEqual([
      'balance-free-low@x.test:Testosaurus: managed-run credit is running low',
      'balance-free-zero@x.test:Testosaurus: managed-run credit is empty'
    ]);
    expect(await balanceEventKeys(db)).toEqual([
      `alert:balance:${lowOwner}:${currentPeriod()}:low`,
      `alert:balance:${zeroOwner}:${currentPeriod()}:zero`
    ].sort());
  });

  it('sends nothing to an owner who never bought credit', async () => {
    const db = await createTestD1();
    const neverBought = await seedUser(db, 'balance-never@x.test', 'password123', 'N');
    await db.prepare('UPDATE user SET emailVerified = 1 WHERE id = ?').bind(neverBought).run();
    await db.prepare('INSERT INTO billing_state (user_id, balance_micros, updated_at) VALUES (?, 0, ?)').bind(neverBought, new Date().toISOString()).run();
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await balanceEventKeys(db)).toEqual([]);
  });

  it('sends the same zero mail to Pro and Enterprise owners without any overage opt-in', async () => {
    const db = await createTestD1();
    const proOwner = await seedBuyer(db, 'balance-empty@x.test', 0, { plan: 'pro' });
    const entOwner = await seedBuyer(db, 'balance-ent@x.test', 0, { plan: 'enterprise' });
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(2);
    const mails = email.send.mock.calls.map((call) => call[0] as SentMail);
    expect(mails.every((mail) => mail.subject === 'Testosaurus: managed-run credit is empty')).toBe(true);
    expect(mails[0].text).toContain('Your managed-run credit is used up. Managed coding runs are paused until credit is granted; write to support@');
    expect(mails[0].text).not.toContain('You owe');
    expect(mails[0].html).toContain('testo-empty-outlined.png');
    expect(await balanceEventKeys(db)).toEqual([
      `alert:balance:${proOwner}:${currentPeriod()}:zero`,
      `alert:balance:${entOwner}:${currentPeriod()}:zero`
    ].sort());
  });

  it('shows the amount owed in the zero mail when a refund left the balance negative', async () => {
    const db = await createTestD1();
    await seedBuyer(db, 'balance-owed@x.test', -2_500_000);
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(1);
    const mail = sentMail(email);
    expect(mail.subject).toBe('Testosaurus: managed-run credit is empty');
    expect(mail.text).toContain('Your managed-run credit is used up.');
    expect(mail.text).toContain('You owe €2.50 from a refunded or disputed payment; your next credit covers it first.');
  });

  it('never sends the automatic top-up failed mail, whatever a leftover setting says', async () => {
    const db = await createTestD1();
    const ownerId = await seedBuyer(db, 'balance-leftover@x.test', 500_000, { plan: 'pro' });
    await db.prepare('INSERT INTO billing_funding_settings (user_id, enabled, threshold_micros, payment_method_id, status, updated_at) VALUES (?, 1, 2000000, ?, ?, ?)')
      .bind(ownerId, 'pm_test', 'payment_failed', new Date().toISOString())
      .run();
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(1);
    const mail = sentMail(email);
    expect(mail.subject).toBe('Testosaurus: managed-run credit is running low');
    expect(mail.html).not.toContain('testo-error-outlined.png');
    expect(mail.text).not.toContain('Automatic top-up');
    expect(await balanceEventKeys(db)).toEqual([`alert:balance:${ownerId}:${currentPeriod()}:low`]);
  });

  it('sends nothing to an owner with sponsored access, who cannot purchase', async () => {
    const db = await createTestD1();
    const ownerId = await seedBuyer(db, 'balance-sponsored@x.test', 0);
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, created_by, updated_at) VALUES (?, 'beta', ?, ?, 'test', ?)")
      .bind(ownerId, now, new Date(Date.now() + 86_400_000).toISOString(), now)
      .run();
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('retries on the next run after a failed send', async () => {
    const db = await createTestD1();
    const ownerId = await seedBuyer(db, 'balance-retry@x.test', 0);
    const email = { send: vi.fn().mockRejectedValueOnce(new Error('E_TEMPORARY')).mockResolvedValue({ messageId: 'm' }) };
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(await balanceEventKeys(db)).toEqual([]);
    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(1);
    expect(email.send).toHaveBeenCalledTimes(2);
    expect(await balanceEventKeys(db)).toEqual([`alert:balance:${ownerId}:${currentPeriod()}:zero`]);
  });

  it('sends nothing when the owner switched balance alerts off', async () => {
    const db = await createTestD1();
    const ownerId = await seedBuyer(db, 'balance-off@x.test', 0);
    await setResourceSettings(db, ownerId, 'balance', { alertThresholdPct: 0 });
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('sends nothing to an unverified owner', async () => {
    const db = await createTestD1();
    await seedBuyer(db, 'balance-unverified@x.test', 0, { verified: false });
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await balanceEventKeys(db)).toEqual([]);
  });

  it('stays silent above the default warn threshold', async () => {
    const db = await createTestD1();
    await seedBuyer(db, 'balance-fine@x.test', DEFAULT_BALANCE_WARN_MICROS + 1);
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await balanceEventKeys(db)).toEqual([]);
  });

  it('honors the BALANCE_WARN_MICROS override', async () => {
    const db = await createTestD1();
    const ownerId = await seedBuyer(db, 'balance-override@x.test', 3_000_000);
    const email = emailStub();
    const env = { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email, BALANCE_WARN_MICROS: '4000000' } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(1);
    expect(sentMail(email).to).toBe('balance-override@x.test');
    expect(await balanceEventKeys(db)).toEqual([`alert:balance:${ownerId}:${currentPeriod()}:low`]);
  });

  it('keeps the alert pending when no EMAIL binding is configured', async () => {
    const db = await createTestD1();
    await seedBuyer(db, 'balance-noemail@x.test', 500_000);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await checkBalanceAlerts(db, { ...SANDBOX_BILLING_ENV, DB: db } as unknown as Env, undefined)).toBe(0);
    expect(await balanceEventKeys(db)).toEqual([]);
  });

  it('stays silent outside a Stripe-backed billing mode', async () => {
    const db = await createTestD1();
    await seedBuyer(db, 'balance-beta@x.test', 0);
    const email = emailStub();
    const env = { DB: db, EMAIL: email } as unknown as Env;

    expect(await checkBalanceAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await balanceEventKeys(db)).toEqual([]);
  });
});
