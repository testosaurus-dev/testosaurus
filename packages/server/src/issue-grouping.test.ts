import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContextSnapshot } from '@testosaurus/shared';
import { buildIssueFingerprint, compareIssueCandidates, issueContextsCompatible } from './issue-grouping';
import type { IssueMatchCandidate } from './issue-grouping';
import type { Env } from './types';

function snapshot(url: string, errors: string[] = []): ContextSnapshot {
  return {
    url,
    title: 'Page',
    userAgent: 'ua',
    viewport: { width: 800, height: 600 },
    language: 'en',
    console: errors.map((text) => ({ level: 'error' as const, text, time: '2026-10-10T10:00:00.000Z' }))
  };
}

const UUID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const OBJECT_ID = '507f1f77bcf86cd799439011abcd';

function samePage(left: string, right: string): boolean {
  return issueContextsCompatible(snapshot(left), snapshot(right)) && issueContextsCompatible(snapshot(right), snapshot(left));
}

describe('issueContextsCompatible', () => {
  it('admits the same page with different IDs in the path', () => {
    expect(samePage('https://app.test/orders/123', 'https://app.test/orders/456')).toBe(true);
  });

  it('admits the same page with and without a query string', () => {
    expect(samePage('https://app.test/checkout?utm_source=mail&b=2', 'https://app.test/checkout')).toBe(true);
  });

  it('collapses numeric, UUID and long hex path segments', () => {
    expect(samePage('https://app.test/orders/123/items/9', 'https://app.test/orders/456/items/10')).toBe(true);
    expect(samePage(`https://app.test/orders/${UUID}`, 'https://app.test/orders/7')).toBe(true);
    expect(samePage(`https://app.test/files/${OBJECT_ID.slice(0, 24)}`, `https://app.test/files/${OBJECT_ID.slice(4, 28)}`)).toBe(true);
  });

  it('keeps ordinary words, version-like segments and short hex-looking words apart', () => {
    expect(samePage('https://app.test/docs/v2/facade', 'https://app.test/docs/v3/facade')).toBe(false);
    expect(samePage('https://app.test/docs/v2/facade', 'https://app.test/docs/v2/decade')).toBe(false);
    expect(samePage('https://app.test/b2b/cafe', 'https://app.test/b2b/beef')).toBe(false);
  });

  it('keeps a numeric segment apart from a word', () => {
    expect(samePage('https://app.test/orders/123', 'https://app.test/orders/new')).toBe(false);
  });

  it('refuses another host, scheme or port', () => {
    expect(samePage('https://app.test/a', 'https://other.test/a')).toBe(false);
    expect(samePage('https://app.test/a', 'http://app.test/a')).toBe(false);
    expect(samePage('https://app.test/a', 'https://app.test:8443/a')).toBe(false);
  });

  it('treats a trailing slash as the same page', () => {
    expect(samePage('https://app.test/checkout/', 'https://app.test/checkout')).toBe(true);
    expect(samePage('https://app.test/orders/1/', 'https://app.test/orders/2')).toBe(true);
    expect(samePage('https://app.test', 'https://app.test/')).toBe(true);
    expect(samePage('https://app.test/checkout/', 'https://app.test/checkout/pay')).toBe(false);
  });

  it('refuses two hash routes of a single-page app', () => {
    expect(samePage('https://app.test/app#/a', 'https://app.test/app#/b')).toBe(false);
    expect(samePage('https://app.test/app#!/inbox', 'https://app.test/app#!/outbox')).toBe(false);
    expect(samePage('https://app.test/app#/inbox', 'https://app.test/app')).toBe(false);
  });

  it('admits the same hash route', () => {
    expect(samePage('https://app.test/app#/inbox', 'https://app.test/app#/inbox')).toBe(true);
    expect(samePage('https://app.test/app#!/inbox', 'https://app.test/app#!/inbox')).toBe(true);
  });

  it('collapses IDs in a hash route and ignores its query and trailing slash', () => {
    expect(samePage('https://app.test/#/orders/1', 'https://app.test/#/orders/2')).toBe(true);
    expect(samePage('https://app.test/app#!/orders/1', 'https://app.test/app#!/orders/22')).toBe(true);
    expect(samePage('https://app.test/app#/inbox?tab=1', 'https://app.test/app#/inbox?tab=2')).toBe(true);
    expect(samePage('https://app.test/app#/inbox/', 'https://app.test/app#/inbox')).toBe(true);
    expect(samePage('https://app.test/#/orders/1', 'https://app.test/#/invoices/1')).toBe(false);
  });

  it('admits a plain anchor against no fragment', () => {
    expect(samePage('https://app.test/docs#section', 'https://app.test/docs')).toBe(true);
    expect(samePage('https://app.test/app#', 'https://app.test/app')).toBe(true);
  });

  it('compares something that is not a URL by its trimmed text', () => {
    expect(samePage('  not a url  ', 'not a url')).toBe(true);
    expect(samePage('not a url', 'another text')).toBe(false);
  });

  it('refuses different paths', () => {
    expect(samePage('https://app.test/orders/123', 'https://app.test/invoices/123')).toBe(false);
  });

  it('admits an extra ad-blocker error', () => {
    const left = snapshot('https://app.test/checkout', ['TypeError: pay is not a function']);
    const right = snapshot('https://app.test/checkout', ['TypeError: pay is not a function', 'GET https://ads.test/x net::ERR_BLOCKED_BY_CLIENT']);
    expect(issueContextsCompatible(left, right)).toBe(true);
  });

  it('refuses disjoint real error sets', () => {
    const left = snapshot('https://app.test/checkout', ['TypeError: pay is not a function']);
    const right = snapshot('https://app.test/checkout', ['RangeError: invalid array length']);
    expect(issueContextsCompatible(left, right)).toBe(false);
  });

  it('admits overlapping real error sets', () => {
    const left = snapshot('https://app.test/checkout', ['TypeError: pay is not a function', 'Warning: slow request']);
    const right = snapshot('https://app.test/checkout', ['TypeError: pay is not a function', 'RangeError: invalid array length']);
    expect(issueContextsCompatible(left, right)).toBe(true);
  });

  it('admits a report without errors against one with errors', () => {
    expect(issueContextsCompatible(snapshot('https://app.test/a'), snapshot('https://app.test/a', ['TypeError: boom']))).toBe(true);
  });

  it.each([
    'GET https://ads.test/x net::ERR_BLOCKED_BY_CLIENT',
    'Failed to load chrome-extension://abcdef/content.js',
    'Refused moz-extension://1234/inject.js',
    'safari-extension://com.example/script.js threw',
    'ResizeObserver loop completed with undelivered notifications.'
  ])('ignores known noise: %s', (noise) => {
    const left = snapshot('https://app.test/a', [noise]);
    const right = snapshot('https://app.test/a', ['TypeError: boom']);
    expect(issueContextsCompatible(left, right)).toBe(true);
    expect(issueContextsCompatible(snapshot('https://app.test/a', [noise, 'RangeError: other']), right)).toBe(false);
  });

  it('admits two reports whose only errors are noise', () => {
    const left = snapshot('https://app.test/a', ['net::ERR_BLOCKED_BY_CLIENT']);
    const right = snapshot('https://app.test/a', ['ResizeObserver loop limit exceeded']);
    expect(issueContextsCompatible(left, right)).toBe(true);
  });

  it('compares errors without case or spacing differences', () => {
    const left = snapshot('https://app.test/a', ['TypeError:  Boom']);
    const right = snapshot('https://app.test/a', ['typeerror: boom']);
    expect(issueContextsCompatible(left, right)).toBe(true);
  });
});

