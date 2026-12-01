import { Hono } from 'hono';
import { verifyPassword } from 'better-auth/crypto';
import type { Env } from './types';
import type { Auth } from './auth';
import { sessionGuard } from './dashboard';
import { accountSessionRoutes } from './account-sessions';
import type { SessionVars } from './dashboard';
import { deleteAutoProjectWidget, swallowRejection } from './provision';
import { enforcedProjectLimit, planForAccess, storageQuotaBytes } from './plans';
import { resolveAccountAccess } from './account-access';
import { countProjectsByOwner, deleteProject } from './db/projects';
import { getStorageUsage } from './db/storage';
import { retryIssueObjectDeletes } from './db/issue-group-lifecycle';
import { IssueGroupError } from './db/issue-group-internals';
import { projectDeletionBlockers } from './db/project-lifecycle';
import { StripeRequestError, stripeRequest } from './billing';
import { stripeConfigured } from './billing-mode';
import { getBillingState, recordBillingAudit } from './db/billing';
import { revokeIntegrationTokens } from './integrations-shared';
import type { StoredIntegration } from './integrations-shared';
import { mailboxAddress } from './email-send';

export interface AccountDeletionBlocker {
  code: 'purchased_balance' | 'project_blocked';
  error: string;
}

export interface AccountBillingSummary {
  subscription: boolean;
  renewsAt: string | null;
  balanceMicros: number;
}

export interface StoppedAccountBilling {
  customer: string | null;
  canceledSubscriptions: string[];
  expiredCheckoutSessions: string[];
}

export type AccountBillingStop =
  | { ok: true; stopped: StoppedAccountBilling | null }
  | { ok: false; status: 409 | 502; code: 'billing_unavailable' | 'billing_stop_failed'; error: string };

interface StripeListItem {
  id: string;
  status: unknown;
}

function euros(micros: number): string {
  return `€${(micros / 1_000_000).toFixed(2)}`;
}

export async function accountDeletionBlockers(env: Env, userId: string, forfeitBalance: boolean): Promise<AccountDeletionBlocker | null> {
  const billing = await getBillingState(env.DB, userId);
  if (!forfeitBalance && billing && billing.balanceMicros > 0) {
    return { code: 'purchased_balance', error: `Your account still has ${euros(billing.balanceMicros)} of purchased credit. To ask for a refund, email ${mailboxAddress(env, 'support')} before deleting your account. To delete it anyway, confirm that you forfeit this credit.` };
  }
  const projects = await env.DB.prepare('SELECT id, name FROM projects WHERE owner_id = ? ORDER BY created_at, id').bind(userId).all<{ id: string; name: string }>();
  for (const project of projects.results) {
    const reasons = await projectDeletionBlockers(env.DB, project.id);
    if (reasons.length > 0) return { code: 'project_blocked', error: `App "${project.name}" cannot be deleted yet: ${reasons.join('; ')}. Retry in a few minutes.` };
  }
  return null;
}

