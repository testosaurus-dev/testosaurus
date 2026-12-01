import type { SubmissionStatus } from './submission-status';

export type IssueAnalysisState = 'pending' | 'processing' | 'done' | 'failed' | 'skipped';

export type IssueLinkProvider = 'github' | 'linear';

export type IssueLinkState = 'creating' | 'created' | 'uncertain' | 'failed';

export interface IssueGroupRow {
  id: string;
  project_id: string;
  representative_submission_id: string | null;
  distilled: string | null;
  distill_state: IssueAnalysisState;
  distill_error: string | null;
  status: SubmissionStatus;
  revision: number;
  evidence_revision: number;
  analyzed_evidence_revision: number;
  queued_evidence_revision: number;
  created_at: string;
  last_seen_at: string;
  merged_into_id: string | null;
}

export interface IssueGroup extends IssueGroupRow {
  report_count: number;
}

export interface IssueOccurrence {
  id: string;
  project: string;
  issue_id: string | null;
  raw: string;
  context: string;
  created_at: string;
  grouping_locked: number;
  grouping_reason: string | null;
  grouping_fingerprint: string | null;
  possible_issue_id: string | null;
  raised_ref: string | null;
}

export interface IssueOccurrenceCursor {
  createdAt: string;
  id: string;
}

export interface IssueLease {
  projectId: string;
  token: string;
  expiresAt: number;
}

export interface IssueSqlCondition {
  sql: string;
  values: unknown[];
}

export interface IssueLink {
  issueId: string;
  provider: IssueLinkProvider;
  destination: string;
  state: IssueLinkState;
  url: string | null;
  error: string | null;
}
