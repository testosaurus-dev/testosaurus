import { Hono } from 'hono';
import type { Context } from 'hono';
import { reportGrantRequestSchema, submitPayloadSchema } from '@testosaurus/shared';
import type { ContextSnapshot, SubmitPayload } from '@testosaurus/shared';
import type { DistillMessage, Env } from './types';
import { tokenAuth, type TokenInfo, isProjectRef } from './tokens';
import {
  countClientSubmissionsBetween,
  countClientSubmissionsSince,
  findStoredUploadRefs,
  findSubmissionIdByClientId,
  insertSubmission,
  markSubmissionAnalysisFailed,
  type NewSubmission,
  type SubmissionMeter
} from './db/submissions';
import { recordTokenRejection } from './db/projects';
import { insertUpload, releaseUploadClaim, uploadRefExists } from './db/storage';
import { currentPeriod } from './db/usage';
import { recordActivationOnce } from './db/activation';
import { TURNSTILE_TEST_KEYS, type TurnstileKeyPair, originMatchesDomains, parseDomains, platformHost, platformOrigin } from './config';
import { effectiveTurnstileKeys, isTurnstileTestKey } from './provision';
import type { TurnstileRow } from './provision';
import { clientIpKey, logRateLimit } from './middleware-ratelimit';
import { monthlySubmissions, planFor } from './plans';
import { getResourceSettings } from './db/metering';
import { RESOURCES_BY_ID, entitlementFor, hardCapFor, includedFor, planAllowsOverage, type PlanId } from './monetization';
import { overageAffordable } from './overage-budget';
import { resolveAccountAccess } from './account-access';
import { billingMode } from './billing-mode';
import { widgetThemeForPlan } from './widget-theme-serve';
import { logError } from './log';
import { runAfterResponse } from './after-response';
import { refusesCaptures } from './dashboard-feedback';
import { reporterAppName, storeReporterContact } from './reporter-contacts';
import { sendAcknowledgement } from './reporter-email';
import {
  UPLOAD_KIND_FOR,
  issueUploadTicket,
  readUploadTicket,
  reportGrantExpiry,
  reportGrantMatches,
  signReportGrant,
  type UploadKind
} from './report-grants';

type SubmitContext = { Bindings: Env; Variables: { tokenInfo: TokenInfo } };

type SubmitRejectionCode = 'link_only' | 'honeypot' | 'verification_required' | 'verification_failed' | 'domain_mismatch' | 'daily_limit' | 'rate_limited' | 'balance_exhausted' | 'invalid_payload' | 'too_large' | 'not_found';

async function reject(c: Context<SubmitContext>, status: 400 | 403 | 404 | 413 | 429, error: string, code: SubmitRejectionCode, extra: Record<string, unknown> = {}): Promise<Response> {
  try {
    await recordTokenRejection(c.env.DB, c.get('tokenInfo').id, code, c.req.header('Origin'));
  } catch {
  }
  return c.json({ error, code, ...extra }, status);
}

const GB_BYTES = 1024 * 1024 * 1024;
const MIB_BYTES = 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const REPLAY_FIRST_BYTE = 0x5b;
const QUEUE_FAILED_ERROR = 'Could not queue analysis';
const ORPHAN_WINDOW_MS = 60 * 60 * 1000;
const ORPHAN_VISITOR_OBJECT_BUDGET = 30;
const ORPHAN_VISITOR_BYTE_BUDGET = 30 * MIB_BYTES;
const ORPHAN_PROJECT_OBJECT_BUDGET = 300;
const ORPHAN_PROJECT_BYTE_BUDGET = 300 * MIB_BYTES;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BURST_LIMIT = 10;
const DEFAULT_BURST_WINDOW_SECONDS = 60;
const DEFAULT_DAILY_LIMIT = 500;
const SUBMIT_MAX_BYTES = 100_000;
const REPORT_GRANT_MAX_BYTES = 4096;

