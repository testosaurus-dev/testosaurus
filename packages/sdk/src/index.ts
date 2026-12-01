import { init, open } from './init';

const queueScope = typeof window === 'undefined' ? undefined : (window as unknown as { Testosaurus?: { q?: unknown[] } });
for (const entry of queueScope?.Testosaurus?.q ?? []) {
  if (entry && typeof entry === 'object') {
    init(entry as Parameters<typeof init>[0]).catch((err: unknown) => console.warn('[testosaurus] init failed', err));
  }
}

export { init, open };
