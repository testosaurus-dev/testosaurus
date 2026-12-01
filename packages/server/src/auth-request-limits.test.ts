import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { createAuth } from './auth';
import type { Env } from './types';

const BASE_URL = 'http://localhost:8787';
const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const PASSWORD = 'password123';
const CONFIRM_SUBJECT = 'Confirm your email for Testosaurus';
const RESET_SUBJECT = 'Reset your Testosaurus password';
const DAY_START = '2026-10-20T00:00:00.000Z';

interface Mail {
  to: string;
  subject: string;
}

interface Rig {
  db: Env['DB'];
  sent: Mail[];
  auth: ReturnType<typeof createAuth>;
  post(path: string, body: Record<string, unknown>, headers?: Record<string, string>): Promise<Response>;
  resend(email: string): Promise<Response>;
  reset(email: string): Promise<Response>;
  signUp(email: string): Promise<Response>;
  signIn(email: string): Promise<Response>;
  mailsTo(email: string, subject: string): number;
}

function clock(time: string): void {
  vi.setSystemTime(new Date(`2026-10-20T${time}Z`));
}

let requestCounter = 0;

function nextAddress(): string {
  requestCounter += 1;
  return `10.1.${Math.floor(requestCounter / 250)}.${requestCounter % 250}`;
}