function upgradeUrl(env: Env): string {
  const base = env.APP_BASE_URL?.replace(/\/+$/, '');
  return base ? `${base}/docs/pricing` : '/docs/pricing';
}

function visitorKey(c: Context<SubmitContext>, tokenId: string): string {
  return `${tokenId}:${clientIpKey(c.req.header('cf-connecting-ip') ?? 'unknown')}`;
}

async function visitorDigest(c: Context<SubmitContext>, tokenId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(visitorKey(c, tokenId)));
  return [...new Uint8Array(digest).slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function uploadWithinLimit(c: Context<SubmitContext>, tokenId: string, limiterKey: string): Promise<boolean> {
  const { success } = await c.env.UPLOAD_LIMITER.limit({ key: limiterKey });
  if (!success) await logRateLimit(c.env, 'upload', visitorKey(c, tokenId));
  return success;
}

async function storageUsage(env: Env, ownerId: string): Promise<{ bytes: number; count: number }> {
  const usage = (await env.DB.prepare(
    'SELECT COALESCE(SUM(u.size), 0) AS bytes, COUNT(*) AS count FROM uploads u JOIN projects p ON p.id = u.project WHERE p.owner_id = ? AND u.submission_id IS NOT NULL'
  )
    .bind(ownerId)
    .first()) as { bytes?: unknown; count?: unknown } | null;
  return { bytes: Number(usage?.bytes ?? 0), count: Number(usage?.count ?? 0) };
}

async function unattachedUploadsExceedBudget(env: Env, project: string, visitor: string, newBytes: number, projectBackstop: boolean): Promise<boolean> {
  const since = new Date(Date.now() - ORPHAN_WINDOW_MS).toISOString();
  const usage = (await env.DB.prepare(
    `SELECT COUNT(*) AS project_count, COALESCE(SUM(size), 0) AS project_bytes,
       COUNT(CASE WHEN visitor_key = ? THEN 1 END) AS visitor_count,
       COALESCE(SUM(CASE WHEN visitor_key = ? THEN size END), 0) AS visitor_bytes
     FROM uploads WHERE project = ? AND submission_id IS NULL AND created_at > ?`
  )
    .bind(visitor, visitor, project, since)
    .first()) as { project_count?: unknown; project_bytes?: unknown; visitor_count?: unknown; visitor_bytes?: unknown } | null;
  return Number(usage?.visitor_count ?? 0) >= ORPHAN_VISITOR_OBJECT_BUDGET
    || Number(usage?.visitor_bytes ?? 0) + newBytes > ORPHAN_VISITOR_BYTE_BUDGET
    || (projectBackstop && (Number(usage?.project_count ?? 0) >= ORPHAN_PROJECT_OBJECT_BUDGET
      || Number(usage?.project_bytes ?? 0) + newBytes > ORPHAN_PROJECT_BYTE_BUDGET));
}

interface StorageAllowance {
  withinBytes: boolean;
  withinObjects: boolean;
  ownerId: string | null;
  plan: string | null;
  balanceMicros: number;
  commercialOverage: boolean;
}

interface TurnstileVerification {
  embeddingHost: string;
  testKey: boolean;
}

type TurnstileVerdict = { success?: boolean; action?: string; hostname?: string; cdata?: string };

type TurnstileProjectRow = TurnstileRow & { domains?: string | null };

async function checkStorageAllowance(env: Env, project: string, newBytes: number): Promise<StorageAllowance> {
  let ownerId: string | null = null;
  let ownerPlan: string | null = null;
  let balanceMicros = 0;
  let ownerQueryFailed = false;
  try {
    const ownerRow = (await env.DB.prepare(
      'SELECT u.id AS owner_id, u.plan AS plan, COALESCE(bs.balance_micros, 0) AS balance_micros FROM projects p JOIN user u ON u.id = p.owner_id LEFT JOIN billing_state bs ON bs.user_id = u.id WHERE p.id = ?'
    ).bind(project).first()) as { owner_id?: string | null; plan?: string | null; balance_micros?: unknown } | null;
    ownerId = ownerRow?.owner_id ?? null;
    ownerPlan = ownerRow?.plan ?? null;
    balanceMicros = Number(ownerRow?.balance_micros ?? 0);
  } catch {
    ownerId = null;
    ownerPlan = null;
    balanceMicros = 0;
    ownerQueryFailed = true;
  }
  if (ownerId === null) return { withinBytes: !ownerQueryFailed, withinObjects: true, ownerId, plan: ownerPlan, balanceMicros, commercialOverage: false };
  const access = await resolveAccountAccess(env.DB, ownerId);
  ownerPlan = access.effectivePlan;
  const commercialOverage = access.purchasesAllowed && billingMode(env) !== 'beta';
  if (access.internal) return { withinBytes: true, withinObjects: true, ownerId, plan: ownerPlan, balanceMicros: 0, commercialOverage: false };
  const { bytes, count } = await storageUsage(env, ownerId);
  const secrets = env as unknown as Record<string, string | undefined>;
  const plan = planFor(ownerPlan).id as PlanId;
  const storageDef = RESOURCES_BY_ID.storage;
  const includedBytes = Math.round(includedFor(secrets, storageDef, plan) * GB_BYTES);
  const objectCap = hardCapFor(secrets, storageDef, plan);
  return {
    withinBytes: bytes + newBytes <= includedBytes,
    withinObjects: objectCap === null || count < objectCap,
    ownerId,
    plan: ownerPlan,
    balanceMicros,
    commercialOverage
  };
}

async function storageOverageAccepted(env: Env, allowance: StorageAllowance): Promise<boolean> {
  if (!allowance.commercialOverage) return false;
  const secrets = env as unknown as Record<string, string | undefined>;
  const plan = planFor(allowance.plan).id as PlanId;
  if (!planAllowsOverage(secrets, RESOURCES_BY_ID.storage, plan)) return false;
  if (allowance.ownerId === null || allowance.balanceMicros <= 0) return false;
  const settings = await getResourceSettings(env.DB, allowance.ownerId, 'storage');
  if (!settings.overageAllowed) return false;
  return overageAffordable(env.DB, secrets, allowance.ownerId, plan, 'storage');
}

async function checkSubmitLimiters(c: Context<SubmitContext>, tokenId: string): Promise<Response | null> {
  const perToken = await c.env.RATE_LIMITER.limit({ key: `token:${tokenId}` });
  if (!perToken.success) {
    await logRateLimit(c.env, 'token', tokenId);
    return reject(c, 429, 'rate limited', 'rate_limited');
  }
  const key = visitorKey(c, tokenId);
  if (!(await c.env.SUBMIT_LIMITER.limit({ key })).success) {
    await logRateLimit(c.env, 'visitor', key);
    return reject(c, 429, 'Too many reports. Try again in a minute.', 'rate_limited');
  }
  return null;
}

async function checkSubmitBurst(c: Context<SubmitContext>, clientKey: string): Promise<Response | null> {
  const burstLimit = Number(c.env.SPAM_BURST_LIMIT ?? DEFAULT_BURST_LIMIT);
  const windowSeconds = Number(c.env.SPAM_BURST_WINDOW ?? DEFAULT_BURST_WINDOW_SECONDS);
  if (!(burstLimit > 0) || !(windowSeconds > 0)) return null;
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  if ((await countClientSubmissionsSince(c.env.DB, clientKey, since)) < burstLimit) return null;
  await logRateLimit(c.env, 'burst', clientKey);
  return reject(c, 429, 'Too many reports from this site. Try again in a minute.', 'rate_limited');
}

async function checkDailySubmitLimit(c: Context<SubmitContext>, clientKey: string): Promise<Response | null> {
  const dailyLimit = Number(c.env.TOKEN_DAILY_SUBMIT_LIMIT ?? DEFAULT_DAILY_LIMIT);
  if (!(dailyLimit > 0)) return null;
  const dayStart = new Date().setUTCHours(0, 0, 0, 0);
  const count = await countClientSubmissionsBetween(c.env.DB, clientKey, new Date(dayStart).toISOString(), new Date(dayStart + DAY_MS).toISOString());
  return count >= dailyLimit ? reject(c, 429, 'daily limit reached', 'daily_limit') : null;
}

async function readJsonBody<T>(c: Context<SubmitContext>, maxBytes: number, schema: { safeParse(data: unknown): { success: true; data: T } | { success: false } }): Promise<T | Response> {
  const rawBody = await c.req.arrayBuffer();
  if (rawBody.byteLength > maxBytes) return reject(c, 413, 'payload too large', 'too_large');
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    return reject(c, 400, 'invalid payload', 'invalid_payload');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return reject(c, 400, 'invalid payload', 'invalid_payload');
  return parsed.data;
}

async function checkSubmitSpam(
  c: Context<SubmitContext>,
  project: string,
  context: ContextSnapshot,
  hp: string | undefined
): Promise<Response | null> {
  if (context.screenshotRef && !isProjectRef('shots', project, context.screenshotRef)) {
    return reject(c, 400, 'invalid screenshot ref', 'invalid_payload');
  }
  if (context.replayRef && !isProjectRef('replays', project, context.replayRef)) {
    return reject(c, 400, 'invalid replay ref', 'invalid_payload');
  }
  if (typeof hp === 'string' && hp.length > 0) return reject(c, 400, 'spam detected', 'honeypot');
  return null;
}

function embeddingHost(env: Env, origin: string | undefined, domains: string[]): string | null {
  if (!origin) return null;
  if (origin === platformOrigin(env)) return platformHost(env);
  if (!originMatchesDomains(origin, domains)) return null;
  return new URL(origin).hostname;
}

async function siteverify(c: Context<SubmitContext>, secret: string, token: string, project: string): Promise<TurnstileVerdict | null> {
  if (secret === TURNSTILE_TEST_KEYS.secret) return { success: true, action: 'submit_feedback', hostname: platformHost(c.env), cdata: project };
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: c.req.header('cf-connecting-ip') ?? ''
      })
    });
    if (!r.ok) return null;
    const verdict: unknown = await r.json();
    return verdict && typeof verdict === 'object' ? (verdict as TurnstileVerdict) : null;
  } catch {
    return null;
  }
}

