// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthFlow, AuthState, AuthValues, InboxState } from './console-auth-flow';
import type { Canvas } from './console-canvas';
import type { FixtureReply, FixtureRequest } from './console-test-kit';
import { bootConsole, createFixture, requestsTo, shutdown } from './console-test-kit';

const ADDRESS = 'maya@example.test';
const SEND = '/api/auth/send-verification-email';
const SESSION = '/api/auth/get-session';
const LEDGER_KEY = 'testosaurus.verificationSends';
const CONNECT_KEY = 'testosaurus.connect';

interface Env {
  flow: AuthFlow;
  canvas: Canvas;
  controller: AbortController;
  shown: AuthState[];
  remembered: Array<Partial<AuthValues>>;
  titles: string[];
  failures: unknown[];
  signedIn: number;
  live: boolean;
  harness: Awaited<ReturnType<typeof bootConsole>>;
  paper(): HTMLElement;
  text(): string;
  q<T extends Element = HTMLElement>(selector: string): T;
  has(selector: string): boolean;
  render(state: InboxState): Promise<void>;
  tick(ms: number): Promise<void>;
}

const answers = { send: { status: 200, data: { status: true } } as FixtureReply, session: null as unknown };
let visibility: 'visible' | 'hidden' = 'visible';

function route(request: FixtureRequest): FixtureReply | undefined {
  if (request.url.pathname === SEND) return answers.send;
  if (request.url.pathname === SESSION) return { status: 200, data: answers.session };
  return undefined;
}

async function mount(): Promise<Env> {
  const harness = await bootConsole('?ui=console', createFixture({ signedIn: false, route }), { fake: true });
  const { buildCanvas } = await import('./console-canvas');
  const { renderInbox } = await import('./console-auth-inbox');
  const { shadow } = await import('./state');
  shadow.replaceChildren();
  const canvas = buildCanvas({ ink: 'auth' });
  shadow.append(canvas.element);
  const env = {
    canvas,
    controller: new AbortController(),
    shown: [] as AuthState[],
    remembered: [] as Array<Partial<AuthValues>>,
    titles: [] as string[],
    failures: [] as unknown[],
    signedIn: 0,
    live: true,
    harness
  } as Env;
  env.flow = {
    canvas,
    show: (state) => { env.shown.push(state); },
    setTitle: (leaf) => { env.titles.push(leaf); },
    values: () => ({ name: '', email: ADDRESS, password: '' }),
    remember: (values) => { env.remembered.push(values); },
    signedIn: () => { env.signedIn += 1; },
    isLive: () => env.live,
    fail: (error) => { env.failures.push(error); }
  };
  env.paper = () => canvas.paper;
  env.text = () => canvas.paper.textContent ?? '';
  env.q = <T extends Element = HTMLElement>(selector: string): T => canvas.element.querySelector<T>(selector)!;
  env.has = (selector) => canvas.element.querySelector(selector) !== null;
  env.render = async (state) => {
    renderInbox(env.flow, state, env.controller.signal);
    await settleFake();
  };
  env.tick = async (ms) => {
    await vi.advanceTimersByTimeAsync(ms);
    await settleFake();
  };
  return env;
}

async function settleFake(): Promise<void> {
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 60; i++) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
  }
}

function click(node: Element): void {
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function ledger(): Record<string, { day: string; count: number; resentAt: number | null }> {
  return JSON.parse(sessionStorage.getItem(LEDGER_KEY) ?? '{}');
}

function sendCount(env: Env): number {
  return requestsTo(env.harness, SEND, 'POST').length;
}

function sessionCount(env: Env): number {
  return requestsTo(env.harness, SESSION).length;
}

let env: Env | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-20T11:36:00'));
  answers.send = { status: 200, data: { status: true } };
  answers.session = null;
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});

