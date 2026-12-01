// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Canvas } from './console-canvas';
import type { ConsoleAuthHost } from './console-front';
import { bootAuth, heading, signedOutFixture, unmockAuth } from './console-auth-test-kit';
import { requestsTo, settle, settleFake, shutdown, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let visibility: 'visible' | 'hidden' = 'visible';

beforeAll(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});

afterEach(async () => {
  visibility = 'visible';
  unmockAuth();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await shutdown();
});

const SESSION = 'GET /api/auth/get-session';
const FAKE = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] as const;

function sessionRequests(harness: Awaited<ReturnType<typeof bootAuth>>): number {
  return requestsTo(harness, '/api/auth/get-session').length;
}

function cardText(harness: Awaited<ReturnType<typeof bootAuth>>): string {
  return text(harness.root.getElementById('auth-unreachable-body'));
}

function down(status: number): Fixture {
  return signedOutFixture({ [SESSION]: { status, data: { error: 'unavailable' } } });
}

function offline(): Fixture {
  return signedOutFixture({
    [SESSION]: () => {
      throw new TypeError('Failed to fetch');
    }
  });
}

describe('"can\'t reach testosaurus": the boot', () => {
  it('shows the card when the session probe answers 503', async () => {
    const harness = await bootAuth('?ui=console', down(503));
    expect(heading(harness)).toBe("›can't reach testosaurus");
    expect(cardText(harness)).toBe('Check your connection. Retrying in 20 s.');
    expect(text(harness.root.getElementById('auth-retry'))).toBe('Retry now⏎');
    expect(document.title).toBe("Can't reach Testosaurus · Testosaurus");
    expect(harness.root.activeElement?.tagName).toBe('H1');
    expect(harness.root.getElementById('auth-email')).toBeNull();
    expect(harness.root.querySelector('.cxc-term-body')?.children.length ?? 0).toBe(0);
    expect(harness.root.querySelector<HTMLElement>('.cxc-term')?.hidden).toBe(true);
  });

  it('shows the card when the probe fails with a network error', async () => {
    const harness = await bootAuth('?ui=console', offline());
    expect(heading(harness)).toBe("›can't reach testosaurus");
    expect(harness.root.getElementById('auth-retry')).not.toBeNull();
  });

  it('continues to sign in when the probe answers 401', async () => {
    const harness = await bootAuth('?ui=console', signedOutFixture({ [SESSION]: { status: 401, data: { error: 'unauthorized' } } }));
    expect(heading(harness)).toBe('›sign in');
    expect(harness.root.getElementById('auth-retry')).toBeNull();
  });

  it('continues to sign in when the probe answers 200 without a user', async () => {
    const harness = await bootAuth('?ui=console');
    expect(heading(harness)).toBe('›sign in');
  });

  it('restarts once when the probe finds a session the first check missed, and never loops', async () => {
    let calls = 0;
    const fixture = signedOutFixture({
      [SESSION]: () => {
        calls += 1;
        return calls % 2 === 0 ? { status: 200, data: { user: { id: 'u1', email: 'dev@example.com' } } } : { status: 200, data: null };
      }
    });
    const harness = await bootAuth('?ui=console', fixture);
    await settle();
    expect(sessionRequests(harness)).toBe(4);
    expect(heading(harness)).toBe('›sign in');
    await settle();
    expect(sessionRequests(harness)).toBe(4);
  });
});

