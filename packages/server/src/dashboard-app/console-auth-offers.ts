import { clearBetaInviteToken, inspectBetaInvitation, readBetaInviteToken } from './access-api';
import type { BetaInvitationPreview } from './access-api';
import type { BetaEntry, Invitations, ReferralEntry, WorkspaceEntry } from './console-auth-context';
import { betaOfferLines } from './console-beta-lines';
import { readConnectRequest } from './connect-state';
import { el, formatDate } from './dom';
import { ApiError } from './http';
import { fetchInvitePreview } from './members-api';
import { clearReferralCode, discountTerms, inspectReferral, readDiscountInviteToken, readReferralCode, referralTerms } from './offers';
import type { ReferralPreview } from './offers';
import { getInviteToken } from './state';
import { button } from './ui';

const PREVIEW_TIMEOUT_MS = 6000;
const ASK_FOR_A_LINK = 'Ask the person who invited you for a new link.';
const WORKSPACE_MISSING = 'This workspace invitation could not be found. Ask the person who invited you for a new one.';
const REFERRAL_UNAVAILABLE = 'This referral offer is currently unavailable. You can still create a Free account without it.';
const REFERRAL_FAILED = 'The referral offer could not be loaded. Refresh to retry, or continue without the referral.';
const REFERRAL_SIGN_IN = 'Choose start free to accept this offer with a new account. Signing in does not add a referral to an existing account.';
const REFERRAL_ACCEPT = 'I accept these referral terms for my new account.';
const REFERRAL_PICK = 'Choose continue without referral, or refresh to check the offer again.';
const REFERRAL_TERMS_REQUIRED = 'Please accept the displayed referral terms, or continue without referral.';

export interface ReferralSignup {
  referralCode: string;
  referralTermsVersion: string;
  referralAccepted: true;
}

function guarded<T>(task: Promise<T>, signal: AbortSignal): Promise<T | null> {
  return new Promise((resolve) => {
    let finished = false;
    const timer = window.setTimeout(() => finish(null), PREVIEW_TIMEOUT_MS);
    const finish = (value: T | null): void => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve(value);
    };
    const onAbort = (): void => finish(null);
    signal.addEventListener('abort', onAbort, { once: true });
    task.then(finish, () => finish(null));
  });
}

function unavailableText(preview: BetaInvitationPreview): string {
  if (preview.unavailableReason === 'expired') {
    const until = preview.expiresAt ? ` It was valid until ${formatDate(preview.expiresAt, { utc: true })}.` : '';
    return `This invitation has expired.${until} ${ASK_FOR_A_LINK}`;
  }
  if (preview.unavailableReason === 'used' || preview.unavailableReason === 'revoked') return `This invitation was already used or withdrawn. ${ASK_FOR_A_LINK}`;
  return `This invitation is no longer valid. ${ASK_FOR_A_LINK}`;
}

function betaEntryOf(preview: BetaInvitationPreview | null): BetaEntry | null {
  if (preview === null) return null;
  if (!preview.available) {
    clearBetaInviteToken();
    return { kind: 'unavailable', text: unavailableText(preview) };
  }
  return { kind: 'landing', preview, lines: betaOfferLines(preview) };
}

async function workspaceEntryOf(token: string): Promise<WorkspaceEntry | null> {
  try {
    const preview = await fetchInvitePreview(token);
    return { kind: 'preview', ownerEmail: preview.ownerEmail, email: preview.email };
  } catch (error) {
    return error instanceof ApiError && error.status === 404 ? { kind: 'missing' } : null;
  }
}

async function referralPreviewOf(code: string): Promise<ReferralPreview | null> {
  try {
    return await inspectReferral(code);
  } catch {
    return null;
  }
}

