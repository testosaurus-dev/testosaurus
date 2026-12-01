import { createTurnstileState, createTurnstileIframe, createReadyGate, handleTurnstileMessage, settleLostRequest } from './turnstile-host';

const TOKEN_TIMEOUT_MS = 20_000;
const CHALLENGE_TIMEOUT_MS = 120_000;
const MAX_ATTEMPTS = 2;

interface AttemptResult {
  token: string | null;
  retry: boolean;
  failure: 'timeout' | 'reloaded' | null;
}

export interface TurnstileHandle {
  getToken(): Promise<string | null>;
  reset(): void;
  failed: boolean;
  lastError: string | null;
}

export async function createTurnstile(
  sitekey: string | null | undefined,
  container: HTMLElement,
  endpoint: string,
  cdata: string | null
): Promise<TurnstileHandle> {
  if (!sitekey || !cdata) {
    return { getToken: async () => null, reset: () => {}, failed: false, lastError: null };
  }
  const { iframe, expectedOrigin } = createTurnstileIframe(endpoint, sitekey, container, cdata);
  const gate = createReadyGate(() => iframe.contentWindow);
  const state = createTurnstileState();

  const onMessage = (event: MessageEvent): void => {
    handleTurnstileMessage(state, expectedOrigin, gate, container, event);
  };
  window.addEventListener('message', onMessage);
  iframe.addEventListener('load', () => settleLostRequest(state, iframe.contentWindow));

  const requestToken = (gen: number, retry: boolean): Promise<AttemptResult> => {
    const target = iframe.contentWindow;
    if (retry) target?.postMessage({ type: 'reset' }, expectedOrigin);
    target?.postMessage({ type: 'request-token', gen }, expectedOrigin);
    return new Promise((resolve) => {
      let engaged = false;
      const expire = (): void => {
        if (state.pending?.gen === gen) state.pending = null;
        resolve({ token: null, retry: !engaged, failure: 'timeout' });
      };
      let timer = setTimeout(expire, TOKEN_TIMEOUT_MS);
      state.pending = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve({ token: value, retry: false, failure: null });
        },
        lose: () => {
          clearTimeout(timer);
          resolve({ token: null, retry: true, failure: 'reloaded' });
        },
        engage: () => {
          if (engaged) return;
          engaged = true;
          clearTimeout(timer);
          timer = setTimeout(expire, CHALLENGE_TIMEOUT_MS);
        },
        gen,
        target
      };
    });
  };

  return {
    get failed() {
      return state.failed;
    },
    get lastError() {
      return state.lastError;
    },
    getToken: async (): Promise<string | null> => {
      if (state.executing) return state.executing;
      const run = (async (): Promise<string | null> => {
        const gen = state.generation;
        state.lastError = null;
        let result: AttemptResult = { token: null, retry: false, failure: null };
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          const isReady = await gate.waitReady();
          if (!isReady) {
            if (gen === state.generation) {
              state.failed = true;
              state.lastError = 'turnstile iframe did not load (CSP?)';
            }
            return null;
          }
          if (gen !== state.generation) return null;
          result = await requestToken(gen, attempt > 1);
          if (!result.retry) break;
        }
        if (gen === state.generation) {
          if (result.failure === 'timeout') state.lastError = 'timed out waiting for the challenge';
          else if (result.failure === 'reloaded') state.lastError = 'the verification frame reloaded before it answered';
        }
        return result.token || null;
      })();
      state.executing = run;
      try {
        return await run;
      } finally {
        if (state.executing === run) state.executing = null;
      }
    },
    reset: () => {
      const p = state.pending;
      state.pending = null;
      if (p) p.resolve(null);
      state.failed = false;
      state.lastError = null;
      state.generation += 1;
      state.executing = null;
      iframe.contentWindow?.postMessage({ type: 'reset' }, expectedOrigin);
    }
  };
}
