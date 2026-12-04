// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootAuth, fieldError, fill, focusedId, formAlert, heading, input, mockInbox, reply, signedOutFixture, submit, submitButton, switchLink, unmockAuth } from './console-auth-test-kit';
import type { Answer, InboxCalls } from './console-auth-test-kit';
import { requestsTo, shutdown, text } from './console-test-kit';
import type { BootOptions, Fixture } from './console-test-kit';

afterEach(async () => {
  unmockAuth();
  vi.restoreAllMocks();
  await shutdown();
});

const SIGN_UP = 'POST /api/auth/sign-up/email';

function signUpFixture(answer: Answer = reply(200, { token: null })): Fixture {
  return signedOutFixture({ [SIGN_UP]: answer });
}

async function open(search: string, fixture: Fixture, options: BootOptions = {}): ReturnType<typeof bootAuth> {
  return bootAuth(`?ui=console${search}`, fixture, options);
}

function fillAll(harness: Awaited<ReturnType<typeof bootAuth>>, values: { name?: string; email?: string; password?: string } = {}): void {
  fill(harness, 'auth-name', values.name ?? 'Maya Okafor');
  fill(harness, 'auth-email', values.email ?? 'maya@example.com');
  fill(harness, 'auth-password', values.password ?? 'correct horse');
}

describe('console sign up: the page', () => {
  it('computes the promise and the fact strip from the Free plan', async () => {
    const harness = await open('&auth=signup', signUpFixture());
    expect(heading(harness)).toBe('›start free');
    expect(text(harness.root.querySelector('.cxl-promise'))).toBe('One app, you + 1 teammate, 100 reports a month, all AI-sorted, no card.');
    const cells = Array.from(harness.root.querySelectorAll('.cxc-foot .cxc-fact')).map((cell) => text(cell));
    expect(cells).toEqual(['app1', 'reports a month100', 'no card€0']);
    expect(text(harness.root.getElementById('auth-submit'))).toBe('Start free⏎');
    expect(text(switchLink(harness))).toBe('already have an account? sign in →');
  });

  it('follows the plan when it changes', async () => {
    const harness = await open('&auth=signup', signUpFixture(), {
      prepare: async () => {
        const monetization = await import('../monetization');
        monetization.RESOURCES_BY_ID.submissions.included.free = 250;
        vi.doMock('../plans', async (original) => {
          const actual = await original<typeof import('../plans')>();
          return { ...actual, planFor: (id: string) => ({ ...actual.planFor(id), projectLimit: 3 }) };
        });
      }
    });
    expect(text(harness.root.querySelector('.cxl-promise'))).toBe('3 apps, you + 1 teammate, 250 reports a month, all AI-sorted, no card.');
    const cells = Array.from(harness.root.querySelectorAll('.cxc-foot .cxc-fact')).map((cell) => text(cell));
    expect(cells).toEqual(['apps3', 'reports a month250', 'no card€0']);
  });

  it('builds the lines from figures, never from fixed words', async () => {
    document.getElementById('root')?.remove();
    document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
    vi.resetModules();
    const { freeFacts, freePromise, proPromise } = await import('./console-auth-plan');
    expect(freePromise({ apps: 1, reports: 100 })).toBe('One app, you + 1 teammate, 100 reports a month, all AI-sorted, no card.');
    expect(freePromise({ apps: 2, reports: 1500 })).toBe('2 apps, you + 1 teammate, 1,500 reports a month, all AI-sorted, no card.');
    expect(proPromise()).toBe('Pro is EUR 9 a month, VAT included: 10 apps, unlimited teammates, 1,000 AI-sorted reports a month.');
    expect(freeFacts({ apps: 2, reports: 1500 }).map((cell) => `${cell.numeral} ${cell.label}`)).toEqual(['2 apps', '1,500 reports a month', '€0 no card']);
  });

  it('has visible labels, the right autocomplete values, a hint and a legal line with both links', async () => {
    const harness = await open('&auth=signup', signUpFixture());
    expect(['auth-name', 'auth-email', 'auth-password'].map((id) => text(harness.root.querySelector(`label[for="${id}"]`)))).toEqual(['name', 'email', 'password']);
    expect(input(harness, 'auth-name').getAttribute('autocomplete')).toBe('name');
    expect(input(harness, 'auth-email').getAttribute('autocomplete')).toBe('email');
    expect(input(harness, 'auth-password').getAttribute('autocomplete')).toBe('new-password');
    expect(text(harness.root.getElementById('auth-password-hint'))).toBe('at least 8 characters');
    expect(input(harness, 'auth-password').getAttribute('aria-describedby')).toBe('auth-password-hint');
    expect(text(harness.root.querySelector('.cxl-legal'))).toBe('By creating an account you agree to the Terms and the Privacy Policy.');
    expect(Array.from(harness.root.querySelectorAll('.cxl-legal a')).map((link) => link.getAttribute('href'))).toEqual(['/docs/terms', '/docs/privacy-policy']);
    expect(harness.root.querySelector('.ui-field-toggle')).not.toBeNull();
    expect(harness.root.getElementById('auth-invite')).toBeNull();
  });

  it('shows the access code field only with ?code=, prefilled and with its hint', async () => {
    const harness = await open('&code=ABC-123', signUpFixture());
    expect(input(harness, 'auth-invite').value).toBe('ABC-123');
    expect(text(harness.root.querySelector('label[for="auth-invite"]'))).toBe('access code');
    expect(text(harness.root.getElementById('auth-invite-hint'))).toBe('From your link.');
  });

  it('keeps the open-the-link hint when the address carries an empty code', async () => {
    const harness = await open('&code=', signUpFixture());
    expect(input(harness, 'auth-invite').value).toBe('');
    expect(text(harness.root.getElementById('auth-invite-hint'))).toBe('Beta invitations come as a link. If you have one, open it instead.');
  });
});

