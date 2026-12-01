import type { D1Database } from '@cloudflare/workers-types';

export interface ActivationEventInput {
  userId: string;
  projectId?: string | null;
  event: string;
  meta?: Record<string, unknown>;
}

export async function recordActivationEvent(db: D1Database, input: ActivationEventInput): Promise<void> {
  await db.prepare(
    'INSERT INTO activation_events (id, user_id, project_id, event, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(
      crypto.randomUUID(),
      input.userId,
      input.projectId ?? null,
      input.event,
      JSON.stringify(input.meta ?? {}),
      new Date().toISOString()
    )
    .run();
}

export async function recordActivationOnce(db: D1Database, input: ActivationEventInput): Promise<boolean> {
  const res = await db.prepare(
    'INSERT OR IGNORE INTO activation_events (id, user_id, project_id, event, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(
      crypto.randomUUID(),
      input.userId,
      input.projectId ?? null,
      input.event,
      JSON.stringify(input.meta ?? {}),
      new Date().toISOString()
    )
    .run();
  return (res.meta?.changes ?? 0) === 1;
}