afterEach(async () => {
  env?.controller.abort();
  env = null;
  delete (document as unknown as Record<string, unknown>).visibilityState;
  await shutdown();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('check your inbox after sign-up', () => {
  it('shows the body, the live line, the step strip and the limit note without a request', async () => {
    env = await mount();
    const before = sendCount(env);
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    expect(sendCount(env)).toBe(before);
    expect(env.titles).toEqual(['Check your inbox']);
    expect(env.q('h1').textContent).toBe('›check your inbox');
    expect(env.q('.cxc-eyebrow').textContent).toBe('■ one more step');
    expect(env.q('.cxv-body').textContent).toBe(`We sent a link to ${ADDRESS}. It works for one hour. Open it in this browser and this page continues by itself. If you already have an account, sign in or reset your password.`);
    const live = env.q('.cxv-live');
    expect(live.getAttribute('role')).toBe('status');
    expect(live.textContent).toContain('… waiting for you to confirm');
    expect(live.textContent).toContain('checks every 3 s');
    expect(live.querySelector('.agent-testo')).not.toBeNull();
    expect(Array.from(env.canvas.foot.querySelectorAll('.cxc-step')).map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['✓ 1 account', '› 2 confirm email', '3 add your app']);
    expect(env.canvas.foot.querySelector('[aria-current="step"]')!.textContent).toContain('confirm email');
    expect(env.q('.cxv-limit').textContent).toBe('We send up to 3 confirmation emails to one address a day.');
    expect(env.q('#inbox-resend').textContent).toBe('resend email');
    expect(env.q('#inbox-resend').getAttribute('aria-disabled')).toBeNull();
    expect(env.q('#inbox-different').textContent).toBe('use a different email');
    expect(env.q('#inbox-different').classList.contains('ui-btn-link')).toBe(true);
    expect(env.q('#inbox-different').classList.contains('ui-btn-ghost')).toBe(false);
    expect(env.canvas.element.querySelector('.cxc-switch')!.textContent).toBe('already confirmed in another tab? sign in →');
  });

  it('moves focus to the heading and counts the sign-up in the tab ledger with the classic key and format', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    const { shadow } = await import('./state');
    expect(shadow.activeElement).toBe(env.q('h1'));
    expect(env.q('h1').getAttribute('tabindex')).toBe('-1');
    const stored = ledger()[ADDRESS];
    expect(stored.count).toBe(1);
    expect(stored.resentAt).toBeNull();
    expect(stored.day).toBe(String(Math.floor(Date.now() / 86_400_000)));
  });

  it('reads a ledger the classic screen wrote, case-insensitively, and does not count the sign-up twice', async () => {
    env = await mount();
    const day = String(Math.floor(Date.now() / 86_400_000));
    sessionStorage.setItem(LEDGER_KEY, JSON.stringify({ [ADDRESS]: { day, count: 2, resentAt: null } }));
    await env.render({ kind: 'check-inbox', email: ADDRESS.toUpperCase(), send: false });
    expect(ledger()[ADDRESS].count).toBe(2);
  });

  it('shows the connect note with a stored connect request', async () => {
    env = await mount();
    sessionStorage.setItem(CONNECT_KEY, JSON.stringify({ code: null, agent: 'claude-code' }));
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    expect(env.q('.cxv-connect').textContent).toBe('Open the link in this browser, then come back to this tab to approve. Claude Code keeps waiting in your terminal.');
    expect(Array.from(env.canvas.foot.querySelectorAll('.cxc-step')).map((item) => item.textContent?.replace(/\s+/g, ' ').trim()).at(-1)).toBe('3 approve agent');
  });

  it('shows no connect note without a stored request', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    expect(env.has('.cxv-connect')).toBe(false);
  });
});

