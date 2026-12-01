import { authHeading } from './console-canvas';
import type { Canvas } from './console-canvas';
import { TITLE_SUFFIX } from './console-auth-entry';
import type { ConsoleAuthHost } from './console-front';
import { el } from './dom';
import { button, setButtonLoading } from './ui';

export type Reach = 'reachable' | 'signed-in' | 'unreachable' | 'closed';

const SESSION_URL = '/api/auth/get-session';
const COUNTDOWN_SECONDS = 20;
const TICK_MS = 1000;
const SERVER_ERROR_STATUS = 500;
const TITLE = "Can't reach Testosaurus";

let restartedOnce = false;

export function allowSignedInRestart(): boolean {
  if (restartedOnce) return false;
  restartedOnce = true;
  return true;
}

export async function probeSession(signal: AbortSignal): Promise<Reach> {
  try {
    const response = await fetch(SESSION_URL, { credentials: 'same-origin', signal });
    if (response.status >= SERVER_ERROR_STATUS) return 'unreachable';
    if (response.status === 401) return 'reachable';
    let body: { user?: unknown } | null = null;
    try {
      body = (await response.json()) as { user?: unknown } | null;
    } catch {
      body = null;
    }
    return body?.user ? 'signed-in' : 'reachable';
  } catch {
    return signal.aborted ? 'closed' : 'unreachable';
  }
}

function countdownText(seconds: number): string {
  return `Check your connection. Retrying in ${seconds} s.`;
}

export function renderUnreachable(host: ConsoleAuthHost, canvas: Canvas): void {
  const signal = host.signal;
  document.title = `${TITLE}${TITLE_SUFFIX}`;
  const heading = authHeading("can't reach testosaurus", null);
  const body = el('p', { class: 'cxl-promise', id: 'auth-unreachable-body' });
  const retryButton = button({ label: 'Retry now', hint: '⏎', variant: 'primary', size: 'large', id: 'auth-retry' });
  const card = el('div', { class: 'cxl-unreachable' }, [heading, body, retryButton]);
  if (canvas.terminal) canvas.terminal.element.hidden = true;
  canvas.setNote(null);
  canvas.setSwitchLink(null);
  canvas.foot.replaceChildren();
  canvas.paper.replaceChildren(card);

  let remaining = COUNTDOWN_SECONDS;
  let ticker: number | undefined;
  let retrying = false;

  const stop = (): void => {
    window.clearInterval(ticker);
  };
  const paint = (): void => {
    body.textContent = countdownText(remaining);
  };
  const retry = (): void => {
    if (retrying || signal.aborted) return;
    retrying = true;
    window.clearInterval(ticker);
    body.textContent = 'Trying again…';
    setButtonLoading(retryButton, true);
    host.restart();
  };
  const arm = (): void => {
    remaining = COUNTDOWN_SECONDS;
    paint();
    window.clearInterval(ticker);
    ticker = window.setInterval(() => {
      if (signal.aborted || !host.isLive()) {
        stop();
        return;
      }
      if (document.visibilityState === 'hidden') return;
      remaining -= 1;
      if (remaining <= 0) {
        retry();
        return;
      }
      paint();
    }, TICK_MS);
  };

  retryButton.addEventListener('click', retry);
  card.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return;
    event.preventDefault();
    retry();
  });
  signal.addEventListener('abort', stop, { once: true });
  arm();
  heading.querySelector<HTMLElement>('h1')?.focus();
}
