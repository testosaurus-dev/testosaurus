// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { Fixture, FixtureReply, FixtureRequest } from './console-test-kit';
import type { AuthFlow, AuthState, AuthValues, RecoveryState } from './console-auth-flow';
import type { Canvas } from './console-canvas';

type Recovery = typeof import('./console-auth-recovery');
type CanvasModule = typeof import('./console-canvas');
type Front = typeof import('./console-front');

type Ledger = typeof import('./console-auth-recovery-ledger');

let ledger: Ledger;
let recovery: Recovery;
let canvasModule: CanvasModule;
let front: Front;
let shadowRoot: ShadowRoot;

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  recovery = await import('./console-auth-recovery');
  ledger = await import('./console-auth-recovery-ledger');
  canvasModule = await import('./console-canvas');
  front = await import('./console-front');
  shadowRoot = (await import('./state')).shadow;
});

const CLOCK = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const NOW = Date.UTC(2026, 9, 20, 11, 37, 0);
const MINUTE = 60_000;

function clock(ms: number): string {
  return CLOCK.format(new Date(ms));
}

interface Rig {
  flow: AuthFlow;
  canvas: Canvas;
  shown: AuthState[];
  titles: string[];
  remembered: Array<Partial<AuthValues>>;
  signedIn: ReturnType<typeof vi.fn>;
  fail: ReturnType<typeof vi.fn>;
  controller: AbortController;
  values: AuthValues;
  fixture: Fixture;
}

const mounted: Canvas[] = [];
let rig: Rig;
let routes: Array<(request: FixtureRequest) => FixtureReply | undefined> = [];

function mountRig(values: Partial<AuthValues> = {}, overrides: Partial<AuthFlow> = {}): Rig {
  const canvas = canvasModule.buildCanvas({ ink: 'auth' });
  shadowRoot.append(canvas.element);
  mounted.push(canvas);
  const fixture = createFixture({
    signedIn: false,
    route: (request) => {
      for (const route of routes) {
        const reply = route(request);
        if (reply) return reply;
      }
      if (request.method === 'POST' && request.url.pathname === '/api/auth/request-password-reset') return { status: 200, data: { status: true } };
      return undefined;
    }
  });
  installFetch(fixture);
  const shown: AuthState[] = [];
  const titles: string[] = [];
  const remembered: Array<Partial<AuthValues>> = [];
  const signedIn = vi.fn();
  const fail = vi.fn();
  const all: AuthValues = { name: '', email: '', password: '', ...values };
  const flow: AuthFlow = {
    canvas,
    show: (state) => {
      shown.push(state);
    },
    setTitle: (leaf) => {
      titles.push(leaf);
    },
    values: () => all,
    remember: (next) => {
      remembered.push(next);
    },
    signedIn,
    isLive: () => true,
    fail,
    ...overrides
  };
  return { flow, canvas, shown, titles, remembered, signedIn, fail, controller: new AbortController(), values: all, fixture };
}

function render(state: RecoveryState): void {
  recovery.renderRecovery(rig.flow, state, rig.controller.signal);
}

function paper(): HTMLElement {
  return rig.canvas.paper;
}

function textOf(selector: string): string {
  return (paper().querySelector(selector)?.textContent ?? '').trim();
}

function labelOf(button: Element | null): string {
  return (button?.querySelector('.ui-btn-label')?.textContent ?? button?.textContent ?? '').trim();
}

function heading(): HTMLElement {
  return paper().querySelector('h1') as HTMLElement;
}

function submitForm(): void {
  const form = paper().querySelector('form') as HTMLFormElement;
  form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
}

