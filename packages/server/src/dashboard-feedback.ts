import type { Env } from './types';

export interface DashboardFeedbackWidget {
  apiKey: string;
}

export function dashboardFeedbackProjectId(env: Pick<Env, 'DASHBOARD_FEEDBACK_PROJECT_ID'>): string | null {
  const id = env.DASHBOARD_FEEDBACK_PROJECT_ID?.trim();
  return id ? id : null;
}

export async function dashboardFeedbackWidget(env: Pick<Env, 'DB' | 'DASHBOARD_FEEDBACK_PROJECT_ID'>, userId: string): Promise<DashboardFeedbackWidget | null> {
  const projectId = dashboardFeedbackProjectId(env);
  if (!projectId) return null;
  const row = await env.DB.prepare(
    "SELECT t.token FROM app_tokens t JOIN projects p ON p.id = t.project_id WHERE t.project_id = ? AND p.owner_id = ? AND t.revoked_at IS NULL AND t.mode = 'passive' ORDER BY t.created_at ASC, t.id ASC LIMIT 1"
  )
    .bind(projectId, userId)
    .first<{ token: string }>();
  return row ? { apiKey: row.token } : null;
}

export function refusesCaptures(env: Pick<Env, 'DASHBOARD_FEEDBACK_PROJECT_ID'>, projectId: string): boolean {
  return dashboardFeedbackProjectId(env) === projectId;
}
