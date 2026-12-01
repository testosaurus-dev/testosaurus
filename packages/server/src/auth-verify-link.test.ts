import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmailVerificationToken } from 'better-auth/api';
import { signJWT } from 'better-auth/crypto';
import { createTestD1, seedUser } from './test-env';
import { createAuth } from './auth';
import { issueVerifyBinding } from './auth-binding';
import type { Env } from './types';

const HTTP = 'http://localhost:8787';
const HTTPS = 'https://testosaurus.dev';
const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const PASSWORD = 'password123';
const BETA = 'a'.repeat(64);
const BINDING = 'testosaurus.verify_binding';
const SECURE_BINDING = '__Host-testosaurus.verify_binding';
const SESSION = 'better-auth.session_token';
const HOST_SESSION = '__Host-better-auth.session_token';
const HOST_DONT_REMEMBER = '__Host-better-auth.dont_remember';
const SECURE_PREFIXED_SESSION = '__Secure-better-auth.session_token';
const VERIFY_LINK = /https?:\/\/[^\s"<>]*verify-email\?token=[^\s"<>]+/;
const RESET_LINK = /https?:\/\/[^\s"<>]*\/reset-password\/[^\s"<>]+/;
const CONNECT_CALLBACK = `${HTTP}/dashboard/?connect=BCDFGHJK&agent=claude-code`;
const FULL_CALLBACK = `${HTTP}/dashboard/?connect=BCDFGHJK&agent=claude-code&betaInvite=${BETA}`;
const KEPT_CALLBACK = `${HTTP}/dashboard/?betaInvite=${BETA}`;
const CARRIED_CALLBACK = `${HTTP}/dashboard/?betaInvite=${BETA}&connect=BCDFGHJK&agent=claude-code`;

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

interface Call {
  json?: Record<string, unknown>;
  cookies?: string[];
  headers?: Record<string, string>;
}

interface Rig {
  base: string;
  db: Env['DB'];
  sent: Mail[];
  auth: ReturnType<typeof createAuth>;
  send(target: string, call?: Call): Promise<Response>;
  signUp(email: string, callbackURL?: string, call?: Call): Promise<Response>;
  signIn(email: string, call?: Call): Promise<Response>;
  resend(email: string, callbackURL?: string, call?: Call): Promise<Response>;
  mailTo(address: string, subject?: string): Mail;
  linkTo(address: string): string;
  userId(email: string): Promise<string>;
  sessionsOf(userId: string): Promise<number>;
  emailVerified(email: string): Promise<boolean>;
  adapter(): Promise<{ findUserByEmail: (email: string) => Promise<unknown> }>;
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
    send(target, call = {}) {
      const headers = new Headers(call.headers);
      if (call.cookies && call.cookies.length > 0) headers.set('cookie', call.cookies.join('; '));
      if (call.json) headers.set('content-type', 'application/json');
      const url = target.startsWith('http') ? target : `${base}${target}`;
      return auth.handler(new Request(url, { method: call.json ? 'POST' : 'GET', headers, body: call.json ? JSON.stringify(call.json) : undefined }));
    },
    signUp(address, callbackURL, call = {}) {
      return rig.send('/api/auth/sign-up/email', { ...call, json: { email: address, password: PASSWORD, name: 'Tester', ...(callbackURL ? { callbackURL } : {}) } });
    },
    signIn(address, call = {}) {
      return rig.send('/api/auth/sign-in/email', { ...call, json: { email: address, password: PASSWORD } });
    },
    resend(address, callbackURL, call = {}) {
      return rig.send('/api/auth/send-verification-email', { ...call, json: { email: address, ...(callbackURL ? { callbackURL } : {}) } });
    },
    mailTo(address, subject = 'Confirm your email for Testosaurus') {
      const found = [...sent].reverse().find((message) => message.to === address && message.subject === subject);
      expect(found, `${subject} to ${address}`).toBeDefined();
      return found!;
    },
    linkTo(address) {
      return VERIFY_LINK.exec(rig.mailTo(address).text)![0];
    },
    async userId(address) {
      return ((await db.prepare('SELECT id FROM user WHERE email = ?').bind(address).first()) as { id: string }).id;
    },
    async sessionsOf(userId) {
      return ((await db.prepare('SELECT COUNT(*) AS c FROM session WHERE userId = ?').bind(userId).first()) as { c: number }).c;
    },
    async emailVerified(address) {
      return ((await db.prepare('SELECT emailVerified FROM user WHERE email = ?').bind(address).first()) as { emailVerified: number }).emailVerified === 1;
    },
    async adapter() {
      return (await auth.$context).internalAdapter as unknown as { findUserByEmail: (email: string) => Promise<unknown> };
    }
  };
  return rig;
}

function cookieEntry(response: Response, name: string): string | undefined {
  return response.headers.getSetCookie().find((entry) => entry.startsWith(`${name}=`));
}

function cookiePair(response: Response, name: string): string {
  const entry = cookieEntry(response, name);
  expect(entry, `Set-Cookie for ${name}`).toBeDefined();
  return entry!.split(';')[0];
}

function expiresAt(pair: string): number {
  return Number(pair.split('=')[1].split('.')[0]);
}

function hasNoSession(response: Response): boolean {
  return !response.headers.getSetCookie().some((entry) => entry.startsWith(`${SESSION}=`) || entry.startsWith(`${HOST_SESSION}=`));
}

async function sessionEmail(rig: Rig, cookie: string): Promise<string | null> {
  const response = await rig.send('/api/auth/get-session', { cookies: [cookie] });
  const body = (await response.json()) as { user?: { email: string; emailVerified: boolean } } | null;
  return body?.user?.email ?? null;
}

async function signedInCookie(rig: Rig, address: string): Promise<string> {
  const response = await rig.signIn(address);
  expect(response.status).toBe(200);
  return cookiePair(response, rig.base === HTTPS ? HOST_SESSION : SESSION);
}

