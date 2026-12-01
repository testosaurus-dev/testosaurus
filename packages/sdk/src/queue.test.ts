import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmitPayload } from '@testosaurus/shared';
import { enqueue, flushQueue, holdFlush, isOffline, readQueue } from './queue';
import type { Transport } from './transport';

const payload = (raw: string): SubmitPayload => ({
  raw,
  context: {
    url: 'https://x.test/',
    title: 't',
    userAgent: 'ua',
    viewport: { width: 800, height: 600 },
    language: 'en',
    console: []
  }
});

describe('queue', () => {
  beforeEach(() => localStorage.removeItem('testosaurus:pending'));

  afterEach(() => vi.restoreAllMocks());

  it('enqueues and persists to localStorage', () => {
    enqueue(payload('one'));
    enqueue(payload('two'));
    expect(readQueue()).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem('testosaurus:pending')!)).toHaveLength(2);
  });

  it('caps the queue at 5', () => {
    for (let i = 0; i < 8; i++) enqueue(payload(`p${i}`));
    expect(readQueue()).toHaveLength(5);
    expect(readQueue()[0].raw).toBe('p3');
  });

  it('flushes successes and keeps failures', async () => {
    const transport: Transport = {
      submit: vi
        .fn()
        .mockResolvedValueOnce({ id: 'a', ok: true })
        .mockRejectedValueOnce(new Error('offline')),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    enqueue(payload('good'));
    enqueue(payload('bad'));
    const reset = vi.fn();
    const result = await flushQueue(transport, () => Promise.resolve('tok'), reset);
    expect(result).toEqual({ ok: 1, failed: 1 });
    expect(vi.mocked(transport.submit)).toHaveBeenCalledWith(payload('good'), 'tok');
    expect(reset).toHaveBeenCalledTimes(2);
    expect(readQueue()).toHaveLength(1);
    expect(readQueue()[0].raw).toBe('bad');
  });

  it('resets the widget before minting a fresh token per queued payload', async () => {
    const transport: Transport = {
      submit: vi.fn().mockResolvedValue({ id: 'a', ok: true }),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    const getToken = vi.fn().mockResolvedValueOnce('t1').mockResolvedValueOnce('t2');
    const reset = vi.fn();
    enqueue(payload('one'));
    enqueue(payload('two'));
    const result = await flushQueue(transport, getToken, reset);
    expect(result).toEqual({ ok: 2, failed: 0 });
    expect(reset).toHaveBeenCalledTimes(2);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(reset.mock.invocationCallOrder[0]).toBeLessThan(getToken.mock.invocationCallOrder[0]);
    expect(reset.mock.invocationCallOrder[1]).toBeLessThan(getToken.mock.invocationCallOrder[1]);
    expect(vi.mocked(transport.submit)).toHaveBeenNthCalledWith(1, payload('one'), 't1');
    expect(vi.mocked(transport.submit)).toHaveBeenNthCalledWith(2, payload('two'), 't2');
  });

  it('keeps queued payloads and does not submit when no token is available', async () => {
    const transport: Transport = {
      submit: vi.fn(),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    const reset = vi.fn();
    enqueue(payload('one'));
    const result = await flushQueue(transport, () => Promise.resolve(null), reset);
    expect(result).toEqual({ ok: 0, failed: 1 });
    expect(vi.mocked(transport.submit)).not.toHaveBeenCalled();
    expect(reset).toHaveBeenCalledTimes(1);
    expect(readQueue()).toHaveLength(1);
  });

  it('flushes through an offline window without touching the queue', async () => {
    const transport = failingTransport(new Error('unused'));
    enqueue(payload('waiting'));
    const getToken = vi.fn().mockResolvedValue('tok');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(isOffline()).toBe(true);
    const result = await flushQueue(transport, getToken, vi.fn());
    expect(result).toEqual({ ok: 0, failed: 0 });
    expect(getToken).not.toHaveBeenCalled();
    expect(readQueue()).toHaveLength(1);
    vi.restoreAllMocks();
    expect(isOffline()).toBe(false);
  });

  it('keeps a report queued without a token for the flush to mint one', () => {
    enqueue(payload('offline'));
    expect(readQueue()[0]).not.toHaveProperty('turnstileToken');
  });

  it('reports a failed enqueue when storage rejects the write', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(enqueue(payload('lost'))).toBe(0);
    vi.restoreAllMocks();
  });

  it('ignores corrupt entries in the stored queue', () => {
    localStorage.setItem('testosaurus:pending', JSON.stringify([null, 42, 'str', payload('real')]));
    expect(readQueue()).toEqual([payload('real')]);
  });

  it('shares one in-flight flush between concurrent callers', async () => {
    const transport: Transport = {
      submit: vi.fn().mockResolvedValue({ id: 'a', ok: true }),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    enqueue(payload('once'));
    const [first, second] = await Promise.all([
      flushQueue(transport, () => Promise.resolve('tok'), vi.fn()),
      flushQueue(transport, () => Promise.resolve('tok'), vi.fn())
    ]);
    expect(first).toEqual({ ok: 1, failed: 0 });
    expect(second).toBe(first);
    expect(vi.mocked(transport.submit)).toHaveBeenCalledTimes(1);
  });

  it('keeps a report that was queued while a flush was running', async () => {
    let release: (token: string) => void = () => {};
    const transport: Transport = {
      submit: vi.fn().mockResolvedValue({ id: 'a', ok: true }),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    enqueue({ ...payload('sending'), clientSubmissionId: '11111111-1111-4111-8111-111111111111' });
    const flushing = flushQueue(transport, () => new Promise<string>((resolve) => { release = resolve; }), vi.fn());
    enqueue({ ...payload('arrived'), clientSubmissionId: '22222222-2222-4222-8222-222222222222' });
    release('tok');
    await flushing;
    expect(readQueue().map((item) => item.raw)).toEqual(['arrived']);
  });

  it('does not touch the shared token while a live submit holds it', async () => {
    const transport = failingTransport(new Error('unused'));
    enqueue(payload('one'));
    enqueue(payload('two'));
    const getToken = vi.fn().mockResolvedValue('tok');
    const reset = vi.fn();
    const release = holdFlush();
    const result = await flushQueue(transport, getToken, reset);
    release();
    expect(result).toEqual({ ok: 0, failed: 0 });
    expect(getToken).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
    expect(readQueue().map((item) => item.raw)).toEqual(['one', 'two']);
  });

  it('stops before the next report when a live submit takes the token mid-flush', async () => {
    const transport = failingTransport(new Error('unused'));
    enqueue(payload('one'));
    enqueue(payload('two'));
    enqueue(payload('three'));
    let release: () => void = () => {};
    const getToken = vi.fn(async () => {
      release = holdFlush();
      return null;
    });
    const reset = vi.fn();
    const result = await flushQueue(transport, getToken, reset);
    release();
    expect(result).toEqual({ ok: 0, failed: 1 });
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(readQueue().map((item) => item.raw)).toEqual(['one', 'two', 'three']);
  });

  it('flushes again once the live submit lets go', async () => {
    const transport: Transport = {
      submit: vi.fn().mockResolvedValue({ id: 'a', ok: true }),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    enqueue(payload('one'));
    const release = holdFlush();
    release();
    release();
    const result = await flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
    expect(result).toEqual({ ok: 1, failed: 0 });
    expect(readQueue()).toHaveLength(0);
  });

  it('sends the stored clientSubmissionId again on every retry', async () => {
    const transport: Transport = {
      submit: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'a', ok: true }),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    enqueue({ ...payload('retry'), clientSubmissionId: '33333333-3333-4333-8333-333333333333' });
    await flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
    await flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
    const sent = vi.mocked(transport.submit).mock.calls.map((call) => call[0].clientSubmissionId);
    expect(sent).toEqual(['33333333-3333-4333-8333-333333333333', '33333333-3333-4333-8333-333333333333']);
    expect(readQueue()).toHaveLength(0);
  });
});

function rejection(status: number, code?: string): Error {
  return Object.assign(new Error(`rejected ${status}`), { status, ...(code ? { code } : {}) });
}

function failingTransport(error: Error): Transport {
  return {
    submit: vi.fn().mockRejectedValue(error),
    requestGrant: vi.fn(),
    uploadScreenshot: vi.fn(),
    uploadReplay: vi.fn(),
    getConfig: vi.fn()
  };
}

describe('flushQueue rejection contract', () => {
  beforeEach(() => {
    localStorage.removeItem('testosaurus:pending');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    [429, 'quota_exceeded'],
    [429, 'balance_exhausted'],
    [429, 'daily_limit'],
    [400, 'invalid_payload'],
    [400, 'link_only'],
    [400, 'honeypot'],
    [401, undefined],
    [404, 'not_found'],
    [413, 'too_large'],
    [422, undefined],
    [403, 'domain_mismatch']
  ])('drops a queued report rejected with %i %s and says why in the console', async (status, code) => {
    enqueue(payload('refused'));
    const result = await flushQueue(failingTransport(rejection(status, code)), () => Promise.resolve('tok'), vi.fn());
    expect(result).toEqual({ ok: 0, failed: 1 });
    expect(readQueue()).toHaveLength(0);
    expect(console.warn).toHaveBeenCalledWith('[testosaurus] queued report dropped', status, code, expect.any(Error));
  });

  it.each([
    ['a 429 rate_limited', rejection(429, 'rate_limited')],
    ['a 429 without a code', rejection(429)],
    ['a 408', rejection(408)],
    ['a 500', rejection(500)],
    ['a 503', rejection(503, 'unavailable')],
    ['a network error', new TypeError('Failed to fetch')],
    ['a timeout', new DOMException('aborted', 'AbortError')]
  ])('keeps a queued report after %s', async (_label, error) => {
    enqueue(payload('later'));
    const result = await flushQueue(failingTransport(error), () => Promise.resolve('tok'), vi.fn());
    expect(result).toEqual({ ok: 0, failed: 1 });
    expect(readQueue()).toHaveLength(1);
    expect(readQueue()[0].raw).toBe('later');
  });

  it.each(['verification_required', 'verification_failed'])(
    'keeps a report rejected with 403 %s for at most 3 attempts',
    async (code) => {
      enqueue(payload('unverified'));
      const transport = failingTransport(rejection(403, code));
      const attempt = () => flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
      await attempt();
      expect(readQueue()).toHaveLength(1);
      await attempt();
      expect(readQueue()).toHaveLength(1);
      await attempt();
      expect(readQueue()).toHaveLength(0);
      expect(vi.mocked(transport.submit)).toHaveBeenCalledTimes(3);
    }
  );

  it('counts verification attempts per item and never sends the counter', async () => {
    enqueue(payload('first'));
    enqueue(payload('second'));
    const transport: Transport = {
      submit: vi.fn(async (item: SubmitPayload) => {
        if (item.raw === 'second') throw rejection(403, 'verification_failed');
        return { id: 'a', ok: true as const };
      }),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    await flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
    expect(readQueue().map((item) => item.raw)).toEqual(['second']);
    expect(readQueue()[0].verificationAttempts).toBe(1);
    await flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
    for (const call of vi.mocked(transport.submit).mock.calls) {
      expect(call[0]).not.toHaveProperty('verificationAttempts');
    }
  });

  it('a queued report with refs flushes with a token and never asks for a grant', async () => {
    const csid = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
    enqueue({ ...payload('with refs'), clientSubmissionId: csid, context: { ...payload('with refs').context, screenshotRef: 'shots/demo/a.png' } });
    const transport: Transport = {
      submit: vi.fn(async () => ({ id: 'a', ok: true as const })),
      requestGrant: vi.fn(),
      uploadScreenshot: vi.fn(),
      uploadReplay: vi.fn(),
      getConfig: vi.fn()
    };
    await flushQueue(transport, () => Promise.resolve('tok'), vi.fn());
    const [sent, token] = vi.mocked(transport.submit).mock.calls[0];
    expect(token).toBe('tok');
    expect(sent.clientSubmissionId).toBe(csid);
    expect(sent.context.screenshotRef).toBe('shots/demo/a.png');
    expect(sent).not.toHaveProperty('grant');
    expect(transport.requestGrant).not.toHaveBeenCalled();
  });

  it('does not count a missing token as a verification attempt', async () => {
    enqueue(payload('no token yet'));
    const transport = failingTransport(rejection(403, 'verification_failed'));
    for (let i = 0; i < 5; i++) await flushQueue(transport, () => Promise.resolve(null), vi.fn());
    expect(readQueue()).toHaveLength(1);
    expect(readQueue()[0].verificationAttempts).toBeUndefined();
  });
});
