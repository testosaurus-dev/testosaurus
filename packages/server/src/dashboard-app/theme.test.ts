import { describe, expect, it } from 'vitest';
import { readAppearance, resolveAppearance, saveAppearance } from './theme';

describe('dashboard appearance', () => {
  it('uses system appearance until a user chooses a mode', () => {
    const storage = { getItem: () => null, setItem: () => {} };
    expect(readAppearance(storage)).toBe('system');
    expect(resolveAppearance('system', true)).toBe('dark');
    expect(resolveAppearance('system', false)).toBe('light');
    expect(resolveAppearance('light', true)).toBe('light');
  });

  it('persists an explicit choice and tolerates unavailable storage', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    saveAppearance('dark', storage);
    expect(readAppearance(storage)).toBe('dark');
    saveAppearance('system', storage);
    expect(readAppearance(storage)).toBe('system');
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readAppearance(blocked)).toBe('system');
    expect(() => saveAppearance('light', blocked)).not.toThrow();
  });

  it('ignores stale or malformed preference values', () => {
    expect(readAppearance({ getItem: () => 'sepia' })).toBe('system');
  });
});
