import { apiFetch } from './api';
import type { AccountAccess } from './api';
import { readDiscountInviteToken } from './offers';
import { getInviteToken } from './state';
import { readConnectRequest } from './connect-state';

export type WorkspaceRoleName = 'owner' | 'member';

export interface AccountAccessResponse {
  access: AccountAccess | null;
  operator: boolean;
  emailVerified: boolean;
  referralsEnabled: boolean;
  workspaceRole?: WorkspaceRoleName;
  ownerEmail?: string | null;
  feedbackWidget?: { apiKey: string } | null;
}

export interface BetaInvitationPreview {
  available: boolean;
  expiresAt: string | null;
  maskedEmail: string | null;
  hasAccount: boolean;
  accessEndsAt: string | null;
  grantMicros: number | null;
  matchesAccount: boolean | null;
  unavailableReason?: 'expired' | 'used' | 'revoked' | null;
}

export interface EmailConfirmation {
  confirmed: true;
  email: string;
  alreadyVerified: boolean;
}

export interface BetaInvite {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
  hasAccount: boolean;
  accountVerified: boolean;
}

export interface BetaAccount {
  ownerId: string;
  email: string;
  name: string | null;
  kind: 'beta' | 'internal';
  startsAt: string | null;
  expiresAt: string | null;
  sponsoredBalanceMicros: number;
  sponsoredGrantedMicros: number;
}

export interface OperatorBetaDirectory {
  invites: BetaInvite[];
  accounts: BetaAccount[];
}

export interface CreatedBetaInvite {
  invite: BetaInvite;
  claimUrl: string;
}

export function fetchAccountAccess(): Promise<AccountAccessResponse> {
  return apiFetch('/api/account/access');
}

export function describeApiError(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function fetchOperatorBeta(): Promise<OperatorBetaDirectory> {
  return apiFetch('/api/operator/beta');
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, undefined, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export function createBetaInvite(email: string): Promise<CreatedBetaInvite> {
  return postJson('/api/operator/beta/invites', { email });
}

export function inspectBetaInvitation(token: string): Promise<BetaInvitationPreview> {
  return apiFetch(`/api/beta/invitations/${encodeURIComponent(token)}`);
}

export function confirmTesterEmail(email: string, reason: string, idempotencyKey: string): Promise<EmailConfirmation> {
  return postJson('/api/operator/accounts/confirm-email', { email, reason, idempotencyKey });
}

export function sendVerificationEmail(email: string, callbackURL: string): Promise<{ status: boolean }> {
  return postJson('/api/auth/send-verification-email', { email, callbackURL });
}

const BETA_INVITE_KEY = 'testosaurus.betaInvite';
let betaInviteToken: string | null = null;

function isBetaInviteToken(value: string | null): value is string {
  return value !== null && /^[a-f0-9]{64}$/.test(value);
}

export function setBetaInviteToken(token: string): void {
  if (!isBetaInviteToken(token)) return;
  betaInviteToken = token;
  try {
    sessionStorage.setItem(BETA_INVITE_KEY, token);
  } catch {}
}

function removeBetaInviteFromUrl(url: URL): void {
  url.searchParams.delete('betaInvite');
  window.history.replaceState(window.history.state, '', url.toString());
}

export function readBetaInviteToken(): string | null {
  const url = new URL(window.location.href);
  if (url.searchParams.has('betaInvite')) {
    const fromUrl = url.searchParams.get('betaInvite');
    if (isBetaInviteToken(fromUrl)) setBetaInviteToken(fromUrl);
    removeBetaInviteFromUrl(url);
  }
  if (!betaInviteToken) {
    try {
      const stored = sessionStorage.getItem(BETA_INVITE_KEY);
      betaInviteToken = isBetaInviteToken(stored) ? stored : null;
    } catch {}
  }
  return betaInviteToken;
}

export function clearBetaInviteToken(): void {
  betaInviteToken = null;
  try {
    sessionStorage.removeItem(BETA_INVITE_KEY);
  } catch {}
  removeBetaInviteFromUrl(new URL(window.location.href));
}

export function verificationCallbackUrl(): string {
  const url = new URL('/dashboard/', window.location.origin);
  const pending: Array<[string, string | null]> = [
    ['betaInvite', readBetaInviteToken()],
    ['invite', getInviteToken()],
    ['discountInvite', readDiscountInviteToken()]
  ];
  for (const [name, token] of pending) {
    if (token) url.searchParams.set(name, token);
  }
  const connect = readConnectRequest();
  if (connect) {
    url.searchParams.set('connect', connect.code ?? '');
    if (connect.agent) url.searchParams.set('agent', connect.agent);
  }
  return url.toString();
}