describe('check your inbox entered to send a new link', () => {
  it('asks the server once and words the answer as conditional', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    const posts = requestsTo(env.harness, SEND, 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ email: ADDRESS });
    expect(String((posts[0].body as { callbackURL: string }).callbackURL)).toContain('/dashboard/');
    expect(env.q('.cxv-body').textContent).toBe(`If ${ADDRESS} still needs confirming, a new link is on its way. It works for one hour. Open it in this browser and this page continues by itself.`);
    expect(env.q('#inbox-resend').getAttribute('aria-disabled')).toBe('true');
    expect(env.q('#inbox-resend').textContent).toBe('resend in 1:00');
    expect(ledger()[ADDRESS].count).toBe(1);
    expect(env.failures).toEqual([]);
  });

  it('shows the limit state when the server answers 429 VERIFICATION_LIMIT', async () => {
    env = await mount();
    answers.send = { status: 429, data: { code: 'VERIFICATION_LIMIT', message: 'Too many', retryAfterSeconds: 3600 } };
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    expect(env.q('h1').textContent).toBe('›check your inbox');
    expect(env.q('.cxv-status').textContent).toBe(`You've reached today's limit of 3 confirmation emails for ${ADDRESS}. Check spam, try again tomorrow, or write to support@localhost.`);
    expect(env.has('#inbox-resend')).toBe(false);
    expect(env.q('.cxv-limit').textContent).toBe('We send up to 3 confirmation emails to one address a day.');
    expect(ledger()[ADDRESS]).toBeUndefined();
  });

  it('shows the alert and an enabled resend button when the server fails', async () => {
    env = await mount();
    answers.send = { status: 500, data: { error: 'boom' } };
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    expect(env.q('.cxv-alert').getAttribute('role')).toBe('alert');
    expect(env.q('.cxv-alert').textContent).toBe('Something went wrong on our side. Try again in a minute.');
    expect(env.q('#inbox-resend').getAttribute('aria-disabled')).toBeNull();
    expect(env.q('#inbox-resend').getAttribute('aria-busy')).toBeNull();
    expect(env.q('.cxv-body').textContent).toBe('Open the newest link in your inbox in this browser and this page continues by itself.');
    expect(env.failures).toEqual([]);
    expect(ledger()[ADDRESS]).toBeUndefined();
  });

  it('maps another 4xx through the failure text without raw validator prefixes', async () => {
    env = await mount();
    answers.send = { status: 400, data: { error: '[body.email] Invalid email' } };
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    expect(env.q('.cxv-alert').textContent).toBe('Invalid email.');
  });

  it('does not ask when this tab already reached the daily limit', async () => {
    env = await mount();
    const day = String(Math.floor(Date.now() / 86_400_000));
    sessionStorage.setItem(LEDGER_KEY, JSON.stringify({ [ADDRESS]: { day, count: 3, resentAt: null } }));
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    expect(sendCount(env)).toBe(0);
    expect(env.q('.cxv-status').textContent).toContain("You've reached today's limit of 3 confirmation emails");
    expect(env.has('#inbox-resend')).toBe(false);
  });

  it('hands a thrown failure to flow.fail', async () => {
    env = await mount();
    answers.send = { status: 401, data: { error: 'unauthorized' } };
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    expect(env.failures).toHaveLength(1);
  });
});

describe('the session poll', () => {
  it('asks every 3 s while the tab is visible', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    const before = sessionCount(env);
    await env.tick(2900);
    expect(sessionCount(env)).toBe(before);
    await env.tick(200);
    expect(sessionCount(env)).toBe(before + 1);
    await env.tick(3000);
    expect(sessionCount(env)).toBe(before + 2);
  });

  it('does not ask while the tab is hidden and asks once when it comes back', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    const before = sessionCount(env);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await env.tick(12_000);
    expect(sessionCount(env)).toBe(before);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settleFake();
    expect(sessionCount(env)).toBe(before + 1);
  });

  it('asks once on focus', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    const before = sessionCount(env);
    window.dispatchEvent(new Event('focus'));
    await settleFake();
    expect(sessionCount(env)).toBe(before + 1);
  });

  it('stops when the signal aborts', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    env.controller.abort();
    const before = sessionCount(env);
    await env.tick(12_000);
    window.dispatchEvent(new Event('focus'));
    await settleFake();
    expect(sessionCount(env)).toBe(before);
  });

  it('stops when the flow is no longer live', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    env.live = false;
    const before = sessionCount(env);
    await env.tick(12_000);
    expect(sessionCount(env)).toBe(before);
  });

  it('shows confirmed once a session exists and stops asking', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    answers.session = { user: { id: 'u1', email: ADDRESS } };
    await env.tick(3100);
    expect(env.shown).toEqual([{ kind: 'confirmed' }]);
    const before = sessionCount(env);
    await env.tick(12_000);
    expect(sessionCount(env)).toBe(before);
  });
});

