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

function makeEnv(db: Env['DB'], sent: SentMessage[] = []): Env {
  const email = {
    send: vi.fn(async (message: SentMessage) => {
      sent.push(message);
    })
  };
  return { DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: email } as unknown as Env;
}

function linkIn(message: SentMessage): string {
  return /https?:\/\/\S+/.exec(message.text)![0];
}

function post(path: string, body: Record<string, unknown>, cookie?: string): Request {
  return new Request(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {})
    },
    body: JSON.stringify(body)
  });
}

function get(path: string, cookie: string): Request {
  return new Request(`${BASE_URL}${path}`, { headers: { cookie } });
}

const BINDING_COOKIE = /^testosaurus\.verify_binding=\d{10}\.[0-9a-f]{64}; Max-Age=3600; Path=\/; HttpOnly; SameSite=Lax$/;

function onlyTheBinding(response: Response): void {
  expect(response.headers.getSetCookie()).toHaveLength(1);
  expect(response.headers.getSetCookie()[0]).toMatch(BINDING_COOKIE);
}

describe('better auth roundtrip', () => {
  it('gets session, signs out, signs in', async () => {
    const db = await createTestD1();
    await seedUser(db, 'a@x.test', 'password123', 'A');
    const auth = createAuth(makeEnv(db));

    const signIn = await auth.handler(post('/api/auth/sign-in/email', {
      email: 'a@x.test',
      password: 'password123'
    }));
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];

    const session = await auth.handler(get('/api/auth/get-session', cookie));
    const sessionBody = (await session.json()) as { user: { email: string } };
    expect(sessionBody.user.email).toBe('a@x.test');

    const signOut = await auth.handler(post('/api/auth/sign-out', {}, cookie));
    expect(signOut.status).toBe(200);

    const afterSignOut = await auth.handler(get('/api/auth/get-session', cookie));
    expect(await afterSignOut.json()).toBeNull();
  });

  it('accepts open sign-up without an invite code and records no invite attribution', async () => {
    const db = await createTestD1();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'b@x.test',
      password: 'password123',
      name: 'B'
    }));

    expect(signUp.status).toBe(200);
    const rows = (await db.prepare("SELECT meta_json FROM activation_events WHERE event = 'signup'").bind().all()) as { results: Array<{ meta_json: string }> };
    expect(rows.results.length).toBe(1);
    expect(JSON.parse(rows.results[0].meta_json)).toEqual({ invite: false, source: null });
  });

  it('accepts sign-up with a valid invite code and consumes it', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)')
      .bind('invite-abc', 'u-admin', new Date().toISOString())
      .run();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'b@x.test',
      password: 'password123',
      name: 'B',
      inviteCode: 'invite-abc'
    }));

    expect(signUp.status).toBe(200);
    const row = await db.prepare('SELECT used_by FROM invites WHERE code = ?').bind('invite-abc').first();
    expect((row as { used_by: string } | null)?.used_by).toBeTruthy();
  });

  it('records a signup activation event with invite attribution', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)')
      .bind('invite-activation', 'u-admin', new Date().toISOString())
      .run();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'act@x.test',
      password: 'password123',
      name: 'ACT',
      inviteCode: 'invite-activation'
    }));

    expect(signUp.status).toBe(200);
    const user = (await db.prepare('SELECT id FROM user WHERE email = ?').bind('act@x.test').first()) as { id: string } | null;
    expect(user).toBeTruthy();
    const rows = (await db.prepare("SELECT user_id, project_id, meta_json FROM activation_events WHERE event = 'signup'").bind().all()) as { results: Array<{ user_id: string; project_id: string | null; meta_json: string }> };
    expect(rows.results.length).toBe(1);
    expect(rows.results[0].user_id).toBe(user?.id);
    expect(rows.results[0].project_id).toBeNull();
    expect(JSON.parse(rows.results[0].meta_json)).toEqual({ invite: true, source: null });
  });

  it('records the signup source when the client passes one', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)')
      .bind('invite-source', 'u-admin', new Date().toISOString())
      .run();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'src@x.test',
      password: 'password123',
      name: 'SRC',
      inviteCode: 'invite-source',
      source: 'hn'
    }));

    expect(signUp.status).toBe(200);
    const rows = (await db.prepare("SELECT meta_json FROM activation_events WHERE event = 'signup'").bind().all()) as { results: Array<{ meta_json: string }> };
    expect(rows.results.length).toBe(1);
    expect(JSON.parse(rows.results[0].meta_json)).toEqual({ invite: true, source: 'hn' });
  });

  it('rejects reuse of a consumed invite code', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, used_by, used_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind('invite-used', 'u-admin', 'u-other', new Date().toISOString(), new Date().toISOString())
      .run();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'c@x.test',
      password: 'password123',
      name: 'C',
      inviteCode: 'invite-used'
    }));

    expect(signUp.status).toBe(400);
  });

  it('rejects sign-up with an expired invite code and does not consume it', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind('invite-expired', 'u-admin', new Date().toISOString(), new Date(Date.now() - 60_000).toISOString())
      .run();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'e@x.test',
      password: 'password123',
      name: 'E',
      inviteCode: 'invite-expired'
    }));

    expect(signUp.status).toBe(400);
    const row = await db.prepare('SELECT used_by FROM invites WHERE code = ?').bind('invite-expired').first();
    expect((row as { used_by: string | null } | null)?.used_by).toBeNull();
  });

  it('database hook rejects an expired invite code without consuming it', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind('invite-expired-hook', 'u-admin', new Date().toISOString(), new Date(Date.now() - 60_000).toISOString())
      .run();
    const auth = createAuth(makeEnv(db));

    const before = auth.options.databaseHooks!.user!.create!.before!;
    const user = {
      id: 'u-new',
      name: 'X',
      email: 'x@test',
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const context = { context: { inviteCode: 'invite-expired-hook' } } as never;

    await expect(before(user, context)).rejects.toThrow();

    const row = await db.prepare('SELECT used_by FROM invites WHERE code = ?').bind('invite-expired-hook').first();
    expect((row as { used_by: string | null } | null)?.used_by).toBeNull();
  });

  it('database hook rejects a double-spent invite code when the consume update matches 0 rows', async () => {
    const db = await createTestD1();
    await db
      .prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)')
      .bind('invite-race', 'u-admin', new Date().toISOString())
      .run();
    const wrapped = new Proxy(db, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) => {
            const stmt = target.prepare(sql);
            if (!sql.includes('UPDATE invites SET used_by')) return stmt;
            return new Proxy(stmt, {
              get(t, p) {
                if (p === 'bind') {
                  return (...args: unknown[]) => {
                    const b = t.bind(...args);
                    return new Proxy(b, {
                      get(t2, p2) {
                        if (p2 === 'run') return async () => ({ meta: { changes: 0 } });
                        const v = Reflect.get(t2, p2);
                        return typeof v === 'function' ? v.bind(t2) : v;
                      }
                    });
                  };
                }
                const v = Reflect.get(t, p);
                return typeof v === 'function' ? v.bind(t) : v;
              }
            });
          };
        }
        const v = Reflect.get(target, prop);
        return typeof v === 'function' ? v.bind(target) : v;
      }
    });
    const auth = createAuth(makeEnv(wrapped as unknown as Env['DB']));
    const before = auth.options.databaseHooks!.user!.create!.before!;
    const user = {
      id: 'u-new',
      name: 'X',
      email: 'x@test',
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const context = { context: { inviteCode: 'invite-race' } } as never;
    await expect(before(user, context)).rejects.toThrow();
  });
  it('rejects sign-up with a malformed invite code', async () => {
    const db = await createTestD1();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'd@x.test',
      password: 'password123',
      name: 'D',
      inviteCode: '!!bad!!'
    }));

    expect(signUp.status).toBe(400);
  });

  it('throws when AUTH_SECRET is missing', async () => {
    const db = await createTestD1();
    expect(() => createAuth({ DB: db, APP_BASE_URL: BASE_URL } as unknown as Env)).toThrow(
      'AUTH_SECRET is required'
    );
  });
});

