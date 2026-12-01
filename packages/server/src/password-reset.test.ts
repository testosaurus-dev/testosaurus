import { describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { createAuth } from './auth';
import type { Env } from './types';

const BASE_URL = 'http://localhost:8787';
const TEST_SECRET = 'test-secret-0123456789abcdefghijklmnop';

interface SentMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function makeEnv(db: Env['DB'], sent: SentMessage[]): Env {
  const email = {
    send: vi.fn(async (message: SentMessage) => {
      sent.push(message);
    })
  };
  return { DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: email } as unknown as Env;
}

function post(path: string, body: Record<string, unknown>): Request {
  return new Request(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function extractToken(url: string): string {
  const match = /\/reset-password\/([^?]+)/.exec(url);
  expect(match).not.toBeNull();
  return match![1];
}

describe('password reset', () => {
  it('sends a reset email with a token url for an existing account', async () => {
    const db = await createTestD1();
    await seedUser(db, 'reset@x.test', 'password123', 'R');
    const sent: SentMessage[] = [];
    const env = makeEnv(db, sent);
    const auth = createAuth(env);

    const res = await auth.handler(post('/api/auth/request-password-reset', {
      email: 'reset@x.test',
      redirectTo: `${BASE_URL}/dashboard/`
    }));
    expect(res.status).toBe(200);

    expect(sent.length).toBe(1);
    expect(sent[0].to).toBe('reset@x.test');
    expect(sent[0].subject).toBe('Reset your Testosaurus password');
    expect(sent[0].text).toContain(extractToken(sent[0].text));
    expect(sent[0].text).toContain('callbackURL=' + encodeURIComponent(`${BASE_URL}/dashboard/`));
    const resetUrl = /^https?:\/\/\S+$/m.exec(sent[0].text)![0];
    expect(sent[0].html).toContain(`href="${resetUrl}"`);
    expect(sent[0].html).toContain('Choose a new password');
    expect(sent[0].text.split('\n')[0]).toBe('Choose a new password');
    expect(sent[0].text).toContain('The link works for one hour and only once.');
    expect(sent[0].html).toContain('The link works for one hour and only once.');
    expect(sent[0].text).toContain("If you didn't ask for this, ignore this email; your password stays the same.");
    expect(sent[0].html).toContain('>password</p>');
    expect(sent[0].text).not.toContain('Hi ');
    expect(sent[0].text).not.toMatch(/\bTesto\b/);
    expect(sent[0].html).toContain('Goose Data S.R.L.');
    expect(sent[0].html).not.toContain('<script');
  });

  it('completes the roundtrip: forget, reset, sign in with the new password', async () => {
    const db = await createTestD1();
    await seedUser(db, 'round@x.test', 'oldpassword', 'O');
    const sent: SentMessage[] = [];
    const env = makeEnv(db, sent);
    const auth = createAuth(env);

    const forget = await auth.handler(post('/api/auth/request-password-reset', {
      email: 'round@x.test',
      redirectTo: `${BASE_URL}/dashboard/`
    }));
    expect(forget.status).toBe(200);

    const token = extractToken(sent[0].text);
    const reset = await auth.handler(post('/api/auth/reset-password', {
      newPassword: 'brandnew456',
      token
    }));
    expect(reset.status).toBe(200);

    const oldSignIn = await auth.handler(post('/api/auth/sign-in/email', {
      email: 'round@x.test',
      password: 'oldpassword'
    }));
    expect(oldSignIn.status).toBe(401);

    const newSignIn = await auth.handler(post('/api/auth/sign-in/email', {
      email: 'round@x.test',
      password: 'brandnew456'
    }));
    expect(newSignIn.status).toBe(200);
  });

  it('returns 200 without sending an email for a nonexistent account', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const env = makeEnv(db, sent);
    const auth = createAuth(env);

    const res = await auth.handler(post('/api/auth/request-password-reset', {
      email: 'ghost@x.test',
      redirectTo: `${BASE_URL}/dashboard/`
    }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: boolean };
    expect(body.status).toBe(true);
    expect(sent.length).toBe(0);
  });

  it('rejects a reset with a garbage token', async () => {
    const db = await createTestD1();
    await seedUser(db, 'bad@x.test', 'password123', 'B');
    const sent: SentMessage[] = [];
    const env = makeEnv(db, sent);
    const auth = createAuth(env);

    const reset = await auth.handler(post('/api/auth/reset-password', {
      newPassword: 'whatever123',
      token: 'not-a-real-token'
    }));
    expect(reset.status).toBeGreaterThanOrEqual(400);
    expect(reset.status).toBeLessThan(500);
  });

  it('returns a neutral 200 even when the email send fails, without crashing', async () => {
    const db = await createTestD1();
    await seedUser(db, 'boom@x.test', 'password123', 'X');
    const failing = {
      send: vi.fn(async () => {
        throw new Error('send failed');
      })
    };
    const env = { DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: failing } as unknown as Env;
    const auth = createAuth(env);

    const res = await auth.handler(post('/api/auth/request-password-reset', {
      email: 'boom@x.test',
      redirectTo: `${BASE_URL}/dashboard/`
    }));
    expect(res.status).toBe(200);
    expect(failing.send).toHaveBeenCalledTimes(1);
  });
});

async function ageResetRequests(db: Env['DB'], minutes: number): Promise<void> {
  const aged = new Date(Date.now() - minutes * 60_000).toISOString();
  await db.prepare("UPDATE verification SET createdAt = ? WHERE identifier LIKE 'reset-password:%'").bind(aged).run();
  await db.prepare('UPDATE email_request_marks SET last_at = ?').bind(aged).run();
}

function requestReset(auth: ReturnType<typeof createAuth>, email: string, ip = '203.0.113.5'): Promise<Response> {
  return auth.handler(new Request(`${BASE_URL}/api/auth/request-password-reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify({ email, redirectTo: `${BASE_URL}/dashboard/` })
  }));
}

describe('reset mail limits', () => {
  it('refuses a second reset within five minutes with the spacing answer and sends and stores nothing more', async () => {
    const db = await createTestD1();
    await seedUser(db, 'twice@x.test', 'password123', 'T');
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const first = await requestReset(auth, 'twice@x.test');
    const second = await requestReset(auth, 'twice@x.test');

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(((await second.json()) as { code: string; reason: string }).reason).toBe('spacing');
    expect(sent).toHaveLength(1);
    const rows = (await db.prepare("SELECT identifier FROM verification WHERE identifier LIKE 'reset-password:%'").bind().all()) as { results: unknown[] };
    expect(rows.results).toHaveLength(1);
  });

  it('sends again once the earlier request is five minutes old', async () => {
    const db = await createTestD1();
    await seedUser(db, 'later@x.test', 'password123', 'L');
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    await requestReset(auth, 'later@x.test');
    await ageResetRequests(db, 6);
    await requestReset(auth, 'later@x.test');

    expect(sent).toHaveLength(2);
  });

  it('sends at most five reset mails per address per day', async () => {
    const db = await createTestD1();
    await seedUser(db, 'daily@x.test', 'password123', 'D');
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      statuses.push((await requestReset(auth, 'daily@x.test', `203.0.113.${attempt + 10}`)).status);
      await ageResetRequests(db, 6);
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect(sent).toHaveLength(5);
  });

  it('makes the person wait out the spacing when the mail could not be delivered', async () => {
    const db = await createTestD1();
    await seedUser(db, 'retry@x.test', 'password123', 'R');
    const send = vi.fn()
      .mockRejectedValueOnce(new Error('mail down'))
      .mockResolvedValue(undefined);
    const auth = createAuth({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: { send } } as unknown as Env);

    expect((await requestReset(auth, 'retry@x.test')).status).toBe(200);
    expect((await requestReset(auth, 'retry@x.test')).status).toBe(429);

    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('after a successful reset', () => {
  it('rejects an older reset link and signs every other session out', async () => {
    const db = await createTestD1();
    await seedUser(db, 'sweep@x.test', 'oldpassword', 'S');
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));
    const signIn = await auth.handler(post('/api/auth/sign-in/email', { email: 'sweep@x.test', password: 'oldpassword' }));
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];

    await requestReset(auth, 'sweep@x.test');
    await ageResetRequests(db, 6);
    await requestReset(auth, 'sweep@x.test');
    const [olderToken, newerToken] = sent.map((message) => extractToken(message.text));

    const reset = await auth.handler(post('/api/auth/reset-password', { newPassword: 'brandnew456', token: newerToken }));
    expect(reset.status).toBe(200);

    const replay = await auth.handler(post('/api/auth/reset-password', { newPassword: 'another789', token: olderToken }));
    expect(replay.status).toBe(400);
    expect(((await replay.json()) as { code: string }).code).toBe('INVALID_TOKEN');
    const session = await auth.handler(new Request(`${BASE_URL}/api/auth/get-session`, { headers: { cookie } }));
    expect(await session.json()).toBeNull();
    const rows = (await db.prepare("SELECT identifier FROM verification WHERE identifier LIKE 'reset-password:%'").bind().all()) as { results: unknown[] };
    expect(rows.results).toHaveLength(0);
  });

  it('marks the address verified because the link proved inbox ownership', async () => {
    const db = await createTestD1();
    await seedUser(db, 'proof@x.test', 'oldpassword', 'P', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    await requestReset(auth, 'proof@x.test');
    const reset = await auth.handler(post('/api/auth/reset-password', { newPassword: 'brandnew456', token: extractToken(sent[0].text) }));
    expect(reset.status).toBe(200);

    const row = (await db.prepare('SELECT emailVerified FROM user WHERE email = ?').bind('proof@x.test').first()) as { emailVerified: number };
    expect(row.emailVerified).toBe(1);
    const signIn = await auth.handler(post('/api/auth/sign-in/email', { email: 'proof@x.test', password: 'brandnew456' }));
    expect(signIn.status).toBe(200);
  });

  it('rejects a new password outside 8 to 128 characters with its own code', async () => {
    const db = await createTestD1();
    await seedUser(db, 'len@x.test', 'oldpassword', 'L');
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));
    await requestReset(auth, 'len@x.test');
    const token = extractToken(sent[0].text);

    const short = await auth.handler(post('/api/auth/reset-password', { newPassword: 'short', token }));
    const long = await auth.handler(post('/api/auth/reset-password', { newPassword: 'x'.repeat(129), token }));

    expect(short.status).toBe(400);
    expect(((await short.json()) as { code: string }).code).toBe('PASSWORD_TOO_SHORT');
    expect(long.status).toBe(400);
    expect(((await long.json()) as { code: string }).code).toBe('PASSWORD_TOO_LONG');
  });
});

