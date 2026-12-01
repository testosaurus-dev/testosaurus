import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyRejection, createTransport, isQuotaRejection } from './transport';

const REPORT = {
  raw: 'x',
  context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] }
};

const GRANT_ID = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';

describe('createTransport', () => {
  beforeEach(() => vi.unstubAllGlobals());

  afterEach(() => vi.useRealTimers());

  it('aborts a submit that has no answer after 30 seconds', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        signal = init.signal;
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
        });
      })
    );
    const t = createTransport('https://worker.example.com', 'pk_secret');
    const outcome = t.submit(REPORT).then(
      () => null,
      (err: unknown) => err
    );
    await vi.advanceTimersByTimeAsync(29_999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    const err = (await outcome) as { name?: string; status?: number };
    expect(err.name).toBe('AbortError');
    expect(err.status).toBeUndefined();
    expect(classifyRejection(err)).toBe('transient');
  });

  it('clears the submit timer once the response arrives', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'abc', ok: true }), { status: 200 })));
    const t = createTransport('https://worker.example.com', 'pk_secret');
    await t.submit(REPORT);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the submit timer when the server rejects the report', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'nope', code: 'link_only' }), { status: 400 })));
    const t = createTransport('https://worker.example.com', 'pk_secret');
    await expect(t.submit(REPORT)).rejects.toMatchObject({ status: 400, code: 'link_only' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('posts the payload to /api/submit with the api key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'abc', ok: true }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const t = createTransport('https://worker.example.com', 'pk_secret');
    const res = await t.submit({
      raw: 'hello',
      context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] }
    });

    expect(res).toEqual({ id: 'abc', ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://worker.example.com/api/submit?apiKey=pk_secret');
    expect(init.method).toBe('POST');
    expect(init.headers['x-api-key']).toBe('pk_secret');
  });

  it('attaches the turnstile token and an empty honeypot to the submit body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'abc', ok: true }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const t = createTransport('https://worker.example.com', 'pk_secret');
    await t.submit(
      {
        raw: 'hello',
        context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] }
      },
      'tok-1'
    );

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.turnstileToken).toBe('tok-1');
    expect(body.hp).toBe('');
  });

  it('omits turnstileToken but still sends an empty honeypot when no token is provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'abc', ok: true }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const t = createTransport('https://worker.example.com', 'pk_secret');
    await t.submit({
      raw: 'hello',
      context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] }
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.turnstileToken).toBeUndefined();
    expect(body.hp).toBe('');
  });

  it('sends a grant in the payload with no token and no turnstileToken field', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'r1', ok: true }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const t = createTransport('https://worker.example.com', 'pk_secret');
    await t.submit({
      raw: 'hello',
      grant: 'grant-1',
      clientSubmissionId: GRANT_ID,
      context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] }
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.grant).toBe('grant-1');
    expect(body).not.toHaveProperty('turnstileToken');
  });

  it('requests a grant with the token, the id and the attachment kinds', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ grant: 'g1', tickets: { screenshot: 's1', replay: 'r1' } }), { status: 201 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const t = createTransport('https://worker.example.com', 'pk_secret');
    const granted = await t.requestGrant('tok-1', GRANT_ID, ['screenshot', 'replay']);
    expect(granted).toEqual({ grant: 'g1', tickets: { screenshot: 's1', replay: 'r1' } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://worker.example.com/api/report-grant?apiKey=pk_secret');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('pk_secret');
    expect(JSON.parse(init.body as string)).toEqual({ turnstileToken: 'tok-1', clientSubmissionId: GRANT_ID, attachments: ['screenshot', 'replay'] });
  });

  it('throws the status and code of a refused grant', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'verification failed', code: 'verification_failed' }), { status: 403 })));
    const t = createTransport('https://worker.example.com', 'pk_secret');
    await expect(t.requestGrant('tok', GRANT_ID, [])).rejects.toMatchObject({ status: 403, code: 'verification_failed', message: 'verification failed' });
  });

  it('throws an error without a status for a malformed grant answer', async () => {
    for (const answer of [{}, { grant: 'g' }, { grant: 5, tickets: {} }, null]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(answer), { status: 201 })));
      const t = createTransport('https://worker.example.com', 'pk_secret');
      const error = await t.requestGrant('tok', GRANT_ID, []).catch((err: unknown) => err as { status?: number });
      expect(error).toBeInstanceOf(Error);
      expect((error as { status?: number }).status).toBeUndefined();
    }
  });

  it('throws an error with status on 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 401 })));
    const t = createTransport('https://worker.example.com', 'pk_bad');
    try {
      await t.submit({ raw: 'x', context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] } });
      throw new Error('should have thrown');
    } catch (err) {
      expect((err as any).status).toBe(401);
    }
  });

  it('attaches the rejection code from a 429 body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'monthly submission allowance exhausted', code: 'balance_exhausted' }), {
          status: 429
        })
      )
    );
    const t = createTransport('https://worker.example.com', 'pk_x');
    try {
      await t.submit({ raw: 'x', context: { url: 'u', title: 't', userAgent: 'ua', viewport: { width: 1, height: 1 }, language: 'en', console: [] } });
      throw new Error('should have thrown');
    } catch (err) {
      expect((err as any).status).toBe(429);
      expect((err as any).code).toBe('balance_exhausted');
    }
  });

  it('uploads a screenshot and returns the key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ key: 'shots/demo/1.png' }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const t = createTransport('https://worker.example.com', 'pk_secret');
    const dataUrl = 'data:image/png;base64,aGVsbG8=';
    const key = await t.uploadScreenshot(dataUrl, 'ticket one');
    expect(key).toBe('shots/demo/1.png');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://worker.example.com/api/screenshot?apiKey=pk_secret&ticket=ticket%20one');
    expect(init.method).toBe('PUT');
    expect(init.body).toBeInstanceOf(Blob);
  });

  it('uploads a replay blob via PUT with the api key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ key: 'replays/demo/1.json' }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const t = createTransport('https://worker.example.com', 'pk_secret');
    const blob = new Blob(['[{"type":4}]'], { type: 'application/json' });
    const key = await t.uploadReplay(blob, 'ticket.two');
    expect(key).toBe('replays/demo/1.json');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://worker.example.com/api/replay?apiKey=pk_secret&ticket=ticket.two');
    expect(init.method).toBe('PUT');
    expect(init.body).toBe(blob);
  });

  it.each([
    ['a screenshot upload', 60_000, (t: ReturnType<typeof createTransport>) => t.uploadScreenshot('data:image/png;base64,aGVsbG8=', 'tk')],
    ['a replay upload', 120_000, (t: ReturnType<typeof createTransport>) => t.uploadReplay(new Blob(['[]'], { type: 'application/json' }), 'tk')],
    ['a grant request', 30_000, (t: ReturnType<typeof createTransport>) => t.requestGrant('tok', GRANT_ID, ['screenshot'])]
  ])('aborts %s that has no answer after its time limit', async (_label, limit, upload) => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        signal = init.signal;
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
        });
      })
    );
    const t = createTransport('https://worker.example.com', 'pk_secret');
    const outcome = upload(t).then(
      () => null,
      (err: unknown) => err
    );
    await vi.advanceTimersByTimeAsync(limit - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    expect((await outcome) as { name?: string }).toMatchObject({ name: 'AbortError' });
  });

  it('clears the upload timer once the upload answers', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ key: 'shots/demo/1.png' }), { status: 200 })));
    const t = createTransport('https://worker.example.com', 'pk_secret');
    await t.uploadScreenshot('data:image/png;base64,aGVsbG8=', 'tk');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the upload timer when the upload is refused', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('too big', { status: 413 })));
    const t = createTransport('https://worker.example.com', 'pk_secret');
    await expect(t.uploadReplay(new Blob(['[]']), 'tk')).rejects.toMatchObject({ status: 413 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fetches the config with the api key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ mode: 'active' }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const t = createTransport('https://worker.example.com', 'pk_secret');
    const config = await t.getConfig();
    expect(config).toEqual({ mode: 'active' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://worker.example.com/api/config?apiKey=pk_secret');
    expect(init.headers['x-api-key']).toBe('pk_secret');
  });

  it('URL-encodes special characters in the api key query param', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ mode: 'active' }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const t = createTransport('https://worker.example.com', 'pk_a&b/c?d');
    await t.getConfig();
    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe('https://worker.example.com/api/config?apiKey=pk_a%26b%2Fc%3Fd');
  });
});