interface VerificationTarget {
  host: string;
  keys: TurnstileKeyPair;
  testKey: boolean;
}

async function loadVerificationTarget(c: Context<SubmitContext>, project: string): Promise<Response | VerificationTarget> {
  const projectRow = await c.env.DB.prepare('SELECT turnstile_secret, turnstile_sitekey, turnstile_source, turnstile_mode, domains FROM projects WHERE id = ?')
    .bind(project)
    .first<TurnstileProjectRow>();
  const host = embeddingHost(c.env, c.req.header('Origin'), parseDomains(projectRow?.domains));
  if (!host) return reject(c, 403, 'origin not allowed', 'domain_mismatch');
  const keys = projectRow ? effectiveTurnstileKeys(c.env, projectRow) : null;
  if (!keys) return reject(c, 403, 'verification required', 'verification_required');
  return { host, keys, testKey: isTurnstileTestKey(keys.sitekey) || isTurnstileTestKey(keys.secret) };
}

async function verifyTurnstile(c: Context<SubmitContext>, project: string, token: string | undefined): Promise<Response | TurnstileVerification> {
  const target = await loadVerificationTarget(c, project);
  if (target instanceof Response) return target;
  if (!token) return reject(c, 403, 'verification required', 'verification_required');
  const verified = await siteverify(c, target.keys.secret, token, project);
  if (!verified?.success || verified.action !== 'submit_feedback' || verified.hostname !== platformHost(c.env) || verified.cdata !== project) {
    return reject(c, 403, 'verification failed', 'verification_failed');
  }
  return { embeddingHost: target.host, testKey: target.testKey };
}

