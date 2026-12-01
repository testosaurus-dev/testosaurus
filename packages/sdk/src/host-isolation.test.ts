import { beforeEach, describe, expect, it, vi } from 'vitest';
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
const OPTIONS: InitOptions = { endpoint: 'https://w.test', apiKey: 'pk' };
const KEY_EVENTS = ['keydown', 'keypress', 'keyup'] as const;
const FOCUS_EVENTS = ['focusin', 'focusout'] as const;
const DISMISS_EVENTS = ['pointerdown', 'mousedown', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend'] as const;
const RELEASE_EVENTS = ['pointerup', 'mouseup'] as const;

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

async function mountWidget(): Promise<{ host: HTMLElement; shadow: ShadowRoot }> {
  const { init } = await import('./init');
  unmountLoaded = (await import('./ui')).unmountWidget;
  await init(OPTIONS);
  const host = document.getElementById('testosaurus-root')!;
  return { host, shadow: host.shadowRoot! };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

function recordPageEvents(types: readonly string[]): { seen: string[]; stop: () => void } {
  const seen: string[] = [];
  const listener = (event: Event): void => {
    seen.push(`${event.currentTarget === window ? 'window' : 'document'}:${event.type}:${(event as KeyboardEvent).key ?? ''}`);
  };
  for (const type of types) {
    document.addEventListener(type, listener);
    window.addEventListener(type, listener);
  }
  return {
    seen,
    stop: () => {
      for (const type of types) {
        document.removeEventListener(type, listener);
        window.removeEventListener(type, listener);
      }
    }
  };
}

function emulateModalDialogs(): void {
  const modal = new WeakSet<Element>();
  const showModal = HTMLDialogElement.prototype.showModal;
  const close = HTMLDialogElement.prototype.close;
  const matches = Element.prototype.matches;
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    modal.add(this);
    showModal.call(this);
  });
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement, value?: string) {
    modal.delete(this);
    close.call(this, value);
  });
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    if (selector === ':modal') return modal.has(this) && this.hasAttribute('open');
    return matches.call(this, selector);
  });
}

function enforceTrustedTypes(): () => void {
  const prototypes = [ShadowRoot.prototype, Element.prototype];
  const originals = prototypes.map((proto) => Object.getOwnPropertyDescriptor(proto, 'innerHTML')!);
  prototypes.forEach((proto, index) => {
    const original = originals[index];
    Object.defineProperty(proto, 'innerHTML', {
      configurable: true,
      get: original.get,
      set(this: Element, value: unknown) {
        if (typeof value === 'string') throw new TypeError("This document requires 'TrustedHTML' assignment.");
        original.set!.call(this, String(value));
      }
    });
  });
  return () => {
    prototypes.forEach((proto, index) => Object.defineProperty(proto, 'innerHTML', originals[index]));
  };
}

function stubTrustedTypes(): { createPolicy: ReturnType<typeof vi.fn>; createHTML: ReturnType<typeof vi.fn> } {
  const createHTML = vi.fn((html: string) => ({ toString: () => html }));
  const createPolicy = vi.fn((_name: string, rules: { createHTML: (input: string) => string }) => ({
    createHTML: (input: string) => createHTML(rules.createHTML(input))
  }));
  vi.stubGlobal('trustedTypes', { createPolicy });
  return { createPolicy, createHTML };
}

