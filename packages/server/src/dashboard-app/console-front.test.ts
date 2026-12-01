// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QUEUED_TOAST_KEY, captureLinkMarker, markSessionEnded, queueConsoleToast, takeLinkMarker, takeQueuedConsoleToast, takeSessionEnded } from './console-front';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  takeLinkMarker();
  takeSessionEnded();
  window.history.replaceState({}, '', '/dashboard/');
});

describe('link marker', () => {
  it('strips link=verify from the address and hands it out once', () => {
    window.history.replaceState({}, '', '/dashboard/?link=verify&error=TOKEN_EXPIRED');
    captureLinkMarker();
    expect(window.location.search).toBe('?error=TOKEN_EXPIRED');
    expect(takeLinkMarker()).toBe('verify');
    expect(takeLinkMarker()).toBeNull();
  });

  it('keeps the reset token when it strips link=reset', () => {
    window.history.replaceState({}, '', '/dashboard/?link=reset&token=abc');
    captureLinkMarker();
    expect(window.location.search).toBe('?token=abc');
    expect(takeLinkMarker()).toBe('reset');
  });

  it('strips an unknown marker value and hands out nothing', () => {
    window.history.replaceState({}, '', '/dashboard/?link=other');
    captureLinkMarker();
    expect(window.location.search).toBe('');
    expect(takeLinkMarker()).toBeNull();
  });

  it('removes only the link pair and keeps every other byte of the query and the hash', () => {
    const callback = 'callbackURL=%2Fdashboard%2F%3Fconnect%3DBCDF-GHJK%26agent%3Dclaude-code';
    const others = 'q=a+b&x=(1)!~*&error=TOKEN_EXPIRED';
    window.history.replaceState({}, '', `/dashboard/?${callback}&link=verify&${others}#top`);
    captureLinkMarker();
    expect(window.location.search).toBe(`?${callback}&${others}`);
    expect(window.location.hash).toBe('#top');
    expect(takeLinkMarker()).toBe('verify');
  });

  it('takes the first marker and strips every link pair', () => {
    window.history.replaceState({}, '', '/dashboard/?link=reset&token=abc&link=verify');
    captureLinkMarker();
    expect(window.location.search).toBe('?token=abc');
    expect(takeLinkMarker()).toBe('reset');
  });

  it('leaves an address without a marker untouched', () => {
    window.history.replaceState({}, '', '/dashboard/?view=settings&section=billing');
    const replace = vi.spyOn(window.history, 'replaceState');
    captureLinkMarker();
    expect(replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?view=settings&section=billing');
    expect(takeLinkMarker()).toBeNull();
  });
});

describe('session ended marker', () => {
  it('is handed out once', () => {
    expect(takeSessionEnded()).toBe(false);
    markSessionEnded();
    expect(takeSessionEnded()).toBe(true);
    expect(takeSessionEnded()).toBe(false);
  });
});

describe('queued console toast', () => {
  it('round-trips one toast through sessionStorage and clears it', () => {
    queueConsoleToast("password changed · you're signed in", 'done');
    expect(takeQueuedConsoleToast()).toEqual({ message: "password changed · you're signed in", tone: 'done' });
    expect(takeQueuedConsoleToast()).toBeNull();
    expect(sessionStorage.getItem(QUEUED_TOAST_KEY)).toBeNull();
  });

  it('ignores malformed values', () => {
    sessionStorage.setItem(QUEUED_TOAST_KEY, '{"message":1,"tone":"done"}');
    expect(takeQueuedConsoleToast()).toBeNull();
    sessionStorage.setItem(QUEUED_TOAST_KEY, '{"message":"x","tone":"loud"}');
    expect(takeQueuedConsoleToast()).toBeNull();
    sessionStorage.setItem(QUEUED_TOAST_KEY, 'not json');
    expect(takeQueuedConsoleToast()).toBeNull();
  });

  it('treats a storage failure as no stored value', () => {
    const refuse = (): never => {
      throw new Error('blocked');
    };
    vi.stubGlobal('sessionStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(() => queueConsoleToast('x', 'done')).not.toThrow();
    expect(takeQueuedConsoleToast()).toBeNull();
  });
});
