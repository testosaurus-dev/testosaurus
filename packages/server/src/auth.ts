import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { expireCookie, setSessionCookie } from 'better-auth/cookies';
import { verifyJWT } from 'better-auth/crypto';
import { z } from 'zod';
import type { Env } from './types';
import { EMAIL_LINK_TTL_SECONDS, RESET_MAILS_PER_ADDRESS_PER_DAY, RESET_SPACING_MS, VERIFICATION_MAILS_PER_ADDRESS_PER_DAY } from './auth-limits';
import { VERIFICATION_LINK_TTL_SECONDS, markedLanding, emailConfirmedLanding, isSameOriginBrowserRequest, issueResetBinding, issueVerifyBinding, resetBindingCookie, resetBindingMatches, safeEmailCallback, verifyBindingCookie, verifyBindingMatches, type SafeCallbackOptions } from './auth-binding';
import { recordActivationEvent } from './db/activation';
import { dashboardUrlFor } from './notify';
import { allowEmail, countEmail, refundEmail, windowEndsAt } from './db/email-sends';
import { markRequest } from './db/email-request-marks';
import { deliverEmail, mailboxAddress } from './email-send';
import { brandedEmail, escapeHtml } from './email-template';
import { billingMode } from './billing-mode';
import { inspectReferralLink, recordReferralSignup } from './db/referrals';
import { clientIpKey } from './middleware-ratelimit';

type ReferralSelection = { code: string; termsVersion: string };

const EXISTING_ACCOUNT_NOTICES_PER_ADDRESS_PER_DAY = 2;
const CHANGE_NOTICES_PER_ADDRESS_PER_DAY = 3;
const RESET_IDENTIFIER_PREFIX = 'reset-password:';
const RESET_REQUEST_KIND = 'reset_request';
const VERIFICATION_REQUEST_KIND = 'verification_request';
const SPACING_BACKSTOP_SLACK_MS = 60_000;
const WELL_FORMED_EMAIL = z.email();
const SIGN_UP_REASON = "If you didn't sign up, ignore this email.";
const PARAGRAPH = 'margin:0 0 12px 0;';

function lifetimePhrase(seconds: number): string {
  const hours = seconds / 3600;
  if (Number.isInteger(hours)) return hours === 1 ? 'one hour' : `${hours} hours`;
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes === 1 ? 'one minute' : `${minutes} minutes`;
}

function maskedAddress(address: string): string {
  const at = address.lastIndexOf('@');
  return at < 1 ? 'another address' : `${address.slice(0, 1)}…${address.slice(at)}`;
}

type ReferralSignupBody = {
  referralCode?: unknown;
  referralTermsVersion?: unknown;
  referralAccepted?: unknown;
};

interface EmailChange {
  email: string;
  updateTo: string;
}

function emailChangeIn(token: string): EmailChange | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as { email?: unknown; updateTo?: unknown };
    if (typeof claims.email !== 'string' || typeof claims.updateTo !== 'string') return null;
    return { email: claims.email.toLowerCase(), updateTo: claims.updateTo };
  } catch {
    return null;
  }
}

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

type VerifyLinkDecision =
  | { kind: 'sign-in'; userId: string; callbackURL: string | null }
  | { kind: 'land'; callbackURL: string }
  | { kind: 'refuse' };

interface PendingSignIn {
  userId: string;
  callbackURL: string | null;
}

interface PendingReset {
  userId: string;
  otherSession: boolean;
  bound: boolean;
}

const LOOPBACK_NAMES = ['localhost', '127.0.0.1'];
const HOST_COOKIE_PREFIX = '__Host-better-auth';

function cookieSettingsFor(site: URL) {
  if (site.protocol !== 'https:') return { useSecureCookies: false };
  return { useSecureCookies: false, cookiePrefix: HOST_COOKIE_PREFIX, defaultCookieAttributes: { secure: true } };
}

function allowedHostsFor(site: URL): string[] {
  const port = site.port === '' ? '' : `:${site.port}`;
  const hosts = LOOPBACK_NAMES.includes(site.hostname) ? LOOPBACK_NAMES.map((name) => `${name}${port}`) : [];
  return [...new Set([site.host, ...hosts])];
}

function logBindingFailure(step: string): void {
  console.error(JSON.stringify({ event: 'auth.binding_failed', step }));
}

function siteOrigin(ctx: HookContext): string {
  return new URL(ctx.context.baseURL).origin;
}