function callbackOf(link: string): string | null {
  return new URL(link).searchParams.get('callbackURL');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the binding cookie that sign-up, an unverified sign-in and a resend set', () => {
  it('is the only cookie sign-up sets, with the attributes the design fixes', async () => {
    const rig = await newRig();

    const signUp = await rig.signUp('new@x.test', FULL_CALLBACK);

    expect(signUp.status).toBe(200);
    expect(signUp.headers.getSetCookie()).toHaveLength(1);
    expect(signUp.headers.getSetCookie()[0]).toMatch(new RegExp(`^${BINDING}=\\d{10}\\.[0-9a-f]{64}; Max-Age=3600; Path=/; HttpOnly; SameSite=Lax$`));
    expect(hasNoSession(signUp)).toBe(true);
    expect(((await signUp.json()) as { token: string | null }).token).toBeNull();
  });

  it('is set with the same name and attributes when the address already has an account', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'taken@x.test', PASSWORD, 'T', { verified: false });

    const fresh = await rig.signUp('fresh@x.test');
    const taken = await rig.signUp('taken@x.test');

    expect(taken.status).toBe(200);
    expect(taken.headers.getSetCookie()).toHaveLength(1);
    expect(taken.headers.getSetCookie()[0].replace(/=[^;]*/, '=')).toBe(fresh.headers.getSetCookie()[0].replace(/=[^;]*/, '='));
  });

  it('never signs in the account that already existed', async () => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, 'taken@x.test', PASSWORD, 'T', { verified: false });
    const taken = await rig.signUp('taken@x.test');
    const token = await createEmailVerificationToken(SECRET, 'taken@x.test');

    const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`, { cookies: [cookiePair(taken, BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
    expect(hasNoSession(opened)).toBe(true);
    expect(await rig.sessionsOf(ownerId)).toBe(0);
  });

  it('is set by an unverified sign-in that answers 403, and not by a wrong password', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'pending@x.test', PASSWORD, 'P', { verified: false });

    const wrong = await rig.send('/api/auth/sign-in/email', { json: { email: 'pending@x.test', password: 'not-the-password' } });
    const refused = await rig.signIn('pending@x.test');

    expect(wrong.status).toBe(401);
    expect(wrong.headers.getSetCookie()).toEqual([]);
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code: string }).code).toBe('EMAIL_NOT_VERIFIED');
    expect(refused.headers.getSetCookie()).toHaveLength(1);
    expect(cookieEntry(refused, BINDING)).toMatch(/Max-Age=3600; Path=\/; HttpOnly; SameSite=Lax$/);
  });

  it('is not set for a sign-in that is already verified, for a sign-in of an unknown address or by a bad sign-up', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'done@x.test', PASSWORD, 'D');

    const verified = await rig.signIn('done@x.test');
    const unknown = await rig.send('/api/auth/sign-in/email', { json: { email: 'ghost@x.test', password: PASSWORD } });
    const disposable = await rig.signUp('someone@mailinator.com');

    expect(cookieEntry(verified, BINDING)).toBeUndefined();
    expect(unknown.status).toBe(401);
    expect(unknown.headers.getSetCookie()).toEqual([]);
    expect(disposable.status).toBe(400);
    expect(disposable.headers.getSetCookie()).toEqual([]);
  });
});

describe('opening a confirmation link', () => {
  it('in the browser that signed up verifies the address, signs that browser in, lands on the dashboard with the beta invitation, connect and agent, and expires the binding', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('tab@x.test', FULL_CALLBACK);

    const opened = await rig.send(rig.linkTo('tab@x.test'), { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(CARRIED_CALLBACK);
    expect(opened.headers.getSetCookie()).toHaveLength(2);
    const session = cookiePair(opened, SESSION);
    expect(cookieEntry(opened, BINDING)).toBe(`${BINDING}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);
    const state = await rig.send('/api/auth/get-session', { cookies: [session] });
    expect(((await state.json()) as { user: { email: string; emailVerified: boolean } }).user).toMatchObject({ email: 'tab@x.test', emailVerified: true });
    expect(await rig.sessionsOf(await rig.userId('tab@x.test'))).toBe(1);
  });

  it('mails a sign-up link whose callback keeps connect and agent next to the beta invitation', async () => {
    const rig = await newRig();

    await rig.signUp('mailed@x.test', FULL_CALLBACK);

    expect(callbackOf(rig.linkTo('mailed@x.test'))).toBe(CARRIED_CALLBACK);
  });

  it('lands the tab that confirms on the connect approval address, with the lower-case hyphenated code kept as typed', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('hyphen@x.test', `${HTTP}/dashboard/?connect=bcdf-ghjk&agent=cursor`);

    const opened = await rig.send(rig.linkTo('hyphen@x.test'), { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?connect=bcdf-ghjk&agent=cursor`);
    expect(cookieEntry(opened, SESSION)).toBeDefined();
  });

  it.each([
    ['a code with a forbidden letter', 'connect=AEIOUBCD&agent=codex', 'agent=codex'],
    ['a code that is too short', 'connect=BCDFGHJ&agent=codex', 'agent=codex'],
    ['a code that is too long', 'connect=BCDFGHJKL&agent=codex', 'agent=codex'],
    ['a code with two hyphens', 'connect=BC-DF-GHJK&agent=codex', 'agent=codex'],
    ['a code with a space', 'connect=BCDF%20GHJK&agent=codex', 'agent=codex'],
    ['an agent outside the list', 'connect=BCDFGHJK&agent=evil', 'connect=BCDFGHJK'],
    ['an agent in another case', 'connect=BCDFGHJK&agent=Codex', 'connect=BCDFGHJK']
  ])('drops %s from the callback it mails', async (_name, query, kept) => {
    const rig = await newRig();

    await rig.signUp('invalid@x.test', `${HTTP}/dashboard/?${query}`);

    expect(callbackOf(rig.linkTo('invalid@x.test'))).toBe(kept === '' ? `${HTTP}/dashboard/` : `${HTTP}/dashboard/?${kept}`);
  });

  it('keeps the first valid connect value of a repeated parameter', async () => {
    const rig = await newRig();

    await rig.signUp('twice@x.test', `${HTTP}/dashboard/?connect=nope&connect=BCDFGHJK&connect=ZZZZZZZZ`);

    expect(callbackOf(rig.linkTo('twice@x.test'))).toBe(`${HTTP}/dashboard/?connect=BCDFGHJK`);
  });

  it('keeps a workspace invitation next to connect', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('team@x.test', `${HTTP}/dashboard/?invite=${'b'.repeat(32)}&connect=BCDFGHJK&agent=codex`);

    const opened = await rig.send(rig.linkTo('team@x.test'), { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?invite=${'b'.repeat(32)}&connect=BCDFGHJK&agent=codex`);
  });

  it('signs in any tab of that browser, and the workspace invitation the sign-up carried survives on the landing', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('tab@x.test', `${HTTP}/dashboard/?invite=${'b'.repeat(32)}&betaInvite=${BETA}`);

    const opened = await rig.send(rig.linkTo('tab@x.test'), { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.headers.get('location')).toBe(`${KEPT_CALLBACK}&invite=${'b'.repeat(32)}`);
    expect(cookieEntry(opened, SESSION)).toBeDefined();
  });

  it('in a browser with no binding verifies the address, signs nobody in and ignores the callback', async () => {
    const rig = await newRig();
    await rig.signUp('stranger@x.test', FULL_CALLBACK);

    const opened = await rig.send(rig.linkTo('stranger@x.test'));

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(await rig.emailVerified('stranger@x.test')).toBe(true);
    expect(await rig.sessionsOf(await rig.userId('stranger@x.test'))).toBe(0);
  });

  it('in a browser with no binding never lands on connect, also when the link carries a valid code', async () => {
    const rig = await newRig();
    await rig.signUp('stranger2@x.test', CONNECT_CALLBACK);
    expect(callbackOf(rig.linkTo('stranger2@x.test'))).toBe(CONNECT_CALLBACK);

    const opened = await rig.send(rig.linkTo('stranger2@x.test'));

    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
    expect(opened.headers.getSetCookie()).toEqual([]);
  });

  describe.each([
    ['another account binding', async (rig: Rig) => cookiePair(await rig.signUp('other@x.test'), BINDING)],
    ['an expired binding', async (rig: Rig) => `${BINDING}=${await issueVerifyBinding(SECRET, await rig.userId('target@x.test'), Date.now() - 2 * 3600_000)}`],
    ['a tampered binding', async (rig: Rig) => {
      const value = (await issueVerifyBinding(SECRET, await rig.userId('target@x.test'))).split('.');
      return `${BINDING}=${value[0]}.${value[1].slice(0, -1)}${value[1].endsWith('0') ? '1' : '0'}`;
    }],
    ['a binding made with another secret', async (rig: Rig) => `${BINDING}=${await issueVerifyBinding(`${SECRET}-other`, await rig.userId('target@x.test'))}`],
    ['a malformed binding', async () => `${BINDING}=abc`],
    ['an empty binding', async () => `${BINDING}=`]
  ])('with %s', (_name, makeCookie) => {
    it('behaves like a browser with no binding', async () => {
      const rig = await newRig();
      await rig.signUp('target@x.test', FULL_CALLBACK);
      const cookie = await makeCookie(rig);

      const opened = await rig.send(rig.linkTo('target@x.test'), { cookies: [cookie] });

      expect(opened.status).toBe(302);
      expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
      expect(opened.headers.getSetCookie()).toEqual([]);
      expect(await rig.emailVerified('target@x.test')).toBe(true);
      expect(await rig.sessionsOf(await rig.userId('target@x.test'))).toBe(0);
    });
  });

  describe('in a browser that is signed in as someone else', () => {
    it.each([
      ['no binding', false],
      ['a binding that matches the link account', true]
    ])('with %s creates no session, keeps the old one and ignores the callback', async (_name, withBinding) => {
      const rig = await newRig();
      await seedUser(rig.db, 'victim@x.test', PASSWORD, 'Victim');
      const victimCookie = await signedInCookie(rig, 'victim@x.test');
      const attackerSignUp = await rig.signUp('attacker@x.test', CONNECT_CALLBACK, { headers: { 'cf-connecting-ip': '198.51.100.9' } });
      const cookies = withBinding ? [victimCookie, cookiePair(attackerSignUp, BINDING)] : [victimCookie];

      const opened = await rig.send(rig.linkTo('attacker@x.test'), { cookies });

      expect(opened.status).toBe(302);
      expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
      expect(opened.headers.getSetCookie()).toEqual([]);
      expect(await sessionEmail(rig, victimCookie)).toBe('victim@x.test');
      expect(await rig.emailVerified('attacker@x.test')).toBe(true);
      expect(await rig.sessionsOf(await rig.userId('attacker@x.test'))).toBe(0);
    });
  });

  it('a second time in a browser that is already signed in to that account keeps only the invitation, drops connect and agent, and adds the confirmation marker', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('again@x.test', FULL_CALLBACK);
    const link = rig.linkTo('again@x.test');
    const first = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });
    const session = cookiePair(first, SESSION);

    const second = await rig.send(link, { cookies: [session] });

    expect(second.status).toBe(302);
    expect(second.headers.get('location')).toBe(`${HTTP}/dashboard/?betaInvite=${BETA}&emailConfirmed=1`);
    expect(second.headers.getSetCookie()).toEqual([]);
    expect(await sessionEmail(rig, session)).toBe('again@x.test');
    expect(await rig.sessionsOf(await rig.userId('again@x.test'))).toBe(1);
  });

  it('for an address verified earlier, for example by a mail scanner, still signs in the browser that holds the binding', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('scanned@x.test', FULL_CALLBACK);
    const link = rig.linkTo('scanned@x.test');
    await rig.send(link);
    expect(await rig.emailVerified('scanned@x.test')).toBe(true);

    const opened = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(CARRIED_CALLBACK);
    expect(cookieEntry(opened, SESSION)).toBeDefined();
    expect(cookieEntry(opened, BINDING)).toContain('Max-Age=0');
  });

  it('that carries no callback signs in the right browser and answers status true', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('plain@x.test');
    const token = await createEmailVerificationToken(SECRET, 'plain@x.test');

    const opened = await rig.send(`/api/auth/verify-email?token=${token}`, { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.status).toBe(200);
    expect(((await opened.json()) as { status: boolean }).status).toBe(true);
    expect(cookieEntry(opened, SESSION)).toBeDefined();
  });

  it('that carries no callback and no binding verifies and signs nobody in', async () => {
    const rig = await newRig();
    await rig.signUp('plain@x.test');
    const token = await createEmailVerificationToken(SECRET, 'plain@x.test');

    const opened = await rig.send(`/api/auth/verify-email?token=${token}`);

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
    expect(opened.headers.getSetCookie()).toEqual([]);
  });

  it('that repeats the callback parameter signs nobody in and lands on the confirmation marker', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('twice@x.test');
    const token = await createEmailVerificationToken(SECRET, 'twice@x.test');

    const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}&callbackURL=${encodeURIComponent(FULL_CALLBACK)}`, { cookies: [cookiePair(signUp, BINDING)] });

    expect(hasNoSession(opened)).toBe(true);
    expect(opened.headers.get('location') ?? '').not.toContain('connect=');
  });

  it('that carries no token answers 400 and sets no cookie', async () => {
    const rig = await newRig();

    const opened = await rig.send(`/api/auth/verify-email?callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`);

    expect(opened.status).toBe(400);
    expect(opened.headers.getSetCookie()).toEqual([]);
  });
});

describe('a link that cannot be used', () => {
  it('with a bad token lands on the dashboard with INVALID_TOKEN, whatever callback it carries', async () => {
    const rig = await newRig();

    const opened = await rig.send(`/api/auth/verify-email?token=garbage&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`);

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=INVALID_TOKEN`);
    expect(opened.headers.getSetCookie()).toEqual([]);
  });

  it('with an expired token lands on the dashboard with TOKEN_EXPIRED', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('late@x.test', CONNECT_CALLBACK);
    const token = await createEmailVerificationToken(SECRET, 'late@x.test', undefined, -10);

    const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`, { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=TOKEN_EXPIRED`);
    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(await rig.emailVerified('late@x.test')).toBe(false);
  });

  it('for an address with no account lands on the dashboard with USER_NOT_FOUND', async () => {
    const rig = await newRig();
    const token = await createEmailVerificationToken(SECRET, 'ghost@x.test');

    const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`);

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=USER_NOT_FOUND`);
    expect(opened.headers.getSetCookie()).toEqual([]);
  });

  it('fails closed when the account lookup breaks: it lands on the dashboard with no callback and no session', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('broken@x.test', FULL_CALLBACK);
    const link = rig.linkTo('broken@x.test');
    const adapter = await rig.adapter();
    vi.spyOn(adapter, 'findUserByEmail').mockRejectedValue(new Error('lookup down'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const opened = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify`);
    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(logged).toHaveBeenCalledWith(JSON.stringify({ event: 'auth.binding_failed', step: 'verify-email.before' }));
  });

  it('signs nobody in when the account vanishes between the two lookups, even though the callback matches', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('vanish@x.test', FULL_CALLBACK);
    const link = rig.linkTo('vanish@x.test');
    const adapter = await rig.adapter();
    const real = adapter.findUserByEmail.bind(adapter);
    vi.spyOn(adapter, 'findUserByEmail').mockImplementationOnce(real).mockResolvedValueOnce(null);

    const opened = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${CARRIED_CALLBACK}&link=verify&error=USER_NOT_FOUND`);
    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(await rig.sessionsOf(await rig.userId('vanish@x.test'))).toBe(0);
  });

  it('signs nobody in when session creation fails after a good verification, and logs a step without any value', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('nosession@x.test', FULL_CALLBACK);
    const link = rig.linkTo('nosession@x.test');
    const context = await rig.auth.$context;
    vi.spyOn(context.internalAdapter, 'createSession').mockRejectedValue(new Error('session store down'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const opened = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });

    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(await rig.emailVerified('nosession@x.test')).toBe(true);
    expect(logged).toHaveBeenCalledWith(JSON.stringify({ event: 'auth.binding_failed', step: 'verify-email.after' }));
    expect(JSON.stringify(logged.mock.calls)).not.toContain(cookiePair(signUp, BINDING).split('=')[1]);
  });
});

