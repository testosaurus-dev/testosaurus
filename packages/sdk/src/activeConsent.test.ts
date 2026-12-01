import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getActiveConsent, setActiveConsent } from './activeConsent';

const KEY = 'testosaurus:active-consent';

function blockLocalStorage(): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    }
  });
  return () => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
  };
}

describe('activeConsent', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('returns pending when nothing is stored', () => {
    expect(getActiveConsent()).toBe('pending');
  });

  it('returns granted for "true"', () => {
    localStorage.setItem(KEY, 'true');
    expect(getActiveConsent()).toBe('granted');
  });

  it('returns denied for "false"', () => {
    localStorage.setItem(KEY, 'false');
    expect(getActiveConsent()).toBe('denied');
  });

  it('returns pending for a malformed value', () => {
    localStorage.setItem(KEY, 'maybe');
    expect(getActiveConsent()).toBe('pending');
  });

  it('setActiveConsent(true) stores "true"', () => {
    setActiveConsent(true);
    expect(localStorage.getItem(KEY)).toBe('true');
  });

  it('setActiveConsent(false) stores "false"', () => {
    setActiveConsent(false);
    expect(localStorage.getItem(KEY)).toBe('false');
  });

  it('does not bring an earlier answer back after the stored one is cleared', () => {
    setActiveConsent(true);
    localStorage.clear();
    expect(getActiveConsent()).toBe('pending');
  });
});

describe('activeConsent without usable storage', () => {
  let restoreStorage: () => void;

  beforeEach(() => {
    vi.resetModules();
    restoreStorage = blockLocalStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    restoreStorage();
  });

  it('stays pending until the tester answers', async () => {
    const { getActiveConsent: read } = await import('./activeConsent');
    expect(read()).toBe('pending');
  });

  it('remembers an accept for the rest of the page', async () => {
    const { getActiveConsent: read, setActiveConsent: write } = await import('./activeConsent');
    expect(() => write(true)).not.toThrow();
    expect(read()).toBe('granted');
  });

  it('remembers a decline for the rest of the page', async () => {
    const { getActiveConsent: read, setActiveConsent: write } = await import('./activeConsent');
    write(false);
    expect(read()).toBe('denied');
  });

  it('follows the latest answer so a tester can withdraw', async () => {
    const { getActiveConsent: read, setActiveConsent: write } = await import('./activeConsent');
    write(true);
    write(false);
    expect(read()).toBe('denied');
  });

  it('stays pending when localStorage is missing altogether', async () => {
    restoreStorage();
    vi.stubGlobal('localStorage', undefined);
    const { getActiveConsent: read, setActiveConsent: write } = await import('./activeConsent');
    expect(read()).toBe('pending');
    expect(() => write(true)).not.toThrow();
    expect(read()).toBe('granted');
    vi.unstubAllGlobals();
    restoreStorage = blockLocalStorage();
  });

  it('lets a tester withdraw when a full storage refuses writes but still reads the old answer', async () => {
    restoreStorage();
    localStorage.setItem('testosaurus:active-consent', 'true');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const { getActiveConsent: read, setActiveConsent: write } = await import('./activeConsent');
    expect(read()).toBe('granted');
    write(false);
    expect(read()).toBe('denied');
    vi.restoreAllMocks();
    localStorage.clear();
    restoreStorage = blockLocalStorage();
  });

  it('prefers the stored answer once storage works again', async () => {
    const { getActiveConsent: read, setActiveConsent: write } = await import('./activeConsent');
    write(true);
    restoreStorage();
    localStorage.setItem(KEY, 'false');
    expect(read()).toBe('denied');
    localStorage.clear();
    restoreStorage = blockLocalStorage();
  });
});