describe('buildIssueFingerprint', () => {
  it('still differs across query strings and path IDs', async () => {
    const base = await buildIssueFingerprint('Checkout fails', snapshot('https://app.test/checkout'));
    expect(await buildIssueFingerprint('Checkout fails', snapshot('https://app.test/checkout?utm_source=mail'))).not.toBe(base);
    expect(await buildIssueFingerprint('Checkout fails', snapshot('https://app.test/orders/123'))).not.toBe(await buildIssueFingerprint('Checkout fails', snapshot('https://app.test/orders/456')));
  });

  it('still differs when only a noise error differs', async () => {
    const plain = await buildIssueFingerprint('Checkout fails', snapshot('https://app.test/checkout', ['TypeError: boom']));
    const noisy = await buildIssueFingerprint('Checkout fails', snapshot('https://app.test/checkout', ['TypeError: boom', 'net::ERR_BLOCKED_BY_CLIENT']));
    expect(noisy).not.toBe(plain);
  });

  it('ignores the query order and the wording case that it always ignored', async () => {
    const left = await buildIssueFingerprint('Checkout  FAILS', snapshot('https://app.test/checkout?a=1&b=2'));
    const right = await buildIssueFingerprint('checkout fails', snapshot('https://app.test/checkout?b=2&a=1'));
    expect(left).toBe(right);
  });
});

