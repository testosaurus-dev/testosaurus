// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVED, pending } from './console-connect-approval-test-kit';
import { bootConsole, createFixture, requestsTo, settle, shutdown, text } from './console-test-kit';
import type { Fixture, Harness } from './console-test-kit';

const registered: Array<{ target: EventTarget; type: string; listener: EventListenerOrEventListenerObject }> = [];

beforeEach(() => {
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      registered.push({ target, type, listener });
      add(type, listener, options);
    });
  }
});

afterEach(async () => {
  await shutdown();
  vi.restoreAllMocks();
  for (const { target, type, listener } of registered.splice(0)) target.removeEventListener(type, listener);
});

function fixtureFor(signedIn: boolean): Fixture {
  return createFixture({
    signedIn,
    route: ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/connect/lookup') return { status: 200, data: pending() };
      if (method === 'POST' && url.pathname === '/api/connect/approve') return { status: 200, data: APPROVED };
      return undefined;
    }
  });
}

function sessionReads(harness: Harness): number {
  return requestsTo(harness, '/api/auth/get-session').length;
}

function heading(harness: Harness): string {
  return text(harness.root.querySelector('.cxc-paper h1')).replace(/^›\s*/, '');
}

describe('dashboard boot with a pending agent connection', () => {
  it('opens the approval card before a stored beta invitation for a signed-in owner', async () => {
    const harness = await bootConsole('?connect=BCDFGHJK', fixtureFor(true), { session: { 'testosaurus.betaInvite': 'a'.repeat(64) } });
    expect(heading(harness)).toBe('allow claude code to connect?');
    expect(harness.root.getElementById('cxn-card')).not.toBeNull();
    expect(harness.fixture.requests.some((request) => request.url.includes('/api/beta/invitations/'))).toBe(false);
  });
});

describe('dashboard boot signed out with a pending agent connection', () => {
  it('shows the connect variant of sign in and makes no connect call', async () => {
    const harness = await bootConsole('?connect=BCDFGHJK&agent=codex', fixtureFor(false));
    expect(heading(harness)).toBe('sign in to approve');
    expect(text(harness.root.querySelector('.cxc-paper .cxl-promise'))).toBe('Codex is waiting to connect. Sign in to the account it should use.');
    expect(harness.root.getElementById('connect-banner')).toBeNull();
    expect(harness.root.getElementById('tab-signup')).toBeNull();
    expect(requestsTo(harness, '/api/connect/', 'POST')).toHaveLength(0);
    expect(window.location.search).toBe('');
  });

  it('shows the approval card when a session appears in another tab and the window gets focus', async () => {
    const harness = await bootConsole('?connect=BCDFGHJK&agent=claude-code', fixtureFor(false));
    expect(harness.root.getElementById('cxn-card')).toBeNull();
    harness.fixture.signedIn = true;
    window.dispatchEvent(new Event('focus'));
    await settle();
    expect(heading(harness)).toBe('allow claude code to connect?');
    expect(harness.root.getElementById('cxn-card')).not.toBeNull();
  });

  it('also reacts to the tab becoming visible', async () => {
    const harness = await bootConsole('?connect=BCDFGHJK&agent=claude-code', fixtureFor(false));
    harness.fixture.signedIn = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(harness.root.getElementById('cxn-card')).not.toBeNull();
  });

  it('keeps showing the sign-in screen while no session exists', async () => {
    const harness = await bootConsole('?connect=BCDFGHJK&agent=claude-code', fixtureFor(false));
    const before = sessionReads(harness);
    window.dispatchEvent(new Event('focus'));
    await settle();
    expect(sessionReads(harness)).toBe(before + 1);
    expect(heading(harness)).toBe('sign in to approve');
  });

  it('stops listening once the session was found', async () => {
    const harness = await bootConsole('?connect=BCDFGHJK&agent=claude-code', fixtureFor(false));
    harness.fixture.signedIn = true;
    window.dispatchEvent(new Event('focus'));
    await settle();
    const after = sessionReads(harness);
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(sessionReads(harness)).toBe(after);
  });

  it('does not listen without a pending request', async () => {
    const harness = await bootConsole('', fixtureFor(false));
    const before = sessionReads(harness);
    window.dispatchEvent(new Event('focus'));
    await settle();
    expect(sessionReads(harness)).toBe(before);
  });
});

describe('dashboard boot after a confirmation link opened in this browser', () => {
  it('shows the toast once, not again after another boot', async () => {
    const fixture = createFixture();
    const first = await bootConsole('?emailConfirmed=1', fixture);
    expect(text(first.root.querySelector('#cx-toasts .cx-toast-text'))).toBe("email confirmed · you're still signed in as dev@example.com");
    const carried = Object.fromEntries(Object.keys(sessionStorage).map((key) => [key, sessionStorage.getItem(key) ?? '']));
    const second = await bootConsole('', fixture, { session: carried });
    expect(second.root.querySelector('#cx-toasts .cx-toast-text')).toBeNull();
  });
});