async function subscriptionRenewal(env: Env, subscriptionId: string): Promise<string | null> {
  if (!stripeConfigured(env)) return null;
  try {
    const subscription = await stripeRequest(env, `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, {}, 'GET');
    const items = subscription.items && typeof subscription.items === 'object' ? (subscription.items as { data?: unknown }).data : null;
    const ends = (Array.isArray(items) ? items : [])
      .map((item) => (item && typeof item === 'object' ? (item as { current_period_end?: unknown }).current_period_end : null))
      .filter((end): end is number => typeof end === 'number' && Number.isSafeInteger(end) && end > 0);
    return ends.length > 0 ? new Date(Math.min(...ends) * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

export async function accountBillingSummary(env: Env, userId: string, askStripe: boolean): Promise<AccountBillingSummary> {
  const billing = await getBillingState(env.DB, userId);
  const subscriptionId = billing?.stripeSubscriptionId ?? null;
  return {
    subscription: Boolean(subscriptionId),
    renewsAt: subscriptionId && askStripe ? await subscriptionRenewal(env, subscriptionId) : null,
    balanceMicros: billing?.balanceMicros ?? 0
  };
}

async function listStripe(env: Env, path: string, query: Record<string, string>): Promise<StripeListItem[]> {
  const items: StripeListItem[] = [];
  let after: string | null = null;
  do {
    const params = new URLSearchParams({ ...query, limit: '100', ...(after ? { starting_after: after } : {}) });
    const page = await stripeRequest(env, `${path}?${params}`, {}, 'GET');
    const data = Array.isArray(page.data) ? page.data : [];
    for (const value of data) {
      const item = value && typeof value === 'object' ? (value as { id?: unknown; status?: unknown }) : {};
      if (typeof item.id === 'string' && item.id.length > 0) items.push({ id: item.id, status: item.status });
    }
    after = page.has_more === true ? items.at(-1)?.id ?? null : null;
  } while (after);
  return items;
}

async function ignoreMissing(request: Promise<unknown>): Promise<void> {
  try {
    await request;
  } catch (error) {
    if (!(error instanceof StripeRequestError && error.status === 404)) throw error;
  }
}

export async function stopAccountBilling(env: Env, userId: string): Promise<AccountBillingStop> {
  const billing = await getBillingState(env.DB, userId);
  const customer = billing?.stripeCustomerId ?? null;
  const storedSubscription = billing?.stripeSubscriptionId ?? null;
  if (!customer && !storedSubscription) return { ok: true, stopped: null };
  if (!stripeConfigured(env)) return { ok: false, status: 409, code: 'billing_unavailable', error: 'Billing is temporarily unavailable; nothing was deleted. Try again later.' };
  const stopped: StoppedAccountBilling = { customer, canceledSubscriptions: [], expiredCheckoutSessions: [] };
  try {
    const sessions = customer ? (await listStripe(env, '/v1/checkout/sessions', { customer, status: 'open' })).map((session) => session.id) : [];
    await recordBillingAudit(env.DB, userId, 'account-delete.billing-stop-started', { customer, storedSubscription, openCheckoutSessions: sessions });
    for (const id of sessions) {
      await ignoreMissing(stripeRequest(env, `/v1/checkout/sessions/${encodeURIComponent(id)}/expire`, {}, 'POST', `account-delete:${userId}:${id}`));
      stopped.expiredCheckoutSessions.push(id);
    }
    const subscriptions = customer ? await listStripe(env, '/v1/subscriptions', { customer, status: 'all' }) : [];
    const live = subscriptions.filter((subscription) => subscription.status !== 'canceled' && subscription.status !== 'incomplete_expired').map((subscription) => subscription.id);
    if (storedSubscription && !subscriptions.some((subscription) => subscription.id === storedSubscription)) live.push(storedSubscription);
    for (const id of live) {
      await ignoreMissing(stripeRequest(env, `/v1/subscriptions/${encodeURIComponent(id)}`, { invoice_now: 'false', prorate: 'false' }, 'DELETE', `account-delete:${userId}:${id}`));
      stopped.canceledSubscriptions.push(id);
    }
    return { ok: true, stopped };
  } catch (error) {
    const status = error instanceof StripeRequestError ? error.status : null;
    console.error(JSON.stringify({ event: 'account_delete.billing_stop_failed', userId, status, ...stopped }));
    await recordBillingAudit(env.DB, userId, 'account-delete.billing-stop-failed', { ...stopped, status }).catch(() => undefined);
    return { ok: false, status: 502, code: 'billing_stop_failed', error: 'Could not cancel your subscription; nothing was deleted. Retry or cancel it from Billing first.' };
  }
}

export async function verifyUserPassword(env: Env, userId: string, password: string): Promise<boolean> {
  const account = (await env.DB.prepare(
    'SELECT password FROM account WHERE userId = ? AND providerId = ?'
  ).bind(userId, 'credential').first()) as { password?: string | null } | null;
  if (!account?.password) return false;
  return verifyPassword({ hash: account.password, password });
}

export function accountRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);
  r.use('/account/delete', guard);
  r.use('/account/deletion', guard);
  r.use('/account/plan', guard);
  r.route('/', accountSessionRoutes(auth));

  r.get('/account/plan', async (c) => {
    const userId = c.get('session').user.id;
    const access = await resolveAccountAccess(c.env.DB, userId);
    const plan = planForAccess(access);
    const secrets = c.env as unknown as Record<string, string | undefined>;
    const quotaBytes = storageQuotaBytes(secrets, plan);
    const projects = await countProjectsByOwner(c.env.DB, userId);
    const storage = await getStorageUsage(c.env.DB, userId, undefined);
    return c.json({
      plan: plan.id,
      access,
      label: plan.label,
      limits: { projects: plan.projectLimit, storageBytes: quotaBytes, enforcedProjects: enforcedProjectLimit(secrets, plan) },
      usage: { projects, storageBytes: storage.used, objects: storage.objects }
    });
  });

  r.get('/account/deletion', async (c) => {
    const userId = c.get('session').user.id;
    const askStripe = (await c.env.BILLING_LIMITER.limit({ key: userId })).success;
    const [blocker, billing] = await Promise.all([accountDeletionBlockers(c.env, userId, true), accountBillingSummary(c.env, userId, askStripe)]);
    return c.json({ blocker, billing });
  });

  r.post('/account/delete', async (c) => {
    const env = c.env;
    const userId = c.get('session').user.id;
    let body: { password?: unknown; phrase?: unknown; forfeitBalance?: unknown } | null = null;
    try { body = (await c.req.json()) as { password?: unknown; phrase?: unknown; forfeitBalance?: unknown } | null; } catch { body = null; }
    const password = typeof body?.password === 'string' ? body.password : '';
    const phrase = typeof body?.phrase === 'string' ? body.phrase : '';
    const forfeitBalance = body?.forfeitBalance === true;
    if (!(await verifyUserPassword(env, userId, password))) {
      return c.json({ error: 'wrong password' }, 400);
    }
    if (phrase.trim().toLowerCase() !== 'delete everything') {
      return c.json({ error: 'wrong confirmation phrase' }, 400);
    }
    const blocker = await accountDeletionBlockers(env, userId, forfeitBalance);
    if (blocker) return c.json({ error: blocker.error, code: blocker.code }, 409);
    const forfeitedMicros = forfeitBalance ? (await getBillingState(env.DB, userId))?.balanceMicros ?? 0 : 0;
    const billing = await stopAccountBilling(env, userId);
    if (!billing.ok) return c.json({ error: billing.error, code: billing.code }, billing.status);
    if (billing.stopped || forfeitedMicros > 0) {
      await recordBillingAudit(env.DB, userId, 'account-delete.billing-stopped', {
        ...(billing.stopped ?? { customer: null, canceledSubscriptions: [], expiredCheckoutSessions: [] }),
        forfeitedBalanceMicros: forfeitedMicros
      });
    }
    try {
      await deleteUserAccount(env, userId, (p) => {
        try {
          c.executionCtx.waitUntil(p);
        } catch {
          void p;
        }
      }, forfeitedMicros);
    } catch (error) {
      if (error instanceof IssueGroupError) return c.json({ error: error.message }, 409);
      throw error;
    }
    return c.json({ ok: true });
  });

  return r;
}

export async function deleteUserAccount(env: Env, userId: string, waitUntil?: (p: Promise<unknown>) => void, forfeitableMicros = 0): Promise<void> {
  const projectRows = (await env.DB.prepare('SELECT id FROM projects WHERE owner_id = ?')
    .bind(userId).all()) as { results: Array<{ id: string }> };
  const projectIds = projectRows.results.map((p) => p.id);

  for (const id of projectIds) {
    const widget = await env.DB.prepare('SELECT turnstile_sitekey, turnstile_source FROM projects WHERE id = ?')
      .bind(id).first<{ turnstile_sitekey: string | null; turnstile_source: string | null }>();
    if (!(await deleteProject(env.DB, id, userId))) continue;
    const widgetPromise = swallowRejection(deleteAutoProjectWidget(env, widget?.turnstile_source, widget?.turnstile_sitekey));
    if (waitUntil) waitUntil(widgetPromise);
    else await widgetPromise;
    await retryIssueObjectDeletes(env.DB, env.SCREENSHOTS, { projectId: id });
  }

  const integrations = await env.DB.prepare('SELECT kind, config FROM integrations WHERE owner_id = ?').bind(userId).all<StoredIntegration>();
  const account = await env.DB.prepare('SELECT email FROM user WHERE id = ?').bind(userId).first<{ email: string }>();
  const formerMemberEmail = (account?.email ?? '').trim().toLowerCase();
  const deletable = `NOT EXISTS (SELECT 1 FROM projects WHERE owner_id = ?) AND NOT EXISTS (SELECT 1 FROM billing_state WHERE user_id = ? AND balance_micros > ?)`;
  const guard = [userId, userId, forfeitableMicros];
  const now = new Date().toISOString();
  const results = await env.DB.batch([
    env.DB.prepare(`DELETE FROM invites WHERE (created_by = ? OR used_by = ?) AND ${deletable}`).bind(userId, userId, ...guard),
    env.DB.prepare(`DELETE FROM workspace_members WHERE (owner_id = ? OR user_id = ?) AND ${deletable}`).bind(userId, userId, ...guard),
    env.DB.prepare(`DELETE FROM workspace_members WHERE status = 'removed' AND lower(email) = ? AND ${deletable}`).bind(formerMemberEmail, ...guard),
    env.DB.prepare(`DELETE FROM integrations WHERE owner_id = ? AND ${deletable}`).bind(userId, ...guard),
    env.DB.prepare(`DELETE FROM activation_events WHERE user_id = ? AND ${deletable}`).bind(userId, ...guard),
    env.DB.prepare(`UPDATE referral_attributions SET signup_email = '' WHERE owner_id = ? AND ${deletable}`).bind(userId, ...guard),
    env.DB.prepare(`UPDATE beta_invitations SET email = '' WHERE claimed_by = ? AND ${deletable}`).bind(userId, ...guard),
    env.DB.prepare(`UPDATE discount_invitations SET email = '' WHERE claimed_by = ? AND ${deletable}`).bind(userId, ...guard),
    env.DB.prepare(`DELETE FROM accounting_profiles WHERE owner_id = ?
      AND NOT EXISTS (SELECT 1 FROM accounting_attempts WHERE accounting_attempts.profile_snapshot_id = accounting_profiles.id)
      AND NOT EXISTS (SELECT 1 FROM accounting_sources WHERE accounting_sources.profile_snapshot_id = accounting_profiles.id)
      AND ${deletable}`).bind(userId, ...guard),
    env.DB.prepare(`INSERT OR IGNORE INTO accounting_credit_journal (id, owner_id, kind, reference, available_delta_micros, evidence_json, created_at)
      SELECT ?, user_id, 'correction', ?, -balance_micros, ?, ? FROM billing_state WHERE user_id = ? AND balance_micros > 0 AND ${deletable}`)
      .bind(crypto.randomUUID(), `account-delete:${userId}`, JSON.stringify({ reason: 'account-deleted-credit-forfeited' }), now, userId, ...guard),
    env.DB.prepare(`DELETE FROM user WHERE id = ? AND ${deletable}`).bind(userId, ...guard)
  ]);
  const userDeleted = (results[results.length - 1].meta.changes ?? 0) > 0;
  if (!userDeleted && (await env.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first())) {
    throw new IssueGroupError('Your apps, payments or purchased credit changed during account deletion. Retry to finish.');
  }
  if (!userDeleted) return;
  const revoke = revokeIntegrationTokens(env, integrations.results);
  if (waitUntil) waitUntil(revoke);
  else await revoke;
}
