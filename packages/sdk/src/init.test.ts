import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isCaptureAllowed, type InitOptions } from './init';

vi.mock('./chunk-loader', () => ({ setChunkFallbackBase: vi.fn(), loadChunk: vi.fn() }));
vi.mock('./screenshot', () => ({ captureScreenshot: vi.fn().mockResolvedValue(null) }));
vi.mock('./replay', () => ({
  startReplay: vi.fn(),
  stopReplay: vi.fn(),
  clearReplay: vi.fn(),
  getReplayEvents: vi.fn(() => []),
  getReplayBlob: vi.fn(() => null),
  getLatestReplaySegmentBlob: vi.fn(() => null),
  trimReplayToLatestSegment: vi.fn()
}));

const GRANT_ANSWER = { grant: 'grant-1', tickets: { screenshot: 'ticket-shot', replay: 'ticket-replay' } };

function apiAnswer(url: string): Response {
  if (url.includes('/api/report-grant')) return new Response(JSON.stringify(GRANT_ANSWER), { status: 201 });
  if (url.includes('/api/screenshot') || url.includes('/api/replay')) return new Response(JSON.stringify({ key: 'uploaded/key' }), { status: 200 });
  return new Response(JSON.stringify({ id: 'x', ok: true }), { status: 200 });
}

const RUNTIME_KEY = Symbol.for('testosaurus.runtime');
const CONSOLE_KEY = Symbol.for('testosaurus.console');

let unmountLoaded: (() => void) | null = null;

async function trackMountedWidget(): Promise<void> {
  unmountLoaded = (await import('./ui')).unmountWidget;
}

function resetWidgetRuntime(): void {
  unmountLoaded?.();
  unmountLoaded = null;
  delete (globalThis as unknown as Record<symbol, unknown>)[RUNTIME_KEY];
}

async function loadInitModules() {
  const initModule = await import('./init');
  await trackMountedWidget();
  const screenshotModule = await import('./screenshot');
  const replayModule = await import('./replay');
  const consentModule = await import('./consent');
  const replayConsentModule = await import('./replayConsent');
  const chunkLoaderModule = await import('./chunk-loader');
  return {
    setChunkFallbackBase: chunkLoaderModule.setChunkFallbackBase,
    init: initModule.init,
    captureScreenshot: screenshotModule.captureScreenshot,
    startReplay: replayModule.startReplay,
    clearReplay: replayModule.clearReplay,
    getReplayBlob: replayModule.getReplayBlob,
    getConsentState: consentModule.getConsentState,
    setConsent: consentModule.setConsent,
    getReplayConsent: replayConsentModule.getReplayConsent,
    setReplayConsent: replayConsentModule.setReplayConsent
  };
}

function stubConfig(
  mode: 'passive' | 'active',
  turnstileSiteKey: string | null = null,
  showBranding?: boolean,
  theme?: Record<string, unknown>
): void {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/api/config')) {
      return new Response(JSON.stringify({ mode, turnstileSiteKey, turnstileCData: turnstileSiteKey ? 'project-1' : null, showBranding, theme }), { status: 200 });
    }
    return apiAnswer(url);
  }));
}

function stubFlakySubmit(failures: number): () => number {
  let submitCalls = 0;
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/api/config')) {
      return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: 'sk-test', turnstileCData: 'project-1' }), { status: 200 });
    }
    if (!url.includes('/api/submit')) return apiAnswer(url);
    submitCalls += 1;
    if (submitCalls <= failures) return new Response(JSON.stringify({ error: 'boom' }), { status: 503 });
    return new Response(JSON.stringify({ id: 'x', ok: true }), { status: 200 });
  }));
  return () => submitCalls;
}

function submitBodies(): Array<Record<string, unknown>> {
  return vi.mocked(fetch).mock.calls
    .filter((c) => String(c[0]).includes('/api/submit'))
    .map((c) => JSON.parse((c[1] as RequestInit).body as string) as Record<string, unknown>);
}

const TURNSTILE_ORIGIN = 'https://w.test';

let turnstileFrame: HTMLIFrameElement | null = null;

function stubIframe(): { postMessage: ReturnType<typeof vi.fn>; iframe: HTMLIFrameElement } {
  const postMessage = vi.fn();
  const originalCreateElement = document.createElement.bind(document);
  const iframe = originalCreateElement('iframe');
  turnstileFrame = iframe;
  Object.defineProperty(iframe, 'contentWindow', {
    configurable: true,
    value: { postMessage }
  });
  vi.spyOn(document, 'createElement').mockImplementation(
    ((tag: string) => {
      if (tag === 'iframe') return iframe as unknown as HTMLElement;
      return originalCreateElement(tag);
    }) as unknown as typeof document.createElement
  );
  return { postMessage, iframe };
}

function fireTurnstile(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin: TURNSTILE_ORIGIN, source: turnstileFrame?.contentWindow ?? null }));
}

function requestTokenCount(postMessage: ReturnType<typeof vi.fn>): number {
  return postMessage.mock.calls.filter((call) => (call[0] as { type?: string }).type === 'request-token').length;
}

async function mintTurnstile(postMessage: ReturnType<typeof vi.fn>, token: string): Promise<void> {
  const seen = requestTokenCount(postMessage);
  await vi.waitFor(() => {
    expect(requestTokenCount(postMessage)).toBeGreaterThan(seen);
  });
  fireTurnstile({ type: 'token', token });
}

async function failTurnstile(postMessage: ReturnType<typeof vi.fn>, message: string): Promise<void> {
  const seen = requestTokenCount(postMessage);
  await vi.waitFor(() => {
    expect(requestTokenCount(postMessage)).toBeGreaterThan(seen);
  });
  fireTurnstile({ type: 'error', message });
}

function blockLocalStorage(): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    }
  });
  return () => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
  };
}

