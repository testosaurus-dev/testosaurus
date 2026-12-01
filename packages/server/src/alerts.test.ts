import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { checkUsageAlerts } from './alerts';
import { currentPeriod } from './db/usage';
import { applyPlanSync, addTopupCredit } from './db/billing';
import { putSample, setResourceSettings } from './db/metering';
import { insertUpload } from './db/storage';
import { promotionalGrantStatement } from './db/promotional-grants';
import { daysInMonth } from './monetization';
import type { Env } from './types';

const GB = 1024 * 1024 * 1024;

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

function alertEnv(db: D1Database, email: { send: ReturnType<typeof vi.fn> } | undefined, extra: Record<string, string> = {}): Env {
  return { ...SANDBOX_BILLING_ENV, DB: db, EMAIL: email, APP_BASE_URL: 'https://testosaurus.dev', RESOURCE_INCLUDED_STORAGE_PRO: '1', ...extra } as unknown as Env;
}

async function setVerified(db: D1Database, userId: string, verified: boolean): Promise<void> {
  await db.prepare('UPDATE user SET emailVerified = ? WHERE id = ?').bind(verified ? 1 : 0, userId).run();
}

async function seedOwner(db: D1Database, email: string): Promise<string> {
  const ownerId = await seedUser(db, email, 'password123', 'O');
  await setVerified(db, ownerId, true);
  return ownerId;
}

async function seedProOwner(db: D1Database, email: string, balance = 0): Promise<string> {
  const ownerId = await seedOwner(db, email);
  await applyPlanSync(db, ownerId, 'pro', `sub_${email}`);
  if (balance > 0) await addTopupCredit(db, ownerId, balance, `cs_${email}`);
  return ownerId;
}

async function seedDailySample(db: D1Database, ownerId: string, resource: string, units: number): Promise<void> {
  const period = currentPeriod();
  for (let day = 1; day <= daysInMonth(period); day += 1) {
    await putSample(db, ownerId, resource, `${period}-${String(day).padStart(2, '0')}`, units);
  }
}

async function seedStoredBytes(db: D1Database, ownerId: string, bytes: number): Promise<void> {
  const projectId = `proj-${ownerId}`;
  await db.prepare('INSERT OR IGNORE INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(projectId, ownerId, 'Stored', new Date().toISOString())
    .run();
  await insertUpload(db, `shots/${projectId}/${crypto.randomUUID()}.png`, projectId, 'screenshot', bytes);
}

async function seedMembers(db: D1Database, ownerId: string, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await db.prepare("INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at) VALUES (?, ?, ?, 'member', 'active', ?)")
      .bind(crypto.randomUUID(), ownerId, `member-${i}-${ownerId}@x.test`, new Date().toISOString())
      .run();
  }
}

async function seedAiRollup(db: D1Database, ownerId: string, micros: number): Promise<void> {
  await db.prepare('INSERT INTO resource_usage (owner_id, period, resource, units) VALUES (?, ?, ?, ?)')
    .bind(ownerId, currentPeriod(), 'ai', String(micros))
    .run();
}

async function seedPromotionalCredit(db: D1Database, ownerId: string, micros: number): Promise<void> {
  await promotionalGrantStatement(db, {
    ownerId,
    amountMicros: micros,
    source: 'referral',
    reference: `ref-${ownerId}`,
    reason: 'test grant',
    idempotencyKey: `grant-${ownerId}`,
    expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString()
  }).run();
}

async function seedBetaAccess(db: D1Database, ownerId: string): Promise<void> {
  const now = new Date();
  await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, created_by, updated_at) VALUES (?, 'beta', ?, ?, 'test', ?)")
    .bind(ownerId, now.toISOString(), new Date(now.getTime() + 30 * 86_400_000).toISOString(), now.toISOString())
    .run();
}

async function seedInternalAccess(db: D1Database, ownerId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, created_by, updated_at) VALUES (?, 'internal', ?, NULL, 'test', ?)")
    .bind(ownerId, now, now)
    .run();
}

async function alertEventKeys(db: D1Database): Promise<string[]> {
  const res = (await db.prepare("SELECT idempotency_key FROM usage_events WHERE idempotency_key LIKE 'alert:%'").all()) as {
    results: Array<{ idempotency_key: string }>;
  };
  return res.results.map((row) => row.idempotency_key).sort();
}