export async function loadInvitations(signal: AbortSignal): Promise<Invitations> {
  const betaToken = readBetaInviteToken();
  const workspaceToken = getInviteToken();
  const referralCode = readReferralCode();
  const [beta, workspace, referral] = await Promise.all([
    betaToken ? guarded(inspectBetaInvitation(betaToken), signal) : Promise.resolve(null),
    workspaceToken ? guarded(workspaceEntryOf(workspaceToken), signal) : Promise.resolve(null),
    referralCode ? guarded(referralPreviewOf(referralCode), signal) : Promise.resolve(null)
  ]);
  const referralEntry: ReferralEntry | null = referralCode ? { code: referralCode, preview: referral } : null;
  const discount = readDiscountInviteToken() !== null;
  return {
    connect: readConnectRequest(),
    beta: betaEntryOf(beta),
    workspace,
    referral: referralEntry,
    discount,
    invited: Boolean(betaToken || workspaceToken || referralCode) || discount
  };
}

export function hasInvitationTokens(): boolean {
  return Boolean(readBetaInviteToken() || getInviteToken() || readReferralCode());
}

export function workspaceAside(entry: WorkspaceEntry | null): HTMLElement | null {
  if (entry === null) return null;
  const node = el('p', { class: 'cxl-aside' });
  if (entry.kind === 'preview') node.append("You're joining the workspace of ", el('span', { class: 'cxl-owner', text: entry.ownerEmail }), '.');
  else node.textContent = WORKSPACE_MISSING;
  node.setAttribute('role', 'status');
  return node;
}

export function betaNotice(entry: BetaEntry | null): HTMLElement | null {
  if (entry?.kind !== 'unavailable') return null;
  const node = el('p', { class: 'cxl-aside', text: entry.text });
  node.setAttribute('role', 'status');
  return node;
}

export function offerBlock(invitations: Invitations, mode: 'sign-in' | 'sign-up', onReferralCleared: () => void = () => undefined): HTMLElement | null {
  const referral = invitations.referral;
  if (referral === null && !invitations.discount) return null;
  const block = el('section', { class: 'cxl-offer' });
  if (invitations.discount) block.append(el('div', { class: 'cxl-offer-part' }, [discountTerms()]));
  if (referral !== null) block.append(referralPart(invitations, referral, mode, block, onReferralCleared));
  return block;
}

function referralPart(invitations: Invitations, referral: ReferralEntry, mode: 'sign-in' | 'sign-up', block: HTMLElement, onCleared: () => void): HTMLElement {
  const part = el('div', { class: 'cxl-offer-part' });
  const preview = referral.preview;
  const skip = button({
    label: 'continue without referral',
    variant: 'link',
    onClick: () => {
      clearReferralCode();
      invitations.referral = null;
      part.remove();
      if (block.childElementCount === 0) block.remove();
      onCleared();
    }
  });
  if (preview === null) {
    part.append(el('p', { text: REFERRAL_FAILED }));
  } else if (!preview.available) {
    part.append(el('p', { text: REFERRAL_UNAVAILABLE }));
  } else {
    part.append(el('div', { class: 'cxl-offer-head' }, [el('h2', { class: 'cxl-offer-title', text: `Invited by ${preview.displayName}` }), skip]), referralTerms(preview.program, true));
    if (mode === 'sign-up') {
      part.append(el('label', { class: 'cxl-accept' }, [
        el('input', { id: 'referral-accepted', type: 'checkbox' }),
        el('span', { text: REFERRAL_ACCEPT })
      ]));
    } else {
      part.append(el('p', { class: 'muted', text: REFERRAL_SIGN_IN }));
    }
  }
  if (preview === null || !preview.available) part.append(skip);
  return part;
}

export function referralSignup(invitations: Invitations, root: ParentNode): ReferralSignup | undefined {
  const referral = invitations.referral;
  if (referral === null) return undefined;
  if (!referral.preview?.available) throw new Error(REFERRAL_PICK);
  if (!(root.querySelector('#referral-accepted') as HTMLInputElement | null)?.checked) throw new Error(REFERRAL_TERMS_REQUIRED);
  return { referralCode: referral.code, referralTermsVersion: referral.preview.program.termsVersion, referralAccepted: true };
}
