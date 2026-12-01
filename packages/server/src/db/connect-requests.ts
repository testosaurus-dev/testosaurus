import type { D1Database } from '@cloudflare/workers-types';
import { DOMAIN_LIMIT, parseDomains } from '../config';
import { generateDeviceCode, generateUserCode, hashUserCode } from '../connect-codes';
import type { ConnectClient, ConnectFramework } from '../connect-codes';
import { generateToken } from '../tokens';
import { generateKeyRaw, hashKey } from './management-keys';

export const CONNECT_TTL_SECONDS = 900;
export const CONNECT_POLL_INTERVAL_SECONDS = 5;
const CONNECT_APPROVAL_GRACE_SECONDS = 120;
export const CONNECT_LIVE_PENDING_CAP = 5000;

const USER_CODE_ATTEMPTS = 3;
const DAY_MS = 86_400_000;
const PENDING_RETENTION_MS = 3_600_000;
const LOCATION_RETENTION_LIMIT_MS = 7 * DAY_MS;
const CLEANUP_INTERVAL_MS = DAY_MS;
const CLEANUP_SLACK_MS = 3_600_000;
const MAX_REQUEST_LIFETIME_MS = (CONNECT_TTL_SECONDS + CONNECT_APPROVAL_GRACE_SECONDS) * 1000;
const DECIDED_RETENTION_MS = LOCATION_RETENTION_LIMIT_MS - CLEANUP_INTERVAL_MS - CLEANUP_SLACK_MS - MAX_REQUEST_LIFETIME_MS;

export const TOR_COUNTRY = 'T1';

export type ConnectStatus = 'pending' | 'approved' | 'denied' | 'consumed';

export interface ConnectLocation {
  country: string | null;
  city: string | null;
}

export interface ConnectRequest {
  id: string;
  client: ConnectClient;
  deviceName: string | null;
  appName: string | null;
  framework: ConnectFramework | null;
  domains: string[];
  requester: ConnectLocation;
  status: ConnectStatus;
  ownerId: string | null;
  projectId: string | null;
  appTokenId: string | null;
  keyId: string | null;
  projectCreated: boolean;
  approvedDomains: string[] | null;
  approver: ConnectLocation;
  consumer: ConnectLocation;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  consumedAt: string | null;
}

interface ConnectRequestRecord {
  id: string;
  client: ConnectClient;
  device_name: string | null;
  app_name: string | null;
  framework: ConnectFramework | null;
  domains_json: string;
  requester_country: string | null;
  requester_city: string | null;
  status: ConnectStatus;
  owner_id: string | null;
  project_id: string | null;
  app_token_id: string | null;
  key_id: string | null;
  project_created: number;
  approved_domains_json: string | null;
  approver_country: string | null;
  approver_city: string | null;
  consumer_country: string | null;
  consumer_city: string | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  consumed_at: string | null;
}

const COLUMNS =
  'id, client, device_name, app_name, framework, domains_json, requester_country, requester_city, status, owner_id, project_id, app_token_id, key_id, project_created, approved_domains_json, approver_country, approver_city, consumer_country, consumer_city, created_at, expires_at, decided_at, consumed_at';