async function verifyReportGrant(c: Context<SubmitContext>, project: string, clientSubmissionId: string | undefined, grant: string): Promise<Response | TurnstileVerification> {
  const target = await loadVerificationTarget(c, project);
  if (target instanceof Response) return target;
  if (!clientSubmissionId || !(await reportGrantMatches(c.env.AUTH_SECRET, project, clientSubmissionId, grant))) {
    return reject(c, 403, 'verification failed', 'verification_failed');
  }
  return { embeddingHost: target.host, testKey: target.testKey };
}

async function handleReportGrant(c: Context<SubmitContext>): Promise<Response> {
  const project = c.get('tokenInfo').projectId;
  const request = await readJsonBody(c, REPORT_GRANT_MAX_BYTES, reportGrantRequestSchema);
  if (request instanceof Response) return request;
  const secret = c.env.AUTH_SECRET;
  if (!secret) return c.json({ error: 'upload tickets unavailable' }, 503);
  const verification = await verifyTurnstile(c, project, request.turnstileToken);
  if (verification instanceof Response) return verification;
  const exp = reportGrantExpiry();
  const grant = await signReportGrant(secret, project, request.clientSubmissionId, exp);
  const tickets: { screenshot?: string; replay?: string } = {};
  if (!refusesCaptures(c.env, project)) {
    for (const attachment of new Set(request.attachments)) {
      tickets[attachment] = (await issueUploadTicket(secret, UPLOAD_KIND_FOR[attachment], project, request.clientSubmissionId, exp, verification.testKey)).ticket;
    }
  }
  return c.json({ grant, tickets }, 201);
}

