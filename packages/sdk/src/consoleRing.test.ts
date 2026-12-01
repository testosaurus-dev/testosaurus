import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSOLE_TEXT_MAX, getConsoleEntries, installConsoleCapture } from './consoleRing';

const CONSOLE_KEY = Symbol.for('testosaurus.console');

const originalError = vi.fn();
const originalWarn = vi.fn();

function clearConsoleEntries(): void {
  (globalThis as unknown as Record<symbol, { entries: unknown[] }>)[CONSOLE_KEY].entries = [];
}

class TestRejectionEvent extends Event {
  readonly reason: unknown;
  readonly promise: Promise<unknown>;

  constructor(reason: unknown) {
    super('unhandledrejection', { cancelable: true });
    this.reason = reason;
    this.promise = Promise.resolve();
  }
}

describe('consoleRing', () => {
  beforeAll(() => {
    console.error = originalError;
    console.warn = originalWarn;
    installConsoleCapture();
  });

  beforeEach(() => {
    clearConsoleEntries();
    originalError.mockReset();
    originalWarn.mockReset();
  });

  afterEach(() => {
    clearConsoleEntries();
  });

  it('captures console.error calls', () => {
    installConsoleCapture();
    console.error('boom', 42);
    const entries = getConsoleEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ level: 'error', text: 'boom 42' });
  });

  it('captures console.warn calls', () => {
    installConsoleCapture();
    console.warn('careful');
    expect(getConsoleEntries()[0].level).toBe('warn');
  });

  it('keeps only the last 20 entries', () => {
    installConsoleCapture();
    for (let i = 0; i < 25; i++) console.error(`error ${i}`);
    expect(getConsoleEntries()).toHaveLength(20);
    expect(getConsoleEntries()[0].text).toBe('error 5');
    expect(getConsoleEntries()[19].text).toBe('error 24');
  });

  it('is idempotent', () => {
    installConsoleCapture();
    installConsoleCapture();
    console.error('once');
    expect(getConsoleEntries().filter((e) => e.text === 'once')).toHaveLength(1);
  });

  it('never throws from the host console call and still calls the original', () => {
    const bare = Object.create(null) as object;
    expect(() => console.error(bare)).not.toThrow();
    expect(originalError).toHaveBeenCalledWith(bare);
    expect(getConsoleEntries()).toHaveLength(1);
    expect(getConsoleEntries()[0].text).toBe('{}');
  });

  it('formats an object whose toString throws without losing the log', () => {
    const hostile = {
      id: 7,
      toString(): string {
        throw new Error('no strings');
      }
    };
    expect(() => console.warn('state', hostile)).not.toThrow();
    expect(originalWarn).toHaveBeenCalledWith('state', hostile);
    expect(getConsoleEntries()[0].text).toBe('state {"id":7}');
  });

  it('falls back to the object tag for unserializable objects', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    console.error(cyclic);
    expect(getConsoleEntries()[0].text).toBe('[object Object]');
    expect(originalError).toHaveBeenCalledWith(cyclic);
  });

  it('records a placeholder when nothing about the value can be read', () => {
    const trap = new Proxy(
      {},
      {
        get(): never {
          throw new Error('trap');
        },
        getOwnPropertyDescriptor(): never {
          throw new Error('trap');
        },
        ownKeys(): never {
          throw new Error('trap');
        }
      }
    );
    expect(() => console.error(trap)).not.toThrow();
    expect(getConsoleEntries()[0].text).toBe('[unserializable]');
    expect(originalError).toHaveBeenCalledTimes(1);
  });

  it('keeps the name, message and stack of an Error', () => {
    const err = new TypeError('x is not a function');
    console.error(err);
    const text = getConsoleEntries()[0].text;
    expect(text.startsWith('TypeError: x is not a function\n')).toBe(true);
    expect(text).toContain(err.stack!.split('\n')[1].trim());
  });

  it('does not repeat the message line when the stack already starts with it', () => {
    const err = new Error('boom');
    err.stack = 'Error: boom\n    at http://x.test/app.js:1:2';
    console.error(err);
    expect(getConsoleEntries()[0].text).toBe('Error: boom\n    at http://x.test/app.js:1:2');
  });

  it('prefixes the message when the stack holds frames only', () => {
    const err = new TypeError('x');
    err.stack = 'fn@http://x.test/app.js:1:2';
    console.error(err);
    expect(getConsoleEntries()[0].text).toBe('TypeError: x\nfn@http://x.test/app.js:1:2');
  });

  it('clamps long entries to the schema limit', () => {
    console.warn('w'.repeat(5000));
    const text = getConsoleEntries()[0].text;
    expect(CONSOLE_TEXT_MAX).toBe(2000);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text.endsWith('...')).toBe(true);
  });

  it('does not recurse when formatting logs to the console', () => {
    const noisy = {
      toJSON(): string {
        console.error('logged while formatting');
        return 'noisy';
      }
    };
    console.error(noisy);
    expect(originalError).toHaveBeenCalledWith('logged while formatting');
    expect(originalError).toHaveBeenCalledWith(noisy);
    expect(getConsoleEntries().map((e) => e.text)).toEqual(['"noisy"']);
  });

  it('records uncaught errors from window error events', () => {
    const err = new TypeError('Failed to fetch');
    window.dispatchEvent(
      new ErrorEvent('error', { error: err, message: err.message, filename: 'https://app.test/main.js', lineno: 12, colno: 5 })
    );
    const entry = getConsoleEntries()[0];
    expect(entry.level).toBe('error');
    expect(entry.text).toContain('TypeError: Failed to fetch');
    expect(entry.text).toContain('https://app.test/main.js:12:5');
  });

  it('records the message when an error event carries no error object', () => {
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }));
    expect(getConsoleEntries()[0]).toMatchObject({ level: 'error', text: 'Script error.' });
  });

  it('ignores error events that are not script errors', () => {
    window.dispatchEvent(new Event('error'));
    const img = document.createElement('img');
    document.body.appendChild(img);
    img.dispatchEvent(new Event('error'));
    img.remove();
    expect(getConsoleEntries()).toHaveLength(0);
  });

  it('records unhandled promise rejections', () => {
    window.dispatchEvent(new TestRejectionEvent(new Error('nope')));
    window.dispatchEvent(new TestRejectionEvent({ code: 'E_DENIED' }));
    const texts = getConsoleEntries().map((e) => e.text);
    expect(getConsoleEntries().every((e) => e.level === 'error')).toBe(true);
    expect(texts[0].startsWith('Unhandled rejection: Error: nope')).toBe(true);
    expect(texts[1]).toBe('Unhandled rejection: {"code":"E_DENIED"}');
  });

  it('wraps the console once when a second bundle copy installs capture', async () => {
    const wrapped = console.error;
    vi.resetModules();
    const copy = await import('./consoleRing');
    copy.installConsoleCapture();
    expect(console.error).toBe(wrapped);
    console.error('from the host');
    expect(getConsoleEntries().filter((e) => e.text === 'from the host')).toHaveLength(1);
    expect(copy.getConsoleEntries()).toEqual(getConsoleEntries());
    expect(originalError).toHaveBeenCalledTimes(1);
  });

  it('still wraps console.warn when the page made console.error read-only', async () => {
    const scope = globalThis as unknown as Record<symbol, unknown>;
    const savedStore = scope[CONSOLE_KEY];
    const errorDescriptor = Object.getOwnPropertyDescriptor(console, 'error')!;
    const warnDescriptor = Object.getOwnPropertyDescriptor(console, 'warn')!;
    const addWindowListener = window.addEventListener.bind(window);
    const blocked: string[] = [];
    vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'error' || type === 'unhandledrejection') {
        blocked.push(type);
        throw new Error('listeners locked');
      }
      addWindowListener(type, listener, options);
    }) as typeof window.addEventListener);
    delete scope[CONSOLE_KEY];
    Object.defineProperty(console, 'error', { ...errorDescriptor, writable: false });
    try {
      vi.resetModules();
      const copy = await import('./consoleRing');
      expect(() => copy.installConsoleCapture()).not.toThrow();
      expect(blocked).toEqual(['error', 'unhandledrejection']);
      expect(console.error).toBe(errorDescriptor.value);
      expect(console.warn).not.toBe(warnDescriptor.value);
      console.warn('still captured');
      expect(copy.getConsoleEntries().some((entry) => entry.level === 'warn' && entry.text === 'still captured')).toBe(true);
      expect(originalWarn).toHaveBeenCalledWith('still captured');
    } finally {
      Object.defineProperty(console, 'error', errorDescriptor);
      Object.defineProperty(console, 'warn', warnDescriptor);
      scope[CONSOLE_KEY] = savedStore;
    }
  });
});
