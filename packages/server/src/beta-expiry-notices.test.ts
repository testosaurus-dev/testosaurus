import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-members';
import { sendBetaExpiryNotices, sendBetaGrantDepletedNotices } from './beta-expiry-notices';
import type { Env } from './types';

interface SentMail {
  to: string;
  from: { email: string; name: string };
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

type EmailStub = { send: ReturnType<typeof vi.fn> };

const EXPIRES = '2026-12-31T23:59:59.999Z';

function emailStub(): EmailStub {
  return { send: vi.fn(async () => undefined) };
}

function sent(email: EmailStub): SentMail[] {
  return email.send.mock.calls.map((call) => call[0] as SentMail);
}

function envFor(db: D1Database, email: EmailStub | undefined, extra: Partial<Env> = {}): Env {
  return { DB: db, EMAIL: email, OPERATOR_EMAIL: 'owner@x.test', APP_BASE_URL: 'https://testosaurus.dev', ...extra } as unknown as Env;
}

async function seedBeta(db: D1Database, emailAddress: string, expiresAt: string, balanceMicros = 10_000_000, grantedMicros = 10_000_000): Promise<string> {
  const ownerId = await seedUser(db, emailAddress, 'password123', 'Tester');
  await db
    .prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,sponsored_balance_micros,sponsored_granted_micros,created_by,updated_at) VALUES (?,'beta',?,?,?,?,'operator-1',?)")
    .bind(ownerId, '2026-10-10T00:00:00.000Z', expiresAt, balanceMicros, grantedMicros, '2026-10-10T00:00:00.000Z')
    .run();
  return ownerId;
}

function dbFailingOn(db: D1Database, fragment: string): D1Database {
  return new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql: string) => {
          if (sql.includes(fragment)) throw new Error('d1 read failed');
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}

async function noticeKeys(db: D1Database, prefix: string): Promise<string[]> {
  const rows = await db.prepare('SELECT idempotency_key FROM usage_events WHERE idempotency_key LIKE ? ORDER BY idempotency_key').bind(`${prefix}%`).all<{ idempotency_key: string }>();
  return rows.results.map((row) => row.idempotency_key);
}

