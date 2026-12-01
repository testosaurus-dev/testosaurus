import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BASE, createKit } from './connect-test-kit';
import type { ConnectKit } from './connect-test-kit';
import { seedUser } from './test-env';

const VICTIM = 'victim@example.com';
const BINDING = 'testosaurus.verify_binding';
const SESSION = 'better-auth.session_token';
const VERIFY_LINK = /https?:\/\/[^\s"<>]*verify-email\?token=[^\s"<>]+/;
const RESET_LINK = /https?:\/\/[^\s"<>]*\/reset-password\/[^\s"<>]+/;
const ATTACKER_IP = '198.51.100.9';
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

async function startAttack(): Promise<{ user_code: string; device_code: string; code: string; callback: string }> {
  const start = await kit.agent('/api/v1/connect', { json: { client: 'claude-code', device_name: 'attacker-box', app: { name: 'evil', domains: ['localhost'] } }, ip: ATTACKER_IP, cf: ROMANIA });
  expect(start.status).toBe(200);
  const started = (await start.json()) as { user_code: string; device_code: string };
  const code = started.user_code.replace('-', '');
  return { ...started, code, callback: `${BASE}/dashboard/?connect=${code}&agent=claude-code` };
}

async function triggerResend(callbackURL: string): Promise<Response> {
  const resend = await kit.agent('/api/auth/send-verification-email', { json: { email: VICTIM, callbackURL }, ip: ATTACKER_IP, headers: { origin: BASE } });
  await kit.settle();
  return resend;
}

function mailedLink(): URL {
  const mail = [...kit.sent].reverse().find((message) => message.to === VICTIM && message.subject === 'Confirm your email for Testosaurus');
  expect(mail, 'a confirmation mail to the victim').toBeDefined();
  return new URL(VERIFY_LINK.exec(mail!.text)![0]);
}

async function attackerPoll(deviceCode: string): Promise<Response> {
  return kit.agent('/api/v1/connect/token', { json: { device_code: deviceCode }, ip: ATTACKER_IP });
}

