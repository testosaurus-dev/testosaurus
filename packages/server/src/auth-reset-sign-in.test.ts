import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { createAuth } from './auth';
import { issueResetBinding, issueVerifyBinding } from './auth-binding';
import { EMAIL_LINK_TTL_SECONDS } from './auth-limits';
import type { Env } from './types';

const HTTP = 'http://localhost:8787';
const HTTPS = 'https://testosaurus.dev';
const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const PASSWORD = 'password123';
const NEW_PASSWORD = 'brandnew456';
const RESET_LINK = /\/reset-password\/([^?\s"<>]+)/;
const BROWSER = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };

interface Mail {
  to: string;
  subject: string;
  text: string;
}

interface Rig {
  base: string;
  db: Env['DB'];
  sent: Mail[];
  auth: ReturnType<typeof createAuth>;
  post(path: string, json: Record<string, unknown>, headers?: Record<string, string>): Promise<Response>;
  get(path: string, cookie?: string): Promise<Response>;
  binding: string | null;
  browser(options?: { binding?: string | null; cookies?: string[] }): Record<string, string>;
  requestReset(address: string): Promise<string>;
  reset(token: string, headers?: Record<string, string>): Promise<Response>;
  signIn(address: string, password?: string): Promise<Response>;
  sessionCookieName: string;
  sessionsOf(userId: string): Promise<number>;
}

async function newRig(base: string = HTTP): Promise<Rig> {
  const db = await createTestD1();
  const sent: Mail[] = [];
  const email = { send: vi.fn(async (message: Mail) => { sent.push(message); }) };
  const auth = createAuth({ DB: db, AUTH_SECRET: SECRET, APP_BASE_URL: base, EMAIL: email } as unknown as Env);
  const rig: Rig = {
    base,
    db,
    sent,
    auth,
    sessionCookieName: base === HTTPS ? '__Host-better-auth.session_token' : 'better-auth.session_token',
    binding: null,
    browser(options = {}) {
      const binding = options.binding === undefined ? rig.binding : options.binding;
      const cookie = [...(binding ? [binding] : []), ...(options.cookies ?? [])].join('; ');
      return { ...BROWSER, origin: base, ...(cookie ? { cookie } : {}) };
    },
    post(path, json, headers = rig.browser()) {
      return auth.handler(new Request(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(json) }));
    },
    get(path, cookie) {
      return auth.handler(new Request(`${base}${path}`, { headers: cookie ? { cookie } : {} }));
    },
    async requestReset(address) {
      const before = sent.length;
      const response = await rig.post('/api/auth/request-password-reset', { email: address, redirectTo: `${base}/dashboard/` });
      expect(response.status).toBe(200);
      rig.binding = cookiePair(response, base === HTTPS ? '__Host-testosaurus.reset_binding' : 'testosaurus.reset_binding') ?? null;
      const mail = sent.slice(before).find((message) => message.to === address && message.subject === 'Reset your Testosaurus password');
      expect(mail, `reset mail to ${address}`).toBeDefined();
      return RESET_LINK.exec(mail!.text)![1];
    },
    reset(token, headers = rig.browser()) {
      return rig.post('/api/auth/reset-password', { newPassword: NEW_PASSWORD, token }, headers);
    },
    signIn(address, password = PASSWORD) {
      return rig.post('/api/auth/sign-in/email', { email: address, password });
    },
    async sessionsOf(userId) {
      return ((await db.prepare('SELECT COUNT(*) AS c FROM session WHERE userId = ?').bind(userId).first()) as { c: number }).c;
    }
  };
  return rig;
}

function cookiePair(response: Response, name: string): string | undefined {
  return response.headers.getSetCookie().find((entry) => entry.startsWith(`${name}=`))?.split(';')[0];
}

async function sessionEmail(rig: Rig, cookie: string): Promise<string | null> {
  const body = (await (await rig.get('/api/auth/get-session', cookie)).json()) as { user?: { email: string } } | null;
  return body?.user?.email ?? null;
}

