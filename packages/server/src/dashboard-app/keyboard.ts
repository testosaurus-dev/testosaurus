import { openSheet as openConsoleSheet } from './console-sheet';
import type { SheetHandle } from './console-sheet';
import { el } from './dom';
import { kbd, segmented } from './ui';

export type KeyGroup = 'everywhere' | 'inbox' | 'goto';

export interface KeyBinding {
  id: string;
  keys: ReadonlyArray<string>;
  label: string;
  group: KeyGroup;
  run: (event: KeyboardEvent) => boolean;
  when?: () => boolean;
  hint?: string;
  caps?: ReadonlyArray<string>;
  hidden?: boolean;
}

export interface KeymapOptions {
  root: ShadowRoot;
  signal: AbortSignal;
  isLayerOpen: () => boolean;
  onSequenceHint: (text: string) => void;
  onSingleKeysChange?: (enabled: boolean) => void;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  isApple?: boolean;
  sequenceTimeoutMs?: number;
}

export interface Keymap {
  register(bindings: ReadonlyArray<KeyBinding>): () => void;
  list(): KeyBinding[];
  singleKeysEnabled(): boolean;
  setSingleKeysEnabled(enabled: boolean): void;
  openSheet(opener?: HTMLElement | null): void;
  isSheetOpen(): boolean;
}

export const SHORTCUTS_STORAGE_KEY = 'testosaurus.shortcuts';
export const SEQUENCE_TIMEOUT_MS = 1500;
export const MOD_K = 'mod+k';

const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

const SHEET_GROUPS: ReadonlyArray<{ group: KeyGroup; caption: string }> = [
  { group: 'everywhere', caption: 'everywhere' },
  { group: 'inbox', caption: 'inbox and issue' },
  { group: 'goto', caption: 'go to' }
];

const CAP_NAMES: Record<string, string> = {
  Escape: 'esc',
  Enter: '⏎',
  ArrowDown: '↓',
  ArrowUp: '↑'
};