function parseList(json: string | null): string[] | null {
  if (json === null) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function toRequest(row: ConnectRequestRecord): ConnectRequest {
  return {
    id: row.id,
    client: row.client,
    deviceName: row.device_name,
    appName: row.app_name,
    framework: row.framework,
    domains: parseList(row.domains_json) ?? [],
    requester: { country: row.requester_country, city: row.requester_city },
    status: row.status,
    ownerId: row.owner_id,
    projectId: row.project_id,
    appTokenId: row.app_token_id,
    keyId: row.key_id,
    projectCreated: row.project_created === 1,
    approvedDomains: parseList(row.approved_domains_json),
    approver: { country: row.approver_country, city: row.approver_city },
    consumer: { country: row.consumer_country, city: row.consumer_city },
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
    consumedAt: row.consumed_at
  };
}

function isUniqueConflict(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return [error, cause].some((candidate) => candidate instanceof Error && /UNIQUE constraint failed/i.test(candidate.message));
}

export interface NewConnectRequest {
  secret: string;
  client: ConnectClient;
  deviceName: string | null;
  appName: string | null;
  framework: ConnectFramework | null;
  domains: string[];
  requester: ConnectLocation;
  now: Date;
}

export interface CreatedConnectRequest {
  id: string;
  deviceCode: string;
  userCode: string;
  expiresAt: string;
}

export async function createConnectRequest(db: D1Database, input: NewConnectRequest): Promise<CreatedConnectRequest | null> {
  const id = crypto.randomUUID();
  const deviceCode = generateDeviceCode();
  const deviceCodeHash = await hashKey(deviceCode);
  const createdAt = input.now.toISOString();
  const expiresAt = new Date(input.now.getTime() + CONNECT_TTL_SECONDS * 1000).toISOString();
  for (let attempt = 0; attempt < USER_CODE_ATTEMPTS; attempt++) {
    const userCode = generateUserCode();
    try {
      await db.prepare(
        `INSERT INTO connect_requests (id, device_code_hash, user_code_hash, client, device_name, app_name, framework, domains_json, requester_country, requester_city, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, deviceCodeHash, await hashUserCode(input.secret, userCode), input.client, input.deviceName, input.appName, input.framework, JSON.stringify(input.domains), input.requester.country, input.requester.city, createdAt, expiresAt)
        .run();
      return { id, deviceCode, userCode, expiresAt };
    } catch (error) {
      if (!isUniqueConflict(error)) throw error;
    }
  }
  return null;
}

export async function findByUserCode(db: D1Database, secret: string, code: string): Promise<ConnectRequest | null> {
  const row = await db.prepare(`SELECT ${COLUMNS} FROM connect_requests WHERE user_code_hash = ?`)
    .bind(await hashUserCode(secret, code))
    .first<ConnectRequestRecord>();
  return row ? toRequest(row) : null;
}

export async function findByDeviceCode(db: D1Database, deviceCode: string): Promise<ConnectRequest | null> {
  const row = await db.prepare(`SELECT ${COLUMNS} FROM connect_requests WHERE device_code_hash = ?`)
    .bind(await hashKey(deviceCode))
    .first<ConnectRequestRecord>();
  return row ? toRequest(row) : null;
}

export async function findById(db: D1Database, id: string): Promise<ConnectRequest | null> {
  const row = await db.prepare(`SELECT ${COLUMNS} FROM connect_requests WHERE id = ?`).bind(id).first<ConnectRequestRecord>();
  return row ? toRequest(row) : null;
}

export async function findOwnedRequest(db: D1Database, id: string, ownerId: string): Promise<ConnectRequest | null> {
  const row = await db.prepare(`SELECT ${COLUMNS} FROM connect_requests WHERE id = ? AND owner_id = ?`)
    .bind(id, ownerId)
    .first<ConnectRequestRecord>();
  return row ? toRequest(row) : null;
}

export async function listDecidedRequests(db: D1Database, ownerId: string, since: string, limit: number): Promise<ConnectRequest[]> {
  const rows = await db.prepare(`SELECT ${COLUMNS} FROM connect_requests WHERE owner_id = ? AND decided_at >= ? ORDER BY decided_at DESC, created_at DESC, id LIMIT ?`)
    .bind(ownerId, since, limit)
    .all<ConnectRequestRecord>();
  return rows.results.map(toRequest);
}

export async function countLivePending(db: D1Database, now: Date): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS c FROM connect_requests WHERE status = 'pending' AND expires_at > ?")
    .bind(now.toISOString())
    .first<{ c: number }>();
  return Number(row?.c ?? 0);
}

export async function recordConnectStarted(db: D1Database, meta: { requestId: string; client: ConnectClient; framework: ConnectFramework | null; domainsCount: number }): Promise<void> {
  await db.prepare('INSERT INTO activation_events (id, user_id, project_id, event, meta_json, created_at) VALUES (?, NULL, NULL, ?, ?, ?)')
    .bind(crypto.randomUUID(), 'connect_started', JSON.stringify(meta), new Date().toISOString())
    .run();
}

export interface OwnedProject {
  id: string;
  name: string;
  domains: string | null;
  archived: boolean;
}

export async function findOwnedProject(db: D1Database, ownerId: string, projectId: string): Promise<OwnedProject | null> {
  const row = await db.prepare('SELECT id, name, domains, archived FROM projects WHERE id = ? AND owner_id = ?')
    .bind(projectId, ownerId)
    .first<{ id: string; name: string; domains: string | null; archived: number | null }>();
  return row ? { id: row.id, name: row.name, domains: row.domains, archived: Number(row.archived ?? 0) === 1 } : null;
}

export interface OwnedProjectSummary extends OwnedProject {
  createdAt: string;
}

export async function listOwnedProjects(db: D1Database, ownerId: string): Promise<OwnedProjectSummary[]> {
  const rows = await db.prepare('SELECT id, name, domains, archived, created_at FROM projects WHERE owner_id = ? ORDER BY created_at DESC, id')
    .bind(ownerId)
    .all<{ id: string; name: string; domains: string | null; archived: number | null; created_at: string }>();
  return rows.results.map((row) => ({ id: row.id, name: row.name, domains: row.domains, archived: Number(row.archived ?? 0) === 1, createdAt: row.created_at }));
}

export async function findLiveToken(db: D1Database, projectId: string, preferredTokenId: string | null): Promise<string | null> {
  const row = await db.prepare('SELECT token FROM app_tokens WHERE project_id = ? AND revoked_at IS NULL ORDER BY (id = ?) DESC, created_at, id LIMIT 1')
    .bind(projectId, preferredTokenId)
    .first<{ token: string }>();
  return row?.token ?? null;
}

export type ApproveProject = { kind: 'create'; name: string } | { kind: 'existing'; id: string; storedDomains: string };

export interface ApproveInput {
  requestId: string;
  ownerId: string;
  project: ApproveProject;
  domains: string[];
  approvedDomains: string[];
  projectLimit: number;
  approver: ConnectLocation;
  now: Date;
}

export type ApproveResult =
  | { ok: true; projectId: string; projectCreated: boolean }
  | { ok: false; reason: 'not_pending'; request: ConnectRequest | null }
  | { ok: false; reason: 'project_limit' | 'project_changed' | 'project_not_found' | 'owner_not_found' | 'invalid_domains' };

function domainsAreAcceptable(domains: string[], minimum: number, kept: readonly string[]): boolean {
  return domains.length >= minimum && domains.length <= DOMAIN_LIMIT && domains.every((host) => host !== '*' || kept.includes('*'));
}

function pendingAndLive(request: ConnectRequest | null, nowIso: string): request is ConnectRequest {
  return request !== null && request.status === 'pending' && request.expiresAt > nowIso;
}

export async function approveConnectRequest(db: D1Database, input: ApproveInput): Promise<ApproveResult> {
  const keptDomains = input.project.kind === 'existing' ? parseDomains(input.project.storedDomains) : [];
  if (!domainsAreAcceptable(input.domains, 1, keptDomains) || !domainsAreAcceptable(input.approvedDomains, 0, [])) return { ok: false, reason: 'invalid_domains' };
  const nowIso = input.now.toISOString();
  const graceIso = new Date(input.now.getTime() + CONNECT_APPROVAL_GRACE_SECONDS * 1000).toISOString();
  const domainsText = input.domains.join(', ');
  const approvedJson = JSON.stringify(input.approvedDomains);
  const tokenId = crypto.randomUUID();
  const publicToken = generateToken();
  const insertToken = (projectId: string, condition: string, conditionBinds: unknown[]) =>
    db.prepare(`INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) SELECT ?, ?, ?, 'Web application', 'passive', ? WHERE ${condition}`)
      .bind(tokenId, projectId, publicToken, nowIso, ...conditionBinds);

  if (input.project.kind === 'create') {
    const projectId = crypto.randomUUID();
    const results = await db.batch([
      db.prepare(
        `INSERT INTO projects (id, owner_id, name, created_at, domains)
         SELECT ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM user WHERE id = ?)
           AND (SELECT COUNT(*) FROM projects WHERE owner_id = ?) < ?
           AND EXISTS (SELECT 1 FROM connect_requests WHERE id = ? AND status = 'pending' AND expires_at > ?)`
      ).bind(projectId, input.ownerId, input.project.name, nowIso, domainsText, input.ownerId, input.ownerId, input.projectLimit, input.requestId, nowIso),
      insertToken(projectId, 'changes() = 1', []),
      db.prepare(
        `UPDATE connect_requests
            SET status = 'approved', owner_id = ?, project_id = ?, app_token_id = ?, project_created = 1,
                approved_domains_json = ?, approver_country = ?, approver_city = ?, decided_at = ?, expires_at = max(expires_at, ?)
          WHERE id = ? AND status = 'pending' AND expires_at > ?
            AND EXISTS (SELECT 1 FROM app_tokens WHERE id = ? AND project_id = ?)`
      ).bind(input.ownerId, projectId, tokenId, approvedJson, input.approver.country, input.approver.city, nowIso, graceIso, input.requestId, nowIso, tokenId, projectId)
    ]);
    if ((results[2].meta.changes ?? 0) === 1) return { ok: true, projectId, projectCreated: true };
    const request = await findById(db, input.requestId);
    if (!pendingAndLive(request, nowIso)) return { ok: false, reason: 'not_pending', request };
    const owner = await db.prepare('SELECT 1 AS present FROM user WHERE id = ?').bind(input.ownerId).first();
    if (!owner) return { ok: false, reason: 'owner_not_found' };
    return { ok: false, reason: 'project_limit' };
  }

  const projectId = input.project.id;
  const results = await db.batch([
    db.prepare(
      `UPDATE projects SET domains = ?
        WHERE id = ? AND owner_id = ? AND COALESCE(domains, '') = ?
          AND EXISTS (SELECT 1 FROM connect_requests WHERE id = ? AND status = 'pending' AND expires_at > ?)`
    ).bind(domainsText, projectId, input.ownerId, input.project.storedDomains, input.requestId, nowIso),
    insertToken(projectId, 'changes() = 1 AND NOT EXISTS (SELECT 1 FROM app_tokens WHERE project_id = ? AND revoked_at IS NULL)', [projectId]),
    db.prepare(
      `UPDATE connect_requests
          SET status = 'approved', owner_id = ?, project_id = ?,
              app_token_id = (SELECT id FROM app_tokens WHERE project_id = ? AND revoked_at IS NULL ORDER BY created_at, id LIMIT 1),
              project_created = 0, approved_domains_json = ?, approver_country = ?, approver_city = ?, decided_at = ?, expires_at = max(expires_at, ?)
        WHERE id = ? AND status = 'pending' AND expires_at > ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND owner_id = ? AND COALESCE(domains, '') = ?)
          AND EXISTS (SELECT 1 FROM app_tokens WHERE project_id = ? AND revoked_at IS NULL)`
    ).bind(input.ownerId, projectId, projectId, approvedJson, input.approver.country, input.approver.city, nowIso, graceIso, input.requestId, nowIso, projectId, input.ownerId, domainsText, projectId)
  ]);
  if ((results[2].meta.changes ?? 0) === 1) return { ok: true, projectId, projectCreated: false };
  const request = await findById(db, input.requestId);
  if (!pendingAndLive(request, nowIso)) return { ok: false, reason: 'not_pending', request };
  if (!(await findOwnedProject(db, input.ownerId, projectId))) return { ok: false, reason: 'project_not_found' };
  return { ok: false, reason: 'project_changed' };
}

export async function denyConnectRequest(db: D1Database, input: { requestId: string; ownerId: string; now: Date }): Promise<boolean> {
  const nowIso = input.now.toISOString();
  const result = await db.prepare("UPDATE connect_requests SET status = 'denied', owner_id = ?, decided_at = ? WHERE id = ? AND status = 'pending' AND expires_at > ?")
    .bind(input.ownerId, nowIso, input.requestId, nowIso)
    .run();
  return (result.meta.changes ?? 0) === 1;
}

export interface MintedConnectKey {
  id: string;
  key: string;
  prefix: string;
  name: string;
}

export async function consumeConnectRequest(
  db: D1Database,
  input: { requestId: string; keyName: string; consumer: ConnectLocation; now: Date }
): Promise<MintedConnectKey | null> {
  const nowIso = input.now.toISOString();
  const raw = generateKeyRaw('sk');
  const keyId = crypto.randomUUID();
  const prefix = raw.slice(3, 11);
  const results = await db.batch([
    db.prepare(
      `INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope, client)
       SELECT ?, owner_id, ?, ?, ?, 1, ?, 'triage', client FROM connect_requests
        WHERE id = ? AND status = 'approved' AND expires_at > ? AND owner_id IS NOT NULL AND project_id IS NOT NULL`
    ).bind(keyId, input.keyName, await hashKey(raw), prefix, nowIso, input.requestId, nowIso),
    db.prepare(
      `UPDATE connect_requests
          SET status = 'consumed', key_id = ?, consumed_at = ?, consumer_country = ?, consumer_city = ?
        WHERE id = ? AND status = 'approved' AND EXISTS (SELECT 1 FROM management_keys WHERE id = ?)`
    ).bind(keyId, nowIso, input.consumer.country, input.consumer.city, input.requestId, keyId)
  ]);
  return (results[1].meta.changes ?? 0) === 1 ? { id: keyId, key: raw, prefix, name: input.keyName } : null;
}

export async function cleanupConnectRequests(db: D1Database, now: Date): Promise<void> {
  await db.prepare("DELETE FROM connect_requests WHERE (status = 'pending' AND expires_at < ?) OR expires_at < ?")
    .bind(new Date(now.getTime() - PENDING_RETENTION_MS).toISOString(), new Date(now.getTime() - DECIDED_RETENTION_MS).toISOString())
    .run();
}
