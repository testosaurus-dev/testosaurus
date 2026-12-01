import { apiFetch } from './http';

export interface AppToken {
  id: string;
  name: string;
  mode: 'passive' | 'active';
  token: string;
  created_at: string;
  revoked_at: string | null;
  submissionCount: number;
  lastUsedAt: string | null;
}

export type ManagementKeyScope = 'full' | 'readonly' | 'triage';

export interface ManagementKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  readonly?: boolean;
  scope?: ManagementKeyScope;
  client?: 'claude-code' | 'codex' | 'cursor' | 'other' | null;
}

export interface MintedManagementKey {
  id: string;
  name: string;
  key: string;
  prefix: string;
  createdAt: string;
  readonly?: boolean;
  scope?: ManagementKeyScope;
}

export interface MintedBootstrapToken {
  token: string;
  expiresAt: string;
}

export function createToken(projectId: string, name?: string): Promise<{ id: string; name: string; mode: string; token: string }> {
  return apiFetch('/api/projects/' + projectId + '/tokens', undefined, {
    method: 'POST',
    body: JSON.stringify({ name: name ?? '' })
  });
}

export function renameToken(id: string, name: string): Promise<{ id: string; name: string; mode: string }> {
  return apiFetch(`/api/tokens/${id}`, undefined, { method: 'PATCH', body: JSON.stringify({ name }) });
}

export function setTokenMode(id: string, mode: 'passive' | 'active'): Promise<{ id: string; name: string; mode: string }> {
  return apiFetch(`/api/tokens/${id}`, undefined, { method: 'PATCH', body: JSON.stringify({ mode }) });
}

export function listTokens(projectId: string): Promise<{ items: AppToken[] }> {
  return apiFetch(`/api/projects/${projectId}/tokens`);
}

export function deleteToken(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/tokens/${id}`, undefined, { method: 'DELETE' });
}

export function fetchManagementKeys(): Promise<{ items: ManagementKey[] }> {
  return apiFetch('/api/management/keys');
}

export function mintManagementKey(name: string, scope: ManagementKeyScope = 'full'): Promise<MintedManagementKey> {
  return apiFetch('/api/management/keys', undefined, {
    method: 'POST',
    body: JSON.stringify({ name, scope })
  });
}

export function revokeManagementKey(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/management/keys/${id}`, undefined, { method: 'DELETE' });
}

export function mintBootstrapToken(intent: string | null): Promise<MintedBootstrapToken> {
  return apiFetch('/api/management/bootstrap', undefined, {
    method: 'POST',
    body: JSON.stringify({ intent })
  });
}
