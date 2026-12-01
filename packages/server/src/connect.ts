import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { installSnippet } from '@testosaurus/shared';
import { resolveAccountAccess } from './account-access';
import type { Auth } from './auth';
import { DOMAIN_LIMIT, InvalidDomainError, normalizeDomainEntry, parseDomains, platformOrigin } from './config';
import { CONNECT_CLIENTS, CONNECT_FRAMEWORKS, cleanText, connectAgentName, formatUserCode, normalizeUserCode } from './connect-codes';
import type { ConnectClient, ConnectFramework } from './connect-codes';
import { sendConnectNotice } from './connect-notice';
import { sessionGuard } from './dashboard';
import { recordActivationEvent } from './db/activation';
import {
  CONNECT_LIVE_PENDING_CAP,
  CONNECT_POLL_INTERVAL_SECONDS,
  CONNECT_TTL_SECONDS,
  TOR_COUNTRY,
  approveConnectRequest,
  cleanupConnectRequests,
  consumeConnectRequest,
  countLivePending,
  createConnectRequest,
  denyConnectRequest,
  findById,
  findByDeviceCode,
  findByUserCode,
  findLiveToken,
  findOwnedProject,
  findOwnedRequest,
  listDecidedRequests,
  listOwnedProjects,
  recordConnectStarted
} from './db/connect-requests';
import type { ApproveProject, ConnectLocation, ConnectRequest, OwnedProject } from './db/connect-requests';
import { recordAudit } from './db/management-audit';
import { hashKey } from './db/management-keys';
import { resolveOwnerProjectLimit } from './management-config';
import { clientIpKey } from './middleware-ratelimit';
import { planForAccess } from './plans';
import type { Env, SessionVars } from './types';

type ConnectApp = { Bindings: Env; Variables: SessionVars & { location: ConnectLocation } };
type ConnectContext = Context<ConnectApp>;
type ViewStatus = 'pending' | 'approved' | 'consumed' | 'denied' | 'expired' | 'unavailable';

const BODY_LIMIT_BYTES = 4096;
const SLOW_DOWN_INTERVAL_SECONDS = 10;
const RETRY_AFTER_SECONDS = '60';
const MAX_DOMAINS_PER_REQUEST = 10;
const DEVICE_CODE_PATTERN = /^dc_[0-9a-f]{48}$/;
const DEVICE_NAME_MAX = 40;
const APP_NAME_MAX = 60;
const CITY_MAX = 80;
const KEY_NAME_MAX = 80;
const RECENT_REQUESTS_WINDOW_MS = 24 * 3_600_000;
const RECENT_REQUESTS_LIMIT = 10;
const ECHO_MAX = 60;
const DOMAIN_ECHO_MAX = 100;
const DEFAULT_PROJECT_NAME = 'My app';
const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1'];
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const UNKNOWN_COUNTRY = 'XX';
const HOST_HINT = 'Hosts only, no port or path, no wildcards.';
const PROJECT_GONE = { error: 'invalid_grant', error_description: 'The project or its app token no longer exists. Start again.' } as const;
const ALREADY_COMPLETED = { error: 'invalid_grant', error_description: 'This connect request was already completed.' } as const;

function connectEnabled(env: Env): boolean {
  return env.CONNECT_FLOW === 'on';
}

function authSecret(env: Env): string {
  if (!env.AUTH_SECRET) throw new Error('AUTH_SECRET is required');
  return env.AUTH_SECRET;
}

function locationOf(request: Request): ConnectLocation {
  const cf = request.cf;
  const reported = typeof cf?.country === 'string' ? cf.country : '';
  const country = reported === TOR_COUNTRY || (COUNTRY_PATTERN.test(reported) && reported !== UNKNOWN_COUNTRY) ? reported : null;
  return { country, city: cleanText(cf?.city, CITY_MAX) };
}

