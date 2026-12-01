import { readApiError } from './http';

export interface SessionUser {
  id: string;
  email: string;
}

export async function getSession(): Promise<SessionUser | null> {
  const res = await fetch('/api/auth/get-session', { credentials: 'same-origin' });
  if (res.status === 401) return null;
  let body: { user?: SessionUser } | null = null;
  try { body = (await res.json()) as { user?: SessionUser } | null; } catch { body = null; }
  return body?.user ?? null;
}

export interface ReferralSignup {
  referralCode: string;
  referralTermsVersion: string;
  referralAccepted: true;
}

export async function signUp(email: string, password: string, name: string, inviteCode?: string, referral?: ReferralSignup, callbackURL?: string): Promise<void> {
  let source: string | null = null;
  try {
    source = localStorage.getItem('testosaurus_src');
  } catch {
    source = null;
  }
  const res = await fetch('/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, name, inviteCode, source, callbackURL, ...referral }),
    credentials: 'same-origin'
  });
  if (!res.ok) throw await readApiError(res);
}

export async function signIn(email: string, password: string, callbackURL?: string): Promise<void> {
  const res = await fetch('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, callbackURL }),
    credentials: 'same-origin'
  });
  if (!res.ok) throw await readApiError(res);
}

export async function forgotPassword(email: string): Promise<void> {
  const res = await fetch('/api/auth/request-password-reset', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, redirectTo: location.origin + '/dashboard/' }),
    credentials: 'same-origin'
  });
  if (!res.ok) throw await readApiError(res);
}

export interface ResetOutcome {
  signedIn: boolean;
  otherSession: boolean;
}

export async function resetPassword(newPassword: string, token: string): Promise<ResetOutcome> {
  const res = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ newPassword, token }),
    credentials: 'same-origin'
  });
  if (!res.ok) throw await readApiError(res);
  let body: { signedIn?: unknown; otherSession?: unknown } | null = null;
  try { body = (await res.json()) as { signedIn?: unknown; otherSession?: unknown } | null; } catch { body = null; }
  return { signedIn: body?.signedIn === true, otherSession: body?.otherSession === true };
}

export async function signOut(): Promise<void> {
  await fetch('/api/auth/sign-out', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    credentials: 'same-origin'
  });
}
