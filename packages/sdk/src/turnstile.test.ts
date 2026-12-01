import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTurnstile } from './turnstile';

const ENDPOINT = 'https://w.test';
const ORIGIN = 'https://w.test';
const READY_TIMEOUT_MS = 5000;

let frame: HTMLIFrameElement | null = null;

function frameWindow(postMessage: ReturnType<typeof vi.fn>): Window {
  return { postMessage } as unknown as Window;
}

function reloadFrame(iframe: HTMLIFrameElement): ReturnType<typeof vi.fn> {
  const postMessage = vi.fn();
  Object.defineProperty(iframe, 'contentWindow', { configurable: true, value: frameWindow(postMessage) });
  return postMessage;
}

function stubIframe(): { postMessage: ReturnType<typeof vi.fn>; iframe: HTMLIFrameElement } {
  const originalCreateElement = document.createElement.bind(document);
  const iframe = originalCreateElement('iframe');
  const postMessage = reloadFrame(iframe);
  frame = iframe;
  vi.spyOn(document, 'createElement').mockImplementation(
    ((tag: string) => {
      if (tag === 'iframe') return iframe as unknown as HTMLElement;
      return originalCreateElement(tag);
    }) as unknown as typeof document.createElement
  );
  return { postMessage, iframe };
}

function fire(data: unknown, origin: string = ORIGIN, source: Window | null = frame?.contentWindow ?? null): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
}

function within<T>(promise: Promise<T>, ms: number): Promise<T | 'still pending'> {
  return Promise.race([promise, new Promise<'still pending'>((resolve) => setTimeout(() => resolve('still pending'), ms))]);
}

function requestTokens(postMessage: ReturnType<typeof vi.fn>): unknown[][] {
  return postMessage.mock.calls.filter((call) => (call[0] as { type?: string }).type === 'request-token');
}

async function waitForRequestToken(postMessage: ReturnType<typeof vi.fn>): Promise<number> {
  await vi.waitFor(() => {
    expect(postMessage).toHaveBeenCalled();
  });
  const request = postMessage.mock.calls.find((call) => (call[0] as { type?: string }).type === 'request-token');
  expect(request).toBeDefined();
  return (request![0] as { gen?: number }).gen ?? -1;
}