function carriedBinding(ctx: HookContext): string | null {
  return ctx.getCookie(verifyBindingCookie(ctx.context.baseURL).name);
}

function setVerifyBinding(ctx: HookContext, value: string): void {
  const cookie = verifyBindingCookie(ctx.context.baseURL);
  ctx.setCookie(cookie.name, value, cookie.attributes);
}

function expireVerifyBinding(ctx: HookContext): void {
  expireCookie(ctx, verifyBindingCookie(ctx.context.baseURL));
}

function carriedResetBinding(ctx: HookContext): string | null {
  return ctx.getCookie(resetBindingCookie(ctx.context.baseURL).name);
}

function setResetBinding(ctx: HookContext, value: string): void {
  const cookie = resetBindingCookie(ctx.context.baseURL);
  ctx.setCookie(cookie.name, value, cookie.attributes);
}

function expireResetBinding(ctx: HookContext): void {
  expireCookie(ctx, resetBindingCookie(ctx.context.baseURL));
}

function withSafeCallback(ctx: HookContext, part: 'body' | 'query', field: 'callbackURL' | 'redirectTo', options: SafeCallbackOptions = {}) {
  const container = (part === 'body' ? ctx.body : ctx.query) as Record<string, unknown> | undefined;
  const value = container?.[field];
  if (typeof value !== 'string') return;
  return { context: { [part]: { ...container, [field]: safeEmailCallback(siteOrigin(ctx), value, options) } } };
}

function wellFormedEmailOf(ctx: HookContext): string | null {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' && WELL_FORMED_EMAIL.safeParse(email).success ? email : null;
}

function secondsUntil(end: Date, now: Date): number {
  return Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 1000));
}

async function chargeResendRequest(env: Env, ctx: HookContext): Promise<void> {
  const email = wellFormedEmailOf(ctx);
  if (email === null) return;
  const now = new Date();
  if (await allowEmail(env.DB, VERIFICATION_REQUEST_KIND, email, VERIFICATION_MAILS_PER_ADDRESS_PER_DAY, 'day', now)) return;
  throw new APIError('TOO_MANY_REQUESTS', {
    code: 'VERIFICATION_LIMIT',
    message: `You've reached today's limit of ${VERIFICATION_MAILS_PER_ADDRESS_PER_DAY} confirmation emails for this address. Try again tomorrow.`,
    retryAfterSeconds: secondsUntil(windowEndsAt('day', now), now)
  });
}

async function limitResetRequest(env: Env, ctx: HookContext): Promise<void> {
  const email = wellFormedEmailOf(ctx);
  if (email === null) return;
  const now = new Date();
  if (!(await allowEmail(env.DB, RESET_REQUEST_KIND, email, RESET_MAILS_PER_ADDRESS_PER_DAY, 'day', now))) {
    throw new APIError('TOO_MANY_REQUESTS', {
      code: 'RESET_LIMIT',
      reason: 'daily',
      message: "You've reached today's limit of reset links for this address. Try again tomorrow.",
      retryAfterSeconds: secondsUntil(windowEndsAt('day', now), now)
    });
  }
  const mark = await markRequest(env.DB, RESET_REQUEST_KIND, email, RESET_SPACING_MS, now);
  if (mark.allowed) return;
  await refundEmail(env.DB, RESET_REQUEST_KIND, email, 'day', now);
  throw new APIError('TOO_MANY_REQUESTS', {
    code: 'RESET_LIMIT',
    reason: 'spacing',
    message: 'Wait a few minutes before you ask for another reset link.',
    retryAfterSeconds: mark.retryAfterSeconds
  });
}

type VerificationMailOrigin = 'resend' | 'sign-up' | 'sign-in';

function verificationMailOrigin(request: Request | undefined): VerificationMailOrigin {
  const path = request === undefined ? '' : new URL(request.url).pathname;
  if (path.endsWith('/send-verification-email')) return 'resend';
  if (path.endsWith('/sign-up/email')) return 'sign-up';
  return 'sign-in';
}

