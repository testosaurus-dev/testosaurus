import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmitPayload } from '@testosaurus/shared';
import { submitFlow } from './submit-flow';
import type { Transport } from './transport';
import { createTurnstile } from './turnstile';

const ENDPOINT = 'https://w.test';

let frame: HTMLIFrameElement | null = null;

function reloadFrame(iframe: HTMLIFrameElement): ReturnType<typeof vi.fn> {
  const postMessage = vi.fn();
  Object.defineProperty(iframe, 'contentWindow', { configurable: true, value: { postMessage } as unknown as Window });
  return postMessage;
}

function stubIframe(): { postMessage: ReturnType<typeof vi.fn>; iframe: HTMLIFrameElement } {
  const originalCreateElement = document.createElement.bind(document);
  const iframe = originalCreateElement('iframe');
  const postMessage = reloadFrame(iframe);
  frame = iframe;
  vi.spyOn(document, 'createElement').mockImplementation(
    ((tag: string) => (tag === 'iframe' ? (iframe as unknown as HTMLElement) : originalCreateElement(tag))) as unknown as typeof document.createElement
  );
  return { postMessage, iframe };
}

function fire(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin: ENDPOINT, source: frame?.contentWindow ?? null }));
}

function requestTokens(postMessage: ReturnType<typeof vi.fn>): unknown[][] {
  return postMessage.mock.calls.filter((call) => (call[0] as { type?: string }).type === 'request-token');
}

function makeTransport(): Transport & { payloads: SubmitPayload[]; tokens: string[] } {
  const payloads: SubmitPayload[] = [];
  const tokens: string[] = [];
  return {
    payloads,
    tokens,
    submit: vi.fn(async (payload: SubmitPayload, token: string) => {
      payloads.push(payload);
      tokens.push(token);
      return { id: 'r1', ok: true as const };
    }),
    requestGrant: vi.fn(),
    uploadScreenshot: vi.fn(),
    uploadReplay: vi.fn(),
    getConfig: vi.fn()
  };
}

describe('submitFlow with a verification frame that reloads', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    localStorage.setItem('testosaurus:replay-consent', 'false');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    frame = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends the report with the token the reloaded page minted on the retry', async () => {
    const { postMessage: firstLoad, iframe } = stubIframe();
    const turnstile = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const transport = makeTransport();
    const sending = submitFlow({ raw: 'checkout is broken', selectedTags: [], mode: 'passive', turnstile, transport });
    await vi.waitFor(() => expect(requestTokens(firstLoad)).toHaveLength(1));
    const secondLoad = reloadFrame(iframe);
    iframe.dispatchEvent(new Event('load'));
    fire({ type: 'ready' });
    await vi.waitFor(() => expect(requestTokens(secondLoad)).toHaveLength(1));
    fire({ type: 'token', token: 'tok-after-reload' });
    expect(await sending).toEqual({ ok: true });
    expect(transport.tokens).toEqual(['tok-after-reload']);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('shows the verification error only after the retry failed too', async () => {
    vi.useFakeTimers();
    const { postMessage } = stubIframe();
    const turnstile = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const transport = makeTransport();
    let settled = false;
    const sending = submitFlow({ raw: 'checkout is broken', selectedTags: [], mode: 'passive', turnstile, transport }).then((result) => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(requestTokens(postMessage)).toHaveLength(2);
    expect(settled).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await sending).toEqual({ ok: false, reason: "We couldn't verify this browser. Please try again." });
    expect(transport.submit).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      '[testosaurus] could not get a verification token;',
      'bot protection reported: timed out waiting for the challenge'
    );
  });
});