describe('console sign up: checking the form', () => {
  it('names every field that is empty', async () => {
    const harness = await open('&auth=signup', signUpFixture());
    await submit(harness);
    expect(fieldError(harness, 'auth-name')).toBe('Enter your name. Teammates you invite will see it.');
    expect(fieldError(harness, 'auth-email')).toBe('Enter a valid email address, like you@example.com.');
    expect(fieldError(harness, 'auth-password')).toBe('Use at least 8 characters.');
    expect(formAlert(harness)).toBe('Check 3 fields: name, email and password.');
    expect(focusedId(harness)).toBe('auth-name');
    expect(requestsTo(harness, '/api/auth/sign-up/email', 'POST')).toHaveLength(0);
  });

  it('summarises two fields in one sentence', async () => {
    const harness = await open('&auth=signup', signUpFixture());
    fillAll(harness, { name: '', password: 'short' });
    await submit(harness);
    expect(formAlert(harness)).toBe('Check 2 fields: name and password.');
    expect(harness.root.querySelectorAll('.form-alert').length).toBe(1);
  });

  it('rejects a password over the server maximum', async () => {
    const harness = await open('&auth=signup', signUpFixture());
    fillAll(harness, { password: 'x'.repeat(129) });
    await submit(harness);
    expect(fieldError(harness, 'auth-password')).toBe('Use at most 128 characters.');
  });

  it('rejects an email that is not an address', async () => {
    const harness = await open('&auth=signup', signUpFixture());
    fillAll(harness, { email: 'maya@example' });
    await submit(harness);
    expect(fieldError(harness, 'auth-email')).toBe('Enter a valid email address, like you@example.com.');
    expect(focusedId(harness)).toBe('auth-email');
  });
});