export function isTextEntryEvent(event: KeyboardEvent): boolean {
  const origin = event.composedPath()[0];
  if (!(origin instanceof HTMLElement)) return false;
  if (origin instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(origin.type.toLowerCase());
  if (origin instanceof HTMLTextAreaElement || origin instanceof HTMLSelectElement) return true;
  if (origin.isContentEditable) return true;
  const editable = origin.closest('[contenteditable]');
  return editable !== null && editable.getAttribute('contenteditable') !== 'false';
}

export function keyCaps(keys: ReadonlyArray<string>, isApple: boolean): string[] {
  return keys.flatMap((key) => {
    if (key === MOD_K) return [isApple ? '⌘' : 'ctrl', 'K'];
    return [CAP_NAMES[key] ?? key];
  });
}

export function sequenceHint(bindings: ReadonlyArray<KeyBinding>, prefix: string): string {
  const parts = bindings
    .filter((binding) => binding.keys.length === 2 && binding.keys[0] === prefix && binding.hint)
    .map((binding) => `${binding.keys[1]} ${binding.hint}`);
  return `${prefix} then ${parts.join(' · ')}`;
}

function defaultIsApple(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function readEnabled(storage: Pick<Storage, 'getItem' | 'setItem'> | null): boolean {
  try {
    return storage?.getItem(SHORTCUTS_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function writeEnabled(storage: Pick<Storage, 'getItem' | 'setItem'> | null, value: boolean): void {
  try {
    storage?.setItem(SHORTCUTS_STORAGE_KEY, value ? 'on' : 'off');
  } catch {
    return;
  }
}

function passes(binding: KeyBinding): boolean {
  return binding.when === undefined || binding.when();
}

function matches(binding: KeyBinding, keys: ReadonlyArray<string>): boolean {
  return binding.keys.length === keys.length && binding.keys.every((key, index) => key === keys[index]);
}

export function createKeymap(options: KeymapOptions): Keymap {
  const isApple = options.isApple ?? defaultIsApple();
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const timeoutMs = options.sequenceTimeoutMs ?? SEQUENCE_TIMEOUT_MS;
  let bindings: KeyBinding[] = [];
  let enabled = readEnabled(storage);
  let pending: string | null = null;
  let timer: number | undefined;
  let sheet: SheetHandle | null = null;
  let sheetToggle: ReturnType<typeof segmented> | null = null;

  const clearPending = (): void => {
    pending = null;
    window.clearTimeout(timer);
    timer = undefined;
  };

  const runFirst = (candidates: KeyBinding[], event: KeyboardEvent): boolean => {
    for (const binding of candidates) {
      if (!passes(binding)) continue;
      if (binding.run(event)) {
        event.preventDefault();
        return true;
      }
    }
    return false;
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (typeof event.key !== 'string' || event.isComposing || event.defaultPrevented) return;
    const key = event.key;

    const modifier = isApple ? event.metaKey : event.ctrlKey;
    if (modifier && !event.altKey && !event.shiftKey && key.toLowerCase() === 'k') {
      clearPending();
      runFirst(bindings.filter((binding) => matches(binding, [MOD_K])), event);
      return;
    }

    if (key === 'Escape' && !options.isLayerOpen()) {
      clearPending();
      runFirst(bindings.filter((binding) => matches(binding, ['Escape'])), event);
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey || !enabled || isTextEntryEvent(event) || options.isLayerOpen()) {
      clearPending();
      return;
    }

    if (pending !== null) {
      const first: string = pending;
      clearPending();
      if (runFirst(bindings.filter((binding) => matches(binding, [first, key])), event)) return;
    }

    if (bindings.some((binding) => binding.keys.length === 2 && binding.keys[0] === key && passes(binding))) {
      pending = key;
      event.preventDefault();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        clearPending();
        options.onSequenceHint(sequenceHint(bindings, key));
      }, timeoutMs);
      return;
    }

    runFirst(bindings.filter((binding) => matches(binding, [key])), event);
  };

  const detach = (): void => {
    window.removeEventListener('keydown', onKeydown);
    clearPending();
    sheet?.close();
  };
  if (options.signal.aborted) detach();
  else {
    window.addEventListener('keydown', onKeydown);
    options.signal.addEventListener('abort', detach, { once: true });
  }

  const setSingleKeysEnabled = (value: boolean): void => {
    enabled = value;
    if (!value) clearPending();
    writeEnabled(storage, value);
    sheetToggle?.setValue(value ? 'on' : 'off');
    options.onSingleKeysChange?.(value);
  };

  const groupTable = (group: KeyGroup, caption: string): HTMLElement | null => {
    const rows = bindings.filter((binding) => binding.group === group && !binding.hidden);
    if (rows.length === 0) return null;
    const table = el('table', { class: 'cx-keys-table' }, [
      el('caption', { text: caption }),
      el('tbody', {}, rows.map((binding) => {
        const head = el('th');
        head.setAttribute('scope', 'row');
        (binding.caps ?? keyCaps(binding.keys, isApple)).forEach((cap, index) => {
          if (index > 0) head.append(' ');
          head.append(kbd(cap));
        });
        return el('tr', {}, [head, el('td', { text: binding.label })]);
      }))
    ]);
    return table;
  };

  const openSheet = (opener?: HTMLElement | null): void => {
    if (sheet) return;
    const toggle = segmented({
      label: 'single-key shortcuts',
      options: [{ value: 'on', label: 'on' }, { value: 'off', label: 'off' }],
      value: enabled ? 'on' : 'off',
      onChange: (value) => setSingleKeysEnabled(value === 'on')
    });
    sheetToggle = toggle;
    const tables = SHEET_GROUPS.map((entry) => groupTable(entry.group, entry.caption)).filter((table): table is HTMLElement => table !== null);
    const columns = el('div', { class: 'cx-keys-columns' });
    columns.append(...tables);
    const setting = el('div', { class: 'cx-keys-setting' }, [el('span', { class: 'cx-keys-setting-label', text: 'single-key shortcuts' }), toggle.root]);
    sheet = openConsoleSheet({
      title: 'Keyboard shortcuts',
      size: 'wide',
      id: 'shortcut-sheet',
      host: options.root,
      ...(opener !== undefined ? { opener } : {}),
      body: [setting, columns],
      footer: [el('p', { class: 'cx-keys-note', text: 'Shortcuts never fire while you type in a field.' })],
      onClose: () => {
        sheet = null;
        sheetToggle = null;
      }
    });
  };

  return {
    register: (added) => {
      const mine = [...added];
      bindings = [...bindings, ...mine];
      return () => {
        bindings = bindings.filter((binding) => !mine.includes(binding));
      };
    },
    list: () => [...bindings],
    singleKeysEnabled: () => enabled,
    setSingleKeysEnabled,
    openSheet,
    isSheetOpen: () => sheet !== null
  };
}
