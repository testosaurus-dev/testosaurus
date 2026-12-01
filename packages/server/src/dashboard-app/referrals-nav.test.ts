// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { bootConsole, createFixture, shutdown } from './console-test-kit';
import type { Harness } from './console-test-kit';

afterEach(shutdown);

const program = { termsVersion: 't', referralProgram: 'beta', admissionCap: 20, admitted: 1, placesRemaining: 19, rewardMicros: 3_000_000, friendRewardMicros: 0, rewardsPerMonth: 5, promoExpiryDays: 180, discountPercent: 30, discountMonths: 12, paidProgramEnabled: false, month: '2026-10' };

async function bootReferrals(search: string, referralsEnabled: boolean): Promise<Harness> {
  const fixture = createFixture({
    access: { access: null, operator: false, emailVerified: true, referralsEnabled, workspaceRole: 'owner', ownerEmail: null },
    responses: {
      '/api/offers': { ownerId: 'u1', personalAccess: { internal: false }, program: { ...program, referralsEnabled }, community: null, promotionalCredit: { availableMicros: 0, grants: [] }, referral: null, sharing: { eligible: true, code: null, displayName: null, rewardedThisMonth: 0, referrals: [] }, workspace: {} }
    }
  });
  return bootConsole(search, fixture);
}

describe('Invite friends navigation', () => {
  it('explains that referrals are paused on a direct visit to the page', async () => {
    const harness = await bootReferrals('?view=referrals', false);
    const view = harness.root.getElementById('view') as HTMLElement;
    expect(view.textContent).toContain('Referrals are paused');
    expect(view.querySelector('input[aria-label="Public referral name"]')).toBeNull();
    expect(Array.from(view.querySelectorAll('button')).map((button) => button.textContent)).not.toContain('Create referral link');
  });

  it('keeps the sharing form when referrals are enabled', async () => {
    const harness = await bootReferrals('?view=referrals', true);
    const view = harness.root.getElementById('view') as HTMLElement;
    expect(view.textContent).not.toContain('Referrals are paused');
    expect(view.querySelector('input[aria-label="Public referral name"]')).not.toBeNull();
  });
});
