import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmitPayload } from '@testosaurus/shared';
import { installConsoleCapture } from './consoleRing';
import { flushQueue, readQueue } from './queue';
import { clearReplay, getLatestReplaySegmentBlob, getReplayBlob, trimReplayToLatestSegment } from './replay';
import { captureScreenshot } from './screenshot';
import { submitFlow } from './submit-flow';
import type { Transport } from './transport';
import type { TurnstileHandle } from './turnstile';
import type { SubmitResult } from './sdk-types';

vi.mock('./screenshot', () => ({ captureScreenshot: vi.fn() }));
vi.mock('./replay', () => ({
  getReplayBlob: vi.fn(() => null),
  getLatestReplaySegmentBlob: vi.fn(() => null),
  trimReplayToLatestSegment: vi.fn(),
  clearReplay: vi.fn(),
  startReplay: vi.fn()
}));

function quotaError(code: string): Error {
  const err = new Error('monthly submission allowance exhausted') as Error & { status?: number; code?: string };
  err.status = 429;
  err.code = code;
  return err;
}

function makeTransport(submit: Transport['submit']): Transport {
  return {
    submit,
    requestGrant: vi.fn(),
    uploadScreenshot: vi.fn().mockRejectedValue(new Error('no upload')),
    uploadReplay: vi.fn().mockRejectedValue(new Error('no upload')),
    getConfig: vi.fn()
  };
}

function makeTurnstile(): TurnstileHandle {
  return { getToken: () => Promise.resolve('tok'), reset: () => {}, failed: false, lastError: null };
}

function flow(transport: Transport, turnstile: TurnstileHandle = makeTurnstile()): Promise<SubmitResult> {
  return submitFlow({ raw: 'a bug', selectedTags: [], mode: 'passive', turnstile, transport });
}

function rejection(status: number, code: string | undefined, message: string): Error {
  return Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('submitFlow quota rejections', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    localStorage.setItem('testosaurus:replay-consent', 'false');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it.each(['quota_exceeded', 'balance_exhausted', 'daily_limit'])(
    'shows the neutral message and does not queue on a 429 %s rejection',
    async (code) => {
      const transport = makeTransport(vi.fn().mockRejectedValue(quotaError(code)));
      const result = await flow(transport);
      expect(result).toEqual({ ok: false, reason: 'Thanks \u2014 the report couldn\u2019t be delivered right now.' });
      expect(readQueue()).toHaveLength(0);
    }
  );
});

