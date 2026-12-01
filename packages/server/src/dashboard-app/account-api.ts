import { AuthError, readApiError } from './http';

export interface AccountDeletionBilling {
  subscription: boolean;
  renewsAt: string | null;
  balanceMicros: number;
}

export interface AccountDeletionBlocker {
  code: string;
  error: string;
}

export interface AccountDeletionPreview {
  blocker: AccountDeletionBlocker | null;
  billing: AccountDeletionBilling;
}

export class AccountDeletionError extends Error {
  constructor(message: string, readonly code: string | null) {
    super(message);
  }
}

function isPreview(value: unknown): value is AccountDeletionPreview {
  if (!value || typeof value !== 'object') return false;
  const billing = (value as { billing?: unknown }).billing;
  return Boolean(billing && typeof billing === 'object' && typeof (billing as { balanceMicros?: unknown }).balanceMicros === 'number');
}

export async function fetchAccountDeletion(): Promise<AccountDeletionPreview | null> {
  const res = await fetch('/api/account/deletion', { credentials: 'same-origin' });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) return null;
  const body: unknown = await res.json();
  return isPreview(body) ? body : null;
}

export async function deleteAccount(password: string, phrase: string, forfeitBalance: boolean): Promise<void> {
  const res = await fetch('/api/account/delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password, phrase, forfeitBalance }),
    credentials: 'same-origin'
  });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) {
    let body: { error?: unknown; code?: unknown } | null = null;
    try { body = (await res.json()) as { error?: unknown; code?: unknown } | null; } catch { body = null; }
    throw new AccountDeletionError(typeof body?.error === 'string' ? body.error : 'account deletion failed', typeof body?.code === 'string' ? body.code : null);
  }
}

async function postAuth(path: string, body: unknown): Promise<void> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin'
  });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) throw await readApiError(res);
}

export function changeEmail(newEmail: string, currentPassword: string, callbackURL: string): Promise<void> {
  return postAuth('/api/auth/change-email', { newEmail, currentPassword, callbackURL });
}

export function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  return postAuth('/api/auth/change-password', { currentPassword, newPassword, revokeOtherSessions: true });
}

export function revokeOtherSessions(): Promise<void> {
  return postAuth('/api/auth/revoke-other-sessions', {});
}