function exhaustedAllowance(c: Context<SubmitContext>): Promise<Response> {
  return reject(c, 429, 'monthly submission allowance exhausted', 'balance_exhausted', { upgradeUrl: upgradeUrl(c.env) });
}

async function submissionOveragePermitted(c: Context<SubmitContext>, tokenInfo: TokenInfo, ownerId: string): Promise<boolean> {
  const secrets = c.env as unknown as Record<string, string | undefined>;
  const plan = planFor(tokenInfo.plan).id as PlanId;
  if (billingMode(c.env) === 'beta' || tokenInfo.access?.purchasesAllowed === false || tokenInfo.balanceMicros <= 0) return false;
  if (!planAllowsOverage(secrets, RESOURCES_BY_ID.submissions, plan)) return false;
  if (!(await getResourceSettings(c.env.DB, ownerId, 'submissions')).overageAllowed) return false;
  return overageAffordable(c.env.DB, secrets, ownerId, plan, 'submissions');
}

async function checkSubmissionMeter(c: Context<SubmitContext>, tokenInfo: TokenInfo): Promise<Response | SubmissionMeter | null> {
  if (!tokenInfo.ownerId) return null;
  if (tokenInfo.access?.internal) return { ownerId: tokenInfo.ownerId, plan: tokenInfo.plan ?? 'enterprise', period: currentPeriod(), overage: false, allowance: null };
  const secrets = c.env as unknown as Record<string, string | undefined>;
  const allowance = monthlySubmissions(secrets, planFor(tokenInfo.plan));
  const overage = tokenInfo.submissions >= allowance;
  if (overage && !(await submissionOveragePermitted(c, tokenInfo, tokenInfo.ownerId))) return exhaustedAllowance(c);
  return { ownerId: tokenInfo.ownerId, plan: tokenInfo.plan ?? 'free', period: currentPeriod(), overage, allowance };
}