describe('"can\'t reach testosaurus": the countdown', () => {
  it('counts down in text and starts a new boot when it reaches zero', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const harness = await bootAuth('?ui=console', down(503), { fake: true });
    const before = sessionRequests(harness);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(cardText(harness)).toBe('Check your connection. Retrying in 19 s.');
    await vi.advanceTimersByTimeAsync(18_000);
    expect(cardText(harness)).toBe('Check your connection. Retrying in 1 s.');
    expect(sessionRequests(harness)).toBe(before);
    await vi.advanceTimersByTimeAsync(1_000);
    await settleFake();
    expect(sessionRequests(harness)).toBe(before + 2);
    expect(cardText(harness)).toBe('Check your connection. Retrying in 20 s.');
  });

  it('restarts at once with "Retry now"', async () => {
    const harness = await bootAuth('?ui=console', down(500));
    const before = sessionRequests(harness);
    harness.root.getElementById('auth-retry')!.click();
    await settle();
    expect(sessionRequests(harness)).toBe(before + 2);
    expect(heading(harness)).toBe("›can't reach testosaurus");
  });

  it('shows a fresh card when the retry fails with a network error, without an unhandled rejection', async () => {
    const unhandled: unknown[] = [];
    const listener = (reason: unknown): void => {
      unhandled.push(reason);
    };
    const node = (globalThis as unknown as { process: { on(event: string, fn: (reason: unknown) => void): void; off(event: string, fn: (reason: unknown) => void): void } }).process;
    node.on('unhandledRejection', listener);
    const harness = await bootAuth('?ui=console', offline());
    const before = sessionRequests(harness);
    harness.root.getElementById('auth-retry')!.click();
    await settle();
    await settle();
    node.off('unhandledRejection', listener);
    expect(unhandled).toEqual([]);
    expect(sessionRequests(harness)).toBeGreaterThan(before);
    expect(heading(harness)).toBe("›can't reach testosaurus");
    expect(cardText(harness)).toBe('Check your connection. Retrying in 20 s.');
    expect(harness.root.getElementById('auth-retry')?.hasAttribute('disabled')).toBe(false);
  });

  it('recovers into sign in when the API is back at the retry', async () => {
    const fixture = down(503);
    const harness = await bootAuth('?ui=console', fixture);
    fixture.route = undefined;
    harness.root.getElementById('auth-retry')!.click();
    await settle();
    expect(heading(harness)).toBe('›sign in');
    expect(harness.root.getElementById('auth-retry')).toBeNull();
  });

  it('retries on Enter when the focus is not on a control', async () => {
    const harness = await bootAuth('?ui=console', down(503));
    const before = sessionRequests(harness);
    harness.root.querySelector('h1')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(sessionRequests(harness)).toBe(before + 2);
  });

  it('pauses while the tab is hidden and restarts only once it is visible again', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const harness = await bootAuth('?ui=console', down(503), { fake: true });
    const before = sessionRequests(harness);
    visibility = 'hidden';
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sessionRequests(harness)).toBe(before);
    expect(cardText(harness)).toBe('Check your connection. Retrying in 20 s.');
    visibility = 'visible';
    await vi.advanceTimersByTimeAsync(20_000);
    await settleFake();
    expect(sessionRequests(harness)).toBe(before + 2);
  });

  it('stops every timer when the front door ends', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const fixture = down(503);
    const harness = await bootAuth('?ui=console', fixture, { fake: true });
    await vi.advanceTimersByTimeAsync(5_000);
    fixture.route = undefined;
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: true });
    window.dispatchEvent(event);
    await settleFake();
    expect(heading(harness)).toBe('›sign in');
    const settled = sessionRequests(harness);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sessionRequests(harness)).toBe(settled);
  });
});

describe('"can\'t reach testosaurus": the card on its own', () => {
  let canvasModule: typeof import('./console-canvas');
  let unreachable: typeof import('./console-auth-unreachable');

  beforeAll(async () => {
    document.getElementById('root')?.remove();
    document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
    canvasModule = await import('./console-canvas');
    unreachable = await import('./console-auth-unreachable');
  });

  function hostWith(): { host: ConsoleAuthHost; controller: AbortController; restart: ReturnType<typeof vi.fn>; canvas: Canvas } {
    const controller = new AbortController();
    const restart = vi.fn();
    const host: ConsoleAuthHost = { signal: controller.signal, isLive: () => !controller.signal.aborted, fail: vi.fn(), restart };
    const canvas = canvasModule.buildCanvas({ ink: 'auth' });
    document.body.append(canvas.element);
    return { host, controller, restart, canvas };
  }

  it('stops counting when the front door is no longer live, without restarting', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const { host, restart, canvas } = hostWith();
    let live = true;
    host.isLive = () => live;
    unreachable.renderUnreachable(host, canvas);
    const body = (): string => text(canvas.element.querySelector('#auth-unreachable-body'));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(body()).toBe('Check your connection. Retrying in 17 s.');
    live = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(body()).toBe('Check your connection. Retrying in 17 s.');
    expect(restart).not.toHaveBeenCalled();
    canvas.destroy();
  });

  it('restarts once at zero and stays quiet until the next screen replaces it', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const { host, restart, canvas, controller } = hostWith();
    unreachable.renderUnreachable(host, canvas);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(restart).toHaveBeenCalledTimes(1);
    expect(text(canvas.element.querySelector('#auth-unreachable-body'))).toBe('Trying again…');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(restart).toHaveBeenCalledTimes(1);
    controller.abort();
    canvas.destroy();
  });

  it('asks for one restart per click even when it is clicked twice', () => {
    const { host, restart, canvas } = hostWith();
    unreachable.renderUnreachable(host, canvas);
    const button = canvas.element.querySelector<HTMLButtonElement>('#auth-retry')!;
    button.click();
    button.click();
    expect(restart).toHaveBeenCalledTimes(1);
    canvas.destroy();
  });

  it('allows the signed-in restart once per page load', () => {
    expect(unreachable.allowSignedInRestart()).toBe(true);
    expect(unreachable.allowSignedInRestart()).toBe(false);
  });
});
