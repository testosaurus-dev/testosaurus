import { randomBytes } from 'node:crypto';
import type { D1Database } from '@cloudflare/workers-types';
import type { ConnectClient } from '../connect-codes';

export type ManagementKeyScope = 'full' | 'readonly' | 'triage';

export interface ManagementKeyInfo {
  id: string;
  ownerId: string;
  readonly: boolean;
  triage?: true;
}

export interface ManagementKeyRow {
  id: string;
  ownerId: string;
  name: string;
  prefix: string;
  readonly: boolean;
  scope: ManagementKeyScope;
  client: ConnectClient | null;
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

export interface MintedManagementKey {
  id: string;
  name: string;
  key: string;
  prefix: string;
  readonly: boolean;
  scope: ManagementKeyScope;
  createdAt: string;
}

const EFFECTIVE_SCOPE = "CASE WHEN readonly = 1 THEN (CASE WHEN scope = 'triage' THEN 'triage' ELSE 'readonly' END) ELSE 'full' END";

export function generateKeyRaw(prefix: string): string {
  return prefix + '_' + randomBytes(24).toString('hex');
}

export async function hashKey(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createManagementKey(db: D1Database, ownerId: string, name: string, readonlyRequested = false, triage = false): Promise<MintedManagementKey> {
  const scope: ManagementKeyScope = triage ? 'triage' : readonlyRequested ? 'readonly' : 'full';
  const readonly = scope !== 'full';
  const raw = generateKeyRaw('sk');
  const id = crypto.randomUUID();
  const prefix = raw.slice(3, 11);
  const createdAt = new Date().toISOString();
  const keyHash = await hashKey(raw);
  await db.prepare(
    'INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(id, ownerId, name, keyHash, prefix, readonly ? 1 : 0, createdAt, scope)
    .run();
  return { id, name, key: raw, prefix, readonly, scope, createdAt };
}

export async function listManagementKeys(db: D1Database, ownerId: string): Promise<ManagementKeyRow[]> {
  const res = await db.prepare(
    `SELECT id, owner_id, name, prefix, readonly, ${EFFECTIVE_SCOPE} AS scope, client, created_at, revoked_at, last_used_at FROM management_keys WHERE owner_id = ? ORDER BY created_at DESC`
  )
    .bind(ownerId)
    .all();
  return (res.results as Array<{
    id: string;
    owner_id: string;
    name: string;
    prefix: string;
    readonly: number;
    scope: ManagementKeyScope;
    client: ConnectClient | null;
    created_at: string;
    revoked_at: string | null;
    last_used_at: string | null;
  }>).map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    prefix: row.prefix,
    readonly: Number(row.readonly ?? 0) === 1,
    scope: row.scope,
    client: row.client ?? null,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at
  }));
}

export async function revokeManagementKey(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const res = await db.prepare(
    'UPDATE management_keys SET revoked_at = ? WHERE id = ? AND owner_id = ? AND revoked_at IS NULL'
  )
    .bind(new Date().toISOString(), id, ownerId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function resolveManagementKey(db: D1Database, raw: string): Promise<ManagementKeyInfo | null> {
  const keyHash = await hashKey(raw);
  const row = (await db.prepare(
    `SELECT id, owner_id, readonly, ${EFFECTIVE_SCOPE} AS scope FROM management_keys WHERE key_hash = ? AND revoked_at IS NULL`
  )
    .bind(keyHash)
    .first()) as { id: string; owner_id: string; readonly: number; scope: ManagementKeyScope } | null;
  return row ? { id: row.id, ownerId: row.owner_id, readonly: Number(row.readonly ?? 0) === 1, triage: row.scope === 'triage' ? true : undefined } : null;
}

export async function updateManagementKeyLastUsed(db: D1Database, id: string): Promise<void> {
  await db.prepare('UPDATE management_keys SET last_used_at = ? WHERE id = ?')
    .bind(new Date().toISOString(), id)
    .run();
}
