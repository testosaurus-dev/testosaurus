import { el } from './dom';
import type { El } from './dom';

export type SkeletonShape = 'inbox' | 'pane' | 'settings';
export type LoadPhase = 'idle' | 'loading' | 'skeleton' | 'error' | 'done';

export const SKELETON_DELAY_MS = 300;
export const SKELETON_MIN_VISIBLE_MS = 400;
export const SKELETON_PULSE_LIMIT_MS = 10_000;
export const RETRY_BACKOFF_SECONDS: readonly number[] = [20, 40, 80];
export const RETRY_KEY_HINT = 'R';

const COUNTDOWN_TICK_MS = 1000;
const INBOX_ROWS = 6;
const SETTINGS_PAIRS = 4;
const PANE_PARAGRAPH_WIDTHS = ['100%', '92%', '64%'];

function stub(className: string, width?: string): El {
  return el('span', { class: `skel-block ${className}`, ...(width ? { style: `width:${width}` } : {}) });
}

function inboxRow(): El {
  return el('div', { class: 'skel-row' }, [
    stub('skel-rank'),
    stub('skel-meter'),
    el('div', { class: 'skel-lines' }, [stub('skel-line', '70%'), stub('skel-line', '40%')]),
    stub('skel-count')
  ]);
}

function paneBlock(): El {
  return el('div', { class: 'skel-pane' }, [
    stub('skel-heading', '60%'),
    stub('skel-meta', '35%'),
    ...PANE_PARAGRAPH_WIDTHS.map((width) => stub('skel-line', width))
  ]);
}

function settingsPair(): El {
  return el('div', { class: 'skel-pair' }, [stub('skel-label'), stub('skel-field')]);
}

export function skeletonBlock(shape: SkeletonShape, count?: number): El {
  const children = shape === 'inbox'
    ? Array.from({ length: count ?? INBOX_ROWS }, inboxRow)
    : shape === 'pane'
      ? [paneBlock()]
      : Array.from({ length: count ?? SETTINGS_PAIRS }, settingsPair);
  return el('div', { class: `skel skel-${shape}`, 'aria-hidden': 'true', 'data-shape': shape }, children);
}

export interface LoadErrorCopy {
  failureText: string;
  hintText?: string;
  retryingText?: (seconds: number) => string;
  retryLabel?: string;
}

export interface LoadErrorBlock {
  element: El;
  retryButton: HTMLButtonElement;
  setSeconds: (seconds: number | null) => void;
  setRetrying: (retrying: boolean) => void;
}

export const DEFAULT_LOAD_HINT = 'Check your connection.';
export const DEFAULT_RETRY_LABEL = 'retry';

export function defaultRetryingText(seconds: number): string {
  return `Retrying in ${seconds} s.`;
}

export function loadErrorBlock(copy: LoadErrorCopy, onRetry: () => void): LoadErrorBlock {
  const hint = copy.hintText ?? DEFAULT_LOAD_HINT;
  const retryingText = copy.retryingText ?? defaultRetryingText;
  const detail = el('p', { class: 'load-error-detail', 'aria-live': 'off', text: hint });
  const retryButton = el('button', { type: 'button', class: 'load-error-retry', 'aria-keyshortcuts': RETRY_KEY_HINT.toLowerCase() }, [
    el('span', { class: 'load-error-retry-label', text: copy.retryLabel ?? DEFAULT_RETRY_LABEL }),
    el('span', { class: 'load-error-hint', 'aria-hidden': 'true', text: RETRY_KEY_HINT })
  ]);
  retryButton.addEventListener('click', onRetry);
  const element = el('div', { class: 'load-error', role: 'alert' }, [
    el('p', { class: 'load-error-title' }, [
      el('span', { class: 'load-error-mark', 'aria-hidden': 'true', text: '✗' }),
      el('span', { class: 'load-error-text', text: ` ${copy.failureText}` })
    ]),
    detail,
    retryButton
  ]);
  return {
    element,
    retryButton,
    setSeconds: (seconds) => { detail.textContent = seconds === null ? hint : `${hint} ${retryingText(seconds)}`; },
    setRetrying: (retrying) => {
      if (retrying) retryButton.setAttribute('aria-disabled', 'true');
      else retryButton.removeAttribute('aria-disabled');
    }
  };
}