describe('checkUsageAlerts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('alerts once at threshold crossing and stays silent on the next run', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-hit@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.9 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);

    expect(email.send).toHaveBeenCalledTimes(1);
    const arg = sentMail(email);
    expect(arg.to).toBe('alert-hit@x.test');
    expect(arg.from.email).toBe('alerts@testosaurus.dev');
    expect(arg.replyTo).toBe('support@testosaurus.dev');
    expect(arg.subject).toBe('Testosaurus usage alert');
    expect(arg.text).toContain('Storage');
    expect(arg.text).toContain('90%');
    expect(arg.text).toContain('1 GB-month');
    expect(arg.text).toContain('€0.20 / GB-month');
    expect(arg.html).toContain('Threshold: 80%');
    expect(arg.html).toContain('>usage</p>');
    expect(arg.html).toContain('testo-loading.png');
    expect(arg.html).toContain('width="88"');
    expect(arg.html).toContain('You get this because usage alerts are on.');
    expect(arg.text.split('You get this because usage alerts are on.')).toHaveLength(2);
    expect(arg.html).toContain('href="https://testosaurus.dev/dashboard/?view=usage"');
    expect(arg.html).toContain('Open billing & usage');
    expect(arg.html).not.toContain('Open usage');
    expect(arg.text).not.toContain('Usage page');
    expect(arg.html).not.toContain('Usage page');
    expect(arg.text).toContain('Manage email alerts: https://testosaurus.dev/dashboard/?view=usage');
    expect(arg.headers).toEqual({ 'List-Unsubscribe': '<https://testosaurus.dev/dashboard/?view=usage>' });
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
  });

  it('says usage keeps going at the rate when the overage toggle is on', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-over@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.9 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(sentMail(email).text).toContain('Usage above the included 1 GB-month keeps going at €0.20 / GB-month.');
  });

  it('shows billed storage usage with at most two decimals', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-decimals@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.876543 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const text = sentMail(email).text;
    expect(text).toContain('0.88 GB-months of 1 GB-month');
    expect(text).not.toContain('0.876');
  });

  it('stays silent below the threshold', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-low@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.5 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('honors a custom threshold and keys the event per resource and month', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-custom@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true, alertThresholdPct: 50 });
    await seedDailySample(db, ownerId, 'storage', 0.6 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(sentMail(email).html).toContain('Threshold: 50%');
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
  });

  it('sends nothing for a resource whose threshold is set to 0 (Off)', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-off@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true, alertThresholdPct: 0 });
    await seedDailySample(db, ownerId, 'storage', 0.99 * GB);
    await seedStoredBytes(db, ownerId, 0.99 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('does not re-notify when the threshold changes after an alert fired', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-move@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.9 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    await setResourceSettings(db, ownerId, 'storage', { alertThresholdPct: 95 });
    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).toHaveBeenCalledTimes(1);
    const event = (await db.prepare('SELECT meta_json FROM usage_events WHERE idempotency_key = ?')
      .bind(`alert:storage:${ownerId}:${currentPeriod()}`)
      .first()) as { meta_json: string };
    expect(JSON.parse(event.meta_json)).toMatchObject({ pct: 90, threshold: 80 });
  });

  it('measures stop-at-limit storage by live bytes and says uploads are refused at 100%', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-live@x.test');
    await seedDailySample(db, ownerId, 'storage', 0.95 * GB);
    await seedStoredBytes(db, ownerId, 0.5 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);

    await seedStoredBytes(db, ownerId, 0.4 * GB);
    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const text = sentMail(email).text;
    expect(text).toContain('Storage at 90%');
    expect(text).toContain('0.9 GB of its 1 GB');
    expect(text).toContain('New screenshot and replay uploads are refused at 100%.');
    expect(text).toContain('turn on extra usage for storage in settings → billing & usage');
    expect(sentMail(email).html).toContain('turn on extra usage for storage in settings → billing &amp; usage');
    expect(text).not.toContain('Usage page');
  });

  it('sends a beta owner at 90% of live storage a capacity alert without purchase wording', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-beta@x.test');
    await seedBetaAccess(db, ownerId);
    await seedDailySample(db, ownerId, 'storage', 0.1 * GB);
    await seedStoredBytes(db, ownerId, 0.9 * GB);
    await seedMembers(db, ownerId, 6);
    await db.prepare("INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions) VALUES (?, ?, 'pro', 9900, 0)")
      .bind(ownerId, currentPeriod())
      .run();
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(email.send).toHaveBeenCalledTimes(1);
    const text = sentMail(email).text;
    expect(text).toContain('Storage at 90%');
    expect(text).toContain('New screenshot and replay uploads are refused at 100%.');
    expect(text).toContain('Delete old reports');
    expect(text).not.toMatch(/upgrade|top up|buy|purchase|overage|extra usage|plan to/i);
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
  });

  it('never alerts internal workspaces', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-internal@x.test');
    await seedInternalAccess(db, ownerId);
    await seedDailySample(db, ownerId, 'storage', GB);
    await seedStoredBytes(db, ownerId, 2 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('never sends a seats alert to a solo owner', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-solo@x.test');
    await seedDailySample(db, ownerId, 'seats', 1);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('sends a free owner with one active member the seats alert', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-free-team@x.test');
    await seedDailySample(db, ownerId, 'seats', 2);
    await seedMembers(db, ownerId, 1);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(sentMail(email).text).toContain('Seats at 200%');
    expect(await alertEventKeys(db)).toEqual([`alert:seats:${ownerId}:${currentPeriod()}`]);
  });

  it('sends a Pro owner using 4 of 5 seats the seats alert', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-pro-team@x.test');
    await seedDailySample(db, ownerId, 'seats', 4);
    await seedMembers(db, ownerId, 3);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const text = sentMail(email).text;
    expect(text).toContain('Seats at 80%');
    expect(text).toContain('4 seat-months of 5 seat-months');
  });

  it('formats AI alerts in euros without micros or a per-euro rate', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-ai@x.test');
    await seedAiRollup(db, ownerId, 850_000);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const text = sentMail(email).text;
    expect(text).toContain('AI usage at 85%');
    expect(text).toContain('€0.85');
    expect(text).toContain('€1.00');
    expect(text).not.toContain('1000000');
    expect(text).not.toContain('850000');
    expect(text).not.toContain('/ €');
  });

  it('describes AI overage as catalog token rates drawn from the prepaid balance', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-ai-over@x.test');
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedAiRollup(db, ownerId, 2_550_000);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const text = sentMail(email).text;
    expect(text).toContain('€2.55 of €3.00');
    expect(text).toContain('AI usage above the included €3.00 is drawn from your prepaid balance at catalog token rates + 5%.');
    expect(text).not.toContain('/ €');
  });

  it('tells a Free owner with promotional AI credit that analysis continues on it before stopping', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-ai-promo@x.test');
    await seedAiRollup(db, ownerId, 850_000);
    await seedPromotionalCredit(db, ownerId, 2_000_000);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const text = sentMail(email).text;
    expect(text).toContain('AI usage above the included €1.00 uses your promotional AI credit (€2.00 left), then stops; upgrade your plan to keep going.');
    expect(text).not.toContain('Usage stops at the included');
  });

  it('says promotional AI credit is used before the prepaid balance when AI overage is on', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-ai-promo-over@x.test');
    await setResourceSettings(db, ownerId, 'ai', { overageAllowed: true });
    await seedAiRollup(db, ownerId, 2_550_000);
    await seedPromotionalCredit(db, ownerId, 2_000_000);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(sentMail(email).text).toContain('AI usage above the included €3.00 uses your promotional AI credit (€2.00 left) first, then is drawn from your prepaid balance at catalog token rates + 5%.');
  });

  it('sends nothing to an unverified owner and leaves no alert usage row', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-unverified@x.test');
    await setVerified(db, ownerId, false);
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.95 * GB);
    await seedAiRollup(db, ownerId, 2_900_000);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('deletes the idempotency key when the send fails so the next run sends', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-retry@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.9 * GB);
    const email = { send: vi.fn().mockRejectedValueOnce(new Error('E_TEMPORARY')).mockResolvedValue({ messageId: 'm' }) };
    const env = alertEnv(db, email);
    const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(await alertEventKeys(db)).toEqual([]);
    expect(logs.mock.calls.map((call) => JSON.parse(String(call[0])) as { event: string }).map((entry) => entry.event)).toEqual(['email.failed', 'alert.send_failed']);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(email.send).toHaveBeenCalledTimes(2);
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
  });

  it('keeps the alert pending when no EMAIL binding is configured', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-noemail@x.test');
    await setResourceSettings(db, ownerId, 'storage', { overageAllowed: true });
    await seedDailySample(db, ownerId, 'storage', 0.95 * GB);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await checkUsageAlerts(db, alertEnv(db, undefined), undefined)).toBe(0);
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('skips unlimited enterprise seats and AI within the included credit', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-unl@x.test');
    await applyPlanSync(db, ownerId, 'enterprise', 'sub_unl');
    await seedAiRollup(db, ownerId, 999_999);
    await seedMembers(db, ownerId, 40);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('alerts on submission usage from usage_periods', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-subs@x.test');
    await db.prepare("INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions) VALUES (?, ?, 'pro', 9000, 0)")
      .bind(ownerId, currentPeriod())
      .run();
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(await alertEventKeys(db)).toEqual([`alert:submissions:${ownerId}:${currentPeriod()}`]);
    const text = sentMail(email).text;
    expect(text).toContain('Submissions');
    expect(text).toContain('9000 submissions of 10000 submissions');
    expect(text).toContain('turn on extra usage in settings → billing & usage');
    expect(text).not.toContain('Usage page');
  });
});
