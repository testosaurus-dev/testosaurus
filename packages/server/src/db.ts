import type { ContextSnapshot, DistilledReport } from '@testosaurus/shared';
import type { Env } from './types';

export interface NewSubmission {
  id: string;
  project: string;
  clientKey: string;
  raw: string;
  context: ContextSnapshot;
  distilled?: DistilledReport | null;
}

export async function insertSubmission(env: Env, sub: NewSubmission): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      sub.id,
      sub.project,
      sub.clientKey,
      sub.raw,
      JSON.stringify(sub.context),
      sub.distilled ? JSON.stringify(sub.distilled) : null,
      'pending',
      new Date().toISOString()
    )
    .run();
}

export async function updateDistilled(env: Env, id: string, distilled: DistilledReport | null): Promise<void> {
  await env.DB.prepare("UPDATE submissions SET distilled = ?, distill_state = 'done', distill_error = NULL WHERE id = ?")
    .bind(distilled ? JSON.stringify(distilled) : null, id)
    .run();
}

export async function markDistillFailed(env: Env, id: string, error: string): Promise<boolean> {
  const res = await env.DB.prepare(
    "UPDATE submissions SET distill_state = 'failed', distill_error = ? WHERE id = ? AND distill_state != 'failed'"
  )
    .bind(error, id)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}
