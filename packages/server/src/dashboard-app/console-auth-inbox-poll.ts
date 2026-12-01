import { getSession } from './auth-api';
import type { SessionUser } from './auth-api';

export const SESSION_POLL_MS = 3000;
const COUNTDOWN_TICK_MS = 1000;

export interface SessionWatchOptions {
  signal: AbortSignal;
  isLive: () => boolean;
  onSession: (user: SessionUser) => void;
  onError: (error: unknown) => void;
}

export function watchSession(options: SessionWatchOptions): void {
  const { signal } = options;
  let timer: number | undefined;
  let asking = false;
  let done = false;
  const stopped = (): boolean => done || signal.aborted || !options.isLive();
  const visible = (): boolean => document.visibilityState !== 'hidden';
  const schedule = (): void => {
    window.clearTimeout(timer);
    if (stopped() || !visible()) return;
    timer = window.setTimeout(ask, SESSION_POLL_MS);
  };
  function ask(): void {
    window.clearTimeout(timer);
    if (stopped() || !visible()) return;
    if (asking) return;
    asking = true;
    getSession().then((session) => {
      asking = false;
      if (stopped()) return;
      if (!session) {
        schedule();
        return;
      }
      done = true;
      try {
        options.onSession(session);
      } catch (error) {
        options.onError(error);
      }
    }, () => {
      asking = false;
      schedule();
    });
  }
  const onVisible = (): void => {
    if (visible()) ask();
    else window.clearTimeout(timer);
  };
  document.addEventListener('visibilitychange', onVisible, { signal });
  window.addEventListener('focus', ask, { signal });
  signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
  schedule();
}

export interface CountdownOptions {
  signal: AbortSignal;
  until: number;
  paint: (seconds: number) => void;
  done: () => void;
}

export function runCountdown(options: CountdownOptions): void {
  const own = new AbortController();
  const stop = (): void => own.abort();
  options.signal.addEventListener('abort', stop, { once: true });
  let timer: number | undefined;
  const step = (): void => {
    window.clearTimeout(timer);
    if (own.signal.aborted) return;
    const seconds = Math.ceil((options.until - Date.now()) / 1000);
    if (seconds <= 0) {
      stop();
      options.signal.removeEventListener('abort', stop);
      options.done();
      return;
    }
    options.paint(seconds);
    if (document.visibilityState === 'hidden') return;
    timer = window.setTimeout(step, COUNTDOWN_TICK_MS);
  };
  own.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
  document.addEventListener('visibilitychange', step, { signal: own.signal });
  step();
}
