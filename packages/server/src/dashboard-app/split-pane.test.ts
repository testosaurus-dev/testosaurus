// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaneProvider, PaneSlots, SplitPane } from './split-pane';

type PaneModule = typeof import('./split-pane');

let pane: PaneModule;
let host: ShadowRoot;
let layout: HTMLElement;
let splitPane: SplitPane;
let onRequestClose: ReturnType<typeof vi.fn>;
let outside: HTMLButtonElement;

interface Call {
  id: string;
  slots: PaneSlots;
  signal: AbortSignal;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

let calls: Call[];
let provider: PaneProvider;

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  pane = await import('./split-pane');
  host = root.shadowRoot!;
});

beforeEach(() => {
  vi.useFakeTimers();
  host.replaceChildren();
  layout = document.createElement('div');
  outside = document.createElement('button');
  host.append(layout, outside);
  calls = [];
  onRequestClose = vi.fn();
  provider = {
    label: (id) => `T-${id.toUpperCase()}`,
    render: (id, slots, signal) => new Promise<void>((resolve, reject) => {
      calls.push({ id, slots, signal, resolve, reject });
    })
  };
  splitPane = pane.createSplitPane(provider, {
    layout,
    position: (id) => (id === 'none' ? null : { index: 0, total: 8 }),
    onRequestClose
  });
  layout.append(splitPane.element);
});

afterEach(() => {
  splitPane.destroy();
  host.replaceChildren();
  vi.useRealTimers();
});

describe('open', () => {
  it('starts hidden and unhides with its labels, flag and header', () => {
    expect(splitPane.element.tagName).toBe('ASIDE');
    expect(splitPane.element.classList.contains('cx-pane')).toBe(true);
    expect(splitPane.element.hidden).toBe(true);
    expect(splitPane.isOpen()).toBe(false);
    splitPane.open('a');
    expect(splitPane.element.hidden).toBe(false);
    expect(splitPane.isOpen()).toBe(true);
    expect(splitPane.currentId()).toBe('a');
    expect(splitPane.element.getAttribute('aria-label')).toBe('Issue T-A');
    expect(layout.dataset.paneOpen).toBe('true');
    const bar = splitPane.element.querySelector('.cx-pane-bar')!;
    expect(bar.querySelector('.cx-pane-id')!.textContent).toBe('T-A');
    expect(bar.querySelector('.cx-pane-pos')!.textContent).toBe('1 of 8');
    const keys = bar.querySelector('.cx-pane-keys')!;
    expect(Array.from(keys.querySelectorAll('kbd')).map((cap) => cap.textContent)).toEqual(['K', 'J']);
    expect(keys.textContent).toContain('move');
    const close = bar.querySelector('.cx-pane-close')!;
    expect(close.getAttribute('aria-keyshortcuts')).toBe('Escape');
    expect(close.getAttribute('aria-label')).toBe('close');
    expect(close.querySelector('kbd')!.textContent).toBe('esc');
    expect(close.textContent).toContain('close');
  });

  it('leaves out the position when there is none', () => {
    splitPane.open('none');
    expect(splitPane.element.querySelector('.cx-pane-pos')).toBeNull();
  });

  it('focuses the heading, which already holds the label', () => {
    splitPane.open('a');
    const heading = splitPane.element.querySelector('h2.cx-pane-heading')!;
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(heading.textContent).toBe('T-A');
    expect(host.activeElement).toBe(heading);
  });

  it('calls render with the four slots and a signal', () => {
    splitPane.open('a');
    expect(calls).toHaveLength(1);
    const { slots, signal } = calls[0];
    expect(slots.header).toBe(splitPane.element.querySelector('.cx-pane-bar'));
    expect(slots.heading).toBe(splitPane.element.querySelector('.cx-pane-heading'));
    expect(slots.body).toBe(splitPane.element.querySelector('.cx-pane-body'));
    expect(slots.footer).toBe(splitPane.element.querySelector('.cx-pane-footer'));
    expect(signal.aborted).toBe(false);
    expect(splitPane.element.querySelector('.cx-pane-scroll')!.contains(slots.body)).toBe(true);
  });
});