describe('an email-change link', () => {
  const OWNER = 'owner@x.test';

  async function changeLink(rig: Rig): Promise<{ link: string; session: string; ownerId: string }> {
    const ownerId = await seedUser(rig.db, OWNER, PASSWORD, 'Owner');
    const session = await signedInCookie(rig, OWNER);
    const change = await rig.send('/api/auth/change-email', { json: { newEmail: 'elsewhere@y.test', currentPassword: PASSWORD, callbackURL: `${HTTP}/dashboard/` }, cookies: [session] });
    expect(change.status).toBe(200);
    return { link: VERIFY_LINK.exec(rig.mailTo('elsewhere@y.test', 'Confirm your new Testosaurus sign-in email').text)![0], session, ownerId };
  }

  it('opened with a valid binding and no session is refused and sets no cookie', async () => {
    const rig = await newRig();
    const { link, ownerId } = await changeLink(rig);
    const binding = `${BINDING}=${await issueVerifyBinding(SECRET, ownerId)}`;

    const opened = await rig.send(link, { cookies: [binding] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=INVALID_TOKEN`);
    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(await rig.userId(OWNER)).toBe(ownerId);
  });

  it('opened in the signed-in browser still changes the address', async () => {
    const rig = await newRig();
    const { link, session } = await changeLink(rig);

    const opened = await rig.send(link, { cookies: [session] });

    expect(opened.status).toBe(302);
    expect(await rig.userId('elsewhere@y.test')).toBeTruthy();
  });

  describe('that is forged for a signed-in victim', () => {
    const PLANTED = [
      ['a connect code', '/dashboard/?connect=BCDFGHJK&agent=claude-code'],
      ['an absolute workspace invitation and a view', `${HTTP}/dashboard/?invite=${'f'.repeat(64)}&view=billing`],
      ['the connect redirect', '/connect?code=BCDFGHJK']
    ] as const;

    function base64Url(text: string): string {
      return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function unsignedChangeToken(email: string): string {
      const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      const payload = base64Url(JSON.stringify({ email, updateTo: 'whatever@evil.example', exp: Math.floor(Date.now() / 1000) + 3600 }));
      return `${header}.${payload}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    }

    it.each(PLANTED)('lands on INVALID_TOKEN without %s, whatever the session', async (_name, planted) => {
      const rig = await newRig();
      await seedUser(rig.db, OWNER, PASSWORD, 'Owner');
      const session = await signedInCookie(rig, OWNER);
      const token = unsignedChangeToken(OWNER);

      for (const cookies of [[], [session]]) {
        const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(planted)}`, { cookies });

        expect(opened.status).toBe(302);
        expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=INVALID_TOKEN`);
        expect(opened.headers.getSetCookie()).toEqual([]);
      }
    });

    it('lands on INVALID_TOKEN for a token signed with another secret, too', async () => {
      const rig = await newRig();
      await seedUser(rig.db, OWNER, PASSWORD, 'Owner');
      const session = await signedInCookie(rig, OWNER);
      const token = await signJWT({ email: OWNER, updateTo: 'whatever@evil.example' }, `${SECRET}-other`, 3600);

      const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`, { cookies: [session] });

      expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=INVALID_TOKEN`);
      expect(await rig.userId(OWNER)).toBeTruthy();
    });

    it('keeps the expiry message of a genuine but expired change link and still drops the planted callback', async () => {
      const rig = await newRig();
      await seedUser(rig.db, OWNER, PASSWORD, 'Owner');
      const session = await signedInCookie(rig, OWNER);
      const token = await createEmailVerificationToken(SECRET, OWNER, 'elsewhere@y.test', -10);

      const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`, { cookies: [session] });

      expect(opened.status).toBe(302);
      expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=TOKEN_EXPIRED`);
    });
  });

  it.each([
    ['a list', ['elsewhere@y.test']],
    ['a number', 5]
  ])('is refused when it carries updateTo as %s, which the email-change guard does not recognise', async (_name, updateTo) => {
    const rig = await newRig();
    const ownerId = await seedUser(rig.db, OWNER, PASSWORD, 'Owner');
    const token = await signJWT({ email: OWNER, updateTo }, SECRET, 3600);
    const binding = `${BINDING}=${await issueVerifyBinding(SECRET, ownerId)}`;
    const session = await signedInCookie(rig, OWNER);

    for (const cookies of [[], [binding], [session], [session, binding]]) {
      const opened = await rig.send(`/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`, { cookies });

      expect(opened.status).toBe(302);
      expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=INVALID_TOKEN`);
      expect(opened.headers.getSetCookie()).toEqual([]);
    }
    expect(await rig.userId(OWNER)).toBe(ownerId);
  });
});

describe('a resend', () => {
  async function pendingUser(rig: Rig, address: string): Promise<string> {
    return seedUser(rig.db, address, PASSWORD, 'Pending', { verified: false });
  }

  it('refreshes a matching binding with a later expiry, and answers the same body as without one', async () => {
    const rig = await newRig();
    const userId = await pendingUser(rig, 'again@x.test');
    const older = `${BINDING}=${await issueVerifyBinding(SECRET, userId, Date.now() - 60_000)}`;

    const refreshed = await rig.resend('again@x.test', undefined, { cookies: [older] });

    expect(refreshed.status).toBe(200);
    expect(refreshed.headers.getSetCookie()).toHaveLength(1);
    expect(refreshed.headers.getSetCookie()[0]).toMatch(new RegExp(`^${BINDING}=\\d{10}\\.[0-9a-f]{64}; Max-Age=3600; Path=/; HttpOnly; SameSite=Lax$`));
    expect(expiresAt(cookiePair(refreshed, BINDING))).toBeGreaterThan(expiresAt(older));
  });

  it('sets nothing without a binding and for a binding that belongs to another account, and the body never differs', async () => {
    const rig = await newRig();
    const userId = await pendingUser(rig, 'again@x.test');
    const otherId = await pendingUser(rig, 'other@x.test');
    const matching = `${BINDING}=${await issueVerifyBinding(SECRET, userId)}`;
    const foreign = `${BINDING}=${await issueVerifyBinding(SECRET, otherId)}`;

    const refreshed = await rig.resend('again@x.test', undefined, { cookies: [matching] });
    const bare = await rig.resend('again@x.test');
    const mismatched = await rig.resend('again@x.test', undefined, { cookies: [foreign] });
    const lateId = await pendingUser(rig, 'late@x.test');
    const expired = await rig.resend('late@x.test', undefined, { cookies: [`${BINDING}=${await issueVerifyBinding(SECRET, lateId, Date.now() - 2 * 3600_000)}`] });
    const unknown = await rig.resend('ghost@x.test', undefined, { cookies: [matching] });

    expect(bare.headers.getSetCookie()).toEqual([]);
    expect(mismatched.headers.getSetCookie()).toEqual([]);
    expect(expired.headers.getSetCookie()).toEqual([]);
    expect(unknown.headers.getSetCookie()).toEqual([]);
    const bodies = await Promise.all([refreshed, bare, mismatched, expired, unknown].map((response) => response.text()));
    expect(new Set(bodies)).toEqual(new Set(['{"status":true}']));
  });

  it('never creates a binding for an address, even a verified one, when the browser holds none', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'done@x.test', PASSWORD, 'D');
    await pendingUser(rig, 'pending@x.test');

    const verified = await rig.resend('done@x.test');
    const pending = await rig.resend('pending@x.test');

    expect(verified.headers.getSetCookie()).toEqual([]);
    expect(pending.headers.getSetCookie()).toEqual([]);
  });

  it('does not refresh a binding of an account that is already verified', async () => {
    const rig = await newRig();
    const userId = await seedUser(rig.db, 'done@x.test', PASSWORD, 'D');

    const resent = await rig.resend('done@x.test', undefined, { cookies: [`${BINDING}=${await issueVerifyBinding(SECRET, userId)}`] });

    expect(resent.headers.getSetCookie()).toEqual([]);
  });

  it('sets nothing when the resend itself fails', async () => {
    const rig = await newRig();
    const userId = await pendingUser(rig, 'again@x.test');
    rig.sent.length = 0;
    vi.spyOn(await rig.adapter(), 'findUserByEmail').mockRejectedValue(new Error('lookup down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const resent = await rig.resend('again@x.test', undefined, { cookies: [`${BINDING}=${await issueVerifyBinding(SECRET, userId)}`] });

    expect(resent.status).toBeGreaterThanOrEqual(400);
    expect(resent.headers.getSetCookie()).toEqual([]);
  });

  it('the link it mails signs in the browser that holds the refreshed binding', async () => {
    const rig = await newRig();
    const userId = await pendingUser(rig, 'again@x.test');
    const refreshed = await rig.resend('again@x.test', FULL_CALLBACK, { cookies: [`${BINDING}=${await issueVerifyBinding(SECRET, userId)}`] });

    const opened = await rig.send(rig.linkTo('again@x.test'), { cookies: [cookiePair(refreshed, BINDING)] });

    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?betaInvite=${BETA}`);
    expect(cookieEntry(opened, SESSION)).toBeDefined();
  });
});

