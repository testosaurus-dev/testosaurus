import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mutationListeners } from 'happy-dom/lib/PropertySymbol.js';
import type { InitOptions } from './init';

vi.mock('./screenshot', () => ({ captureScreenshot: vi.fn().mockResolvedValue(null) }));
vi.mock('./replay', () => ({
  startReplay: vi.fn(),
  stopReplay: vi.fn(),
  clearReplay: vi.fn(),
  getReplayEvents: vi.fn(() => []),
  getReplayBlob: vi.fn(() => null)
}));

const RUNTIME_KEY = Symbol.for('testosaurus.runtime');
const CONSOLE_KEY = Symbol.for('testosaurus.console');
const OPTIONS: InitOptions = { endpoint: 'https://w.test', apiKey: 'pk' };

let unmountLoaded: (() => void) | null = null;

interface HappyDomMutationListener {
  callback: WeakRef<object>;
}

const pinnedObserverCallbacks = new Set<object>();

function pinMutationObservers(): void {
  const observe = MutationObserver.prototype.observe;
  vi.spyOn(MutationObserver.prototype, 'observe').mockImplementation(function (this: MutationObserver, target: Node, options?: MutationObserverInit) {
    observe.call(this, target, options);
    const listeners = (target as unknown as Record<symbol, HappyDomMutationListener[] | undefined>)[mutationListeners] ?? [];
    for (const listener of listeners) {
      const callback = listener.callback.deref();
      if (callback) pinnedObserverCallbacks.add(callback);
    }
  });
}

async function loadSdk() {
  const sdk = await import('./index');
  const ui = await import('./ui');
  const consoleRing = await import('./consoleRing');
  unmountLoaded = ui.unmountWidget;
  return { ...sdk, consoleRing };
}

function consoleStore(): { entries: unknown[] } {
  return (globalThis as unknown as Record<symbol, { entries: unknown[] }>)[CONSOLE_KEY];
}

function widgetHosts(): Element[] {
  return Array.from(document.querySelectorAll('testosaurus-widget'));
}

function rootHost(): HTMLElement {
  return document.getElementById('testosaurus-root')!;
}