describe('createTurnstile', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    frame = null;
  });

  it('ignores a ready message from a window other than the iframe', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' }, ORIGIN, frameWindow(vi.fn()));
    const pending = handle.getToken();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requestTokens(postMessage)).toHaveLength(0);
    fire({ type: 'ready' });
    await waitForRequestToken(postMessage);
    fire({ type: 'token', token: 'tok' });
    expect(await pending).toBe('tok');
  });

  it('waits for an iframe reloaded by a host move to report ready before requesting a token', async () => {
    const { postMessage: firstLoad, iframe } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const secondLoad = reloadFrame(iframe);
    const pending = handle.getToken();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requestTokens(firstLoad)).toHaveLength(0);
    expect(requestTokens(secondLoad)).toHaveLength(0);
    iframe.dispatchEvent(new Event('load'));
    fire({ type: 'ready' });
    await waitForRequestToken(secondLoad);
    fire({ type: 'token', token: 'tok-after-move' });
    expect(await pending).toBe('tok-after-move');
  });

  it('asks the reloaded page again when an iframe reload lost the token request', async () => {
    const { postMessage: firstLoad, iframe } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    const gen = await waitForRequestToken(firstLoad);
    const secondLoad = reloadFrame(iframe);
    iframe.dispatchEvent(new Event('load'));
    expect(await within(pending, 50)).toBe('still pending');
    expect(requestTokens(secondLoad)).toHaveLength(0);
    fire({ type: 'ready' });
    await waitForRequestToken(secondLoad);
    expect(secondLoad.mock.calls.map((call) => (call[0] as { type: string }).type)).toEqual(['reset', 'request-token']);
    expect(requestTokens(secondLoad)[0]).toEqual([{ type: 'request-token', gen }, ORIGIN]);
    fire({ type: 'token', token: 'tok-after-reload', gen });
    expect(await pending).toBe('tok-after-reload');
    expect(handle.lastError).toBeNull();
    expect(handle.failed).toBe(false);
  });

  it('gives up with a reload error when the retry on the reloaded page is lost too', async () => {
    const { postMessage: firstLoad, iframe } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(firstLoad);
    const secondLoad = reloadFrame(iframe);
    iframe.dispatchEvent(new Event('load'));
    fire({ type: 'ready' });
    await waitForRequestToken(secondLoad);
    const thirdLoad = reloadFrame(iframe);
    iframe.dispatchEvent(new Event('load'));
    expect(await pending).toBeNull();
    expect(handle.lastError).toBe('the verification frame reloaded before it answered');
    expect(handle.failed).toBe(false);
    expect(requestTokens(secondLoad)).toHaveLength(1);
    expect(requestTokens(thirdLoad)).toHaveLength(0);
  });

  it('serves the next request from the reloaded page after a lost one was retried', async () => {
    const { postMessage: firstLoad, iframe } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const first = handle.getToken();
    await waitForRequestToken(firstLoad);
    const secondLoad = reloadFrame(iframe);
    iframe.dispatchEvent(new Event('load'));
    fire({ type: 'ready' });
    await waitForRequestToken(secondLoad);
    fire({ type: 'token', token: 'tok-1' });
    expect(await first).toBe('tok-1');
    handle.reset();
    const next = handle.getToken();
    await vi.waitFor(() => {
      expect(requestTokens(secondLoad)).toHaveLength(2);
    });
    fire({ type: 'token', token: 'tok-2' });
    expect(await next).toBe('tok-2');
  });

  it('asks the page again when it announces ready a second time while a request is open', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(postMessage);
    fire({ type: 'ready' });
    await vi.waitFor(() => {
      expect(requestTokens(postMessage)).toHaveLength(2);
    });
    fire({ type: 'token', token: 'tok-after-reload' });
    expect(await pending).toBe('tok-after-reload');
  });

  it('does not treat a ready message from another window as a reload', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(postMessage);
    fire({ type: 'ready' }, ORIGIN, frameWindow(vi.fn()));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requestTokens(postMessage)).toHaveLength(1);
    fire({ type: 'token', token: 'tok-1' });
    expect(await pending).toBe('tok-1');
  });

  it('keeps a token request alive across the first load event of the same iframe page', async () => {
    const { postMessage, iframe } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(postMessage);
    iframe.dispatchEvent(new Event('load'));
    fire({ type: 'token', token: 'tok-1' });
    expect(await pending).toBe('tok-1');
  });

  it('embeds an iframe pointing at the endpoint turnstile page with the encoded sitekey', async () => {
    const { iframe } = stubIframe();
    const container = document.createElement('div');
    await createTurnstile('sk test', container, ENDPOINT, 'project-1');
    expect(container.querySelector('iframe')).toBe(iframe);
    expect(String(iframe.src)).toContain(`/turnstile?sitekey=${encodeURIComponent('sk test')}`);
    expect(iframe.style.border).toBe('0px');
    expect(iframe.style.width).toBe('300px');
    expect(iframe.style.height).toBe('65px');
  });

  it('passes the sitekey, the project cdata and the parent origin to the iframe page', async () => {
    const { iframe } = stubIframe();
    await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project 1');
    const src = new URL(iframe.src);
    expect(`${src.origin}${src.pathname}`).toBe(`${ENDPOINT}/turnstile`);
    expect(src.searchParams.get('sitekey')).toBe('sk-test');
    expect(src.searchParams.get('cdata')).toBe('project 1');
    expect(src.searchParams.get('parent')).toBe(location.origin);
    expect(iframe.src).toBe(
      `${ENDPOINT}/turnstile?sitekey=sk-test&cdata=project%201&parent=${encodeURIComponent(location.origin)}`
    );
  });

  it('stays inert without cdata and adds no frame', async () => {
    const container = document.createElement('div');
    const handle = await createTurnstile('sk-test', container, ENDPOINT, null);
    expect(container.querySelector('iframe')).toBeNull();
    expect(await handle.getToken()).toBeNull();
    expect(handle.failed).toBe(false);
  });

  it('resolves getToken with the token once the iframe reports ready and mints', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(postMessage);
    fire({ type: 'token', token: 'tok-1' });
    expect(await pending).toBe('tok-1');
    expect(handle.failed).toBe(false);
    expect(handle.lastError).toBeNull();
  });

  it('returns null and records the error message when the iframe reports a minting error', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(postMessage);
    fire({ type: 'error', message: 'minting failed' });
    expect(await pending).toBeNull();
    expect(handle.lastError).toBe('minting failed');
    expect(handle.failed).toBe(false);
  });

  it('marks the handle failed with a CSP hint when the iframe never reports ready', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      const pending = handle.getToken();
      vi.advanceTimersByTime(READY_TIMEOUT_MS);
      expect(await pending).toBeNull();
      expect(handle.failed).toBe(true);
      expect(handle.lastError).toBe('turnstile iframe did not load (CSP?)');
      expect(postMessage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks the page a second time after 20 seconds without an answer and takes that token', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      let settled = false;
      const pending = handle.getToken().then((token) => {
        settled = true;
        return token;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(requestTokens(postMessage)).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(19_999);
      expect(requestTokens(postMessage)).toHaveLength(1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(requestTokens(postMessage)).toHaveLength(2);
      const types = postMessage.mock.calls.map((call) => (call[0] as { type: string }).type);
      expect(types).toEqual(['request-token', 'reset', 'request-token']);
      const [first, second] = requestTokens(postMessage).map((call) => (call[0] as { gen: number }).gen);
      expect(second).toBe(first);
      expect(settled).toBe(false);
      expect(handle.lastError).toBeNull();
      fire({ type: 'token', token: 'tok-retry', gen: second });
      expect(await pending).toBe('tok-retry');
      expect(handle.lastError).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves null with a timeout error only after the retry timed out too', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      let settled = false;
      const pending = handle.getToken().then((token) => {
        settled = true;
        return token;
      });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(requestTokens(postMessage)).toHaveLength(2);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(19_999);
      expect(settled).toBe(false);
      expect(handle.lastError).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toBeNull();
      expect(requestTokens(postMessage)).toHaveLength(2);
      expect(handle.failed).toBe(false);
      expect(handle.lastError).toBe('timed out waiting for the challenge');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores a token that arrives after both attempts timed out and mints a fresh one next time', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      const first = handle.getToken();
      await vi.advanceTimersByTimeAsync(40_000);
      expect(await first).toBeNull();
      fire({ type: 'token', token: 'late' });
      handle.reset();
      const second = handle.getToken();
      await vi.advanceTimersByTimeAsync(0);
      expect(requestTokens(postMessage)).toHaveLength(3);
      fire({ type: 'token', token: 'fresh' });
      expect(await second).toBe('fresh');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start the retry when the handle was reset while waiting', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      const pending = handle.getToken();
      await vi.advanceTimersByTimeAsync(10_000);
      handle.reset();
      expect(await pending).toBeNull();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(requestTokens(postMessage)).toHaveLength(1);
      expect(handle.lastError).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps waiting past 20 seconds while the challenge is showing and takes the token the tester solves', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      let settled = false;
      const pending = handle.getToken().then((token) => {
        settled = true;
        return token;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(requestTokens(postMessage)).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(5_000);
      fire({ type: 'visible' });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(settled).toBe(false);
      fire({ type: 'token', token: 'solved' });
      expect(await pending).toBe('solved');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still gives up two minutes after the challenge appeared, without asking again', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      let settled = false;
      const pending = handle.getToken().then((token) => {
        settled = true;
        return token;
      });
      await vi.advanceTimersByTimeAsync(10_000);
      fire({ type: 'visible' });
      fire({ type: 'visible' });
      await vi.advanceTimersByTimeAsync(119_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toBeNull();
      expect(handle.lastError).toBe('timed out waiting for the challenge');
      expect(requestTokens(postMessage)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not extend the wait for a visible message from another origin', async () => {
    vi.useFakeTimers();
    try {
      stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      const pending = handle.getToken();
      await vi.advanceTimersByTimeAsync(0);
      fire({ type: 'visible' }, 'https://evil.test');
      await vi.advanceTimersByTimeAsync(40_000);
      expect(await pending).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves no timer behind once a token arrives', async () => {
    vi.useFakeTimers();
    try {
      const { postMessage } = stubIframe();
      const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
      fire({ type: 'ready' });
      const pending = handle.getToken();
      await vi.advanceTimersByTimeAsync(0);
      expect(requestTokens(postMessage)).toHaveLength(1);
      fire({ type: 'token', token: 'tok' });
      expect(await pending).toBe('tok');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('single-flights concurrent getToken calls into one request-token message', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const first = handle.getToken();
    const second = handle.getToken();
    await vi.waitFor(() => {
      expect(postMessage).toHaveBeenCalledTimes(1);
    });
    expect(postMessage).toHaveBeenCalledWith({ type: 'request-token', gen: expect.any(Number) }, ORIGIN);
    fire({ type: 'token', token: 'tok' });
    expect(await first).toBe('tok');
    expect(await second).toBe('tok');
    const requests = postMessage.mock.calls.filter((call) => (call[0] as { type?: string }).type === 'request-token');
    expect(requests).toHaveLength(1);
  });

  it('settles an in-flight getToken on reset and mints a fresh token for the next call', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const first = handle.getToken();
    const genA = await waitForRequestToken(postMessage);
    handle.reset();
    const second = handle.getToken();
    const genB = await vi.waitFor(() => {
      const requests = postMessage.mock.calls.filter((call) => (call[0] as { type?: string }).type === 'request-token');
      const latest = (requests[requests.length - 1][0] as { gen?: number }).gen ?? -1;
      expect(latest).not.toBe(genA);
      return latest;
    });
    fire({ type: 'token', token: 'tok-2', gen: genB });
    expect(await first).toBeNull();
    expect(await second).toBe('tok-2');
  });

  it('posts a reset message and clears lastError and failed on reset', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' });
    const pending = handle.getToken();
    await waitForRequestToken(postMessage);
    fire({ type: 'error', message: 'widget failed' });
    await pending;
    expect(handle.failed).toBe(true);
    expect(handle.lastError).toBe('widget failed');
    handle.reset();
    expect(postMessage).toHaveBeenCalledWith({ type: 'reset' }, ORIGIN);
    expect(handle.failed).toBe(false);
    expect(handle.lastError).toBeNull();
  });

  it('ignores messages from origins other than the iframe origin', async () => {
    const { postMessage } = stubIframe();
    const handle = await createTurnstile('sk-test', document.createElement('div'), ENDPOINT, 'project-1');
    fire({ type: 'ready' }, 'https://evil.test');
    const pending = handle.getToken();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(postMessage).not.toHaveBeenCalled();
    fire({ type: 'ready' });
    await waitForRequestToken(postMessage);
    fire({ type: 'token', token: 'evil' }, 'https://evil.test');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(postMessage).toHaveBeenCalledTimes(1);
    fire({ type: 'token', token: 'good' });
    expect(await pending).toBe('good');
  });

  it('adds the engaged class to the container when the iframe reports visible', async () => {
    stubIframe();
    const container = document.createElement('div');
    await createTurnstile('sk-test', container, ENDPOINT, 'project-1');
    expect(container.classList.contains('engaged')).toBe(false);
    fire({ type: 'visible' });
    expect(container.classList.contains('engaged')).toBe(true);
  });

  it('removes the engaged class from the container when the iframe reports hidden', async () => {
    stubIframe();
    const container = document.createElement('div');
    await createTurnstile('sk-test', container, ENDPOINT, 'project-1');
    fire({ type: 'visible' });
    expect(container.classList.contains('engaged')).toBe(true);
    fire({ type: 'hidden' });
    expect(container.classList.contains('engaged')).toBe(false);
  });

  it('ignores visibility messages from origins other than the iframe origin', async () => {
    stubIframe();
    const container = document.createElement('div');
    await createTurnstile('sk-test', container, ENDPOINT, 'project-1');
    fire({ type: 'visible' }, 'https://evil.test');
    expect(container.classList.contains('engaged')).toBe(false);
  });

  it('returns a disabled handle and creates no iframe without a sitekey', async () => {
    const container = document.createElement('div');
    const handle = await createTurnstile(null, container, ENDPOINT, 'project-1');
    expect(await handle.getToken()).toBeNull();
    expect(handle.failed).toBe(false);
    expect(handle.lastError).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
  });
});