async function attempt(step: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(JSON.stringify({ event: 'connect.step_failed', step, name: error instanceof Error ? error.name : 'unknown' }));
  }
}

function afterResponse(c: ConnectContext, work: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    void work;
  }
}

async function readJson(c: ConnectContext): Promise<unknown> {
  try {
    return await c.req.json();
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function normalizeHost(raw: string): string | null {
  try {
    const host = normalizeDomainEntry(raw);
    return host === '*' ? null : host;
  } catch (error) {
    if (error instanceof InvalidDomainError) return null;
    throw error;
  }
}

function echoOf(raw: string): string {
  const cleaned = cleanText(raw, ECHO_MAX);
  return cleaned === null ? 'An empty entry' : cleaned.replace(/"/g, "'").replace(/\\/g, '/');
}

function clientAddress(c: ConnectContext): string {
  return clientIpKey(c.req.header('cf-connecting-ip') ?? 'unknown');
}

interface StartInput {
  client: ConnectClient;
  deviceName: string | null;
  appName: string | null;
  framework: ConnectFramework | null;
  domains: string[];
}

type StartParse = { ok: true; value: StartInput } | { ok: false; description: string };

function refuse(description: string): StartParse {
  return { ok: false, description };
}

function parseStart(body: unknown): StartParse {
  const input = asObject(body);
  if (input === null) return refuse('The request body must be a JSON object.');
  const client = CONNECT_CLIENTS.find((candidate) => candidate === input.client);
  if (client === undefined) return refuse(`client: must be one of ${CONNECT_CLIENTS.join(', ')}.`);
  if (input.device_name !== undefined && input.device_name !== null && typeof input.device_name !== 'string') return refuse('device_name: must be a string.');
  const app = input.app === undefined || input.app === null ? {} : asObject(input.app);
  if (app === null) return refuse('app: must be an object.');
  if (app.name !== undefined && app.name !== null && typeof app.name !== 'string') return refuse('app.name: must be a string.');
  const framework = CONNECT_FRAMEWORKS.find((candidate) => candidate === app.framework) ?? null;
  if (framework === null && app.framework !== undefined && app.framework !== null) return refuse(`app.framework: must be one of ${CONNECT_FRAMEWORKS.join(', ')}.`);
  const listed = app.domains === undefined || app.domains === null ? [] : app.domains;
  if (!Array.isArray(listed)) return refuse('app.domains: must be a list of hostnames.');
  if (listed.length > MAX_DOMAINS_PER_REQUEST) return refuse(`app.domains: at most ${MAX_DOMAINS_PER_REQUEST} hosts.`);
  const hosts: string[] = [];
  for (const [index, raw] of listed.entries()) {
    if (typeof raw !== 'string') return refuse(`app.domains[${index}]: must be a string.`);
    const host = normalizeHost(raw);
    if (host === null) return refuse(`app.domains[${index}]: ${echoOf(raw)} is not a valid host. ${HOST_HINT}`);
    hosts.push(host);
  }
  return {
    ok: true,
    value: { client, deviceName: cleanText(input.device_name, DEVICE_NAME_MAX), appName: cleanText(app.name, APP_NAME_MAX), framework, domains: [...new Set(hosts)] }
  };
}

const requireFlag: MiddlewareHandler<ConnectApp> = async (c, next) => {
  if (!connectEnabled(c.env)) return c.json({ error: 'not found' }, 404);
  await next();
};

const locate: MiddlewareHandler<ConnectApp> = async (c, next) => {
  c.set('location', locationOf(c.req.raw));
  await next();
};

const noStore: MiddlewareHandler<ConnectApp> = async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
};

const sameOriginJson: MiddlewareHandler<ConnectApp> = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const origin = c.req.header('origin');
    const expected = new URL(c.env.APP_BASE_URL ?? c.req.url).origin;
    if ((origin && origin !== expected) || c.req.header('sec-fetch-site') === 'cross-site') return c.json({ error: 'cross_site_request' }, 403);
    if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'json_required' }, 400);
  }
  await next();
};