describe('rendering state', () => {
  it('marks the pane busy, shows the skeleton only after 300ms and the body once settled', async () => {
    splitPane.open('a');
    const body = splitPane.element.querySelector<HTMLElement>('.cx-pane-body')!;
    const loading = splitPane.element.querySelector('.cx-pane-loading')!;
    expect(splitPane.element.getAttribute('aria-busy')).toBe('true');
    expect(body.hidden).toBe(true);
    vi.advanceTimersByTime(299);
    expect(loading.querySelector('.skel-pane')).toBeNull();
    vi.advanceTimersByTime(1);
    expect(loading.querySelector('.skel-pane')).not.toBeNull();
    calls[0].resolve();
    await settle();
    expect(loading.children).toHaveLength(0);
    expect(body.hidden).toBe(false);
    expect(splitPane.element.hasAttribute('aria-busy')).toBe(false);
  });

  it('never shows the skeleton for a render that settles quickly', async () => {
    splitPane.open('a');
    calls[0].resolve();
    await settle();
    vi.advanceTimersByTime(1000);
    expect(splitPane.element.querySelector('.skel-pane')).toBeNull();
  });

  it('shows the retry block for a rejected render and renders again on retry', async () => {
    splitPane.open('a');
    calls[0].reject(new Error('down'));
    await settle();
    const loading = splitPane.element.querySelector('.cx-pane-loading')!;
    expect(loading.querySelector('.load-error-text')!.textContent!.trim()).toBe("Couldn't load T-A.");
    expect(splitPane.element.hasAttribute('aria-busy')).toBe(false);
    loading.querySelector<HTMLElement>('.load-error-retry')!.click();
    expect(calls).toHaveLength(2);
    expect(calls[1].id).toBe('a');
    calls[1].resolve();
    await settle();
    expect(splitPane.element.querySelector<HTMLElement>('.cx-pane-body')!.hidden).toBe(false);
    expect(splitPane.element.querySelector('.load-error')).toBeNull();
  });

  it('accepts a synchronous provider and a synchronous throw', async () => {
    const syncPane = pane.createSplitPane({ label: (id) => id, render: (_id, slots) => { slots.body.textContent = 'ready'; } }, { layout, position: () => null, onRequestClose });
    layout.append(syncPane.element);
    syncPane.open('z');
    await settle();
    expect(syncPane.element.querySelector('.cx-pane-body')!.textContent).toBe('ready');
    const failing = pane.createSplitPane({ label: (id) => id, render: () => { throw new Error('boom'); } }, { layout, position: () => null, onRequestClose });
    layout.append(failing.element);
    failing.open('y');
    await settle();
    expect(failing.element.querySelector('.load-error')).not.toBeNull();
  });

  it('ignores a render that settles after it was aborted', async () => {
    splitPane.open('a');
    splitPane.open('b');
    expect(calls[0].signal.aborted).toBe(true);
    calls[0].reject(new Error('stale'));
    await settle();
    expect(splitPane.element.querySelector('.load-error')).toBeNull();
    expect(splitPane.element.getAttribute('aria-label')).toBe('Issue T-B');
  });
});

describe('follow', () => {
  it('re-renders after 150ms, keeps focus where it was and aborts the previous signal', async () => {
    splitPane.open('a');
    calls[0].resolve();
    await settle();
    outside.focus();
    splitPane.follow('b');
    vi.advanceTimersByTime(149);
    expect(calls).toHaveLength(1);
    expect(calls[0].signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].id).toBe('b');
    expect(calls[0].signal.aborted).toBe(true);
    expect(splitPane.currentId()).toBe('b');
    expect(splitPane.element.getAttribute('aria-label')).toBe('Issue T-B');
    expect(host.activeElement).toBe(outside);
  });

  it('debounces quick follows into one render of the last id', () => {
    splitPane.open('a');
    splitPane.follow('b');
    vi.advanceTimersByTime(100);
    splitPane.follow('c');
    vi.advanceTimersByTime(149);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].id).toBe('c');
  });

  it('honours followDelayMs and does nothing while closed', () => {
    const quick = pane.createSplitPane(provider, { layout, position: () => null, onRequestClose, followDelayMs: 20 });
    layout.append(quick.element);
    quick.follow('x');
    vi.advanceTimersByTime(1000);
    expect(calls).toHaveLength(0);
    quick.open('a');
    quick.follow('b');
    vi.advanceTimersByTime(20);
    expect(calls.map((call) => call.id)).toEqual(['a', 'b']);
  });
});

describe('closing', () => {
  it('asks the caller to close from the close button', () => {
    splitPane.open('a');
    splitPane.element.querySelector<HTMLElement>('.cx-pane-close')!.click();
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(splitPane.isOpen()).toBe(true);
  });

  it('hides, clears the flag, aborts the render and cancels a pending follow', () => {
    splitPane.open('a');
    splitPane.follow('b');
    splitPane.close();
    expect(splitPane.element.hidden).toBe(true);
    expect(splitPane.isOpen()).toBe(false);
    expect(splitPane.currentId()).toBeNull();
    expect('paneOpen' in layout.dataset).toBe(false);
    expect(calls[0].signal.aborted).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(calls).toHaveLength(1);
  });

  it('removes its element on destroy', () => {
    splitPane.open('a');
    splitPane.destroy();
    expect(splitPane.element.isConnected).toBe(false);
  });
});

describe('constants', () => {
  it('exports its constants', () => {
    expect(pane.PANE_MIN_WIDTH).toBe(1024);
    expect(pane.PANE_FOLLOW_MS).toBe(150);
  });
});
