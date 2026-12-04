import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { reporterContactSchema } from '@testosaurus/shared';

vi.mock('./chunk-loader', () => ({ setChunkFallbackBase: vi.fn(), loadChunk: vi.fn() }));
vi.mock('./screenshot', () => ({ captureScreenshot: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') }));
vi.mock('./replay', () => ({
  startReplay: vi.fn(),
  stopReplay: vi.fn(),
  clearReplay: vi.fn(),
  getReplayEvents: vi.fn(() => []),
  getReplayBlob: vi.fn(() => new Blob(['{}'])),
  getLatestReplaySegmentBlob: vi.fn(() => null),
  trimReplayToLatestSegment: vi.fn()
}));

const RUNTIME_KEY = Symbol.for('testosaurus.runtime');
const TURNSTILE_ORIGIN = 'https://w.test';
const CONTACT = { appName: 'Acme', privacyUrl: 'https://acme.test/privacy' };
const INVALID = 'Enter a valid email, or untick “Email me about this report”.';

let unmountLoaded: (() => void) | null = null;
let turnstileFrame: HTMLIFrameElement | null = null;

function stubIframe(): ReturnType<typeof vi.fn> {
  const postMessage = vi.fn();
  const originalCreateElement = document.createElement.bind(document);
  const iframe = originalCreateElement('iframe');
  turnstileFrame = iframe;
  Object.defineProperty(iframe, 'contentWindow', { configurable: true, value: { postMessage } });
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'iframe' ? iframe : originalCreateElement(tag))) as unknown as typeof document.createElement);
  return postMessage;
}

function fireTurnstile(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin: TURNSTILE_ORIGIN, source: turnstileFrame?.contentWindow ?? null }));
}

async function mintTurnstile(postMessage: ReturnType<typeof vi.fn>, token: string): Promise<void> {
  const count = (): number => postMessage.mock.calls.filter((call) => (call[0] as { type?: string }).type === 'request-token').length;
  const seen = count();
  await vi.waitFor(() => expect(count()).toBeGreaterThan(seen));
  fireTurnstile({ type: 'token', token });
}

function stubConfig(extra: Record<string, unknown>, submitStatus = 200): void {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/api/config')) return new Response(JSON.stringify({ mode: 'passive', turnstileSiteKey: 'sk-test', turnstileCData: 'project-1', ...extra }), { status: 200 });
    if (url.includes('/api/report-grant')) return new Response(JSON.stringify({ grant: 'g', tickets: { screenshot: 's', replay: 'r' } }), { status: 201 });
    if (url.includes('/api/screenshot') || url.includes('/api/replay')) return new Response(JSON.stringify({ key: 'k' }), { status: 200 });
    return new Response(JSON.stringify({ id: 'x', ok: true }), { status: submitStatus });
  }));
}

function submitBodies(): Array<Record<string, unknown>> {
  return vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).includes('/api/submit')).map((c) => JSON.parse((c[1] as RequestInit).body as string) as Record<string, unknown>);
}