const requireConnectOwner: MiddlewareHandler<ConnectApp> = async (c, next) => {
  if (c.get('workspaceRole') !== 'owner') {
    const owner = await c.env.DB.prepare('SELECT email FROM user WHERE id = ?').bind(c.get('workspaceId')).first<{ email: string }>();
    return c.json({ error: 'owner_required', ownerEmail: owner?.email ?? null }, 403);
  }
  await next();
};

function limitedBy(binding: 'MINT_LIMITER' | 'RATE_LIMITER', ...prefixes: string[]): MiddlewareHandler<ConnectApp> {
  return async (c, next) => {
    for (const prefix of prefixes) {
      const { success } = await c.env[binding].limit({ key: `${prefix}:${c.get('session').user.id}` });
      if (!success) return c.json({ error: 'rate_limited' }, 429, { 'Retry-After': RETRY_AFTER_SECONDS });
    }
    await next();
  };
}

function viewStatus(request: ConnectRequest, ownerId: string, nowIso: string): ViewStatus {
  if (request.status === 'pending') return request.expiresAt > nowIso ? 'pending' : 'expired';
  if (request.ownerId !== ownerId) return 'unavailable';
  if (request.status === 'approved' && request.expiresAt <= nowIso) return 'expired';
  return request.status;
}

function settledDetails(request: ConnectRequest) {
  return {
    client: request.client,
    createdAt: request.createdAt,
    approvedAt: request.decidedAt,
    consumedAt: request.consumedAt,
    expiresAt: request.expiresAt,
    domains: request.approvedDomains ?? []
  };
}

function parseSince(raw: string | undefined, now: Date): string | null {
  const parsed = raw === undefined ? Number.NaN : Date.parse(raw);
  if (Number.isNaN(parsed)) return null;
  return new Date(Math.max(parsed, now.getTime() - RECENT_REQUESTS_WINDOW_MS)).toISOString();
}

function keyNameFor(request: ConnectRequest, projectName: string): string {
  const device = request.deviceName === null ? '' : ` on ${request.deviceName}`;
  return Array.from(`${connectAgentName(request.client)}${device} · ${projectName}`).slice(0, KEY_NAME_MAX).join('');
}

interface Delivery {
  ownerId: string;
  project: OwnedProject;
  appToken: string;
  email: string;
  plan: string;
  scriptUrl: string;
}

async function readScriptUrl(env: Env): Promise<string> {
  const origin = platformOrigin(env);
  const response = await env.ASSETS.fetch(new URL('/testosaurus.version.json', origin));
  if (!response.ok) throw new Error('version file unavailable');
  const version = (await response.json()) as { url?: unknown };
  if (typeof version.url !== 'string') throw new Error('version file has no url');
  return new URL(version.url, origin).href;
}

async function readDelivery(env: Env, request: ConnectRequest): Promise<Delivery | null> {
  if (request.ownerId === null || request.projectId === null) return null;
  const project = await findOwnedProject(env.DB, request.ownerId, request.projectId);
  if (project === null) return null;
  const appToken = await findLiveToken(env.DB, project.id, request.appTokenId);
  if (appToken === null) return null;
  const owner = await env.DB.prepare('SELECT email FROM user WHERE id = ?').bind(request.ownerId).first<{ email: string }>();
  if (owner === null) throw new Error('owner missing');
  const plan = planForAccess(await resolveAccountAccess(env.DB, request.ownerId)).label;
  return { ownerId: request.ownerId, project, appToken, email: owner.email, plan, scriptUrl: await readScriptUrl(env) };
}

