// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type SheetModule = typeof import('./console-sheet');

let sheets: SheetModule;
let root: HTMLElement;
let host: ShadowRoot;

function press(target: Element, key: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function button(label: string): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  return node;
}

function paragraph(text: string): HTMLElement {
  return Object.assign(document.createElement('p'), { textContent: text });
}

beforeAll(async () => {
  root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  sheets = await import('./console-sheet');
  host = root.shadowRoot!;
});

beforeEach(() => {
  host.replaceChildren();
});

afterEach(() => {
  host.replaceChildren();
});

describe('openSheet structure', () => {
  it('renders a labelled modal dialog appended to the host', () => {
    const handle = sheets.openSheet({ title: 'Keyboard shortcuts', body: [paragraph('hello')], id: 'demo' });
    expect(handle.overlay.parentNode).toBe(host);
    expect(handle.overlay.classList.contains('cx-sheet-overlay')).toBe(true);
    expect(handle.overlay.getAttribute('role')).toBe('dialog');
    expect(handle.overlay.getAttribute('aria-modal')).toBe('true');
    expect(handle.overlay.getAttribute('tabindex')).toBe('-1');
    expect(handle.overlay.getAttribute('data-variant')).toBe('dialog');
    const title = handle.overlay.querySelector('h2')!;
    expect(title.id).toBe('demo-title');
    expect(title.className).toBe('cx-sheet-title');
    expect(title.textContent).toBe('Keyboard shortcuts');
    expect(handle.overlay.getAttribute('aria-labelledby')).toBe('demo-title');
    expect(handle.panel.classList.contains('cx-sheet')).toBe(true);
    expect(handle.overlay.querySelector('.cx-sheet-body')!.textContent).toBe('hello');
    expect(handle.overlay.querySelector('.cx-sheet-footer')).toBeNull();
    const close = handle.overlay.querySelector('.cx-sheet-close')!;
    expect(close.getAttribute('aria-label')).toBe('Close');
    expect(close.querySelector('span')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('defaults the id to a counter and renders the eyebrow and footer only when given', () => {
    const plain = sheets.openSheet({ title: 'One', body: [] });
    expect(plain.overlay.id).toMatch(/^sheet-\d+$/);
    expect(plain.overlay.querySelector('.ui-eyebrow')).toBeNull();
    plain.close();
    const full = sheets.openSheet({ title: 'Two', body: [], eyebrow: 'status', footer: [paragraph('note')] });
    expect(full.overlay.querySelector('p.ui-eyebrow')!.textContent).toBe('status');
    expect(full.overlay.querySelector('.cx-sheet-footer')!.textContent).toBe('note');
  });

  it('sets the variant and size classes', () => {
    const bottom = sheets.openSheet({ title: 'Status', body: [], variant: 'bottom' });
    expect(bottom.overlay.getAttribute('data-variant')).toBe('bottom');
    expect(bottom.panel.classList.contains('cx-sheet-bottom')).toBe(true);
    expect(bottom.panel.classList.contains('cx-sheet-wide')).toBe(false);
    bottom.close();
    const wide = sheets.openSheet({ title: 'Wide', body: [], size: 'wide' });
    expect(wide.panel.classList.contains('cx-sheet-wide')).toBe(true);
    expect(wide.panel.classList.contains('cx-sheet-bottom')).toBe(false);
  });
});

describe('focus', () => {
  it('lands on the first body control', () => {
    const first = button('first');
    sheets.openSheet({ title: 'T', body: [paragraph('x'), first, button('second')] });
    expect(host.activeElement).toBe(first);
  });

  it('lands on the close button when the body has no control', () => {
    const handle = sheets.openSheet({ title: 'T', body: [paragraph('x')] });
    expect(host.activeElement).toBe(handle.overlay.querySelector('.cx-sheet-close'));
  });

  it('wraps Tab and Shift+Tab inside the panel', () => {
    const first = button('first');
    const last = button('last');
    const handle = sheets.openSheet({ title: 'T', body: [first, last] });
    const close = handle.overlay.querySelector<HTMLElement>('.cx-sheet-close')!;
    last.focus();
    expect(press(last, 'Tab').defaultPrevented).toBe(true);
    expect(host.activeElement).toBe(close);
    close.focus();
    expect(press(close, 'Tab', true).defaultPrevented).toBe(true);
    expect(host.activeElement).toBe(last);
    first.focus();
    expect(press(first, 'Tab').defaultPrevented).toBe(false);
  });
});

describe('closing', () => {
  it('closes on Escape and stops the event', () => {
    const onClose = vi.fn();
    const handle = sheets.openSheet({ title: 'T', body: [button('a')], onClose });
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    const stop = vi.spyOn(event, 'stopPropagation');
    host.activeElement!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(stop).toHaveBeenCalled();
    expect(handle.overlay.isConnected).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on an overlay click but not on a panel click', () => {
    const handle = sheets.openSheet({ title: 'T', body: [] });
    handle.panel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(handle.overlay.isConnected).toBe(true);
    handle.overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(handle.overlay.isConnected).toBe(false);
  });

  it('closes from the close button', () => {
    const handle = sheets.openSheet({ title: 'T', body: [] });
    handle.overlay.querySelector<HTMLElement>('.cx-sheet-close')!.click();
    expect(handle.overlay.isConnected).toBe(false);
  });

  it('calls onClose once even when close runs twice', () => {
    const onClose = vi.fn();
    const handle = sheets.openSheet({ title: 'T', body: [], onClose });
    handle.close();
    handle.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the opener when it is still connected', () => {
    const opener = button('open');
    host.append(opener);
    opener.focus();
    const handle = sheets.openSheet({ title: 'T', body: [button('a')] });
    expect(host.activeElement).not.toBe(opener);
    handle.close();
    expect(host.activeElement).toBe(opener);
  });

  it('prefers an explicit opener and ignores one that left the page', () => {
    const explicit = button('explicit');
    const gone = button('gone');
    host.append(explicit);
    sheets.openSheet({ title: 'T', body: [], opener: explicit }).close();
    expect(host.activeElement).toBe(explicit);
    explicit.blur();
    const handle = sheets.openSheet({ title: 'T', body: [], opener: gone });
    expect(() => handle.close()).not.toThrow();
    expect(host.activeElement).not.toBe(gone);
  });
});

describe('inert background', () => {
  function fixtures(): { app: HTMLElement; toasts: HTMLElement; announcer: HTMLElement; silent: HTMLElement } {
    const make = (id: string): HTMLElement => Object.assign(document.createElement('div'), { id });
    const app = make('app');
    const toasts = make('cx-toasts');
    const announcer = make('announcer');
    const silent = make('already-inert');
    silent.setAttribute('inert', '');
    host.append(app, toasts, announcer, silent);
    return { app, toasts, announcer, silent };
  }

  it('silences siblings except the live regions and restores them on close', () => {
    const { app, toasts, announcer } = fixtures();
    const handle = sheets.openSheet({ title: 'T', body: [] });
    expect(app.hasAttribute('inert')).toBe(true);
    expect(toasts.hasAttribute('inert')).toBe(false);
    expect(announcer.hasAttribute('inert')).toBe(false);
    expect(handle.overlay.hasAttribute('inert')).toBe(false);
    handle.close();
    expect(app.hasAttribute('inert')).toBe(false);
  });

  it('leaves an already inert sibling inert after close', () => {
    const { silent } = fixtures();
    sheets.openSheet({ title: 'T', body: [] }).close();
    expect(silent.hasAttribute('inert')).toBe(true);
  });
});