function fill(selector: string, value: string): void {
  const input = paper().querySelector(selector) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function postsTo(path: string): Array<{ url: string; method: string; body: unknown }> {
  return rig.fixture.requests.filter((request) => request.url.startsWith(path) && request.method === 'POST');
}

function onPost(path: string, reply: FixtureReply): void {
  routes.push(({ method, url }) => (method === 'POST' && url.pathname === path ? reply : undefined));
}

function resetState(over: Partial<Extract<RecoveryState, { kind: 'reset-sent' }>> = {}): Extract<RecoveryState, { kind: 'reset-sent' }> {
  return { kind: 'reset-sent', email: 'you@example.com', sentAt: NOW, nextAt: NOW + 5 * MINUTE, limit: null, ...over };
}

function setAddress(search: string): void {
  window.history.replaceState({}, '', `/dashboard/${search}`);
}

beforeEach(() => {
  ledger.clearResetToken();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  sessionStorage.clear();
  shadowRoot.replaceChildren();
  routes = [];
  setAddress('');
  rig = mountRig();
});

afterEach(() => {
  rig.controller.abort();
  for (const canvas of mounted.splice(0)) canvas.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('takeRecoveryEntry', () => {
  it('stores a reset token, strips only token and reports the reset page', () => {
    setAddress('?ui=console&token=abc123&view=settings#top');
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'reset' });
    expect(window.location.search).toBe('?ui=console&view=settings');
    expect(window.location.hash).toBe('#top');
    const stored = JSON.parse(sessionStorage.getItem('testosaurus.resetToken') ?? 'null') as { token: string; at: number };
    expect(stored.token).toBe('abc123');
    expect(typeof stored.at).toBe('number');
  });

  it('removes the question mark when token was the only parameter', () => {
    setAddress('?token=abc123');
    recovery.takeRecoveryEntry(null);
    expect(window.location.search).toBe('');
  });

  it('keeps the reset page across a reload while the stored token is fresh', () => {
    setAddress('?token=abc123');
    recovery.takeRecoveryEntry(null);
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'reset' });
  });

  it('forgets a stored token older than the link lifetime', () => {
    sessionStorage.setItem('testosaurus.resetToken', JSON.stringify({ token: 'old', at: Date.now() - 3600 * 1000 - 1 }));
    expect(recovery.takeRecoveryEntry(null)).toBeNull();
  });

  it('maps a dead confirmation link, a dead reset link and an unmarked error', () => {
    setAddress('?ui=console&error=INVALID_TOKEN');
    expect(recovery.takeRecoveryEntry('verify')).toEqual({ kind: 'verify-expired', email: '' });
    expect(window.location.search).toBe('?ui=console');
    setAddress('?error=INVALID_TOKEN&x=1');
    expect(recovery.takeRecoveryEntry('reset')).toEqual({ kind: 'reset-expired', email: '' });
    expect(window.location.search).toBe('?x=1');
    setAddress('?error=SOMETHING');
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'link-dead' });
    expect(window.location.search).toBe('');
  });

  it('leaves a marker without an error to the normal sign-in', () => {
    expect(recovery.takeRecoveryEntry('verify')).toBeNull();
    expect(recovery.takeRecoveryEntry('reset')).toBeNull();
  });

  it('returns null for an ordinary address', () => {
    setAddress('?ui=console&view=settings');
    expect(recovery.takeRecoveryEntry(null)).toBeNull();
    expect(window.location.search).toBe('?ui=console&view=settings');
  });

  it('drops the error even when a stored token wins', () => {
    setAddress('?token=abc');
    recovery.takeRecoveryEntry(null);
    setAddress('?error=INVALID_TOKEN');
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'reset' });
    expect(window.location.search).toBe('');
  });

  it('survives storage that throws', () => {
    vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    setAddress('?token=abc');
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'reset' });
    expect(window.location.search).toBe('');
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'reset' });
  });

  it('keeps a reset token taken from the address in memory when storage is blocked', async () => {
    vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    onPost('/api/auth/reset-password', { status: 200, data: { signedIn: true, otherSession: false } });
    setAddress('?token=mem-token');
    expect(recovery.takeRecoveryEntry(null)).toEqual({ kind: 'reset' });
    render({ kind: 'reset' });
    expect(rig.shown).toEqual([]);
    expect(paper().querySelector('input[autocomplete="new-password"]')).not.toBeNull();
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(postsTo('/api/auth/reset-password')[0].body).toEqual({ newPassword: 'a-new-password', token: 'mem-token' });
    expect(recovery.takeRecoveryEntry(null)).toBeNull();
  });

  it('forgets the in-memory token after the link lifetime', () => {
    vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => null);
    setAddress('?token=mem-token');
    recovery.takeRecoveryEntry(null);
    vi.setSystemTime(NOW + 3600 * 1000 + 1);
    expect(recovery.takeRecoveryEntry(null)).toBeNull();
  });
});

