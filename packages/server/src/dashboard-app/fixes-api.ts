import { apiFetch } from './api';
import type { ConnectClient } from './connect-state';

export interface FixTestResult {
  command: string;
  passed: boolean;
  note?: string;
}

export interface IssueFix {
  id: string;
  issueId: string;
  state: 'proposed' | 'shipped';
  summary: string;
  prUrl: string | null;
  commit: string | null;
  tests: FixTestResult[];
  keyId: string | null;
  keyName: string | null;
  keyClient?: ConnectClient | null;
  userId: string | null;
  userName: string | null;
  createdAt: string;
}

export function fetchIssueFixes(issueId: string): Promise<{ fixes: IssueFix[]; total: number }> {
  return apiFetch(`/api/issues/${encodeURIComponent(issueId)}/fixes`);
}

export interface RecentFix {
  id: string;
  issueId: string;
  submissionId: string | null;
  title: string | null;
  state: 'proposed' | 'shipped';
  agent: string | null;
  client?: ConnectClient | null;
  createdAt: string;
}

export function fetchRecentFixes(params: { project?: string | null; limit?: number }): Promise<{ items: RecentFix[] }> {
  return apiFetch('/api/fixes/recent', { ...(params.project ? { project: params.project } : {}), ...(params.limit ? { limit: String(params.limit) } : {}) });
}

export interface ShipFixRequest {
  resolve?: boolean;
  expectedRevision?: number;
}

export interface ShipFixResult {
  fix: IssueFix;
  issue?: { id: string; status: string; revision: number };
}

export function markFixShipped(issueId: string, request: ShipFixRequest): Promise<ShipFixResult> {
  return apiFetch(`/api/issues/${encodeURIComponent(issueId)}/fixes`, undefined, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
}
