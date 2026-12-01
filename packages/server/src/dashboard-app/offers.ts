import { apiFetch } from './api';
import type { AccountAccess } from './api';
import { postJson } from './access-api';
import { el, formatEuros } from './dom';

export interface OfferProgram {
  termsVersion: string;
  referralProgram: 'beta' | 'paid';
  admissionCap: number;
  admitted: number;
  placesRemaining: number;
  rewardMicros: number;
  friendRewardMicros: number;
  rewardsPerMonth: number;
  promoExpiryDays: number;
  discountPercent: number;
  discountMonths: number;
  paidProgramEnabled: boolean;
  referralsEnabled: boolean;
  month: string;
}

export interface ReferralPreview {
  available: boolean;
  displayName: string | null;
  program: OfferProgram;
}

export type DiscountInvitePreview =
  | { available: true; expiresAt: string; program: OfferProgram }
  | { available: false; expiresAt: string | null; program: OfferProgram };

export interface Referral {
  id: string;
  program: 'beta' | 'paid';
  termsVersion: string;
  state: string;
  acceptedAt: string;
  claimedAt: string | null;
  rewardMicros: number;
  decisionReason: string | null;
  qualifiedSubmissionId: string | null;
  qualifiedProjectId: string | null;
}

export interface PromotionalGrant {
  id: string;
  amountMicros: number;
  balanceMicros: number;
  reservedMicros: number;
  spentMicros: number;
  source: string;
  reference: string | null;
  reason: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface PromotionalCredit {
  availableMicros: number;
  reservedMicros: number;
  grantedMicros: number;
  spentMicros: number;
  nextExpiresAt: string | null;
  grants: PromotionalGrant[];
}

export interface CommunityEligibility {
  termsVersion: string;
  percentOff: number;
  durationMonths: number;
  claimedAt: string;
  betaEndsAt: string | null;
}

export interface ReferralSharing {
  eligible: boolean;
  code: string | null;
  displayName: string | null;
  rewardedThisMonth: number;
  referrals: Array<{ id: string; state: string; acceptedAt: string; decisionReason: string | null }>;
}

export interface OwnerOffers {
  ownerId: string;
  personalAccess: AccountAccess;
  program: OfferProgram;
  community: CommunityEligibility | null;
  promotionalCredit: PromotionalCredit;
  referral: Referral | null;
  sharing: ReferralSharing;
  workspace: { ownerId: string; promotionalCredit: PromotionalCredit };
}

export interface DiscountInvite {
  id: string;
  email: string;
  termsVersion: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
}

export interface OperatorReferral extends Referral {
  ownerId: string;
  referrerId: string;
  recipientEmail: string;
  recipientName: string | null;
  referrerName: string | null;
}

export interface OperatorOffers {
  program: OfferProgram;
  discountInvites: DiscountInvite[];
  referrals: OperatorReferral[];
  metrics: { claimedPlaces: number; pending: number; underReview: number; awarded: number; creditGrantedMicros: number; providerCostMicros: number };
}

export function fetchOffers(): Promise<OwnerOffers> {
  return apiFetch('/api/offers');
}

export function fetchOperatorOffers(): Promise<OperatorOffers> {
  return apiFetch('/api/operator/offers');
}

export function inspectReferral(code: string): Promise<ReferralPreview> {
  return postJson('/api/referrals/inspect', { code });
}

export function inspectDiscountInvite(token: string): Promise<DiscountInvitePreview> {
  return postJson('/api/offers/discount/inspect', { token });
}

const DISCOUNT_INVITE_KEY = 'testosaurus.discountInvite';
const REFERRAL_KEY = 'testosaurus.referralCode';
let discountInviteToken: string | null = null;
let referralCode: string | null = null;

function readStoredOfferToken(key: string): string | null {
  try {
    const value = sessionStorage.getItem(key);
    return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function captureOfferLinks(): void {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  let found = false;
  for (const [param, key] of [['discountInvite', DISCOUNT_INVITE_KEY], ['referral', REFERRAL_KEY]] as const) {
    for (const source of [url.searchParams, hash]) {
      if (!source.has(param)) continue;
      found = true;
      const value = source.get(param);
      source.delete(param);
      if (!value || !/^[a-f0-9]{64}$/.test(value)) continue;
      if (param === 'discountInvite') discountInviteToken = value;
      else referralCode = value;
      try {
        sessionStorage.setItem(key, value);
      } catch {}
    }
  }
  if (!found) return;
  url.hash = hash.toString();
  window.history.replaceState(window.history.state, '', url.toString());
}

export function readDiscountInviteToken(): string | null {
  return discountInviteToken ??= readStoredOfferToken(DISCOUNT_INVITE_KEY);
}

export function readReferralCode(): string | null {
  return referralCode ??= readStoredOfferToken(REFERRAL_KEY);
}

export function clearDiscountInviteToken(): void {
  discountInviteToken = null;
  try {
    sessionStorage.removeItem(DISCOUNT_INVITE_KEY);
  } catch {}
}

export function clearReferralCode(): void {
  referralCode = null;
  try {
    sessionStorage.removeItem(REFERRAL_KEY);
  } catch {}
}

export function referralTerms(program: OfferProgram, recipient = false): HTMLDivElement {
  const beta = program.referralProgram === 'beta';
  return el('div', { class: 'offer-terms' }, [
    el('p', {
      text: beta
        ? `${recipient ? 'You get' : 'Your friend gets'} Pro until the end of the month in which 60 days pass, the normal €3 monthly analysis allowance, and a one-time €10 AI grant. No card or automatic charges.`
        : `You and your friend each earn ${formatEuros(program.rewardMicros)} AI credit after ${recipient ? 'your' : 'their'} first paid Pro invoice and a 14-day review period, if the payment is not refunded or disputed.`
    }),
    el('p', {
      text: beta
        ? recipient
          ? `Your referrer earns ${formatEuros(program.rewardMicros)} AI credit after you verify your email, install a production widget on a public app domain, and receive successful analysis of a real report. An operator reviews each reward.`
          : `You earn ${formatEuros(program.rewardMicros)} AI credit after a new friend verifies their email, installs a production widget on a public app domain, and receives successful analysis of a real report. An operator reviews each reward.`
        : 'Trials, free invoices, renewals, AI top-ups and existing customers do not qualify. A beta referral cannot also earn a paid referral reward.'
    }),
    el('p', { class: 'muted', text: `${program.rewardsPerMonth} rewarded friends per UTC calendar month. Earned credit expires after ${program.promoExpiryDays} days and funds report analysis and coding where your plan allows; it cannot buy subscriptions, lift quotas or be exchanged for cash.` }),
    el('p', {
      class: 'muted',
      text: beta
        ? `${program.placesRemaining} beta places available. A place is confirmed when the verified account claims it. Existing accounts cannot add a referral; welcome grants do not stack.`
        : 'Only new accounts can accept a referral. The reward terms are saved when the account is created.'
    })
  ]);
}

export function discountTerms(): HTMLDivElement {
  return el('div', { class: 'offer-terms' }, [
    el('p', { text: '30% off the first year of your first Pro subscription.' }),
    el('p', { class: 'muted', text: 'The offer is used only after successful payment. An ended subscription cannot redeem it again. AI top-ups and model usage are excluded.' }),
    el('p', { class: 'muted', text: 'Your redemption window starts after beta access ends and live billing is available, whichever comes later, and lasts 90 days. Starting a paid plan will be your choice.' })
  ]);
}