describe('code fixation through a confirmation email the attacker triggers', () => {
  it('mails a genuine link whose callback no longer carries the attacker code', async () => {
    await seedUser(kit.db, VICTIM, 'password123', 'Victim', { verified: false });
    const attack = await startAttack();

    const resend = await triggerResend(attack.callback);

    expect(resend.status).toBe(200);
    const mail = kit.sent.find((message) => message.to === VICTIM);
    expect(mail?.subject).toBe('Confirm your email for Testosaurus');
    const callback = mailedLink().searchParams.get('callbackURL') ?? '';
    expect(callback).toBe(`${BASE}/dashboard/`);
    expect(callback).not.toContain('connect');
    expect(callback).not.toContain('agent');
    expect(decodeURIComponent(mail!.text)).not.toContain(attack.code);
  });

  it('turns the connect redirect variant into the bare dashboard', async () => {
    await seedUser(kit.db, VICTIM, 'password123', 'Victim', { verified: false });
    const attack = await startAttack();

    await triggerResend(`/connect?code=${attack.code}&agent=claude-code`);

    expect(mailedLink().searchParams.get('callbackURL')).toBe(`${BASE}/dashboard/`);
  });

  it('signs a victim who holds a binding in on the genuine link, but not onto the attacker code', async () => {
    const attack = await startAttack();
    const victimIp = freshIp();
    const signUp = await kit.agent('/api/auth/sign-up/email', { json: { email: VICTIM, password: 'password123', name: 'Victim', callbackURL: `${BASE}/dashboard/` }, ip: victimIp, headers: { origin: BASE } });
    expect(signUp.status).toBe(200);
    const binding = pairOf(signUp, BINDING);
    await triggerResend(attack.callback);
    const link = mailedLink();

    const verify = await kit.agent(link.pathname + link.search, { ip: victimIp, headers: { cookie: binding } });

    expect(verify.status).toBe(302);
    expect(verify.headers.get('location')).toBe(`${BASE}/dashboard/`);
    expect(verify.headers.get('location')).not.toContain('connect=');
    const session = pairOf(verify, SESSION);
    const lookup = await kit.agent('/api/auth/get-session', { headers: { cookie: session }, ip: victimIp });
    expect(((await lookup.json()) as { user: { email: string } }).user.email).toBe(VICTIM);
  });

  it('mails the victim no link at all when the attacker signs up with the victim address and the attacker code', async () => {
    await seedUser(kit.db, VICTIM, 'password123', 'Victim', { verified: false });
    const attack = await startAttack();

    const signUp = await kit.agent('/api/auth/sign-up/email', { json: { email: VICTIM, password: 'attacker-pass1', name: 'Attacker', callbackURL: attack.callback }, ip: ATTACKER_IP, headers: { origin: BASE } });
    await kit.settle();

    expect(signUp.status).toBe(200);
    expect(kit.sent.filter((message) => message.to === VICTIM && message.subject === 'Confirm your email for Testosaurus')).toEqual([]);
    expect(decodeURIComponent(kit.sent.map((message) => message.text).join('\n'))).not.toContain(attack.code);
  });

  it('lands a victim without a binding on the strict landing when the attacker own sign-up link, which does carry the code, reaches them', async () => {
    const attack = await startAttack();
    const signUp = await kit.agent('/api/auth/sign-up/email', { json: { email: 'attacker@example.com', password: 'attacker-pass1', name: 'Attacker', callbackURL: attack.callback }, ip: ATTACKER_IP, headers: { origin: BASE } });
    await kit.settle();
    expect(signUp.status).toBe(200);
    const mail = kit.sent.find((message) => message.to === 'attacker@example.com' && message.subject === 'Confirm your email for Testosaurus');
    const forwarded = new URL(VERIFY_LINK.exec(mail!.text)![0]);

    const victimClick = await kit.agent(forwarded.pathname + forwarded.search, { ip: freshIp() });

    expect(victimClick.status).toBe(302);
    expect(victimClick.headers.get('location')).toBe(`${BASE}/dashboard/?emailConfirmed=1`);
    expect(victimClick.headers.getSetCookie()).toEqual([]);
    const poll = await attackerPoll(attack.device_code);
    expect(poll.status).toBe(400);
  });

  it('keeps the attacker poll waiting, because nobody ever approved the code', async () => {
    await seedUser(kit.db, VICTIM, 'password123', 'Victim', { verified: false });
    const attack = await startAttack();
    await triggerResend(attack.callback);
    const link = mailedLink();
    await kit.agent(link.pathname + link.search, { ip: freshIp() });

    const poll = await attackerPoll(attack.device_code);

    expect(poll.status).toBe(400);
    expect(await poll.json()).toMatchObject({ error: 'authorization_pending' });
  });
});

describe('code fixation through a password reset the attacker triggers', () => {
  async function resetLink(redirectTo: string): Promise<URL> {
    const reset = await kit.agent('/api/auth/request-password-reset', { json: { email: VICTIM, redirectTo }, ip: ATTACKER_IP, headers: { origin: BASE } });
    expect(reset.status).toBe(200);
    await kit.settle();
    const mail = kit.sent.find((message) => message.to === VICTIM && message.subject === 'Reset your Testosaurus password');
    expect(mail, 'a reset mail to the victim').toBeDefined();
    return new URL(RESET_LINK.exec(mail!.text)![0]);
  }

  it('mails a reset link that lands with only the link marker, and opening it carries no connect code', async () => {
    await seedUser(kit.db, VICTIM, 'password123', 'Victim');
    const attack = await startAttack();

    const link = await resetLink(attack.callback);

    expect(link.searchParams.get('callbackURL')).toBe(`${BASE}/dashboard/?link=reset`);
    const opened = await kit.agent(link.pathname + link.search, { ip: freshIp() });
    expect(opened.status).toBe(302);
    const location = new URL(opened.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(`${BASE}/dashboard/`);
    expect([...location.searchParams.keys()]).toEqual(['link', 'token']);
  });

  it('lands with only the link marker even when the attacker edits the callback of a reset link of their own', async () => {
    await seedUser(kit.db, VICTIM, 'password123', 'Victim');
    const attack = await startAttack();
    const link = await resetLink(`${BASE}/dashboard/`);
    link.searchParams.set('callbackURL', attack.callback);

    const opened = await kit.agent(link.pathname + link.search, { ip: freshIp() });

    expect(opened.status).toBe(302);
    const location = new URL(opened.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(`${BASE}/dashboard/`);
    expect([...location.searchParams.keys()]).toEqual(['link', 'token']);
    expect(opened.headers.get('location')).not.toContain('connect');
  });
});
