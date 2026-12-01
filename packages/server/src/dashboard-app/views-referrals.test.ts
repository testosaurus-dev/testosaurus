// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

type AccessApi = typeof import('./access-api');
type OffersApi = typeof import('./offers');
type Views = typeof import('./views-referrals');
type Referral = import('./offers').Referral;

const program = { termsVersion: 't', referralProgram: 'beta', admissionCap: 20, admitted: 1, placesRemaining: 19, rewardMicros: 3_000_000, friendRewardMicros: 0, rewardsPerMonth: 5, promoExpiryDays: 180, discountPercent: 30, discountMonths: 12, paidProgramEnabled: false, referralsEnabled: false, month: '2026-10' };

const offers = {
  ownerId: 'u1',
  personalAccess: { internal: true },
  program,
  community: null,
  promotionalCredit: { availableMicros: 0, grants: [] },
  referral: null as Referral | null,
  sharing: { eligible: false, code: null, displayName: null, rewardedThisMonth: 0, referrals: [] },
  workspace: {}
};

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

describe('referral screens', () => {
  let access: AccessApi;
  let offersApi: OffersApi;
  let views: Views;

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    access = await import('./access-api');
    offersApi = await import('./offers');
    views = await import('./views-referrals');
  });

  beforeEach(() => {
    access.clearBetaInviteToken();
    offersApi.clearDiscountInviteToken();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/dashboard/');
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const path = new URL(url, 'http://localhost').pathname;
      const body = path === '/api/offers' ? offers : path === '/api/account/access' ? { access: null, operator: false, emailVerified: false, referralsEnabled: true } : { status: true };
      return { ok: true, status: 200, json: async () => body, text: async () => '' } as unknown as Response;
    }) as typeof fetch;
  });

  it('shows the referral screens without a verification block', async () => {
    offers.personalAccess.internal = true;
    const content = document.createElement('div');
    await views.mountReferrals(content, () => true, () => {});
    await settle();
    expect(content.querySelector('h2')?.textContent).toBe('Referral sharing is unavailable');
    expect(content.querySelectorAll('button')).toHaveLength(0);
  });

  it.each(['beta', 'paid'] as const)('lets a new %s referral account claim at once, without telling it to verify first', async (program) => {
    offers.personalAccess.internal = false;
    offers.referral = { id: 'r1', program, termsVersion: 't', state: 'waiting', acceptedAt: '2026-10-01T00:00:00Z', claimedAt: null, rewardMicros: 0, decisionReason: null, qualifiedSubmissionId: null, qualifiedProjectId: null };
    const content = document.createElement('div');
    await views.mountReferrals(content, () => true, () => {});
    await settle();
    const claim = Array.from(content.querySelectorAll('button')).find((button) => button.textContent === 'Claim referral offer')!;
    expect(claim.disabled).toBe(false);
    expect(content.textContent).not.toMatch(/verify/i);
    offers.referral = null;
  });
});
