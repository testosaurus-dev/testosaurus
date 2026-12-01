// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { MOTION_STORAGE_KEY, applyMotion, readMotion, saveMotion } from './console-motion';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); }
  };
}

const throwing = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
  removeItem: () => { throw new Error('blocked'); }
};

describe('motion preference', () => {
  it('reads reduced only when the stored value is exactly reduced', () => {
    expect(readMotion(memoryStorage({ [MOTION_STORAGE_KEY]: 'reduced' }))).toBe('reduced');
    for (const value of ['system', 'Reduced', 'reduce', 'true', '', ' reduced']) expect(readMotion(memoryStorage({ [MOTION_STORAGE_KEY]: value }))).toBe('system');
    expect(readMotion(memoryStorage())).toBe('system');
  });

  it('falls back to system when storage is missing or throws', () => {
    expect(readMotion(null)).toBe('system');
    expect(readMotion(throwing)).toBe('system');
  });

  it('stores reduced and clears the key for system', () => {
    const storage = memoryStorage();
    saveMotion('reduced', storage);
    expect(storage.getItem(MOTION_STORAGE_KEY)).toBe('reduced');
    saveMotion('system', storage);
    expect(storage.getItem(MOTION_STORAGE_KEY)).toBeNull();
  });

  it('never throws on a storage that refuses writes, or on no storage', () => {
    expect(() => saveMotion('reduced', throwing)).not.toThrow();
    expect(() => saveMotion('system', throwing)).not.toThrow();
    expect(() => saveMotion('reduced', null)).not.toThrow();
  });

  it('sets and removes the host attribute', () => {
    const host = document.createElement('div');
    applyMotion(host, 'reduced');
    expect(host.getAttribute('data-motion')).toBe('reduced');
    applyMotion(host, 'system');
    expect(host.hasAttribute('data-motion')).toBe(false);
    applyMotion(host, 'system');
    expect(host.hasAttribute('data-motion')).toBe(false);
  });
});
