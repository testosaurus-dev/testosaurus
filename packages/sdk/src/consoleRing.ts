import type { ConsoleEntry } from '@testosaurus/shared';

const MAX_ENTRIES = 20;
const JSON_NODE_BUDGET = 200;
export const CONSOLE_TEXT_MAX = 2000;

const CAPTURE_KEY = Symbol.for('testosaurus.console');

type ConsoleLevel = ConsoleEntry['level'];

interface CaptureStore {
  installed: boolean;
  entries: ConsoleEntry[];
}

type CaptureScope = typeof globalThis & { [CAPTURE_KEY]?: CaptureStore };

let capturing = false;

function captureStore(): CaptureStore {
  const scope = globalThis as CaptureScope;
  scope[CAPTURE_KEY] ??= { installed: false, entries: [] };
  return scope[CAPTURE_KEY];
}

function stringifyObject(value: object): string {
  let budget = JSON_NODE_BUDGET;
  try {
    return JSON.stringify(value, (_key, inner: unknown) => (budget-- > 0 ? inner : undefined)) ?? Object.prototype.toString.call(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

function fmt(value: unknown): string {
  try {
    if (typeof value === 'string') return value;
    if (value instanceof Error) {
      const head = String(value);
      const stack = value.stack ?? '';
      if (stack.startsWith(head)) return stack;
      return stack ? `${head}\n${stack}` : head;
    }
    if (typeof value === 'object' && value !== null) return stringifyObject(value);
    return String(value);
  } catch {
    return '[unserializable]';
  }
}

function capture(level: ConsoleLevel, describe: () => string): void {
  if (capturing) return;
  capturing = true;
  try {
    pushEntry(level, describe());
  } catch {}
  capturing = false;
}

function wrapConsoleMethod(level: ConsoleLevel): void {
  try {
    const ref = console as unknown as Record<ConsoleLevel, (...args: unknown[]) => void>;
    const original = ref[level].bind(console);
    ref[level] = (...args: unknown[]) => {
      capture(level, () => args.map(fmt).join(' '));
      original(...args);
    };
  } catch {}
}

function listenOnWindow<K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void): void {
  try {
    window.addEventListener(type, listener);
  } catch {}
}

function describeErrorEvent(event: ErrorEvent): string {
  const location = event.filename ? ` at ${event.filename}:${event.lineno}:${event.colno}` : '';
  return `${fmt(event.error ?? event.message)}${location}`;
}

export function installConsoleCapture(): void {
  const store = captureStore();
  if (store.installed) return;
  store.installed = true;
  wrapConsoleMethod('error');
  wrapConsoleMethod('warn');
  listenOnWindow('error', (event) => {
    if (!(event instanceof ErrorEvent)) return;
    capture('error', () => describeErrorEvent(event));
  });
  listenOnWindow('unhandledrejection', (event) => {
    capture('error', () => `Unhandled rejection: ${fmt(event.reason)}`);
  });
}

function clampText(text: string): string {
  return text.length > CONSOLE_TEXT_MAX ? `${text.slice(0, CONSOLE_TEXT_MAX - 3)}...` : text;
}

export function pushEntry(level: ConsoleLevel, text: string): void {
  const store = captureStore();
  store.entries = [...store.entries, { level, text: clampText(text), time: new Date().toISOString() }].slice(-MAX_ENTRIES);
}

export function getConsoleEntries(): ConsoleEntry[] {
  return captureStore().entries;
}