async function newRig(email: { send: (message: Mail) => Promise<void> } | null = null): Promise<Rig> {
  const db = await createTestD1();
  const sent: Mail[] = [];
  const sender = email ?? { send: async (message: Mail) => { sent.push(message); } };
  const auth = createAuth({ DB: db, AUTH_SECRET: SECRET, APP_BASE_URL: BASE_URL, EMAIL: sender } as unknown as Env);
  const rig: Rig = {
    db,
    sent,
    auth,
    post(path, body, headers = {}) {
      return auth.handler(new Request(`${BASE_URL}/api/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': nextAddress(), ...headers }, body: JSON.stringify(body) }));
    },
    resend: (address) => rig.post('/send-verification-email', { email: address }),
    reset: (address) => rig.post('/request-password-reset', { email: address, redirectTo: `${BASE_URL}/dashboard/` }),
    signUp: (address) => rig.post('/sign-up/email', { email: address, password: PASSWORD, name: 'Tester' }),
    signIn: (address) => rig.post('/sign-in/email', { email: address, password: PASSWORD }),
    mailsTo: (address, subject) => sent.filter((message) => message.to === address && message.subject === subject).length
  };
  return rig;
}

async function statuses(requests: Array<() => Promise<Response>>): Promise<number[]> {
  const out: number[] = [];
  for (const request of requests) out.push((await request()).status);
  return out;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T10:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('confirmation mail requests', { timeout: 60_000 }, () => {
  it('answer an unknown, a verified and an unverified address alike: 200, 200, 200, 429, with identical bodies', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'done@x.test', PASSWORD, 'Done');
    await seedUser(rig.db, 'pending@x.test', PASSWORD, 'Pending', { verified: false });
    const bodies: Record<string, string[]> = {};
    const codes: Record<string, number[]> = {};

    for (const address of ['ghost@x.test', 'done@x.test', 'pending@x.test']) {
      codes[address] = [];
      bodies[address] = [];
      for (let attempt = 0; attempt < 4; attempt++) {
        const response = await rig.resend(address);
        codes[address].push(response.status);
        bodies[address].push(await response.text());
      }
    }

    for (const address of Object.keys(codes)) expect(codes[address]).toEqual([200, 200, 200, 429]);
    expect(bodies['ghost@x.test']).toEqual(bodies['done@x.test']);
    expect(bodies['ghost@x.test']).toEqual(bodies['pending@x.test']);
    expect(rig.mailsTo('pending@x.test', CONFIRM_SUBJECT)).toBe(3);
    expect(rig.mailsTo('ghost@x.test', CONFIRM_SUBJECT) + rig.mailsTo('done@x.test', CONFIRM_SUBJECT)).toBe(0);
  });

  it('carry the code, the message and the seconds to the next UTC day in the 429 body', async () => {
    const rig = await newRig();
    clock('21:30:00.000');
    for (let attempt = 0; attempt < 3; attempt++) await rig.resend('ghost@x.test');

    const refused = await rig.resend('ghost@x.test');

    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({
      code: 'VERIFICATION_LIMIT',
      message: "You've reached today's limit of 3 confirmation emails for this address. Try again tomorrow.",
      retryAfterSeconds: 2.5 * 3600
    });
  });

  it('count the address in any case and spelling, and start again on the next UTC day', async () => {
    const rig = await newRig();
    clock('23:59:00.000');
    await statuses([() => rig.resend('Ghost@X.test'), () => rig.resend('ghost@X.test'), () => rig.resend('GHOST@x.test')]);

    expect((await rig.resend('ghost@x.test')).status).toBe(429);
    vi.setSystemTime(new Date(new Date(DAY_START).getTime() + 86_400_000));
    expect((await rig.resend('ghost@x.test')).status).toBe(200);
  });

  it('charge nothing for a request that is not a well-formed email', async () => {
    const rig = await newRig();

    const malformed = await statuses([() => rig.resend('not-an-address'), () => rig.resend('not-an-address'), () => rig.resend('not-an-address'), () => rig.resend('not-an-address')]);
    const first = await rig.resend('ghost@x.test');

    expect(malformed).toEqual([400, 400, 400, 400]);
    expect(first.status).toBe(200);
  });

  it('keep the sequence 200 with a mail, 200 with a mail, 429 after a sign-up for a new address', async () => {
    const rig = await newRig();
    expect((await rig.signUp('fresh@x.test')).status).toBe(200);
    expect(rig.mailsTo('fresh@x.test', CONFIRM_SUBJECT)).toBe(1);

    const results: number[] = [];
    const mailsAfter: number[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      results.push((await rig.resend('fresh@x.test')).status);
      mailsAfter.push(rig.mailsTo('fresh@x.test', CONFIRM_SUBJECT));
    }

    expect(results).toEqual([200, 200, 429]);
    expect(mailsAfter).toEqual([2, 3, 3]);
  });

  it('keep the same status sequence after a sign-up with an existing verified address, which gets the notice', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'done@x.test', PASSWORD, 'Done');
    expect((await rig.signUp('done@x.test')).status).toBe(200);
    expect(rig.mailsTo('done@x.test', 'You already have a Testosaurus account')).toBe(1);

    const results = await statuses([() => rig.resend('done@x.test'), () => rig.resend('done@x.test'), () => rig.resend('done@x.test')]);

    expect(results).toEqual([200, 200, 429]);
  });

  it('keep the sequence after a sign-up with an existing unverified address too', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'pending@x.test', PASSWORD, 'Pending', { verified: false });
    await rig.signUp('pending@x.test');

    const results = await statuses([() => rig.resend('pending@x.test'), () => rig.resend('pending@x.test'), () => rig.resend('pending@x.test')]);

    expect(results).toEqual([200, 200, 429]);
    expect(rig.mailsTo('pending@x.test', CONFIRM_SUBJECT)).toBe(2);
  });

  it('count an unverified sign-in that gets the right password, and every 200 resend of a real address came with a mail', async () => {
    const rig = await newRig();
    await rig.signUp('fresh@x.test');
    const signIn = await rig.signIn('fresh@x.test');
    expect(signIn.status).toBe(403);
    expect(rig.mailsTo('fresh@x.test', CONFIRM_SUBJECT)).toBe(2);

    const first = await rig.resend('fresh@x.test');
    const second = await rig.resend('fresh@x.test');

    expect([first.status, second.status]).toEqual([200, 429]);
    expect(rig.mailsTo('fresh@x.test', CONFIRM_SUBJECT)).toBe(3);
  });

  it('never block the mail of a real sign-up because the address was asked for before', async () => {
    const rig = await newRig();
    await statuses([() => rig.resend('later@x.test'), () => rig.resend('later@x.test'), () => rig.resend('later@x.test')]);
    expect((await rig.resend('later@x.test')).status).toBe(429);

    const signUp = await rig.signUp('later@x.test');

    expect(signUp.status).toBe(200);
    expect(rig.mailsTo('later@x.test', CONFIRM_SUBJECT)).toBe(1);
  });

  it('still answer an unverified sign-in with 403 and no mail once the count is used', async () => {
    const rig = await newRig();
    await seedUser(rig.db, 'pending@x.test', PASSWORD, 'Pending', { verified: false });

    const results = await statuses([() => rig.signIn('pending@x.test'), () => rig.signIn('pending@x.test'), () => rig.signIn('pending@x.test'), () => rig.signIn('pending@x.test')]);

    expect(results).toEqual([403, 403, 403, 403]);
    expect(rig.mailsTo('pending@x.test', CONFIRM_SUBJECT)).toBe(3);
  });

  it('refund the charge when the mail cannot be delivered, so a failed mail never uses up the day', async () => {
    const rig = await newRig({ send: async () => { throw new Error('mail down'); } });
    await seedUser(rig.db, 'pending@x.test', PASSWORD, 'Pending', { verified: false });

    const results = await statuses(Array.from({ length: 5 }, () => () => rig.resend('pending@x.test')));

    expect(results).toEqual([503, 503, 503, 503, 503]);
  });

  it('answer the per-IP rule with a 429 that has no code', async () => {
    const rig = await newRig();
    const headers = { 'cf-connecting-ip': '203.0.113.77' };

    let last: Response | null = null;
    for (let attempt = 0; attempt < 6; attempt++) last = await rig.post('/send-verification-email', { email: `ghost${attempt}@x.test` }, headers);

    expect(last!.status).toBe(429);
    expect(((await last!.json()) as { code?: string }).code).toBeUndefined();
  });
});

describe('reset link requests', { timeout: 60_000 }, () => {
  async function seedReal(rig: Rig): Promise<void> {
    await seedUser(rig.db, 'real@x.test', PASSWORD, 'Real');
  }

  it('slide: a request just after a 5-minute bucket edge is refused with the seconds left, for a real and an unknown address alike', async () => {
    const rig = await newRig();
    await seedReal(rig);
    const bodies: Record<string, unknown[]> = {};

    for (const address of ['real@x.test', 'ghost@x.test']) {
      clock('14:04:59.000');
      expect((await rig.reset(address)).status).toBe(200);
      clock('14:05:01.000');
      const refused = await rig.reset(address);
      expect(refused.status).toBe(429);
      bodies[address] = [await refused.json()];
      clock('14:09:59.000');
      expect((await rig.reset(address)).status).toBe(200);
    }

    expect(bodies['real@x.test']).toEqual([{ code: 'RESET_LIMIT', reason: 'spacing', message: 'Wait a few minutes before you ask for another reset link.', retryAfterSeconds: 298 }]);
    expect(bodies['ghost@x.test']).toEqual(bodies['real@x.test']);
    expect(rig.mailsTo('real@x.test', RESET_SUBJECT)).toBe(2);
    expect(rig.mailsTo('ghost@x.test', RESET_SUBJECT)).toBe(0);
  });

  it('allow five requests five minutes apart with a mail each, refuse the sixth for the day, and do not count spacing refusals', async () => {
    const rig = await newRig();
    await seedReal(rig);
    const results: number[] = [];

    for (const [index, time] of ['10:00:00.000', '10:05:00.000', '10:10:00.000', '10:15:00.000', '10:20:00.000'].entries()) {
      clock(time);
      results.push((await rig.reset('real@x.test')).status);
      expect(rig.mailsTo('real@x.test', RESET_SUBJECT)).toBe(index + 1);
      clock(time.replace(/:00\.000$/, ':30.000'));
      expect((await rig.reset('real@x.test')).status).toBe(429);
    }
    clock('10:25:00.000');
    const sixth = await rig.reset('real@x.test');

    expect(results).toEqual([200, 200, 200, 200, 200]);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({
      code: 'RESET_LIMIT',
      reason: 'daily',
      message: "You've reached today's limit of reset links for this address. Try again tomorrow.",
      retryAfterSeconds: 13 * 3600 + 35 * 60
    });
    expect(rig.mailsTo('real@x.test', RESET_SUBJECT)).toBe(5);
  });

  it('keep the spacing when the mail cannot be delivered, so a real and an unknown address answer alike', async () => {
    const rig = await newRig({ send: async () => { throw new Error('mail down'); } });
    await seedReal(rig);
    const answers: Record<string, unknown[]> = {};

    for (const address of ['real@x.test', 'ghost@x.test']) {
      clock('14:00:00.000');
      const first = await rig.reset(address);
      clock('14:01:00.000');
      const second = await rig.reset(address);
      answers[address] = [first.status, second.status, await second.json()];
    }

    expect(answers['real@x.test']).toEqual([200, 429, { code: 'RESET_LIMIT', reason: 'spacing', message: 'Wait a few minutes before you ask for another reset link.', retryAfterSeconds: 240 }]);
    expect(answers['ghost@x.test']).toEqual(answers['real@x.test']);
  });

  it('send the mail of a request exactly five minutes after the last even when the stored link was written a few milliseconds after the check', async () => {
    const rig = await newRig();
    await seedReal(rig);
    clock('14:04:59.000');
    expect((await rig.reset('real@x.test')).status).toBe(200);
    await rig.db.prepare("UPDATE verification SET createdAt = '2026-10-20T14:04:59.005Z' WHERE identifier LIKE 'reset-password:%'").run();

    clock('14:09:59.000');
    expect((await rig.reset('real@x.test')).status).toBe(200);

    expect(rig.mailsTo('real@x.test', RESET_SUBJECT)).toBe(2);
  });

  it('refuse a daily-capped request without touching the spacing mark', async () => {
    const rig = await newRig();
    for (const time of ['10:00:00.000', '10:05:00.000', '10:10:00.000', '10:15:00.000', '10:20:00.000']) {
      clock(time);
      await rig.reset('ghost@x.test');
    }
    clock('10:26:00.000');
    expect((await rig.reset('ghost@x.test')).status).toBe(429);

    const marks = (await rig.db.prepare('SELECT last_at FROM email_request_marks').all()).results as Array<{ last_at: string }>;

    expect(marks).toEqual([{ last_at: '2026-10-20T10:20:00.000Z' }]);
  });

  it('count requests for an address that is in no way an account and start again the next UTC day', async () => {
    const rig = await newRig();
    for (const time of ['10:00:00.000', '10:05:00.000', '10:10:00.000', '10:15:00.000', '10:20:00.000']) {
      clock(time);
      await rig.reset('ghost@x.test');
    }
    clock('23:50:00.000');
    expect((await rig.reset('ghost@x.test')).status).toBe(429);

    vi.setSystemTime(new Date(new Date(DAY_START).getTime() + 86_400_000 + 60_000));

    expect((await rig.reset('ghost@x.test')).status).toBe(200);
  });

  it('charge nothing for a request that is not a well-formed email', async () => {
    const rig = await newRig();

    const results = await statuses([() => rig.reset('nope'), () => rig.reset('nope'), () => rig.reset('ghost@x.test')]);

    expect(results).toEqual([400, 400, 200]);
  });

  it('answer the per-IP rule with a 429 that has no code, and leave the other addresses alone', async () => {
    const rig = await newRig();
    const headers = { 'cf-connecting-ip': '203.0.113.78' };

    let last: Response | null = null;
    for (let attempt = 0; attempt < 6; attempt++) last = await rig.post('/request-password-reset', { email: `ghost${attempt}@x.test`, redirectTo: `${BASE_URL}/dashboard/` }, headers);

    expect(last!.status).toBe(429);
    expect(((await last!.json()) as { code?: string }).code).toBeUndefined();
  });
});
