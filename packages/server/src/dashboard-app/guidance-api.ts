import { apiFetch } from './api';

export interface GuidanceAuthor {
  kind: 'user' | 'agent';
  id: string;
  label: string;
}

export interface GuidanceSnapshot {
  issueId: string;
  revision: number;
  body: string;
  author: GuidanceAuthor | null;
  createdAt: string | null;
}

export interface GuidanceHistoryEntry extends GuidanceSnapshot {
  merged: boolean;
}

export interface IssueGuidance {
  issueId: string;
  guidance: GuidanceSnapshot;
  history: GuidanceHistoryEntry[];
  nextCursor: string | null;
  roles: Array<{ slug: string; label: string }>;
  viewerId: string;
  workspaceId: string;
}

export interface IssueAgentPrompt {
  issueId: string;
  guidanceRevision: number;
  evidenceRevision: number;
  prompt: string;
  abbreviated: boolean;
}

export function fetchIssueGuidance(issueId: string, cursor?: string): Promise<IssueGuidance> {
  return apiFetch(`/api/issues/${encodeURIComponent(issueId)}/guidance`, { limit: '10', ...(cursor ? { cursor } : {}) });
}

export function saveIssueGuidance(issueId: string, body: string, expectedGuidanceRevision: number): Promise<IssueGuidance> {
  return apiFetch(`/api/issues/${encodeURIComponent(issueId)}/guidance`, undefined, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body, expectedGuidanceRevision }) });
}

export function fetchIssueAgentPrompt(issueId: string, expectedGuidanceRevision: number, roleSlug?: string): Promise<IssueAgentPrompt> {
  return apiFetch(`/api/issues/${encodeURIComponent(issueId)}/agent-prompt`, undefined, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(roleSlug ? { roleSlug } : {}), expectedGuidanceRevision, expectedGuidanceIssueId: issueId }) });
}