describe('a session for another account', () => {
  it('does not claim the address is confirmed and signs in without pointing at setup', async () => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    answers.session = { user: { id: 'u2', email: 'someone.else@example.test' } };
    await env.tick(3100);
    expect(env.shown).toEqual([]);
    expect(env.signedIn).toBe(1);
    expect(new URL(window.location.href).searchParams.get('view')).toBeNull();
  });

  it('matches the confirmed address without regard to case', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    answers.session = { user: { id: 'u1', email: ADDRESS.toUpperCase() } };
    await env.tick(3100);
    expect(env.shown).toEqual([{ kind: 'confirmed' }]);
    expect(env.signedIn).toBe(0);
  });
});

describe('resend', () => {
  it('words the answer as conditional with the time, then counts down and unlocks after the cooldown', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    const { clockTime } = await import('./console-issue-model');
    const stamp = clockTime(new Date().toISOString());
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(sendCount(env)).toBe(1);
    const status = env.q('.cxv-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe(`✓ If ${ADDRESS} still needs confirming, a new link is on its way (${stamp}). Check spam too.`);
    expect(env.q('#inbox-resend').getAttribute('aria-disabled')).toBe('true');
    expect(env.q('#inbox-resend').textContent).toBe('resend in 1:00');
    await env.tick(1000);
    expect(env.q('#inbox-resend').textContent).toBe('resend in 0:59');
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(sendCount(env)).toBe(1);
    await env.tick(59_000);
    expect(env.q('#inbox-resend').getAttribute('aria-disabled')).toBeNull();
    expect(env.q('#inbox-resend').textContent).toBe('resend email');
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(sendCount(env)).toBe(2);
  });

  it('counts only the sign-up and the resends the server accepted, and reaches the limit after the third', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    expect(ledger()[ADDRESS].count).toBe(1);
    answers.send = { status: 500, data: { error: 'boom' } };
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(ledger()[ADDRESS].count).toBe(1);
    answers.send = { status: 200, data: { status: true } };
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(ledger()[ADDRESS].count).toBe(2);
    expect(env.has('#inbox-resend')).toBe(true);
    await env.tick(60_000);
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(ledger()[ADDRESS].count).toBe(3);
    expect(env.has('#inbox-resend')).toBe(false);
    const { clockTime } = await import('./console-issue-model');
    expect(env.q('.cxv-status').textContent).toBe(`✓ If ${ADDRESS} still needs confirming, a new link is on its way (${clockTime(new Date().toISOString())}). You've reached today's limit of 3 confirmation emails for ${ADDRESS}. Check spam, try again tomorrow, or write to support@localhost.`);
    expect(env.q('.cxv-limit').textContent).toBe('We send up to 3 confirmation emails to one address a day.');
  });

  it('shows the limit on a 429 even when the tab ledger is below it', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    answers.send = { status: 429, data: { code: 'VERIFICATION_LIMIT', message: 'Too many', retryAfterSeconds: 60 } };
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(ledger()[ADDRESS].count).toBe(1);
    expect(env.has('#inbox-resend')).toBe(false);
    expect(env.q('.cxv-status').textContent).toContain("You've reached today's limit of 3 confirmation emails");
  });

  it('moves focus to "use a different email" when the limit removes the focused resend button', async () => {
    env = await mount();
    const { shadow } = await import('./state');
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    answers.send = { status: 429, data: { code: 'VERIFICATION_LIMIT', message: 'Too many', retryAfterSeconds: 60 } };
    env.q('#inbox-resend').focus();
    expect(shadow.activeElement).toBe(env.q('#inbox-resend'));
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(env.has('#inbox-resend')).toBe(false);
    expect(shadow.activeElement).toBe(env.q('#inbox-different'));
  });

  it('moves focus to "use a different email" when the third accepted request removes the resend button', async () => {
    env = await mount();
    const { shadow } = await import('./state');
    const day = String(Math.floor(Date.now() / 86_400_000));
    sessionStorage.setItem(LEDGER_KEY, JSON.stringify({ [ADDRESS]: { day, count: 2, resentAt: null } }));
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    env.q('#inbox-resend').focus();
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(shadow.activeElement).toBe(env.q('#inbox-different'));
  });

  it('keeps the limit sentence alone when the entry request reaches the limit', async () => {
    env = await mount();
    const day = String(Math.floor(Date.now() / 86_400_000));
    sessionStorage.setItem(LEDGER_KEY, JSON.stringify({ [ADDRESS]: { day, count: 2, resentAt: null } }));
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: true });
    expect(ledger()[ADDRESS].count).toBe(3);
    expect(env.q('.cxv-status').textContent).toContain("You've reached today's limit");
    expect(env.q('.cxv-body').textContent).toContain('a new link is on its way');
  });

  it('shows the alert for another failure and keeps the button enabled', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    answers.send = { status: 500, data: { error: 'boom' } };
    click(env.q('#inbox-resend'));
    await settleFake();
    expect(env.q('.cxv-alert').textContent).toBe('Something went wrong on our side. Try again in a minute.');
    expect(env.q('#inbox-resend').getAttribute('aria-disabled')).toBeNull();
  });

  it('resumes the cooldown of a resend made earlier in this tab', async () => {
    env = await mount();
    const day = String(Math.floor(Date.now() / 86_400_000));
    sessionStorage.setItem(LEDGER_KEY, JSON.stringify({ [ADDRESS]: { day, count: 2, resentAt: Date.now() - 20_000 } }));
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    expect(env.q('#inbox-resend').textContent).toBe('resend in 0:40');
  });

  it('stops the countdown when the signal aborts', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    click(env.q('#inbox-resend'));
    await settleFake();
    const label = env.q('#inbox-resend');
    env.controller.abort();
    await env.tick(10_000);
    expect(label.textContent).toBe('resend in 1:00');
  });

  it('pauses the countdown while the tab is hidden and catches up when it returns', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    click(env.q('#inbox-resend'));
    await settleFake();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await env.tick(30_000);
    expect(env.q('#inbox-resend').textContent).toBe('resend in 1:00');
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settleFake();
    expect(env.q('#inbox-resend').textContent).toBe('resend in 0:30');
  });
});

