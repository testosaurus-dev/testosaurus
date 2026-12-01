// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootAuth, fieldError, fill, focusedId, formAlert, heading, input, mockInbox, mockRecovery, reply, signedOutFixture, submit, submitButton, unmockAuth } from './console-auth-test-kit';
import type { Answer } from './console-auth-test-kit';
import { requestsTo, settle, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

afterEach(async () => {
  unmockAuth();
  vi.restoreAllMocks();
  await shutdown();
});

function signInFixture(answer: Answer): Fixture {
  return signedOutFixture({ 'POST /api/auth/sign-in/email': answer });
}

async function attempt(answer: Answer, email = 'you@example.com', password = 'correct horse'): Promise<Awaited<ReturnType<typeof bootAuth>>> {
  const harness = await bootAuth('?ui=console', signInFixture(answer));
  fill(harness, 'auth-email', email);
  fill(harness, 'auth-password', password);
  await submit(harness);
  return harness;
}

describe('console sign in: the form', () => {
  it('asks for the email and the password before it calls the server', async () => {
    const harness = await bootAuth('?ui=console', signInFixture(reply(200, {})));
    await submit(harness);
    expect(fieldError(harness, 'auth-email')).toBe('Enter your email address.');
    expect(fieldError(harness, 'auth-password')).toBe('Enter your password.');
    expect(formAlert(harness)).toBe('Check 2 fields: email and password.');
    expect(focusedId(harness)).toBe('auth-email');
    expect(requestsTo(harness, '/api/auth/sign-in/email', 'POST')).toHaveLength(0);
  });

  it('names only the empty password', async () => {
    const harness = await bootAuth('?ui=console', signInFixture(reply(200, {})));
    fill(harness, 'auth-email', 'you@example.com');
    await submit(harness);
    expect(fieldError(harness, 'auth-email')).toBe('');
    expect(fieldError(harness, 'auth-password')).toBe('Enter your password.');
    expect(focusedId(harness)).toBe('auth-password');
  });

  it('rejects an email that is not an address', async () => {
    const harness = await bootAuth('?ui=console', signInFixture(reply(200, {})));
    fill(harness, 'auth-email', 'you@example');
    fill(harness, 'auth-password', 'x');
    await submit(harness);
    expect(fieldError(harness, 'auth-email')).toBe('Enter a valid email address, like you@example.com.');
  });

  it('has labelled fields, the right autocomplete values and a password toggle', async () => {
    const harness = await bootAuth();
    expect(input(harness, 'auth-email').getAttribute('autocomplete')).toBe('email');
    expect(input(harness, 'auth-password').getAttribute('autocomplete')).toBe('current-password');
    expect(input(harness, 'auth-password').getAttribute('type')).toBe('password');
    const toggle = harness.root.querySelector<HTMLButtonElement>('.ui-field-toggle')!;
    toggle.click();
    expect(input(harness, 'auth-password').getAttribute('type')).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(harness.root.querySelector('form')!.hasAttribute('novalidate')).toBe(true);
    expect(submitButton(harness).getAttribute('type')).toBe('submit');
  });

  it('puts "forgot password?" in the label row and hands the typed email to recovery', async () => {
    const recovery = { states: [] as unknown[], signals: [] as AbortSignal[], markers: [] as unknown[], flows: [] as unknown[] };
    const harness = await bootAuth('?ui=console', signedOutFixture(), { prepare: () => mockRecovery(recovery) });
    const row = harness.root.querySelector('label[for="auth-password"]')!.parentElement!;
    const forgot = harness.root.getElementById('auth-forgot')!;
    expect(row.contains(forgot)).toBe(true);
    expect(text(forgot)).toBe('forgot password?');
    fill(harness, 'auth-email', 'you@example.com');
    forgot.click();
    await settle();
    expect(recovery.states).toEqual([{ kind: 'forgot', email: 'you@example.com', notice: null }]);
    expect(recovery.signals[0].aborted).toBe(false);
  });
});

describe('console sign in: server answers', () => {
  it('says the credentials are wrong for a 401', async () => {
    const harness = await attempt(reply(401, { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' }));
    expect(formAlert(harness)).toBe('Email or password is incorrect.');
    expect(harness.root.querySelector('.form-alert')!.getAttribute('role')).toBe('alert');
  });

  it('says the credentials are wrong for a 400', async () => {
    const harness = await attempt(reply(400, { message: '[body.email] Invalid email' }));
    expect(formAlert(harness)).toBe('Email or password is incorrect.');
  });

  it('asks to wait a minute for a 429', async () => {
    const harness = await attempt(reply(429, { message: 'Too many requests. Please try again later.' }));
    expect(formAlert(harness)).toBe('Too many attempts. Try again in a minute.');
  });

  it('blames the server for a 500', async () => {
    const harness = await attempt(reply(500, { message: 'boom' }));
    expect(formAlert(harness)).toBe('Something went wrong on our side. Try again in a minute.');
  });

  it('blames the connection when the request never arrives', async () => {
    const harness = await attempt(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(formAlert(harness)).toBe("Couldn't reach Testosaurus. Check your connection and try again.");
  });

  it('never repeats a raw validator prefix', async () => {
    const harness = await attempt(reply(409, { message: '[body.callbackURL] Invalid url' }));
    expect(formAlert(harness)).not.toContain('[body');
  });

  it('keeps the typed values after a failure and re-enables the button', async () => {
    const harness = await attempt(reply(401, { code: 'INVALID_EMAIL_OR_PASSWORD' }));
    expect(input(harness, 'auth-email').value).toBe('you@example.com');
    expect(input(harness, 'auth-password').value).toBe('correct horse');
    expect(submitButton(harness).getAttribute('aria-busy')).not.toBe('true');
  });

  it('does not send twice while a request is in flight', async () => {
    const fixture = signedOutFixture({});
    const harness = await bootAuth('?ui=console', fixture);
    fixture.signedIn = true;
    fixture.hold = ['/api/auth/sign-in/email'];
    fill(harness, 'auth-email', 'you@example.com');
    fill(harness, 'auth-password', 'x');
    submitButton(harness).click();
    await settle();
    submitButton(harness).click();
    await settle();
    expect(requestsTo(harness, '/api/auth/sign-in/email', 'POST')).toHaveLength(1);
    expect(submitButton(harness).getAttribute('aria-busy')).toBe('true');
    fixture.held[0].answer(401, { code: 'INVALID_EMAIL_OR_PASSWORD' });
    await settle();
    expect(formAlert(harness)).toBe('Email or password is incorrect.');
    expect(submitButton(harness).getAttribute('aria-busy')).not.toBe('true');
  });

  it('keeps the button busy after a good sign in until the screen is replaced', async () => {
    const fixture = signedOutFixture({});
    fixture.route = (request) => {
      if (request.method === 'POST' && request.url.pathname === '/api/auth/sign-in/email') {
        fixture.signedIn = true;
        fixture.hold = ['/api/auth/get-session'];
        return reply(200, { token: 't' });
      }
      return undefined;
    };
    const harness = await bootAuth('?ui=console', fixture);
    fill(harness, 'auth-email', 'you@example.com');
    fill(harness, 'auth-password', 'correct horse');
    await submit(harness);
    expect(submitButton(harness).getAttribute('aria-busy')).toBe('true');
    submitButton(harness).click();
    await settle();
    expect(requestsTo(harness, '/api/auth/sign-in/email', 'POST')).toHaveLength(1);
  });

  it('sends the address, the password and the callback, then restarts the page into the console', async () => {
    const fixture = signedOutFixture({});
    fixture.route = (request) => {
      if (request.method === 'POST' && request.url.pathname === '/api/auth/sign-in/email') {
        fixture.signedIn = true;
        return reply(200, { token: 't' });
      }
      return undefined;
    };
    const harness = await bootAuth('?ui=console', fixture);
    fill(harness, 'auth-email', ' you@example.com ');
    fill(harness, 'auth-password', 'correct horse');
    await submit(harness);
    const sent = requestsTo(harness, '/api/auth/sign-in/email', 'POST');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ email: 'you@example.com', password: 'correct horse' });
    expect((sent[0].body as { callbackURL: string }).callbackURL).toContain('/dashboard/');
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
    expect(harness.root.querySelector('.cxc-canvas')).toBeNull();
  });
});

describe('console sign in: an unconfirmed address', () => {
  const unverified = reply(403, { code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' });

  it('says to confirm first and offers a new link without claiming a mail went out', async () => {
    const harness = await attempt(unverified);
    expect(formAlert(harness)).toBe('Confirm your email first. Use the newest link in your inbox, or send a new one.');
    expect(formAlert(harness)).not.toMatch(/we sent|has been sent|sent a/i);
    expect(harness.root.getElementById('auth-send-link')).not.toBeNull();
  });

  it('keeps the new-link button outside the alert region', async () => {
    const harness = await attempt(unverified);
    const link = harness.root.getElementById('auth-send-link')!;
    expect(link.closest('[role="alert"]')).toBeNull();
    expect(link.parentElement).toBe(harness.root.getElementById('auth-sign-in'));
  });

  it('opens the inbox state with send true when the link is used', async () => {
    const inbox = { states: [] as unknown[], signals: [] as AbortSignal[] };
    const harness = await bootAuth('?ui=console', signInFixture(unverified), { prepare: () => mockInbox(inbox) });
    fill(harness, 'auth-email', 'you@example.com');
    fill(harness, 'auth-password', 'correct horse');
    await submit(harness);
    harness.root.getElementById('auth-send-link')!.click();
    await settle();
    expect(inbox.states).toEqual([{ kind: 'check-inbox', email: 'you@example.com', send: true }]);
    expect(requestsTo(harness, '/api/auth/send-verification-email', 'POST')).toHaveLength(0);
    expect(heading(harness)).toBe('');
  });

  it('removes the link when the person tries again', async () => {
    const harness = await attempt(unverified);
    expect(harness.root.getElementById('auth-send-link')).not.toBeNull();
    harness.fixture.route = () => reply(401, { code: 'INVALID_EMAIL_OR_PASSWORD' });
    await submit(harness);
    expect(harness.root.getElementById('auth-send-link')).toBeNull();
    expect(formAlert(harness)).toBe('Email or password is incorrect.');
  });
});
