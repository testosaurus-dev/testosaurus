import { buildIssueActions } from './console-issue-actions';
import { buildPaneProvider } from './console-issue-pane';
import { mountPage } from './console-issue-page';
import type { ConsoleTarget } from './console-routes';
import type { ConsoleToastHandle, ConsoleToastOptions, ConsoleToastTone } from './console-screen';
import type { PaneProvider } from './split-pane';
import type { ListItem } from './submissions-api';
import type { AgentConnectionState } from './ui';

export type IssueChangeKind = 'status' | 'fix' | 'raised' | 'deleted' | 'grouping' | 'analysis' | 'notes';

export interface IssueChange {
  submissionId: string;
  issueId: string | null;
  kind: IssueChangeKind;
}

export interface IssueRef {
  submissionId: string;
  issueId: string | null;
  revision: number | null;
  status: string;
  fixState: 'proposed' | 'shipped' | null;
  prUrl?: string | null;
  loadFailed?: boolean;
}

export interface IssueDetailHost {
  projectId(): string | null;
  appName(): string | null;
  isMember(): boolean;
  agent(): AgentConnectionState | null;
  onAuthError(): void;
  toast(message: string, tone?: ConsoleToastTone, options?: ConsoleToastOptions): ConsoleToastHandle;
  href(target: ConsoleTarget): string;
  go(target: ConsoleTarget): void;
  issueHref(submissionId: string): string;
  openKeySheet(opener: HTMLElement | null): void;
  onChanged(change: IssueChange): void;
}

export interface IssueActions {
  resolve(ref: IssueRef): Promise<boolean>;
  reopen(ref: IssueRef): Promise<boolean>;
  dismiss(ref: IssueRef): Promise<boolean>;
  copyPrompt(ref: IssueRef): Promise<boolean>;
  markShipped(ref: IssueRef): Promise<boolean>;
  openPullRequest(ref: IssueRef): Promise<boolean>;
  sendToTracker(ref: IssueRef, kind?: 'github' | 'linear'): Promise<boolean>;
  copyLink(ref: IssueRef): Promise<boolean>;
}

export interface IssueNav {
  position(): { index: number; total: number } | null;
  sortLabel(): string;
  move(step: 1 | -1): void;
  close(): void;
}

export interface IssueView {
  ref(): IssueRef | null;
  displayId(): string;
  title(): string | null;
  reload(): void;
  focusHeading(): void;
  destroy(): void;
}

export interface IssuePaneOptions {
  labelOf(submissionId: string): string;
  onView(view: IssueView | null): void;
  openFullPage(submissionId: string): void;
  close(): void;
}

export type IssuePageLayout = 'page' | 'phone';

export interface IssuePageOptions {
  layout: IssuePageLayout;
  label: string;
  signal: AbortSignal;
}

export function refOfRow(row: ListItem): IssueRef {
  return {
    submissionId: row.id,
    issueId: row.issue_id ?? null,
    revision: row.issue_revision ?? null,
    status: row.status,
    fixState: row.fix_state ?? null
  };
}

export function createIssueActions(host: IssueDetailHost): IssueActions {
  return buildIssueActions(host);
}

export function issuePaneProvider(host: IssueDetailHost, actions: IssueActions, options: IssuePaneOptions): PaneProvider {
  return buildPaneProvider(host, actions, options);
}

export function mountIssuePage(target: HTMLElement, submissionId: string, host: IssueDetailHost, actions: IssueActions, nav: IssueNav, options: IssuePageOptions): IssueView {
  return mountPage(target, submissionId, host, actions, nav, options);
}