describe('forgot password', () => {
  it('shows the spec copy with the email carried from sign-in', () => {
    rig.values.email = 'you@example.com';
    render({ kind: 'forgot', email: '', notice: null });
    expect(rig.titles).toEqual(['Reset your password']);
    expect(textOf('h1')).toBe('›reset password');
    expect(textOf('.cxr-body')).toBe("Enter your account email and we'll send a link to choose a new password.");
    expect((paper().querySelector('input[type="email"]') as HTMLInputElement).value).toBe('you@example.com');
    expect(labelOf(paper().querySelector('.ui-btn-primary'))).toBe('Send reset link');
    expect(paper().querySelector('.ui-btn-primary .hint')?.textContent).toBe('⏎');
    expect(labelOf(paper().querySelector('#cxr-back'))).toBe('back to sign in');
    expect(paper().querySelectorAll('.ui-btn-primary')).toHaveLength(1);
  });

  it('shows a carried notice as the canvas note', () => {
    render({ kind: 'forgot', email: '', notice: 'Enter your email to reset.' });
    expect(rig.canvas.element.querySelector('.cxc-note[role="status"]')?.textContent).toBe('Enter your email to reset.');
  });

  it('goes back to sign in with the typed address', () => {
    render({ kind: 'forgot', email: '', notice: null });
    fill('input[type="email"]', 'you@example.com');
    (paper().querySelector('#cxr-back') as HTMLButtonElement).click();
    expect(rig.shown).toEqual([{ kind: 'sign-in', email: 'you@example.com', notice: null }]);
  });

  it('refuses an empty submit without a request', async () => {
    render({ kind: 'forgot', email: '', notice: null });
    submitForm();
    await settle();
    expect(textOf('.field-error')).toBe('Enter your email address.');
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(0);
    expect(rig.shown).toEqual([]);
  });

  it('asks the server and shows the sent card with the times of the request', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    render({ kind: 'forgot', email: '', notice: null });
    fill('input[type="email"]', ' you@example.com ');
    submitForm();
    await settle();
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(1);
    expect(postsTo('/api/auth/request-password-reset')[0].body).toMatchObject({ email: 'you@example.com' });
    expect(rig.shown).toEqual([{ kind: 'reset-sent', email: 'you@example.com', sentAt: NOW, nextAt: NOW + 5 * MINUTE, limit: null }]);
    expect(rig.remembered).toEqual([{ email: 'you@example.com' }]);
    expect(JSON.parse(sessionStorage.getItem('testosaurus.resetRequests') ?? '{}')).toEqual({ 'you@example.com': NOW });
  });

  it('answers a second request within five minutes from the tab ledger without a request', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    sessionStorage.setItem('testosaurus.resetRequests', JSON.stringify({ 'you@example.com': NOW - 2 * MINUTE }));
    render({ kind: 'forgot', email: 'You@Example.com', notice: null });
    submitForm();
    await settle();
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(0);
    expect(rig.shown).toEqual([{ kind: 'reset-sent', email: 'You@Example.com', sentAt: NOW - 2 * MINUTE, nextAt: NOW + 3 * MINUTE, limit: 'spacing' }]);
  });

  it('turns a spacing 429 into the sent time three minutes ago and the next time two minutes ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    onPost('/api/auth/request-password-reset', { status: 429, data: { code: 'RESET_LIMIT', reason: 'spacing', message: 'Wait a few minutes before you ask for another reset link.', retryAfterSeconds: 120 } });
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    submitForm();
    await settle();
    expect(rig.shown).toEqual([{ kind: 'reset-sent', email: 'you@example.com', sentAt: NOW - 3 * MINUTE, nextAt: NOW + 2 * MINUTE, limit: 'spacing' }]);
    expect(sessionStorage.getItem('testosaurus.resetRequests')).toBeNull();
  });

  it('turns a daily 429 into a card with no time', async () => {
    onPost('/api/auth/request-password-reset', { status: 429, data: { code: 'RESET_LIMIT', reason: 'daily', message: 'x', retryAfterSeconds: 13 * 3600 } });
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    submitForm();
    await settle();
    expect(rig.shown).toEqual([{ kind: 'reset-sent', email: 'you@example.com', sentAt: null, nextAt: null, limit: 'daily' }]);
  });

  it('shows the network alert for a 429 without the reset code', async () => {
    onPost('/api/auth/request-password-reset', { status: 429, data: { message: 'Too many requests. Please try again later.' } });
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    submitForm();
    await settle();
    expect(textOf('.form-alert')).toBe('Too many reset requests from this network. Try again later.');
    expect(rig.shown).toEqual([]);
  });

  it('shows a mapped alert for a server failure and stays on the form', async () => {
    onPost('/api/auth/request-password-reset', { status: 500, data: { error: 'boom' } });
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    submitForm();
    await settle();
    expect(textOf('.form-alert')).toBe('Something went wrong on our side. Try again in a minute.');
    expect(rig.fail).not.toHaveBeenCalled();
  });
});