describe('submitFlow tester messages', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    localStorage.setItem('testosaurus:replay-consent', 'false');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('asks for a few words on a link_only rejection and warns with the raw error', async () => {
    const err = rejection(400, 'link_only', 'spam detected');
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: false, reason: 'Add a few words about what went wrong.' });
    expect(console.warn).toHaveBeenCalledWith('[testosaurus] report rejected', 400, 'link_only', err, expect.any(String));
    expect(readQueue()).toHaveLength(0);
  });

  it.each(['verification_required', 'verification_failed'])('asks to try again on a 403 %s rejection', async (code) => {
    const err = rejection(403, code, 'verification failed');
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: false, reason: "We couldn't verify this browser. Please try again." });
    expect(console.warn).toHaveBeenCalledWith('[testosaurus] report rejected', 403, code, err, expect.stringContaining('bot protection'));
    expect(readQueue()).toHaveLength(0);
  });

  it('points the developer at the allowed addresses on a domain_mismatch rejection and keeps the tester copy generic', async () => {
    const err = rejection(403, 'domain_mismatch', 'origin not allowed');
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: false, reason: "Couldn't send this report right now. Your text is still here." });
    expect(console.warn).toHaveBeenCalledWith('[testosaurus] report rejected', 403, 'domain_mismatch', err, expect.stringContaining("add this site's host to the allowed addresses in settings → install & domains."));
    expect(readQueue()).toHaveLength(0);
  });

  it('points the developer at the apiKey on a 401', async () => {
    const err = rejection(401, undefined, 'unauthorized');
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: false, reason: "Couldn't send this report right now. Your text is still here." });
    expect(console.warn).toHaveBeenCalledWith('[testosaurus] report rejected', 401, undefined, err, expect.stringContaining('apiKey'));
  });

  it.each([
    [400, 'invalid_payload', 'invalid payload'],
    [400, 'honeypot', 'spam detected'],
    [404, 'not_found', 'project not found'],
    [413, 'too_large', 'payload too large'],
    [422, undefined, 'unprocessable entity'],
    [418, 'teapot', 'something unheard of']
  ])('never shows the raw server string for a %i %s rejection', async (status, code, message) => {
    const err = rejection(status, code, message);
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: false, reason: "Couldn't send this report right now. Your text is still here." });
    expect(JSON.stringify(result)).not.toContain(message);
    const warning = vi.mocked(console.warn).mock.calls.find((args) => args[0] === '[testosaurus] report rejected');
    expect(warning?.slice(0, 4)).toEqual(['[testosaurus] report rejected', status, code, err]);
    expect(readQueue()).toHaveLength(0);
  });

  it.each([
    ['a 429 rate_limited', rejection(429, 'rate_limited', 'too many requests')],
    ['a 429 without a code', rejection(429, undefined, 'rate limited')]
  ])('shows the rate limit copy for %s without queueing', async (_label, err) => {
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: false, reason: 'Too many reports - try again in a minute.' });
    expect(readQueue()).toHaveLength(0);
  });

  it.each([
    ['a 500', rejection(500, undefined, 'boom')],
    ['a 503 with a code', rejection(503, 'unavailable', 'later')],
    ['a 408', rejection(408, undefined, 'request timeout')]
  ])('saves the report for later after %s and says so', async (_label, err) => {
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(err)));
    expect(result).toEqual({ ok: true, queued: true, retrying: true });
    expect(readQueue()).toHaveLength(1);
  });

  it('saves the report for later on a network failure and says so', async () => {
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))));
    expect(result).toEqual({ ok: true, queued: true, retrying: true });
    expect(readQueue()).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/^\[testosaurus\] /), expect.any(TypeError));
  });

  it('saves the report for later when the request times out', async () => {
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError'))));
    expect(result).toEqual({ ok: true, queued: true, retrying: true });
    expect(readQueue()).toHaveLength(1);
  });

  it('reports a delivery failure when the queue cannot be written', async () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const result = await flow(makeTransport(vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))));
    expect(result).toEqual({ ok: false, reason: "Couldn't send this report right now. Your text is still here." });
  });

  it('reports success without a queued flag when the report is delivered', async () => {
    const result = await flow(capturingTransport());
    expect(result).toEqual({ ok: true });
  });
});

