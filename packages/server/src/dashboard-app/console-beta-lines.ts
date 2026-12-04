import type { BetaInvitationPreview } from './access-api';
import { formatDate, formatEuros } from './dom';

export interface BetaOfferLines {
  promise: string;
  checks: string[];
}

export function betaEndDate(iso: string): string {
  return formatDate(iso, { utc: true });
}

export function betaEndDay(iso: string): string {
  return formatDate(iso, { utc: true, short: true });
}

export function betaOfferLines(preview: BetaInvitationPreview): BetaOfferLines | null {
  if (!preview.accessEndsAt || preview.grantMicros === null || preview.grantMicros === undefined) return null;
  return {
    promise: `Founder beta: Pro-level access free until ${betaEndDate(preview.accessEndsAt)}. No card needed.`,
    checks: [
      '10 apps and unlimited teammates',
      '1,000 AI-sorted reports a month, up to 10,000 stored',
      `A ${formatEuros(preview.grantMicros)} grant for managed coding runs`
    ]
  };
}
