import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getConsentState, setConsent } from './consent';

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

describe('consent', () => {
  beforeEach(() => localStorage.clear());

  it('is pending before any choice', () => {
    expect(getConsentState()).toBe('pending');
  });

  it('is granted after allow', () => {
    setConsent(true);
    expect(getConsentState()).toBe('granted');
    expect(localStorage.getItem('testosaurus:screenshot-consent')).toBe('true');
  });

  it('is denied after decline', () => {
    setConsent(false);
    expect(getConsentState()).toBe('denied');
  });

  it('does not bring an earlier answer back after the stored one is cleared', () => {
    setConsent(true);
    localStorage.clear();
    expect(getConsentState()).toBe('pending');
  });
});

describe('consent without usable storage', () => {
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
    const { getConsentState: read } = await import('./consent');
    expect(read()).toBe('pending');
  });

  it('remembers an allow for the rest of the page', async () => {
    const { getConsentState: read, setConsent: write } = await import('./consent');
    expect(() => write(true)).not.toThrow();
    expect(read()).toBe('granted');
  });

  it('remembers a decline for the rest of the page', async () => {
    const { getConsentState: read, setConsent: write } = await import('./consent');
    write(false);
    expect(read()).toBe('denied');
  });

  it('follows the latest answer', async () => {
    const { getConsentState: read, setConsent: write } = await import('./consent');
    write(true);
    write(false);
    expect(read()).toBe('denied');
  });

  it('remembers the answer when reads work but writes are refused', async () => {
    restoreStorage();
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const { getConsentState: read, setConsent: write } = await import('./consent');
    write(true);
    expect(read()).toBe('granted');
    vi.restoreAllMocks();
    restoreStorage = blockLocalStorage();
  });

  it('lets a tester withdraw when a full storage refuses writes but still reads the old answer', async () => {
    restoreStorage();
    localStorage.setItem('testosaurus:screenshot-consent', 'true');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const { getConsentState: read, setConsent: write } = await import('./consent');
    expect(read()).toBe('granted');
    write(false);
    expect(read()).toBe('denied');
    vi.restoreAllMocks();
    localStorage.clear();
    restoreStorage = blockLocalStorage();
  });

  it('prefers the stored answer once storage works again', async () => {
    const { getConsentState: read, setConsent: write } = await import('./consent');
    write(true);
    restoreStorage();
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    expect(read()).toBe('denied');
    localStorage.clear();
    restoreStorage = blockLocalStorage();
  });
});