describe('classifyRejection', () => {
  const rejected = (status: number, code?: string) => Object.assign(new Error('x'), { status, ...(code ? { code } : {}) });

  it.each([
    [429, 'quota_exceeded', 'quota'],
    [429, 'balance_exhausted', 'quota'],
    [429, 'daily_limit', 'quota'],
    [429, 'rate_limited', 'rate_limited'],
    [429, undefined, 'rate_limited'],
    [403, 'verification_required', 'verification'],
    [403, 'verification_failed', 'verification'],
    [403, 'domain_mismatch', 'invalid'],
    [403, undefined, 'invalid'],
    [400, 'link_only', 'invalid'],
    [401, undefined, 'invalid'],
    [404, 'not_found', 'invalid'],
    [413, 'too_large', 'invalid'],
    [422, undefined, 'invalid'],
    [408, undefined, 'transient'],
    [500, undefined, 'transient'],
    [503, undefined, 'transient']
  ])('sorts a %i %s rejection as %s', (status, code, kind) => {
    expect(classifyRejection(rejected(status, code))).toBe(kind);
  });

  it('treats errors without a status as transient', () => {
    expect(classifyRejection(new TypeError('Failed to fetch'))).toBe('transient');
    expect(classifyRejection(new DOMException('aborted', 'AbortError'))).toBe('transient');
    expect(classifyRejection(null)).toBe('transient');
  });

  it('counts a daily limit as a terminal quota rejection', () => {
    expect(isQuotaRejection(rejected(429, 'daily_limit'))).toBe(true);
    expect(isQuotaRejection(rejected(429, 'rate_limited'))).toBe(false);
  });
});