async function deliverKey(c: ConnectContext, request: ConnectRequest, now: Date): Promise<Response> {
  const delivery = await readDelivery(c.env, request);
  if (delivery === null) return c.json(PROJECT_GONE, 400);
  const name = keyNameFor(request, delivery.project.name);
  const consumer = c.get('location');
  const minted = await consumeConnectRequest(c.env.DB, { requestId: request.id, keyName: name, consumer, now });
  if (minted === null) return c.json(ALREADY_COMPLETED, 400);
  const { ownerId, project } = delivery;
  const domains = parseDomains(project.domains);
  afterResponse(c, Promise.all([
    attempt('audit.key', () => recordAudit(c.env.DB, minted.id, 'key.minted', minted.id, { name, readonly: true, scope: 'triage', via: 'connect' })),
    attempt('audit.consumed', () => recordAudit(c.env.DB, minted.id, 'connect.consumed', request.id, { projectId: project.id, keyId: minted.id, client: request.client })),
    attempt('activation.connected', () => recordActivationEvent(c.env.DB, { userId: ownerId, projectId: project.id, event: 'agent_connected', meta: { requestId: request.id, client: request.client, keyId: minted.id } })),
    attempt('activation.key', () => recordActivationEvent(c.env.DB, { userId: ownerId, event: 'mcp_key_created', meta: { via: 'connect', scope: 'triage' } })),
    attempt('notice', () => sendConnectNotice(c.env, { email: delivery.email, client: request.client, keyName: name, projectName: project.name, domains, requester: request.requester, approver: request.approver, consumer, connectedAt: now, deviceName: request.deviceName }))
  ]));
  const origin = platformOrigin(c.env);
  return c.json({
    status: 'connected',
    account: { email: delivery.email, plan: delivery.plan },
    project: { id: project.id, name: project.name, created: request.projectCreated, domains, dashboard_url: `${origin}/dashboard/?project=${project.id}` },
    widget: { endpoint: origin, app_token: delivery.appToken, script_url: delivery.scriptUrl, snippet: installSnippet(origin, delivery.scriptUrl, delivery.appToken) },
    management_key: { key: minted.key, id: minted.id, name, scope: 'triage' },
    mcp: { url: `${origin}/mcp` },
    docs: `${origin}/docs/connect.md`
  });
}

function parseDeviceCode(body: unknown): string | null {
  const code = asObject(body)?.device_code;
  return typeof code === 'string' && DEVICE_CODE_PATTERN.test(code) ? code : null;
}

function mountAgentRoutes(r: Hono<ConnectApp>): void {
  r.post('/v1/connect', async (c) => {
    const parsed = parseStart(await readJson(c));
    if (!parsed.ok) return c.json({ error: 'invalid_request', error_description: parsed.description }, 400);
    const input = parsed.value;
    const { success } = await c.env.BOOTSTRAP_LIMITER.limit({ key: `connect-start:${clientAddress(c)}` });
    if (!success) return c.json({ error: 'rate_limited' }, 429, { 'Retry-After': RETRY_AFTER_SECONDS });
    const now = new Date();
    if ((await countLivePending(c.env.DB, now)) >= CONNECT_LIVE_PENDING_CAP) return c.json({ error: 'temporarily_unavailable' }, 503);
    const created = await createConnectRequest(c.env.DB, { secret: authSecret(c.env), ...input, requester: c.get('location'), now });
    if (created === null) return c.json({ error: 'temporarily_unavailable' }, 503);
    afterResponse(c, attempt('activation.started', () => recordConnectStarted(c.env.DB, { requestId: created.id, client: input.client, framework: input.framework, domainsCount: input.domains.length })));
    afterResponse(c, attempt('cleanup', () => cleanupConnectRequests(c.env.DB, now)));
    const origin = platformOrigin(c.env);
    const userCode = formatUserCode(created.userCode);
    return c.json({
      device_code: created.deviceCode,
      user_code: userCode,
      verification_uri: `${origin}/connect`,
      verification_uri_complete: `${origin}/connect?code=${userCode}&agent=${input.client}`,
      expires_in: CONNECT_TTL_SECONDS,
      interval: CONNECT_POLL_INTERVAL_SECONDS
    });
  });

  r.post('/v1/connect/token', async (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('Pragma', 'no-cache');
    const deviceCode = parseDeviceCode(await readJson(c));
    if (deviceCode === null) return c.json({ error: 'invalid_request' }, 400);
    const request = await findByDeviceCode(c.env.DB, deviceCode);
    if (request === null) {
      const { success } = await c.env.RATE_LIMITER.limit({ key: `connect-miss:${clientAddress(c)}` });
      if (!success) return c.json({ error: 'rate_limited' }, 429, { 'Retry-After': RETRY_AFTER_SECONDS });
      return c.json({ error: 'invalid_grant', error_description: 'Unknown device_code.' }, 400);
    }
    const { success } = await c.env.RATE_LIMITER.limit({ key: `connect-poll:${await hashKey(deviceCode)}` });
    if (!success) return c.json({ error: 'slow_down', interval: SLOW_DOWN_INTERVAL_SECONDS }, 400);
    const now = new Date();
    if (request.status === 'consumed') return c.json(ALREADY_COMPLETED, 400);
    if (request.status === 'denied') return c.json({ error: 'access_denied' }, 400);
    if (request.expiresAt <= now.toISOString()) return c.json({ error: 'expired_token' }, 400);
    if (request.status === 'pending') return c.json({ error: 'authorization_pending', error_description: 'Waiting for approval in the browser.' }, 400);
    return deliverKey(c, request, now);
  });
}

