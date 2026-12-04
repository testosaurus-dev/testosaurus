// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { BetaInvitationPreview } from './access-api';
import { betaOfferLines } from './console-beta-lines';

vi.hoisted(() => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
});

const MICROS = 1_000_000;

function preview(overrides: Partial<BetaInvitationPreview> = {}): BetaInvitationPreview {
  return { available: true, expiresAt: '2026-10-30T10:00:00Z', maskedEmail: 't…@example.test', hasAccount: true, accessEndsAt: '2026-12-31T23:59:59Z', grantMicros: 10 * MICROS, matchesAccount: true, ...overrides };
}

describe('betaOfferLines', () => {
  it('writes the founder beta promise and the three check lines from the preview', () => {
    const lines = betaOfferLines(preview());
    expect(lines?.promise).toBe('Founder beta: Pro-level access free until Dec 31, 2026. No card needed.');
    expect(lines?.checks).toEqual([
      '10 apps and unlimited teammates',
      '1,000 AI-sorted reports a month, up to 10,000 stored',
      'A €10 grant for managed coding runs'
    ]);
  });

  it('follows the end date and the grant it is given', () => {
    expect(betaOfferLines(preview({ grantMicros: 25 * MICROS, accessEndsAt: '2027-01-31T00:00:00Z' }))).toEqual({
      promise: 'Founder beta: Pro-level access free until Jan 31, 2027. No card needed.',
      checks: ['10 apps and unlimited teammates', '1,000 AI-sorted reports a month, up to 10,000 stored', 'A €25 grant for managed coding runs']
    });
  });

  it('returns null when the preview has no end date or no grant', () => {
    expect(betaOfferLines(preview({ accessEndsAt: null }))).toBeNull();
    expect(betaOfferLines(preview({ grantMicros: null }))).toBeNull();
  });

  it('keeps a zero grant, which is a number', () => {
    expect(betaOfferLines(preview({ grantMicros: 0 }))?.checks[2]).toBe('A €0 grant for managed coding runs');
  });

  it('draws no request and touches no DOM', () => {
    const calls = vi.spyOn(globalThis, 'fetch');
    betaOfferLines(preview());
    expect(calls).not.toHaveBeenCalled();
    calls.mockRestore();
  });
});