describe('submitFlow offline and verification', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    localStorage.setItem('testosaurus:replay-consent', 'false');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('queues the report without a token and sends nothing while the browser is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const turnstile: TurnstileHandle = { getToken: vi.fn().mockResolvedValue(null), reset: vi.fn(), failed: false, lastError: null };
    const transport = capturingTransport();
    const result = await flow(transport, turnstile);
    expect(result).toEqual({ ok: true, queued: true });
    expect(transport.submit).not.toHaveBeenCalled();
    expect(turnstile.getToken).not.toHaveBeenCalled();
    const [queued] = readQueue();
    expect(queued.raw).toBe('a bug');
    expect(queued).not.toHaveProperty('turnstileToken');
    expect(queued.clientSubmissionId).toMatch(UUID);
  });

  it('queues the report when the connection drops while the token is being minted', async () => {
    const turnstile: TurnstileHandle = {
      getToken: vi.fn(async () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        return null;
      }),
      reset: vi.fn(),
      failed: false,
      lastError: null
    };
    const transport = capturingTransport();
    const result = await flow(transport, turnstile);
    expect(result).toEqual({ ok: true, queued: true });
    expect(transport.submit).not.toHaveBeenCalled();
    expect(readQueue()[0]).not.toHaveProperty('turnstileToken');
  });

  it('fails with the verify copy and a console hint when online but no token can be minted', async () => {
    const turnstile: TurnstileHandle = { getToken: () => Promise.resolve(null), reset: () => {}, failed: true, lastError: 'turnstile iframe did not load (CSP?)' };
    const transport = capturingTransport();
    const result = await flow(transport, turnstile);
    expect(result).toEqual({ ok: false, reason: "We couldn't verify this browser. Please try again." });
    expect(transport.submit).not.toHaveBeenCalled();
    expect(readQueue()).toHaveLength(0);
    expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/^\[testosaurus\] /), expect.stringContaining('sitekey'));
  });

  it.each([
    ['a failed widget', { failed: true, lastError: 'widget failed' }, 'sitekey'],
    ['a minting error', { failed: false, lastError: 'widget not ready' }, 'widget not ready'],
    ['no reported reason', { failed: false, lastError: null }, 'no token']
  ])('keeps the Turnstile reason for the console after %s', async (_label, state, hint) => {
    const turnstile: TurnstileHandle = { getToken: () => Promise.resolve(null), reset: () => {}, ...state };
    const result = await flow(capturingTransport(), turnstile);
    expect(JSON.stringify(result)).not.toMatch(/Turnstile|sitekey|CSP|iframe/);
    expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/^\[testosaurus\] /), expect.stringContaining(hint));
  });

  it('gives each report one clientSubmissionId and keeps it through the queue', async () => {
    const failing = makeTransport(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await flow(failing);
    const [queued] = readQueue();
    expect(queued.clientSubmissionId).toMatch(UUID);
    const submitted: SubmitPayload[] = [];
    const recovered = capturingTransport({
      submit: vi.fn(async (payload: SubmitPayload) => {
        submitted.push(payload);
        return { id: 'r1', ok: true as const };
      })
    });
    await flushQueue(recovered, () => Promise.resolve('tok'), () => {});
    expect(submitted[0].clientSubmissionId).toBe(queued.clientSubmissionId);
    expect(readQueue()).toHaveLength(0);
  });

  it('sends the same clientSubmissionId the queue would keep on a direct delivery', async () => {
    const transport = capturingTransport();
    await flow(transport);
    expect(transport.payloads[0].clientSubmissionId).toMatch(UUID);
    expect(transport.payloads[0]).not.toHaveProperty('turnstileToken');
    expect(vi.mocked(transport.submit).mock.calls[0][1]).toBe('tok');
  });

  it('gives different reports different ids', async () => {
    const transport = capturingTransport();
    await flow(transport);
    await flow(transport);
    expect(transport.payloads[0].clientSubmissionId).not.toBe(transport.payloads[1].clientSubmissionId);
  });
});

function uploadError(status: number): Error {
  return Object.assign(new Error(`upload failed: ${status}`), { status });
}

function sizedBlob(bytes: number): Blob {
  return { size: bytes } as Blob;
}

function capturingTransport(overrides: Partial<Transport> = {}): Transport & { payloads: SubmitPayload[] } {
  const payloads: SubmitPayload[] = [];
  return {
    submit: vi.fn(async (payload: SubmitPayload) => {
      payloads.push(payload);
      return { id: 'r1', ok: true as const };
    }),
    requestGrant: vi.fn().mockResolvedValue({ grant: 'grant-1', tickets: { screenshot: 'ticket-shot', replay: 'ticket-replay' } }),
    uploadScreenshot: vi.fn().mockResolvedValue('shots/demo/a.png'),
    uploadReplay: vi.fn().mockResolvedValue('replays/demo/a.json'),
    getConfig: vi.fn(),
    ...overrides,
    payloads
  };
}