type Refusal = { body: Record<string, unknown>; status: 400 | 422 };
type Parsed<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

function parseApprovedHosts(value: unknown): Parsed<string[]> {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return { ok: false, refusal: { body: { error: 'invalid_request' }, status: 400 } };
  if (value.length > MAX_DOMAINS_PER_REQUEST) return { ok: false, refusal: { body: { error: 'too_many_domains' }, status: 422 } };
  const hosts: string[] = [];
  for (const raw of value as string[]) {
    const host = normalizeHost(raw);
    if (host === null) return { ok: false, refusal: { body: { error: 'invalid_domain', domain: Array.from(raw).slice(0, DOMAIN_ECHO_MAX).join('') }, status: 422 } };
    hosts.push(host);
  }
  return { ok: true, value: [...new Set(hosts)] };
}

type ProjectChoice = { kind: 'create'; name: string } | { kind: 'existing'; id: string };

function parseProjectChoice(value: unknown): ProjectChoice | null {
  const input = asObject(value);
  if (input === null || (input.create === undefined) === (input.id === undefined)) return null;
  if (input.id !== undefined) return typeof input.id === 'string' && input.id !== '' ? { kind: 'existing', id: input.id } : null;
  const create = asObject(input.create);
  if (create === null || (create.name !== undefined && typeof create.name !== 'string')) return null;
  return { kind: 'create', name: cleanText(create.name, APP_NAME_MAX) ?? DEFAULT_PROJECT_NAME };
}

function codeOf(body: Record<string, unknown>): string | null {
  return typeof body.code === 'string' ? normalizeUserCode(body.code) : null;
}

function notPending(c: ConnectContext, request: ConnectRequest | null, ownerId: string): Response {
  if (request === null) return c.json({ error: 'not_found' }, 404);
  return c.json({ error: 'not_pending', status: viewStatus(request, ownerId, new Date().toISOString()) }, 409);
}