describe('sign-up abuse guards', () => {
  it('rejects sign-up with a disposable email domain', async () => {
    const db = await createTestD1();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'throwaway@mailinator.com',
      password: 'password123',
      name: 'M'
    }));

    expect(signUp.status).toBe(400);
    const user = await db.prepare('SELECT id FROM user WHERE email = ?').bind('throwaway@mailinator.com').first();
    expect(user).toBeNull();
  });

  it('rejects disposable domains case-insensitively and on subdomains', async () => {
    const db = await createTestD1();
    const auth = createAuth(makeEnv(db));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'Spammer@Sub.YopMail.Com',
      password: 'password123',
      name: 'Y'
    }));

    expect(signUp.status).toBe(400);
    const user = await db.prepare('SELECT id FROM user WHERE email = ?').bind('Spammer@Sub.YopMail.Com').first();
    expect(user).toBeNull();
  });

  it('accepts a normal email and checks the per-IP throttle via RATE_LIMITER', async () => {
    const db = await createTestD1();
    const limit = vi.fn().mockResolvedValue({ success: true });
    const auth = createAuth({ ...makeEnv(db), RATE_LIMITER: { limit } } as unknown as Env);

    const request = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.7, 10.0.0.1' },
      body: JSON.stringify({ email: 'ok@company.test', password: 'password123', name: 'O' })
    });
    const signUp = await auth.handler(request);

    expect(signUp.status).toBe(200);
    expect(limit).toHaveBeenCalledWith({ key: 'signup:198.51.100.7' });
    const user = await db.prepare('SELECT id FROM user WHERE email = ?').bind('ok@company.test').first();
    expect(user).toBeTruthy();
  });

  it('throttles sign-ups per IP when RATE_LIMITER is exhausted', async () => {
    const db = await createTestD1();
    const limit = vi.fn().mockResolvedValue({ success: false });
    const auth = createAuth({ ...makeEnv(db), RATE_LIMITER: { limit } } as unknown as Env);

    const request = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
      body: JSON.stringify({ email: 'flood@x.test', password: 'password123', name: 'F' })
    });
    const signUp = await auth.handler(request);

    expect(signUp.status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: 'signup:203.0.113.9' });
    const user = await db.prepare('SELECT id FROM user WHERE email = ?').bind('flood@x.test').first();
    expect(user).toBeNull();
  });
});