describe('reset sent and throttled', () => {
  it('says a link is on its way, with the hour from the limits, the next time and a disabled send again', () => {
    render(resetState());
    expect(rig.titles).toEqual(['Check your inbox']);
    expect(textOf('h1')).toBe('›check your inbox');
    expect(textOf('#cxr-sent-body')).toBe('If an account exists for you@example.com, a reset link is on its way. It works for one hour.');
    expect(textOf('#cxr-sent-status')).toBe(`You can ask for another at ${clock(NOW + 5 * MINUTE)}.`);
    expect(paper().querySelector('#cxr-sent-status')?.getAttribute('role')).toBe('status');
    expect(labelOf(paper().querySelector('#cxr-again'))).toBe(`send again at ${clock(NOW + 5 * MINUTE)}`);
    expect(paper().querySelector('#cxr-again')?.getAttribute('aria-disabled')).toBe('true');
    expect(labelOf(paper().querySelector('#cxr-back'))).toBe('back to sign in');
    expect(paper().querySelectorAll('.ui-btn-primary')).toHaveLength(0);
  });

  it('does not claim a fresh send when a spacing answer has no sent time', () => {
    render(resetState({ sentAt: null, nextAt: NOW + 2 * MINUTE, limit: 'spacing' }));
    expect(textOf('#cxr-sent-body')).toBe('If an account exists for you@example.com, a reset link may already have been sent. Check your inbox and spam.');
  });

  it('says when a spacing answer says the link was sent, without claiming a new mail', () => {
    render(resetState({ sentAt: NOW - 3 * MINUTE, nextAt: NOW + 2 * MINUTE, limit: 'spacing' }));
    expect(textOf('#cxr-sent-body')).toBe(`If an account exists for you@example.com, a reset link was sent at ${clock(NOW - 3 * MINUTE)}. Check your inbox and spam.`);
    expect(textOf('#cxr-sent-status')).toBe(`You can ask for another at ${clock(NOW + 2 * MINUTE)}.`);
  });

  it('says the daily limit with no time and no send again', () => {
    render(resetState({ sentAt: null, nextAt: null, limit: 'daily' }));
    expect(textOf('#cxr-sent-body')).toBe("If an account exists for you@example.com, we've sent the most reset links we send to one address today. Try again tomorrow.");
    expect(paper().querySelector('#cxr-sent-status')).toBeNull();
    expect(paper().querySelector('#cxr-again')).toBeNull();
    expect(labelOf(paper().querySelector('#cxr-back'))).toBe('back to sign in');
    expect(paper().textContent).not.toMatch(/\d{2}:\d{2}/);
  });

  it('heads the daily limit as try again tomorrow, not as a mail on its way', () => {
    render(resetState({ sentAt: null, nextAt: null, limit: 'daily' }));
    expect(rig.titles).toEqual(['Try again tomorrow']);
    expect(textOf('h1')).toBe('›try again tomorrow');
    expect(paper().textContent).not.toMatch(/check your inbox/i);
  });

  it('enables send again at the next time and not before', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    render(resetState());
    const again = paper().querySelector('#cxr-again') as HTMLButtonElement;
    await vi.advanceTimersByTimeAsync(5 * MINUTE - 1);
    expect(again.getAttribute('aria-disabled')).toBe('true');
    await vi.advanceTimersByTimeAsync(1);
    expect(again.hasAttribute('aria-disabled')).toBe(false);
    expect(labelOf(again)).toBe('send again');
  });

  it('keeps a click on a disabled send again from sending', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    render(resetState());
    (paper().querySelector('#cxr-again') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(0);
  });

  it('asks again from send again once it is enabled and shows the new card', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    render(resetState());
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    (paper().querySelector('#cxr-again') as HTMLButtonElement).click();
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(1);
    expect(rig.shown).toEqual([{ kind: 'reset-sent', email: 'you@example.com', sentAt: NOW + 5 * MINUTE, nextAt: NOW + 10 * MINUTE, limit: null }]);
  });

  it('shows a failure of send again in the card', async () => {
    onPost('/api/auth/request-password-reset', { status: 500, data: { error: 'boom' } });
    render(resetState({ nextAt: Date.now() - 1000 }));
    (paper().querySelector('#cxr-again') as HTMLButtonElement).click();
    await settle();
    expect(textOf('#cxr-sent-alert')).toBe('Something went wrong on our side. Try again in a minute.');
    expect(paper().querySelector('#cxr-sent-alert')?.getAttribute('role')).toBe('alert');
  });

  it('stops the countdown when the signal aborts', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    render(resetState());
    const again = paper().querySelector('#cxr-again') as HTMLButtonElement;
    rig.controller.abort();
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    expect(again.getAttribute('aria-disabled')).toBe('true');
  });

  it('goes back to sign in with the address kept', () => {
    render(resetState());
    (paper().querySelector('#cxr-back') as HTMLButtonElement).click();
    expect(rig.shown).toEqual([{ kind: 'sign-in', email: 'you@example.com', notice: null }]);
  });
});