describe('submitFlow screenshot status', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    vi.mocked(captureScreenshot).mockReset();
    localStorage.setItem('testosaurus:screenshot-consent', 'true');
    localStorage.setItem('testosaurus:replay-consent', 'false');
  });

  it('records ok with the uploaded ref', async () => {
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    const transport = capturingTransport();
    expect(await flow(transport)).toEqual({ ok: true });
    expect(transport.payloads[0].context).toMatchObject({ screenshotRef: 'shots/demo/a.png', screenshotStatus: 'ok' });
  });

  it('records the capture failure the screenshot module reports', async () => {
    vi.mocked(captureScreenshot).mockImplementation(async (onFailure) => {
      onFailure?.('too_large');
      return null;
    });
    const transport = capturingTransport();
    await flow(transport);
    expect(transport.uploadScreenshot).not.toHaveBeenCalled();
    expect(transport.payloads[0].context.screenshotStatus).toBe('too_large');
    expect(transport.payloads[0].context.screenshotRef).toBeUndefined();
  });

  it('records capture_failed when nothing was captured', async () => {
    vi.mocked(captureScreenshot).mockResolvedValue(null);
    const transport = capturingTransport();
    await flow(transport);
    expect(transport.payloads[0].context.screenshotStatus).toBe('capture_failed');
  });

  it('records upload_failed when the upload is rejected with 413 and still sends the report', async () => {
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const transport = capturingTransport({ uploadScreenshot: vi.fn().mockRejectedValue(uploadError(413)) });
    expect(await flow(transport)).toEqual({ ok: true });
    expect(transport.payloads[0].context.screenshotStatus).toBe('upload_failed');
    expect(transport.payloads[0].context.screenshotRef).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('sends no screenshot status without screenshot consent', async () => {
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    const transport = capturingTransport();
    await flow(transport);
    expect(captureScreenshot).not.toHaveBeenCalled();
    expect(transport.payloads[0].context.screenshotStatus).toBeUndefined();
  });
});

