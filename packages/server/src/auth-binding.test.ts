import { describe, expect, it } from 'vitest';
import {
  VERIFICATION_LINK_TTL_SECONDS,
  emailConfirmedLanding,
  isSameOriginBrowserRequest,
  issueVerifyBinding,
  markedLanding,
  safeEmailCallback,
  verifyBindingCookie,
  verifyBindingMatches
} from './auth-binding';

const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const NOW = Date.UTC(2026, 9, 17, 12, 0, 0);
const ORIGIN = 'https://testosaurus.dev';
const BETA = 'a'.repeat(64);
const DISCOUNT = 'b'.repeat(64);
const WORKSPACE = 'c'.repeat(32);

describe('verify binding value', () => {
  it('lasts one hour', () => {
    expect(VERIFICATION_LINK_TTL_SECONDS).toBe(3600);
  });

  it('has the form <seconds>.<64 hex> and carries neither a user id nor an email', async () => {
    const value = await issueVerifyBinding(SECRET, 'user-1', NOW);
    expect(value).toMatch(/^\d{10}\.[0-9a-f]{64}$/);
    expect(value.startsWith(`${Math.floor(NOW / 1000) + 3600}.`)).toBe(true);
    expect(value).not.toContain('user-1');
  });

  it('matches the user it was issued to, while it is fresh', async () => {
    const value = await issueVerifyBinding(SECRET, 'user-1', NOW);
    expect(await verifyBindingMatches(SECRET, value, 'user-1', NOW)).toBe(true);
    expect(await verifyBindingMatches(SECRET, value, 'user-1', NOW + 3599_000)).toBe(true);
  });

  it('does not match another user', async () => {
    const value = await issueVerifyBinding(SECRET, 'user-1', NOW);
    expect(await verifyBindingMatches(SECRET, value, 'user-2', NOW)).toBe(false);
  });

  it('does not match under another secret', async () => {
    const value = await issueVerifyBinding(SECRET, 'user-1', NOW);
    expect(await verifyBindingMatches(`${SECRET}-other`, value, 'user-1', NOW)).toBe(false);
  });

  it('stops matching one second past its expiry and exactly at it', async () => {
    const value = await issueVerifyBinding(SECRET, 'user-1', NOW);
    expect(await verifyBindingMatches(SECRET, value, 'user-1', NOW + 3600_000)).toBe(false);
    expect(await verifyBindingMatches(SECRET, value, 'user-1', NOW + 3601_000)).toBe(false);
  });

  it('does not match a tampered MAC or a moved expiry', async () => {
    const value = await issueVerifyBinding(SECRET, 'user-1', NOW);
    const [exp, mac] = value.split('.');
    const flipped = `${mac.slice(0, -1)}${mac.endsWith('0') ? '1' : '0'}`;
    expect(await verifyBindingMatches(SECRET, `${exp}.${flipped}`, 'user-1', NOW)).toBe(false);
    expect(await verifyBindingMatches(SECRET, `${Number(exp) + 1000}.${mac}`, 'user-1', NOW)).toBe(false);
  });

  it.each([
    ['null', null],
    ['an empty string', ''],
    ['a word', 'abc'],
    ['an expiry with no MAC', '123.'],
    ['three parts', '1792051200.aa.bb'],
    ['a short expiry', `12345.${'a'.repeat(64)}`],
    ['a short MAC', `1792051200.${'a'.repeat(63)}`],
    ['a long MAC', `1792051200.${'a'.repeat(65)}`],
    ['upper-case hex', `1792051200.${'A'.repeat(64)}`]
  ])('does not match %s', async (_name, value) => {
    expect(await verifyBindingMatches(SECRET, value, 'user-1', NOW)).toBe(false);
  });

  it('does not match an upper-case copy of a genuine MAC', async () => {
    const [exp, mac] = (await issueVerifyBinding(SECRET, 'user-1', NOW)).split('.');
    expect(await verifyBindingMatches(SECRET, `${exp}.${mac.toUpperCase()}`, 'user-1', NOW)).toBe(false);
  });
});