async function mount(options: { reporterEmail?: string } = {}) {
  const { init } = await import('./init');
  unmountLoaded = (await import('./ui')).unmountWidget;
  const postMessage = stubIframe();
  await init({ endpoint: TURNSTILE_ORIGIN, apiKey: 'pk', ...options });
  fireTurnstile({ type: 'ready' });
  const shadow = document.getElementById('testosaurus-root')!.shadowRoot!;
  (shadow.querySelector('#fab') as HTMLButtonElement).click();
  const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
  const q = <T extends Element>(selector: string): T => shadow.querySelector(selector) as T;
  const typeReport = (text = 'The checkout button does nothing'): void => {
    raw.value = text;
    raw.dispatchEvent(new Event('input'));
  };
  const tick = (checked: boolean): void => {
    const box = q<HTMLInputElement>('#reporter-optin');
    box.checked = checked;
    box.dispatchEvent(new Event('change'));
  };
  const typeEmail = (value: string): void => {
    const input = q<HTMLInputElement>('#reporter-email');
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  return { shadow, postMessage, q, typeReport, tick, typeEmail };
}

describe('reporter email field and captures switch', () => {
  beforeAll(async () => {
    (await import('./consoleRing')).installConsoleCapture();
  });

  beforeEach(() => {
    unmountLoaded?.();
    unmountLoaded = null;
    delete (globalThis as unknown as Record<symbol, unknown>)[RUNTIME_KEY];
    localStorage.clear();
    sessionStorage.clear();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('says Report a problem on the launcher, panel title, field label and close button', async () => {
    stubConfig({ theme: { launcher: 'pill' } });
    const { shadow, q } = await mount();
    const fab = q<HTMLButtonElement>('#fab');
    expect(fab.title).toBe('Report a problem');
    expect(fab.getAttribute('aria-label')).toBe('Report a problem');
    expect(fab.textContent).toBe('Report a problem');
    expect(q('#panel-title').textContent).toBe('Report a problem');
    expect(q('label[for="raw"]').textContent).toBe('Your report');
    expect(shadow.querySelector('#close-panel')!.getAttribute('aria-label')).toBe('Close');
  });

  it('hides the email field when reporterContact is null or missing', async () => {
    stubConfig({ reporterContact: null });
    expect((await mount()).shadow.querySelector('#reporter')).toBeNull();
    unmountLoaded?.();
    delete (globalThis as unknown as Record<symbol, unknown>)[RUNTIME_KEY];
    document.body.replaceChildren();
    vi.resetModules();
    stubConfig({});
    expect((await mount()).shadow.querySelector('#reporter')).toBeNull();
  });

  it('shows an unticked checkbox with the details hidden, then reveals the field and note when ticked', async () => {
    stubConfig({ reporterContact: CONTACT });
    const { q, tick } = await mount();
    const box = q<HTMLInputElement>('#reporter-optin');
    expect(box.checked).toBe(false);
    expect(box.closest('label')!.textContent).toBe('Email me about this report');
    expect(q<HTMLElement>('#reporter-details').hidden).toBe(true);
    tick(true);
    const input = q<HTMLInputElement>('#reporter-email');
    expect(q<HTMLElement>('#reporter-details').hidden).toBe(false);
    expect(input.type).toBe('email');
    expect(input.getAttribute('autocomplete')).toBe('email');
    expect(input.maxLength).toBe(254);
    expect(input.required).toBe(true);
    expect(input.getAttribute('aria-describedby')).toBe('reporter-note');
    const note = q<HTMLElement>('#reporter-note');
    expect(note.textContent).toBe('Acme gets your address to reply about this report and to tell you when it is fixed. Every email has a link to stop them. Privacy');
    const link = note.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(CONTACT.privacyUrl);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
  });

  it('prefills from reporterEmail without ticking the box', async () => {
    stubConfig({ reporterContact: CONTACT });
    const { q } = await mount({ reporterEmail: 'ada@example.com' });
    expect(q<HTMLInputElement>('#reporter-email').value).toBe('ada@example.com');
    expect(q<HTMLInputElement>('#reporter-optin').checked).toBe(false);
  });

  it('blocks send and explains when the ticked address is invalid', async () => {
    stubConfig({ reporterContact: CONTACT });
    const { q, typeReport, tick, typeEmail } = await mount();
    typeReport();
    expect(q<HTMLButtonElement>('#submit').disabled).toBe(false);
    tick(true);
    expect(q<HTMLButtonElement>('#submit').disabled).toBe(true);
    expect(q('#status').textContent).toBe(INVALID);
    typeEmail('nope');
    expect(q<HTMLButtonElement>('#submit').disabled).toBe(true);
    typeEmail('ada@example.com');
    expect(q<HTMLButtonElement>('#submit').disabled).toBe(false);
    expect(q('#status').textContent).toBe('');
    typeEmail('bad');
    tick(false);
    expect(q<HTMLButtonElement>('#submit').disabled).toBe(false);
    expect(q('#status').textContent).toBe('');
  });

  it('accepts exactly the addresses the server accepts, so no ticked report loses its contact', async () => {
    stubConfig({ reporterContact: CONTACT });
    const { q, typeReport, tick, typeEmail } = await mount();
    typeReport();
    tick(true);
    for (const email of ['ada@example.com', 'a.b+c@sub.example.co', 'ada@example.c', 'a..b@example.com', '.ada@example.com', 'ada@localhost', 'ada@example.123', 'ada@-example.com']) {
      typeEmail(email);
      const serverAccepts = reporterContactSchema.safeParse({ email, consent: true, consentVersion: 1 }).success;
      expect(q<HTMLButtonElement>('#submit').disabled, email).toBe(!serverAccepts);
    }
  });

  it('sends the exact reporter payload, keeps the address out of the text, and resets after success', async () => {
    stubConfig({ reporterContact: CONTACT });
    const { q, postMessage, typeReport, tick, typeEmail } = await mount();
    typeReport();
    tick(true);
    typeEmail('  Ada@Example.COM ');
    q<HTMLButtonElement>('#submit').click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => expect(q('#status').textContent).toBe('Sent. Check your inbox for a confirmation.'));
    const [body] = submitBodies();
    expect(body.reporter).toEqual({ email: 'ada@example.com', consent: true, consentVersion: 1 });
    expect(JSON.stringify({ raw: body.raw, context: body.context })).not.toContain('ada@example.com');
    expect(q<HTMLInputElement>('#reporter-optin').checked).toBe(false);
    expect(q<HTMLElement>('#reporter-details').hidden).toBe(true);
    expect(q<HTMLInputElement>('#reporter-email').value).toBe('Ada@Example.COM');
  });

  it('sends no reporter when the box is unticked', async () => {
    stubConfig({ reporterContact: CONTACT });
    const { q, postMessage, typeReport, typeEmail } = await mount({ reporterEmail: 'ada@example.com' });
    typeEmail('ada@example.com');
    typeReport();
    q<HTMLButtonElement>('#submit').click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => expect(q('#status').textContent).toBe('Thanks — report sent'));
    expect('reporter' in submitBodies()[0]).toBe(false);
  });

  it('keeps the reporter on a queued report', async () => {
    stubConfig({ reporterContact: CONTACT }, 503);
    const { q, postMessage, typeReport, tick, typeEmail } = await mount();
    typeReport();
    tick(true);
    typeEmail('ada@example.com');
    q<HTMLButtonElement>('#submit').click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => expect(localStorage.getItem('testosaurus:pending')).not.toBeNull());
    const queued = JSON.parse(localStorage.getItem('testosaurus:pending')!) as Array<Record<string, unknown>>;
    expect(queued[0].reporter).toEqual({ email: 'ada@example.com', consent: true, consentVersion: 1 });
  });

  it.each(['wizard', 'prompts', 'checkboxes'] as const)('hides every capture control and never uploads when captures are off (%s)', async (consentStyle) => {
    stubConfig({ captures: false, theme: { consentStyle } });
    const consent = await import('./consent');
    const replayConsent = await import('./replayConsent');
    consent.setConsent(true);
    replayConsent.setReplayConsent(true);
    const { shadow, q, postMessage, typeReport } = await mount();
    for (const selector of ['#capture-settings', '#consent-inline', '#consent-screen', '#consent', '#replay-consent', '[data-consent-toggle]']) {
      expect(shadow.querySelector(selector)).toBeNull();
    }
    expect(q('#context-note').textContent).toBe('Your report includes the page URL, browser details and recent console warnings or errors.');
    typeReport();
    q<HTMLButtonElement>('#submit').click();
    await mintTurnstile(postMessage, 'tok-1');
    await vi.waitFor(() => expect(q('#status').textContent).toBe('Thanks — report sent'));
    const urls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/api/report-grant') || u.includes('/api/screenshot') || u.includes('/api/replay'))).toBe(false);
    const { captureScreenshot } = await import('./screenshot');
    expect(captureScreenshot).not.toHaveBeenCalled();
    const { startReplay } = await import('./replay');
    expect(startReplay).not.toHaveBeenCalledWith(true);
  });

  it('keeps the capture options when the server says nothing about captures', async () => {
    stubConfig({});
    const { shadow } = await mount();
    expect(shadow.querySelector('#consent-screen')).not.toBeNull();
    expect(shadow.querySelector('#capture-settings')).not.toBeNull();
  });
});