describe('submitFlow replay upload', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    vi.mocked(getReplayBlob).mockReset();
    vi.mocked(getLatestReplaySegmentBlob).mockReset();
    vi.mocked(trimReplayToLatestSegment).mockReset();
    vi.mocked(clearReplay).mockReset();
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    localStorage.setItem('testosaurus:replay-consent', 'true');
  });

  it('uploads the whole buffer when it fits', async () => {
    const blob = sizedBlob(1024);
    vi.mocked(getReplayBlob).mockReturnValue(blob);
    const transport = capturingTransport();
    await flow(transport);
    expect(transport.uploadReplay).toHaveBeenCalledWith(blob, 'ticket-replay');
    expect(getLatestReplaySegmentBlob).not.toHaveBeenCalled();
    expect(clearReplay).toHaveBeenCalled();
    expect(transport.payloads[0].context.replayRef).toBe('replays/demo/a.json');
  });

  it('uploads only the latest segment when the buffer is above 10 MB', async () => {
    const latest = sizedBlob(4 * 1024 * 1024);
    vi.mocked(getReplayBlob).mockReturnValue(sizedBlob(10 * 1024 * 1024 + 1));
    vi.mocked(getLatestReplaySegmentBlob).mockReturnValue(latest);
    const transport = capturingTransport();
    await flow(transport);
    expect(transport.uploadReplay).toHaveBeenCalledTimes(1);
    expect(transport.uploadReplay).toHaveBeenCalledWith(latest, 'ticket-replay');
  });

  it('trims the buffer to the latest segment after a 413', async () => {
    vi.mocked(getReplayBlob).mockReturnValue(sizedBlob(9 * 1024 * 1024));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const transport = capturingTransport({ uploadReplay: vi.fn().mockRejectedValue(uploadError(413)) });
    expect(await flow(transport)).toEqual({ ok: true });
    expect(trimReplayToLatestSegment).toHaveBeenCalledTimes(1);
    expect(clearReplay).not.toHaveBeenCalled();
    expect(transport.payloads[0].context.replayRef).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('submitFlow grant flow', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    vi.mocked(captureScreenshot).mockReset();
    vi.mocked(getReplayBlob).mockReset();
    vi.mocked(getLatestReplaySegmentBlob).mockReset();
    vi.mocked(trimReplayToLatestSegment).mockReset();
    vi.mocked(clearReplay).mockReset();
    localStorage.setItem('testosaurus:screenshot-consent', 'true');
    localStorage.setItem('testosaurus:replay-consent', 'true');
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    vi.mocked(getReplayBlob).mockReturnValue(sizedBlob(1024));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('captures the screenshot before it asks for the token', async () => {
    const order: string[] = [];
    vi.mocked(captureScreenshot).mockImplementation(async () => {
      order.push('capture');
      return 'data:image/png;base64,aGVsbG8=';
    });
    const turnstile: TurnstileHandle = {
      getToken: vi.fn(async () => {
        order.push('token');
        return 'tok';
      }),
      reset: vi.fn(),
      failed: false,
      lastError: null
    };
    await flow(capturingTransport(), turnstile);
    expect(order).toEqual(['capture', 'token']);
  });

  it('asks for one grant with the token, the id and both kinds, uploads with the tickets and submits the grant without a token', async () => {
    const transport = capturingTransport();
    expect(await flow(transport)).toEqual({ ok: true });
    expect(transport.requestGrant).toHaveBeenCalledTimes(1);
    expect(transport.requestGrant).toHaveBeenCalledWith('tok', expect.stringMatching(UUID), ['screenshot', 'replay']);
    expect(transport.uploadScreenshot).toHaveBeenCalledWith('data:image/png;base64,aGVsbG8=', 'ticket-shot');
    expect(transport.uploadReplay).toHaveBeenCalledWith(expect.anything(), 'ticket-replay');
    const [sent, token] = vi.mocked(transport.submit).mock.calls[0];
    expect(token).toBeUndefined();
    expect(sent.grant).toBe('grant-1');
    expect(sent.clientSubmissionId).toBe(vi.mocked(transport.requestGrant).mock.calls[0][1]);
    expect(sent.context).toMatchObject({ screenshotRef: 'shots/demo/a.png', screenshotStatus: 'ok', replayRef: 'replays/demo/a.json' });
  });

  it('asks only for the kinds it captured', async () => {
    localStorage.setItem('testosaurus:replay-consent', 'false');
    const transport = capturingTransport();
    await flow(transport);
    expect(transport.requestGrant).toHaveBeenCalledWith('tok', expect.stringMatching(UUID), ['screenshot']);
  });

  it('never asks for a grant for a text-only report', async () => {
    localStorage.setItem('testosaurus:screenshot-consent', 'false');
    localStorage.setItem('testosaurus:replay-consent', 'false');
    const transport = capturingTransport();
    expect(await flow(transport)).toEqual({ ok: true });
    expect(transport.requestGrant).not.toHaveBeenCalled();
    const [sent, token] = vi.mocked(transport.submit).mock.calls[0];
    expect(token).toBe('tok');
    expect(sent).not.toHaveProperty('grant');
  });

  it('queues the report without refs or grant, marks the screenshot upload_failed and trims the replay when the grant request cannot reach the server', async () => {
    const transport = capturingTransport({ requestGrant: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) });
    expect(await flow(transport)).toEqual({ ok: true, queued: true, retrying: true });
    expect(transport.uploadScreenshot).not.toHaveBeenCalled();
    expect(transport.uploadReplay).not.toHaveBeenCalled();
    expect(transport.submit).not.toHaveBeenCalled();
    expect(trimReplayToLatestSegment).toHaveBeenCalledTimes(1);
    const [queued] = readQueue();
    expect(queued.context.screenshotStatus).toBe('upload_failed');
    expect(queued.context).not.toHaveProperty('screenshotRef');
    expect(queued.context).not.toHaveProperty('replayRef');
    expect(queued).not.toHaveProperty('grant');
    expect(queued.clientSubmissionId).toMatch(UUID);
  });

  it('shows the verify copy and uploads nothing when the grant is refused for verification', async () => {
    const transport = capturingTransport({ requestGrant: vi.fn().mockRejectedValue(rejection(403, 'verification_failed', 'verification failed')) });
    expect(await flow(transport)).toEqual({ ok: false, reason: "We couldn't verify this browser. Please try again." });
    expect(transport.uploadScreenshot).not.toHaveBeenCalled();
    expect(transport.uploadReplay).not.toHaveBeenCalled();
    expect(transport.submit).not.toHaveBeenCalled();
    expect(readQueue()).toHaveLength(0);
  });

  it('records upload_failed for a missing ticket and still submits the report with its grant', async () => {
    localStorage.setItem('testosaurus:replay-consent', 'false');
    const transport = capturingTransport({ requestGrant: vi.fn().mockResolvedValue({ grant: 'grant-1', tickets: {} }) });
    expect(await flow(transport)).toEqual({ ok: true });
    expect(transport.uploadScreenshot).not.toHaveBeenCalled();
    expect(transport.payloads[0].grant).toBe('grant-1');
    expect(transport.payloads[0].context.screenshotStatus).toBe('upload_failed');
    expect(transport.payloads[0].context).not.toHaveProperty('screenshotRef');
  });

  it('queues the uploaded refs and the id without a grant or token when the submit is refused after the uploads', async () => {
    const transport = capturingTransport({ submit: vi.fn().mockRejectedValue(rejection(503, undefined, 'unavailable')) });
    expect(await flow(transport)).toEqual({ ok: true, queued: true, retrying: true });
    const [queued] = readQueue();
    expect(queued).not.toHaveProperty('grant');
    expect(queued).not.toHaveProperty('turnstileToken');
    expect(queued.clientSubmissionId).toBe(vi.mocked(transport.requestGrant).mock.calls[0][1]);
    expect(queued.context).toMatchObject({ screenshotRef: 'shots/demo/a.png', replayRef: 'replays/demo/a.json' });
  });

  it('marks the screenshot upload_failed, requests no grant and keeps no grant in the queue while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const transport = capturingTransport();
    expect(await flow(transport)).toEqual({ ok: true, queued: true });
    expect(transport.requestGrant).not.toHaveBeenCalled();
    const [queued] = readQueue();
    expect(queued.context.screenshotStatus).toBe('upload_failed');
    expect(queued).not.toHaveProperty('grant');
  });
});

function clearConsoleEntries(): void {
  (globalThis as unknown as Record<symbol, { entries: unknown[] }>)[Symbol.for('testosaurus.console')].entries = [];
}

describe('submitFlow console evidence', () => {
  let silence: ReturnType<typeof vi.spyOn>;

  beforeAll(() => {
    silence = vi.spyOn(console, 'warn').mockImplementation(() => {});
    installConsoleCapture();
  });

  afterAll(() => {
    silence.mockRestore();
  });

  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    clearConsoleEntries();
    vi.mocked(captureScreenshot).mockReset();
    localStorage.setItem('testosaurus:screenshot-consent', 'true');
    localStorage.setItem('testosaurus:replay-consent', 'false');
  });

  it("keeps the widget's own upload warning out of the next report", async () => {
    vi.mocked(captureScreenshot).mockResolvedValue('data:image/png;base64,aGVsbG8=');
    const transport = capturingTransport({ uploadScreenshot: vi.fn().mockRejectedValue(uploadError(413)) });
    await flow(transport);
    await flow(transport);
    expect(silence).toHaveBeenCalled();
    expect(transport.payloads[1].context.console).toEqual([]);
  });
});