describe('requests that do not come from a same-origin browser page', () => {
  const FOREIGN = [
    ['an Origin of another site', { origin: 'https://evil.example' }],
    ['the Origin null', { origin: 'null' }],
    ['Sec-Fetch-Site cross-site', { 'sec-fetch-site': 'cross-site' }],
    ['Sec-Fetch-Site same-site', { 'sec-fetch-site': 'same-site' }]
  ] as const;

  describe.each(FOREIGN)('with %s (Better Auth own CSRF checks are off under vitest, so this proves our guard)', (_name, headers) => {
    it('still creates the account and mails the link, but sets no binding on sign-up', async () => {
      const rig = await newRig();

      const signUp = await rig.signUp('forged@x.test', CONNECT_CALLBACK, { headers });

      expect(signUp.status).toBe(200);
      expect(signUp.headers.getSetCookie()).toEqual([]);
      expect(await rig.userId('forged@x.test')).toBeTruthy();
      expect(rig.mailTo('forged@x.test')).toBeDefined();
    });

    it('still answers 403 and mails the link, but sets no binding on an unverified sign-in', async () => {
      const rig = await newRig();
      await seedUser(rig.db, 'pending@x.test', PASSWORD, 'P', { verified: false });

      const signIn = await rig.signIn('pending@x.test', { headers });

      expect(signIn.status).toBe(403);
      expect(signIn.headers.getSetCookie()).toEqual([]);
      expect(rig.mailTo('pending@x.test')).toBeDefined();
    });

    it('still mails the link, but does not refresh a binding on a resend', async () => {
      const rig = await newRig();
      const userId = await seedUser(rig.db, 'pending@x.test', PASSWORD, 'P', { verified: false });

      const resend = await rig.resend('pending@x.test', undefined, { headers, cookies: [`${BINDING}=${await issueVerifyBinding(SECRET, userId)}`] });

      expect(resend.status).toBe(200);
      expect(resend.headers.getSetCookie()).toEqual([]);
      expect(rig.mailTo('pending@x.test')).toBeDefined();
    });
  });

  it('accepts a request that names the right Origin and Sec-Fetch-Site same-origin, as the dashboard sends', async () => {
    const rig = await newRig();

    const signUp = await rig.signUp('browser@x.test', undefined, { headers: { origin: HTTP, 'sec-fetch-site': 'same-origin' } });

    expect(cookieEntry(signUp, BINDING)).toBeDefined();
  });
});