describe('compareIssueCandidates', () => {
  const env = { LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1', LLM_GATEWAY_KEY: 'sk-gateway' } as unknown as Env;

  function candidate(id: string, url: string, errors: string[] = []): IssueMatchCandidate {
    return { id, summary: 'Order page fails', raw: 'Order page fails', context: snapshot(url, errors) };
  }

  function answerWith(decision: Record<string, unknown>): ReturnType<typeof vi.fn> {
    const gateway = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(decision) } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }), { status: 200 }));
    vi.stubGlobal('fetch', gateway);
    return gateway;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the full URLs of the report and of a candidate from the same page with another ID', async () => {
    const gateway = answerWith({ issueId: 'i1', confidence: 0.97, newEvidence: false, reason: 'Same failure' });
    const result = await compareIssueCandidates(env, 'openai/gpt-4o-mini', { raw: 'Order page fails', context: snapshot('https://app.test/orders/456?utm_source=mail') }, [candidate('i1', 'https://app.test/orders/123?ref=home')]);
    const sent = JSON.parse(String((gateway.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: Array<{ content: string }> };
    const payload = JSON.parse(sent.messages[1].content) as { report: { context: { url: string } }; candidates: Array<{ id: string; context: { url: string } }> };
    expect(payload.report.context.url).toBe('https://app.test/orders/456?utm_source=mail');
    expect(payload.candidates).toEqual([expect.objectContaining({ id: 'i1', context: expect.objectContaining({ url: 'https://app.test/orders/123?ref=home' }) })]);
    expect(result.decision).toMatchObject({ issueId: 'i1', confident: true });
  });

  it('keeps a candidate from another page out of the request', async () => {
    const gateway = answerWith({ issueId: null, confidence: 0, newEvidence: false, reason: 'None match' });
    await compareIssueCandidates(env, 'openai/gpt-4o-mini', { raw: 'Order page fails', context: snapshot('https://app.test/orders/456') }, [candidate('i1', 'https://app.test/invoices/123'), candidate('i2', 'https://app.test/orders/9')]);
    const sent = JSON.parse(String((gateway.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: Array<{ content: string }> };
    expect((JSON.parse(sent.messages[1].content) as { candidates: Array<{ id: string }> }).candidates.map((entry) => entry.id)).toEqual(['i2']);
  });

  it('keeps the 0.95 confidence gate', async () => {
    answerWith({ issueId: 'i1', confidence: 0.94, newEvidence: false, reason: 'Probably' });
    const below = await compareIssueCandidates(env, 'openai/gpt-4o-mini', { raw: 'x', context: snapshot('https://app.test/orders/1') }, [candidate('i1', 'https://app.test/orders/2')]);
    expect(below.decision?.confident).toBe(false);
    answerWith({ issueId: 'i1', confidence: 0.95, newEvidence: false, reason: 'Certain' });
    const at = await compareIssueCandidates(env, 'openai/gpt-4o-mini', { raw: 'x', context: snapshot('https://app.test/orders/1') }, [candidate('i1', 'https://app.test/orders/2')]);
    expect(at.decision?.confident).toBe(true);
  });
});