async function pendingDetails(c: ConnectContext, request: ConnectRequest, code: string, ownerId: string): Promise<Record<string, unknown>> {
  const [limit, access, owned] = await Promise.all([
    resolveOwnerProjectLimit(c.env.DB, c.env, ownerId),
    resolveAccountAccess(c.env.DB, ownerId),
    listOwnedProjects(c.env.DB, ownerId)
  ]);
  const requested = request.domains.filter((host) => !LOCAL_HOSTS.includes(host));
  const projects = owned
    .filter((project) => !project.archived)
    .map((project) => {
      const domains = parseDomains(project.domains);
      const sharesHost = domains.some((host) => requested.includes(host));
      const sameName = request.appName !== null && project.name.toLowerCase() === request.appName.toLowerCase();
      return { id: project.id, name: project.name, domains, match: sharesHost ? 'domain' : sameName ? 'name' : null };
    });
  const canCreate = owned.length < limit;
  const preferred = projects.find((project) => project.match === 'domain') ?? projects.find((project) => project.match === 'name');
  const fallback = projects.length > 0 ? { projectId: projects[0].id } : null;
  const suggested = preferred ? { projectId: preferred.id } : canCreate ? { create: request.appName ?? DEFAULT_PROJECT_NAME } : fallback;
  return {
    status: 'pending',
    code: formatUserCode(code),
    client: request.client,
    deviceName: request.deviceName,
    app: { name: request.appName, framework: request.framework, domains: request.domains },
    createdAt: request.createdAt,
    expiresAt: request.expiresAt,
    requester: request.requester,
    viewer: c.get('location'),
    plan: { label: planForAccess(access).label, projectLimit: limit, projectCount: owned.length },
    projects,
    canCreate,
    suggested
  };
}

interface Target {
  project: ApproveProject;
  name: string;
  current: string[];
}

function shownAccountRefusal(c: ConnectContext, body: Record<string, unknown>): Response | null {
  if (typeof body.user_id !== 'string') return c.json({ error: 'invalid_request' }, 400);
  if (body.user_id !== c.get('session').user.id) return c.json({ error: 'account_changed' }, 409);
  return null;
}

