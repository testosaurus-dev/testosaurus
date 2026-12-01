import { loadErrorBlock } from './skeleton';
import { guardNavigation } from './state';

export const CHUNK_RELOAD_KEY = 'testosaurus.chunkReload';
const CHUNK_RELOAD_WINDOW_MS = 60_000;

const LOAD_ERROR = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|MIME type/;

export class StaleChunkError extends Error {
  readonly reloading: boolean;

  constructor(reloading: boolean, cause: unknown) {
    super('A new version is available.', { cause });
    this.name = 'StaleChunkError';
    this.reloading = reloading;
  }
}

function isLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return LOAD_ERROR.test(message);
}

function markerIsYoung(now: number): boolean {
  try {
    const stored = sessionStorage.getItem(CHUNK_RELOAD_KEY);
    if (stored === null) return false;
    const at = Number(stored);
    return Number.isFinite(at) && Math.abs(now - at) < CHUNK_RELOAD_WINDOW_MS;
  } catch {
    return false;
  }
}

function writeMarker(now: number): void {
  try {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    return;
  }
}

export function reloadThroughGuard(): void {
  guardNavigation(() => window.location.reload());
}

export function staleChunkBlock(): HTMLElement {
  return loadErrorBlock({ failureText: 'A new version is available.', retryLabel: 'Reload' }, reloadThroughGuard).element;
}

export async function loadChunk<T>(loader: () => Promise<T>): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    if (!isLoadError(error)) throw error;
    const now = Date.now();
    if (markerIsYoung(now)) throw new StaleChunkError(false, error);
    writeMarker(now);
    reloadThroughGuard();
    throw new StaleChunkError(true, error);
  }
}
