import type { D1Database } from '@cloudflare/workers-types';

export async function recordAudit(
  db: D1Database,
  keyId: string | null,
  action: string,
  target: string,
  payload: Record<string, unknown>
): Promise<void> {
  await db.prepare(
    'INSERT INTO management_audit (id, key_id, action, target, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), keyId, action, target, JSON.stringify(payload), new Date().toISOString())
    .run();
}