function mountBrowserRoutes(r: Hono<ConnectApp>): void {
  r.post('/connect/lookup', limitedBy('MINT_LIMITER', 'connect-lookup'), async (c) => {
    const body = asObject(await readJson(c));
    if (body === null) return c.json({ error: 'invalid_request' }, 400);
    const code = codeOf(body);
    if (code === null) return c.json({ error: 'invalid_code' }, 400);
    const request = await findByUserCode(c.env.DB, authSecret(c.env), code);
    if (request === null) return c.json({ error: 'not_found' }, 404);
    const ownerId = c.get('workspaceId');
    const state = viewStatus(request, ownerId, new Date().toISOString());
    if (state === 'pending') return c.json(await pendingDetails(c, request, code, ownerId));
    if (state === 'approved' || state === 'consumed') {
      const project = request.projectId === null ? null : await findOwnedProject(c.env.DB, ownerId, request.projectId);
      return c.json({ status: state, requestId: request.id, project: project === null ? null : { id: project.id, name: project.name }, ...settledDetails(request) });
    }
    return c.json({ status: state });
  });

  r.post('/connect/approve', limitedBy('MINT_LIMITER', 'connect-lookup', 'connect-decide'), async (c) => {
    const body = asObject(await readJson(c));
    if (body === null) return c.json({ error: 'invalid_request' }, 400);
    const code = codeOf(body);
    if (code === null) return c.json({ error: 'invalid_code' }, 400);
    const refusal = shownAccountRefusal(c, body);
    if (refusal !== null) return refusal;
    const choice = parseProjectChoice(body.project);
    const hosts = parseApprovedHosts(body.domains);
    if (choice === null || (!hosts.ok && hosts.refusal.status === 400)) return c.json({ error: 'invalid_request' }, 400);
    if (!hosts.ok) return c.json(hosts.refusal.body, hosts.refusal.status);
    const ownerId = c.get('workspaceId');
    const request = await findByUserCode(c.env.DB, authSecret(c.env), code);
    if (request === null) return c.json({ error: 'not_found' }, 404);
    if (viewStatus(request, ownerId, new Date().toISOString()) !== 'pending') return notPending(c, request, ownerId);
    const limit = await resolveOwnerProjectLimit(c.env.DB, c.env, ownerId);
    let target: Target;
    if (choice.kind === 'existing') {
      const project = await findOwnedProject(c.env.DB, ownerId, choice.id);
      if (project === null) return c.json({ error: 'project_not_found' }, 404);
      if (project.archived) return c.json({ error: 'project_archived' }, 422);
      target = { project: { kind: 'existing', id: project.id, storedDomains: project.domains ?? '' }, name: project.name, current: parseDomains(project.domains) };
    } else {
      if ((await listOwnedProjects(c.env.DB, ownerId)).length >= limit) return c.json({ error: 'project_limit' }, 403);
      target = { project: { kind: 'create', name: choice.name }, name: choice.name, current: [] };
    }
    const domains = [...new Set([...target.current, ...hosts.value])];
    if (domains.length > DOMAIN_LIMIT) return c.json({ error: 'too_many_domains' }, 422);
    if (domains.length === 0) return c.json({ error: 'domains_required' }, 422);
    const approver = c.get('location');
    const countriesDiffer = request.requester.country !== null && approver.country !== null && request.requester.country !== approver.country;
    if (countriesDiffer && body.confirmed_location !== true) return c.json({ error: 'confirm_location' }, 409);
    const result = await approveConnectRequest(c.env.DB, { requestId: request.id, ownerId, project: target.project, domains, approvedDomains: hosts.value, projectLimit: limit, approver, now: new Date() });
    if (!result.ok) {
      switch (result.reason) {
        case 'not_pending':
          return notPending(c, result.request, ownerId);
        case 'project_limit':
          return c.json({ error: 'project_limit' }, 403);
        case 'project_changed':
          return c.json({ error: 'project_changed' }, 409);
        case 'project_not_found':
          return c.json({ error: 'project_not_found' }, 404);
        case 'owner_not_found':
          return c.json({ error: 'unauthorized' }, 401);
        case 'invalid_domains':
          return c.json({ error: 'domains_required' }, 422);
      }
    }
    const { projectId, projectCreated } = result;
    const userId = c.get('session').user.id;
    const added = hosts.value.filter((host) => !target.current.includes(host));
    await attempt('audit.approved', () => recordAudit(c.env.DB, null, 'connect.approved', request.id, { projectId, projectCreated, domainsAdded: added, client: request.client }));
    await attempt('activation.approved', async () => {
      const row = await c.env.DB.prepare('SELECT createdAt FROM user WHERE id = ?').bind(userId).first<{ createdAt: string | number }>();
      const newAccount = row !== null && new Date(row.createdAt).getTime() > new Date(request.createdAt).getTime();
      await recordActivationEvent(c.env.DB, { userId, projectId, event: 'connect_approved', meta: { requestId: request.id, client: request.client, newAccount, projectCreated } });
    });
    if (projectCreated) {
      await attempt('activation.project', () => recordActivationEvent(c.env.DB, { userId, projectId, event: 'project_created', meta: { via: 'connect' } }));
      await attempt('activation.token', () => recordActivationEvent(c.env.DB, { userId, projectId, event: 'token_minted', meta: { via: 'connect' } }));
    }
    return c.json({ status: 'approved', requestId: request.id, project: { id: projectId, name: target.name, created: projectCreated }, domains });
  });

  r.post('/connect/deny', limitedBy('MINT_LIMITER', 'connect-lookup', 'connect-decide'), async (c) => {
    const body = asObject(await readJson(c));
    if (body === null) return c.json({ error: 'invalid_request' }, 400);
    const code = codeOf(body);
    if (code === null) return c.json({ error: 'invalid_code' }, 400);
    const refusal = shownAccountRefusal(c, body);
    if (refusal !== null) return refusal;
    const request = await findByUserCode(c.env.DB, authSecret(c.env), code);
    if (request === null) return c.json({ error: 'not_found' }, 404);
    const ownerId = c.get('workspaceId');
    if (!(await denyConnectRequest(c.env.DB, { requestId: request.id, ownerId, now: new Date() }))) return notPending(c, await findById(c.env.DB, request.id), ownerId);
    const userId = c.get('session').user.id;
    await attempt('audit.denied', () => recordAudit(c.env.DB, null, 'connect.denied', request.id, { client: request.client }));
    await attempt('activation.denied', () => recordActivationEvent(c.env.DB, { userId, event: 'connect_denied', meta: { requestId: request.id, client: request.client } }));
    return c.json({ status: 'denied' });
  });

  r.get('/connect/requests/:id', limitedBy('RATE_LIMITER', 'connect-status'), async (c) => {
    const ownerId = c.get('workspaceId');
    const request = await findOwnedRequest(c.env.DB, c.req.param('id'), ownerId);
    const state = request === null ? null : viewStatus(request, ownerId, new Date().toISOString());
    if (request === null || (state !== 'approved' && state !== 'consumed' && state !== 'expired')) return c.json({ error: 'not_found' }, 404);
    const project = request.projectId === null ? null : await findOwnedProject(c.env.DB, ownerId, request.projectId);
    return c.json({ status: state, project: project === null ? null : { id: project.id, name: project.name }, connectedAt: request.consumedAt, ...settledDetails(request) });
  });

  r.get('/connect/requests', limitedBy('RATE_LIMITER', 'connect-status'), async (c) => {
    const now = new Date();
    const since = parseSince(c.req.query('since'), now);
    if (since === null) return c.json({ error: 'invalid_request' }, 400);
    const ownerId = c.get('workspaceId');
    const [requests, projects] = await Promise.all([listDecidedRequests(c.env.DB, ownerId, since, RECENT_REQUESTS_LIMIT), listOwnedProjects(c.env.DB, ownerId)]);
    const names = new Map(projects.map((project) => [project.id, project.name]));
    const nowIso = now.toISOString();
    const items = requests.map((request) => {
      const name = request.projectId === null ? undefined : names.get(request.projectId);
      return {
        id: request.id,
        client: request.client,
        status: viewStatus(request, ownerId, nowIso),
        project: request.projectId === null || name === undefined ? null : { id: request.projectId, name },
        createdAt: request.createdAt,
        decidedAt: request.decidedAt,
        consumedAt: request.consumedAt
      };
    });
    return c.json({ items, now: nowIso });
  });
}