async function signedInCookie(rig: Rig, address: string): Promise<string> {
  const response = await rig.signIn(address);
  expect(response.status).toBe(200);
  return cookiePair(response, rig.sessionCookieName)!;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('signing the browser in after a successful password reset', () => {
  it('signs in the browser that sent the token, as the account the token belongs to, and says so', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    await seedUser(rig.db, 'other@x.test', PASSWORD, 'Other');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token);

    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ status: true, signedIn: true, otherSession: false });
    const cookie = cookiePair(reset, rig.sessionCookieName);
    expect(cookie).toBeDefined();
    expect(await sessionEmail(rig, cookie!)).toBe('owner@x.test');
    expect(await rig.sessionsOf(ownerId)).toBe(1);
    expect((await rig.signIn('owner@x.test', NEW_PASSWORD)).status).toBe(200);
    expect((await rig.signIn('owner@x.test')).status).toBe(401);
  });

  it('uses the host-prefixed cookie over https', async () => {
    const rig = await newRig(HTTPS);
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token);

    const entry = reset.headers.getSetCookie().find((candidate) => candidate.startsWith('__Host-better-auth.session_token='))!;
    expect(entry).toMatch(/Secure/);
    expect(entry).toMatch(/Path=\//);
    expect(await sessionEmail(rig, cookiePair(reset, '__Host-better-auth.session_token')!)).toBe('owner@x.test');
  });

  it('ends every older session of the account and leaves only the one it created', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const laptop = await signedInCookie(rig, 'owner@x.test');
    const phone = await signedInCookie(rig, 'owner@x.test');
    expect(await rig.sessionsOf(ownerId)).toBe(2);
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token);

    expect(await sessionEmail(rig, laptop)).toBeNull();
    expect(await sessionEmail(rig, phone)).toBeNull();
    expect(await rig.sessionsOf(ownerId)).toBe(1);
    expect(await sessionEmail(rig, cookiePair(reset, rig.sessionCookieName)!)).toBe('owner@x.test');
  });

  it('replaces the browser own session of the same account with the new one', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const old = await signedInCookie(rig, 'owner@x.test');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.post('/api/auth/reset-password', { newPassword: NEW_PASSWORD, token }, rig.browser({ cookies: [old] }));

    expect(await reset.json()).toEqual({ status: true, signedIn: true, otherSession: false });
    const fresh = cookiePair(reset, rig.sessionCookieName)!;
    expect(fresh).not.toBe(old);
    expect(await sessionEmail(rig, old)).toBeNull();
    expect(await sessionEmail(rig, fresh)).toBe('owner@x.test');
    expect(await rig.sessionsOf(ownerId)).toBe(1);
  });

  it('keeps a different account session, signs nobody in and still saves the new password', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const otherId = await seedUser(rig.db, 'other@x.test', PASSWORD, 'Other');
    const othersCookie = await signedInCookie(rig, 'other@x.test');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.post('/api/auth/reset-password', { newPassword: NEW_PASSWORD, token }, rig.browser({ cookies: [othersCookie] }));

    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: true });
    expect(reset.headers.getSetCookie().some((entry) => entry.startsWith(`${rig.sessionCookieName}=`))).toBe(false);
    expect(await sessionEmail(rig, othersCookie)).toBe('other@x.test');
    expect(await rig.sessionsOf(otherId)).toBe(1);
    expect(await rig.sessionsOf(ownerId)).toBe(0);
    expect((await rig.signIn('owner@x.test', NEW_PASSWORD)).status).toBe(200);
  });

  it('signs in the token owner when the cookie it carries belongs to nobody any more', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const stale = await signedInCookie(rig, 'owner@x.test');
    await rig.db.prepare('DELETE FROM session').run();
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.post('/api/auth/reset-password', { newPassword: NEW_PASSWORD, token }, rig.browser({ cookies: [stale] }));

    expect(await reset.json()).toEqual({ status: true, signedIn: true, otherSession: false });
    expect(await sessionEmail(rig, cookiePair(reset, rig.sessionCookieName)!)).toBe('owner@x.test');
  });

  it('never takes the account from the request: another address in the body changes nothing', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const victimId = await seedUser(rig.db, 'victim@x.test', PASSWORD, 'Victim');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.post('/api/auth/reset-password', { newPassword: NEW_PASSWORD, token, userId: victimId, email: 'victim@x.test' }, rig.browser());

    expect(await sessionEmail(rig, cookiePair(reset, rig.sessionCookieName)!)).toBe('owner@x.test');
    expect(await rig.sessionsOf(victimId)).toBe(0);
    expect(await rig.sessionsOf(ownerId)).toBe(1);
    expect((await rig.signIn('victim@x.test', NEW_PASSWORD)).status).toBe(401);
  });

  it('creates nothing for a made-up token', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');

    const reset = await rig.reset('not-a-token');

    expect(reset.status).toBe(400);
    expect(reset.headers.getSetCookie()).toEqual([]);
    expect(await rig.sessionsOf(ownerId)).toBe(0);
    expect((await rig.signIn('owner@x.test')).status).toBe(200);
  });

  it('creates nothing for an expired token and keeps the old password', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');
    await rig.db.prepare('UPDATE verification SET expiresAt = ?').bind(new Date(Date.now() - 1000).toISOString()).run();

    const reset = await rig.reset(token);

    expect(reset.status).toBe(400);
    expect(reset.headers.getSetCookie()).toEqual([]);
    expect(await rig.sessionsOf(ownerId)).toBe(0);
    expect((await rig.signIn('owner@x.test')).status).toBe(200);
  });

  it('creates nothing when a used token is sent again', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');
    expect((await rig.reset(token)).status).toBe(200);

    const again = await rig.reset(token);

    expect(again.status).toBe(400);
    expect(again.headers.getSetCookie()).toEqual([]);
    expect(await rig.sessionsOf(ownerId)).toBe(1);
  });

  it('creates nothing for a password the server refuses', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.post('/api/auth/reset-password', { newPassword: 'short', token }, rig.browser());

    expect(reset.status).toBe(400);
    expect(reset.headers.getSetCookie()).toEqual([]);
    expect(await rig.sessionsOf(ownerId)).toBe(0);
    expect((await rig.reset(token)).status).toBe(200);
  });

  it('signs in exactly one of two requests that race on the same token', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');

    const [first, second] = await Promise.all([rig.reset(token), rig.reset(token)]);

    expect([first.status, second.status].sort()).toEqual([200, 400]);
    const winner = first.status === 200 ? first : second;
    const loser = first.status === 200 ? second : first;
    expect(cookiePair(winner, rig.sessionCookieName)).toBeDefined();
    expect(loser.headers.getSetCookie()).toEqual([]);
    expect(await rig.sessionsOf(ownerId)).toBe(1);
  });

  it.each([
    ['a cross-site request', { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }],
    ['a request from another origin', { 'content-type': 'application/json', origin: 'https://evil.example' }],
    ['a same-site but cross-origin request', { 'content-type': 'application/json', 'sec-fetch-site': 'same-site', origin: HTTP }]
  ])('saves the password but signs nobody in on %s', async (_name, headers) => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token, { ...headers, cookie: rig.binding! });

    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: false });
    expect(await rig.sessionsOf(ownerId)).toBe(0);
    expect((await rig.signIn('owner@x.test', NEW_PASSWORD)).status).toBe(200);
    expect(reset.headers.getSetCookie().some((entry) => entry.startsWith(`${rig.sessionCookieName}=`))).toBe(false);
  });

  it('confirms the address and signs in a user who never confirmed it', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner', { verified: false });
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token);

    expect(await reset.json()).toEqual({ status: true, signedIn: true, otherSession: false });
    const body = (await (await rig.get('/api/auth/get-session', cookiePair(reset, rig.sessionCookieName))).json()) as { user: { id: string; emailVerified: boolean } };
    expect(body.user).toMatchObject({ id: ownerId, emailVerified: true });
  });

  it('expires the verify-binding cookie the browser carried', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner', { verified: false });
    const binding = `testosaurus.verify_binding=${await issueVerifyBinding(SECRET, ownerId)}`;
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.post('/api/auth/reset-password', { newPassword: NEW_PASSWORD, token }, rig.browser({ cookies: [binding] }));

    const entry = reset.headers.getSetCookie().find((candidate) => candidate.startsWith('testosaurus.verify_binding='))!;
    expect(entry).toMatch(/Max-Age=0/);
  });

  it('mails a link that works for the hour the reset page promises', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    await rig.requestReset('owner@x.test');

    const row = (await rig.db.prepare("SELECT createdAt, expiresAt FROM verification WHERE identifier LIKE 'reset-password:%'").first()) as { createdAt: string; expiresAt: string };

    expect(EMAIL_LINK_TTL_SECONDS).toBe(3600);
    expect((new Date(row.expiresAt).getTime() - new Date(row.createdAt).getTime()) / 1000).toBeCloseTo(EMAIL_LINK_TTL_SECONDS, -1);
  });

  it('P1: a link forwarded from another account signs nobody in, in a browser that never asked for it', async () => {
    const rig = await newRig(HTTPS);
    const attackerId = await seedUser(rig.db, 'attacker@x.test', PASSWORD, 'Attacker');
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'Victim');
    const token = await rig.requestReset('attacker@x.test');

    const reset = await rig.reset(token, rig.browser({ binding: null }));

    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: false });
    expect(reset.headers.getSetCookie().some((entry) => entry.startsWith(`${rig.sessionCookieName}=`))).toBe(false);
    expect(await rig.sessionsOf(attackerId)).toBe(0);
  });

  it('signs nobody in when the browser asked for a reset of a different address', async () => {
    const rig = await newRig();
    const attackerId = await seedUser(rig.db, 'attacker@x.test', PASSWORD, 'Attacker');
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'Victim');
    await rig.requestReset('victim@x.test');
    const victimsBinding = rig.binding;
    const token = await rig.requestReset('attacker@x.test');

    const reset = await rig.reset(token, rig.browser({ binding: victimsBinding }));

    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: false });
    expect(await rig.sessionsOf(attackerId)).toBe(0);
  });

  it('matches the binding to the address whatever its case or spacing', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');
    const mixed = `${rig.base === HTTPS ? '__Host-' : ''}testosaurus.reset_binding=${await issueResetBinding(SECRET, '  Owner@X.test ')}`;

    const reset = await rig.reset(token, rig.browser({ binding: mixed }));

    expect(await reset.json()).toEqual({ status: true, signedIn: true, otherSession: false });
  });

  it('signs nobody in on an expired binding', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');
    const expired = `testosaurus.reset_binding=${await issueResetBinding(SECRET, 'owner@x.test', Date.now() - 2 * EMAIL_LINK_TTL_SECONDS * 1000)}`;

    const reset = await rig.reset(token, rig.browser({ binding: expired }));

    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: false });
  });

  it('signs nobody in on a tampered binding', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');
    const value = rig.binding!;
    const tampered = value.slice(0, -1) + (value.endsWith('0') ? '1' : '0');

    const reset = await rig.reset(token, rig.browser({ binding: tampered }));

    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: false });
  });

  it('expires the reset binding once the reset is done', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token);

    const entry = reset.headers.getSetCookie().find((candidate) => candidate.startsWith('testosaurus.reset_binding='))!;
    expect(entry).toMatch(/Max-Age=0/);
  });

  it('sets the same binding cookie for an address nobody has, and none for a cross-site request', async () => {
    const rig = await newRig(HTTPS);
    await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const attributes = (response: Response) => response.headers.getSetCookie().map((entry) => entry.replace(/=[^;]*/, '='));

    const known = await rig.post('/api/auth/request-password-reset', { email: 'owner@x.test', redirectTo: `${rig.base}/dashboard/` });
    const unknown = await rig.post('/api/auth/request-password-reset', { email: 'nobody@x.test', redirectTo: `${rig.base}/dashboard/` });
    const crossSite = await rig.post('/api/auth/request-password-reset', { email: 'owner@x.test', redirectTo: `${rig.base}/dashboard/` }, { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' });

    expect(attributes(unknown)).toEqual(attributes(known));
    expect(attributes(known)).toHaveLength(1);
    expect(attributes(known)[0]).toMatch(/^__Host-testosaurus\.reset_binding=; Max-Age=3600; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    expect(cookiePair(known, '__Host-testosaurus.reset_binding')).not.toBe(cookiePair(unknown, '__Host-testosaurus.reset_binding'));
    expect(crossSite.headers.getSetCookie().some((entry) => entry.includes('reset_binding'))).toBe(false);
  });

  it.each([
    ['junk before a valid session', (valid: string, junk: string) => `${junk}; ${valid}`],
    ['a valid session before junk', (valid: string, junk: string) => `${valid}; ${junk}`]
  ])('treats two session cookies as another account (%s)', async (_name, combine) => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    await seedUser(rig.db, 'other@x.test', PASSWORD, 'Other');
    const othersCookie = await signedInCookie(rig, 'other@x.test');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token, rig.browser({ cookies: [combine(othersCookie, `${rig.sessionCookieName}=junk.value`)] }));

    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: true });
    expect(await rig.sessionsOf(ownerId)).toBe(0);
    expect(await sessionEmail(rig, othersCookie)).toBe('other@x.test');
  });

  it.each([
    ['a pre-P39 prefixed name', '__Secure-better-auth.session_token=stale.value'],
    ['the plain name', 'better-auth.session_token=stale.value']
  ])('still signs in the same account when an old-name session cookie sits next to its own (%s)', async (_name, oldCookie) => {
    const rig = await newRig(HTTPS);
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner');
    const own = await signedInCookie(rig, 'owner@x.test');
    const token = await rig.requestReset('owner@x.test');

    const reset = await rig.reset(token, rig.browser({ cookies: [oldCookie, own] }));

    expect(await reset.json()).toEqual({ status: true, signedIn: true, otherSession: false });
    expect(await rig.sessionsOf(ownerId)).toBe(1);
  });

  it('does not take a verify-binding value for a reset binding', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'owner@x.test', PASSWORD, 'Owner', { verified: false });
    const token = await rig.requestReset('owner@x.test');
    const verifyValue = await issueVerifyBinding(SECRET, ownerId);

    const reset = await rig.reset(token, rig.browser({ binding: `testosaurus.reset_binding=${verifyValue}` }));

    expect(await reset.json()).toEqual({ status: true, signedIn: false, otherSession: false });
    expect(await rig.sessionsOf(ownerId)).toBe(0);
  });
});