describe('init', () => {
  beforeAll(async () => {
    (await import('./consoleRing')).installConsoleCapture();
  });

  beforeEach(() => {
    resetWidgetRuntime();
    localStorage.clear();
    sessionStorage.clear();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/config')) {
        return new Response(JSON.stringify({ mode: 'passive' }), { status: 200 });
      }
      return apiAnswer(url);
    }));
  });

  it('tells the chunk loader which endpoint to fall back to', async () => {
    const { init, setChunkFallbackBase } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    expect(setChunkFallbackBase).toHaveBeenCalledWith('https://w.test');
  });

  it('tells the chunk loader the hosted endpoint when none is given', async () => {
    const { init, setChunkFallbackBase } = await loadInitModules();
    await init({ apiKey: 'pk' });
    expect(setChunkFallbackBase).toHaveBeenCalledWith('https://testosaurus.dev');
  });

  it('mounts a FAB in the document', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const root = document.getElementById('testosaurus-root');
    expect(root).not.toBeNull();
    const shadow = root!.shadowRoot!;
    expect(shadow.querySelector('#fab')).not.toBeNull();
  });

  it('renders the launcher with the hands and body layers, not an emoji', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLElement;
    const hands = fab.querySelector('#fab-hands') as HTMLImageElement;
    const body = fab.querySelector('#fab-body') as HTMLImageElement;
    expect(hands).not.toBeNull();
    expect(body).not.toBeNull();
    expect(hands.src.startsWith('data:image/png;base64,')).toBe(true);
    expect(body.src.startsWith('data:image/png;base64,')).toBe(true);
    expect(fab.textContent?.includes('\u{1F4AC}')).toBe(false);
  });

  it('is idempotent', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    expect(document.querySelectorAll('#testosaurus-root')).toHaveLength(1);
  });

  it('does not double-mount when init is called concurrently', async () => {
    const { init } = await loadInitModules();
    const p1 = init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const p2 = init({ endpoint: 'https://w.test', apiKey: 'pk' });
    await Promise.all([p1, p2]);
    expect(document.querySelectorAll('#testosaurus-root')).toHaveLength(1);
  });

  it('shows the consent banner when pending and persists the choice', async () => {
    const { init, getConsentState } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const banner = shadow.querySelector('#consent') as HTMLElement;
    expect(banner.hidden).toBe(false);
    const deny = shadow.querySelector('[data-choice="no"]') as HTMLButtonElement;
    deny.click();
    expect(getConsentState()).toBe('denied');
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
  });

  it('shows the replay consent banner when pending and persists the choice', async () => {
    const { init } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const banner = shadow.querySelector('#replay-consent') as HTMLElement;
    expect(banner.hidden).toBe(false);
    (shadow.querySelector('[data-replay-choice="no"]') as HTMLButtonElement).click();
    expect(localStorage.getItem('testosaurus:replay-consent')).toBe('false');
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(true);
  });

  it('shows the consent step first in wizard mode by default and no consent cards', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#consent')).toBeNull();
    expect(shadow.querySelector('#replay-consent')).toBeNull();
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const screen = shadow.querySelector('#consent-screen') as HTMLElement;
    expect(screen.hidden).toBe(false);
    expect((shadow.querySelector('#panel-form') as HTMLElement).hidden).toBe(true);
    (shadow.querySelector('#consent-accept') as HTMLButtonElement).click();
    expect((shadow.querySelector('#consent-screen') as HTMLElement).hidden).toBe(true);
    expect((shadow.querySelector('#panel-form') as HTMLElement).hidden).toBe(false);
    expect(localStorage.getItem('testosaurus:screenshot-consent')).toBe('true');
    expect(localStorage.getItem('testosaurus:replay-consent')).toBe('true');
  });

  it('screenshot only grants the capture but not the recording', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    (shadow.querySelector('#consent-shot') as HTMLButtonElement).click();
    expect(localStorage.getItem('testosaurus:screenshot-consent')).toBe('true');
    expect(localStorage.getItem('testosaurus:replay-consent')).toBe('false');
    expect((shadow.querySelector('#panel-form') as HTMLElement).hidden).toBe(false);
  });

  it('renders checkbox consent rows in checkboxes mode', async () => {
    const { init, getConsentState, getReplayConsent } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'checkboxes' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const inline = shadow.querySelector('#consent-inline') as HTMLElement;
    expect(inline.hidden).toBe(false);
    const shot = shadow.querySelector('[data-consent-toggle="screenshot"]') as HTMLInputElement;
    shot.checked = true;
    shot.dispatchEvent(new Event('change'));
    expect(getConsentState()).toBe('granted');
    const video = shadow.querySelector('[data-consent-toggle="video"]') as HTMLInputElement;
    video.checked = true;
    video.dispatchEvent(new Event('change'));
    expect(getReplayConsent()).toBe('granted');
  });

  it('sends without blocking in checkboxes mode when consent is left unchecked', async () => {
    const { init } = await loadInitModules();
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test', undefined, { consentStyle: 'checkboxes' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'no capture requested';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    expect(localStorage.getItem('testosaurus:screenshot-consent')).toBe('false');
  });

  it('submits a report and shows the confirmation', async () => {
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    setConsent(false);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'The checkout button does nothing';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://w.test/api/submit?apiKey=pk',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('blocks send with a pending consent card in prompts mode and wiggles the submit button', async () => {
    const { init, setConsent } = await loadInitModules();
    stubConfig('passive', 'sk-test', undefined, { consentStyle: 'prompts' });
    setConsent(false);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    expect((shadow.querySelector('#submit') as HTMLButtonElement).classList.contains('wiggle')).toBe(true);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).classList.contains('wiggle')).toBe(true);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).classList.contains('flash')).toBe(true);
    expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Answer the prompts above to send.');
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/submit'))).toBe(false);
  });

  it('sends normally when both consent cards are answered', async () => {
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a real report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/submit'))).toBe(true);
  });

  it('attaches the minted turnstile token and empty honeypot to the submit body', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a turnstile report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-abc');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const submitCall = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('/api/submit'));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(body.turnstileToken).toBe('tok-abc');
    expect(body.hp).toBe('');
  });

  it('does not inject the challenge script into the host page and embeds the turnstile iframe', async () => {
    stubIframe();
    stubConfig('passive', 'sk-test');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const injected = Array.from(document.querySelectorAll('script')).filter((s) => s.src.includes('challenges.cloudflare.com'));
    expect(injected).toHaveLength(0);
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const iframe = shadow.querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(String((iframe as HTMLIFrameElement).src)).toContain('/turnstile?sitekey=sk-test');
  });
  it('resets the widget before minting a fresh token on each submit attempt', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    const submitBtn = shadow.querySelector('#submit') as HTMLButtonElement;
    const submit = async (text: string, token: string): Promise<void> => {
      raw.value = text;
      raw.dispatchEvent(new Event('input'));
      submitBtn.click();
      await mintTurnstile(postMessage, token);
      await vi.waitFor(() => {
        expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
      });
    };
    await submit('first report', 'tok-1');
    await submit('second report', 'tok-2');
    const calls = postMessage.mock.calls.map((call) => call[0] as { type?: string });
    expect(calls.filter((call) => call.type === 'reset')).toHaveLength(2);
    expect(calls.filter((call) => call.type === 'request-token')).toHaveLength(2);
    expect(calls[0]).toEqual({ type: 'reset' });
    expect(calls[1]).toMatchObject({ type: 'request-token' });
    expect(calls[2]).toEqual({ type: 'reset' });
    expect(calls[3]).toMatchObject({ type: 'request-token' });
    const bodies = vi.mocked(fetch).mock.calls
      .filter((c) => String(c[0]).includes('/api/submit'))
      .map((c) => JSON.parse((c[1] as RequestInit).body as string));
    expect(bodies[0].turnstileToken).toBe('tok-1');
    expect(bodies[1].turnstileToken).toBe('tok-2');
  });

  it('shows plain copy and warns the developer when no token can be minted', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'no token available';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, '');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("We couldn't verify this browser. Please try again.");
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/submit'))).toBe(false);
    expect((shadow.querySelector('#status') as HTMLElement).classList.contains('error')).toBe(true);
    expect(raw.value).toBe('no token available');
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[testosaurus\] /), expect.stringContaining('no token'));
  });

  it('keeps the Turnstile sitekey hint in the console when the widget fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'widget is broken';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await failTurnstile(postMessage, 'widget failed');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("We couldn't verify this browser. Please try again.");
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/submit'))).toBe(false);
    expect((shadow.querySelector('#status') as HTMLElement).classList.contains('error')).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[testosaurus\] /), expect.stringContaining('sitekey'));
  });

  it('keeps the execute rejection reason in the console when the widget errors silently', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'silent widget failure';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await failTurnstile(postMessage, 'widget not ready');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("We couldn't verify this browser. Please try again.");
    });
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[testosaurus\] /), expect.stringContaining('widget not ready'));
  });

  it('shows plain copy, never the server string, and warns the developer when submit returns a 4xx', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { postMessage } = stubIframe();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/config')) {
        return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: 'sk-test', turnstileCData: 'project-1' }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'spam detected', code: 'honeypot' }), { status: 400 });
    }));
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a rejected report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("Couldn't send this report right now. Your text is still here.");
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/submit'))).toBe(true);
    expect(raw.value).toBe('a rejected report');
    expect(warn).toHaveBeenCalledWith('[testosaurus] report rejected', 400, 'honeypot', expect.any(Error));
  });

  it('asks for a few words instead of sending a message that is only a link', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = '  https://shop.example.com/checkout?step=2  ';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    const status = shadow.querySelector('#status') as HTMLElement;
    expect(status.textContent).toBe('Add a few words about what went wrong.');
    expect(status.classList.contains('error')).toBe(true);
    expect(raw.value).toBe('  https://shop.example.com/checkout?step=2  ');
    expect(raw.disabled).toBe(false);
    expect(postMessage.mock.calls.some((call) => (call[0] as { type?: string }).type === 'request-token')).toBe(false);
    expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]).includes('/api/submit'))).toBe(false);
    raw.value = 'see https://shop.example.com/checkout where the button does nothing';
    raw.dispatchEvent(new Event('input'));
    expect(status.textContent).toBe('');
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect(status.textContent).toBe('Thanks — report sent');
    });
  });

  it('sends a link with a selected tag, as the server accepts it', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'https://shop.example.com/checkout';
    raw.dispatchEvent(new Event('input'));
    const tag = shadow.querySelector('.tag') as HTMLButtonElement;
    tag.click();
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    const status = shadow.querySelector('#status') as HTMLElement;
    await vi.waitFor(() => {
      expect(status.textContent).toBe('Thanks — report sent');
    });
    const body = submitBodies()[0];
    expect(String(body.raw)).toMatch(/^https:\/\/shop\.example\.com\/checkout\n\n\[tags: /);
  });

  it('does not record unchecked checkbox consent when a link-only message is turned back', async () => {
    stubIframe();
    stubConfig('passive', 'sk-test', undefined, { consentStyle: 'checkboxes' });
    const { init, getConsentState, getReplayConsent } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'https://shop.example.com/';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Add a few words about what went wrong.');
    expect(getConsentState()).toBe('pending');
    expect(getReplayConsent()).toBe('pending');
  });

  it('saves a report without a token while offline and says it will send later', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'written in an elevator';
    raw.dispatchEvent(new Event('input'));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    const status = shadow.querySelector('#status') as HTMLElement;
    await vi.waitFor(() => {
      expect(status.textContent).toBe("Saved. It will send when you're back online.");
    });
    expect(status.classList.contains('error')).toBe(false);
    expect(raw.value).toBe('');
    const queued = JSON.parse(localStorage.getItem('testosaurus:pending')!) as Array<Record<string, unknown>>;
    expect(queued).toHaveLength(1);
    expect(queued[0].raw).toBe('written in an elevator');
    expect(queued[0]).not.toHaveProperty('turnstileToken');
    expect(typeof queued[0].clientSubmissionId).toBe('string');
    expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]).includes('/api/submit'))).toBe(false);
    expect(postMessage.mock.calls.some((call) => (call[0] as { type?: string }).type === 'request-token')).toBe(false);
  });

  it('tells an online tester the report will be sent again shortly and sends it after a wait', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { postMessage } = stubIframe();
      stubFlakySubmit(1);
      const { init, setConsent, setReplayConsent } = await loadInitModules();
      setConsent(true);
      setReplayConsent(true);
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      fireTurnstile({ type: 'ready' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      (shadow.querySelector('#fab') as HTMLButtonElement).click();
      const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
      raw.value = 'the server hiccuped';
      raw.dispatchEvent(new Event('input'));
      (shadow.querySelector('#submit') as HTMLButtonElement).click();
      await mintTurnstile(postMessage, 'tok-1');
      const status = shadow.querySelector('#status') as HTMLElement;
      await vi.waitFor(() => {
        expect(status.textContent).toBe("Saved. We'll send it again shortly.");
      });
      expect(submitBodies()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(44_000);
      expect(requestTokenCount(postMessage)).toBe(1);
      await vi.advanceTimersByTimeAsync(1_000);
      await vi.waitFor(() => {
        expect(requestTokenCount(postMessage)).toBe(2);
      });
      fireTurnstile({ type: 'token', token: 'tok-2' });
      await vi.waitFor(() => {
        expect(localStorage.getItem('testosaurus:pending')).toBeNull();
      });
      const bodies = submitBodies();
      expect(bodies).toHaveLength(2);
      expect(bodies[1]).toMatchObject({ raw: 'the server hiccuped', turnstileToken: 'tok-2' });
      expect(bodies[1].clientSubmissionId).toBe(bodies[0].clientSubmissionId);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops retrying a report that keeps failing after two more tries', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { postMessage } = stubIframe();
      stubFlakySubmit(99);
      const { init, setConsent, setReplayConsent } = await loadInitModules();
      setConsent(true);
      setReplayConsent(true);
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      fireTurnstile({ type: 'ready' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      (shadow.querySelector('#fab') as HTMLButtonElement).click();
      const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
      raw.value = 'a stubborn outage';
      raw.dispatchEvent(new Event('input'));
      (shadow.querySelector('#submit') as HTMLButtonElement).click();
      await mintTurnstile(postMessage, 'tok-1');
      await vi.waitFor(() => {
        expect(submitBodies()).toHaveLength(1);
      });
      for (const round of [2, 3]) {
        await vi.advanceTimersByTimeAsync(45_000);
        await vi.waitFor(() => {
          expect(requestTokenCount(postMessage)).toBe(round);
        });
        fireTurnstile({ type: 'token', token: `tok-${round}` });
        await vi.waitFor(() => {
          expect(submitBodies()).toHaveLength(round);
        });
      }
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(requestTokenCount(postMessage)).toBe(3);
      expect(submitBodies()).toHaveLength(3);
      expect(JSON.parse(localStorage.getItem('testosaurus:pending')!)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tries again after a while when the reconnect flush leaves a report behind', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { postMessage } = stubIframe();
      stubFlakySubmit(1);
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      fireTurnstile({ type: 'ready' });
      const context = { url: 'https://x.test/', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] };
      localStorage.setItem('testosaurus:pending', JSON.stringify([{ raw: 'waiting for the network', context, clientSubmissionId: '88888888-8888-4888-8888-888888888888' }]));
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => {
        expect(requestTokenCount(postMessage)).toBe(1);
      });
      fireTurnstile({ type: 'token', token: 'tok-1' });
      await vi.waitFor(() => {
        expect(submitBodies()).toHaveLength(1);
      });
      expect(localStorage.getItem('testosaurus:pending')).not.toBeNull();
      await vi.advanceTimersByTimeAsync(45_000);
      await vi.waitFor(() => {
        expect(requestTokenCount(postMessage)).toBe(2);
      });
      fireTurnstile({ type: 'token', token: 'tok-2' });
      await vi.waitFor(() => {
        expect(localStorage.getItem('testosaurus:pending')).toBeNull();
      });
      expect(submitBodies().map((body) => body.raw)).toEqual(['waiting for the network', 'waiting for the network']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends a queued report once when the connection returns', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const queuedReport = {
      raw: 'queued while offline',
      context: { url: 'https://x.test/', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] },
      clientSubmissionId: '44444444-4444-4444-8444-444444444444'
    };
    localStorage.setItem('testosaurus:pending', JSON.stringify([queuedReport]));
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
    await mintTurnstile(postMessage, 'tok-online');
    await vi.waitFor(() => {
      expect(localStorage.getItem('testosaurus:pending')).toBeNull();
    });
    const submits = vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).includes('/api/submit'));
    expect(submits).toHaveLength(1);
    const body = JSON.parse((submits[0][1] as RequestInit).body as string);
    expect(body).toMatchObject({ raw: 'queued while offline', clientSubmissionId: '44444444-4444-4444-8444-444444444444', turnstileToken: 'tok-online' });
  });

  it('delivers a report the tester sends while a reconnect flush is running', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const context = { url: 'https://x.test/', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] };
    localStorage.setItem(
      'testosaurus:pending',
      JSON.stringify([
        { raw: 'queued one', context, clientSubmissionId: '66666666-6666-4666-8666-666666666666' },
        { raw: 'queued two', context, clientSubmissionId: '77777777-7777-4777-8777-777777777777' }
      ])
    );
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(requestTokenCount(postMessage)).toBe(1);
    });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a live report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await vi.waitFor(() => {
      expect(requestTokenCount(postMessage)).toBe(2);
    });
    fireTurnstile({ type: 'token', token: 'tok-live' });
    const status = shadow.querySelector('#status') as HTMLElement;
    await vi.waitFor(() => {
      expect(status.textContent).toBe('Thanks — report sent');
    });
    const first = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('/api/submit'));
    expect(JSON.parse((first![1] as RequestInit).body as string)).toMatchObject({ raw: 'a live report', turnstileToken: 'tok-live' });
    await vi.waitFor(() => {
      expect(requestTokenCount(postMessage)).toBe(3);
    });
    fireTurnstile({ type: 'token', token: 'tok-q1' });
    await vi.waitFor(() => {
      expect(requestTokenCount(postMessage)).toBe(4);
    });
    fireTurnstile({ type: 'token', token: 'tok-q2' });
    await vi.waitFor(() => {
      expect(localStorage.getItem('testosaurus:pending')).toBeNull();
    });
    const bodies = vi.mocked(fetch).mock.calls
      .filter((c) => String(c[0]).includes('/api/submit'))
      .map((c) => JSON.parse((c[1] as RequestInit).body as string));
    expect(bodies.map((body) => body.raw)).toEqual(['a live report', 'queued one', 'queued two']);
  });

  it('flushes the queue after a report is delivered', async () => {
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    setConsent(true);
    setReplayConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const queuedReport = {
      raw: 'queued earlier',
      context: { url: 'https://x.test/', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] },
      clientSubmissionId: '55555555-5555-4555-8555-555555555555'
    };
    localStorage.setItem('testosaurus:pending', JSON.stringify([queuedReport]));
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a fresh report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect(requestTokenCount(postMessage)).toBe(2);
    });
    fireTurnstile({ type: 'token', token: 'tok-2' });
    await vi.waitFor(() => {
      expect(localStorage.getItem('testosaurus:pending')).toBeNull();
    });
    const bodies = vi.mocked(fetch).mock.calls
      .filter((c) => String(c[0]).includes('/api/submit'))
      .map((c) => JSON.parse((c[1] as RequestInit).body as string));
    expect(bodies.map((body) => body.raw)).toEqual(['a fresh report', 'queued earlier']);
  });

  it('disables submit and shows a not-configured hint when no sitekey is configured', async () => {
    stubConfig('passive', null);
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'a report';
    raw.dispatchEvent(new Event('input'));
    expect((shadow.querySelector('#submit') as HTMLButtonElement).disabled).toBe(true);
    expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("Feedback isn't available on this page yet.");
  });

  it('clears the replay buffer after a successful replay upload so a second submit does not re-upload', async () => {
    const { init, setConsent, setReplayConsent, getReplayBlob, clearReplay } = await loadInitModules();
    const { postMessage } = stubIframe();
    stubConfig('passive', 'sk-test');
    setConsent(false);
    setReplayConsent(true);
    vi.mocked(getReplayBlob).mockReturnValue(new Blob([JSON.stringify([])], { type: 'application/json' }));
    vi.mocked(clearReplay).mockImplementation(() => {
      vi.mocked(getReplayBlob).mockReturnValue(null);
    });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'first report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const replayCalls = () =>
      vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).startsWith('https://w.test/api/replay'));
    expect(clearReplay).toHaveBeenCalledTimes(1);
    expect(replayCalls()).toHaveLength(1);
    raw.value = 'second report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-2');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    expect(replayCalls()).toHaveLength(1);
    expect(clearReplay).toHaveBeenCalledTimes(1);
  });

  it('mounts the widget without waiting for the replay library to load', async () => {
    const { init, startReplay } = await loadInitModules();
    vi.mocked(startReplay).mockImplementationOnce(() => new Promise<void>(() => {}));
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    expect(document.getElementById('testosaurus-root')).not.toBeNull();
  });

  it('defaults the endpoint to https://testosaurus.dev', async () => {
    const { init } = await loadInitModules();
    await init({ apiKey: 'pk' });
    expect(vi.mocked(fetch)).toHaveBeenCalledWith('https://testosaurus.dev/api/config?apiKey=pk', expect.anything());
    expect(document.getElementById('testosaurus-root')).not.toBeNull();
  });

  it('treats an empty endpoint as the default endpoint', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: '', apiKey: 'pk' });
    expect(vi.mocked(fetch)).toHaveBeenCalledWith('https://testosaurus.dev/api/config?apiKey=pk', expect.anything());
  });

  it('warns and mounts nothing without an apiKey', async () => {
    const warn = vi.spyOn(console, 'warn');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test' } as InitOptions);
    expect(warn).toHaveBeenCalledWith('[testosaurus] init requires an apiKey; widget not mounted');
    expect(document.getElementById('testosaurus-root')).toBeNull();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('falls back to passive mode and warns once when the config fetch fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { init } = await loadInitModules();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect((shadow.querySelector('#active-consent') as HTMLElement).hidden).toBe(true);
    expect(shadow.querySelector('#consent')).toBeNull();
    expect(shadow.querySelector('#consent-screen')).not.toBeNull();
    const configWarnings = warn.mock.calls.filter((call) => String(call[0]).startsWith('[testosaurus] could not load the project config'));
    expect(configWarnings).toHaveLength(1);
    expect(configWarnings[0][1]).toBeInstanceOf(Error);
  });

  it('names the apiKey in the console when the project config is refused with a 401', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { init } = await loadInitModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })));
    await init({ endpoint: 'https://w.test', apiKey: 'pk_bad' });
    const configWarnings = warn.mock.calls.filter((call) => String(call[0]).startsWith('[testosaurus] could not load the project config'));
    expect(configWarnings).toHaveLength(1);
    expect(String(configWarnings[0][0])).toContain('apiKey');
    expect(String(configWarnings[0][0])).not.toContain('allowed addresses');
    expect((configWarnings[0][1] as { status?: number }).status).toBe(401);
  });

  it('points at the allowed addresses and shows a friendly status when the config request fails like a blocked origin', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { init } = await loadInitModules();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const configWarnings = warn.mock.calls.filter((call) => String(call[0]).startsWith('[testosaurus] could not load the project config'));
    expect(configWarnings).toHaveLength(1);
    expect(String(configWarnings[0][0])).toContain("add this site's host to the allowed addresses in settings → install & domains.");
    expect(configWarnings[0][1]).toBeInstanceOf(TypeError);
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("Feedback isn't available on this page yet.");
    expect((shadow.querySelector('#submit') as HTMLButtonElement).disabled).toBe(true);
  });

  it('points at the allowed addresses when the project config is refused with a 403', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { init } = await loadInitModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'origin not allowed' }), { status: 403 })));
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const configWarnings = warn.mock.calls.filter((call) => String(call[0]).startsWith('[testosaurus] could not load the project config'));
    expect(String(configWarnings[0][0])).toContain("add this site's host to the allowed addresses in settings → install & domains.");
  });

  it('says the browser is offline instead of blaming the allowed addresses when the config request fails offline', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { init } = await loadInitModules();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const configWarnings = warn.mock.calls.filter((call) => String(call[0]).startsWith('[testosaurus] could not load the project config'));
    expect(configWarnings).toHaveLength(1);
    expect(String(configWarnings[0][0])).toContain('offline');
    expect(String(configWarnings[0][0])).not.toContain('allowed addresses');
  });

  it('does not retry the config after a failed fetch', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { init } = await loadInitModules();
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the developer bot protection is provisioning and checks the config once more after 2 seconds', async () => {
    vi.useFakeTimers();
    try {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      let configCalls = 0;
      vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
        if (String(input).includes('/api/config')) {
          configCalls += 1;
          return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: configCalls === 1 ? null : 'sk-test', turnstileCData: 'project-1' }), { status: 200 });
        }
        return apiAnswer(String(input));
      }));
      const { iframe } = stubIframe();
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const status = shadow.querySelector('#status') as HTMLElement;
      const submit = shadow.querySelector('#submit') as HTMLButtonElement;
      expect(status.textContent).toBe("Feedback isn't available on this page yet.");
      expect(submit.disabled).toBe(true);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('bot protection'));
      expect(shadow.querySelector('iframe')).toBeNull();
      await vi.advanceTimersByTimeAsync(1999);
      expect(configCalls).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(configCalls).toBe(2);
      expect(new URL(iframe.src).searchParams.get('sitekey')).toBe('sk-test');
      expect(status.textContent).toBe('');
      const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
      raw.value = 'now it works';
      raw.dispatchEvent(new Event('input'));
      expect(submit.disabled).toBe(false);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(configCalls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the widget unavailable and warns when the retry still has no sitekey', async () => {
    vi.useFakeTimers();
    try {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      await vi.advanceTimersByTimeAsync(2000);
      const configCalls = vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).includes('/api/config'));
      expect(configCalls).toHaveLength(2);
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("Feedback isn't available on this page yet.");
      expect(warn.mock.calls.filter((call) => String(call[0]).includes('bot protection'))).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).includes('/api/config'))).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('passes the project cdata and the page origin to the Turnstile iframe', async () => {
    const { iframe } = stubIframe();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      if (String(input).includes('/api/config')) {
        return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: 'sk-test', turnstileCData: 'project-1' }), { status: 200 });
      }
      return apiAnswer(String(input));
    }));
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const src = new URL(iframe.src);
    expect(src.searchParams.get('sitekey')).toBe('sk-test');
    expect(src.searchParams.get('cdata')).toBe('project-1');
    expect(src.searchParams.get('parent')).toBe(location.origin);
  });

  it('a config with a sitekey but no cdata opens no challenge frame and warns that bot protection is being set up', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { iframe } = stubIframe();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      if (String(input).includes('/api/config')) {
        return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: 'sk-test' }), { status: 200 });
      }
      return apiAnswer(String(input));
    }));
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('iframe')).toBeNull();
    expect(iframe.isConnected).toBe(false);
    expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe("Feedback isn't available on this page yet.");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('bot protection'));
  });

  it('includes console errors logged while the config loads in the first report', async () => {
    const { postMessage } = stubIframe();
    let releaseConfig: () => void = () => {};
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      if (String(input).includes('/api/config')) {
        await new Promise<void>((resolve) => {
          releaseConfig = resolve;
        });
        return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: 'sk-test', turnstileCData: 'project-1' }), { status: 200 });
      }
      return apiAnswer(String(input));
    }));
    const { init, setConsent, setReplayConsent } = await loadInitModules();
    (globalThis as unknown as Record<symbol, { entries: unknown[] }>)[CONSOLE_KEY].entries = [];
    setConsent(false);
    setReplayConsent(false);
    const pending = init({ endpoint: 'https://w.test', apiKey: 'pk' });
    console.error('load-time failure', new Error('boot'));
    releaseConfig();
    await pending;
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'first report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const submitCall = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('/api/submit'));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string) as { context: { console: { level: string; text: string }[] } };
    expect(body.context.console.some((entry) => entry.level === 'error' && entry.text.startsWith('load-time failure Error: boot'))).toBe(true);
  });

  it('active mode shows the full-screen consent overlay when pending', async () => {
    const { init } = await loadInitModules();
    stubConfig('active');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const overlay = shadow.querySelector('#active-consent') as HTMLElement;
    expect(overlay).not.toBeNull();
    expect(overlay.hidden).toBe(false);
  });

  it('active mode accept persists the choice and hides the overlay', async () => {
    const { init } = await loadInitModules();
    stubConfig('active');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const overlay = shadow.querySelector('#active-consent') as HTMLElement;
    (overlay.querySelector('[data-active-choice="yes"]') as HTMLButtonElement).click();
    expect(localStorage.getItem('testosaurus:active-consent')).toBe('true');
    expect(overlay.hidden).toBe(true);
  });

  it('active mode decline persists the choice and hides the overlay', async () => {
    const { init } = await loadInitModules();
    stubConfig('active');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const overlay = shadow.querySelector('#active-consent') as HTMLElement;
    (overlay.querySelector('[data-active-choice="no"]') as HTMLButtonElement).click();
    expect(localStorage.getItem('testosaurus:active-consent')).toBe('false');
    expect(overlay.hidden).toBe(true);
  });

  it('active mode does not show the overlay when already accepted', async () => {
    const { init } = await loadInitModules();
    localStorage.setItem('testosaurus:active-consent', 'true');
    stubConfig('active');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const overlay = shadow.querySelector('#active-consent') as HTMLElement;
    expect(overlay.hidden).toBe(true);
  });

  it('passive mode does not surface the active consent overlay', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect((shadow.querySelector('#active-consent') as HTMLElement).hidden).toBe(true);
  });

  it('active mode accepted captures a screenshot and replay on submit', async () => {
    const { init, setConsent, captureScreenshot, getReplayBlob } = await loadInitModules();
    setConsent(false);
    localStorage.setItem('testosaurus:active-consent', 'true');
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    vi.mocked(getReplayBlob).mockReturnValue(new Blob([JSON.stringify([])], { type: 'application/json' }));
    const { postMessage } = stubIframe();
    stubConfig('active', 'sk-test');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'active mode report';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/screenshot'))).toBe(true);
    expect(calls.some((u) => u.includes('/api/replay'))).toBe(true);
    const grantCall = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('/api/report-grant'));
    const grantBody = JSON.parse((grantCall![1] as RequestInit).body as string) as Record<string, unknown>;
    expect(grantBody).toMatchObject({ turnstileToken: 'tok-1', attachments: ['screenshot', 'replay'] });
    expect(calls.filter((u) => u.includes('/api/report-grant'))).toHaveLength(1);
    expect(calls.find((u) => u.includes('/api/screenshot'))).toContain('&ticket=ticket-shot');
    expect(calls.find((u) => u.includes('/api/replay'))).toContain('&ticket=ticket-replay');
    const [submitted] = submitBodies();
    expect(submitted).toMatchObject({ grant: 'grant-1', clientSubmissionId: grantBody.clientSubmissionId });
    expect(submitted).not.toHaveProperty('turnstileToken');
  });

  it('active mode accepting via the overlay then submitting in the same load captures screenshot and replay', async () => {
    const { init, setConsent, captureScreenshot, getReplayBlob } = await loadInitModules();
    setConsent(false);
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    vi.mocked(getReplayBlob).mockReturnValue(new Blob([JSON.stringify([])], { type: 'application/json' }));
    const { postMessage } = stubIframe();
    stubConfig('active', 'sk-test');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const overlay = shadow.querySelector('#active-consent') as HTMLElement;
    expect(overlay.hidden).toBe(false);
    (overlay.querySelector('[data-active-choice="yes"]') as HTMLButtonElement).click();
    expect(localStorage.getItem('testosaurus:active-consent')).toBe('true');
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'report after in-session accept';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/screenshot'))).toBe(true);
    expect(calls.some((u) => u.includes('/api/replay'))).toBe(true);
  });

  it('active mode renders no passive consent prompts', async () => {
    const { init } = await loadInitModules();
    stubConfig('active');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#consent')).toBeNull();
    expect(shadow.querySelector('#replay-consent')).toBeNull();
  });

  it('active mode declined submits text without screenshot or replay', async () => {
    const { init, setConsent, captureScreenshot, getReplayBlob } = await loadInitModules();
    setConsent(true);
    localStorage.setItem('testosaurus:active-consent', 'false');
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    vi.mocked(getReplayBlob).mockReturnValue(new Blob([JSON.stringify([])], { type: 'application/json' }));
    const { postMessage } = stubIframe();
    stubConfig('active', 'sk-test');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    fireTurnstile({ type: 'ready' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'text only';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#submit') as HTMLButtonElement).click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => {
      expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
    });
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/api/screenshot'))).toBe(false);
    expect(calls.some((u) => u.includes('/api/replay'))).toBe(false);
  });

  it('renders tags as lowercase text without emojis', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const tagBtns = Array.from(shadow.querySelectorAll('.tag')) as HTMLButtonElement[];
    expect(tagBtns.map((b) => b.textContent)).toEqual(['bug', 'confusing', 'idea']);
  });

  it('applies the theme accent color as css variables on the root', async () => {
    stubConfig('passive', null, undefined, { accentColor: '#16a34a' });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const root = shadow.querySelector('#root') as HTMLElement;
    const style = root.getAttribute('style') ?? '';
    expect(style).toContain('--tsto-accent:#16a34a');
    expect(style).toContain('--tsto-accent-text:#ffffff');
  });

  it('renders custom theme wording in the panel', async () => {
    stubConfig('passive', null, undefined, {
      title: 'Bugs? Tell us',
      placeholder: 'Describe what broke',
      buttonLabel: 'Ship it'
    });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect((shadow.querySelector('#header span') as HTMLElement).textContent).toBe('Bugs? Tell us');
    expect((shadow.querySelector('#raw') as HTMLTextAreaElement).placeholder).toBe('Describe what broke');
    expect((shadow.querySelector('#submit span') as HTMLElement).textContent).toBe('Ship it');
  });

  it('renders the custom welcome message from the theme', async () => {
    vi.useFakeTimers();
    try {
      stubConfig('passive', null, undefined, { welcomeMessage: 'Found a problem? Tell Testo.' });
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const welcome = shadow.querySelector('#welcome') as HTMLElement;
      vi.advanceTimersByTime(2000);
      expect(welcome.hidden).toBe(false);
      expect(welcome.textContent).toContain('Found a problem? Tell Testo.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the bubble launcher without dino art when the theme requests it', async () => {
    stubConfig('passive', null, undefined, { launcher: 'bubble' });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLElement;
    expect(fab).not.toBeNull();
    expect(fab.classList.contains('bubble')).toBe(true);
    expect(fab.querySelector('img')).toBeNull();
    expect(fab.querySelector('svg')).not.toBeNull();
    expect(fab.getAttribute('aria-label')).toBe('Report a problem');
  });

  it('renders custom tags from the theme', async () => {
    stubConfig('passive', null, undefined, {
      tags: [
        { id: 'perf', label: 'slow' },
        { id: 'ux', label: 'confusing ui' }
      ]
    });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const tagBtns = Array.from(shadow.querySelectorAll('.tag')) as HTMLButtonElement[];
    expect(tagBtns.map((b) => b.dataset.tag)).toEqual(['perf', 'ux']);
    expect(tagBtns.map((b) => b.textContent)).toEqual(['slow', 'confusing ui']);
    expect(tagBtns.map((b) => b.title)).toEqual(['slow', 'confusing ui']);
  });

  it('adds the surface-light class when the theme requests a light surface', async () => {
    stubConfig('passive', null, undefined, { surface: 'light' });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const root = shadow.querySelector('#root') as HTMLElement;
    expect(root.classList.contains('surface-light')).toBe(true);
    expect(root.classList.contains('br')).toBe(true);
  });

  it('applies the theme position when init options omit it', async () => {
    stubConfig('passive', null, undefined, { position: 'bottom-left' });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect((shadow.querySelector('#root') as HTMLElement).classList.contains('bl')).toBe(true);
  });

  it('lets the init position option override the theme position', async () => {
    stubConfig('passive', null, undefined, { position: 'bottom-left' });
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk', position: 'bottom-right' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect((shadow.querySelector('#root') as HTMLElement).classList.contains('br')).toBe(true);
  });

  it('falls back to the default theme when the config has no theme', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const root = shadow.querySelector('#root') as HTMLElement;
    expect(root.getAttribute('style')).toContain('--tsto-accent:#4ade80');
    expect(root.classList.contains('surface-light')).toBe(false);
    expect((shadow.querySelector('#fab') as HTMLElement).classList.contains('bubble')).toBe(false);
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect((shadow.querySelector('#header span') as HTMLElement).textContent).toBe('Report a problem');
    const tagBtns = Array.from(shadow.querySelectorAll('.tag')) as HTMLButtonElement[];
    expect(tagBtns.map((b) => b.dataset.tag)).toEqual(['bug', 'confusing', 'idea']);
  });

  it('shows the Powered by Testosaurus badge by default when the config omits showBranding', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const badge = shadow.querySelector('#branding') as HTMLAnchorElement | null;
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe('Powered by Testosaurus');
  });

  it('shows the Powered by Testosaurus badge when the config enables branding', async () => {
    stubConfig('passive', null, true);
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#branding')).not.toBeNull();
  });

  it('hides the Powered by Testosaurus badge when the config disables branding', async () => {
    stubConfig('passive', null, false);
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#branding')).toBeNull();
  });

  it('shows a header row with title, pin, and x buttons', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const header = shadow.querySelector('#header');
    expect(header).not.toBeNull();
    expect((header!.querySelector('span') as HTMLElement).textContent).toBe('Report a problem');
    expect(shadow.querySelector('#pin')).not.toBeNull();
    expect(shadow.querySelector('#close-panel')).not.toBeNull();
    expect(shadow.querySelector('#actions')!.querySelector('#close')).toBeNull();
  });

  it('the x button closes the panel and preserves the draft text', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLButtonElement;
    fab.click();
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    raw.value = 'draft in progress';
    raw.dispatchEvent(new Event('input'));
    (shadow.querySelector('#close-panel') as HTMLButtonElement).click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(true);
    fab.click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
    expect((shadow.querySelector('#raw') as HTMLTextAreaElement).value).toBe('draft in progress');
  });

  it('closes the panel on a click outside when unpinned', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
    document.body.click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(true);
  });

  it('does not close the panel on a click outside when pinned', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    (shadow.querySelector('#pin') as HTMLButtonElement).click();
    document.body.click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
  });

  it('does not close the panel on a click inside it', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    (shadow.querySelector('#raw') as HTMLElement).click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
  });

  it('renders a top-edge resize handle', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const handle = shadow.querySelector('#resize-handle');
    expect(handle).not.toBeNull();
  });

  it('makes the textarea auto-fill the panel height', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const panelEl = shadow.querySelector('#panel') as HTMLElement;
    expect(getComputedStyle(panelEl).display).toBe('flex');
    const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
    expect(getComputedStyle(raw).flexGrow).toBe('1');
  });

  it('hides the panel via a [hidden] display:none rule', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const panel = shadow.querySelector('#panel') as HTMLElement;
    expect(panel.hidden).toBe(true);
    const styleEl = shadow.querySelector('style') as HTMLStyleElement;
    const css = styleEl.textContent ?? '';
    expect(css).toContain('#panel[hidden]');
    expect(css).toContain('display: none');
  });

  it('reveals the welcome bubble after 2 seconds and auto-hides it 5 seconds later', async () => {
    vi.useFakeTimers();
    try {
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const welcome = shadow.querySelector('#welcome') as HTMLElement;
      expect(welcome).not.toBeNull();
      expect(welcome.hidden).toBe(true);
      vi.advanceTimersByTime(2000);
      expect(welcome.hidden).toBe(false);
      expect(welcome.textContent).toContain("Testo's listening");
      vi.advanceTimersByTime(5000);
      expect(welcome.hidden).toBe(true);
      expect(localStorage.getItem('testosaurus:welcome-seen')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the panel on the first click after the welcome bubble auto-hides', async () => {
    vi.useFakeTimers();
    try {
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const welcome = shadow.querySelector('#welcome') as HTMLElement;
      const fab = shadow.querySelector('#fab') as HTMLButtonElement;
      vi.advanceTimersByTime(2000);
      vi.advanceTimersByTime(5000);
      expect(welcome.hidden).toBe(true);
      fab.click();
      expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
      expect(welcome.hidden).toBe(true);
      expect(localStorage.getItem('testosaurus:welcome-seen')).toBe('true');
      vi.advanceTimersByTime(5000);
      expect(welcome.hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('engages on the first testo click before the entrance, marking seen and opening the panel', async () => {
    vi.useFakeTimers();
    try {
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const welcome = shadow.querySelector('#welcome') as HTMLElement;
      const fab = shadow.querySelector('#fab') as HTMLButtonElement;
      fab.click();
      expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
      expect(localStorage.getItem('testosaurus:welcome-seen')).toBe('true');
      vi.advanceTimersByTime(2000);
      expect(welcome.hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shrinks the launcher to a peek tab for the session when Not now is chosen and restores it on click', async () => {
    vi.useFakeTimers();
    try {
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const welcome = shadow.querySelector('#welcome') as HTMLElement;
      const fab = shadow.querySelector('#fab') as HTMLButtonElement;
      vi.advanceTimersByTime(2000);
      (welcome.querySelector('[data-welcome-choice="no"]') as HTMLButtonElement).click();
      expect(welcome.hidden).toBe(true);
      expect(fab.classList.contains('peek')).toBe(true);
      vi.advanceTimersByTime(1000);
      expect(fab.style.display).toBe('');
      expect(fab.hidden).toBe(false);
      expect(localStorage.getItem('testosaurus:welcome-seen')).toBe('true');
      expect(sessionStorage.getItem('testosaurus:welcome-ducked')).toBe('true');
      fab.click();
      expect(fab.classList.contains('peek')).toBe(false);
      expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts as a peek tab on init when the session ducked the launcher earlier and restores it on focus', async () => {
    sessionStorage.setItem('testosaurus:welcome-ducked', 'true');
    vi.useFakeTimers();
    try {
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const fab = shadow.querySelector('#fab') as HTMLButtonElement;
      vi.advanceTimersByTime(2400);
      expect(fab.classList.contains('peek')).toBe(true);
      expect(fab.style.display).toBe('');
      fab.dispatchEvent(new FocusEvent('focus'));
      expect(fab.classList.contains('peek')).toBe(false);
      expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores a peeking launcher when the page opens the widget from its own button', async () => {
    sessionStorage.setItem('testosaurus:welcome-ducked', 'true');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLButtonElement;
    expect(fab.classList.contains('peek')).toBe(true);
    expect((await import('./ui')).openWidget()).toBe(true);
    expect(fab.classList.contains('peek')).toBe(false);
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
  });

  it('opens the panel when the welcome is accepted', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const welcome = shadow.querySelector('#welcome') as HTMLElement;
    welcome.hidden = false;
    (welcome.querySelector('[data-welcome-choice="yes"]') as HTMLButtonElement).click();
    expect(localStorage.getItem('testosaurus:welcome-seen')).toBe('true');
    expect(welcome.hidden).toBe(true);
    expect(welcome.classList.contains('tutorial')).toBe(false);
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
  });

  it('announces the welcome bubble politely', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#welcome')?.getAttribute('role')).toBe('status');
  });

  it('does not show the welcome toast when already seen', async () => {
    localStorage.setItem('testosaurus:welcome-seen', 'true');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#welcome')).toBeNull();
  });

  it('does not show the welcome toast in active mode', async () => {
    stubConfig('active');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect(shadow.querySelector('#welcome')).toBeNull();
  });

  it('keeps the consent cards hidden on load and shows them on first panel open', async () => {
    const { init } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(true);
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(false);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(false);
  });

  it('hides the consent cards when the panel closes and re-shows them if still pending', async () => {
    const { init } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLButtonElement;
    fab.click();
    (shadow.querySelector('#close-panel') as HTMLButtonElement).click();
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
    fab.click();
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(false);
  });

  it('does not re-show a consent card once answered', async () => {
    const { init, setConsent } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    setConsent(true);
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(false);
  });

  it('does not re-show an answered consent card on panel reopen', async () => {
    const { init } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLButtonElement;
    fab.click();
    const consent = shadow.querySelector('#consent') as HTMLElement;
    expect(consent.hidden).toBe(false);
    (shadow.querySelector('[data-choice="no"]') as HTMLButtonElement).click();
    expect(consent.hidden).toBe(true);
    (shadow.querySelector('#close-panel') as HTMLButtonElement).click();
    fab.click();
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(false);
  });

  it('closing the panel via the FAB hides the consent cards', async () => {
    const { init } = await loadInitModules();
    stubConfig('passive', null, undefined, { consentStyle: 'prompts' });
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const fab = shadow.querySelector('#fab') as HTMLButtonElement;
    fab.click();
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(false);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(false);
    fab.click();
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(true);
    expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
    expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(true);
  });

  it('lets a tester answer separate prompts and send when site storage is blocked', async () => {
    const restoreStorage = blockLocalStorage();
    try {
      const { postMessage } = stubIframe();
      stubConfig('passive', 'sk-test', undefined, { consentStyle: 'prompts' });
      const { init } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      fireTurnstile({ type: 'ready' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      (shadow.querySelector('#fab') as HTMLButtonElement).click();
      expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(false);
      (shadow.querySelector('[data-choice="yes"]') as HTMLButtonElement).click();
      expect((shadow.querySelector('#consent') as HTMLElement).hidden).toBe(true);
      expect((shadow.querySelector('#replay-consent') as HTMLElement).hidden).toBe(false);
      (shadow.querySelector('[data-replay-choice="no"]') as HTMLButtonElement).click();
      const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
      raw.value = 'storage is blocked here';
      raw.dispatchEvent(new Event('input'));
      (shadow.querySelector('#submit') as HTMLButtonElement).click();
      await mintTurnstile(postMessage, 'tok-1');
      await vi.waitFor(() => {
        expect((shadow.querySelector('#status') as HTMLElement).textContent).toBe('Thanks — report sent');
      });
      expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]).includes('/api/submit'))).toBe(true);
    } finally {
      restoreStorage();
    }
  });

  it('remembers the wizard answer for the page when site storage is blocked', async () => {
    const restoreStorage = blockLocalStorage();
    try {
      const { init, getConsentState, getReplayConsent } = await loadInitModules();
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const fab = shadow.querySelector('#fab') as HTMLButtonElement;
      fab.click();
      expect((shadow.querySelector('#consent-screen') as HTMLElement).hidden).toBe(false);
      (shadow.querySelector('#consent-accept') as HTMLButtonElement).click();
      expect(getConsentState()).toBe('granted');
      expect(getReplayConsent()).toBe('granted');
      expect(isCaptureAllowed('passive', 'pending', getConsentState(), getReplayConsent())).toEqual({ screenshot: true, replay: true });
      expect((shadow.querySelector('#panel-form') as HTMLElement).hidden).toBe(false);
      fab.click();
      fab.click();
      expect((shadow.querySelector('#consent-screen') as HTMLElement).hidden).toBe(true);
      expect((shadow.querySelector('#panel-form') as HTMLElement).hidden).toBe(false);
      expect((shadow.querySelector('#capture-state') as HTMLElement).textContent).toBe('Screenshot on · Replay on');
    } finally {
      restoreStorage();
    }
  });

  it('remembers the active consent answer for the page when site storage is blocked', async () => {
    const restoreStorage = blockLocalStorage();
    try {
      stubConfig('active');
      const { init, startReplay } = await loadInitModules();
      const { getActiveConsent } = await import('./activeConsent');
      await init({ endpoint: 'https://w.test', apiKey: 'pk' });
      const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
      const overlay = shadow.querySelector('#active-consent') as HTMLElement;
      expect(overlay.hidden).toBe(false);
      vi.mocked(startReplay).mockClear();
      (overlay.querySelector('[data-active-choice="yes"]') as HTMLButtonElement).click();
      expect(overlay.hidden).toBe(true);
      expect(getActiveConsent()).toBe('granted');
      expect(startReplay).toHaveBeenCalledWith(true);
    } finally {
      restoreStorage();
    }
  });

  it('describes active consent as sent context plus optional screenshot and replay, not video', async () => {
    stubConfig('active');
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const text = (shadow.querySelector('#active-consent') as HTMLElement).textContent ?? '';
    expect(text).not.toMatch(/video/i);
    expect(text).toContain('Every report includes the page URL, browser details and recent console messages.');
    expect(text).toContain('If you agree, reports also include a screenshot and a replay of recent page activity (typed text is masked).');
  });

  it('keeps a change control in active mode and stops replay when the tester declines', async () => {
    stubConfig('active');
    const { init, clearReplay } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    const overlay = shadow.querySelector('#active-consent') as HTMLElement;
    (overlay.querySelector('[data-active-choice="yes"]') as HTMLButtonElement).click();
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const change = shadow.querySelector('#capture-settings') as HTMLButtonElement;
    expect(change.hidden).toBe(false);
    expect(change.textContent).toContain('Screenshot and replay on');
    expect(change.textContent).toContain('Change');
    vi.mocked(clearReplay).mockClear();
    change.click();
    expect(overlay.hidden).toBe(false);
    (overlay.querySelector('[data-active-choice="no"]') as HTMLButtonElement).click();
    expect(overlay.hidden).toBe(true);
    expect(localStorage.getItem('testosaurus:active-consent')).toBe('false');
    expect(clearReplay).toHaveBeenCalled();
    expect((shadow.querySelector('#capture-state') as HTMLElement).textContent).toBe('Screenshot and replay off');
    expect((shadow.querySelector('#panel') as HTMLElement).hidden).toBe(false);
    expect(isCaptureAllowed('active', 'denied', 'granted', 'granted')).toEqual({ screenshot: false, replay: false });
  });

  it('shows the active change control whatever consent style the project chose', async () => {
    stubConfig('active', null, undefined, { consentStyle: 'checkboxes' });
    const { init } = await loadInitModules();
    localStorage.setItem('testosaurus:active-consent', 'true');
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    expect(shadow.querySelector('#consent-inline')).toBeNull();
    const change = shadow.querySelector('#capture-settings') as HTMLButtonElement;
    expect(change).not.toBeNull();
    expect(change.hidden).toBe(false);
    expect((shadow.querySelector('#capture-state') as HTMLElement).textContent).toBe('Screenshot and replay on');
  });

  it('exposes the panel height on the resize handle and keeps it current', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const handle = shadow.querySelector('#resize-handle') as HTMLElement;
    const panel = shadow.querySelector('#panel') as HTMLElement;
    expect(handle.getAttribute('aria-valuemin')).toBe('180');
    expect(Number(handle.getAttribute('aria-valuemax'))).toBeGreaterThan(180);
    expect(handle.getAttribute('aria-valuenow')).not.toBeNull();
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => 300 });
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(panel.style.height).toBe('324px');
    expect(handle.getAttribute('aria-valuenow')).toBe('324');
  });

  it('converts drag distances by the page zoom factor when resizing', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const handle = shadow.querySelector('#resize-handle') as HTMLElement;
    const panel = shadow.querySelector('#panel') as HTMLElement;
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => 300 });
    panel.getBoundingClientRect = () => ({ top: 200, bottom: 800, left: 0, right: 720, width: 720, height: 600, x: 0, y: 200, toJSON: () => ({}) });
    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 340 }));
    expect(panel.style.height).toBe('230px');
    expect(handle.getAttribute('aria-valuenow')).toBe('230');
    document.dispatchEvent(new MouseEvent('mouseup'));
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 100 }));
    expect(panel.style.height).toBe('230px');
  });

  it('resizes one to one without zoom', async () => {
    const { init } = await loadInitModules();
    await init({ endpoint: 'https://w.test', apiKey: 'pk' });
    const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
    (shadow.querySelector('#fab') as HTMLButtonElement).click();
    const handle = shadow.querySelector('#resize-handle') as HTMLElement;
    const panel = shadow.querySelector('#panel') as HTMLElement;
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => 400 });
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 800, left: 0, right: 360, width: 360, height: 400, x: 0, y: 400, toJSON: () => ({}) });
    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 500 }));
    expect(panel.style.height).toBe('300px');
    document.dispatchEvent(new MouseEvent('mouseup'));
  });
});

