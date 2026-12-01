import { el } from './dom';
import { AuthError } from './http';
import { failureCard } from './console-overview-parts';
import { retryDelaySeconds } from './skeleton';

const COUNTDOWN_TICK_MS = 1000;

export type Outcome<T> = { ok: true; data: T } | { ok: false; error: unknown; auth: boolean };

export interface SlotSpec<T> {
  heading: string;
  id: string;
  className?: string;
  failureText: string;
  signal: AbortSignal;
  onAuth: () => void;
  load: (signal: AbortSignal) => Promise<T>;
  show: (data: T) => HTMLElement | null;
}

export interface Slot<T> {
  host: HTMLElement;
  data: () => T | undefined;
  attempt: () => Promise<Outcome<T>>;
  paint: (outcome: Outcome<T>) => void;
  reload: (quiet: boolean) => Promise<void>;
  rerender: () => void;
  dispose: () => void;
}

function focusedIn(host: HTMLElement): Element | null {
  const root = host.getRootNode() as Document | ShadowRoot;
  const active = root.activeElement;
  return active && host.contains(active) ? active : null;
}

function selectorOf(node: Element): string {
  const href = node.getAttribute('href');
  const tag = node.tagName.toLowerCase();
  if (href !== null) return `${tag}[href="${CSS.escape(href)}"]`;
  return node.className ? `${tag}.${node.className.trim().split(/\s+/).map((name) => CSS.escape(name)).join('.')}` : tag;
}

export function createSlot<T>(spec: SlotSpec<T>): Slot<T> {
  const host = el('div', { class: 'cxo-slot' });
  let last: T | undefined;
  let failures = 0;
  let generation = 0;
  let timer = 0;
  let retrying: ((retrying: boolean) => void) | null = null;

  const stopTimer = (): void => {
    window.clearTimeout(timer);
    timer = 0;
  };

  const attempt = async (): Promise<Outcome<T>> => {
    try {
      return { ok: true, data: await spec.load(spec.signal) };
    } catch (error) {
      const auth = error instanceof AuthError;
      if (auth) spec.onAuth();
      return { ok: false, error, auth };
    }
  };

  const showData = (data: T): void => {
    const focused = focusedIn(host);
    const target = focused ? selectorOf(focused) : null;
    const node = spec.show(data);
    host.replaceChildren(...(node ? [node] : []));
    if (target) host.querySelector<HTMLElement>(target)?.focus();
  };

  const countdown = (setSeconds: (seconds: number | null) => void): void => {
    let left = retryDelaySeconds(failures);
    setSeconds(left);
    const tick = (): void => {
      left -= 1;
      if (left <= 0) {
        void reload(false);
        return;
      }
      setSeconds(left);
      timer = window.setTimeout(tick, COUNTDOWN_TICK_MS);
    };
    timer = window.setTimeout(tick, COUNTDOWN_TICK_MS);
  };

  const paint = (outcome: Outcome<T>): void => {
    stopTimer();
    if (outcome.ok) {
      failures = 0;
      retrying = null;
      last = outcome.data;
      showData(outcome.data);
      return;
    }
    if (outcome.auth || spec.signal.aborted) return;
    failures += 1;
    const failure = failureCard(spec.heading, spec.id, spec.failureText, () => void reload(false));
    if (spec.className) failure.element.classList.add(spec.className);
    retrying = failure.error.setRetrying;
    host.replaceChildren(failure.element);
    countdown(failure.error.setSeconds);
  };

  async function reload(quiet: boolean): Promise<void> {
    generation += 1;
    const mine = generation;
    stopTimer();
    retrying?.(true);
    const outcome = await attempt();
    if (mine !== generation || spec.signal.aborted) return;
    if (!outcome.ok && quiet && last !== undefined) return;
    paint(outcome);
  }

  return {
    host,
    data: () => last,
    attempt,
    paint,
    reload,
    rerender: () => {
      if (last !== undefined) showData(last);
    },
    dispose: () => {
      generation += 1;
      stopTimer();
    }
  };
}
