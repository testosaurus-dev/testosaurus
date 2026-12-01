// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { bootConsole, createFixture, requestsTo, settle, shutdown } from './console-test-kit';
import type { Fixture, Harness } from './console-test-kit';

afterEach(shutdown);

function sessionReads(harness: Harness): number {
  return requestsTo(harness, '/api/auth/get-session').length;
}

function logOut(harness: Harness): void {
  (harness.root.getElementById('account-trigger') as HTMLButtonElement).click();
  (harness.root.getElementById('account-logout') as HTMLButtonElement).click();
}

function typeEmail(harness: Harness, value: string): HTMLInputElement {
  const field = harness.root.getElementById('auth-email') as HTMLInputElement;
  field.value = value;
  return field;
}

function answerHeldWith401(fixture: Fixture): void {
  for (const request of fixture.held.splice(0)) request.answer(401, { error: 'unauthorized' });
}

describe('requests still in flight when the person logs out', () => {
  it('lead to exactly one sign-in screen whose fields keep their input', async () => {
    const harness = await bootConsole('', createFixture({ hold: ['/api/issues'] }));
    expect(harness.fixture.held.length).toBeGreaterThan(0);

    logOut(harness);
    await settle();
    expect(harness.root.getElementById('auth-email')).not.toBeNull();
    expect(harness.root.getElementById('account-trigger')).toBeNull();
    const reads = sessionReads(harness);
    const field = typeEmail(harness, 'typed@example.test');

    answerHeldWith401(harness.fixture);
    await settle();

    expect(sessionReads(harness)).toBe(reads);
    expect(harness.root.querySelectorAll('#auth-email')).toHaveLength(1);
    expect(harness.root.getElementById('auth-email')).toBe(field);
    expect(field.value).toBe('typed@example.test');
  });

  it('do not mount the sign-in screen a second time when a 401 arrives before the sign-out answer', async () => {
    const harness = await bootConsole('', createFixture({ hold: ['/api/issues'] }));
    expect(harness.fixture.held.length).toBeGreaterThan(0);
    const real = globalThis.fetch;
    let releaseSignOut: () => void = () => undefined;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!raw.includes('/api/auth/sign-out')) return real(input, init);
      harness.fixture.signedIn = false;
      return new Promise<Response>((resolve) => {
        releaseSignOut = () => resolve(real(input, init) as Promise<Response>);
      });
    }) as typeof fetch;

    try {
      logOut(harness);
      await settle();
      answerHeldWith401(harness.fixture);
      await settle();
      expect(harness.root.getElementById('auth-email')).not.toBeNull();
      const reads = sessionReads(harness);
      const field = typeEmail(harness, 'typed@example.test');

      releaseSignOut();
      await settle();

      expect(sessionReads(harness)).toBe(reads);
      expect(harness.root.querySelectorAll('#auth-email')).toHaveLength(1);
      expect(harness.root.getElementById('auth-email')).toBe(field);
      expect(field.value).toBe('typed@example.test');
    } finally {
      globalThis.fetch = real;
    }
  });

  it('do not mount the sign-in screen a second time when the app list was still loading', async () => {
    const harness = await bootConsole('', createFixture({ hold: ['/api/projects'] }));
    expect(harness.fixture.held).toHaveLength(1);

    logOut(harness);
    await settle();
    const reads = sessionReads(harness);
    const field = typeEmail(harness, 'typed@example.test');

    answerHeldWith401(harness.fixture);
    await settle();

    expect(sessionReads(harness)).toBe(reads);
    expect(harness.root.getElementById('auth-email')).toBe(field);
    expect(field.value).toBe('typed@example.test');
  });

  it('cannot send the dashboard back to sign-in after the person signed in again', async () => {
    const fixture = createFixture({ hold: ['/api/projects'] });
    fixture.route = ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/auth/sign-in/email') {
        fixture.signedIn = true;
        return { status: 200, data: { token: 't' } };
      }
      return undefined;
    };
    const harness = await bootConsole('', fixture);
    const stale = fixture.held.splice(0);
    expect(stale.length).toBeGreaterThan(0);
    fixture.hold = [];

    logOut(harness);
    await settle();
    typeEmail(harness, 'dev@example.com');
    (harness.root.getElementById('auth-password') as HTMLInputElement).value = 'correct-horse-battery';
    (harness.root.getElementById('auth-submit') as HTMLButtonElement).click();
    await settle();
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
    const reads = sessionReads(harness);

    for (const request of stale) request.answer(401, { error: 'unauthorized' });
    await settle();

    expect(sessionReads(harness)).toBe(reads);
    expect(harness.root.getElementById('account-trigger')).not.toBeNull();
    expect(harness.root.getElementById('auth-email')).toBeNull();
  });
});

describe('an expired session', () => {
  it('still returns the dashboard to sign-in, once, however many requests answer 401', async () => {
    const harness = await bootConsole('', createFixture({ hold: ['/api/issues', '/api/console/status'] }));
    expect(harness.fixture.held.length).toBeGreaterThan(1);
    harness.fixture.signedIn = false;

    const before = sessionReads(harness);
    const [first, ...rest] = harness.fixture.held.splice(0);
    first.answer(401, { error: 'unauthorized' });
    await settle();
    const reads = sessionReads(harness);
    expect(reads).toBe(before + 2);
    expect(harness.root.querySelectorAll('#auth-email')).toHaveLength(1);

    for (const request of rest) request.answer(401, { error: 'unauthorized' });
    await settle();

    expect(harness.root.querySelectorAll('#auth-email')).toHaveLength(1);
    expect(harness.root.getElementById('account-trigger')).toBeNull();
    expect(sessionReads(harness)).toBe(reads);
  });
});
