import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isWelcomeDucked, isWelcomeSeen, markWelcomeDucked, markWelcomeSeen, shouldShowWelcome } from './welcome';

const KEY = 'testosaurus:welcome-seen';
const DUCK_KEY = 'testosaurus:welcome-ducked';

describe('welcome', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('returns true when nothing is stored', () => {
    expect(shouldShowWelcome()).toBe(true);
  });

  it('returns false when the welcome was already seen', () => {
    localStorage.setItem(KEY, 'true');
    expect(shouldShowWelcome()).toBe(false);
    expect(isWelcomeSeen()).toBe(true);
  });

  it('returns false when the launcher was ducked for the session', () => {
    sessionStorage.setItem(DUCK_KEY, 'true');
    expect(shouldShowWelcome()).toBe(false);
    expect(isWelcomeDucked()).toBe(true);
  });

  it('markWelcomeSeen writes true', () => {
    markWelcomeSeen();
    expect(localStorage.getItem(KEY)).toBe('true');
  });

  it('markWelcomeDucked writes the session flag without marking seen', () => {
    markWelcomeDucked();
    expect(sessionStorage.getItem(DUCK_KEY)).toBe('true');
    expect(isWelcomeSeen()).toBe(false);
  });

  it('stays quiet when storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('sessionStorage', undefined);
    expect(shouldShowWelcome()).toBe(false);
    expect(() => markWelcomeSeen()).not.toThrow();
    expect(() => markWelcomeDucked()).not.toThrow();
  });

  it('stays quiet when storage refuses reads and writes', () => {
    const refusing = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('denied', 'QuotaExceededError');
      }
    };
    vi.stubGlobal('localStorage', refusing);
    vi.stubGlobal('sessionStorage', refusing);
    expect(isWelcomeSeen()).toBe(false);
    expect(isWelcomeDucked()).toBe(false);
    expect(() => markWelcomeSeen()).not.toThrow();
    expect(() => markWelcomeDucked()).not.toThrow();
  });

  it('shows the welcome when storage reads fine but writes are refused', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } });
    expect(shouldShowWelcome()).toBe(true);
    expect(() => markWelcomeSeen()).not.toThrow();
  });
});
