import { apiFetch, apiUrl, AuthError, readApiError } from './http';

export interface ListItem {
  id: string;
  project: string;
  category: string | null;
  severity: string | null;
  title: string | null;
  raw_preview: string;
  url: string | null;
  has_screenshot: boolean;
  has_replay: boolean;
  status: string;
  distill_state?: string;
  raised_ref: string | null;
  created_at: string;
  console_issue: boolean;
  fix_state?: 'proposed' | 'shipped' | null;
  issue_id?: string | null;
  issue_revision?: number | null;
  report_count?: number;
  fix_agent?: string | null;
  fix_checks?: FixChecks | null;
  fix_client?: 'claude-code' | 'codex' | 'cursor' | 'other' | null;
  new_reports?: number;
}

export interface FixChecks {
  failed: number;
  total: number;
}

export interface ListStats {
  total: number;
  byCategory: Record<string, number>;
  bySeverity: Record<string, number>;
  byProject: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface ListResponse {
  items: ListItem[];
  ids: string[];
  total: number;
  page: number;
  perPage: number;
  stats: ListStats;
}

export interface IssueListItem extends ListItem {
  issue_id: string | null;
  issue_revision: number | null;
  report_count: number;
  analysis_outdated: boolean;
}

export interface IssueListResponse {
  items: IssueListItem[];
  ids: string[];
  total: number;
  reportTotal: number;
  page: number;
  perPage: number;
  stats: ListStats;
}

export interface DistilledReport {
  title: string;
  category: string;
  severity: string;
  summary: string;
  suggested_cause?: string;
  steps: string[];
  provider?: string;
}

export interface SubmissionContext {
  url: string;
  title: string;
  userAgent: string;
  viewport: { width: number; height: number };
  language: string;
  console: Array<{ level: string; text: string; time: string }>;
  screenshotRef?: string;
  replayRef?: string;
  screenshotStatus?: 'ok' | 'capture_failed' | 'too_large' | 'upload_failed';
}

export interface Issue {
  id: string;
  projectId: string;
  representativeSubmissionId: string | null;
  distilled: DistilledReport | null;
  distillState: string;
  distillError: string | null;
  status: string;
  revision: number;
  evidenceRevision: number;
  analyzedEvidenceRevision: number | null;
  analysisOutdated: boolean;
  createdAt: string;
  lastSeenAt: string;
  reportCount: number;
}

export interface IssueOccurrence {
  id: string;
  raw: string;
  context: SubmissionContext;
  createdAt: string;
  groupingReason: string | null;
  groupingLocked: boolean;
  possibleIssueId: string | null;
  raisedRef: string | null;
}

export type IssueLinkProvider = 'github' | 'linear';

export interface IssueLink {
  issueId: string;
  provider: IssueLinkProvider;
  destination: string;
  state: string;
  url: string | null;
  error: string | null;
}

export interface IssueDetail {
  issue: Issue;
  occurrences: IssueOccurrence[];
  nextCursor: string | null;
  links: IssueLink[];
}

export interface IssueChangeResult {
  issue: Issue;
  queued?: boolean;
}

export interface SubmissionUpdateResult {
  ok?: boolean;
  issue?: Issue;
  queued?: boolean;
}

export interface IssueSplitResult {
  source: Issue;
  created: Issue;
  sourceQueued: boolean;
  createdQueued: boolean;
  queued: boolean;
}

export interface Submission {
  id: string;
  project: string;
  projectId: string;
  client_key: string;
  raw: string;
  context: SubmissionContext;
  distilled: DistilledReport | null;
  distill_state?: string;
  distill_error?: string | null;
  status: string;
  raised_ref: string | null;
  created_at: string;
  issue: Issue | null;
  groupingReason: string | null;
  groupingLocked: boolean;
  possibleIssueId: string | null;
}

export interface Insights {
  trend: { days: number; series: Array<{ date: string; count: number }> };
  urls: Array<{ url: string; count: number }>;
  failures: Array<{ id: string; project: string; error: string | null; created_at: string }>;
  consoleIssues: number;
  undistilled: number;
  total: number;
  projects: Array<{ id: string; name: string; total: number; open: number; last7: Array<{ date: string; count: number }>; categories: Record<string, number> }>;
  recurring: Array<{ id: string; issue_id: string; title: string; count: number; latest_at: string }>;
  byCategory: Record<string, number>;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
}

export function fetchSubmissions(params: Record<string, string>): Promise<ListResponse> {
  return apiFetch<ListResponse>('/api/submissions', params);
}

export function fetchIssues(params: Record<string, string>, signal?: AbortSignal): Promise<IssueListResponse> {
  return apiFetch<IssueListResponse>('/api/issues', params, signal ? { signal } : undefined);
}

export function fetchIssue(id: string, cursor?: string): Promise<IssueDetail> {
  return apiFetch<IssueDetail>(`/api/issues/${encodeURIComponent(id)}`, cursor ? { cursor } : undefined);
}

export function mergeIssue(id: string, targetIssueId: string, expectedRevision: number, expectedTargetRevision: number): Promise<IssueChangeResult> {
  return apiFetch(`/api/issues/${encodeURIComponent(id)}/merge`, undefined, { method: 'POST', body: JSON.stringify({ targetIssueId, expectedRevision, expectedTargetRevision }) });
}

export function splitIssue(id: string, submissionIds: string[], expectedRevision: number): Promise<IssueSplitResult> {
  return apiFetch(`/api/issues/${encodeURIComponent(id)}/split`, undefined, { method: 'POST', body: JSON.stringify({ submissionIds, expectedRevision }) });
}

export function reconcileIssueLink(id: string, provider: IssueLinkProvider, destination: string, url: string): Promise<{ ok: boolean; url: string }> {
  return apiFetch(`/api/issues/${encodeURIComponent(id)}/links/reconcile`, undefined, { method: 'POST', body: JSON.stringify({ provider, destination, url }) });
}

export function discardIssueLink(id: string, provider: IssueLinkProvider, destination: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/issues/${encodeURIComponent(id)}/links/discard`, undefined, { method: 'POST', body: JSON.stringify({ provider, destination }) });
}

export function fetchSubmission(id: string): Promise<Submission> {
  return apiFetch<Submission>(`/api/submissions/${id}`);
}

export function screenshotUrl(id: string): string {
  return `/api/screenshot/${id}`;
}

export function fetchReplay(id: string): Promise<unknown[]> {
  return apiFetch<unknown[]>(`/api/replay/${id}`);
}

export function reDistill(id: string, expectedRevision?: number): Promise<SubmissionUpdateResult> {
  return apiFetch(`/api/submissions/${id}/re-distill`, undefined, { method: 'POST', body: JSON.stringify({ expectedRevision }) });
}

export function setSubmissionStatus(id: string, status: string, ref?: string, expectedRevision?: number): Promise<SubmissionUpdateResult> {
  return apiFetch(`/api/submissions/${id}/status`, undefined, { method: 'PATCH', body: JSON.stringify({ status, ref, expectedRevision }) });
}

export function deleteSubmission(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/submissions/${id}`, undefined, { method: 'DELETE' });
}

export async function exportSubmissions(params?: Record<string, string>): Promise<Blob> {
  const res = await fetch(apiUrl('/api/export', params), { credentials: 'same-origin' });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) throw await readApiError(res);
  return res.blob();
}

export function fetchInsights(days: number, project?: string): Promise<Insights> {
  return apiFetch('/api/insights', { days: String(days), ...(project ? { project } : {}) });
}