async function keepStoredUploadRefs(db: Env['DB'], project: string, clientSubmissionId: string | undefined, context: ContextSnapshot): Promise<{ context: ContextSnapshot; uploadRefs: string[] }> {
  const { screenshotRef, replayRef, ...rest } = context;
  if (clientSubmissionId === undefined) return { context: rest, uploadRefs: [] };
  const stored = new Set(await findStoredUploadRefs(db, project, clientSubmissionId, [screenshotRef, replayRef].filter((ref): ref is string => typeof ref === 'string')));
  const uploadRefs = [screenshotRef, replayRef].filter((ref): ref is string => ref !== undefined && stored.has(ref));
  return {
    context: {
      ...rest,
      ...(screenshotRef !== undefined && stored.has(screenshotRef) ? { screenshotRef } : {}),
      ...(replayRef !== undefined && stored.has(replayRef) ? { replayRef } : {})
    },
    uploadRefs
  };
}

async function queueAnalysis(env: Env, message: DistillMessage): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await env.DISTILL_QUEUE.send(message);
      return true;
    } catch (error) {
      logError('submit.queue_failed', error, { id: message.id, attempt: attempt + 1 });
    }
  }
  return false;
}

async function handleSubmit(c: Context<SubmitContext>): Promise<Response> {
  const env = c.env;
  const tokenInfo = c.get('tokenInfo');
  const project = tokenInfo.projectId;

  const payload = await readJsonBody(c, SUBMIT_MAX_BYTES, submitPayloadSchema);
  if (payload instanceof Response) return payload;
  const { raw, context, clientSubmissionId } = payload;

  if (/^https?:\/\/\S+$/.test(raw.trim())) return reject(c, 400, 'spam detected', 'link_only');

  const spam = await checkSubmitSpam(c, project, context, payload.hp);
  if (spam) return spam;

  const verification = payload.grant !== undefined
    ? await verifyReportGrant(c, project, clientSubmissionId, payload.grant)
    : await verifyTurnstile(c, project, payload.turnstileToken);
  if (verification instanceof Response) return verification;

  if (clientSubmissionId) {
    const known = await findSubmissionIdByClientId(env.DB, project, clientSubmissionId);
    if (known) return c.json({ id: known, ok: true }, 200);
  }

  const limited = await checkSubmitLimiters(c, tokenInfo.id);
  if (limited) return limited;

  const burst = await checkSubmitBurst(c, tokenInfo.id);
  if (burst) return burst;

  const daily = await checkDailySubmitLimit(c, tokenInfo.id);
  if (daily) return daily;

  const meter = await checkSubmissionMeter(c, tokenInfo);
  if (meter instanceof Response) return meter;

  const id = crypto.randomUUID();
  const widgetEvidence = tokenInfo.ownerId && !tokenInfo.access?.internal && !verification.testKey
    ? { ownerId: tokenInfo.ownerId, hostname: verification.embeddingHost, testKey: verification.testKey, platformHost: platformHost(env) }
    : undefined;
  const stored = await keepStoredUploadRefs(env.DB, project, clientSubmissionId, context);
  const submission: NewSubmission = { id, project, clientKey: tokenInfo.id, raw, context: stored.context, widgetEvidence, clientSubmissionId, uploadRefs: stored.uploadRefs };
  let inserted = await insertSubmission(env.DB, submission, meter);
  if (inserted.status === 'over_allowance' && meter && (await submissionOveragePermitted(c, tokenInfo, meter.ownerId))) {
    inserted = await insertSubmission(env.DB, submission, { ...meter, overage: true });
  }
  if (inserted.status === 'duplicate') return c.json({ id: inserted.id, ok: true }, 200);
  if (inserted.status === 'over_allowance') return exhaustedAllowance(c);
  if (inserted.status === 'project_missing') return reject(c, 404, 'project not found', 'not_found');
  if (payload.reporter) {
    const reporter = payload.reporter;
    try {
      const contactId = await storeReporterContact(env, { projectId: project, submissionId: id, reporter });
      if (contactId) await runAfterResponse(c, 'reporter.ack_failed', { projectId: project }, () => sendAcknowledgement(env, contactId));
    } catch (error) {
      logError('reporter.store_failed', error, { projectId: project });
    }
  }
  if (tokenInfo.ownerId) {
    try {
      await recordActivationOnce(env.DB, {
        userId: tokenInfo.ownerId,
        projectId: project,
        event: 'first_submit',
        meta: { projectId: project }
      });
    } catch {
    }
  }

  if (!(await queueAnalysis(env, { id, raw, context: stored.context }))) {
    try {
      await markSubmissionAnalysisFailed(env.DB, id, QUEUE_FAILED_ERROR);
    } catch (error) {
      logError('submit.queue_failure_unrecorded', error, { id });
    }
  }

  return c.json({ id, ok: true }, 201);
}