describe('mandatory email verification', () => {
  const CALLBACK = `${BASE_URL}/dashboard/?betaInvite=${'a'.repeat(64)}&invite=${'b'.repeat(32)}`;
  const KEPT_CALLBACK = `${BASE_URL}/dashboard/?betaInvite=${'a'.repeat(64)}&invite=${'b'.repeat(32)}`;

  it('signs up without a session and sends one verification mail whose link carries the callbackURL', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', {
      email: 'new@x.test',
      password: 'password123',
      name: 'New',
      callbackURL: CALLBACK
    }));

    expect(signUp.status).toBe(200);
    onlyTheBinding(signUp);
    const body = (await signUp.json()) as { token: string | null };
    expect(body.token).toBeNull();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('new@x.test');
    expect(sent[0].text).toContain('callbackURL=' + encodeURIComponent(KEPT_CALLBACK));
    expect(sent[0].text).toContain(encodeURIComponent('invite=' + 'b'.repeat(32)));
    expect(sent[0].text).toContain('Confirm your email to finish creating your Testosaurus account');
    expect(sent[0].text).toContain('The link works for one hour.');
    const row = (await db.prepare('SELECT emailVerified FROM user WHERE email = ?').bind('new@x.test').first()) as { emailVerified: number };
    expect(row.emailVerified).toBe(0);
  });

  it('explains why the sign-up mail arrived and shows the confirmation link in plain view', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    await auth.handler(post('/api/auth/sign-up/email', { email: 'plain@x.test', password: 'password123', name: 'Plain', callbackURL: CALLBACK }));

    expect(sent).toHaveLength(1);
    const link = linkIn(sent[0]);
    expect(sent[0].subject).toBe('Confirm your email for Testosaurus');
    expect(sent[0].text.split('\n')[0]).toBe('Confirm your email');
    expect(sent[0].text).toContain("If you didn't sign up, ignore this email.");
    expect(sent[0].text.split("If you didn't sign up, ignore this email.")).toHaveLength(2);
    expect(sent[0].text).toContain(`If the button does not work, open this link: ${link}`);
    expect(sent[0].text.split(link)).toHaveLength(2);
    expect(sent[0].html).toContain('<h1 style="margin:0 0 16px 0;font-family:');
    expect(sent[0].html).toContain('>Confirm your email</h1>');
    expect(sent[0].html).toContain('>confirm email</p>');
    expect(sent[0].html).toContain('The link works for one hour.');
    expect(sent[0].html).toContain("If you didn&#39;t sign up, ignore this email.");
    expect(sent[0].html).toContain('If the button does not work, open this link:');
    expect(sent[0].html).toContain(`>${link.replace(/&/g, '&amp;')}</a>`);
    expect(sent[0].html.indexOf('If the button does not work')).toBeGreaterThan(sent[0].html.indexOf('>Confirm email</a>'));
  });

  it('puts the same explanation and visible link in the mail that sign-in and resend send', async () => {
    const db = await createTestD1();
    await seedUser(db, 'again@x.test', 'password123', 'A', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    await auth.handler(post('/api/auth/sign-in/email', { email: 'again@x.test', password: 'password123', callbackURL: CALLBACK }));
    await auth.handler(post('/api/auth/send-verification-email', { email: 'again@x.test', callbackURL: CALLBACK }));

    expect(sent).toHaveLength(2);
    for (const message of sent) {
      expect(message.text).toContain("If you didn't sign up, ignore this email.");
      expect(message.text).toContain(`If the button does not work, open this link: ${linkIn(message)}`);
      expect(message.html).toContain('If the button does not work, open this link:');
    }
  });

  it('signs in the browser that signed up when it opens the link, and sends it on to the callbackURL without the workspace invitation', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));
    const signUp = await auth.handler(post('/api/auth/sign-up/email', { email: 'tab@x.test', password: 'password123', name: 'Tab', callbackURL: CALLBACK }));
    const binding = signUp.headers.get('set-cookie')!.split(';')[0];

    const verify = await auth.handler(new Request(linkIn(sent[0]), { headers: { cookie: binding } }));

    expect(verify.status).toBe(302);
    expect(verify.headers.get('location')).toBe(KEPT_CALLBACK);
    const cookie = verify.headers.getSetCookie().find((entry) => entry.startsWith('better-auth.session_token='))!.split(';')[0];
    const session = await auth.handler(get('/api/auth/get-session', cookie));
    expect(((await session.json()) as { user: { email: string; emailVerified: boolean } }).user).toMatchObject({ email: 'tab@x.test', emailVerified: true });
  });

  it('verifies the address in a browser that did not sign up, signs nobody in and lands on the confirmation notice', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));
    await auth.handler(post('/api/auth/sign-up/email', { email: 'tab@x.test', password: 'password123', name: 'Tab', callbackURL: CALLBACK }));

    const verify = await auth.handler(new Request(linkIn(sent[0])));

    expect(verify.status).toBe(302);
    expect(verify.headers.get('location')).toBe(`${BASE_URL}/dashboard/?emailConfirmed=1`);
    expect(verify.headers.getSetCookie()).toEqual([]);
    const row = (await db.prepare('SELECT emailVerified FROM user WHERE email = ?').bind('tab@x.test').first()) as { emailVerified: number };
    expect(row.emailVerified).toBe(1);
  });

  it('refuses an unverified sign-in with 403 EMAIL_NOT_VERIFIED, sets no session and mails a new link', async () => {
    const db = await createTestD1();
    await seedUser(db, 'pending@x.test', 'password123', 'P', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const signIn = await auth.handler(post('/api/auth/sign-in/email', { email: 'pending@x.test', password: 'password123', callbackURL: CALLBACK }));

    expect(signIn.status).toBe(403);
    expect(((await signIn.json()) as { code: string }).code).toBe('EMAIL_NOT_VERIFIED');
    onlyTheBinding(signIn);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain('callbackURL=' + encodeURIComponent(KEPT_CALLBACK));
  });

  it('mails nothing for a wrong password on an unverified account', async () => {
    const db = await createTestD1();
    await seedUser(db, 'wrong@x.test', 'password123', 'W', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const signIn = await auth.handler(post('/api/auth/sign-in/email', { email: 'wrong@x.test', password: 'not-the-password' }));

    expect(signIn.status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it('sends at most three verification mails per address per day across sign-in and resend', async () => {
    const db = await createTestD1();
    await seedUser(db, 'cap@x.test', 'password123', 'C', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    for (let attempt = 0; attempt < 2; attempt++) {
      await auth.handler(post('/api/auth/sign-in/email', { email: 'cap@x.test', password: 'password123' }));
    }
    const resend = await auth.handler(post('/api/auth/send-verification-email', { email: 'cap@x.test' }));
    expect(resend.status).toBe(200);
    expect(sent).toHaveLength(3);

    const fourthSignIn = await auth.handler(post('/api/auth/sign-in/email', { email: 'cap@x.test', password: 'password123' }));
    const fourthResend = await auth.handler(post('/api/auth/send-verification-email', { email: 'cap@x.test' }));

    expect(fourthSignIn.status).toBe(403);
    expect(fourthResend.status).toBe(429);
    expect(((await fourthResend.json()) as { code: string }).code).toBe('VERIFICATION_LIMIT');
    expect(sent).toHaveLength(3);
  });

  it('keeps the address count separate for another address', async () => {
    const db = await createTestD1();
    await seedUser(db, 'one@x.test', 'password123', 'One', { verified: false });
    await seedUser(db, 'two@x.test', 'password123', 'Two', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    for (let attempt = 0; attempt < 3; attempt++) {
      await auth.handler(post('/api/auth/send-verification-email', { email: 'one@x.test' }));
    }
    await auth.handler(post('/api/auth/send-verification-email', { email: 'two@x.test' }));

    expect(sent.map((message) => message.to)).toEqual(['one@x.test', 'one@x.test', 'one@x.test', 'two@x.test']);
  });

  it('answers a resend for an unknown or verified address with the same 200 and sends nothing', async () => {
    const db = await createTestD1();
    await seedUser(db, 'done@x.test', 'password123', 'D');
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const unknown = await auth.handler(post('/api/auth/send-verification-email', { email: 'ghost@x.test' }));
    const verified = await auth.handler(post('/api/auth/send-verification-email', { email: 'done@x.test' }));

    expect(unknown.status).toBe(200);
    expect(verified.status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it('names support when a resend cannot be delivered', async () => {
    const db = await createTestD1();
    await seedUser(db, 'down@x.test', 'password123', 'D', { verified: false });
    const failing = { send: vi.fn(async () => { throw new Error('mail down'); }) };
    const auth = createAuth({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: failing } as unknown as Env);

    const resend = await auth.handler(post('/api/auth/send-verification-email', { email: 'down@x.test' }));

    expect(resend.status).toBe(503);
    const body = (await resend.json()) as { code: string; message: string };
    expect(body.code).toBe('VERIFICATION_EMAIL_FAILED');
    expect(body.message).toContain('support@localhost');
  });

  it('still creates the account when the sign-up mail cannot be delivered', async () => {
    const db = await createTestD1();
    const failing = { send: vi.fn(async () => { throw new Error('mail down'); }) };
    const auth = createAuth({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: failing } as unknown as Env);

    const signUp = await auth.handler(post('/api/auth/sign-up/email', { email: 'later@x.test', password: 'password123', name: 'L' }));

    expect(signUp.status).toBe(200);
    expect(await db.prepare('SELECT id FROM user WHERE email = ?').bind('later@x.test').first()).not.toBeNull();
  });

  it('answers a sign-up for a registered address like a new one and mails its owner a notice instead of a link', async () => {
    const db = await createTestD1();
    await seedUser(db, 'taken@x.test', 'password123', 'T', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    const signUp = await auth.handler(post('/api/auth/sign-up/email', { email: 'taken@x.test', password: 'another-password', name: 'Other' }));

    expect(signUp.status).toBe(200);
    onlyTheBinding(signUp);
    expect(((await signUp.json()) as { token: string | null }).token).toBeNull();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('taken@x.test');
    expect(sent[0].subject).toBe('You already have a Testosaurus account');
    expect(sent[0].text).toContain('Someone tried to sign up with this address.');
    expect(sent[0].text).toContain('If it was you, sign in, or reset your password with "Forgot password?" on the sign-in page.');
    expect(sent[0].text).toContain("If it wasn't you, ignore this email.");
    expect(sent[0].html).toContain('>Sign in</a>');
    expect(sent[0].text).not.toContain('verify-email');
    expect(sent[0].text).not.toContain('Other');
    expect(sent[0].html).not.toContain('Other');
  });

  it('sends the registered-address notice at most twice a day and charges every sign-up to the confirmation count', async () => {
    const db = await createTestD1();
    await seedUser(db, 'busy@x.test', 'password123', 'B', { verified: false });
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    for (let attempt = 0; attempt < 4; attempt++) {
      await auth.handler(post('/api/auth/sign-up/email', { email: 'busy@x.test', password: 'another-password', name: 'Other' }));
    }
    expect(sent).toHaveLength(2);

    const resend = await auth.handler(post('/api/auth/send-verification-email', { email: 'busy@x.test' }));

    expect(resend.status).toBe(429);
    expect(sent).toHaveLength(2);
  });

  it('greets nobody by name in a verification mail, because the name comes from whoever signed up', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));

    await auth.handler(post('/api/auth/sign-up/email', { email: 'victim@x.test', password: 'password123', name: 'Your beta seat is ready' }));

    expect(sent).toHaveLength(1);
    expect(sent[0].text).not.toContain('beta seat');
    expect(sent[0].html).not.toContain('beta seat');
  });

  it('does not count a verification mail that could not be delivered against the daily allowance', async () => {
    const db = await createTestD1();
    await seedUser(db, 'outage@x.test', 'password123', 'O', { verified: false });
    const send = vi.fn()
      .mockRejectedValueOnce(new Error('mail down'))
      .mockRejectedValueOnce(new Error('mail down'))
      .mockRejectedValueOnce(new Error('mail down'))
      .mockResolvedValue(undefined);
    const auth = createAuth({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, EMAIL: { send } } as unknown as Env);

    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await auth.handler(post('/api/auth/send-verification-email', { email: 'outage@x.test' }))).status).toBe(503);
    }
    const afterOutage = await auth.handler(post('/api/auth/send-verification-email', { email: 'outage@x.test' }));

    expect(afterOutage.status).toBe(200);
    expect(send).toHaveBeenCalledTimes(4);
  });
});

describe('request-password-reset rate limit', () => {
  it('answers the sixth reset request from one address within an hour with 429', async () => {
    const db = await createTestD1();
    const sent: SentMessage[] = [];
    const auth = createAuth(makeEnv(db, sent));
    const request = (attempt: number) => new Request(`${BASE_URL}/api/auth/request-password-reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.50' },
      body: JSON.stringify({ email: `ghost${attempt}@x.test`, redirectTo: `${BASE_URL}/dashboard/` })
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await auth.handler(request(attempt))).status).toBe(200);
    }
    expect((await auth.handler(request(5))).status).toBe(429);
  });
});

describe('changing the account email', () => {
  const PASSWORD = 'password123';
  const STRANGER_NAME = 'Your beta seat is ready';

  async function signedIn(db: Env['DB'], email: string, sent: SentMessage[]): Promise<{ auth: ReturnType<typeof createAuth>; cookie: string }> {
    const auth = createAuth(makeEnv(db, sent));
    const signIn = await auth.handler(post('/api/auth/sign-in/email', { email, password: PASSWORD }));
    return { auth, cookie: signIn.headers.get('set-cookie')!.split(';')[0] };
  }

  async function usersAt(db: Env['DB'], ...emails: string[]): Promise<Array<{ email: string; emailVerified: number }>> {
    const marks = emails.map(() => '?').join(', ');
    const rows = (await db.prepare(`SELECT email, emailVerified FROM user WHERE email IN (${marks}) ORDER BY email`).bind(...emails).all()) as { results: Array<{ email: string; emailVerified: number }> };
    return rows.results;
  }

  function mailTo(sent: SentMessage[], address: string): SentMessage {
    const found = sent.find((message) => message.to === address);
    expect(found).toBeDefined();
    return found!;
  }

  it('asks for the current password before sending anything', async () => {
    const db = await createTestD1();
    await seedUser(db, 'old@x.test', PASSWORD, 'Old');
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'old@x.test', sent);

    const missing = await auth.handler(post('/api/auth/change-email', { newEmail: 'new@x.test' }, cookie));
    const wrong = await auth.handler(post('/api/auth/change-email', { newEmail: 'new@x.test', currentPassword: 'not-the-password' }, cookie));

    expect(missing.status).toBe(400);
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { code: string }).code).toBe('INVALID_PASSWORD');
    expect(sent).toHaveLength(0);
  });

  it('keeps the old address until the link sent to the new address is opened, and says what the link is for', async () => {
    const db = await createTestD1();
    await seedUser(db, 'old@x.test', PASSWORD, STRANGER_NAME);
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'old@x.test', sent);

    const change = await auth.handler(post('/api/auth/change-email', { newEmail: 'new@x.test', currentPassword: PASSWORD, callbackURL: `${BASE_URL}/dashboard/` }, cookie));

    expect(change.status).toBe(200);
    const toNew = mailTo(sent, 'new@x.test');
    expect(toNew.subject).toBe('Confirm your new Testosaurus sign-in email');
    expect(toNew.text.split('\n')[0]).toBe('Confirm your new sign-in email');
    expect(toNew.text).toContain('Confirm this address to make it your Testosaurus sign-in email');
    expect(toNew.text).toContain('old@x.test');
    expect(toNew.text).toContain('The link works for one hour.');
    expect(toNew.text).toContain("If you didn't ask for this, ignore this email; your sign-in email stays the same.");
    expect(toNew.html).toContain('>Confirm the change</a>');
    expect(toNew.text).not.toContain('finish creating');
    expect(toNew.text).not.toContain("If you didn't sign up");
    expect(toNew.text).not.toContain('If the button does not work');
    expect(toNew.html).not.toContain('If the button does not work');
    expect(toNew.text).not.toContain('beta seat');
    expect(toNew.html).not.toContain('beta seat');
    expect(await usersAt(db, 'old@x.test', 'new@x.test')).toEqual([{ email: 'old@x.test', emailVerified: 1 }]);

    const confirm = await auth.handler(new Request(linkIn(toNew), { headers: { cookie } }));

    expect(confirm.status).toBe(302);
    expect(await usersAt(db, 'old@x.test', 'new@x.test')).toEqual([{ email: 'new@x.test', emailVerified: 1 }]);
  });

  it('tells the old address about the request without a link', async () => {
    const db = await createTestD1();
    await seedUser(db, 'old@x.test', PASSWORD, 'Old');
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'old@x.test', sent);

    await auth.handler(post('/api/auth/change-email', { newEmail: 'new@x.test', currentPassword: PASSWORD }, cookie));

    expect(sent).toHaveLength(2);
    const notice = mailTo(sent, 'old@x.test');
    expect(notice.subject).toBe('Your Testosaurus sign-in email may change');
    expect(notice.text.split('\n')[0]).toBe('Your sign-in email may change');
    expect(notice.text).toContain("Someone asked to change this account's sign-in email to n…@x.test. It changes only after that address confirms.");
    expect(notice.text).not.toContain('new@x.test');
    expect(notice.html).not.toContain('new@x.test');
    expect(notice.html).toContain('<span style="white-space:nowrap;">n…@x.test</span>');
    expect(notice.text).toContain('If you didn\'t ask for this, change your password now: use "Forgot password?" on the sign-in page.');
    expect(notice.html).toContain('>security</p>');
    expect(notice.text).not.toContain('verify-email');
  });

  it('refuses the change link in a browser that is not signed in to the account', async () => {
    const db = await createTestD1();
    await seedUser(db, 'owner@x.test', PASSWORD, 'Owner');
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'owner@x.test', sent);
    await auth.handler(post('/api/auth/change-email', { newEmail: 'elsewhere@y.test', currentPassword: PASSWORD, callbackURL: `${BASE_URL}/dashboard/` }, cookie));

    const opened = await auth.handler(new Request(linkIn(mailTo(sent, 'elsewhere@y.test'))));

    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${BASE_URL}/dashboard/?link=verify&error=INVALID_TOKEN`);
    expect(opened.headers.get('set-cookie')).toBeNull();
    expect(await usersAt(db, 'owner@x.test', 'elsewhere@y.test')).toEqual([{ email: 'owner@x.test', emailVerified: 1 }]);
  });

  it('refuses the change link once a password reset has ended the session', async () => {
    const db = await createTestD1();
    await seedUser(db, 'owner@x.test', PASSWORD, 'Owner');
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'owner@x.test', sent);
    await auth.handler(post('/api/auth/change-email', { newEmail: 'thief@y.test', currentPassword: PASSWORD, callbackURL: `${BASE_URL}/dashboard/` }, cookie));
    const changeLink = linkIn(mailTo(sent, 'thief@y.test'));

    await auth.handler(post('/api/auth/request-password-reset', { email: 'owner@x.test', redirectTo: `${BASE_URL}/dashboard/` }));
    const resetMail = sent.find((message) => message.subject === 'Reset your Testosaurus password')!;
    const token = /\/reset-password\/([^?]+)/.exec(resetMail.text)![1];
    const reset = await auth.handler(post('/api/auth/reset-password', { newPassword: 'brandnew456', token }));
    expect(reset.status).toBe(200);

    const withOldCookie = await auth.handler(new Request(changeLink, { headers: { cookie } }));
    const withNoCookie = await auth.handler(new Request(changeLink));

    for (const opened of [withOldCookie, withNoCookie]) {
      expect(opened.status).toBe(302);
      expect(opened.headers.get('location')).toBe(`${BASE_URL}/dashboard/?link=verify&error=INVALID_TOKEN`);
      expect(opened.headers.get('set-cookie')).toBeNull();
    }
    expect(await usersAt(db, 'owner@x.test', 'thief@y.test')).toEqual([{ email: 'owner@x.test', emailVerified: 1 }]);
  });

  it('answers a change to an address that already has an account with the same 200 and changes nothing', async () => {
    const db = await createTestD1();
    await seedUser(db, 'mine@x.test', PASSWORD, 'Mine');
    await seedUser(db, 'theirs@x.test', PASSWORD, 'Theirs');
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'mine@x.test', sent);

    const change = await auth.handler(post('/api/auth/change-email', { newEmail: 'theirs@x.test', currentPassword: PASSWORD }, cookie));

    expect(change.status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it('answers the sixth change request from one address within an hour with 429', async () => {
    const db = await createTestD1();
    await seedUser(db, 'busy@x.test', PASSWORD, 'Busy');
    const sent: SentMessage[] = [];
    const { auth, cookie } = await signedIn(db, 'busy@x.test', sent);
    const request = (index: number) => new Request(`${BASE_URL}/api/auth/change-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'cf-connecting-ip': '203.0.113.60' },
      body: JSON.stringify({ newEmail: `next${index}@x.test`, currentPassword: PASSWORD })
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await auth.handler(request(attempt))).status).toBe(200);
    }
    expect((await auth.handler(request(5))).status).toBe(429);
  });
});