describe('failures', () => {
  it('reports a thrown render through flow.fail', () => {
    const boom = new Error('render');
    rig = mountRig({}, {
      setTitle: () => {
        throw boom;
      }
    });
    render({ kind: 'link-dead' });
    expect(rig.fail).toHaveBeenCalledWith(boom);
  });

  it('reports a rejected continuation through flow.fail and not through the form alert', async () => {
    const boom = new Error('show');
    rig = mountRig({}, {
      show: () => {
        throw boom;
      }
    });
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    submitForm();
    await settle();
    expect(rig.fail).toHaveBeenCalledWith(boom);
    expect(textOf('.form-alert')).toBe('');
  });

  it('does nothing for a signal that is already aborted', () => {
    rig.controller.abort();
    render({ kind: 'link-dead' });
    expect(paper().children).toHaveLength(0);
  });

  it('does not act on a finished request once the flow is no longer live', async () => {
    let live = true;
    rig = mountRig({}, { isLive: () => live });
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    live = false;
    submitForm();
    await settle();
    expect(rig.shown).toEqual([]);
    expect(rig.fail).not.toHaveBeenCalled();
  });
});

describe('reset page', () => {
  function withToken(): void {
    sessionStorage.setItem('testosaurus.resetToken', JSON.stringify({ token: 'tok', at: Date.now() }));
  }

  it('shows the spec copy and puts focus in the password field', () => {
    withToken();
    render({ kind: 'reset' });
    expect(rig.titles).toEqual(['Choose a new password']);
    expect(textOf('h1')).toBe('›choose a new password');
    const input = paper().querySelector('input[autocomplete="new-password"]') as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(textOf('.ui-field-label')).toBe('new password');
    expect(textOf('.ui-field-hint')).toBe('at least 8 characters');
    expect(paper().querySelector('.ui-field-toggle')).not.toBeNull();
    expect(labelOf(paper().querySelector('.ui-btn-primary'))).toBe('Save and sign in');
    expect(paper().querySelector('.ui-btn-primary .hint')?.textContent).toBe('⏎');
    expect(shadowRoot.activeElement).toBe(input);
  });

  it('offers a way back to sign in that clears the token', () => {
    withToken();
    rig.values.email = 'you@example.com';
    render({ kind: 'reset' });
    const back = paper().querySelector('#cxr-back') as HTMLElement;
    expect(labelOf(back)).toBe('back to sign in');
    expect(back.classList.contains('ui-btn-link')).toBe(true);
    expect(paper().querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    back.click();
    expect(sessionStorage.getItem('testosaurus.resetToken')).toBeNull();
    expect(rig.shown).toEqual([{ kind: 'sign-in', email: 'you@example.com', notice: null }]);
    expect(recovery.takeRecoveryEntry(null)).toBeNull();
  });

  it('sends to the expired screen when the stored token is gone', () => {
    render({ kind: 'reset' });
    expect(rig.shown).toEqual([{ kind: 'reset-expired', email: '' }]);
  });

  it('refuses a short password without a request', async () => {
    withToken();
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'short');
    submitForm();
    await settle();
    expect(textOf('.field-error')).toBe('Use at least 8 characters.');
    expect(postsTo('/api/auth/reset-password')).toHaveLength(0);
  });

  it('signs in: clears the token, queues the toast and signs the browser in', async () => {
    withToken();
    onPost('/api/auth/reset-password', { status: 200, data: { signedIn: true, otherSession: false } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(postsTo('/api/auth/reset-password')[0].body).toEqual({ newPassword: 'a-new-password', token: 'tok' });
    expect(sessionStorage.getItem('testosaurus.resetToken')).toBeNull();
    expect(front.takeQueuedConsoleToast()).toEqual({ message: "password changed · you're signed in", tone: 'done' });
    expect(rig.signedIn).toHaveBeenCalledTimes(1);
    expect(rig.shown).toEqual([]);
  });

  it('explains a different signed-in account and clears the token', async () => {
    withToken();
    onPost('/api/auth/reset-password', { status: 200, data: { signedIn: false, otherSession: true } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(sessionStorage.getItem('testosaurus.resetToken')).toBeNull();
    expect(rig.shown).toEqual([
      {
        kind: 'sign-in',
        email: '',
        notice: {
          text: 'Password updated, but this browser is signed in to a different account, so we did not sign you in. Sign out of that account first, then sign in with your new password.',
          tone: 'status'
        }
      }
    ]);
    expect(rig.signedIn).not.toHaveBeenCalled();
    expect(front.takeQueuedConsoleToast()).toBeNull();
  });

  it('falls back to the sign-in notice when the browser was not signed in', async () => {
    withToken();
    rig.values.email = 'you@example.com';
    onPost('/api/auth/reset-password', { status: 200, data: { signedIn: false, otherSession: false } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(rig.shown).toEqual([{ kind: 'sign-in', email: 'you@example.com', notice: { text: 'Password changed. Sign in with your new password.', tone: 'status' } }]);
    expect(sessionStorage.getItem('testosaurus.resetToken')).toBeNull();
  });

  it.each(['INVALID_TOKEN', 'TOKEN_EXPIRED'])('clears the token and shows the expired screen for %s', async (code) => {
    withToken();
    rig.values.email = 'you@example.com';
    onPost('/api/auth/reset-password', { status: 400, data: { code, message: 'Invalid token' } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(sessionStorage.getItem('testosaurus.resetToken')).toBeNull();
    expect(rig.shown).toEqual([{ kind: 'reset-expired', email: 'you@example.com' }]);
  });

  it('keeps the token and shows the alert when the server fails', async () => {
    withToken();
    onPost('/api/auth/reset-password', { status: 500, data: { error: 'boom' } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(sessionStorage.getItem('testosaurus.resetToken')).not.toBeNull();
    expect(textOf('.form-alert')).toBe('Something went wrong on our side. Try again in a minute.');
    expect(rig.shown).toEqual([]);
  });

  it('puts a server password rule on the field', async () => {
    withToken();
    onPost('/api/auth/reset-password', { status: 400, data: { code: 'PASSWORD_TOO_SHORT', message: 'Password too short' } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'long-enough-here');
    submitForm();
    await settle();
    expect(textOf('.field-error')).toBe('Use at least 8 characters.');
    expect(sessionStorage.getItem('testosaurus.resetToken')).not.toBeNull();
  });

  it('says at most 128 characters for a password that is too long, before any request', async () => {
    withToken();
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'x'.repeat(129));
    submitForm();
    await settle();
    expect(textOf('.field-error')).toBe('Use at most 128 characters.');
    expect(postsTo('/api/auth/reset-password')).toHaveLength(0);
  });

  it('reports a failing continuation through flow.fail', async () => {
    const boom = new Error('signed in');
    withToken();
    rig = mountRig({}, {
      signedIn: () => {
        throw boom;
      }
    });
    onPost('/api/auth/reset-password', { status: 200, data: { signedIn: true } });
    render({ kind: 'reset' });
    fill('input[autocomplete="new-password"]', 'a-new-password');
    submitForm();
    await settle();
    expect(rig.fail).toHaveBeenCalledWith(boom);
  });
});

describe('expired and dead links', () => {
  it('shows the reset link expired screen with the known address', () => {
    rig.values.email = 'you@example.com';
    render({ kind: 'reset-expired', email: '' });
    expect(rig.titles).toEqual(['Link expired']);
    expect(textOf('h1')).toBe('›link expired');
    expect(textOf('.cxr-body')).toBe('This reset link was already used or has expired. Links work for one hour and only once.');
    expect((paper().querySelector('input[type="email"]') as HTMLInputElement).value).toBe('you@example.com');
    expect(labelOf(paper().querySelector('.ui-btn-primary'))).toBe('Send a new link');
    expect(labelOf(paper().querySelector('#cxr-back'))).toBe('back to sign in');
  });

  it('asks for a new reset link from the expired screen and shows the sent card', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    render({ kind: 'reset-expired', email: 'you@example.com' });
    submitForm();
    await settle();
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(1);
    expect(rig.shown).toEqual([{ kind: 'reset-sent', email: 'you@example.com', sentAt: NOW, nextAt: NOW + 5 * MINUTE, limit: null }]);
  });

  it('asks for an address when the reset expired screen has none', async () => {
    render({ kind: 'reset-expired', email: '' });
    submitForm();
    await settle();
    expect(textOf('.field-error')).toBe('Enter your email address.');
    expect(postsTo('/api/auth/request-password-reset')).toHaveLength(0);
  });

  it('shows the confirmation link expired screen', () => {
    render({ kind: 'verify-expired', email: '' });
    expect(rig.titles).toEqual(['Link expired']);
    expect(textOf('h1')).toBe('›link expired');
    expect(textOf('.cxr-body')).toBe("That confirmation link expired or was already used. Enter your email and we'll send a fresh one. If you already confirmed, just sign in.");
    expect((paper().querySelector('input[type="email"]') as HTMLInputElement).value).toBe('');
    expect(labelOf(paper().querySelector('.ui-btn-primary'))).toBe('Send a new link');
    expect(labelOf(paper().querySelector('#cxr-back'))).toBe('sign in');
  });

  it('refuses an empty address on the confirmation screen', async () => {
    render({ kind: 'verify-expired', email: '' });
    submitForm();
    await settle();
    expect(textOf('.field-error')).toBe('Enter your email address.');
    expect(rig.shown).toEqual([]);
  });

  it('hands the confirmation send to the inbox screen and makes no request itself', async () => {
    render({ kind: 'verify-expired', email: '' });
    fill('input[type="email"]', 'you@example.com');
    submitForm();
    await settle();
    expect(rig.fixture.requests.filter((request) => request.method === 'POST')).toEqual([]);
    expect(rig.remembered).toEqual([{ email: 'you@example.com' }]);
    expect(rig.shown).toEqual([{ kind: 'check-inbox', email: 'you@example.com', send: true }]);
  });

  it('goes to sign in from the confirmation screen', () => {
    render({ kind: 'verify-expired', email: '' });
    fill('input[type="email"]', 'you@example.com');
    (paper().querySelector('#cxr-back') as HTMLButtonElement).click();
    expect(rig.shown).toEqual([{ kind: 'sign-in', email: 'you@example.com', notice: null }]);
  });

  it('shows the link did not work screen and goes back to sign in with Enter or a click', () => {
    rig.values.email = 'you@example.com';
    render({ kind: 'link-dead' });
    expect(rig.titles).toEqual(["Link didn't work"]);
    expect(textOf('h1')).toBe("›link didn't work");
    expect(textOf('.cxr-body')).toBe('This link expired or was already used.');
    expect(labelOf(paper().querySelector('.ui-btn-primary'))).toBe('Back to sign in');
    expect(paper().querySelector('.ui-btn-primary .hint')?.textContent).toBe('⏎');
    heading().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    (paper().querySelector('.ui-btn-primary') as HTMLButtonElement).click();
    expect(rig.shown).toEqual([
      { kind: 'sign-in', email: 'you@example.com', notice: null },
      { kind: 'sign-in', email: 'you@example.com', notice: null }
    ]);
  });
});

describe('the primary buttons of the recovery screens', () => {
  const states: Array<[RecoveryState]> = [
    [{ kind: 'forgot', email: '', notice: null }],
    [{ kind: 'reset-expired', email: '' }],
    [{ kind: 'verify-expired', email: '' }],
    [{ kind: 'link-dead' }]
  ];

  it.each(states)('are the large canvas primary on %j', (state) => {
    render(state);
    const primaries = paper().querySelectorAll('.ui-btn-primary');
    expect(primaries).toHaveLength(1);
    expect(primaries[0].classList.contains('ui-btn-large')).toBe(true);
  });

  it('says send a new link the same way on both expired screens', () => {
    render({ kind: 'reset-expired', email: '' });
    const reset = labelOf(paper().querySelector('.ui-btn-primary'));
    render({ kind: 'verify-expired', email: '' });
    expect(labelOf(paper().querySelector('.ui-btn-primary'))).toBe(reset);
    expect(reset).toBe('Send a new link');
  });
});

describe('every state', () => {
  const states: Array<[RecoveryState, string]> = [
    [{ kind: 'forgot', email: '', notice: null }, 'Reset your password'],
    [resetState(), 'Check your inbox'],
    [{ kind: 'reset-expired', email: '' }, 'Link expired'],
    [{ kind: 'verify-expired', email: '' }, 'Link expired'],
    [{ kind: 'link-dead' }, "Link didn't work"]
  ];

  it.each(states)('sets its title and moves focus to the heading for %j', (state, title) => {
    render(state);
    expect(rig.titles).toEqual([title]);
    expect(heading().getAttribute('tabindex')).toBe('-1');
    expect(shadowRoot.activeElement).toBe(heading());
    expect(paper().querySelectorAll('h1')).toHaveLength(1);
    expect(paper().querySelectorAll('.ui-btn-primary').length).toBeLessThanOrEqual(1);
  });

  it('replaces the whole card on every render and never leaves a switch link', () => {
    rig.canvas.setSwitchLink(document.createElement('a'));
    render({ kind: 'link-dead' });
    render({ kind: 'forgot', email: '', notice: null });
    expect(paper().querySelectorAll('h1')).toHaveLength(1);
    expect(rig.canvas.element.querySelector('.cxc-switch')?.children).toHaveLength(0);
  });
});

describe('scoping', () => {
  it('styles shared kit classes only under a recovery container', async () => {
    const { consoleAuthRecoveryStyles } = await import('./console-auth-recovery-styles');
    const rules = consoleAuthRecoveryStyles.split('\n').filter((line) => line.includes('.ui-'));
    expect(rules.length).toBeGreaterThan(0);
    for (const line of rules) expect(line).toMatch(/\.cxr-/);
  });

  it('marks every recovery form and the dead-link button with a recovery class', () => {
    for (const state of [{ kind: 'forgot', email: '', notice: null }, { kind: 'reset-expired', email: '' }, { kind: 'verify-expired', email: '' }] as RecoveryState[]) {
      render(state);
      expect(paper().querySelector('form.cxr-form, .cxr-form')).not.toBeNull();
    }
    render({ kind: 'link-dead' });
    expect(paper().querySelector('.ui-btn-primary.cxr-solo')).not.toBeNull();
    ledger.storeResetToken('tok');
    render({ kind: 'reset' });
    expect(paper().querySelector('.cxr-form')).not.toBeNull();
  });
});

describe('reset request contract', () => {
  it('posts exactly one reset request, with the email and the dashboard redirect', async () => {
    render({ kind: 'forgot', email: 'you@example.com', notice: null });
    submitForm();
    await settle();
    const posts = postsTo('/api/auth/request-password-reset');
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toEqual({ email: 'you@example.com', redirectTo: `${window.location.origin}/dashboard/` });
  });

  it('keeps the parsed body on the error the http layer builds', async () => {
    const { readApiError } = await import('./http');
    const error = await readApiError(new Response(JSON.stringify({ code: 'RESET_LIMIT', reason: 'daily' }), { status: 429 }));
    expect(error.status).toBe(429);
    expect(error.code).toBe('RESET_LIMIT');
    expect(error.body).toEqual({ code: 'RESET_LIMIT', reason: 'daily' });
    const bare = await readApiError(new Response('not json', { status: 502 }));
    expect(bare.body).toBeNull();
  });
});
