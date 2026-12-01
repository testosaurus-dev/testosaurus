import type { IssueRef } from './console-issue-detail';
import type { IssueDetail, Submission } from './submissions-api';
import type { GuidanceController } from './views-guidance';

export { mountEvidence } from './console-issue-evidence';
export { moreMenuItems } from './console-issue-more';
export { readPromptStyle } from './console-issue-more-style';
export { mountReports } from './console-issue-reports';

export interface IssueData {
  submission: Submission;
  detail: IssueDetail | null;
}

export interface EvidenceOptions {
  data: IssueData;
  root: ShadowRoot;
  signal: AbortSignal;
  onAuthError(): void;
}

export interface IssueEvidence {
  element: HTMLElement;
  showReport(reportId: string): void;
  update(data: IssueData): void;
}

export interface ReportsOptions {
  detail: IssueDetail;
  signal: AbortSignal;
  onShowEvidence(reportId: string): void;
  onAuthError(): void;
}

export interface IssueReports {
  element: HTMLElement;
  update(detail: IssueDetail): void;
}

export interface MoreMenuState {
  ref: IssueRef;
  data: IssueData;
  trackers: { github: boolean; linear: boolean };
  codingWorkflow: boolean;
  roles: ReadonlyArray<{ slug: string; label: string }>;
  guidance: GuidanceController | null;
  analysisRunning: boolean;
  signal: AbortSignal;
}