export function retryDelaySeconds(failures: number): number {
  return RETRY_BACKOFF_SECONDS[Math.min(Math.max(failures, 1), RETRY_BACKOFF_SECONDS.length) - 1];
}

export interface LoadControllerOptions<T> extends LoadErrorCopy {
  container: HTMLElement;
  shape: SkeletonShape;
  loadingLabel: string;
  load: (signal: AbortSignal) => Promise<T>;
  render: (data: T) => void;
  rows?: number;
  onFailure?: (error: unknown) => void;
}

export interface LoadController {
  run: () => Promise<void>;
  retryNow: () => void;
  dispose: () => void;
  phase: () => LoadPhase;
}

export function createLoadController<T>(options: LoadControllerOptions<T>): LoadController {
  const { container } = options;
  const timers = new Map<string, number>();
  let generation = 0;
  let phase: LoadPhase = 'idle';
  let failures = 0;
  let shownAt = 0;
  let abort: AbortController | null = null;
  let status: El | null = null;
  let errorBlock: LoadErrorBlock | null = null;

  const schedule = (name: string, callback: () => void, delayMs: number): void => {
    window.clearTimeout(timers.get(name));
    timers.set(name, window.setTimeout(() => {
      timers.delete(name);
      callback();
    }, delayMs));
  };
  const cancel = (name: string): void => {
    window.clearTimeout(timers.get(name));
    timers.delete(name);
  };
  const cancelAll = (): void => {
    for (const name of Array.from(timers.keys())) cancel(name);
  };

  const clearBusy = (): void => {
    container.removeAttribute('aria-busy');
    status?.remove();
    status = null;
    cancel('pulse');
  };

  const showSkeleton = (): void => {
    if (phase !== 'loading') return;
    phase = 'skeleton';
    errorBlock = null;
    const block = skeletonBlock(options.shape, options.rows);
    status = el('span', { class: 'sr-only', role: 'status', text: options.loadingLabel });
    container.setAttribute('aria-busy', 'true');
    container.replaceChildren(block, status);
    shownAt = Date.now();
    schedule('pulse', () => block.classList.add('skel-still'), SKELETON_PULSE_LIMIT_MS);
  };

  const whenVisibleLongEnough = (mine: number, apply: () => void): void => {
    if (mine !== generation) return;
    cancel('delay');
    const remaining = phase === 'skeleton' ? shownAt + SKELETON_MIN_VISIBLE_MS - Date.now() : 0;
    if (remaining > 0) schedule('minimum', () => { if (mine === generation) apply(); }, remaining);
    else apply();
  };

  const startCountdown = (seconds: number): void => {
    let left = seconds;
    errorBlock?.setSeconds(left);
    const tick = (): void => {
      left -= 1;
      if (left <= 0) {
        void run();
        return;
      }
      errorBlock?.setSeconds(left);
      schedule('countdown', tick, COUNTDOWN_TICK_MS);
    };
    schedule('countdown', tick, COUNTDOWN_TICK_MS);
  };

  const showError = (error: unknown): void => {
    clearBusy();
    failures += 1;
    phase = 'error';
    options.onFailure?.(error);
    const block = loadErrorBlock(options, retryNow);
    errorBlock = block;
    container.replaceChildren(block.element);
    startCountdown(retryDelaySeconds(failures));
  };

  const showData = (data: T): void => {
    clearBusy();
    failures = 0;
    errorBlock = null;
    phase = 'done';
    options.render(data);
  };

  function run(): Promise<void> {
    abort?.abort();
    cancelAll();
    generation += 1;
    const mine = generation;
    abort = new AbortController();
    errorBlock?.setSeconds(null);
    errorBlock?.setRetrying(true);
    phase = 'loading';
    schedule('delay', showSkeleton, SKELETON_DELAY_MS);
    return options.load(abort.signal).then(
      (data) => whenVisibleLongEnough(mine, () => showData(data)),
      (error: unknown) => whenVisibleLongEnough(mine, () => showError(error))
    );
  }

  function retryNow(): void {
    if (phase === 'loading' || phase === 'skeleton') return;
    void run();
  }

  const dispose = (): void => {
    generation += 1;
    abort?.abort();
    abort = null;
    cancelAll();
    clearBusy();
    errorBlock = null;
    phase = 'idle';
  };

  return { run, retryNow, dispose, phase: () => phase };
}