async function decideVerifyLink(ctx: HookContext, secret: string, token: string, origin: string): Promise<VerifyLinkDecision> {
  const payload = await verifyJWT(token, ctx.context.secret);
  if (payload?.updateTo) return { kind: 'refuse' };
  const email = payload?.email;
  const found = typeof email === 'string' ? await ctx.context.internalAdapter.findUserByEmail(email) : null;
  if (!found) return { kind: 'land', callbackURL: markedLanding(origin, 'verify') };
  const callback = (ctx.query as { callbackURL?: unknown } | undefined)?.callbackURL;
  const linkCallback = typeof callback === 'string' ? callback : null;
  const session = await getSessionFromCtx(ctx);
  if (session) {
    return { kind: 'land', callbackURL: emailConfirmedLanding(origin, session.user.id === found.user.id ? linkCallback : null) };
  }
  const bound = await verifyBindingMatches(secret, carriedBinding(ctx), found.user.id);
  if (bound && (callback === undefined || linkCallback !== null)) return { kind: 'sign-in', userId: found.user.id, callbackURL: linkCallback };
  return { kind: 'land', callbackURL: emailConfirmedLanding(origin, null) };
}

async function guardEmailChangeLink(ctx: HookContext, token: string, change: EmailChange, origin: string) {
  const session = await getSessionFromCtx(ctx);
  if (session?.user.email.toLowerCase() !== change.email) throw ctx.redirect(`${markedLanding(origin, 'verify')}&error=INVALID_TOKEN`);
  const signed = await verifyJWT(token, ctx.context.secret);
  const genuine = signed?.updateTo === change.updateTo && typeof signed.email === 'string' && signed.email.toLowerCase() === change.email;
  if (genuine) return;
  return { context: { query: { ...ctx.query, callbackURL: markedLanding(origin, 'verify') } } };
}

async function guardVerifyLink(ctx: HookContext, secret: string) {
  const token = (ctx.query as { token?: unknown } | undefined)?.token;
  if (typeof token !== 'string') return;
  const origin = siteOrigin(ctx);
  const change = emailChangeIn(token);
  if (change) return guardEmailChangeLink(ctx, token, change, origin);
  let decision: VerifyLinkDecision;
  try {
    decision = await decideVerifyLink(ctx, secret, token, origin);
  } catch {
    logBindingFailure('verify-email.before');
    throw ctx.redirect(markedLanding(origin, 'verify'));
  }
  if (decision.kind === 'refuse') throw ctx.redirect(`${markedLanding(origin, 'verify')}&error=INVALID_TOKEN`);
  if (decision.kind === 'sign-in') {
    ctx.context.verifySignIn = { userId: decision.userId, callbackURL: decision.callbackURL } satisfies PendingSignIn;
    return;
  }
  return { context: { query: { ...ctx.query, callbackURL: decision.callbackURL } } };
}

function verifyLinkSucceeded(returned: unknown, callbackURL: string | null): boolean {
  if (callbackURL === null) {
    return !isAPIError(returned) && typeof returned === 'object' && returned !== null && (returned as { status?: unknown }).status === true;
  }
  return isAPIError(returned) && returned.statusCode === 302 && new Headers(returned.headers).get('location') === callbackURL;
}

async function keepAnswer(step: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    logBindingFailure(step);
  }
}

function fromSameOriginBrowser(ctx: HookContext): boolean {
  return isSameOriginBrowserRequest(ctx.headers ?? ctx.request?.headers, siteOrigin(ctx));
}

const ERROR_SUFFIX = /([?&])(error=[A-Z_]+)$/;

function markDeadVerifyRedirect(ctx: HookContext): void {
  const returned = ctx.context.returned;
  if (!isAPIError(returned) || returned.statusCode !== 302) return;
  const location = new Headers(returned.headers).get('location');
  if (location === null || !ERROR_SUFFIX.test(location) || new URL(location, siteOrigin(ctx)).searchParams.has('link')) return;
  throw ctx.redirect(location.replace(ERROR_SUFFIX, '$1link=verify&$2'));
}

async function signInVerifiedBrowser(ctx: HookContext): Promise<void> {
  const pending = ctx.context.verifySignIn as PendingSignIn | undefined;
  if (!pending || !verifyLinkSucceeded(ctx.context.returned, pending.callbackURL)) return;
  const user = await ctx.context.internalAdapter.findUserById(pending.userId);
  if (!user?.emailVerified) return;
  const session = await ctx.context.internalAdapter.createSession(user.id);
  if (!session) throw new Error('session not created');
  await setSessionCookie(ctx, { session, user });
  expireVerifyBinding(ctx);
}