describe('leaving the screen', () => {
  it('clears the address and returns to sign-up with "use a different email"', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    click(env.q('#inbox-different'));
    expect(env.remembered).toEqual([{ email: '' }]);
    expect(env.shown).toEqual([{ kind: 'sign-up', email: '' }]);
  });

  it('goes to sign-in from the switch link', async () => {
    env = await mount();
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    click(env.canvas.element.querySelector('.cxc-switch a')!);
    expect(env.shown).toEqual([{ kind: 'sign-in', email: ADDRESS, notice: null }]);
  });
});

describe('confirmed', () => {
  it('shows the heading, the body and one primary, with focus on the heading and no poll', async () => {
    env = await mount();
    await env.render({ kind: 'confirmed' });
    const { shadow } = await import('./state');
    expect(env.titles).toEqual(['Confirmed']);
    expect(env.q('h1').textContent).toBe('›confirmed');
    expect(shadow.activeElement).toBe(env.q('h1'));
    expect(env.q('.cxv-body').textContent).toBe('Your email is confirmed.');
    const primary = env.q('#inbox-continue');
    expect(primary.querySelector('.ui-btn-label')!.textContent).toBe('Continue setup');
    expect(primary.querySelector('.hint')!.textContent).toBe('⏎');
    expect(env.canvas.paper.querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    const before = sessionCount(env);
    await env.tick(12_000);
    expect(sessionCount(env)).toBe(before);
  });

  it('presses once when Enter is pressed on the Continue button itself', async () => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    await env.render({ kind: 'confirmed' });
    env.q('#inbox-continue').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(env.signedIn).toBe(0);
    click(env.q('#inbox-continue'));
    expect(env.signedIn).toBe(1);
  });

  it('ignores Enter that another handler already used', async () => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    await env.render({ kind: 'confirmed' });
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
    event.preventDefault();
    env.q('h1').dispatchEvent(event);
    expect(env.signedIn).toBe(0);
  });

  it('writes view=setup and signs in on press when nothing else is waiting', async () => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    await env.render({ kind: 'confirmed' });
    click(env.q('#inbox-continue'));
    expect(new URL(window.location.href).searchParams.get('view')).toBe('setup');
    expect(env.signedIn).toBe(1);
  });

  it('presses on Enter when focus is on the heading', async () => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    await env.render({ kind: 'confirmed' });
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
    env.q('h1').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(env.signedIn).toBe(1);
  });

  it.each([
    ['a beta invitation', () => sessionStorage.setItem('testosaurus.betaInvite', 'a'.repeat(64))],
    ['a workspace invitation', () => sessionStorage.setItem('testosaurus_invite_token', 'b'.repeat(32))],
    ['a discount invitation', () => sessionStorage.setItem('testosaurus.discountInvite', 'c'.repeat(64))]
  ])('says Continue and leaves the address alone with %s', async (_name, store) => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    store();
    await env.render({ kind: 'confirmed' });
    expect(env.q('#inbox-continue .ui-btn-label').textContent).toBe('Continue');
    click(env.q('#inbox-continue'));
    expect(window.location.search).toBe('?ui=console');
    expect(env.signedIn).toBe(1);
    expect(env.canvas.foot.querySelector('[aria-current="step"]')).toBeNull();
  });

  it('names step 3 approve agent and marks it current when a connect request is stored', async () => {
    env = await mount();
    window.history.replaceState({}, '', '/dashboard/?ui=console');
    sessionStorage.setItem(CONNECT_KEY, JSON.stringify({ code: null, agent: 'claude-code' }));
    await env.render({ kind: 'confirmed' });
    expect(env.q('#inbox-continue .ui-btn-label').textContent).toBe('Continue');
    expect(env.canvas.foot.querySelector('[aria-current="step"]')!.textContent).toContain('3 approve agent');
    expect(window.location.search).toBe('?ui=console');
  });

  it('marks step 3 as current only when it says Continue setup', async () => {
    env = await mount();
    await env.render({ kind: 'confirmed' });
    expect(env.canvas.foot.querySelector('[aria-current="step"]')!.textContent).toContain('add your app');
  });

  it('does nothing once the flow is no longer live', async () => {
    env = await mount();
    await env.render({ kind: 'confirmed' });
    env.live = false;
    click(env.q('#inbox-continue'));
    expect(env.signedIn).toBe(0);
  });
});

