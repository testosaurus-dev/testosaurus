import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BASE, createKit } from './connect-test-kit';
import type { ConnectKit } from './connect-test-kit';
import { seedUser } from './test-env';
import { findByDeviceCode } from './db/connect-requests';

const VICTIM = 'victim@example.com';
const ATTACKER = 'chxx+1@example.com';
const BINDING = 'testosaurus.verify_binding';
const SESSION = 'better-auth.session_token';
const ROMANIA = { country: 'RO', city: 'Bucharest' };

let kit: ConnectKit;
let addressCounter = 0;

beforeAll(async () => {
  kit = await createKit();
});

beforeEach(async () => {
  await kit.reset();
});

function freshIp(): string {
  addressCounter += 1;
  return `192.0.2.${addressCounter}`;
}

function pairOf(response: Response, name: string): string {
  const entry = response.headers.getSetCookie().find((candidate) => candidate.startsWith(`${name}=`));
  expect(entry, `Set-Cookie for ${name}`).toBeDefined();
  return entry!.split(';')[0];
}

function hasNoSession(response: Response): boolean {
  return !response.headers.getSetCookie().some((entry) => entry.startsWith(`${SESSION}=`));
}

interface Actor {
  id: string;
  cookie: string;
  ip: string;
}

async function seedVictim(): Promise<Actor> {
  const id = await seedUser(kit.db, VICTIM, 'password123', 'Victim');
  const ip = freshIp();
  const signIn = await kit.agent('/api/auth/sign-in/email', { json: { email: VICTIM, password: 'password123' }, ip, headers: { origin: BASE } });
  expect(signIn.status).toBe(200);
  return { id, cookie: pairOf(signIn, SESSION), ip };
}

async function whoIs(cookie: string | null): Promise<string | null> {
  const response = await kit.agent('/api/auth/get-session', { headers: cookie ? { cookie } : {}, ip: freshIp() });
  const body = (await response.json()) as { user?: { email: string } } | null;
  return body?.user?.email ?? null;
}

function verifyLinkTo(address: string): URL {
  const mail = kit.sent.find((message) => message.to === address && message.subject === 'Confirm your email for Testosaurus');
  expect(mail, `confirmation mail to ${address}`).toBeDefined();
  return new URL(/https?:\/\/[^\s"<>]*verify-email\?token=[^\s"<>]+/.exec(mail!.text)![0]);
}

async function startAgentRequest(ip: string, deviceName: string): Promise<{ user_code: string; device_code: string }> {
  const start = await kit.agent('/api/v1/connect', { json: { client: 'claude-code', device_name: deviceName, app: { name: 'shop', domains: ['localhost'] } }, ip, cf: ROMANIA });
  expect(start.status).toBe(200);
  return (await start.json()) as { user_code: string; device_code: string };
}

async function approve(started: { user_code: string }, actor: Actor, userId: string): Promise<Response> {
  return kit.agent('/api/connect/approve', {
    json: { code: started.user_code, project: { create: { name: 'shop' } }, domains: ['localhost'], confirmed_location: false, user_id: userId },
    headers: { origin: BASE, cookie: actor.cookie },
    ip: actor.ip,
    cf: ROMANIA
  });
}

async function attackerLink(callbackURL: string, route: 'resend' | 'sign-up'): Promise<URL> {
  const ip = freshIp();
  if (route === 'resend') {
    await seedUser(kit.db, ATTACKER, 'password456', 'Attacker', { verified: false });
    const resend = await kit.agent('/api/auth/send-verification-email', { json: { email: ATTACKER, callbackURL }, ip, headers: { origin: BASE } });
    expect(resend.status).toBe(200);
  } else {
    const signUp = await kit.agent('/api/auth/sign-up/email', { json: { email: ATTACKER, password: 'password456', name: 'Attacker', callbackURL }, ip, headers: { origin: BASE } });
    expect(signUp.status).toBe(200);
  }
  await kit.settle();
  return verifyLinkTo(ATTACKER);
}

async function attackerId(): Promise<string> {
  return ((await kit.db.prepare('SELECT id FROM user WHERE email = ?').bind(ATTACKER).first()) as { id: string }).id;
}

