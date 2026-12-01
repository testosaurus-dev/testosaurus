import type { BetaInvitationPreview } from './access-api';
import { formatDate, formatEuros } from './dom';
import { RESOURCES_BY_ID } from '../monetization';
import { planFor } from '../plans';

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

function count(value: number): string {
  return value.toLocaleString('en-US');
}

function counted(value: number, noun: string): string {
  return `${count(value)} ${noun}${value === 1 ? '' : 's'}`;
}

function includedOnPro(resourceId: string): number {
  return RESOURCES_BY_ID[resourceId].included.pro;
}

export function betaOfferLines(preview: BetaInvitationPreview): BetaOfferLines | null {
  if (!preview.accessEndsAt || preview.grantMicros === null || preview.grantMicros === undefined) return null;
  return {
    promise: `Beta: Pro until ${betaEndDate(preview.accessEndsAt)}. No card, no automatic charge.`,
    checks: [
      `${counted(planFor('pro').projectLimit, 'app')} and ${counted(includedOnPro('seats'), 'seat')}`,
      `${count(includedOnPro('submissions'))} reports a month`,
      `${formatEuros(includedOnPro('ai'))} of included AI analysis a month, plus a ${formatEuros(preview.grantMicros)} AI grant`
    ]
  };
}
