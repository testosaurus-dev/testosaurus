import { apiFetch } from './http';

export interface IssueReporter {
  id: string;
  maskedEmail: string;
  reportedAt: string;
  status: 'active' | 'stopped';
  fixedNoticeSentAt: string | null;
}

export interface ReporterMessage {
  batchId: string;
  kind: 'ack' | 'reply' | 'fixed';
  sentAt: string;
  sentBy: string | null;
  body: string | null;
  recipients: number;
}

export interface IssueReporters {
  reporters: IssueReporter[];
  messages: ReporterMessage[];
  replyTo: string | null;
  repliesLeftToday: number | null;
}

export interface ReporterReplyResult {
  sent: number;
  skipped: number;
}

export async function fetchIssueReporters(issueId: string, signal?: AbortSignal): Promise<IssueReporters> {
  const body = await apiFetch<Partial<IssueReporters>>(`/api/issues/${encodeURIComponent(issueId)}/reporters`, undefined, { signal });
  return {
    reporters: Array.isArray(body.reporters) ? body.reporters : [],
    messages: Array.isArray(body.messages) ? body.messages : [],
    replyTo: typeof body.replyTo === 'string' ? body.replyTo : null,
    repliesLeftToday: typeof body.repliesLeftToday === 'number' ? body.repliesLeftToday : null
  };
}

export function sendReporterReply(issueId: string, body: string): Promise<ReporterReplyResult> {
  return apiFetch(`/api/issues/${encodeURIComponent(issueId)}/reporter-replies`, undefined, { method: 'POST', body: JSON.stringify({ body }) });
}
