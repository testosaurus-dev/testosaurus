import type { D1Database } from '@cloudflare/workers-types';
import { generateKeyRaw, hashKey } from './management-keys';

export interface MintedBootstrapToken {
  id: string;
  key: string;
  expiresAt: string;
}

export const BOOTSTRAP_TTL_MS = 30 * 60 * 1000;
export const BOOTSTRAP_MAX_LIVE = 5;
export const BOOTSTRAP_CLEANUP_MS = 7 * 24 * 60 * 60 * 1000;

export async function cleanupExpiredBootstrapTokens(db: D1Database): Promise<void> {
  const cutoff = new Date(Date.now() - BOOTSTRAP_CLEANUP_MS).toISOString();
  const now = new Date().toISOString();
  await db.prepare('DELETE FROM bootstrap_tokens WHERE created_at < ? AND (used_at IS NOT NULL OR expires_at < ?)')
    .bind(cutoff, now)
    .run();
}

export async function createBootstrapToken(db: D1Database, ownerId: string, intent: string | null): Promise<MintedBootstrapToken> {
  const now = new Date().toISOString();
  const live = (await db.prepare(
    'SELECT id FROM bootstrap_tokens WHERE owner_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at ASC'
  )
    .bind(ownerId, now)
    .all()) as { results: Array<{ id: string }> };
  if (live.results.length >= BOOTSTRAP_MAX_LIVE) {
    const oldest = live.results[0];
    await db.prepare('UPDATE bootstrap_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .bind(now, oldest.id)
      .run();
  }
  const raw = generateKeyRaw('st');
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + BOOTSTRAP_TTL_MS).toISOString();
  const tokenHash = await hashKey(raw);
  await db.prepare(
    'INSERT INTO bootstrap_tokens (id, owner_id, token_hash, intent_json, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(id, ownerId, tokenHash, intent === null ? null : JSON.stringify(intent), now, expiresAt)
    .run();
  return { id, key: raw, expiresAt };
}

export async function resolveLiveBootstrapOwner(db: D1Database, raw: string): Promise<string | null> {
  const tokenHash = await hashKey(raw);
  const row = (await db.prepare(
    'SELECT owner_id FROM bootstrap_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'
  )
    .bind(tokenHash, new Date().toISOString())
    .first()) as { owner_id?: string } | null;
  return row?.owner_id ?? null;
}

function parseIntent(intentJson: string | null): string | null {
  if (intentJson === null) return null;
  try {
    const intent: unknown = JSON.parse(intentJson);
    return typeof intent === 'string' && intent !== '' ? intent : null;
  } catch {
    return null;
  }
}

export async function consumeBootstrapToken(db: D1Database, raw: string): Promise<{ id: string; ownerId: string; intent: string | null } | null> {
  const tokenHash = await hashKey(raw);
  const row = (await db.prepare(
    'SELECT id, owner_id, intent_json FROM bootstrap_tokens WHERE token_hash = ?'
  )
    .bind(tokenHash)
    .first()) as { id: string; owner_id: string; intent_json: string | null } | null;
  if (!row) return null;
  const res = await db.prepare(
    'UPDATE bootstrap_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?'
  )
    .bind(new Date().toISOString(), row.id, new Date().toISOString())
    .run();
  if ((res.meta?.changes ?? 0) !== 1) return null;
  return { id: row.id, ownerId: row.owner_id, intent: parseIntent(row.intent_json) };
}