export function connectRoutes(auth?: Auth): Hono<ConnectApp> {
  const r = new Hono<ConnectApp>();
  const agentLimit = bodyLimit({ maxSize: BODY_LIMIT_BYTES, onError: (c) => c.json({ error: 'invalid_request', error_description: 'The request body is too large.' }, 413) });
  const browserLimit = bodyLimit({ maxSize: BODY_LIMIT_BYTES, onError: (c) => c.json({ error: 'payload_too_large' }, 413) });
  r.use('/v1/connect', requireFlag, locate, agentLimit);
  r.use('/v1/connect/token', requireFlag, locate, agentLimit);
  r.use('/connect/*', requireFlag, locate, noStore, browserLimit, sameOriginJson, sessionGuard(auth), requireConnectOwner);
  r.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    console.error(JSON.stringify({ event: 'connect.failed', name: error.name }));
    return c.json({ error: 'server_error' }, 500);
  });
  mountAgentRoutes(r);
  mountBrowserRoutes(r);
  return r;
}

export function connectRedirect(c: Context<{ Bindings: Env }>): Response {
  c.header('Cache-Control', 'no-store');
  if (!connectEnabled(c.env)) return c.redirect('/docs/agents');
  const code = normalizeUserCode(c.req.query('code') ?? '');
  if (code === null) return c.redirect('/dashboard/?connect=');
  const agent = CONNECT_CLIENTS.find((client) => client === c.req.query('agent'));
  return c.redirect(`/dashboard/?connect=${code}${agent === undefined ? '' : `&agent=${agent}`}`);
}
