// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type LoadChunk = typeof import('./load-chunk');
type State = typeof import('./state');

const LOAD_ERRORS = [
  'Failed to fetch dynamically imported module: https://testosaurus.dev/dashboard/chunks/console-shell-AB12CD34.js',
  'Importing a module script failed.',
  'error loading dynamically imported module: https://testosaurus.dev/dashboard/chunks/console-shell-AB12CD34.js',
  'Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".'
];

let chunk: LoadChunk;
let state: State;
let reload: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  chunk = await import('./load-chunk');
  state = await import('./state');
});

beforeEach(() => {
  sessionStorage.clear();
  reload = vi.fn();
  vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
});

afterEach(() => {
  state.setNavigationGuard(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function rejecting(message: string): () => Promise<never> {
  return () => Promise.reject(new TypeError(message));
}

async function outcome(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('loadChunk', () => {
  it('resolves with what the loader resolves with and never touches the marker', async () => {
    const value = { screen: 1 };
    await expect(chunk.loadChunk(() => Promise.resolve(value))).resolves.toBe(value);
    expect(sessionStorage.getItem(chunk.CHUNK_RELOAD_KEY)).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(LOAD_ERRORS)('treats "%s" as a stale chunk', async (message) => {
    const error = await outcome(() => chunk.loadChunk(rejecting(message)));
    expect(error).toBeInstanceOf(chunk.StaleChunkError);
    expect((error as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    new TypeError('x is not a function'),
    new Error('Failed to fetch'),
    new SyntaxError('Unexpected token'),
    'boom',
    undefined
  ])('rethrows %s unchanged and does not reload', async (failure) => {
    const error = await outcome(() => chunk.loadChunk(() => Promise.reject(failure)));
    expect(error).toBe(failure);
    expect(reload).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(chunk.CHUNK_RELOAD_KEY)).toBeNull();
  });

  it('writes the marker and asks the navigation guard once, with a proceed that reloads', async () => {
    const asked: Array<() => void> = [];
    state.setNavigationGuard((proceed) => {
      asked.push(proceed);
    });
    const before = Date.now();
    const error = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect((error as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(true);
    expect(asked).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
    const stored = Number(sessionStorage.getItem(chunk.CHUNK_RELOAD_KEY));
    expect(stored).toBeGreaterThanOrEqual(before);
    expect(stored).toBeLessThanOrEqual(Date.now());
    asked[0]();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads straight away when no guard is set', async () => {
    await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[1])));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again within a minute and reports reloading false', async () => {
    sessionStorage.setItem(chunk.CHUNK_RELOAD_KEY, String(Date.now() - 30_000));
    const error = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect(error).toBeInstanceOf(chunk.StaleChunkError);
    expect((error as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads again when the marker is older than a minute and replaces it', async () => {
    const old = Date.now() - 90_000;
    sessionStorage.setItem(chunk.CHUNK_RELOAD_KEY, String(old));
    const error = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect((error as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(Number(sessionStorage.getItem(chunk.CHUNK_RELOAD_KEY))).toBeGreaterThan(old);
  });

  it('counts a marker that is not a number as no marker', async () => {
    sessionStorage.setItem(chunk.CHUNK_RELOAD_KEY, 'yesterday');
    const error = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect((error as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads once per minute, not per failing chunk, when two chunks fail together', async () => {
    const first = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    const second = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect((first as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(true);
    expect((second as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('still tries one reload and does not crash when storage throws on read and on write', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const error = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect(error).toBeInstanceOf(chunk.StaleChunkError);
    expect((error as InstanceType<typeof chunk.StaleChunkError>).reloading).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the person declines the guard, and leaves the stale error to the caller', async () => {
    state.setNavigationGuard(() => undefined);
    const error = await outcome(() => chunk.loadChunk(rejecting(LOAD_ERRORS[0])));
    expect(error).toBeInstanceOf(chunk.StaleChunkError);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never retries the loader', async () => {
    const loader = vi.fn(rejecting(LOAD_ERRORS[0]));
    await outcome(() => chunk.loadChunk(loader));
    expect(loader).toHaveBeenCalledTimes(1);
  });
});

describe('reloadThroughGuard', () => {
  it('asks the guard each time and reloads only when it proceeds', () => {
    const asked: Array<() => void> = [];
    state.setNavigationGuard((proceed) => {
      asked.push(proceed);
    });
    chunk.reloadThroughGuard();
    chunk.reloadThroughGuard();
    expect(asked).toHaveLength(2);
    expect(reload).not.toHaveBeenCalled();
    asked[1]();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
