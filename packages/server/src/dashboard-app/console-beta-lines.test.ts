// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BetaInvitationPreview } from './access-api';

const MICROS = 1_000_000;

function preview(overrides: Partial<BetaInvitationPreview> = {}): BetaInvitationPreview {
  return { available: true, expiresAt: '2026-10-30T10:00:00Z', maskedEmail: 't…@example.test', hasAccount: true, accessEndsAt: '2026-12-31T23:59:59Z', grantMicros: 10 * MICROS, matchesAccount: true, ...overrides };
}

beforeEach(() => {
  vi.resetModules();
  document.getElementById('root')?.remove();
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
});

describe('betaOfferLines', () => {
  it('computes the promise and the three check lines from the Pro plan and the preview', async () => {
    const { betaOfferLines } = await import('./console-beta-lines');
    const { planFor } = await import('../plans');
    const { RESOURCES_BY_ID } = await import('../monetization');
    const lines = betaOfferLines(preview());
    expect(lines?.promise).toBe('Beta: Pro until Dec 31, 2026. No card, no automatic charge.');
    expect(lines?.checks).toEqual([
      `${planFor('pro').projectLimit} apps and ${RESOURCES_BY_ID.seats.included.pro} seats`,
      `${RESOURCES_BY_ID.submissions.included.pro.toLocaleString('en-US')} reports a month`,
      '€3 of included AI analysis a month, plus a €10 AI grant'
    ]);
  });

  it('follows the plan values and the grant it is given', async () => {
    vi.resetModules();
    vi.doMock('../plans', () => ({ planFor: () => ({ projectLimit: 1 }) }));
    vi.doMock('../monetization', () => ({
      RESOURCES_BY_ID: { seats: { included: { pro: 1 } }, submissions: { included: { pro: 12_345 } }, ai: { included: { pro: 4_500_000 } } }
    }));
    const { betaOfferLines } = await import('./console-beta-lines');
    expect(betaOfferLines(preview({ grantMicros: 25 * MICROS, accessEndsAt: '2027-01-31T00:00:00Z' }))).toEqual({
      promise: 'Beta: Pro until Jan 31, 2027. No card, no automatic charge.',
      checks: ['1 app and 1 seat', '12,345 reports a month', '€4.50 of included AI analysis a month, plus a €25 AI grant']
    });
    vi.doUnmock('../plans');
    vi.doUnmock('../monetization');
  });

  it('returns null when the preview has no end date or no grant', async () => {
    const { betaOfferLines } = await import('./console-beta-lines');
    expect(betaOfferLines(preview({ accessEndsAt: null }))).toBeNull();
    expect(betaOfferLines(preview({ grantMicros: null }))).toBeNull();
  });

  it('keeps a zero grant, which is a number', async () => {
    const { betaOfferLines } = await import('./console-beta-lines');
    expect(betaOfferLines(preview({ grantMicros: 0 }))?.checks[2]).toBe('€3 of included AI analysis a month, plus a €0 AI grant');
  });

  it('draws no request and touches no DOM', async () => {
    const { betaOfferLines } = await import('./console-beta-lines');
    const calls = vi.spyOn(globalThis, 'fetch');
    betaOfferLines(preview());
    expect(calls).not.toHaveBeenCalled();
    calls.mockRestore();
  });
});