describe('console sign up: server answers', () => {
  async function attempt(answer: Answer): Promise<Awaited<ReturnType<typeof bootAuth>>> {
    const harness = await open('&auth=signup', signUpFixture(answer));
    fillAll(harness);
    await submit(harness);
    return harness;
  }

  it('blames the server for a 500', async () => {
    const harness = await attempt(reply(500, { message: 'boom' }));
    expect(formAlert(harness)).toBe("Couldn't create the account. Check your connection and try again.");
  });

  it('blames the connection when the request never arrives', async () => {
    const harness = await attempt(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(formAlert(harness)).toBe("Couldn't create the account. Check your connection and try again.");
  });

  it('maps a server validator on the email to the field', async () => {
    const harness = await attempt(reply(400, { message: '[body.email] Invalid email' }));
    expect(fieldError(harness, 'auth-email')).toBe('Enter a valid email address, like you@example.com.');
    expect(formAlert(harness)).toBe('Check 1 field: email.');
    expect(formAlert(harness)).not.toContain('[body');
  });

  it('maps the server password codes to the field', async () => {
    const short = await attempt(reply(400, { code: 'PASSWORD_TOO_SHORT', message: 'Password too short' }));
    expect(fieldError(short, 'auth-password')).toBe('Use at least 8 characters.');
    const long = await attempt(reply(400, { code: 'PASSWORD_TOO_LONG', message: 'Password too long' }));
    expect(fieldError(long, 'auth-password')).toBe('Use at most 128 characters.');
  });

  it('maps a limit answer through the failure text, sentence-cased', async () => {
    const harness = await attempt(reply(429, { code: 'VERIFICATION_LIMIT', message: 'too many confirmation emails today' }));
    expect(formAlert(harness)).toBe('Too many confirmation emails today.');
  });

  it('never shows a bare status code', async () => {
    const harness = await attempt(reply(418, {}));
    expect(formAlert(harness)).toBe("Couldn't create the account. Check your connection and try again.");
  });

  it('keeps what was typed and lets the person try again', async () => {
    const harness = await attempt(reply(500, {}));
    expect(input(harness, 'auth-name').value).toBe('Maya Okafor');
    expect(input(harness, 'auth-password').value).toBe('correct horse');
    expect(submitButton(harness).getAttribute('aria-busy')).not.toBe('true');
  });
});

describe('console sign up: after the account is made', () => {
  it('asks for the inbox state without a send, for a new address', async () => {
    const inbox: InboxCalls = { states: [], signals: [] };
    const harness = await open('&auth=signup', signUpFixture(), { prepare: () => mockInbox(inbox) });
    fillAll(harness, { name: ' Maya Okafor ', email: ' maya@example.com ' });
    await submit(harness);
    const sent = requestsTo(harness, '/api/auth/sign-up/email', 'POST');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ email: 'maya@example.com', name: 'Maya Okafor', password: 'correct horse' });
    expect((sent[0].body as { callbackURL: string }).callbackURL).toContain('/dashboard/');
    expect((sent[0].body as { inviteCode?: string }).inviteCode).toBeUndefined();
    expect(inbox.states).toEqual([{ kind: 'check-inbox', email: 'maya@example.com', send: false }]);
    expect(harness.root.getElementById('auth-submit')).toBeNull();
  });

  it('does exactly the same for an address that already has an account', async () => {
    const inbox: InboxCalls = { states: [], signals: [] };
    const harness = await open('&auth=signup', signUpFixture(reply(200, { token: null, user: { id: 'synthetic' } })), { prepare: () => mockInbox(inbox) });
    fillAll(harness, { email: 'existing@example.com' });
    await submit(harness);
    expect(inbox.states).toEqual([{ kind: 'check-inbox', email: 'existing@example.com', send: false }]);
  });

  it('keeps the name and the password for "use a different email" and focuses the email', async () => {
    const inbox: InboxCalls = { states: [], signals: [], flows: [] };
    const harness = await open('&auth=signup', signUpFixture(), { prepare: () => mockInbox(inbox) });
    fillAll(harness);
    await submit(harness);
    expect((inbox.flows![0] as { values(): unknown }).values()).toEqual({ name: 'Maya Okafor', email: 'maya@example.com', password: 'correct horse' });
    (inbox.flows![0] as { show(state: unknown): void }).show({ kind: 'sign-up', email: '' });
    expect(input(harness, 'auth-name').value).toBe('Maya Okafor');
    expect(input(harness, 'auth-password').value).toBe('correct horse');
    expect(input(harness, 'auth-email').value).toBe('');
    expect(focusedId(harness)).toBe('auth-email');
    expect(document.title).toBe('Start free · Testosaurus');
  });
});

describe('console sign up: the access code', () => {
  async function submitWithCode(code: string): Promise<Awaited<ReturnType<typeof bootAuth>>> {
    const inbox: InboxCalls = { states: [], signals: [] };
    const harness = await open(`&code=${encodeURIComponent(code)}`, signUpFixture(), { prepare: () => mockInbox(inbox) });
    fillAll(harness);
    await submit(harness);
    return harness;
  }

  it('stores a 32-hex code as a workspace invitation and sends no platform code', async () => {
    const code = 'ab'.repeat(16);
    const harness = await submitWithCode(code);
    const body = requestsTo(harness, '/api/auth/sign-up/email', 'POST')[0].body as { inviteCode?: string; callbackURL: string };
    expect(body.inviteCode).toBeUndefined();
    expect(sessionStorage.getItem('testosaurus_invite_token')).toBe(code);
    expect(body.callbackURL).toContain(`invite=${code}`);
  });

  it('stores a 64-hex code as a beta invitation and sends no platform code', async () => {
    const code = 'cd'.repeat(32);
    const harness = await submitWithCode(code.toUpperCase());
    const body = requestsTo(harness, '/api/auth/sign-up/email', 'POST')[0].body as { inviteCode?: string; callbackURL: string };
    expect(body.inviteCode).toBeUndefined();
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBe(code);
    expect(body.callbackURL).toContain(`betaInvite=${code}`);
  });

  it('sends any other code as the platform invitation code', async () => {
    const harness = await submitWithCode('  PLATFORM-7  ');
    const body = requestsTo(harness, '/api/auth/sign-up/email', 'POST')[0].body as { inviteCode?: string };
    expect(body.inviteCode).toBe('PLATFORM-7');
    expect(sessionStorage.getItem('testosaurus_invite_token')).toBeNull();
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBeNull();
  });
});