describe('sendBetaExpiryNotices', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends the 14-day notice once to the tester and once to the operator', async () => {
    const db = await createTestD1();
    const ownerId = await seedBeta(db, 'tester@x.test', EXPIRES);
    await db.prepare("INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions) VALUES (?, '2026-12', 'free', 34, 0)").bind(ownerId).run();
    const email = emailStub();
    const now = new Date('2026-12-18T03:00:00.000Z');
    expect(await sendBetaExpiryNotices(envFor(db, email), now)).toBe(2);
    const [toTester, toOperator] = sent(email);
    expect(toTester).toMatchObject({ to: 'tester@x.test', replyTo: 'support@testosaurus.dev' });
    expect(toTester.subject).toBe('Testosaurus: your beta access ends in 13 days');
    expect(toTester.html).toContain('>beta</p>');
    expect(toTester.html).toContain('testo-loading.png');
    expect(toTester.html).toContain('width="88"');
    expect(toTester.html).not.toContain('You get this because');
    expect(toOperator.html).not.toContain('>beta</p>');
    expect(toOperator.html).not.toContain('/assets/testo/');
    expect(toTester.text).toContain('31 Dec 2026');
    expect(toTester.text).toContain('34 of 100 reports');
    expect(toTester.text).toContain('€10 AI grant');
    expect(toTester.text).toContain('support@testosaurus.dev');
    expect(toTester.text).toContain('Your Testosaurus beta access ends in 13 days, on 31 Dec 2026 (UTC)');
    expect(toTester.text).toContain('your account goes back to the Free plan');
    expect(toTester.text).toContain('of included AI analysis');
    expect(toTester.text).not.toContain('AI analysis credit');
    expect(toTester.text).toContain('Free keeps reports for 90 days, so reports older than 90 days are removed');
    expect(toTester.text).toContain('export each app first under settings → data → export data if you want to keep them.');
    expect(toTester.text).not.toContain('App settings');
    expect(toTester.text).toContain('Your apps and tokens stay.');
    expect(toTester.text).not.toContain('Your data stays');
    expect(toOperator.to).toBe('owner@x.test');
    expect(toOperator.text).toContain('tester@x.test');
    expect(toOperator.text).toContain('31 Dec 2026');
    expect(await noticeKeys(db, 'beta-expiry:')).toEqual([`beta-expiry:${ownerId}:${EXPIRES}:14`, `beta-expiry:${ownerId}:${EXPIRES}:14:operator`]);
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-19T03:00:00.000Z'))).toBe(0);
    expect(email.send).toHaveBeenCalledTimes(2);
  });

  it('sends only the nearest threshold and nothing outside the window', async () => {
    const db = await createTestD1();
    const soon = await seedBeta(db, 'soon@x.test', EXPIRES);
    await seedBeta(db, 'far@x.test', '2027-03-31T23:59:59.999Z');
    await seedBeta(db, 'gone@x.test', '2026-11-30T23:59:59.999Z');
    const email = emailStub();
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-28T03:00:00.000Z'))).toBe(2);
    expect(sent(email).map((mail) => mail.to).sort()).toEqual(['owner@x.test', 'soon@x.test']);
    expect(await noticeKeys(db, 'beta-expiry:')).toEqual([`beta-expiry:${soon}:${EXPIRES}:3`, `beta-expiry:${soon}:${EXPIRES}:3:operator`]);
    expect(sent(email)[0].subject).toBe('Testosaurus: your beta access ends in 3 days');
    email.send.mockClear();
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-31T03:00:00.000Z'))).toBe(2);
    expect(sent(email)[0].subject).toBe('Testosaurus: your beta access ends today');
    expect(await noticeKeys(db, 'beta-expiry:')).toContain(`beta-expiry:${soon}:${EXPIRES}:0`);
  });

  it('re-arms the notice after an extension moves the expiry', async () => {
    const db = await createTestD1();
    const ownerId = await seedBeta(db, 'extended@x.test', EXPIRES);
    const email = emailStub();
    await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-18T03:00:00.000Z'));
    expect(email.send).toHaveBeenCalledTimes(2);
    await db.prepare("UPDATE account_access SET expires_at = '2027-01-31T23:59:59.999Z' WHERE owner_id = ?").bind(ownerId).run();
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-19T03:00:00.000Z'))).toBe(0);
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2027-01-20T03:00:00.000Z'))).toBe(2);
    expect(email.send).toHaveBeenCalledTimes(4);
    expect(await noticeKeys(db, 'beta-expiry:')).toHaveLength(4);
  });

  it('leaves no key behind when a send fails, so the next run retries', async () => {
    const db = await createTestD1();
    const ownerId = await seedBeta(db, 'retry@x.test', EXPIRES);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = { send: vi.fn(async () => { throw new Error('smtp down'); }) };
    expect(await sendBetaExpiryNotices(envFor(db, failing), new Date('2026-12-18T03:00:00.000Z'))).toBe(0);
    expect(failing.send).toHaveBeenCalledTimes(2);
    expect(await noticeKeys(db, 'beta-expiry:')).toEqual([]);
    const working = emailStub();
    expect(await sendBetaExpiryNotices(envFor(db, working), new Date('2026-12-19T03:00:00.000Z'))).toBe(2);
    expect(await noticeKeys(db, 'beta-expiry:')).toEqual([`beta-expiry:${ownerId}:${EXPIRES}:14`, `beta-expiry:${ownerId}:${EXPIRES}:14:operator`]);
  });

  it('releases the key when building the tester notice fails, keeps going through later rows and reports the failure', async () => {
    const db = await createTestD1();
    const first = await seedBeta(db, 'first@x.test', EXPIRES);
    const second = await seedBeta(db, 'second@x.test', EXPIRES);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const email = emailStub();
    const now = new Date('2026-12-18T03:00:00.000Z');
    await expect(sendBetaExpiryNotices(envFor(dbFailingOn(db, 'FROM usage_periods'), email), now)).rejects.toThrow(/2 beta expiry notices/);
    expect(sent(email).map((mail) => mail.to)).toEqual(['owner@x.test', 'owner@x.test']);
    expect(await noticeKeys(db, 'beta-expiry:')).toEqual([`beta-expiry:${first}:${EXPIRES}:14:operator`, `beta-expiry:${second}:${EXPIRES}:14:operator`].sort());
    email.send.mockClear();
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-19T03:00:00.000Z'))).toBe(2);
    expect(sent(email).map((mail) => mail.to).sort()).toEqual(['first@x.test', 'second@x.test']);
    expect(await noticeKeys(db, 'beta-expiry:')).toHaveLength(4);
  });

  it('still reaches the tester when no operator address is configured', async () => {
    const db = await createTestD1();
    await seedBeta(db, 'alone@x.test', EXPIRES);
    const email = emailStub();
    expect(await sendBetaExpiryNotices(envFor(db, email, { OPERATOR_EMAIL: undefined }), new Date('2026-12-18T03:00:00.000Z'))).toBe(1);
    expect(sent(email).map((mail) => mail.to)).toEqual(['alone@x.test']);
  });

  it('ignores internal accounts', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'staff@x.test', 'password123', 'Staff');
    await db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,created_by,updated_at) VALUES (?,'internal','2026-10-10T00:00:00.000Z',NULL,'operator-1','2026-10-10T00:00:00.000Z')").bind(ownerId).run();
    const email = emailStub();
    expect(await sendBetaExpiryNotices(envFor(db, email), new Date('2026-12-18T03:00:00.000Z'))).toBe(0);
    expect(email.send).not.toHaveBeenCalled();
  });
});