describe('clearing the binding', () => {
  it('sign-out expires a binding that the request carries, and only then', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'out@x.test', PASSWORD, 'O');
    const session = await signedInCookie(rig, 'out@x.test');
    const binding = `${BINDING}=${await issueVerifyBinding(SECRET, await rig.userId('out@x.test'))}`;

    const withBinding = await rig.send('/api/auth/sign-out', { json: {}, cookies: [session, binding] });
    const without = await rig.send('/api/auth/sign-out', { json: {}, cookies: [session] });

    expect(withBinding.status).toBe(200);
    expect(cookieEntry(withBinding, BINDING)).toBe(`${BINDING}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);
    expect(cookieEntry(without, BINDING)).toBeUndefined();
  });

  it('a successful sign-in expires a binding that the request carries, and only then', async () => {
    const rig = await newRig();
    const userId = await seedUser(rig.db, 'in@x.test', PASSWORD, 'I');
    const binding = `${BINDING}=${await issueVerifyBinding(SECRET, userId)}`;

    const withBinding = await rig.signIn('in@x.test', { cookies: [binding] });
    const without = await rig.signIn('in@x.test');

    expect(withBinding.status).toBe(200);
    expect(cookieEntry(withBinding, BINDING)).toBe(`${BINDING}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);
    expect(cookieEntry(withBinding, SESSION)).toBeDefined();
    expect(cookieEntry(without, BINDING)).toBeUndefined();
  });

  it('a refused sign-in does not expire the binding', async () => {
    const rig = await newRig();
    const userId = await seedUser(rig.db, 'in@x.test', PASSWORD, 'I');
    const binding = `${BINDING}=${await issueVerifyBinding(SECRET, userId)}`;

    const wrong = await rig.send('/api/auth/sign-in/email', { json: { email: 'in@x.test', password: 'wrong-password' }, cookies: [binding] });

    expect(wrong.status).toBe(401);
    expect(wrong.headers.getSetCookie()).toEqual([]);
  });
});

