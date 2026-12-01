// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETUP_LATER_KEY, deferSetup, setupDeferred } from './console-setup-flow';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe('setup deferral', () => {
  it('is off until finish later is chosen in this browser session', () => {
    expect(setupDeferred()).toBe(false);
    deferSetup();
    expect(sessionStorage.getItem(SETUP_LATER_KEY)).toBe('1');
    expect(setupDeferred()).toBe(true);
  });

  it('treats a storage failure as not deferred', () => {
    const refuse = (): never => {
      throw new Error('blocked');
    };
    vi.stubGlobal('sessionStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(() => deferSetup()).not.toThrow();
    expect(setupDeferred()).toBe(false);
  });
});