function panelHidden(): boolean {
  return (rootHost().shadowRoot!.querySelector('#panel') as HTMLElement).hidden;
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function simulateHeadScript(): () => void {
  const body = document.body;
  body.remove();
  Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' });
  return () => {
    delete (document as unknown as Record<string, unknown>).readyState;
    document.documentElement.appendChild(body);
    document.dispatchEvent(new Event('DOMContentLoaded'));
  };
}

describe('widget mount lifecycle', () => {
  beforeAll(async () => {
    (await import('./consoleRing')).installConsoleCapture();
  });

  beforeEach(() => {
    unmountLoaded?.();
    unmountLoaded = null;
    delete (globalThis as unknown as Record<symbol, unknown>)[RUNTIME_KEY];
    delete (window as unknown as Record<string, unknown>).Testosaurus;
    localStorage.clear();
    sessionStorage.clear();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    pinMutationObservers();
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/config')) {
        return new Response(JSON.stringify({ mode: 'passive' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'x', ok: true }), { status: 200 });
    }));
  });

  afterEach(() => {
    delete (document as unknown as Record<string, unknown>).readyState;
    if (!document.body) document.documentElement.appendChild(document.createElement('body'));
  });

  it('mounts a testosaurus-widget host as a trailing child of the body', async () => {
    const { init } = await loadSdk();
    await init(OPTIONS);
    const host = rootHost();
    expect(host.localName).toBe('testosaurus-widget');
    expect(host.parentNode).toBe(document.body);
    expect(host.shadowRoot!.querySelector('#fab')).not.toBeNull();
  });

  it.each([
    ['transform', 'translateZ(0)'],
    ['filter', 'blur(0px)'],
    ['perspective', '800px'],
    ['will-change', 'transform'],
    ['contain', 'paint']
  ])('mounts under the document element when the body has %s and would trap the fixed launcher', async (property, value) => {
    document.body.style.setProperty(property, value);
    try {
      const { init } = await loadSdk();
      await init(OPTIONS);
      expect(rootHost().parentNode).toBe(document.documentElement);
    } finally {
      document.body.style.removeProperty(property);
    }
  });

  it('registers the host element so pages that hide undefined custom elements still show it', async () => {
    const { init } = await loadSdk();
    await init(OPTIONS);
    const registered = customElements.get('testosaurus-widget');
    expect(registered).toBeDefined();
    expect(rootHost()).toBeInstanceOf(registered!);
  });

  it('mounts from a second module copy once the host element is already registered', async () => {
    const { init } = await loadSdk();
    await init(OPTIONS);
    const registered = customElements.get('testosaurus-widget');
    unmountLoaded?.();
    delete (globalThis as unknown as Record<symbol, unknown>)[RUNTIME_KEY];
    vi.resetModules();
    const copy = await loadSdk();
    await expect(copy.init(OPTIONS)).resolves.toBeUndefined();
    expect(widgetHosts()).toHaveLength(1);
    expect(customElements.get('testosaurus-widget')).toBe(registered);
  });

  it('mounts when the custom element registry refuses the host tag', async () => {
    vi.spyOn(customElements, 'get').mockReturnValue(undefined);
    vi.spyOn(customElements, 'define').mockImplementation(() => {
      throw new DOMException('registry locked', 'NotSupportedError');
    });
    const { init, open } = await loadSdk();
    await init(OPTIONS);
    expect(widgetHosts()).toHaveLength(1);
    expect(open()).toBe(true);
  });

  it('keeps the widget when the page replaces the body, and open() still works', async () => {
    const { init, open } = await loadSdk();
    await init(OPTIONS);
    const replacement = document.createElement('body');
    document.body.replaceWith(replacement);
    await settle();
    expect(rootHost().parentNode).toBe(replacement);
    expect(open()).toBe(true);
    expect(panelHidden()).toBe(false);
  });

  it('re-attaches the host after the observer tick when the page removes it', async () => {
    const { init, open } = await loadSdk();
    await init(OPTIONS);
    const host = rootHost();
    expect(pinnedObserverCallbacks.size).toBeGreaterThan(0);
    host.remove();
    expect(host.isConnected).toBe(false);
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(document.body);
    });
    expect(open()).toBe(true);
  });

  it('stops re-attaching and warns once when the page keeps removing the widget', async () => {
    const warn = vi.spyOn(console, 'warn');
    const { init, open } = await loadSdk();
    await init(OPTIONS);
    const host = rootHost();
    let removals = 0;
    const remover = new MutationObserver(() => {
      if (host.isConnected && removals < 500) {
        removals += 1;
        host.remove();
      }
    });
    remover.observe(document, { childList: true, subtree: true });
    const giveUps = (): unknown[] => warn.mock.calls.filter((call) => call[0] === '[testosaurus] widget was removed by the page; not re-attaching');
    host.remove();
    removals += 1;
    try {
      await vi.waitFor(() => {
        expect(giveUps()).toHaveLength(1);
      });
      await settle();
      await settle();
      expect(removals).toBeLessThan(20);
      expect(host.isConnected).toBe(false);
      expect(giveUps()).toHaveLength(1);
    } finally {
      remover.disconnect();
    }
    expect(open()).toBe(true);
    expect(host.isConnected).toBe(true);
    host.remove();
    await vi.waitFor(() => {
      expect(host.isConnected).toBe(true);
    });
  });

  it('re-attaches the host to a replacement document element', async () => {
    const { init, open } = await loadSdk();
    await init(OPTIONS);
    const host = rootHost();
    const original = document.documentElement;
    const replacement = document.createElement('html');
    const replacementBody = document.createElement('body');
    replacement.append(document.createElement('head'), replacementBody);
    document.replaceChild(replacement, original);
    try {
      await vi.waitFor(() => {
        expect(host.parentNode).toBe(replacementBody);
      });
      expect(open()).toBe(true);
    } finally {
      unmountLoaded?.();
      document.replaceChild(original, replacement);
    }
  });

  it.each([
    ['turbo:load', () => document],
    ['astro:after-swap', () => document],
    ['htmx:afterSettle', () => document.body]
  ])('re-attaches the host on %s', async (eventName, target) => {
    const { init } = await loadSdk();
    await init(OPTIONS);
    const host = rootHost();
    host.remove();
    target().dispatchEvent(new Event(eventName, { bubbles: true }));
    expect(host.isConnected).toBe(true);
  });

  it('re-attaches a removed host when init runs again', async () => {
    const { init } = await loadSdk();
    await init(OPTIONS);
    const host = rootHost();
    host.remove();
    const again = init(OPTIONS);
    expect(host.isConnected).toBe(true);
    await again;
    expect(widgetHosts()).toHaveLength(1);
  });

  it('waits for DOMContentLoaded when init runs from a head script before the body exists', async () => {
    const finishParsing = simulateHeadScript();
    const { init } = await loadSdk();
    let settled = false;
    const pending = init(OPTIONS).then(() => {
      settled = true;
    });
    await settle();
    await settle();
    expect(document.body).toBeNull();
    expect(widgetHosts()).toHaveLength(0);
    expect(settled).toBe(false);
    finishParsing();
    await expect(pending).resolves.toBeUndefined();
    expect(rootHost().parentNode).toBe(document.body);
  });

  it('mounts a queued init from a head script without a rejection', async () => {
    const warn = vi.spyOn(console, 'warn');
    (window as unknown as { Testosaurus: { q: unknown[] } }).Testosaurus = { q: [OPTIONS] };
    const finishParsing = simulateHeadScript();
    await loadSdk();
    await settle();
    expect(widgetHosts()).toHaveLength(0);
    finishParsing();
    await vi.waitFor(() => {
      expect(widgetHosts()).toHaveLength(1);
    });
    expect(warn).not.toHaveBeenCalledWith('[testosaurus] init failed', expect.anything());
  });

  it('warns when a queued init fails instead of leaving an unhandled rejection', async () => {
    const warn = vi.spyOn(console, 'warn');
    vi.spyOn(Element.prototype, 'attachShadow').mockImplementationOnce(() => {
      throw new Error('shadow blocked');
    });
    (window as unknown as { Testosaurus: { q: unknown[] } }).Testosaurus = { q: [OPTIONS] };
    await loadSdk();
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith('[testosaurus] init failed', expect.objectContaining({ message: 'shadow blocked' }));
    });
    expect(widgetHosts()).toHaveLength(0);
  });

  it('clears the guard when mounting fails so a later init can mount', async () => {
    vi.spyOn(Element.prototype, 'attachShadow').mockImplementationOnce(() => {
      throw new Error('shadow blocked');
    });
    const { init, open } = await loadSdk();
    await expect(init(OPTIONS)).rejects.toThrow('shadow blocked');
    expect(widgetHosts()).toHaveLength(0);
    expect(open()).toBe(false);
    await init(OPTIONS);
    expect(widgetHosts()).toHaveLength(1);
    expect(open()).toBe(true);
  });

  it('clears the guard when setup fails before mounting so a later init can mount', async () => {
    const finishParsing = simulateHeadScript();
    vi.spyOn(document, 'addEventListener').mockImplementationOnce(() => {
      throw new Error('listener blocked');
    });
    const { init, open } = await loadSdk();
    await expect(init(OPTIONS)).rejects.toThrow('listener blocked');
    expect(open()).toBe(false);
    const retry = init(OPTIONS);
    finishParsing();
    await retry;
    expect(widgetHosts()).toHaveLength(1);
    expect(open()).toBe(true);
  });

  it('mounts when the page froze the console and blocks window listeners', async () => {
    const scope = globalThis as unknown as Record<symbol, unknown>;
    const savedStore = scope[CONSOLE_KEY];
    const errorDescriptor = Object.getOwnPropertyDescriptor(console, 'error')!;
    const warnDescriptor = Object.getOwnPropertyDescriptor(console, 'warn')!;
    delete scope[CONSOLE_KEY];
    Object.defineProperty(console, 'error', { ...errorDescriptor, writable: false });
    Object.defineProperty(console, 'warn', { ...warnDescriptor, writable: false });
    const addWindowListener = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'error' || type === 'unhandledrejection') throw new Error('listeners locked');
      addWindowListener(type, listener, options);
    }) as typeof window.addEventListener);
    try {
      const { init, open } = await loadSdk();
      await expect(init(OPTIONS)).resolves.toBeUndefined();
      expect(widgetHosts()).toHaveLength(1);
      expect(open()).toBe(true);
      expect(console.error).toBe(errorDescriptor.value);
    } finally {
      Object.defineProperty(console, 'error', errorDescriptor);
      Object.defineProperty(console, 'warn', warnDescriptor);
      scope[CONSOLE_KEY] = savedStore;
    }
  });

  it('mounts one widget and wraps the console once for two bundle copies', async () => {
    const first = await loadSdk();
    const firstInit = first.init(OPTIONS);
    const wrappedError = console.error;
    vi.resetModules();
    const second = await import('./index');
    await Promise.all([firstInit, second.init(OPTIONS)]);
    expect(widgetHosts()).toHaveLength(1);
    expect(console.error).toBe(wrappedError);
    consoleStore().entries = [];
    console.error('logged once');
    expect(first.consoleRing.getConsoleEntries().filter((entry) => entry.text === 'logged once')).toHaveLength(1);
    expect(second.open()).toBe(true);
    expect(panelHidden()).toBe(false);
  });

  it('warns and mounts nothing when init has no apiKey', async () => {
    const warn = vi.spyOn(console, 'warn');
    const { init } = await loadSdk();
    await init({} as InitOptions);
    expect(warn).toHaveBeenCalledWith('[testosaurus] init requires an apiKey; widget not mounted');
    expect(widgetHosts()).toHaveLength(0);
    await init(OPTIONS);
    expect(widgetHosts()).toHaveLength(1);
  });
});