describe('host page isolation', () => {
  beforeEach(() => {
    unmountLoaded?.();
    unmountLoaded = null;
    delete (globalThis as unknown as Record<symbol, unknown>)[RUNTIME_KEY];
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
        return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'x', ok: true }), { status: 200 });
    }));
  });

  it('keeps keys typed in the widget away from host hotkey listeners while Escape still closes', async () => {
    const { shadow } = await mountWidget();
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const panel = shadow.querySelector('#panel') as HTMLElement;
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    const page = recordPageEvents(KEY_EVENTS);
    try {
      for (const key of ['/', '?', 'j', 'k', 'c']) {
        for (const type of KEY_EVENTS) {
          const event = new KeyboardEvent(type, { key, bubbles: true, composed: true, cancelable: true });
          raw.dispatchEvent(event);
          expect(event.defaultPrevented).toBe(false);
        }
      }
      expect(page.seen).toEqual([]);
      expect(panel.hidden).toBe(false);
      raw.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
      expect(panel.hidden).toBe(true);
      expect(page.seen).toEqual([]);
    } finally {
      page.stop();
    }
  });

  it('keeps focus changes inside the widget away from host focus traps', async () => {
    const { shadow } = await mountWidget();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    const page = recordPageEvents(FOCUS_EVENTS);
    try {
      for (const type of FOCUS_EVENTS) {
        raw.dispatchEvent(new FocusEvent(type, { bubbles: true, composed: true }));
      }
      expect(page.seen).toEqual([]);
    } finally {
      page.stop();
    }
  });

  it('still lets events aimed at the host element itself reach the page', async () => {
    const { host } = await mountWidget();
    const page = recordPageEvents(['keydown', 'focusin']);
    try {
      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
      host.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      expect(page.seen).toContain('document:keydown:j');
      expect(page.seen.some((entry) => entry.startsWith('document:focusin'))).toBe(true);
    } finally {
      page.stop();
    }
  });

  it('moves the host into a modal dialog and back when the dialog closes', async () => {
    emulateModalDialogs();
    const { host, shadow } = await mountWidget();
    const dialog = document.createElement('dialog');
    document.body.appendChild(dialog);
    dialog.showModal();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(dialog);
    });
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
    dialog.close();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(document.body);
    });
  });

  it('keeps pointer and click events from the widget away from a dialog that dismisses on outside clicks', async () => {
    emulateModalDialogs();
    const { host, shadow } = await mountWidget();
    const dialog = document.createElement('dialog');
    document.body.appendChild(dialog);
    const dismissedBy: string[] = [];
    for (const type of DISMISS_EVENTS) {
      dialog.addEventListener(type, (event) => {
        if (event.target !== dialog.firstElementChild) {
          dismissedBy.push(type);
          dialog.close();
        }
      });
    }
    dialog.appendChild(document.createElement('form'));
    dialog.showModal();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(dialog);
    });
    const page = recordPageEvents([...DISMISS_EVENTS, ...RELEASE_EVENTS]);
    const fab = shadow.querySelector('#fab') as HTMLButtonElement;
    try {
      for (const type of DISMISS_EVENTS) {
        const event = new Event(type, { bubbles: true, composed: true, cancelable: true });
        fab.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      for (const type of RELEASE_EVENTS) {
        fab.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
      }
      expect(dismissedBy).toEqual([]);
      expect(dialog.open).toBe(true);
      expect(host.parentNode).toBe(dialog);
      expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
      expect(page.seen.map((entry) => entry.split(':')[1])).toEqual(expect.arrayContaining([...RELEASE_EVENTS]));
      expect(page.seen.every((entry) => (RELEASE_EVENTS as readonly string[]).includes(entry.split(':')[1]))).toBe(true);
    } finally {
      page.stop();
    }
  });

  it('moves the host with moveBefore where the browser keeps iframes alive across moves', async () => {
    emulateModalDialogs();
    const moveBefore = vi.fn(function (this: Element, node: Node, child: Node | null) {
      this.insertBefore(node, child);
    });
    Object.defineProperty(Element.prototype, 'moveBefore', { configurable: true, writable: true, value: moveBefore });
    try {
      const { host } = await mountWidget();
      const dialog = document.createElement('dialog');
      document.body.appendChild(dialog);
      dialog.showModal();
      await vi.waitFor(() => {
        expect(host.parentNode).toBe(dialog);
      });
      expect(moveBefore).toHaveBeenCalledWith(host, null);
      expect(moveBefore.mock.contexts).toContain(dialog);
      dialog.close();
      await vi.waitFor(() => {
        expect(host.parentNode).toBe(document.body);
      });
      expect(moveBefore.mock.contexts).toContain(document.body);
    } finally {
      delete (Element.prototype as unknown as Record<string, unknown>).moveBefore;
    }
  });

  it('follows the most recently opened of stacked modal dialogs', async () => {
    emulateModalDialogs();
    const { host } = await mountWidget();
    const settings = document.createElement('dialog');
    const confirm = document.createElement('dialog');
    document.body.append(confirm, settings);
    settings.showModal();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(settings);
    });
    confirm.showModal();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(confirm);
    });
    confirm.close();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(settings);
    });
    settings.close();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(document.body);
    });
  });

  it('returns to the page when an open modal dialog is removed', async () => {
    emulateModalDialogs();
    const { host } = await mountWidget();
    const dialog = document.createElement('dialog');
    document.body.appendChild(dialog);
    dialog.showModal();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(dialog);
    });
    dialog.remove();
    await vi.waitFor(() => {
      expect(host.parentNode).toBe(document.body);
    });
  });

  it('stays in place for a non-modal dialog', async () => {
    emulateModalDialogs();
    const { host } = await mountWidget();
    const dialog = document.createElement('dialog');
    document.body.appendChild(dialog);
    dialog.show();
    await settle();
    expect(host.parentNode).toBe(document.body);
  });

  it('mounts under an enforced Trusted Types policy through a testosaurus policy', async () => {
    const { createPolicy, createHTML } = stubTrustedTypes();
    const restoreSinks = enforceTrustedTypes();
    try {
      const { shadow } = await mountWidget();
      expect(createPolicy).toHaveBeenCalledTimes(1);
      expect(createPolicy).toHaveBeenCalledWith('testosaurus', expect.any(Object));
      expect(createHTML).toHaveBeenCalledWith(expect.stringContaining('id="root"'));
      expect(shadow.querySelector('#fab')).not.toBeNull();
      expect(createPolicy).toHaveBeenCalledTimes(1);
    } finally {
      restoreSinks();
    }
  });

  it('falls back to plain markup when no policy can be created', async () => {
    vi.stubGlobal('trustedTypes', {
      createPolicy: vi.fn(() => {
        throw new TypeError('Policy "testosaurus" disallowed.');
      })
    });
    const { shadow } = await mountWidget();
    expect(shadow.querySelector('#fab')).not.toBeNull();
  });
});