describe('over https', () => {
  it('uses the __Host- binding with Secure, and the mailed link opened with it signs in under the __Host- session cookie', async () => {
    const rig = await newRig(HTTPS);

    const signUp = await rig.signUp('secure@x.test', `${HTTPS}/dashboard/?betaInvite=${BETA}`);

    expect(signUp.headers.getSetCookie()).toHaveLength(1);
    expect(signUp.headers.getSetCookie()[0]).toMatch(new RegExp(`^${SECURE_BINDING}=\\d{10}\\.[0-9a-f]{64}; Max-Age=3600; Path=/; HttpOnly; Secure; SameSite=Lax$`));
    const link = rig.linkTo('secure@x.test');
    expect(link.startsWith(`${HTTPS}/api/auth/verify-email?token=`)).toBe(true);

    const opened = await rig.send(link, { cookies: [cookiePair(signUp, SECURE_BINDING)] });

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTPS}/dashboard/?betaInvite=${BETA}`);
    expect(cookieEntry(opened, SESSION)).toBeUndefined();
    expect(cookieEntry(opened, SECURE_PREFIXED_SESSION)).toBeUndefined();
    expect(cookieEntry(opened, HOST_SESSION)).toMatch(/; Secure/);
    expect(cookieEntry(opened, SECURE_BINDING)).toBe(`${SECURE_BINDING}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);
    expect(await sessionEmail(rig, cookiePair(opened, HOST_SESSION))).toBe('secure@x.test');
  });

  it('ignores a binding sent without the __Host- prefix', async () => {
    const rig = await newRig(HTTPS);
    await rig.signUp('secure@x.test');
    const plain = `${BINDING}=${await issueVerifyBinding(SECRET, await rig.userId('secure@x.test'))}`;

    const opened = await rig.send(rig.linkTo('secure@x.test'), { cookies: [plain] });

    expect(opened.headers.get('location')).toBe(`${HTTPS}/dashboard/?emailConfirmed=1`);
    expect(opened.headers.getSetCookie()).toEqual([]);
  });

  it('names the session cookie with the __Host- prefix, Secure, Path=/ and no Domain for every sign-in', async () => {
    const rig = await newRig(HTTPS);
    await seedUser(rig.db, 'secure@x.test', PASSWORD, 'S');

    const signIn = await rig.signIn('secure@x.test');

    expect(signIn.headers.getSetCookie()).toHaveLength(1);
    expect(signIn.headers.getSetCookie()[0]).toMatch(/^__Host-better-auth\.session_token=[^;]+; Max-Age=\d+; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });

  it('names the remember-me cookie with the __Host- prefix too, and sign-out expires both under those names', async () => {
    const rig = await newRig(HTTPS);
    await seedUser(rig.db, 'secure@x.test', PASSWORD, 'S');

    const signIn = await rig.send('/api/auth/sign-in/email', { json: { email: 'secure@x.test', password: PASSWORD, rememberMe: false } });

    expect(signIn.status).toBe(200);
    expect(signIn.headers.getSetCookie()).toHaveLength(2);
    expect(cookieEntry(signIn, HOST_SESSION)).toMatch(/^__Host-better-auth\.session_token=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    expect(cookieEntry(signIn, HOST_DONT_REMEMBER)).toMatch(/^__Host-better-auth\.dont_remember=true\.[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const signOut = await rig.send('/api/auth/sign-out', { json: {}, cookies: [cookiePair(signIn, HOST_SESSION), cookiePair(signIn, HOST_DONT_REMEMBER)] });
    expect(signOut.status).toBe(200);
    expect(cookieEntry(signOut, HOST_SESSION)).toMatch(/^__Host-better-auth\.session_token=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    expect(cookieEntry(signOut, HOST_DONT_REMEMBER)).toMatch(/^__Host-better-auth\.dont_remember=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });

  it('does not read a session cookie that a sibling subdomain could plant under the plain or the __Secure- name', async () => {
    const rig = await newRig(HTTPS);
    await seedUser(rig.db, 'attacker@x.test', PASSWORD, 'A');
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V');
    const attacker = cookiePair(await rig.signIn('attacker@x.test'), HOST_SESSION);
    const attackerValue = attacker.slice(attacker.indexOf('=') + 1);
    const victim = await signedInCookie(rig, 'victim@x.test');

    expect(await sessionEmail(rig, `${SESSION}=${attackerValue}; ${victim}`)).toBe('victim@x.test');
    expect(await sessionEmail(rig, `${SECURE_PREFIXED_SESSION}=${attackerValue}; ${victim}`)).toBe('victim@x.test');
    expect(await sessionEmail(rig, `${SESSION}=${attackerValue}`)).toBeNull();
    expect(await sessionEmail(rig, `${SECURE_PREFIXED_SESSION}=${attackerValue}`)).toBeNull();
    expect(await sessionEmail(rig, attacker)).toBe('attacker@x.test');
  });

  it('keeps the plain session cookie name over http', async () => {
    const rig = await newRig(HTTP);
    await seedUser(rig.db, 'plain@x.test', PASSWORD, 'P');

    const signIn = await rig.signIn('plain@x.test');

    expect(signIn.headers.getSetCookie()[0]).toMatch(/^better-auth\.session_token=[^;]+; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Lax$/);
  });
});

describe('which host the mail and the cookies follow', () => {
  it('ignores X-Forwarded-Host and X-Forwarded-Proto, which any caller can send', async () => {
    const rig = await newRig(HTTPS);

    const signUp = await rig.signUp('poison@x.test', undefined, { headers: { 'x-forwarded-host': 'localhost:8787', 'x-forwarded-proto': 'http' } });

    expect(signUp.status).toBe(200);
    expect(rig.linkTo('poison@x.test').startsWith(`${HTTPS}/api/auth/verify-email?token=`)).toBe(true);
    expect(cookieEntry(signUp, SECURE_BINDING)).toBeDefined();
  });

  it('ignores a Host header that names a loopback address when the site is the production one', async () => {
    const rig = await newRig(HTTPS);
    const request = new Request(`${HTTPS}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', host: 'localhost:8787' },
      body: JSON.stringify({ email: 'loopback@x.test', password: PASSWORD, name: 'L' })
    });
    expect(request.headers.get('host')).toBe('localhost:8787');

    const signUp = await rig.auth.handler(request);

    expect(signUp.status).toBe(200);
    expect(rig.linkTo('loopback@x.test').startsWith(`${HTTPS}/api/auth/verify-email?token=`)).toBe(true);
    expect(cookieEntry(signUp, SECURE_BINDING)).toBeDefined();
  });

  it('falls back to the site address for a host that is not its own', async () => {
    const rig = await newRig(HTTPS);

    const signUp = await rig.send('https://evil.example/api/auth/sign-up/email', { json: { email: 'elsewhere@x.test', password: PASSWORD, name: 'E' } });

    expect(signUp.status).toBe(200);
    expect(rig.linkTo('elsewhere@x.test').startsWith(`${HTTPS}/api/auth/verify-email?token=`)).toBe(true);
  });

  it.each([
    ['http://127.0.0.1:8787', 'http://localhost:8787'],
    ['http://localhost:8787', 'http://127.0.0.1:8787']
  ])('allows both loopback names when the site address is %s', async (site, other) => {
    const rig = await newRig(site);

    const sameName = await rig.signUp('one@x.test');
    const otherName = await rig.send(`${other}/api/auth/sign-up/email`, { json: { email: 'two@x.test', password: PASSWORD, name: 'T' } });

    expect(sameName.status).toBe(200);
    expect(otherName.status).toBe(200);
    expect(rig.linkTo('one@x.test').startsWith(`${site}/api/auth/verify-email?token=`)).toBe(true);
    expect(rig.linkTo('two@x.test').startsWith(`${other}/api/auth/verify-email?token=`)).toBe(true);
  });

  it('refuses a loopback host with another port', async () => {
    const rig = await newRig('http://127.0.0.1:8787');

    const signUp = await rig.send('http://127.0.0.1:9999/api/auth/sign-up/email', { json: { email: 'port@x.test', password: PASSWORD, name: 'P' } });

    expect(signUp.status).toBe(200);
    expect(rig.linkTo('port@x.test').startsWith('http://127.0.0.1:8787/api/auth/verify-email?token=')).toBe(true);
  });
});

describe('the callbacks that anyone can make Testosaurus mail', () => {
  const MAILED_CALLBACKS = [
    ['connect, agent and an invitation', FULL_CALLBACK, `${HTTP}/dashboard/?betaInvite=${BETA}`],
    ['the connect redirect', '/connect?code=BCDFGHJK', `${HTTP}/dashboard/`],
    ['the connect redirect spelled with an escape', '/%63onnect?code=BCDFGHJK', `${HTTP}/dashboard/`],
    ['a workspace invitation', `${HTTP}/dashboard/?invite=${'b'.repeat(32)}`, `${HTTP}/dashboard/?invite=${'b'.repeat(32)}`],
    ['a workspace invitation next to a beta one', `${HTTP}/dashboard/?invite=${'b'.repeat(32)}&betaInvite=${BETA}`, `${HTTP}/dashboard/?betaInvite=${BETA}&invite=${'b'.repeat(32)}`],
    ['a reset token', `${HTTP}/dashboard/?token=abc&betaInvite=${BETA}`, `${HTTP}/dashboard/?betaInvite=${BETA}`],
    ['an escaped connect key', `${HTTP}/dashboard/?%63onnect=BCDFGHJK&betaInvite=${BETA}`, `${HTTP}/dashboard/?betaInvite=${BETA}`],
    ['credentials in the address', `http://user:pass@localhost:8787/dashboard/?betaInvite=${BETA}`, `${HTTP}/dashboard/?betaInvite=${BETA}`],
    ['another site', `https://evil.example/dashboard/?connect=BCDFGHJK&betaInvite=${BETA}`, `${HTTP}/dashboard/`],
    ['the agent text', '/docs/connect.md', `${HTTP}/dashboard/`],
    ['a dashboard path without the slash', '/dashboard', `${HTTP}/dashboard/`],
    ['a fragment', `${HTTP}/dashboard/#connect=BCDFGHJK`, `${HTTP}/dashboard/`]
  ] as const;

  it.each(MAILED_CALLBACKS)('a resend with %s mails a link whose callback is the allowlisted address', async (_name, callback, expected) => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V', { verified: false });

    const resend = await rig.resend('victim@x.test', callback);

    expect(resend.status).toBe(200);
    expect(callbackOf(rig.linkTo('victim@x.test'))).toBe(expected);
  });

  it('a resend strips a valid connect and agent from the callback it mails, and the link lands without them', async () => {
    const rig = await newRig();
    const userId = await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V', { verified: false });

    await rig.resend('victim@x.test', FULL_CALLBACK, { cookies: [`${BINDING}=${await issueVerifyBinding(SECRET, userId)}`] });

    expect(callbackOf(rig.linkTo('victim@x.test'))).toBe(KEPT_CALLBACK);
  });

  it('a resend without a callback mails the default one', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V', { verified: false });

    await rig.resend('victim@x.test');

    expect(callbackOf(rig.linkTo('victim@x.test'))).toBe('/');
  });

  it('a resend whose callback is not a string is left for Better Auth to refuse', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V', { verified: false });

    const resend = await rig.send('/api/auth/send-verification-email', { json: { email: 'victim@x.test', callbackURL: { connect: 'X' } } });

    expect(resend.status).toBe(400);
    expect(rig.sent).toHaveLength(0);
  });

  it('a password reset with a connect redirect mails a link whose callback is the bare dashboard', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V');

    const reset = await rig.send('/api/auth/request-password-reset', { json: { email: 'victim@x.test', redirectTo: `${HTTP}/dashboard/?connect=BCDFGHJK&agent=claude-code` } });

    expect(reset.status).toBe(200);
    const link = RESET_LINK.exec(rig.mailTo('victim@x.test', 'Reset your Testosaurus password').text)![0];
    expect(callbackOf(link)).toBe(`${HTTP}/dashboard/?link=reset`);
    const opened = await rig.send(link);
    expect(opened.status).toBe(302);
    const location = new URL(opened.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(`${HTTP}/dashboard/`);
    expect([...location.searchParams.keys()]).toEqual(['link', 'token']);
    expect(location.searchParams.get('link')).toBe('reset');
  });

  it('a password reset with a plain dashboard redirect still returns to the dashboard with the token', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V');

    await rig.send('/api/auth/request-password-reset', { json: { email: 'victim@x.test', redirectTo: '/dashboard/' } });

    const link = RESET_LINK.exec(rig.mailTo('victim@x.test', 'Reset your Testosaurus password').text)![0];
    const opened = await rig.send(link);
    expect(opened.headers.get('location')).toMatch(new RegExp(`^${HTTP}/dashboard/\\?link=reset&token=[^&]+$`));
  });

  describe.each([
    ['http', HTTP, ['/dashboard/?connect=BCDFGHJK&agent=claude-code', '/connect?code=BCDFGHJK', '/%63onnect?code=BCDFGHJK', 'https://evil.example/dashboard/?connect=BCDFGHJK']],
    ['https', HTTPS, ['/dashboard/?connect=BCDFGHJK&agent=claude-code', '/connect?code=BCDFGHJK', 'http://localhost:8787/dashboard/', 'https://evil.example/dashboard/?connect=BCDFGHJK']]
  ] as const)('an edited password-reset link over %s', (_scheme, site, edits) => {
    it.each(edits)('with its callback changed to %s lands on the bare dashboard with only the token', async (edit) => {
      const rig = await newRig(site);
      await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V');
      await rig.send('/api/auth/request-password-reset', { json: { email: 'victim@x.test', redirectTo: `${site}/dashboard/` } });
      const link = new URL(RESET_LINK.exec(rig.mailTo('victim@x.test', 'Reset your Testosaurus password').text)![0]);
      link.searchParams.set('callbackURL', edit);

      const opened = await rig.send(link.toString());

      expect(opened.status).toBe(302);
      expect(opened.headers.get('location')).toMatch(new RegExp(`^${site}/dashboard/\\?link=reset&token=[^&]+$`));
    });
  });

  it('an edited password-reset link keeps the validated invitations and nothing else', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V');
    await rig.send('/api/auth/request-password-reset', { json: { email: 'victim@x.test', redirectTo: `${HTTP}/dashboard/` } });
    const link = new URL(RESET_LINK.exec(rig.mailTo('victim@x.test', 'Reset your Testosaurus password').text)![0]);
    link.searchParams.set('callbackURL', `/dashboard/?invite=${'b'.repeat(32)}&connect=X&betaInvite=${BETA}`);

    const opened = await rig.send(link.toString());

    const location = new URL(opened.headers.get('location')!);
    expect([...location.searchParams.keys()].sort()).toEqual(['betaInvite', 'invite', 'link', 'token']);
    expect(location.searchParams.get('betaInvite')).toBe(BETA);
    expect(location.searchParams.get('invite')).toBe('b'.repeat(32));
  });

  it('an invalid reset token still lands on the dashboard with INVALID_TOKEN, never on the edited callback', async () => {
    const rig = await newRig();

    const opened = await rig.send(`/api/auth/reset-password/not-a-token?callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`);

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=reset&error=INVALID_TOKEN`);
  });

  const CARRIED_LANDINGS: Record<string, string> = {
    'connect, agent and an invitation': CARRIED_CALLBACK,
    'an escaped connect key': `${HTTP}/dashboard/?betaInvite=${BETA}&connect=BCDFGHJK`
  };

  describe.each(MAILED_CALLBACKS)('a sign-up with %s', (name, callback, strict) => {
    const expected = CARRIED_LANDINGS[name] ?? strict;

    it('mails a link whose callback is the allowlisted address', async () => {
      const rig = await newRig();

      const signUp = await rig.signUp('fresh@x.test', callback);

      expect(signUp.status).toBe(200);
      expect(callbackOf(rig.linkTo('fresh@x.test'))).toBe(expected);
    });

    it('is mailed by an unverified sign-in with the same allowlisted address', async () => {
      const rig = await newRig();
      await seedUser(rig.db, 'pending@x.test', PASSWORD, 'P', { verified: false });

      const refused = await rig.send('/api/auth/sign-in/email', { json: { email: 'pending@x.test', password: PASSWORD, callbackURL: callback } });

      expect(refused.status).toBe(403);
      expect(callbackOf(rig.linkTo('pending@x.test'))).toBe(expected);
    });
  });

  it('a sign-up or an unverified sign-in without a callback mails the default one', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'pending@x.test', PASSWORD, 'P', { verified: false });

    await rig.signUp('fresh@x.test');
    await rig.signIn('pending@x.test');

    expect(callbackOf(rig.linkTo('fresh@x.test'))).toBe('/');
    expect(callbackOf(rig.linkTo('pending@x.test'))).toBe('/');
  });

  it('a verified sign-in with a connect callback signs in and answers the validated connect and agent', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'done@x.test', PASSWORD, 'D');

    const signIn = await rig.send('/api/auth/sign-in/email', { json: { email: 'done@x.test', password: PASSWORD, callbackURL: FULL_CALLBACK } });

    expect(signIn.status).toBe(200);
    expect(cookieEntry(signIn, SESSION)).toBeDefined();
    expect(((await signIn.json()) as { url: string }).url).toBe(CARRIED_CALLBACK);
  });

  it('a sign-up whose callback is not a string is left for Better Auth to refuse', async () => {
    const rig = await newRig();

    const signUp = await rig.send('/api/auth/sign-up/email', { json: { email: 'fresh@x.test', password: PASSWORD, name: 'F', callbackURL: { connect: 'X' } } });

    expect(signUp.status).toBe(400);
    expect(rig.sent).toHaveLength(0);
  });
});

describe('link markers on landings', () => {
  const OWNER = 'owner@x.test';

  function markerOf(response: Response): string | null {
    return new URL(response.headers.get('location')!).searchParams.get('link');
  }

  it('a dead confirmation link carries link=verify', async () => {
    const rig = await newRig();

    const opened = await rig.send(`/api/auth/verify-email?token=garbage&callbackURL=${encodeURIComponent(CONNECT_CALLBACK)}`);

    expect(markerOf(opened)).toBe('verify');
  });

  it('a dead confirmation link that carries a callback keeps it and still carries link=verify', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('vanish@x.test', FULL_CALLBACK);
    const link = rig.linkTo('vanish@x.test');
    const adapter = await rig.adapter();
    const real = adapter.findUserByEmail.bind(adapter);
    vi.spyOn(adapter, 'findUserByEmail').mockImplementationOnce(real).mockResolvedValueOnce(null);

    const opened = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });

    expect(markerOf(opened)).toBe('verify');
    expect(new URL(opened.headers.get('location')!).searchParams.get('connect')).toBe('BCDFGHJK');
  });

  it('a refused email-change link carries link=verify', async () => {
    const rig = await newRig();
    await seedUser(rig.db, OWNER, PASSWORD, 'Owner');
    const session = await signedInCookie(rig, OWNER);
    const change = await rig.send('/api/auth/change-email', { json: { newEmail: 'elsewhere@y.test', currentPassword: PASSWORD, callbackURL: `${HTTP}/dashboard/` }, cookies: [session] });
    expect(change.status).toBe(200);
    const link = VERIFY_LINK.exec(rig.mailTo('elsewhere@y.test', 'Confirm your new Testosaurus sign-in email').text)![0];

    const opened = await rig.send(link);

    expect(opened.headers.get('location')).toBe(`${HTTP}/dashboard/?link=verify&error=INVALID_TOKEN`);
  });

  it('a working confirmation link carries no marker, signed in or not', async () => {
    const rig = await newRig();
    const signUp = await rig.signUp('good@x.test', FULL_CALLBACK);
    const link = rig.linkTo('good@x.test');

    const sameBrowser = await rig.send(link, { cookies: [cookiePair(signUp, BINDING)] });

    expect(sameBrowser.status).toBe(302);
    expect(markerOf(sameBrowser)).toBeNull();

    const other = await newRig();
    await other.signUp('other@x.test', FULL_CALLBACK);
    const elsewhere = await other.send(other.linkTo('other@x.test'));
    expect(elsewhere.headers.get('location')).toBe(`${HTTP}/dashboard/?emailConfirmed=1`);
    expect(markerOf(elsewhere)).toBeNull();
  });

  it('a valid reset link lands with link=reset and the token, a dead one with link=reset and the error', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'victim@x.test', PASSWORD, 'V');
    await rig.send('/api/auth/request-password-reset', { json: { email: 'victim@x.test', redirectTo: `${HTTP}/dashboard/` } });
    const link = RESET_LINK.exec(rig.mailTo('victim@x.test', 'Reset your Testosaurus password').text)![0];

    const valid = await rig.send(link);
    const dead = await rig.send(`/api/auth/reset-password/not-a-token?callbackURL=${encodeURIComponent(`${HTTP}/dashboard/?link=reset`)}`);

    expect(valid.headers.get('location')).toMatch(new RegExp(`^${HTTP}/dashboard/\\?link=reset&token=[^&]+$`));
    expect(dead.headers.get('location')).toBe(`${HTTP}/dashboard/?link=reset&error=INVALID_TOKEN`);
  });
});