async function count(table: string, column: string, value: string): Promise<number> {
  return ((await kit.db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${column} = ?`).bind(value).first()) as { c: number }).c;
}

describe('a genuine confirmation link forwarded to a signed-in user right before approval', () => {
  it.each([
    ['one the attacker had mailed with a resend', 'resend', `${BASE}/docs/connect.md`],
    ['one from the attacker own sign-up, with an approval code in its callback', 'sign-up', `${BASE}/dashboard/?connect=BCDFGHJK&agent=claude-code`]
  ] as const)('does not switch the victim to the attacker account (%s)', async (_name, route, callbackURL) => {
    const victim = await seedVictim();
    const link = await attackerLink(callbackURL, route);

    const click = await kit.agent(link.pathname + link.search, { ip: victim.ip, headers: { cookie: victim.cookie } });

    expect(click.status).toBe(302);
    expect(click.headers.get('location')).toBe(`${BASE}/dashboard/?emailConfirmed=1`);
    expect(click.headers.getSetCookie()).toEqual([]);
    expect(hasNoSession(click)).toBe(true);
    expect(await whoIs(victim.cookie)).toBe(VICTIM);
    expect(await kit.db.prepare('SELECT emailVerified FROM user WHERE email = ?').bind(ATTACKER).first()).toEqual({ emailVerified: 1 });
    expect(await count('session', 'userId', await attackerId())).toBe(0);
  });

  it('keeps the victim own connection with the victim: the agent gets a key for the victim account and only the victim is told', async () => {
    const victim = await seedVictim();
    const link = await attackerLink(`${BASE}/docs/connect.md`, 'resend');
    await kit.agent(link.pathname + link.search, { ip: victim.ip, headers: { cookie: victim.cookie } });
    const started = await startAgentRequest(victim.ip, 'dev-laptop');

    const approved = await approve(started, victim, victim.id);
    const poll = await kit.agent('/api/v1/connect/token', { json: { device_code: started.device_code }, ip: victim.ip, cf: ROMANIA });
    await kit.settle();

    expect(approved.status).toBe(200);
    expect(poll.status).toBe(200);
    const answer = (await poll.json()) as { account: { email: string }; management_key: { id: string } };
    expect(answer.account.email).toBe(VICTIM);
    const request = await findByDeviceCode(kit.db, started.device_code);
    expect(request?.ownerId).toBe(victim.id);
    expect(await kit.db.prepare('SELECT owner_id FROM management_keys WHERE id = ?').bind(answer.management_key.id).first()).toEqual({ owner_id: victim.id });
    expect(kit.sent.filter((message) => message.subject.includes('connected')).map((message) => message.to)).toEqual([VICTIM]);
    const attacker = await attackerId();
    expect(await count('projects', 'owner_id', attacker)).toBe(0);
    expect(await count('management_keys', 'owner_id', attacker)).toBe(0);
  });

  it('answers 409 account_changed to an approval that names another account, and the request stays pending', async () => {
    const victim = await seedVictim();
    await attackerLink(`${BASE}/docs/connect.md`, 'resend');
    const started = await startAgentRequest(victim.ip, 'dev-laptop');

    const stale = await approve(started, victim, await attackerId());

    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: 'account_changed' });
    expect((await findByDeviceCode(kit.db, started.device_code))?.status).toBe('pending');
    const poll = await kit.agent('/api/v1/connect/token', { json: { device_code: started.device_code }, ip: victim.ip, cf: ROMANIA });
    expect(await poll.json()).toMatchObject({ error: 'authorization_pending' });
  });
});

describe('a genuine confirmation link opened in a browser that is signed out', () => {
  it('verifies the address and signs nobody in', async () => {
    const link = await attackerLink(`${BASE}/dashboard/?connect=BCDFGHJK&agent=claude-code`, 'sign-up');

    const click = await kit.agent(link.pathname + link.search, { ip: freshIp() });

    expect(click.status).toBe(302);
    expect(click.headers.get('location')).toBe(`${BASE}/dashboard/?emailConfirmed=1`);
    expect(click.headers.getSetCookie()).toEqual([]);
    expect(await whoIs(null)).toBeNull();
    expect(await kit.db.prepare('SELECT emailVerified FROM user WHERE email = ?').bind(ATTACKER).first()).toEqual({ emailVerified: 1 });
    expect(await count('session', 'userId', await attackerId())).toBe(0);
  });
});

describe('the browser that signed up', () => {
  it('gets a binding, and the link it opens signs it in and lands on the dashboard with the connect code', async () => {
    const ip = freshIp();
    const callbackURL = `${BASE}/dashboard/?connect=BCDFGHJK&agent=claude-code`;
    const signUp = await kit.agent('/api/auth/sign-up/email', { json: { email: 'newcomer@example.com', password: 'password789', name: 'Newcomer', callbackURL }, ip, headers: { origin: BASE } });
    await kit.settle();
    expect(signUp.status).toBe(200);
    expect(hasNoSession(signUp)).toBe(true);
    const binding = pairOf(signUp, BINDING);
    const link = verifyLinkTo('newcomer@example.com');

    const click = await kit.agent(link.pathname + link.search, { ip, headers: { cookie: binding } });

    expect(click.status).toBe(302);
    expect(click.headers.get('location')).toBe(`${BASE}/dashboard/?connect=BCDFGHJK&agent=claude-code`);
    expect(await whoIs(pairOf(click, SESSION))).toBe('newcomer@example.com');
  });
});
