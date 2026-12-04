// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReportProblem, loadSdkScript } from './console-report-problem';
import type { TestosaurusSdk } from './console-report-problem';

const KEY = 'pk_test-dashboard-widget';

interface FakeSdk extends TestosaurusSdk {
  init: ReturnType<typeof vi.fn<TestosaurusSdk['init']>>;
  open: ReturnType<typeof vi.fn<TestosaurusSdk['open']>>;
}

function fakeSdk(options: { init?: TestosaurusSdk['init']; open?: () => boolean } = {}): FakeSdk {
  const init = vi.fn<TestosaurusSdk['init']>(
    options.init ??
      (async () => {
        const host = document.createElement('testosaurus-widget');
        host.id = 'testosaurus-root';
        document.body.append(host);
      })
  );
  const open = vi.fn<TestosaurusSdk['open']>(options.open ?? (() => true));
  return { init, open };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

const hostEl = (): HTMLElement | null => document.getElementById('testosaurus-root');

function cleanup(): void {
  delete (window as unknown as { Testosaurus?: unknown }).Testosaurus;
  document.getElementById('testosaurus-sdk')?.remove();
  hostEl()?.remove();
}

beforeEach(cleanup);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function make(widget: { apiKey: string } | null | undefined, sdk: FakeSdk | null, extra: { controller?: AbortController; email?: () => string | null | undefined } = {}) {
  const controller = extra.controller ?? new AbortController();
  const reload = vi.fn();
  const onFailure = vi.fn();
  const loadSdk = vi.fn(async () => {
    if (!sdk) throw new Error('load failed');
    return sdk;
  });
  const problem = createReportProblem({ widget: () => widget, email: extra.email, signal: controller.signal, onFailure, loadSdk, reload });
  return { problem, controller, reload, onFailure, loadSdk };
}

describe('createReportProblem', () => {
  it('is available only with a non-empty api key', () => {
    expect(make(null, fakeSdk()).problem.available()).toBe(false);
    expect(make(undefined, fakeSdk()).problem.available()).toBe(false);
    expect(make({ apiKey: '' }, fakeSdk()).problem.available()).toBe(false);
    expect(make({ apiKey: KEY }, fakeSdk()).problem.available()).toBe(true);
  });

  it('passes the signed-in email to init as reporterEmail', async () => {
    const sdk = fakeSdk();
    const { problem } = make({ apiKey: KEY }, sdk, { email: () => 'dev@example.com' });
    await problem.open();
    expect(sdk.init).toHaveBeenCalledWith({ apiKey: KEY, endpoint: window.location.origin, showWelcome: false, reporterEmail: 'dev@example.com' });
  });

  it('does not load anything when not available', async () => {
    const { problem, loadSdk } = make(null, fakeSdk());
    await problem.open();
    expect(loadSdk).not.toHaveBeenCalled();
  });

  it('initialises with the key, then opens, and shows the host', async () => {
    const sdk = fakeSdk();
    const { problem, onFailure } = make({ apiKey: KEY }, sdk);
    await problem.open();
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledWith({ apiKey: KEY, endpoint: window.location.origin, showWelcome: false });
    expect(sdk.open).toHaveBeenCalledTimes(1);
    expect(sdk.init.mock.invocationCallOrder[0]).toBeLessThan(sdk.open.mock.invocationCallOrder[0]);
    expect(hostEl()?.style.display).toBe('');
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('shares one in-flight open and opens again later', async () => {
    const gate = deferred<void>();
    const sdk = fakeSdk({
      init: async () => {
        await gate.promise;
      }
    });
    const { problem, loadSdk } = make({ apiKey: KEY }, sdk);
    const first = problem.open();
    const second = problem.open();
    expect(second).toBe(first);
    gate.resolve();
    await Promise.all([first, second]);
    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.open).toHaveBeenCalledTimes(1);
    await problem.open();
    expect(sdk.open).toHaveBeenCalledTimes(2);
  });

  it('calls onFailure exactly once when the load rejects', async () => {
    const { problem, onFailure } = make({ apiKey: KEY }, null);
    await expect(problem.open()).resolves.toBeUndefined();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('calls onFailure exactly once when init rejects', async () => {
    const sdk = fakeSdk({
      init: async () => {
        throw new Error('init failed');
      }
    });
    const { problem, onFailure } = make({ apiKey: KEY }, sdk);
    await expect(problem.open()).resolves.toBeUndefined();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(sdk.open).not.toHaveBeenCalled();
  });

  it('calls onFailure exactly once when the widget does not open', async () => {
    const sdk = fakeSdk({ open: () => false });
    const { problem, onFailure } = make({ apiKey: KEY }, sdk);
    await expect(problem.open()).resolves.toBeUndefined();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('hides the host and reloads once when the signal aborts after an open', async () => {
    const { problem, controller, reload } = make({ apiKey: KEY }, fakeSdk());
    await problem.open();
    controller.abort();
    await settle();
    expect(hostEl()?.style.display).toBe('none');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the signal aborts on an instance that never opened', async () => {
    const { controller, reload } = make({ apiKey: KEY }, fakeSdk());
    controller.abort();
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('stops after the load when the signal aborts while it is pending', async () => {
    const gate = deferred<TestosaurusSdk>();
    const sdk = fakeSdk();
    const controller = new AbortController();
    const reload = vi.fn();
    const onFailure = vi.fn();
    const problem = createReportProblem({ widget: () => ({ apiKey: KEY }), signal: controller.signal, onFailure, loadSdk: () => gate.promise, reload });
    const pending = problem.open();
    controller.abort();
    gate.resolve(sdk);
    await pending;
    expect(sdk.init).not.toHaveBeenCalled();
    expect(sdk.open).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads at the abort and does not open when the signal aborts while init is pending', async () => {
    const gate = deferred<void>();
    const sdk = fakeSdk({
      init: async () => {
        const host = document.createElement('testosaurus-widget');
        host.id = 'testosaurus-root';
        document.body.append(host);
        await gate.promise;
      }
    });
    const { problem, controller, reload, onFailure } = make({ apiKey: KEY }, sdk);
    const pending = problem.open();
    await settle();
    expect(sdk.init).toHaveBeenCalledTimes(1);
    controller.abort();
    expect(reload).toHaveBeenCalledTimes(1);
    gate.resolve();
    await pending;
    expect(sdk.open).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
    expect(hostEl()?.style.display).toBe('none');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not report a failure when init rejects after the abort', async () => {
    const gate = deferred<void>();
    const sdk = fakeSdk({ init: () => gate.promise });
    const { problem, controller, onFailure } = make({ apiKey: KEY }, sdk);
    const pending = problem.open();
    await settle();
    controller.abort();
    gate.reject(new Error('late'));
    await pending;
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('runs the abort handling at once for a signal that is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const host = document.createElement('testosaurus-widget');
    host.id = 'testosaurus-root';
    document.body.append(host);
    const { problem, reload } = make({ apiKey: KEY }, fakeSdk(), { controller });
    expect(hostEl()?.style.display).toBe('none');
    await problem.open();
    expect(reload).not.toHaveBeenCalled();
  });

  it('shows the host again for a new instance on a fresh signal', async () => {
    const first = make({ apiKey: KEY }, fakeSdk());
    await first.problem.open();
    first.controller.abort();
    expect(hostEl()?.style.display).toBe('none');
    const second = make({ apiKey: KEY }, fakeSdk({ init: async () => undefined }));
    await second.problem.open();
    expect(hostEl()?.style.display).toBe('');
    expect(second.reload).not.toHaveBeenCalled();
  });

  it('reloads the page through location.reload by default', async () => {
    const controller = new AbortController();
    const problem = createReportProblem({ widget: () => ({ apiKey: KEY }), signal: controller.signal, onFailure: vi.fn(), loadSdk: async () => fakeSdk() });
    const spy = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
    await problem.open();
    controller.abort();
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('createReportProblem retire', () => {
  it('hides the host and reloads once when the widget was started, however often it is called', async () => {
    const { problem, reload } = make({ apiKey: KEY }, fakeSdk());
    await problem.open();
    problem.retire();
    problem.retire();
    expect(hostEl()?.style.display).toBe('none');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the widget was never started', () => {
    const { problem, reload } = make({ apiKey: KEY }, fakeSdk());
    problem.retire();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once and does not open when it is called while init is pending', async () => {
    const gate = deferred<void>();
    const sdk = fakeSdk({
      init: async () => {
        const host = document.createElement('testosaurus-widget');
        host.id = 'testosaurus-root';
        document.body.append(host);
        await gate.promise;
      }
    });
    const { problem, reload, onFailure } = make({ apiKey: KEY }, sdk);
    const pending = problem.open();
    await settle();
    expect(sdk.init).toHaveBeenCalledTimes(1);
    problem.retire();
    gate.resolve();
    await pending;
    expect(reload).toHaveBeenCalledTimes(1);
    expect(sdk.open).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('loadSdkScript', () => {
  const scripts = (): HTMLScriptElement[] => Array.from(document.head.querySelectorAll<HTMLScriptElement>('script#testosaurus-sdk'));

  function blockLoading(): Array<{ src: string | null; async: boolean }> {
    const original = document.head.append;
    const appended: Array<{ src: string | null; async: boolean }> = [];
    vi.spyOn(document.head, 'append').mockImplementation((...nodes: Array<Node | string>) => {
      for (const node of nodes) {
        if (!(node instanceof HTMLScriptElement)) continue;
        appended.push({ src: node.getAttribute('src'), async: node.hasAttribute('async') });
        node.removeAttribute('src');
      }
      original.apply(document.head, nodes);
    });
    return appended;
  }

  it('resolves with the global and adds no script when it is present', async () => {
    const appended = blockLoading();
    const sdk = fakeSdk();
    (window as unknown as { Testosaurus: unknown }).Testosaurus = sdk;
    await expect(loadSdkScript()).resolves.toBe(sdk);
    expect(appended).toHaveLength(0);
    expect(scripts()).toHaveLength(0);
  });

  it('adds exactly one async script, also for two calls in a row', async () => {
    const appended = blockLoading();
    const first = loadSdkScript();
    const second = loadSdkScript();
    expect(appended).toHaveLength(1);
    expect(appended[0].src?.endsWith('/testosaurus.latest.js')).toBe(true);
    expect(appended[0].async).toBe(true);
    expect(scripts()).toHaveLength(1);
    const sdk = fakeSdk();
    (window as unknown as { Testosaurus: unknown }).Testosaurus = sdk;
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(first).resolves.toBe(sdk);
    await expect(second).resolves.toBe(sdk);
  });

  it('rejects when the script loads without defining the global', async () => {
    blockLoading();
    const pending = loadSdkScript();
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(pending).rejects.toThrow();
    expect(scripts()).toHaveLength(0);
  });

  it('retries with a new script after a load without the global', async () => {
    const appended = blockLoading();
    const pending = loadSdkScript();
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(pending).rejects.toThrow();
    const retry = loadSdkScript();
    expect(appended).toHaveLength(2);
    const sdk = fakeSdk();
    (window as unknown as { Testosaurus: unknown }).Testosaurus = sdk;
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(retry).resolves.toBe(sdk);
  });

  it('rejects and removes the element on error, and a retry adds a new one', async () => {
    const appended = blockLoading();
    const pending = loadSdkScript();
    scripts()[0].dispatchEvent(new Event('error'));
    await expect(pending).rejects.toThrow();
    expect(scripts()).toHaveLength(0);
    const retry = loadSdkScript();
    expect(appended).toHaveLength(2);
    expect(scripts()).toHaveLength(1);
    const sdk = fakeSdk();
    (window as unknown as { Testosaurus: unknown }).Testosaurus = sdk;
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(retry).resolves.toBe(sdk);
  });
});