describe('words and failures', () => {
  it('never says a mail was sent after a resend and never uses builder words it should not', async () => {
    env = await mount();
    const seen: string[] = [];
    await env.render({ kind: 'check-inbox', email: ADDRESS, send: false });
    click(env.q('#inbox-resend'));
    await settleFake();
    seen.push(env.text());
    answers.send = { status: 429, data: { code: 'VERIFICATION_LIMIT', message: 'x', retryAfterSeconds: 1 } };
    await env.tick(60_000);
    click(env.q('#inbox-resend'));
    await settleFake();
    seen.push(env.text());
    await env.render({ kind: 'confirmed' });
    seen.push(env.text());
    const all = seen.join('\n');
    expect(all).not.toContain('Sent again');
    expect(all).not.toContain("We've sent");
    expect(all).not.toMatch(/project|submission/i);
  });

  it('calls flow.fail when a render throws', async () => {
    env = await mount();
    const { renderInbox } = await import('./console-auth-inbox');
    const broken = { ...env.flow, setTitle: () => { throw new Error('render failed'); } };
    renderInbox(broken, { kind: 'check-inbox', email: ADDRESS, send: false }, env.controller.signal);
    renderInbox(broken, { kind: 'confirmed' }, env.controller.signal);
    expect(env.failures).toHaveLength(2);
  });
});

