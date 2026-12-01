// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const BETA = 'a'.repeat(64);
const DISCOUNT = 'b'.repeat(64);
const REFERRAL = 'c'.repeat(64);

type AccessApi = typeof import('./access-api');
type OffersApi = typeof import('./offers');
type StateApi = typeof import('./state');

function jsonResponse(data: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => data, text: async () => '' } as unknown as Response;
}

describe('invitation round trip through email verification', () => {
  let access: AccessApi;
  let offers: OffersApi;
  let state: StateApi;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    access = await import('./access-api');
    offers = await import('./offers');
    state = await import('./state');
  });

  beforeEach(() => {
    access.clearBetaInviteToken();
    offers.clearDiscountInviteToken();
    offers.clearReferralCode();
    state.clearInviteToken();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/dashboard/');
  });

  it('carries the beta, workspace and discount invitations in the callback query', () => {
    access.setBetaInviteToken(BETA);
    state.setInviteToken('workspace-invite-1');
    window.history.replaceState({}, '', `/dashboard/?discountInvite=${DISCOUNT}`);
    offers.captureOfferLinks();
    const callback = new URL(access.verificationCallbackUrl());
    expect(callback.origin).toBe(window.location.origin);
    expect(callback.pathname).toBe('/dashboard/');
    expect([...callback.searchParams.entries()]).toEqual([
      ['betaInvite', BETA],
      ['invite', 'workspace-invite-1'],
      ['discountInvite', DISCOUNT]
    ]);
  });

  it('carries only what is pending and adds no view when nothing is', () => {
    expect(new URL(access.verificationCallbackUrl()).search).toBe('');
    state.setInviteToken('workspace-invite-2');
    expect(new URL(access.verificationCallbackUrl()).search).toBe('?invite=workspace-invite-2');
  });

  it('reads offer links from the query as well as the hash and strips them from the URL', () => {
    window.history.replaceState({}, '', `/dashboard/?view=usage&discountInvite=${DISCOUNT}&referral=${REFERRAL}#keep=1`);
    offers.captureOfferLinks();
    expect(offers.readDiscountInviteToken()).toBe(DISCOUNT);
    expect(offers.readReferralCode()).toBe(REFERRAL);
    expect(window.location.search).toBe('?view=usage');
    expect(window.location.hash).toBe('#keep=1');
    expect(sessionStorage.getItem('testosaurus.discountInvite')).toBe(DISCOUNT);
    expect(sessionStorage.getItem('testosaurus.referralCode')).toBe(REFERRAL);
  });

  it('still reads offer links from the hash', () => {
    window.history.replaceState({}, '', `/dashboard/#discountInvite=${DISCOUNT}`);
    offers.captureOfferLinks();
    expect(offers.readDiscountInviteToken()).toBe(DISCOUNT);
    expect(window.location.hash).toBe('');
  });

  it('drops a malformed offer token from the URL without keeping it', () => {
    window.history.replaceState({}, '', '/dashboard/?discountInvite=not-a-token');
    offers.captureOfferLinks();
    expect(offers.readDiscountInviteToken()).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('stores a token set for access-code routing and ignores a malformed one', () => {
    access.setBetaInviteToken('short');
    expect(access.readBetaInviteToken()).toBeNull();
    access.setBetaInviteToken(BETA);
    expect(access.readBetaInviteToken()).toBe(BETA);
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBe(BETA);
    access.clearBetaInviteToken();
    expect(access.readBetaInviteToken()).toBeNull();
  });

  it('adopts a beta invitation from the callback URL and strips it from the address bar', () => {
    window.history.replaceState({}, '', `/dashboard/?view=usage&betaInvite=${BETA}#keep=1`);
    expect(access.readBetaInviteToken()).toBe(BETA);
    expect(window.location.search).toBe('?view=usage');
    expect(window.location.hash).toBe('#keep=1');
    expect(sessionStorage.getItem('testosaurus.betaInvite')).toBe(BETA);
    expect(access.readBetaInviteToken()).toBe(BETA);
    expect(new URL(access.verificationCallbackUrl()).searchParams.get('betaInvite')).toBe(BETA);
    access.clearBetaInviteToken();
    expect(access.readBetaInviteToken()).toBeNull();
  });

  it('drops a malformed beta invitation from the URL without keeping it', () => {
    window.history.replaceState({}, '', '/dashboard/?betaInvite=not-a-token');
    expect(access.readBetaInviteToken()).toBeNull();
    expect(window.location.search).toBe('');
  });
});

describe('invitation and operator calls', () => {
  let access: AccessApi;
  const calls: Array<{ url: string; init?: RequestInit }> = [];

  beforeAll(async () => {
    if (!document.getElementById('root')) {
      const root = document.createElement('div');
      root.id = 'root';
      document.body.append(root);
    }
    access = await import('./access-api');
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push({ url, init });
      return jsonResponse(url.includes('/beta/invitations/') ? { available: true, expiresAt: '2026-10-17T12:00:00.000Z', maskedEmail: 'j***@example.com' } : { confirmed: true, email: 'tester@x.test', alreadyVerified: false });
    }) as typeof fetch;
  });

  beforeEach(() => {
    calls.length = 0;
  });

  it('inspects an invitation before the claim screen renders', async () => {
    const preview = await access.inspectBetaInvitation(BETA);
    expect(preview).toEqual({ available: true, expiresAt: '2026-10-17T12:00:00.000Z', maskedEmail: 'j***@example.com' });
    expect(new URL(calls[0].url).pathname).toBe(`/api/beta/invitations/${BETA}`);
  });

  it('posts the operator email confirmation with the reason and a stable key', async () => {
    const result = await access.confirmTesterEmail('tester@x.test', 'Confirmed by phone', 'confirm-key-abc123');
    expect(result.confirmed).toBe(true);
    expect(new URL(calls[0].url).pathname).toBe('/api/operator/accounts/confirm-email');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ email: 'tester@x.test', reason: 'Confirmed by phone', idempotencyKey: 'confirm-key-abc123' });
  });
});

describe('describeApiError', () => {
  let access: AccessApi;
  let http: typeof import('./http');

  beforeAll(async () => {
    if (!document.getElementById('root')) {
      const root = document.createElement('div');
      root.id = 'root';
      document.body.append(root);
    }
    access = await import('./access-api');
    http = await import('./http');
  });

  it('shows the plain owner-only sentence the http layer already wrote for a member refusal', async () => {
    const error = await http.readApiError(jsonResponse({ error: 'owner role required' }, 403));
    expect(access.describeApiError(error, 'Could not save.')).toBe(http.OWNER_ONLY_MESSAGE);
  });

  it('keeps any other message and falls back only when there is none', async () => {
    expect(access.describeApiError(await http.readApiError(jsonResponse({ error: 'Seat limit reached' }, 402)), 'Could not save.')).toBe('Seat limit reached');
    expect(access.describeApiError(new Error(''), 'Could not save.')).toBe('Could not save.');
    expect(access.describeApiError('boom', 'Could not save.')).toBe('Could not save.');
  });

  it('leaves the owner-only wording to the http layer instead of keeping a second copy', () => {
    expect('OWNER_ONLY_MESSAGE' in access).toBe(false);
    expect('isOwnerOnlyError' in access).toBe(false);
  });
});
