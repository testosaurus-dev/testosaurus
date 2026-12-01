// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyBinding, Keymap, KeymapOptions } from './keyboard';

type KeyboardModule = typeof import('./keyboard');

let keyboard: KeyboardModule;
let root: HTMLElement;
let host: ShadowRoot;
let controller: AbortController;
let layerOpen: boolean;
let onSequenceHint: ReturnType<typeof vi.fn>;

interface Init {
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

function press(target: EventTarget, key: string, init: Init = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function memoryStorage(initial: string | null = null): { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; values: Map<string, string> } {
  const values = new Map<string, string>();
  if (initial !== null) values.set(keyboard.SHORTCUTS_STORAGE_KEY, initial);
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, values };
}

function make(overrides: Partial<KeymapOptions> = {}): Keymap {
  return keyboard.createKeymap({
    root: host,
    signal: controller.signal,
    isLayerOpen: () => layerOpen,
    onSequenceHint,
    storage: memoryStorage(),
    isApple: false,
    ...overrides
  });
}

function binding(id: string, keys: string[], overrides: Partial<KeyBinding> = {}): KeyBinding & { run: ReturnType<typeof vi.fn> } {
  return { id, keys, label: id, group: 'everywhere', run: vi.fn(() => true), ...overrides } as KeyBinding & { run: ReturnType<typeof vi.fn> };
}

function field(tag: 'input' | 'textarea' | 'select', type?: string): HTMLElement {
  const node = document.createElement(tag);
  if (type) (node as HTMLInputElement).type = type;
  host.append(node);
  node.focus();
  return node;
}

beforeAll(async () => {
  root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  keyboard = await import('./keyboard');
  host = root.shadowRoot!;
});

beforeEach(() => {
  vi.useFakeTimers();
  controller = new AbortController();
  layerOpen = false;
  onSequenceHint = vi.fn();
  host.replaceChildren();
});

afterEach(() => {
  controller.abort();
  host.replaceChildren();
  vi.useRealTimers();
});

describe('single keys', () => {
  it('fires from document.body', () => {
    const map = make();
    const j = binding('j', ['j']);
    map.register([j]);
    const event = press(document.body, 'j');
    expect(j.run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('does not fire from text fields, textareas, selects or contenteditable', () => {
    const map = make();
    const j = binding('j', ['j']);
    map.register([j]);
    press(field('input', 'text'), 'j');
    press(field('input', 'search'), 'j');
    press(field('textarea'), 'j');
    press(field('select'), 'j');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    host.append(editable);
    press(editable, 'j');
    expect(j.run).not.toHaveBeenCalled();
  });

  it('fires from a checkbox', () => {
    const map = make();
    const j = binding('j', ['j']);
    map.register([j]);
    press(field('input', 'checkbox'), 'j');
    expect(j.run).toHaveBeenCalledTimes(1);
  });

  it('does not fire while a layer is open or with Ctrl, Meta or Alt, but fires for ? with Shift', () => {
    const map = make();
    const j = binding('j', ['j']);
    const help = binding('help', ['?']);
    map.register([j, help]);
    layerOpen = true;
    press(document.body, 'j');
    layerOpen = false;
    press(document.body, 'j', { ctrlKey: true });
    press(document.body, 'j', { metaKey: true });
    press(document.body, 'j', { altKey: true });
    expect(j.run).not.toHaveBeenCalled();
    press(document.body, '?', { shiftKey: true });
    expect(help.run).toHaveBeenCalledTimes(1);
  });

  it('ignores composing, already prevented and keyless events', () => {
    const map = make();
    const j = binding('j', ['j']);
    map.register([j]);
    const composing = new KeyboardEvent('keydown', { key: 'j', isComposing: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(composing);
    const prevented = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    prevented.preventDefault();
    document.body.dispatchEvent(prevented);
    window.dispatchEvent(new Event('keydown'));
    expect(j.run).not.toHaveBeenCalled();
  });

  it('prevents default only when run returns true', () => {
    const map = make();
    map.register([binding('no', ['a'], { run: vi.fn(() => false) }), binding('yes', ['b'])]);
    expect(press(document.body, 'a').defaultPrevented).toBe(false);
    expect(press(document.body, 'b').defaultPrevented).toBe(true);
  });

  it('skips a binding whose when() is false', () => {
    const map = make();
    let on = false;
    const j = binding('j', ['j'], { when: () => on });
    map.register([j]);
    press(document.body, 'j');
    expect(j.run).not.toHaveBeenCalled();
    on = true;
    press(document.body, 'j');
    expect(j.run).toHaveBeenCalledTimes(1);
  });
});

describe('mod+k', () => {
  it('fires inside a text input, with single keys off and with a layer open', () => {
    const map = make({ storage: memoryStorage('off') });
    const palette = binding('palette', [keyboard.MOD_K]);
    map.register([palette]);
    layerOpen = true;
    const event = press(field('input', 'text'), 'k', { ctrlKey: true });
    expect(palette.run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('uses Meta on Apple and Ctrl elsewhere', () => {
    const apple = make({ isApple: true });
    const palette = binding('palette', [keyboard.MOD_K]);
    apple.register([palette]);
    press(document.body, 'k', { ctrlKey: true });
    expect(palette.run).not.toHaveBeenCalled();
    press(document.body, 'K', { metaKey: true });
    expect(palette.run).toHaveBeenCalledTimes(1);
    controller.abort();
    controller = new AbortController();
    const other = make({ isApple: false });
    const second = binding('palette', [keyboard.MOD_K]);
    other.register([second]);
    press(document.body, 'k', { metaKey: true });
    expect(second.run).not.toHaveBeenCalled();
    press(document.body, 'k', { ctrlKey: true });
    expect(second.run).toHaveBeenCalledTimes(1);
  });

  it('ignores Alt+K, Shift+Ctrl+K and a binding whose when() fails', () => {
    const map = make();
    const palette = binding('palette', [keyboard.MOD_K]);
    const gated = binding('gated', [keyboard.MOD_K], { when: () => false });
    map.register([gated, palette]);
    press(document.body, 'k', { ctrlKey: true, altKey: true });
    press(document.body, 'k', { ctrlKey: true, shiftKey: true });
    expect(palette.run).not.toHaveBeenCalled();
    press(document.body, 'k', { ctrlKey: true });
    expect(gated.run).not.toHaveBeenCalled();
    expect(palette.run).toHaveBeenCalledTimes(1);
  });
});

describe('Escape', () => {
  it('runs Escape bindings in order until one handles it, also from a field and with single keys off', () => {
    const map = make({ storage: memoryStorage('off') });
    const skipped = binding('skipped', ['Escape'], { run: vi.fn(() => false) });
    const handled = binding('handled', ['Escape']);
    const after = binding('after', ['Escape']);
    map.register([skipped, handled, after]);
    press(field('input', 'text'), 'Escape');
    expect(skipped.run).toHaveBeenCalledTimes(1);
    expect(handled.run).toHaveBeenCalledTimes(1);
    expect(after.run).not.toHaveBeenCalled();
  });

  it('does nothing while a layer is open or when the event was already handled', () => {
    const map = make();
    const close = binding('close', ['Escape']);
    map.register([close]);
    layerOpen = true;
    press(document.body, 'Escape');
    layerOpen = false;
    const prevented = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    prevented.preventDefault();
    document.body.dispatchEvent(prevented);
    expect(close.run).not.toHaveBeenCalled();
  });
});

describe('sequences', () => {
  it('runs g then i and not the single i binding', () => {
    const map = make();
    const goInbox = binding('go-inbox', ['g', 'i']);
    const single = binding('single-i', ['i']);
    map.register([goInbox, single]);
    expect(press(document.body, 'g').defaultPrevented).toBe(true);
    vi.advanceTimersByTime(500);
    press(document.body, 'i');
    expect(goInbox.run).toHaveBeenCalledTimes(1);
    expect(single.run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(onSequenceHint).not.toHaveBeenCalled();
  });

  it('cancels on g then x and evaluates x alone', () => {
    const map = make();
    const goInbox = binding('go-inbox', ['g', 'i']);
    const x = binding('x', ['x']);
    map.register([goInbox, x]);
    press(document.body, 'g');
    press(document.body, 'x');
    expect(x.run).toHaveBeenCalledTimes(1);
    expect(goInbox.run).not.toHaveBeenCalled();
    press(document.body, 'i');
    expect(goInbox.run).not.toHaveBeenCalled();
  });

  it('shows the hint when g stays alone for 1500ms', () => {
    const map = make();
    map.register([
      binding('i', ['g', 'i'], { hint: 'inbox' }),
      binding('n', ['g', 'n'], { hint: 'insights' }),
      binding('o', ['g', 'o'], { hint: 'overview' }),
      binding('s', ['g', 's'], { hint: 'settings' }),
      binding('a', ['g', 'a']),
      binding('b', ['g', 'b'])
    ]);
    press(document.body, 'g');
    vi.advanceTimersByTime(1499);
    expect(onSequenceHint).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSequenceHint).toHaveBeenCalledWith('g then i inbox · n insights · o overview · s settings');
    press(document.body, 'i');
    expect(onSequenceHint).toHaveBeenCalledTimes(1);
  });

  it('honours a custom timeout and starts no sequence from a field', () => {
    const map = make({ sequenceTimeoutMs: 200 });
    map.register([binding('i', ['g', 'i'], { hint: 'inbox' })]);
    press(field('input', 'text'), 'g');
    vi.advanceTimersByTime(1000);
    expect(onSequenceHint).not.toHaveBeenCalled();
    press(document.body, 'g');
    vi.advanceTimersByTime(200);
    expect(onSequenceHint).toHaveBeenCalledTimes(1);
  });

  it('does not start a sequence whose when() is false', () => {
    const map = make();
    map.register([binding('i', ['g', 'i'], { when: () => false })]);
    expect(press(document.body, 'g').defaultPrevented).toBe(false);
  });
});

describe('the single-key toggle', () => {
  it('reads off from storage and treats anything else or an exception as on', () => {
    expect(make({ storage: memoryStorage('off') }).singleKeysEnabled()).toBe(false);
    expect(make({ storage: memoryStorage('on') }).singleKeysEnabled()).toBe(true);
    expect(make({ storage: memoryStorage() }).singleKeysEnabled()).toBe(true);
    expect(make({ storage: null }).singleKeysEnabled()).toBe(true);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    const map = make({ storage: broken });
    expect(map.singleKeysEnabled()).toBe(true);
    expect(() => map.setSingleKeysEnabled(false)).not.toThrow();
    expect(map.singleKeysEnabled()).toBe(false);
  });

  it('stores the choice, notifies, and leaves mod+k and Escape working', () => {
    const storage = memoryStorage();
    const onSingleKeysChange = vi.fn();
    const map = make({ storage, onSingleKeysChange });
    const j = binding('j', ['j']);
    const palette = binding('palette', [keyboard.MOD_K]);
    const close = binding('close', ['Escape']);
    map.register([j, palette, close]);
    map.setSingleKeysEnabled(false);
    expect(storage.values.get(keyboard.SHORTCUTS_STORAGE_KEY)).toBe('off');
    expect(onSingleKeysChange).toHaveBeenCalledWith(false);
    press(document.body, 'j');
    press(document.body, 'k', { ctrlKey: true });
    press(document.body, 'Escape');
    expect(j.run).not.toHaveBeenCalled();
    expect(palette.run).toHaveBeenCalledTimes(1);
    expect(close.run).toHaveBeenCalledTimes(1);
    map.setSingleKeysEnabled(true);
    expect(storage.values.get(keyboard.SHORTCUTS_STORAGE_KEY)).toBe('on');
    press(document.body, 'j');
    expect(j.run).toHaveBeenCalledTimes(1);
  });
});

describe('registration', () => {
  it('returns an unregister function that removes exactly those bindings', () => {
    const map = make();
    const a = binding('a', ['a']);
    const b = binding('b', ['b']);
    const c = binding('c', ['c']);
    map.register([a]);
    const remove = map.register([b, c]);
    expect(map.list().map((item) => item.id)).toEqual(['a', 'b', 'c']);
    remove();
    expect(map.list().map((item) => item.id)).toEqual(['a']);
    press(document.body, 'b');
    expect(b.run).not.toHaveBeenCalled();
  });

  it('removes the listener when the signal aborts', () => {
    const map = make();
    const a = binding('a', ['a']);
    map.register([a]);
    controller.abort();
    press(document.body, 'a');
    expect(a.run).not.toHaveBeenCalled();
  });
});

describe('the ? sheet', () => {
  function tables(): HTMLTableElement[] {
    return Array.from(host.querySelectorAll<HTMLTableElement>('table.cx-keys-table'));
  }

  function registerAll(map: Keymap): void {
    map.register([
      binding('palette', [keyboard.MOD_K], { label: 'search and commands' }),
      binding('help', ['?'], { label: 'show shortcuts' }),
      binding('secret', ['z'], { label: 'secret', hidden: true }),
      binding('next', ['j'], { label: 'next issue', group: 'inbox', caps: ['J', '↓'] }),
      binding('go-inbox', ['g', 'i'], { label: 'inbox', group: 'goto' })
    ]);
  }

  it('renders a dialog with the toggle, the group tables and the footer', () => {
    const map = make();
    registerAll(map);
    const opener = document.createElement('button');
    host.append(opener);
    map.openSheet(opener);
    expect(map.isSheetOpen()).toBe(true);
    const dialog = host.querySelector('[role="dialog"]')!;
    expect(dialog.id).toBe('shortcut-sheet');
    expect(dialog.querySelector('h2')!.textContent).toBe('Keyboard shortcuts');
    expect(dialog.querySelector('.cx-sheet-wide')).not.toBeNull();
    expect(dialog.textContent).toContain('single-key shortcuts');
    const toggle = dialog.querySelector('[aria-label="single-key shortcuts"]')!;
    const pressed = Array.from(toggle.querySelectorAll('button')).map((node) => `${node.textContent}:${node.getAttribute('aria-pressed')}`);
    expect(pressed).toEqual(['on:true', 'off:false']);
    expect(tables().map((table) => table.querySelector('caption')!.textContent)).toEqual(['everywhere', 'inbox and issue', 'go to']);
    const rows = (table: HTMLTableElement): string[] => Array.from(table.rows).map((row) => `${Array.from(row.querySelectorAll('kbd')).map((cap) => cap.textContent).join('+')}=${row.querySelector('td')!.textContent}`);
    expect(rows(tables()[0])).toEqual(['ctrl+K=search and commands', '?=show shortcuts']);
    expect(rows(tables()[1])).toEqual(['J+↓=next issue']);
    expect(rows(tables()[2])).toEqual(['g+i=inbox']);
    expect(tables()[0].querySelector('th')!.getAttribute('scope')).toBe('row');
    expect(dialog.querySelector('p.cx-keys-note')!.textContent).toBe('Shortcuts never fire while you type in a field.');
  });

  it('uses the command key on Apple and leaves out groups without bindings', () => {
    const map = make({ isApple: true });
    map.register([binding('palette', [keyboard.MOD_K], { label: 'search' })]);
    map.openSheet(null);
    expect(tables()).toHaveLength(1);
    expect(Array.from(tables()[0].querySelectorAll('kbd')).map((cap) => cap.textContent)).toEqual(['⌘', 'K']);
  });

  it('opens once and follows the setting', () => {
    const map = make({ storage: memoryStorage('off') });
    registerAll(map);
    map.openSheet(null);
    map.openSheet(null);
    expect(host.querySelectorAll('#shortcut-sheet')).toHaveLength(1);
    const pressed = Array.from(host.querySelectorAll('.ui-segmented button')).map((node) => node.getAttribute('aria-pressed'));
    expect(pressed).toEqual(['false', 'true']);
  });

  it('turns single keys off from the sheet and stores it', () => {
    const storage = memoryStorage();
    const onSingleKeysChange = vi.fn();
    const map = make({ storage, onSingleKeysChange });
    registerAll(map);
    map.openSheet(null);
    const off = Array.from(host.querySelectorAll<HTMLButtonElement>('.ui-segmented button')).find((node) => node.textContent === 'off')!;
    off.click();
    expect(map.singleKeysEnabled()).toBe(false);
    expect(storage.values.get(keyboard.SHORTCUTS_STORAGE_KEY)).toBe('off');
    expect(onSingleKeysChange).toHaveBeenCalledWith(false);
    expect(off.getAttribute('aria-pressed')).toBe('true');
  });

  it('closes on Escape and returns focus to the opener', () => {
    const map = make();
    registerAll(map);
    const opener = document.createElement('button');
    host.append(opener);
    opener.focus();
    map.openSheet(opener);
    expect(host.activeElement).not.toBe(opener);
    press(host.activeElement!, 'Escape');
    expect(map.isSheetOpen()).toBe(false);
    expect(host.querySelector('#shortcut-sheet')).toBeNull();
    expect(host.activeElement).toBe(opener);
    map.openSheet(null);
    expect(map.isSheetOpen()).toBe(true);
  });
});

describe('the ? sheet at teardown', () => {
  it('closes when the signal aborts', () => {
    const map = make();
    map.openSheet(null);
    expect(map.isSheetOpen()).toBe(true);
    controller.abort();
    expect(map.isSheetOpen()).toBe(false);
    expect(host.querySelector('#shortcut-sheet')).toBeNull();
  });

  it('does nothing when no sheet is open', () => {
    const map = make();
    controller.abort();
    expect(map.isSheetOpen()).toBe(false);
  });
});

describe('helpers', () => {
  it('keyCaps maps the special keys', () => {
    expect(keyboard.keyCaps(['mod+k'], true)).toEqual(['⌘', 'K']);
    expect(keyboard.keyCaps(['mod+k'], false)).toEqual(['ctrl', 'K']);
    expect(keyboard.keyCaps(['Escape'], false)).toEqual(['esc']);
    expect(keyboard.keyCaps(['Enter'], false)).toEqual(['⏎']);
    expect(keyboard.keyCaps(['ArrowDown', 'ArrowUp'], false)).toEqual(['↓', '↑']);
    expect(keyboard.keyCaps(['g', 'i'], false)).toEqual(['g', 'i']);
    expect(keyboard.keyCaps(['?'], false)).toEqual(['?']);
  });

  it('sequenceHint lists the hinted second keys in registration order', () => {
    const list = [
      binding('i', ['g', 'i'], { hint: 'inbox' }),
      binding('x', ['g', 'x']),
      binding('j', ['j'], { hint: 'next' }),
      binding('s', ['g', 's'], { hint: 'settings' }),
      binding('o', ['o', 'x'], { hint: 'other' })
    ];
    expect(keyboard.sequenceHint(list, 'g')).toBe('g then i inbox · s settings');
    expect(keyboard.sequenceHint(list, 'o')).toBe('o then x other');
  });

  it('isTextEntryEvent reads the composed origin', () => {
    const checkbox = field('input', 'checkbox');
    const text = field('input', 'text');
    const seen: boolean[] = [];
    const listener = (event: Event): void => { seen.push(keyboard.isTextEntryEvent(event as KeyboardEvent)); };
    window.addEventListener('keydown', listener);
    press(checkbox, 'a');
    press(text, 'a');
    window.removeEventListener('keydown', listener);
    expect(seen).toEqual([false, true]);
  });
});
