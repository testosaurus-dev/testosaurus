import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { checkUsageAlerts } from './alerts';
import { currentPeriod } from './db/usage';
import { applyPlanSync, addTopupCredit } from './db/billing';
import { putSample, setResourceSettings } from './db/metering';
import { insertUpload } from './db/storage';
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
  await putSample(db, ownerId, 'storage', `${currentPeriod()}-01`, bytes);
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

  async function seedAiReports(db: D1Database, ownerId: string, units: number): Promise<void> {
    await db.prepare('INSERT INTO resource_usage (owner_id, period, resource, units) VALUES (?, ?, ?, ?)')
      .bind(ownerId, currentPeriod(), 'ai_reports', String(units))
      .run();
  }

  it('alerts once at threshold crossing on live storage and stays silent on the next run', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-hit@x.test');
    await seedStoredBytes(db, ownerId, 0.9 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
    const mail = sentMail(email);
    expect(mail.text).toContain('Storage');
    expect(mail.text).toContain('90%');
    expect(mail.text).toContain('Delete old reports or files to free space, or upgrade your plan to keep uploading.');
  });

  it('never offers extra usage, top-ups or credit in any alert', async () => {
    const db = await createTestD1();
    const free = await seedOwner(db, 'alert-copy@x.test');
    await seedStoredBytes(db, free, 0.95 * GB);
    await db.prepare("INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions) VALUES (?, ?, 'free', 95, 0)").bind(free, currentPeriod()).run();
    await seedAiReports(db, free, 95);
    await seedMembers(db, free, 1);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBeGreaterThanOrEqual(3);
    for (const [mail] of email.send.mock.calls as Array<[SentMail]>) {
      expect(mail.text).not.toMatch(/overage|top up|top-up|prepaid|add credit|extra usage/i);
    }
  });

  it('says what happens to AI-sorted reports on Free and on Pro', async () => {
    const db = await createTestD1();
    const free = await seedOwner(db, 'alert-ai-free@x.test');
    await seedAiReports(db, free, 90);
    const pro = await seedProOwner(db, 'alert-ai-pro@x.test');
    await seedAiReports(db, pro, 900);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(2);
    const bodies = (email.send.mock.calls as Array<[SentMail]>).map(([mail]) => mail.text);
    expect(bodies.some((text) => text.includes("Your workspace has used 90% of this month's 100 AI-sorted reports. Free stops accepting reports at 100 a month; upgrade to Pro for 1,000 AI-sorted reports."))).toBe(true);
    expect(bodies.some((text) => text.includes("Your workspace has used 90% of this month's 1,000 AI-sorted reports. New reports are still stored; the rest are sorted from the 1st of next month."))).toBe(true);
  });

  it('never alerts on the internal AI cost safety limit', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-ai-cost@x.test');
    await seedAiRollup(db, ownerId, 4_900_000);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('stays silent below the threshold', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-low@x.test');
    await seedStoredBytes(db, ownerId, 0.5 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('honors a custom threshold and keys the event per resource and month', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-custom@x.test');
    await setResourceSettings(db, ownerId, 'storage', { alertThresholdPct: 50 });
    await seedStoredBytes(db, ownerId, 0.6 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
    expect(sentMail(email).text).toContain('(60%)');
  });

  it('sends nothing for a resource whose threshold is set to 0 (Off)', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-off@x.test');
    await setResourceSettings(db, ownerId, 'storage', { alertThresholdPct: 0 });
    await seedStoredBytes(db, ownerId, 0.95 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('does not re-notify when the threshold changes after an alert fired', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-rethreshold@x.test');
    await seedStoredBytes(db, ownerId, 0.9 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    await setResourceSettings(db, ownerId, 'storage', { alertThresholdPct: 10 });
    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).toHaveBeenCalledTimes(1);
  });

  it('measures storage by live bytes and says uploads are refused at 100%', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-capacity@x.test');
    await seedStoredBytes(db, ownerId, 0.9 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    const { text } = sentMail(email);
    expect(text).toContain('0.9 GB of its 1 GB storage (90%)');
    expect(text).toContain('New screenshot and replay uploads are refused at 100%.');
  });

  it('never alerts internal workspaces', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-internal@x.test');
    await seedInternalAccess(db, ownerId);
    await seedStoredBytes(db, ownerId, 5 * GB);
    await seedAiReports(db, ownerId, 100_000);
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
  });

  it('tells a Free owner with a teammate that people stop at the limit and Pro is unlimited', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-seats@x.test');
    await seedMembers(db, ownerId, 1);
    await seedDailySample(db, ownerId, 'seats', 2);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(sentMail(email).text).toContain('Remove a member or upgrade to Pro for unlimited teammates.');
  });

  it('sends no seats alert on Pro, where teammates are unlimited', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-pro-seats@x.test');
    await seedMembers(db, ownerId, 8);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
  });

  it('sends nothing to an unverified owner and leaves no alert usage row', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-unverified@x.test');
    await setVerified(db, ownerId, false);
    await seedStoredBytes(db, ownerId, 0.95 * GB);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('deletes the idempotency key when the send fails so the next run sends', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-retry@x.test');
    await seedStoredBytes(db, ownerId, 0.9 * GB);
    const email = { send: vi.fn().mockRejectedValueOnce(new Error('E_TEMPORARY')).mockResolvedValue({ messageId: 'm' }) };
    const env = alertEnv(db, email);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(await alertEventKeys(db)).toEqual([]);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(email.send).toHaveBeenCalledTimes(2);
    expect(await alertEventKeys(db)).toEqual([`alert:storage:${ownerId}:${currentPeriod()}`]);
  });

  it('keeps the alert pending when no EMAIL binding is configured', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-noemail@x.test');
    await seedStoredBytes(db, ownerId, 0.95 * GB);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await checkUsageAlerts(db, alertEnv(db, undefined), undefined)).toBe(0);
    expect(await alertEventKeys(db)).toEqual([]);
  });

  it('skips unlimited enterprise seats', async () => {
    const db = await createTestD1();
    const ownerId = await seedOwner(db, 'alert-unl@x.test');
    await applyPlanSync(db, ownerId, 'enterprise', 'sub_unl');
    await seedMembers(db, ownerId, 40);
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('alerts on report usage from usage_periods and says new reports are refused after the allowance', async () => {
    const db = await createTestD1();
    const ownerId = await seedProOwner(db, 'alert-subs@x.test');
    await db.prepare("INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions) VALUES (?, ?, 'pro', 9000, 0)")
      .bind(ownerId, currentPeriod())
      .run();
    const email = emailStub();
    const env = alertEnv(db, email);

    expect(await checkUsageAlerts(db, env, env.EMAIL)).toBe(1);
    expect(await alertEventKeys(db)).toEqual([`alert:submissions:${ownerId}:${currentPeriod()}`]);
    expect(sentMail(email).text).toContain("Your workspace has used 90% of this month's 10,000 reports. New reports are refused after 10,000 until the 1st of next month.");
  });
});
