// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModalHandle, ModalOptions } from './modal';

type ModalModule = typeof import('./modal');

let modal: ModalModule;
let root: HTMLElement;
let host: ShadowRoot;
const labels = { close: 'Close', cancel: 'cancel', confirm: 'delete app', actionFailed: 'Something failed.' };

function press(target: Element, key: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function open(overrides: Partial<ModalOptions> = {}): ModalHandle {
  return modal.openModal({
    host,
    title: 'Delete Pocket Recipes?',
    body: [Object.assign(document.createElement('p'), { textContent: 'Removes the app and its reports.' })],
    labels,
    onConfirm: () => {},
    ...overrides
  });
}

function field(name: string): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.name = name;
  return input;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

beforeAll(async () => {
  root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  modal = await import('./modal');
  host = root.shadowRoot!;
});

beforeEach(() => {
  host.replaceChildren();
});

afterEach(() => {
  host.replaceChildren();
});

describe('modal dialog contract', () => {
  it('is a labelled, described, modal dialog', () => {
    const handle = open({ eyebrow: 'delete app' });
    const overlay = handle.overlay;
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    const title = host.getElementById(overlay.getAttribute('aria-labelledby')!)!;
    expect(title.tagName).toBe('H2');
    expect(title.textContent).toBe('Delete Pocket Recipes?');
    const description = host.getElementById(overlay.getAttribute('aria-describedby')!)!;
    expect(description.textContent).toContain('Removes the app and its reports.');
    expect(overlay.querySelector('.mdl-eyebrow')?.textContent).toBe('delete app');
  });

  it('gives each modal its own ids unless the caller names a prefix', () => {
    const first = open();
    const second = open();
    expect(first.overlay.getAttribute('aria-labelledby')).not.toBe(second.overlay.getAttribute('aria-labelledby'));
    const named = open({ idPrefix: 'confirm', overlayId: 'detail', panelClass: 'card' });
    expect(named.overlay.id).toBe('detail');
    expect(named.panel.classList.contains('card')).toBe(true);
    expect(host.querySelector('#confirm-title')?.textContent).toBe('Delete Pocket Recipes?');
    expect(host.querySelector('#confirm-ok')).toBe(named.confirmButton);
    expect(host.querySelector('#confirm-cancel')).toBe(named.cancelButton);
    expect(host.querySelector('#confirm-error')?.getAttribute('role')).toBe('alert');
  });

  it('is 520 wide for confirms and 720 wide for forms', () => {
    expect(open().panel.classList.contains('mdl-confirm')).toBe(true);
    expect(open({ size: 'form' }).panel.classList.contains('mdl-form')).toBe(true);
  });

  it('omits the eyebrow when the caller gives none and shows the art slot when it does', () => {
    const plain = open();
    expect(plain.overlay.querySelector('.mdl-eyebrow')).toBeNull();
    expect(plain.overlay.querySelector('.mdl-art')).toBeNull();
    const art = document.createElement('img');
    art.className = 'testo';
    const withArt = open({ art });
    expect(withArt.overlay.querySelector('.mdl-art > img.testo')).toBe(art);
    expect(withArt.overlay.querySelector('.mdl-body')!.firstElementChild!.classList.contains('mdl-art')).toBe(true);
  });

  it('has a named close button and a cancel button with an esc hint that is not read twice', () => {
    const handle = open();
    const close = handle.overlay.querySelector('.mdl-close') as HTMLButtonElement;
    expect(close.getAttribute('aria-label')).toBe('Close');
    expect(close.textContent).toBe('×');
    expect(handle.cancelButton.textContent).toBe('cancelesc');
    expect(handle.cancelButton.getAttribute('aria-keyshortcuts')).toBe('Escape');
    const hint = handle.cancelButton.querySelector('.mdl-hint')!;
    expect(hint.getAttribute('aria-hidden')).toBe('true');
    expect(hint.textContent).toBe('esc');
  });

  it('puts cancel before the confirm, and the confirm names the action', () => {
    const handle = open();
    const buttons = Array.from(handle.overlay.querySelectorAll('.mdl-footer button'));
    expect(buttons).toEqual([handle.cancelButton, handle.confirmButton]);
    expect(handle.confirmButton.textContent).toBe('delete app');
  });

  it('is solid danger only when the caller says the action is irreversible', () => {
    expect(open({ tone: 'danger' }).confirmButton.classList.contains('mdl-btn-danger')).toBe(true);
    const neutral = open();
    expect(neutral.confirmButton.classList.contains('mdl-btn-danger')).toBe(false);
    expect(neutral.confirmButton.classList.contains('mdl-btn-primary')).toBe(true);
  });
});

describe('modal focus', () => {
  it('starts on cancel when there is no field', () => {
    const handle = open();
    expect(host.activeElement).toBe(handle.cancelButton);
  });

  it('starts on the first field when the body has one', () => {
    const first = field('name');
    const second = field('slug');
    open({ size: 'form', body: [first, second] });
    expect(host.activeElement).toBe(first);
  });

  it('traps Tab and Shift+Tab inside the dialog', () => {
    const handle = open();
    const close = handle.overlay.querySelector('.mdl-close') as HTMLButtonElement;
    handle.confirmButton.focus();
    const forward = press(handle.overlay, 'Tab');
    expect(forward.defaultPrevented).toBe(true);
    expect(host.activeElement).toBe(close);
    const backward = press(close, 'Tab', true);
    expect(backward.defaultPrevented).toBe(true);
    expect(host.activeElement).toBe(handle.confirmButton);
  });

  it('leaves Tab alone between the first and last control', () => {
    const handle = open();
    handle.cancelButton.focus();
    expect(press(handle.overlay, 'Tab').defaultPrevented).toBe(false);
  });

  it('pulls focus back in when it was outside the dialog', () => {
    const outside = document.createElement('button');
    host.append(outside);
    const handle = open();
    outside.focus();
    press(handle.overlay, 'Tab');
    expect(handle.overlay.contains(host.activeElement)).toBe(true);
  });

  it('keeps the blocked confirm in the tab order so its reason can be reached', () => {
    const handle = open({ typeToConfirm: { name: 'pocket-recipes' } });
    expect(handle.confirmButton.getAttribute('aria-disabled')).toBe('true');
    handle.cancelButton.focus();
    handle.confirmButton.focus();
    expect(host.activeElement).toBe(handle.confirmButton);
    press(handle.overlay, 'Tab');
    expect(host.activeElement).toBe(handle.overlay.querySelector('.mdl-close'));
  });
});

describe('modal dismissal and focus restore', () => {
  function opener(): HTMLButtonElement {
    const trigger = document.createElement('button');
    trigger.textContent = 'delete app';
    host.append(trigger);
    trigger.focus();
    return trigger;
  }

  it('closes on Escape, returns focus to the opener and stops the key there', () => {
    const trigger = opener();
    const seen = vi.fn();
    host.addEventListener('keydown', seen);
    const handle = open();
    const event = press(handle.cancelButton, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(seen).not.toHaveBeenCalled();
    expect(handle.overlay.isConnected).toBe(false);
    expect(host.activeElement).toBe(trigger);
    host.removeEventListener('keydown', seen);
  });

  it('closes from cancel, the close button and the backdrop with the matching reason', () => {
    const reasons: string[] = [];
    for (const how of ['cancel', 'close', 'backdrop']) {
      const trigger = opener();
      const handle = open({ onClose: (reason) => reasons.push(reason) });
      if (how === 'cancel') handle.cancelButton.click();
      if (how === 'close') (handle.overlay.querySelector('.mdl-close') as HTMLButtonElement).click();
      if (how === 'backdrop') handle.overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(handle.overlay.isConnected).toBe(false);
      expect(host.activeElement).toBe(trigger);
      trigger.remove();
    }
    expect(reasons).toEqual(['cancel', 'dismiss', 'dismiss']);
  });

  it('keeps the dialog open when the click lands inside the panel', () => {
    const handle = open();
    handle.panel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(handle.overlay.isConnected).toBe(true);
  });

  it('closes after a successful confirm, restores focus and reports it', async () => {
    const trigger = opener();
    const onClose = vi.fn();
    const onConfirm = vi.fn(async () => {});
    const handle = open({ onConfirm, onClose });
    handle.confirmButton.click();
    await settle();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith('confirm');
    expect(handle.overlay.isConnected).toBe(false);
    expect(host.activeElement).toBe(trigger);
  });

  it('restores focus to an opener the caller names', () => {
    const trigger = document.createElement('button');
    host.append(trigger);
    const handle = open({ opener: trigger });
    handle.close();
    expect(host.activeElement).toBe(trigger);
  });

  it('does not close twice', () => {
    const onClose = vi.fn();
    const handle = open({ onClose });
    handle.close();
    handle.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('modal background', () => {
  it('makes the page behind inert and restores it on close, leaving live regions alone', () => {
    const page = document.createElement('main');
    const toasts = document.createElement('div');
    toasts.id = 'cx-toasts';
    const announcer = document.createElement('div');
    announcer.id = 'announcer';
    host.append(page, toasts, announcer);
    const handle = open();
    expect(page.hasAttribute('inert')).toBe(true);
    expect(toasts.hasAttribute('inert')).toBe(false);
    expect(announcer.hasAttribute('inert')).toBe(false);
    expect(handle.overlay.hasAttribute('inert')).toBe(false);
    handle.close();
    expect(page.hasAttribute('inert')).toBe(false);
  });

  it('keeps an already inert element inert after close', () => {
    const page = document.createElement('main');
    page.setAttribute('inert', '');
    host.append(page);
    open().close();
    expect(page.hasAttribute('inert')).toBe(true);
  });

  it('stacks: a second modal silences the first and gives it back when it closes', () => {
    const first = open();
    const second = open();
    expect(first.overlay.hasAttribute('inert')).toBe(true);
    expect(second.overlay.hasAttribute('inert')).toBe(false);
    second.close();
    expect(first.overlay.hasAttribute('inert')).toBe(false);
    expect(host.activeElement).toBe(first.cancelButton);
  });
});

describe('type to confirm', () => {
  it('labels the field, blocks the confirm with a reason and unblocks it on an exact match', () => {
    const onConfirm = vi.fn();
    const handle = open({ onConfirm, typeToConfirm: { name: 'pocket-recipes' } });
    const input = handle.overlay.querySelector('input') as HTMLInputElement;
    const label = handle.overlay.querySelector('label') as HTMLLabelElement;
    expect(label.htmlFor).toBe(input.id);
    expect(label.textContent).toBe('Type pocket-recipes to confirm');
    expect(input.placeholder).toBe('pocket-recipes');
    expect(host.activeElement).toBe(input);
    const reason = handle.overlay.querySelector('.mdl-reason') as HTMLElement;
    expect(handle.confirmButton.getAttribute('aria-disabled')).toBe('true');
    expect(handle.confirmButton.getAttribute('aria-describedby')).toBe(reason.id);
    expect(reason.hidden).toBe(false);
    expect(reason.textContent).toBe('type the name to confirm');
    handle.confirmButton.click();
    expect(onConfirm).not.toHaveBeenCalled();
    type(input, 'pocket');
    expect(handle.confirmButton.getAttribute('aria-disabled')).toBe('true');
    type(input, 'pocket-recipes');
    expect(handle.confirmButton.hasAttribute('aria-disabled')).toBe(false);
    expect(handle.confirmButton.hasAttribute('aria-describedby')).toBe(false);
    expect(reason.hidden).toBe(true);
    expect(reason.textContent).toBe('');
    handle.confirmButton.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('compares the trimmed text exactly and blocks again when the text stops matching', () => {
    const handle = open({ typeToConfirm: { name: ' Web app ' } });
    const input = handle.overlay.querySelector('input') as HTMLInputElement;
    type(input, ' Web app ');
    expect(handle.confirmButton.hasAttribute('aria-disabled')).toBe(false);
    type(input, 'web app');
    expect(handle.confirmButton.getAttribute('aria-disabled')).toBe('true');
  });

  it('takes the label and the reason from the caller', () => {
    const handle = open({ typeToConfirm: { name: 'Web app', label: 'Type "Web app" to confirm.', reason: 'Name the app first.' } });
    expect(handle.overlay.querySelector('label')?.textContent).toBe('Type "Web app" to confirm.');
    expect(handle.overlay.querySelector('.mdl-reason')?.textContent).toBe('Name the app first.');
  });

  it('does not confirm on Enter until the name matches, then confirms', async () => {
    const onConfirm = vi.fn();
    const handle = open({ onConfirm, typeToConfirm: { name: 'x' } });
    const input = handle.overlay.querySelector('input') as HTMLInputElement;
    press(input, 'Enter');
    await settle();
    expect(onConfirm).not.toHaveBeenCalled();
    type(input, 'x');
    press(input, 'Enter');
    await settle();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('lets a form block and unblock the confirm itself', () => {
    const handle = open({ size: 'form' });
    handle.setBlocked('enter a name');
    expect(handle.confirmButton.getAttribute('aria-disabled')).toBe('true');
    expect(handle.overlay.querySelector('.mdl-reason')?.textContent).toBe('enter a name');
    handle.setBlocked(null);
    expect(handle.confirmButton.hasAttribute('aria-disabled')).toBe(false);
  });
});

describe('modal confirm errors', () => {
  it('shows the failure in an alert, stays open and lets the person try again', async () => {
    let attempts = 0;
    const handle = open({ onConfirm: async () => { attempts += 1; throw new Error('A coding run is still running.'); } });
    handle.confirmButton.click();
    await settle();
    const error = handle.overlay.querySelector('.mdl-error') as HTMLElement;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toBe('A coding run is still running.');
    expect(handle.overlay.isConnected).toBe(true);
    expect(handle.confirmButton.hasAttribute('aria-disabled')).toBe(false);
    expect(handle.confirmButton.hasAttribute('aria-busy')).toBe(false);
    handle.confirmButton.click();
    await settle();
    expect(attempts).toBe(2);
  });

  it('uses the caller fallback when the failure carries no message', async () => {
    const handle = open({ onConfirm: async () => { throw 'nope'; } });
    handle.confirmButton.click();
    await settle();
    expect(handle.overlay.querySelector('.mdl-error')?.textContent).toBe('Something failed.');
  });

  it('marks the confirm busy and ignores repeat clicks while the action runs', async () => {
    let release: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const handle = open({ onConfirm });
    handle.confirmButton.click();
    expect(handle.confirmButton.getAttribute('aria-busy')).toBe('true');
    expect(handle.confirmButton.getAttribute('aria-disabled')).toBe('true');
    expect(host.activeElement).not.toBe(host.ownerDocument.body);
    handle.confirmButton.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    release();
    await settle();
    expect(handle.overlay.isConnected).toBe(false);
  });

  it('lets the caller set and clear an error by hand', () => {
    const handle = open({ size: 'form' });
    handle.setError('Enter a name.');
    expect(handle.overlay.querySelector('.mdl-error')?.textContent).toBe('Enter a name.');
    handle.setError('');
    expect(handle.overlay.querySelector('.mdl-error')?.textContent).toBe('');
  });
});

describe('showConfirmModal on the modal', () => {
  let dom: typeof import('./dom');

  beforeAll(async () => {
    globalThis.fetch = (async () => ({ ok: true, status: 200, text: async () => '' })) as unknown as typeof fetch;
    dom = await import('./dom');
  });

  it('keeps its ids, its strings and its structure', () => {
    dom.showConfirmModal({ title: 'Delete token', message: 'Gone for good.', details: ['one', 'two'], note: 'Archive instead.', confirmLabel: 'Delete', onConfirm: () => {} });
    const overlay = host.querySelector('#detail') as HTMLElement;
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-labelledby')).toBe('confirm-title');
    expect(overlay.querySelector('#confirm-title')?.textContent).toBe('Delete token');
    expect(overlay.querySelector('#confirm-title')?.closest('.card')?.querySelector('p')?.textContent).toBe('Gone for good.');
    expect(Array.from(overlay.querySelectorAll('.confirm-details li')).map((item) => item.textContent)).toEqual(['one', 'two']);
    expect(overlay.querySelector('p.muted')?.textContent).toBe('Archive instead.');
    expect(overlay.querySelector('.mdl-art, img.testo')).toBeNull();
    expect(overlay.querySelector('#confirm-ok')?.textContent).toBe('Delete');
    expect(overlay.querySelector('#confirm-cancel')?.firstChild?.textContent).toBe('Cancel');
    expect(overlay.querySelector('#confirm-ok')?.classList.contains('mdl-btn-danger')).toBe(true);
    overlay.remove();
  });

  it('keeps the old type-to-confirm label and gains the reason', () => {
    dom.showConfirmModal({ title: 'Delete app', message: 'Sure?', typedName: 'Web app', confirmLabel: 'Delete app', onConfirm: () => {} });
    const overlay = host.querySelector('#detail') as HTMLElement;
    expect(overlay.querySelector('label')?.textContent).toBe('Type "Web app" to confirm.');
    expect((overlay.querySelector('#confirm-name') as HTMLInputElement).placeholder).toBe('Web app');
    expect(overlay.querySelector('.mdl-reason')?.textContent).toBe('type the name to confirm');
    overlay.remove();
  });

  it('gains the inert background, the close button and Esc', () => {
    const page = document.createElement('main');
    const trigger = document.createElement('button');
    page.append(trigger);
    host.append(page);
    trigger.focus();
    dom.showConfirmModal({ title: 'Delete token', message: 'Gone.', confirmLabel: 'Delete', onConfirm: () => {} });
    const overlay = host.querySelector('#detail') as HTMLElement;
    expect(page.hasAttribute('inert')).toBe(true);
    expect(overlay.querySelector('.mdl-close')?.getAttribute('aria-label')).toBe('Close');
    press(overlay, 'Escape');
    expect(host.querySelector('#detail')).toBeNull();
    expect(page.hasAttribute('inert')).toBe(false);
    expect(host.activeElement).toBe(trigger);
  });
});

describe('modal styles', () => {
  let css: string;

  beforeAll(async () => {
    css = (await import('./modal-styles')).modalStyles;
  });

  it('puts the overlay on the overlay token with no blur', () => {
    expect(css).toMatch(/\.mdl-overlay \{[^}]*background: var\(--overlay\)/);
    expect(css).not.toMatch(/blur\(/);
  });

  it('turns into a full width bottom sheet with a sticky footer at 640px and below', () => {
    const sheet = css.slice(css.indexOf('@media (max-width: 640px)'));
    expect(sheet).toMatch(/\.mdl-overlay \{[^}]*align-items: flex-end/);
    expect(sheet).toMatch(/\.mdl \{[^}]*max-width: none/);
    expect(css).toMatch(/\.mdl-footer \{[^}]*position: sticky/);
  });

  it('runs every duration through the motion tokens and stops the slide under reduced motion', () => {
    expect(css).not.toMatch(/\d(ms|s)\b/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.mdl \{ animation: none; \}/);
    expect(css).toContain(':host([data-motion="reduced"]) .mdl { animation: none; }');
  });

  it('draws the art slot as a 96px ink tile', () => {
    expect(css).toMatch(/\.mdl-art \{[^}]*width: 96px;[^}]*height: 96px;[^}]*background: var\(--ink\)/);
  });
});