describe('verifyBindingCookie', () => {
  it('uses a plain name and no Secure over http', () => {
    expect(verifyBindingCookie('http://127.0.0.1:8787/api/auth')).toEqual({
      name: 'testosaurus.verify_binding',
      attributes: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 3600, secure: false }
    });
  });

  it('uses the __Host- name and Secure over https', () => {
    expect(verifyBindingCookie('https://testosaurus.dev/api/auth')).toEqual({
      name: '__Host-testosaurus.verify_binding',
      attributes: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 3600, secure: true }
    });
  });

  it('hands out attributes that one caller cannot change for the next', () => {
    const first = verifyBindingCookie('https://testosaurus.dev/api/auth');
    first.attributes.maxAge = 0;
    expect(verifyBindingCookie('https://testosaurus.dev/api/auth').attributes.maxAge).toBe(3600);
  });
});

describe('isSameOriginBrowserRequest', () => {
  it('accepts a request that carries neither Origin nor Sec-Fetch-Site', () => {
    expect(isSameOriginBrowserRequest(new Headers(), ORIGIN)).toBe(true);
    expect(isSameOriginBrowserRequest(undefined, ORIGIN)).toBe(true);
  });

  it('accepts the right Origin and Sec-Fetch-Site same-origin', () => {
    expect(isSameOriginBrowserRequest(new Headers({ origin: ORIGIN }), ORIGIN)).toBe(true);
    expect(isSameOriginBrowserRequest(new Headers({ origin: ORIGIN, 'sec-fetch-site': 'same-origin' }), ORIGIN)).toBe(true);
    expect(isSameOriginBrowserRequest(new Headers({ 'sec-fetch-site': 'same-origin' }), ORIGIN)).toBe(true);
  });

  it.each([
    ['another origin', { origin: 'https://evil.example' }],
    ['the origin on another scheme', { origin: 'http://testosaurus.dev' }],
    ['the origin on another port', { origin: 'https://testosaurus.dev:8443' }],
    ['the origin null', { origin: 'null' }],
    ['an empty origin', { origin: '' }],
    ['cross-site', { 'sec-fetch-site': 'cross-site' }],
    ['same-site', { 'sec-fetch-site': 'same-site' }],
    ['none', { 'sec-fetch-site': 'none' }],
    ['the right origin with cross-site', { origin: ORIGIN, 'sec-fetch-site': 'cross-site' }]
  ])('refuses %s', (_name, headers) => {
    expect(isSameOriginBrowserRequest(new Headers(headers), ORIGIN)).toBe(false);
  });
});

