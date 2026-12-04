import type { Env } from './types';

export interface DashboardFeedbackWidget {
  apiKey: string;
}

export function dashboardFeedbackProjectId(env: Pick<Env, 'DASHBOARD_FEEDBACK_PROJECT_ID'>): string | null {
  const id = env.DASHBOARD_FEEDBACK_PROJECT_ID?.trim();
  return id ? id : null;
}

export async function siteFeedbackKey(env: Pick<Env, 'DB' | 'DASHBOARD_FEEDBACK_PROJECT_ID'>): Promise<string | null> {
  const projectId = dashboardFeedbackProjectId(env);
  if (!projectId) return null;
  const row = await env.DB.prepare(
    "SELECT token FROM app_tokens WHERE project_id = ? AND revoked_at IS NULL AND mode = 'passive' ORDER BY created_at ASC, id ASC LIMIT 1"
  )
    .bind(projectId)
    .first<{ token: string }>();
  return row ? row.token : null;
}

export async function dashboardFeedbackWidget(env: Pick<Env, 'DB' | 'DASHBOARD_FEEDBACK_PROJECT_ID'>): Promise<DashboardFeedbackWidget | null> {
  const apiKey = await siteFeedbackKey(env);
  return apiKey === null ? null : { apiKey };
}

export function refusesCaptures(env: Pick<Env, 'DASHBOARD_FEEDBACK_PROJECT_ID'>, projectId: string): boolean {
  return dashboardFeedbackProjectId(env) === projectId;
}