function startsWith(body: ArrayBuffer, prefix: number[]): boolean {
  const bytes = new Uint8Array(body, 0, Math.min(body.byteLength, prefix.length));
  return bytes.length === prefix.length && prefix.every((value, index) => bytes[index] === value);
}

const UPLOAD_LIMITS: Record<UploadKind, { maxBytes: number; contentType: string; signature: number[]; invalid: string }> = {
  shots: { maxBytes: 2 * MIB_BYTES, contentType: 'image/png', signature: PNG_SIGNATURE, invalid: 'not a png image' },
  replays: { maxBytes: 10 * MIB_BYTES, contentType: 'application/json', signature: [REPLAY_FIRST_BYTE], invalid: 'not a json array' }
};

function uploadRateLimited(c: Context<SubmitContext>): Response {
  return c.json({ error: 'rate limited', code: 'rate_limited' }, 429);
}

async function uploadAdmission(c: Context<SubmitContext>, tokenInfo: TokenInfo, project: string, bytes: number): Promise<Response | null> {
  if (!(await uploadWithinLimit(c, tokenInfo.id, `token:${tokenInfo.id}`))) return uploadRateLimited(c);
  const allowance = await checkStorageAllowance(c.env, project, bytes);
  if (!allowance.withinObjects) return c.json({ error: 'storage quota exceeded' }, 413);
  if (!allowance.withinBytes && !(await storageOverageAccepted(c.env, allowance))) {
    return c.json({ error: 'storage quota exceeded' }, 413);
  }
  return null;
}

function handleUpload(kind: UploadKind) {
  const limits = UPLOAD_LIMITS[kind];
  return async (c: Context<SubmitContext>): Promise<Response> => {
    const env = c.env;
    const tokenInfo = c.get('tokenInfo');
    const project = tokenInfo.projectId;
    if (refusesCaptures(env, project)) return c.json({ error: 'captures are off for this project', code: 'captures_off' }, 403);
    const ticket = await readUploadTicket(env.AUTH_SECRET, kind, project, c.req.query('ticket') ?? '');
    if (!ticket) return c.json({ error: 'upload ticket required', code: 'ticket_invalid' }, 403);
    const ticketUsed = (): Response => c.json({ error: 'upload ticket already used', code: 'ticket_used' }, 409);
    if (await uploadRefExists(env.DB, ticket.ref)) return ticketUsed();
    if (!(await uploadWithinLimit(c, tokenInfo.id, visitorKey(c, tokenInfo.id)))) return uploadRateLimited(c);
    const body = await c.req.arrayBuffer();
    if (body.byteLength === 0) return c.json({ error: 'empty body' }, 400);
    if (body.byteLength > limits.maxBytes) return c.json({ error: 'too large' }, 413);
    if (!startsWith(body, limits.signature)) return c.json({ error: limits.invalid }, 400);
    const visitor = await visitorDigest(c, tokenInfo.id);
    if (await unattachedUploadsExceedBudget(env, project, visitor, body.byteLength, ticket.projectBackstop)) {
      return c.json({ error: 'too many unattached uploads', code: 'rate_limited' }, 429);
    }
    const claimed = await insertUpload(env.DB, ticket.ref, project, kind, body.byteLength, visitor, ticket.clientSubmissionId);
    if (!claimed) return (await uploadRefExists(env.DB, ticket.ref)) ? ticketUsed() : c.json({ error: 'project not found' }, 404);
    const refused = await uploadAdmission(c, tokenInfo, project, body.byteLength);
    if (refused) {
      await releaseUploadClaim(env.DB, ticket.ref);
      return refused;
    }
    try {
      await env.SCREENSHOTS.put(ticket.ref, body, { httpMetadata: { contentType: limits.contentType } });
    } catch (error) {
      await releaseUploadClaim(env.DB, ticket.ref);
      logError('upload.store_failed', error, { ref: ticket.ref });
      return c.json({ error: 'upload failed' }, 500);
    }
    return c.json({ key: ticket.ref });
  };
}