describe('safeEmailCallback', () => {
  it('keeps only the validated beta and discount invitations', () => {
    expect(safeEmailCallback(ORIGIN, `${ORIGIN}/dashboard/?connect=X&agent=claude-code&betaInvite=${BETA}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}`);
    expect(safeEmailCallback(ORIGIN, `/dashboard/?discountInvite=${DISCOUNT}&betaInvite=${BETA}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}&discountInvite=${DISCOUNT}`);
  });

  it('answers the bare landing when nothing is worth keeping', () => {
    expect(safeEmailCallback(ORIGIN, `${ORIGIN}/dashboard/`)).toBe(`${ORIGIN}/dashboard/`);
    expect(safeEmailCallback(ORIGIN, '/dashboard/?view=workspace')).toBe(`${ORIGIN}/dashboard/`);
  });

  it('removes every connect and agent parameter, also when repeated or percent-encoded', () => {
    const cleaned = safeEmailCallback(ORIGIN, `/dashboard/?connect=A&connect=B&agent=x&agent=y&%63onnect=C&betaInvite=${BETA}`);
    expect(cleaned).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}`);
  });

  it.each([
    ['token', 'token=abc'],
    ['referral', `referral=${'d'.repeat(64)}`],
    ['view', 'view=workspace'],
    ['project', 'project=p1'],
    ['auth', 'auth=signup'],
    ['emailConfirmed', 'emailConfirmed=1'],
    ['a percent-encoded connect', '%63onnect=X']
  ])('drops %s', (_name, parameter) => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?${parameter}&betaInvite=${BETA}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}`);
  });

  it.each([
    ['a beta invitation that is not 64 hex', 'betaInvite=abc'],
    ['an upper-case beta invitation', `betaInvite=${'A'.repeat(64)}`],
    ['a long beta invitation', `betaInvite=${'a'.repeat(65)}`],
    ['a discount invitation that is not 64 hex', 'discountInvite=zz']
  ])('drops %s', (_name, parameter) => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?${parameter}`)).toBe(`${ORIGIN}/dashboard/`);
  });

  it('keeps a validated workspace invitation next to the offer ones', () => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?invite=${WORKSPACE}&betaInvite=${BETA}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}&invite=${WORKSPACE}`);
    expect(safeEmailCallback(ORIGIN, `${ORIGIN}/dashboard/?invite=${WORKSPACE}`)).toBe(`${ORIGIN}/dashboard/?invite=${WORKSPACE}`);
  });

  it.each([
    ['a workspace invitation that is 64 hex', `invite=${'c'.repeat(64)}`],
    ['an upper-case workspace invitation', `invite=${'C'.repeat(32)}`],
    ['a workspace invitation of 31 characters', `invite=${'c'.repeat(31)}`],
    ['a workspace invitation of 33 characters', `invite=${'c'.repeat(33)}`],
    ['a workspace invitation that is not hex', `invite=${'z'.repeat(32)}`]
  ])('drops %s', (_name, parameter) => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?${parameter}`)).toBe(`${ORIGIN}/dashboard/`);
  });

  it('keeps the first valid value of a repeated workspace invitation', () => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?invite=nope&invite=${WORKSPACE}&invite=${'d'.repeat(32)}`)).toBe(`${ORIGIN}/dashboard/?invite=${WORKSPACE}`);
  });

  it('keeps the first valid value of a repeated invitation', () => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?betaInvite=nope&betaInvite=${BETA}&betaInvite=${'e'.repeat(64)}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}`);
  });

  it('drops the hash and any credentials in the address', () => {
    expect(safeEmailCallback(ORIGIN, `https://user:pass@testosaurus.dev/dashboard/?betaInvite=${BETA}#connect=X`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}`);
    expect(safeEmailCallback(ORIGIN, 'https://x@testosaurus.dev/dashboard/')).toBe(`${ORIGIN}/dashboard/`);
  });

  it.each([
    ['the connect redirect', '/connect?code=X'],
    ['the connect redirect spelled with an escape', '/%63onnect?code=X'],
    ['the agent text', '/docs/connect.md'],
    ['a dashboard path without the slash', '/dashboard'],
    ['a dashboard path with an escape', '/%64ashboard/'],
    ['a deeper dashboard path', '/dashboard/x'],
    ['dot segments that leave the dashboard', '/dashboard/../connect?code=X'],
    ['another origin', 'https://evil.example/dashboard/?connect=X'],
    ['a scheme-relative address', '//evil.example/dashboard/'],
    ['another port', 'https://testosaurus.dev:8443/dashboard/'],
    ['another scheme', 'http://testosaurus.dev/dashboard/'],
    ['a loopback address', 'http://localhost:8787/dashboard/'],
    ['a javascript address', 'javascript:alert(1)'],
    ['an unparseable value', 'http://[::1'],
    ['an empty value', '']
  ])('answers the bare landing for %s', (_name, value) => {
    expect(safeEmailCallback(ORIGIN, value)).toBe(`${ORIGIN}/dashboard/`);
  });

  describe('with keepConnect', () => {
    const KEEP = { keepConnect: true };

    it('keeps a valid connect code and agent next to the invitations', () => {
      expect(safeEmailCallback(ORIGIN, `/dashboard/?agent=claude-code&connect=BCDFGHJK&discountInvite=${DISCOUNT}&betaInvite=${BETA}`, KEEP)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}&discountInvite=${DISCOUNT}&connect=BCDFGHJK&agent=claude-code`);
    });

    it.each(['claude-code', 'codex', 'cursor', 'other'])('keeps the agent %s', (agent) => {
      expect(safeEmailCallback(ORIGIN, `/dashboard/?agent=${agent}`, KEEP)).toBe(`${ORIGIN}/dashboard/?agent=${agent}`);
    });

    it.each([
      ['BCDFGHJK', 'BCDFGHJK'],
      ['BCDF-GHJK', 'BCDF-GHJK'],
      ['bcdfghjk', 'bcdfghjk'],
      ['bcdf-ghjk', 'bcdf-ghjk'],
      ['BcDf-gHjK', 'BcDf-gHjK']
    ])('keeps the connect code %s', (code, kept) => {
      expect(safeEmailCallback(ORIGIN, `/dashboard/?connect=${code}`, KEEP)).toBe(`${ORIGIN}/dashboard/?connect=${kept}`);
    });

    it.each([
      ['a forbidden letter', 'connect=AEIOUBCD'],
      ['a digit', 'connect=BCDFGHJ1'],
      ['seven letters', 'connect=BCDFGHJ'],
      ['nine letters', 'connect=BCDFGHJKL'],
      ['two hyphens', 'connect=BC-DF-GHJK'],
      ['a hyphen in the wrong place', 'connect=BCD-FGHJK'],
      ['a leading hyphen', 'connect=-BCDFGHJK'],
      ['a trailing hyphen', 'connect=BCDFGHJK-'],
      ['a space', 'connect=BCDF%20GHJK'],
      ['a newline', 'connect=BCDFGHJK%0A'],
      ['an empty value', 'connect='],
      ['an agent outside the list', 'agent=evil'],
      ['an agent in another case', 'agent=Codex'],
      ['an agent with a suffix', 'agent=codex2'],
      ['an empty agent', 'agent=']
    ])('drops %s', (_name, parameter) => {
      expect(safeEmailCallback(ORIGIN, `/dashboard/?${parameter}`, KEEP)).toBe(`${ORIGIN}/dashboard/`);
    });

    it('writes an escaped key back in plain form', () => {
      expect(safeEmailCallback(ORIGIN, '/dashboard/?%63onnect=BCDFGHJK&%61gent=codex', KEEP)).toBe(`${ORIGIN}/dashboard/?connect=BCDFGHJK&agent=codex`);
    });

    it('keeps the first valid value of a repeated parameter', () => {
      expect(safeEmailCallback(ORIGIN, '/dashboard/?connect=nope&connect=BCDFGHJK&connect=ZZZZZZZZ&agent=x&agent=codex&agent=cursor', KEEP)).toBe(`${ORIGIN}/dashboard/?connect=BCDFGHJK&agent=codex`);
    });

    it('keeps a workspace invitation next to connect and drops every other parameter', () => {
      expect(safeEmailCallback(ORIGIN, `/dashboard/?invite=${WORKSPACE}&token=abc&view=workspace&emailConfirmed=1&connect=BCDFGHJK`, KEEP)).toBe(`${ORIGIN}/dashboard/?invite=${WORKSPACE}&connect=BCDFGHJK`);
    });

    it('still answers the bare landing for every other path, origin and fragment', () => {
      expect(safeEmailCallback(ORIGIN, '/connect?connect=BCDFGHJK', KEEP)).toBe(`${ORIGIN}/dashboard/`);
      expect(safeEmailCallback(ORIGIN, 'https://evil.example/dashboard/?connect=BCDFGHJK', KEEP)).toBe(`${ORIGIN}/dashboard/`);
      expect(safeEmailCallback(ORIGIN, '/dashboard/#connect=BCDFGHJK', KEEP)).toBe(`${ORIGIN}/dashboard/`);
      expect(safeEmailCallback(ORIGIN, '/dashboard/x?connect=BCDFGHJK', KEEP)).toBe(`${ORIGIN}/dashboard/`);
    });

    it('is off unless asked for', () => {
      expect(safeEmailCallback(ORIGIN, '/dashboard/?connect=BCDFGHJK&agent=codex', {})).toBe(`${ORIGIN}/dashboard/`);
      expect(safeEmailCallback(ORIGIN, '/dashboard/?connect=BCDFGHJK&agent=codex', { keepConnect: false })).toBe(`${ORIGIN}/dashboard/`);
    });
  });

  it('follows the origin it is given', () => {
    expect(safeEmailCallback('http://127.0.0.1:8787', `http://127.0.0.1:8787/dashboard/?betaInvite=${BETA}`)).toBe(`http://127.0.0.1:8787/dashboard/?betaInvite=${BETA}`);
    expect(safeEmailCallback('http://127.0.0.1:8787', `${ORIGIN}/dashboard/`)).toBe('http://127.0.0.1:8787/dashboard/');
  });
});

