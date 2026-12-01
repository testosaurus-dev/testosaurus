import { constantTimeEqual } from 'better-auth/crypto';
import { hmacHex } from './asset-tokens';
import { CONNECT_CLIENTS } from './connect-codes';
import { EMAIL_LINK_TTL_SECONDS } from './auth-limits';

export const VERIFICATION_LINK_TTL_SECONDS = EMAIL_LINK_TTL_SECONDS;

const BINDING_PATTERN = /^\d{10}\.[0-9a-f]{64}$/;
const OFFER_TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const WORKSPACE_INVITE_PATTERN = /^[a-f0-9]{32}$/;
const KEPT_INVITE_PARAMETERS: ReadonlyArray<readonly [string, RegExp]> = [
  ['betaInvite', OFFER_TOKEN_PATTERN],
  ['discountInvite', OFFER_TOKEN_PATTERN],
  ['invite', WORKSPACE_INVITE_PATTERN]
];
const CONNECT_CODE_PATTERN = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-?[BCDFGHJKLMNPQRSTVWXZ]{4}$/i;
const DASHBOARD_PATH = '/dashboard/';

interface BindingCookie {
  name: string;
  attributes: { httpOnly: true; sameSite: 'lax'; path: '/'; maxAge: number; secure: boolean };
}

function bindingMessage(userId: string, exp: number): string {
  return `verify-binding:${userId}:${exp}`;
}

export async function issueVerifyBinding(secret: string, userId: string, nowMs: number = Date.now()): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + VERIFICATION_LINK_TTL_SECONDS;
  return `${exp}.${await hmacHex(secret, bindingMessage(userId, exp))}`;
}

export async function verifyBindingMatches(secret: string, value: string | null, userId: string, nowMs: number = Date.now()): Promise<boolean> {
  if (value === null || !BINDING_PATTERN.test(value)) return false;
  const [expText, mac] = value.split('.');
  const exp = Number(expText);
  if (exp * 1000 <= nowMs) return false;
  return constantTimeEqual(mac, await hmacHex(secret, bindingMessage(userId, exp)));
}

export function verifyBindingCookie(baseURL: string): BindingCookie {
  const secure = new URL(baseURL).protocol === 'https:';
  return {
    name: secure ? '__Host-testosaurus.verify_binding' : 'testosaurus.verify_binding',
    attributes: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: VERIFICATION_LINK_TTL_SECONDS, secure }
  };
}

function resetBindingMessage(email: string, exp: number): string {
  return `reset-binding:${email.trim().toLowerCase()}:${exp}`;
}

export async function issueResetBinding(secret: string, email: string, nowMs: number = Date.now()): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + EMAIL_LINK_TTL_SECONDS;
  return `${exp}.${await hmacHex(secret, resetBindingMessage(email, exp))}`;
}

export async function resetBindingMatches(secret: string, value: string | null, email: string, nowMs: number = Date.now()): Promise<boolean> {
  if (value === null || !BINDING_PATTERN.test(value)) return false;
  const [expText, mac] = value.split('.');
  const exp = Number(expText);
  if (exp * 1000 <= nowMs) return false;
  return constantTimeEqual(mac, await hmacHex(secret, resetBindingMessage(email, exp)));
}

export function resetBindingCookie(baseURL: string): BindingCookie {
  const secure = new URL(baseURL).protocol === 'https:';
  return {
    name: secure ? '__Host-testosaurus.reset_binding' : 'testosaurus.reset_binding',
    attributes: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: EMAIL_LINK_TTL_SECONDS, secure }
  };
}

export function isSameOriginBrowserRequest(headers: Headers | undefined, origin: string): boolean {
  if (!headers) return true;
  const sent = headers.get('origin');
  if (sent !== null && sent !== origin) return false;
  const site = headers.get('sec-fetch-site');
  return site === null || site === 'same-origin';
}

export type LinkMarker = 'verify' | 'reset';

export interface SafeCallbackOptions {
  keepConnect?: boolean;
  marker?: LinkMarker;
}

export function safeEmailCallback(origin: string, value: string, options: SafeCallbackOptions = {}): string {
  const landing = `${origin}${DASHBOARD_PATH}`;
  const bare = options.marker === undefined ? landing : markedLanding(origin, options.marker);
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return bare;
  }
  if (url.origin !== origin || url.pathname !== DASHBOARD_PATH) return bare;
  const kept = new URLSearchParams();
  for (const [name, pattern] of KEPT_INVITE_PARAMETERS) {
    const valid = url.searchParams.getAll(name).find((candidate) => pattern.test(candidate));
    if (valid !== undefined) kept.set(name, valid);
  }
  if (options.keepConnect === true) {
    const connect = url.searchParams.getAll('connect').find((candidate) => CONNECT_CODE_PATTERN.test(candidate));
    if (connect !== undefined) kept.set('connect', connect);
    const agent = url.searchParams.getAll('agent').find((candidate) => (CONNECT_CLIENTS as readonly string[]).includes(candidate));
    if (agent !== undefined) kept.set('agent', agent);
  }
  if (options.marker !== undefined) kept.set('link', options.marker);
  const query = kept.toString();
  return query === '' ? landing : `${landing}?${query}`;
}

export function markedLanding(origin: string, marker: LinkMarker): string {
  return `${origin}${DASHBOARD_PATH}?link=${marker}`;
}

export function emailConfirmedLanding(origin: string, callback: string | null): string {
  const landing = new URL(callback === null ? `${origin}${DASHBOARD_PATH}` : safeEmailCallback(origin, callback));
  landing.searchParams.set('emailConfirmed', '1');
  return landing.toString();
}
