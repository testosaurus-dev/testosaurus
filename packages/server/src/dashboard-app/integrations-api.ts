import { apiFetch } from './http';

export interface GithubIntegration {
  maskedToken: string;
  scopes: string[];
}

export interface LinearIntegration {
  maskedToken: string;
  teamId: string;
}

export interface IntegrationsState {
  configured: 'github' | 'linear' | null;
  github: GithubIntegration | null;
  linear: LinearIntegration | null;
}

export function fetchIntegrations(): Promise<IntegrationsState> {
  return apiFetch('/api/integrations');
}

export function removeGithubIntegration(): Promise<{ ok: boolean }> {
  return apiFetch('/api/integrations/github', undefined, { method: 'DELETE' });
}

export function deleteLinearIntegration(): Promise<{ ok: boolean }> {
  return apiFetch('/api/integrations/linear', undefined, { method: 'DELETE' });
}

export function fetchLinearTeams(): Promise<{ teams: Array<{ id: string; name: string }> }> {
  return apiFetch('/api/integrations/linear/teams');
}

export function setLinearTeam(teamId: string): Promise<{ ok: boolean }> {
  return apiFetch('/api/integrations/linear/team', undefined, { method: 'PUT', body: JSON.stringify({ teamId }) });
}

export function raiseSubmission(submissionId: string, kind: 'github' | 'linear' = 'github'): Promise<{ ok: boolean; url: string; status: string }> {
  return apiFetch('/api/integrations/raise', undefined, { method: 'POST', body: JSON.stringify({ submissionId, kind }) });
}

export interface MergeCheckFailure {
  repo: string;
  error: 'github 403' | 'github 404';
  fixes: number;
  lastCheckedAt: string | null;
}

export function fetchProjectGithub(id: string): Promise<{ repo: string; labels: string[]; mergeCheck: MergeCheckFailure | null }> {
  return apiFetch(`/api/projects/${id}/github`);
}

export function saveProjectGithub(id: string, repo: string, labels: string, confirmPublic = false): Promise<{ ok: boolean; warning?: string }> {
  return apiFetch(`/api/projects/${id}/github`, undefined, {
    method: 'PUT',
    body: JSON.stringify({ repo, labels: labels.split(',').map((l) => l.trim()).filter(Boolean), ...(confirmPublic ? { confirmPublic: true } : {}) })
  });
}

export function removeProjectGithub(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}/github`, undefined, { method: 'DELETE' });
}

export function fetchProjectLinear(id: string): Promise<{ teamId: string }> {
  return apiFetch(`/api/projects/${id}/linear`);
}

export function updateProjectLinear(id: string, teamId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}/linear`, undefined, { method: 'PUT', body: JSON.stringify({ teamId }) });
}

export function removeProjectLinear(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/projects/${id}/linear`, undefined, { method: 'DELETE' });
}