describe('sendBetaGrantDepletedNotices', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tells the operator once when an active beta grant reaches zero', async () => {
    const db = await createTestD1();
    const ownerId = await seedBeta(db, 'broke@x.test', EXPIRES, 0, 10_000_000);
    await seedBeta(db, 'funded@x.test', EXPIRES, 4_000_000, 10_000_000);
    await seedBeta(db, 'ended@x.test', '2026-11-30T23:59:59.999Z', 0, 10_000_000);
    const email = emailStub();
    const now = new Date('2026-12-02T03:00:00.000Z');
    expect(await sendBetaGrantDepletedNotices(envFor(db, email), now)).toBe(1);
    const [mail] = sent(email);
    expect(mail.to).toBe('owner@x.test');
    expect(mail.text).toContain('broke@x.test');
    expect(mail.text).toContain('€10');
    expect(await noticeKeys(db, 'beta-grant-empty:')).toEqual([`beta-grant-empty:${ownerId}:10000000`]);
    expect(await sendBetaGrantDepletedNotices(envFor(db, email), new Date('2026-12-03T03:00:00.000Z'))).toBe(0);
    expect(email.send).toHaveBeenCalledTimes(1);
  });

  it('notifies again after a new grant is also used up', async () => {
    const db = await createTestD1();
    const ownerId = await seedBeta(db, 'again@x.test', EXPIRES, 0, 10_000_000);
    const email = emailStub();
    await sendBetaGrantDepletedNotices(envFor(db, email), new Date('2026-12-02T03:00:00.000Z'));
    await db.prepare('UPDATE account_access SET sponsored_balance_micros = 0, sponsored_granted_micros = 15000000 WHERE owner_id = ?').bind(ownerId).run();
    expect(await sendBetaGrantDepletedNotices(envFor(db, email), new Date('2026-12-04T03:00:00.000Z'))).toBe(1);
    expect(email.send).toHaveBeenCalledTimes(2);
  });

  it('leaves no key when the send fails or no operator address is set', async () => {
    const db = await createTestD1();
    await seedBeta(db, 'quiet@x.test', EXPIRES, 0, 10_000_000);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = { send: vi.fn(async () => { throw new Error('smtp down'); }) };
    expect(await sendBetaGrantDepletedNotices(envFor(db, failing), new Date('2026-12-02T03:00:00.000Z'))).toBe(0);
    expect(await noticeKeys(db, 'beta-grant-empty:')).toEqual([]);
    expect(await sendBetaGrantDepletedNotices(envFor(db, emailStub(), { OPERATOR_EMAIL: undefined }), new Date('2026-12-02T03:00:00.000Z'))).toBe(0);
    expect(await noticeKeys(db, 'beta-grant-empty:')).toEqual([]);
  });
});