describe('isCaptureAllowed', () => {
  it('passive mode uses the per-key consent states', () => {
    const result = isCaptureAllowed('passive', 'pending', 'granted', 'denied');
    expect(result).toEqual({ screenshot: true, replay: false });
  });

  it('active mode granted enables both', () => {
    const result = isCaptureAllowed('active', 'granted', 'pending', 'pending');
    expect(result).toEqual({ screenshot: true, replay: true });
  });

  it('active mode denied disables both regardless of passive keys', () => {
    const result = isCaptureAllowed('active', 'denied', 'granted', 'granted');
    expect(result).toEqual({ screenshot: false, replay: false });
  });

  it('active mode pending disables both', () => {
    const result = isCaptureAllowed('active', 'pending', 'granted', 'granted');
    expect(result).toEqual({ screenshot: false, replay: false });
  });
});

describe('queue flush', () => {
  beforeEach(() => {
    resetWidgetRuntime();
    localStorage.clear();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
    delete (window as unknown as Record<string, unknown>).Testosaurus;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/config')) {
        return new Response(JSON.stringify({ mode: 'passive' }), { status: 200 });
      }
      return apiAnswer(url);
    }));
  });

  it('flushes a pre-existing init queue when the module loads', async () => {
    (window as unknown as { Testosaurus: { q: unknown[] } }).Testosaurus = {
      q: [{ endpoint: 'https://w.test', apiKey: 'pk' }]
    };
    await import('./index');
    await trackMountedWidget();
    await new Promise((r) => setTimeout(r, 50));
    const root = document.getElementById('testosaurus-root');
    expect(root).not.toBeNull();
    expect(root!.shadowRoot!.querySelector('#fab')).not.toBeNull();
  });

  it('is a no-op when no queue exists', async () => {
    await import('./index');
    await trackMountedWidget();
    await new Promise((r) => setTimeout(r, 50));
    expect(document.getElementById('testosaurus-root')).toBeNull();
  });

  it('ignores non-object entries in the queue without throwing', async () => {
    (window as unknown as { Testosaurus: { q: unknown[] } }).Testosaurus = {
      q: [null, undefined, 42, 'str', { endpoint: 'https://w.test', apiKey: 'pk' }]
    };
    await import('./index');
    await trackMountedWidget();
    await new Promise((r) => setTimeout(r, 50));
    const root = document.getElementById('testosaurus-root');
    expect(root).not.toBeNull();
    expect(root!.shadowRoot!.querySelector('#fab')).not.toBeNull();
  });
});