describe('the link marker', () => {
  it('is added last, after the kept invitations, and only when asked for', () => {
    expect(safeEmailCallback(ORIGIN, `/dashboard/?connect=X&betaInvite=${BETA}`, { marker: 'reset' })).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}&link=reset`);
    expect(safeEmailCallback(ORIGIN, '/dashboard/', { marker: 'reset' })).toBe(`${ORIGIN}/dashboard/?link=reset`);
    expect(safeEmailCallback(ORIGIN, '/dashboard/')).toBe(`${ORIGIN}/dashboard/`);
  });

  it('replaces a link parameter the callback already carries and survives every fallback', () => {
    expect(safeEmailCallback(ORIGIN, '/dashboard/?link=verify&link=reset', { marker: 'reset' })).toBe(`${ORIGIN}/dashboard/?link=reset`);
    expect(safeEmailCallback(ORIGIN, '/connect?code=BCDFGHJK', { marker: 'reset' })).toBe(`${ORIGIN}/dashboard/?link=reset`);
    expect(safeEmailCallback(ORIGIN, 'https://evil.example/dashboard/', { marker: 'reset' })).toBe(`${ORIGIN}/dashboard/?link=reset`);
    expect(safeEmailCallback(ORIGIN, '/dashboard/?link=verify')).toBe(`${ORIGIN}/dashboard/`);
  });

  it('marks a landing and never marks the confirmed one', () => {
    expect(markedLanding(ORIGIN, 'verify')).toBe(`${ORIGIN}/dashboard/?link=verify`);
    expect(emailConfirmedLanding(ORIGIN, `${ORIGIN}/dashboard/?link=verify&betaInvite=${BETA}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}&emailConfirmed=1`);
  });
});

describe('emailConfirmedLanding', () => {
  it('lands on the dashboard with only the confirmation marker when the link had no callback', () => {
    expect(emailConfirmedLanding(ORIGIN, null)).toBe(`${ORIGIN}/dashboard/?emailConfirmed=1`);
  });

  it('keeps a validated invitation and drops connect and agent from the link own callback', () => {
    expect(emailConfirmedLanding(ORIGIN, `${ORIGIN}/dashboard/?connect=X&agent=claude-code&betaInvite=${BETA}`)).toBe(`${ORIGIN}/dashboard/?betaInvite=${BETA}&emailConfirmed=1`);
  });

  it('falls back to the bare landing for a callback outside the dashboard', () => {
    expect(emailConfirmedLanding(ORIGIN, '/docs/connect.md')).toBe(`${ORIGIN}/dashboard/?emailConfirmed=1`);
    expect(emailConfirmedLanding(ORIGIN, 'https://evil.example/dashboard/')).toBe(`${ORIGIN}/dashboard/?emailConfirmed=1`);
  });
});