function resetTokenOf(ctx: HookContext): string | null {
  const bodyToken = (ctx.body as { token?: unknown } | undefined)?.token;
  const queryToken = (ctx.query as { token?: unknown } | undefined)?.token;
  const token = bodyToken || queryToken;
  return typeof token === 'string' && token !== '' ? token : null;
}

function sessionCookieCount(ctx: HookContext): number {
  const header = ctx.headers?.get('cookie') ?? ctx.request?.headers.get('cookie') ?? '';
  const name = ctx.context.authCookies.sessionToken.name;
  return header.split(';').filter((entry) => entry.trimStart().startsWith(`${name}=`)).length;
}

async function noteResetRequest(ctx: HookContext, secret: string): Promise<void> {
  const token = resetTokenOf(ctx);
  if (token === null) return;
  const verification = await ctx.context.internalAdapter.findVerificationValue(`reset-password:${token}`);
  if (!verification) return;
  const owner = await ctx.context.internalAdapter.findUserById(verification.value);
  if (!owner) return;
  const session = await getSessionFromCtx(ctx);
  ctx.context.resetSignIn = {
    userId: owner.id,
    otherSession: sessionCookieCount(ctx) > 1 || (session !== null && session.user.id !== owner.id),
    bound: await resetBindingMatches(secret, carriedResetBinding(ctx), owner.email)
  } satisfies PendingReset;
}

async function startResetSession(ctx: HookContext): Promise<boolean> {
  const user = await ctx.context.internalAdapter.findUserById((ctx.context.resetSignIn as PendingReset).userId);
  if (!user) return false;
  const session = await ctx.context.internalAdapter.createSession(user.id);
  if (!session) return false;
  await setSessionCookie(ctx, { session, user });
  if (carriedBinding(ctx) !== null) expireVerifyBinding(ctx);
  return true;
}

async function setResetBindingAfterRequest(ctx: HookContext, secret: string): Promise<void> {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (!fromSameOriginBrowser(ctx) || isAPIError(ctx.context.returned) || typeof email !== 'string') return;
  setResetBinding(ctx, await issueResetBinding(secret, email));
}

async function signInResetBrowser(ctx: HookContext) {
  const pending = ctx.context.resetSignIn as PendingReset | undefined;
  const returned = ctx.context.returned as { status?: unknown } | null | undefined;
  if (!pending || isAPIError(returned) || returned?.status !== true) return;
  let signedIn = false;
  if (carriedResetBinding(ctx) !== null) expireResetBinding(ctx);
  if (pending.bound && !pending.otherSession && fromSameOriginBrowser(ctx)) {
    try {
      signedIn = await startResetSession(ctx);
    } catch {
      logBindingFailure('reset-password.after');
    }
  }
  return ctx.json({ status: true, signedIn, otherSession: pending.otherSession });
}

async function issueBindingAfterSignUp(ctx: HookContext, secret: string): Promise<void> {
  const returned = ctx.context.returned as { token?: unknown; user?: { id?: unknown } } | null | undefined;
  if (!fromSameOriginBrowser(ctx) || isAPIError(returned) || !returned || returned.token !== null || typeof returned.user?.id !== 'string') return;
  setVerifyBinding(ctx, await issueVerifyBinding(secret, returned.user.id));
}

async function afterSignIn(ctx: HookContext, secret: string): Promise<void> {
  const returned = ctx.context.returned;
  if (!isAPIError(returned)) {
    if (carriedBinding(ctx) !== null) expireVerifyBinding(ctx);
    return;
  }
  if (!fromSameOriginBrowser(ctx) || returned.statusCode !== 403 || (returned.body as { code?: unknown } | undefined)?.code !== 'EMAIL_NOT_VERIFIED') return;
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return;
  const found = await ctx.context.internalAdapter.findUserByEmail(email);
  if (!found || found.user.emailVerified) return;
  setVerifyBinding(ctx, await issueVerifyBinding(secret, found.user.id));
}

async function refreshBindingAfterResend(ctx: HookContext, secret: string): Promise<void> {
  if (!fromSameOriginBrowser(ctx) || isAPIError(ctx.context.returned)) return;
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return;
  const found = await ctx.context.internalAdapter.findUserByEmail(email);
  if (!found || found.user.emailVerified || !(await verifyBindingMatches(secret, carriedBinding(ctx), found.user.id))) return;
  setVerifyBinding(ctx, await issueVerifyBinding(secret, found.user.id));
}