function acceptedWidgetHost(c: Context<SubmitContext>, domains: string | null | undefined): string | null {
  const origin = c.req.header('Origin');
  if (!origin || !originMatchesDomains(origin, parseDomains(domains))) return null;
  const url = new URL(origin);
  return url.origin === platformOrigin(c.env) ? null : url.host;
}

function recordWidgetFirstSeen(c: Context<SubmitContext>, projectId: string, host: string): Promise<void> {
  return runAfterResponse(c, 'widget.first_seen_unrecorded', { projectId }, async () => {
    await c.env.DB.prepare('UPDATE projects SET widget_first_seen_at = ?, widget_first_seen_host = ? WHERE id = ? AND widget_first_seen_at IS NULL')
      .bind(new Date().toISOString(), host, projectId)
      .run();
  });
}

async function handleConfig(c: Context<SubmitContext>): Promise<Response> {
  const env = c.env;
  const tokenInfo = c.get('tokenInfo');
  const row = await env.DB.prepare('SELECT name, turnstile_sitekey, turnstile_secret, turnstile_source, turnstile_mode, show_branding, widget_theme, domains, widget_first_seen_at, reporter_contact_enabled, reporter_privacy_url FROM projects WHERE id = ?')
    .bind(tokenInfo.projectId)
    .first<TurnstileRow & { name?: string | null; show_branding?: number | null; widget_theme?: string | null; domains?: string | null; widget_first_seen_at?: string | null; reporter_contact_enabled?: number | null; reporter_privacy_url?: string | null }>();
  if (row && row.widget_first_seen_at == null) {
    const host = acceptedWidgetHost(c, row.domains);
    if (host) await recordWidgetFirstSeen(c, tokenInfo.projectId, host);
  }
  const plan = planFor(tokenInfo.plan).id as PlanId;
  const workspaceSetting = Number(row?.show_branding ?? 1) === 1;
  const showBranding = entitlementFor(plan, 'branding.removal').enabled ? workspaceSetting : true;
  return c.json({
    mode: tokenInfo.mode,
    turnstileSiteKey: row ? effectiveTurnstileKeys(env, row)?.sitekey ?? null : null,
    turnstileCData: tokenInfo.projectId,
    showBranding,
    theme: widgetThemeForPlan(row?.widget_theme, plan),
    captures: !refusesCaptures(env, tokenInfo.projectId),
    reporterContact: row && Number(row.reporter_contact_enabled ?? 0) === 1 && row.reporter_privacy_url && env.AUTH_SECRET
      ? { appName: reporterAppName(row.name), privacyUrl: row.reporter_privacy_url }
      : null
  });
}

export function submitRoutes(): Hono<{ Bindings: Env; Variables: { tokenInfo: TokenInfo } }> {
  const r = new Hono<{ Bindings: Env; Variables: { tokenInfo: TokenInfo } }>();
  const auth = tokenAuth();
  r.post('/submit', auth, handleSubmit);
  r.post('/report-grant', auth, handleReportGrant);
  r.put('/screenshot', auth, handleUpload('shots'));
  r.put('/replay', auth, handleUpload('replays'));
  r.get('/config', auth, handleConfig);
  return r;
}
