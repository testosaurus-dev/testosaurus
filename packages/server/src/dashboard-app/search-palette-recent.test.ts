// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { RECENT_LIMIT, readRecent, recentKeyFor, recordRecent } from './search-palette-recent';
import type { RecentEntry } from './search-palette-recent';

const KEY = recentKeyFor('u1');

function memoryStorage(initial?: string): Storage {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(KEY, initial);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
    key: () => null,
    get length() { return data.size; }
  } as Storage;
}

const page = (key: string): RecentEntry => ({ kind: 'page', key, label: key, context: 'Settings' });
const issue = (id: string, title = `Issue ${id}`): RecentEntry => ({ kind: 'issue', id, projectId: 'p1', title, severity: 'high' });

describe('recent store', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stores the newest entry first', () => {
    const storage = memoryStorage();
    recordRecent(page('a'), storage, KEY);
    recordRecent(issue('i1'), storage, KEY);
    expect(readRecent(storage, KEY)).toEqual([issue('i1'), page('a')]);
  });

  it('keeps at most five entries and drops the oldest', () => {
    const storage = memoryStorage();
    for (const key of ['a', 'b', 'c', 'd', 'e', 'f']) recordRecent(page(key), storage, KEY);
    expect(RECENT_LIMIT).toBe(5);
    expect(readRecent(storage, KEY).map((entry) => (entry.kind === 'page' ? entry.key : entry.id))).toEqual(['f', 'e', 'd', 'c', 'b']);
  });

  it('moves a repeated page or issue to the front instead of duplicating it', () => {
    const storage = memoryStorage();
    recordRecent(page('a'), storage, KEY);
    recordRecent(issue('i1'), storage, KEY);
    recordRecent(page('b'), storage, KEY);
    recordRecent(page('a'), storage, KEY);
    recordRecent(issue('i1', 'Renamed'), storage, KEY);
    const entries = readRecent(storage, KEY);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual(issue('i1', 'Renamed'));
    expect(entries[1]).toEqual(page('a'));
  });

  it('treats a page and an issue with the same text as different entries', () => {
    const storage = memoryStorage();
    recordRecent(page('x'), storage, KEY);
    recordRecent({ kind: 'issue', id: 'x', projectId: null, title: 'X', severity: null }, storage, KEY);
    expect(readRecent(storage, KEY)).toHaveLength(2);
  });

  it('reads malformed JSON as an empty list', () => {
    expect(readRecent(memoryStorage('{not json'), KEY)).toEqual([]);
    expect(readRecent(memoryStorage('{"kind":"page"}'), KEY)).toEqual([]);
    expect(readRecent(memoryStorage('null'), KEY)).toEqual([]);
  });

  it('drops malformed entries and keeps the good ones', () => {
    const stored = JSON.stringify([page('a'), { kind: 'page', key: 3 }, 'text', null, { kind: 'issue', id: 'i1' }, { kind: 'other' }, issue('i2')]);
    expect(readRecent(memoryStorage(stored), KEY)).toEqual([page('a'), issue('i2')]);
  });

  it('recovers when a malformed list is followed by a new record', () => {
    const storage = memoryStorage('garbage');
    recordRecent(page('a'), storage, KEY);
    expect(readRecent(storage, KEY)).toEqual([page('a')]);
  });

  it('survives storage that throws on read or write', () => {
    const throwing = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('quota'); }
    };
    expect(readRecent(throwing, KEY)).toEqual([]);
    expect(() => recordRecent(page('a'), throwing, KEY)).not.toThrow();
  });

  it('survives storage that reads but cannot write', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    expect(() => recordRecent(page('a'), storage, KEY)).not.toThrow();
  });

  it('does nothing with null storage', () => {
    expect(readRecent(null, KEY)).toEqual([]);
    expect(() => recordRecent(page('a'), null, KEY)).not.toThrow();
  });

  it('uses localStorage under the given key by default', () => {
    recordRecent(page('a'), undefined, KEY);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '[]')).toEqual([page('a')]);
    expect(readRecent(undefined, KEY)).toEqual([page('a')]);
    expect(readRecent(undefined, recentKeyFor('u2'))).toEqual([]);
    expect(localStorage.getItem('testosaurus.recent')).toBeNull();
  });

  it('returns an empty list when localStorage itself throws', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new Error('denied'); } });
    try {
      expect(readRecent(undefined, KEY)).toEqual([]);
      expect(() => recordRecent(page('a'), undefined, KEY)).not.toThrow();
    } finally {
      if (real) Object.defineProperty(window, 'localStorage', real);
    }
  });
});