async function afterSignOut(ctx: HookContext): Promise<void> {
  if (carriedBinding(ctx) !== null) expireVerifyBinding(ctx);
}

function isValidCode(code: string): boolean {
  return code.length >= 6 && /^[0-9a-zA-Z-]+$/.test(code);
}

const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'mailinator.com',
  'yopmail.com',
  'guerrillamail.com',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  'spam4.me',
  '10minutemail.com',
  '10minutemail.net',
  'temp-mail.org',
  'tempmail.com',
  'tempmail.plus',
  'tempmailo.com',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'trash-mail.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
  'mailnesia.com',
  'mintemail.com',
  'mohmal.com',
  'mytemp.email',
  'tempinbox.com',
  'fakeinbox.com',
  'mailcatch.com',
  'spambog.com',
  'spamgourmet.com',
  'binkmail.com',
  'bobmail.info',
  'champmail.com',
  'mailmetrash.com',
  'mailnull.com',
  'discard.email',
  'discardmail.com',
  'wegwerfmail.de',
  'spambox.us',
  'emailondeck.com',
  'mailsac.com'
]);

function isDisposableEmail(email: string): boolean {
  const at = email.lastIndexOf('@');
  if (at === -1) return false;
  const domain = email.slice(at + 1).trim().toLowerCase();
  if (domain === '') return false;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  const base = domain.slice(domain.indexOf('.') + 1);
  return base !== '' && base !== domain && DISPOSABLE_EMAIL_DOMAINS.has(base);
}

