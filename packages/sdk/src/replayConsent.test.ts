import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getReplayConsent, setReplayConsent } from './replayConsent';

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

describe('replay consent', () => {
  beforeEach(() => localStorage.clear());

  it('is pending before any choice', () => {
    expect(getReplayConsent()).toBe('pending');
  });

  it('is granted after allow', () => {
    setReplayConsent(true);
    expect(getReplayConsent()).toBe('granted');
    expect(localStorage.getItem('testosaurus:replay-consent')).toBe('true');
  });

  it('is denied after decline', () => {
    setReplayConsent(false);
    expect(getReplayConsent()).toBe('denied');
  });

  it('does not bring an earlier answer back after the stored one is cleared', () => {
    setReplayConsent(true);
    localStorage.clear();
    expect(getReplayConsent()).toBe('pending');
  });
});

describe('replay consent without usable storage', () => {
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
    const { getReplayConsent: read } = await import('./replayConsent');
    expect(read()).toBe('pending');
  });

  it('remembers an allow for the rest of the page', async () => {
    const { getReplayConsent: read, setReplayConsent: write } = await import('./replayConsent');
    expect(() => write(true)).not.toThrow();
    expect(read()).toBe('granted');
  });

  it('remembers a decline for the rest of the page', async () => {
    const { getReplayConsent: read, setReplayConsent: write } = await import('./replayConsent');
    write(false);
    expect(read()).toBe('denied');
  });

  it('follows the latest answer', async () => {
    const { getReplayConsent: read, setReplayConsent: write } = await import('./replayConsent');
    write(true);
    write(false);
    expect(read()).toBe('denied');
  });

  it('remembers the answer when reads work but writes are refused', async () => {
    restoreStorage();
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const { getReplayConsent: read, setReplayConsent: write } = await import('./replayConsent');
    write(true);
    expect(read()).toBe('granted');
    vi.restoreAllMocks();
    restoreStorage = blockLocalStorage();
  });

  it('lets a tester withdraw when a full storage refuses writes but still reads the old answer', async () => {
    restoreStorage();
    localStorage.setItem('testosaurus:replay-consent', 'true');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const { getReplayConsent: read, setReplayConsent: write } = await import('./replayConsent');
    expect(read()).toBe('granted');
    write(false);
    expect(read()).toBe('denied');
    vi.restoreAllMocks();
    localStorage.clear();
    restoreStorage = blockLocalStorage();
  });

  it('prefers the stored answer once storage works again', async () => {
    const { getReplayConsent: read, setReplayConsent: write } = await import('./replayConsent');
    write(true);
    restoreStorage();
    localStorage.setItem('testosaurus:replay-consent', 'false');
    expect(read()).toBe('denied');
    localStorage.clear();
    restoreStorage = blockLocalStorage();
  });
});
