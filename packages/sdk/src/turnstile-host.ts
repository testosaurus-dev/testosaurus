interface PendingToken {
  resolve: (token: string | null) => void;
  lose: () => void;
  engage: () => void;
  gen: number;
  target: Window | null;
}

export interface ReadyGate {
  markReady: (source: MessageEventSource | null) => void;
  isFrame: (source: MessageEventSource | null) => boolean;
  waitReady: () => Promise<boolean>;
}

export interface TurnstileState {
  failed: boolean;
  lastError: string | null;
  executing: Promise<string | null> | null;
  generation: number;
  pending: PendingToken | null;
}

const READY_TIMEOUT_MS = 5000;

export function createTurnstileState(): TurnstileState {
  return { failed: false, lastError: null, executing: null, generation: 0, pending: null };
}

function turnstilePageUrl(endpoint: string, sitekey: string, cdata: string): string {
  return `${endpoint}/turnstile?sitekey=${encodeURIComponent(sitekey)}&cdata=${encodeURIComponent(cdata)}&parent=${encodeURIComponent(location.origin)}`;
}

export function createTurnstileIframe(
  endpoint: string,
  sitekey: string,
  container: HTMLElement,
  cdata: string
): { iframe: HTMLIFrameElement; expectedOrigin: string } {
  const iframeSrc = turnstilePageUrl(endpoint, sitekey, cdata);
  const iframe = document.createElement('iframe');
  iframe.src = iframeSrc;
  iframe.style.border = '0';
  iframe.style.width = '300px';
  iframe.style.height = '65px';
  container.appendChild(iframe);
  const expectedOrigin = new URL(iframeSrc).origin;
  return { iframe, expectedOrigin };
}

export function createReadyGate(currentWindow: () => Window | null): ReadyGate {
  let readySource: MessageEventSource | null = null;
  let waiters: Array<() => void> = [];
  const isReady = (): boolean => readySource !== null && readySource === currentWindow();
  return {
    markReady: (source) => {
      readySource = source;
      const woken = waiters;
      waiters = [];
      for (const wake of woken) wake();
    },
    isFrame: (source) => source !== null && source === currentWindow(),
    waitReady: () =>
      new Promise((resolve) => {
        if (isReady()) {
          resolve(true);
          return;
        }
        const wake = (): void => {
          if (!isReady()) {
            waiters.push(wake);
            return;
          }
          clearTimeout(timer);
          resolve(true);
        };
        const timer = setTimeout(() => {
          waiters = waiters.filter((waiter) => waiter !== wake);
          resolve(false);
        }, READY_TIMEOUT_MS);
        waiters.push(wake);
      })
  };
}

function loseRequest(state: TurnstileState): void {
  const p = state.pending;
  if (!p) return;
  state.pending = null;
  p.lose();
}

export function settleLostRequest(state: TurnstileState, currentWindow: Window | null): void {
  if (state.pending?.target === currentWindow) return;
  loseRequest(state);
}

function handleTokenMessage(
  data: { type?: string; token?: unknown; gen?: unknown; message?: unknown },
  state: TurnstileState
): void {
  const p = state.pending;
  if (!p) return;
  state.pending = null;
  if (p.gen === state.generation && (data.gen === undefined || data.gen === p.gen)) {
    p.resolve(typeof data.token === 'string' ? data.token : null);
  } else {
    p.resolve(null);
  }
}

function handleErrorMessage(
  data: { type?: string; token?: unknown; gen?: unknown; message?: unknown },
  state: TurnstileState
): void {
  const message = typeof data.message === 'string' ? data.message : String(data.message ?? '');
  const p = state.pending;
  if (!p) return;
  state.pending = null;
  if (p.gen === state.generation && (data.gen === undefined || data.gen === p.gen)) {
    state.lastError = message;
    if (message === 'widget failed') state.failed = true;
  }
  p.resolve(null);
}

export function handleTurnstileMessage(
  state: TurnstileState,
  expectedOrigin: string,
  gate: ReadyGate,
  container: HTMLElement,
  event: MessageEvent
): void {
  if (event.origin !== expectedOrigin) return;
  const data = event.data as { type?: string; token?: unknown; message?: unknown; gen?: unknown } | null;
  if (!data || typeof data.type !== 'string') return;
  if (data.type === 'visible') {
    container.classList.add('engaged');
    state.pending?.engage();
    return;
  }
  if (data.type === 'hidden') {
    container.classList.remove('engaged');
    return;
  }
  if (data.type === 'ready') {
    if (gate.isFrame(event.source)) loseRequest(state);
    gate.markReady(event.source);
    return;
  }
  if (data.type === 'token') {
    handleTokenMessage(data, state);
    return;
  }
  if (data.type === 'error') {
    handleErrorMessage(data, state);
  }
}