function clientIp(ctx: { request?: Request; headers?: Headers }): string {
  const headers = ctx.request?.headers ?? ctx.headers;
  const cf = headers?.get('cf-connecting-ip');
  if (cf) return cf;
  const forwarded = headers?.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

async function assertValidInviteCode(env: Env, code: unknown): Promise<void> {
  if (typeof code !== 'string' || !isValidCode(code)) {
    throw new APIError('BAD_REQUEST', { message: 'A valid invite code is required.' });
  }
  const row = (await env.DB.prepare('SELECT used_by, expires_at FROM invites WHERE code = ?')
    .bind(code)
    .first()) as { used_by?: string | null; expires_at?: string | null } | null;
  if (!row || row.used_by || (row.expires_at && row.expires_at <= new Date().toISOString())) {
    throw new APIError('BAD_REQUEST', { message: 'Invalid or already used invite code.' });
  }
}

export const createAuth = (env: Env) => {
  const secret = env.AUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is required');
  const appBaseUrl = env.APP_BASE_URL ?? 'http://localhost:8787';
  const site = new URL(appBaseUrl);
  const noticeOfEmailChange = async (change: EmailChange): Promise<void> => {
    if (!(await allowEmail(env.DB, 'email_change_notice', change.email, CHANGE_NOTICES_PER_ADDRESS_PER_DAY, 'day'))) return;
    const masked = maskedAddress(change.updateTo);
    const askedStart = "Someone asked to change this account's sign-in email to ";
    const askedEnd = '. It changes only after that address confirms.';
    const asked = `${askedStart}${masked}${askedEnd}`;
    const advice = 'If you didn\'t ask for this, change your password now: use "Forgot password?" on the sign-in page.';
    const branded = brandedEmail(env, {
      mascot: { file: 'testo-error-outlined.png', alt: 'Testo looking worried' },
      eyebrow: { text: 'security' },
      heading: 'Your sign-in email may change',
      bodyHtml: `<p style="${PARAGRAPH}">${escapeHtml(askedStart)}<span style="white-space:nowrap;">${escapeHtml(masked)}</span>${escapeHtml(askedEnd)}</p><p style="margin:0;">${escapeHtml(advice)}</p>`,
      bodyText: `${asked}\n\n${advice}`,
      button: { label: 'Go to sign in', href: dashboardUrlFor(env) }
    });
    const delivered = await deliverEmail(env, {
      to: change.email,
      from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
      subject: 'Your Testosaurus sign-in email may change',
      text: branded.text,
      html: branded.html
    }, 'email_change_notice');
    if (!delivered) await refundEmail(env.DB, 'email_change_notice', change.email, 'day');
  };
  return betterAuth({
    baseURL: {
      protocol: 'auto',
      allowedHosts: allowedHostsFor(site),
      fallback: appBaseUrl
    },
    database: env.DB,
    emailAndPassword: {
      enabled: true,
      disableSignUp: false,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: EMAIL_LINK_TTL_SECONDS,
      sendResetPassword: async ({ user, url, token }) => {
        const requestId = `${RESET_IDENTIFIER_PREFIX}${token}`;
        const discardRequest = async (): Promise<void> => {
          await env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(requestId).run();
        };
        const earlier = await env.DB.prepare(
          `SELECT 1 AS found FROM verification AS other JOIN verification AS own ON own.identifier = ?
           WHERE other.identifier LIKE ? AND other.identifier != own.identifier AND other.value = own.value
             AND (other.createdAt < own.createdAt OR (other.createdAt = own.createdAt AND other.identifier < own.identifier))
             AND other.createdAt > ? LIMIT 1`
        )
          .bind(requestId, `${RESET_IDENTIFIER_PREFIX}%`, new Date(Date.now() - (RESET_SPACING_MS - SPACING_BACKSTOP_SLACK_MS)).toISOString())
          .first();
        if (earlier || !(await allowEmail(env.DB, 'reset', user.email, RESET_MAILS_PER_ADDRESS_PER_DAY, 'day'))) {
          await discardRequest();
          return;
        }
        const branded = brandedEmail(env, {
          mascot: { file: 'testo-keymaster.png', alt: 'Testo waving, with keys floating around him' },
          eyebrow: { text: 'password' },
          heading: 'Choose a new password',
          bodyHtml: `<p style="margin:0;">Use the button to choose a new password for your Testosaurus account.</p>`,
          bodyText: 'Open the link below to choose a new password for your Testosaurus account.',
          button: { label: 'Choose a new password', href: url },
          expiryLine: `The link works for ${lifetimePhrase(EMAIL_LINK_TTL_SECONDS)} and only once.`,
          ignoreLine: "If you didn't ask for this, ignore this email; your password stays the same."
        });
        const delivered = await deliverEmail(env, {
          to: user.email,
          from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
          subject: 'Reset your Testosaurus password',
          text: branded.text,
          html: branded.html
        }, 'password_reset');
        if (!delivered) {
          await discardRequest();
          await refundEmail(env.DB, 'reset', user.email, 'day');
        }
      },
      onExistingUserSignUp: async ({ user }) => {
        await countEmail(env.DB, VERIFICATION_REQUEST_KIND, user.email, 'day');
        if (!(await allowEmail(env.DB, 'existing_account', user.email, EXISTING_ACCOUNT_NOTICES_PER_ADDRESS_PER_DAY, 'day'))) return;
        const tried = 'Someone tried to sign up with this address.';
        const advice = 'If it was you, sign in, or reset your password with "Forgot password?" on the sign-in page.';
        const branded = brandedEmail(env, {
          mascot: { file: 'testo-loading.png', alt: 'Testo walking calmly' },
          eyebrow: { text: 'sign in' },
          heading: 'You already have an account',
          bodyHtml: `<p style="${PARAGRAPH}">${tried}</p><p style="margin:0;">${escapeHtml(advice)}</p>`,
          bodyText: `${tried}\n\n${advice}`,
          button: { label: 'Sign in', href: dashboardUrlFor(env) },
          ignoreLine: "If it wasn't you, ignore this email."
        });
        const delivered = await deliverEmail(env, {
          to: user.email,
          from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
          subject: 'You already have a Testosaurus account',
          text: branded.text,
          html: branded.html
        }, 'existing_account');
        if (!delivered) await refundEmail(env.DB, 'existing_account', user.email, 'day');
      },
      onPasswordReset: async ({ user }) => {
        await env.DB.prepare('DELETE FROM verification WHERE identifier LIKE ? AND value = ?').bind(`${RESET_IDENTIFIER_PREFIX}%`, user.id).run();
        await env.DB.prepare('UPDATE user SET emailVerified = 1, updatedAt = ? WHERE id = ?').bind(new Date().toISOString(), user.id).run();
      }
    },
    user: {
      changeEmail: { enabled: true }
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      expiresIn: VERIFICATION_LINK_TTL_SECONDS,
      sendVerificationEmail: async ({ user, url, token }, request) => {
        const change = emailChangeIn(token);
        const ledger = change ? 'verification' : VERIFICATION_REQUEST_KIND;
        const origin = verificationMailOrigin(request);
        if (change || origin === 'sign-in') {
          if (!(await allowEmail(env.DB, ledger, user.email, VERIFICATION_MAILS_PER_ADDRESS_PER_DAY, 'day'))) return;
        } else if (origin === 'sign-up') {
          await countEmail(env.DB, ledger, user.email, 'day');
        }
        const expiryLine = `The link works for ${lifetimePhrase(VERIFICATION_LINK_TTL_SECONDS)}.`;
        const branded = change
          ? brandedEmail(env, {
            mascot: { file: 'testo-loading.png', alt: 'Testo walking calmly' },
            eyebrow: { text: 'security' },
            heading: 'Confirm your new sign-in email',
            bodyHtml: `<p style="${PARAGRAPH}">Someone signed in to the Testosaurus account for ${escapeHtml(change.email)} and asked to use this address as its sign-in email instead.</p><p style="margin:0;">Confirm this address to make it your Testosaurus sign-in email. Open the link in the browser where you are signed in to that account.</p>`,
            bodyText: `Someone signed in to the Testosaurus account for ${change.email} and asked to use this address as its sign-in email instead.\n\nConfirm this address to make it your Testosaurus sign-in email. Open the link in the browser where you are signed in to that account.`,
            button: { label: 'Confirm the change', href: url },
            expiryLine,
            ignoreLine: "If you didn't ask for this, ignore this email; your sign-in email stays the same."
          })
          : brandedEmail(env, {
            mascot: { file: 'testo-keymaster.png', alt: 'Testo waving, with keys floating around him' },
            eyebrow: { text: 'confirm email' },
            heading: 'Confirm your email',
            bodyHtml: '<p style="margin:0;">Confirm your email to finish creating your Testosaurus account.</p>',
            bodyText: 'Confirm your email to finish creating your Testosaurus account.',
            button: { label: 'Confirm email', href: url },
            linkFallback: true,
            expiryLine,
            ignoreLine: SIGN_UP_REASON
          });
        const delivered = await deliverEmail(env, {
          to: user.email,
          from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
          subject: change ? 'Confirm your new Testosaurus sign-in email' : 'Confirm your email for Testosaurus',
          text: branded.text,
          html: branded.html
        }, 'verification');
        if (!delivered) {
          await refundEmail(env.DB, ledger, user.email, 'day');
          throw new APIError('SERVICE_UNAVAILABLE', {
            code: 'VERIFICATION_EMAIL_FAILED',
            message: `We could not send the verification email. Try again in a few minutes, or email ${mailboxAddress(env, 'support')}.`
          });
        }
        if (change) await noticeOfEmailChange(change);
      }
    },
    secret,
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 3600, max: 5 },
        '/request-password-reset': { window: 3600, max: 5 },
        '/change-email': { window: 3600, max: 5 },
        '/send-verification-email': { window: 600, max: 5 }
      }
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip']
      },
      trustedProxyHeaders: false,
      ...cookieSettingsFor(site)
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/verify-email') return guardVerifyLink(ctx, secret);
        if (ctx.path === '/send-verification-email') {
          await chargeResendRequest(env, ctx);
          return withSafeCallback(ctx, 'body', 'callbackURL');
        }
        if (ctx.path === '/sign-in/email') return withSafeCallback(ctx, 'body', 'callbackURL', { keepConnect: true });
        if (ctx.path === '/request-password-reset') {
          await limitResetRequest(env, ctx);
          return withSafeCallback(ctx, 'body', 'redirectTo', { marker: 'reset' });
        }
        if (ctx.path === '/reset-password/:token') return withSafeCallback(ctx, 'query', 'callbackURL', { marker: 'reset' });
        if (ctx.path === '/reset-password') return keepAnswer('reset-password.before', () => noteResetRequest(ctx, secret));
        if (ctx.path === '/change-email') {
          const session = await getSessionFromCtx(ctx);
          if (!session) return;
          const password = (ctx.body as { currentPassword?: unknown } | undefined)?.currentPassword;
          const credential = (await ctx.context.internalAdapter.findAccounts(session.user.id)).find((account) => account.providerId === 'credential' && account.password);
          if (typeof password !== 'string' || !credential?.password || !(await ctx.context.password.verify({ hash: credential.password, password }))) {
            throw new APIError('BAD_REQUEST', { code: 'INVALID_PASSWORD', message: 'Invalid password' });
          }
          return;
        }
        if (ctx.path !== '/sign-up/email') return;
        const email = (ctx.body as { email?: unknown } | undefined)?.email;
        if (typeof email === 'string' && isDisposableEmail(email)) {
          throw new APIError('BAD_REQUEST', {
            message: 'Disposable email addresses are not allowed. Please sign up with a permanent email address.'
          });
        }
        if (env.RATE_LIMITER) {
          const { success } = await env.RATE_LIMITER.limit({ key: `signup:${clientIpKey(clientIp(ctx))}` });
          if (!success) {
            throw new APIError('TOO_MANY_REQUESTS', {
              message: 'Too many sign-up attempts from this address. Please try again shortly.'
            });
          }
        }
        const code = (ctx.body as { inviteCode?: unknown } | undefined)?.inviteCode;
        if (typeof code === 'string' && code.trim() !== '') {
          await assertValidInviteCode(env, code);
          ctx.context.inviteCode = code;
        }
        const source = (ctx.body as { source?: unknown } | undefined)?.source;
        if (typeof source === 'string' && source.trim() !== '') {
          ctx.context.source = source;
        }
        const referral = ctx.body as ReferralSignupBody | undefined;
        if (referral?.referralCode !== undefined) {
          if (typeof referral.referralCode !== 'string' || typeof referral.referralTermsVersion !== 'string' || referral.referralAccepted !== true) throw new APIError('BAD_REQUEST', { message: 'Explicitly accept the referral terms before signing up.' });
          const offer = await inspectReferralLink(env.DB, referral.referralCode);
          if (!offer.available || offer.program.termsVersion !== referral.referralTermsVersion) throw new APIError('BAD_REQUEST', { message: 'This referral offer is unavailable or its terms changed.' });
          ctx.context.referral = { code: referral.referralCode, termsVersion: referral.referralTermsVersion } satisfies ReferralSelection;
        }
        return withSafeCallback(ctx, 'body', 'callbackURL', { keepConnect: true });
      }),
      after: createAuthMiddleware(async (ctx) => {
        switch (ctx.path) {
          case '/verify-email':
            await keepAnswer('verify-email.after', () => signInVerifiedBrowser(ctx));
            return markDeadVerifyRedirect(ctx);
          case '/sign-up/email':
            return keepAnswer('sign-up', () => issueBindingAfterSignUp(ctx, secret));
          case '/sign-in/email':
            return keepAnswer('sign-in', () => afterSignIn(ctx, secret));
          case '/send-verification-email':
            return keepAnswer('resend', () => refreshBindingAfterResend(ctx, secret));
          case '/request-password-reset':
            return keepAnswer('request-password-reset', () => setResetBindingAfterRequest(ctx, secret));
          case '/reset-password':
            return signInResetBrowser(ctx);
          case '/sign-out':
            return keepAnswer('sign-out', () => afterSignOut(ctx));
        }
      })
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const code = (context?.context as { inviteCode?: unknown } | undefined)?.inviteCode;
            const userId = crypto.randomUUID();
            const referral = (context?.context as { referral?: ReferralSelection } | undefined)?.referral;
            if (referral) {
              try {
                await recordReferralSignup(env.DB, { ownerId: userId, email: user.email, ...referral, billingEnvironment: billingMode(env) });
              } catch {
                throw new APIError('BAD_REQUEST', { message: 'This referral could not be accepted. Refresh the offer and retry.' });
              }
            }
            if (typeof code === 'string' && code.trim() !== '') {
              await assertValidInviteCode(env, code);
              const res = await env.DB.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL')
                .bind(userId, new Date().toISOString(), code)
                .run();
              if ((res.meta?.changes ?? 0) === 0) {
                throw new APIError('BAD_REQUEST', { message: 'Invalid or already used invite code.' });
              }
            }
            return { data: { ...user, id: userId } };
          },
          after: async (user, context) => {
            const hookContext = (context?.context ?? {}) as { inviteCode?: unknown; source?: unknown };
            const invite = typeof hookContext.inviteCode === 'string' && hookContext.inviteCode.trim() !== '';
            const source = typeof hookContext.source === 'string' && hookContext.source.trim() !== '' ? hookContext.source : null;
            try {
              await recordActivationEvent(env.DB, { userId: user.id, event: 'signup', meta: { invite, source } });
            } catch {
            }
          }
        }
      }
    }
  });
};

export type Auth = ReturnType<typeof createAuth>;
