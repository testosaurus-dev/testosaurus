import type { ConnectRequestSummary } from './connect-api';
import type { ConnectClient } from './connect-state';
import type { FirstReportFacts } from './console-setup-flow';
import { issueTitle } from './console-issue-model';
import type { Project } from './projects-api';
import type { IssueListItem } from './submissions-api';

export interface ApprovedRequest {
  id: string;
  client: ConnectClient;
  appId: string | null;
  appName: string | null;
  decidedAt: string | null;
}

export interface RequestProblem {
  kind: 'denied' | 'expired';
  id: string;
  at: string | null;
}

export interface KeyCollected {
  at: string | null;
}

export interface RequestProgress {
  known: ReadonlySet<string>;
  approved: ApprovedRequest | null;
  collected: KeyCollected | null;
  problem: RequestProblem | null;
}

export type RequestChange =
  | { kind: 'approved'; approved: ApprovedRequest }
  | { kind: 'collected'; approved: ApprovedRequest; collected: KeyCollected }
  | { kind: 'problem'; problem: RequestProblem };

export interface Advanced {
  progress: RequestProgress;
  changes: RequestChange[];
}

export interface WidgetSeen {
  host: string;
  at: string | null;
}

export interface FoundReport {
  facts: FirstReportFacts;
  createdAt: string;
  label: string;
}

const CHECKLIST_TITLE_MAX = 60;

export function startProgress(known: Iterable<string>): RequestProgress {
  return { known: new Set(known), approved: null, collected: null, problem: null };
}

function newestDecidedFirst(a: ConnectRequestSummary, b: ConnectRequestSummary): number {
  return (b.decidedAt ?? '').localeCompare(a.decidedAt ?? '');
}

function approvedOf(item: ConnectRequestSummary): ApprovedRequest {
  return { id: item.id, client: item.client, appId: item.project?.id ?? null, appName: item.project?.name ?? null, decidedAt: item.decidedAt };
}

export function advanceRequests(progress: RequestProgress, items: ReadonlyArray<ConnectRequestSummary>): Advanced {
  const ordered = [...items].sort(newestDecidedFirst);
  const changes: RequestChange[] = [];
  let { approved, collected, problem } = progress;

  if (approved) {
    const mine = ordered.find((item) => item.id === approved?.id);
    if (mine && !collected) {
      if (mine.status === 'consumed') {
        collected = { at: mine.consumedAt };
        changes.push({ kind: 'collected', approved, collected });
      } else if (mine.status === 'expired') {
        problem = { kind: 'expired', id: mine.id, at: null };
        approved = null;
        changes.push({ kind: 'problem', problem });
      }
    }
  } else {
    const fresh = ordered.filter((item) => !progress.known.has(item.id));
    const found = fresh.find((item) => item.status === 'approved' || item.status === 'consumed');
    if (found) {
      approved = approvedOf(found);
      problem = null;
      changes.push({ kind: 'approved', approved });
      if (found.status === 'consumed') {
        collected = { at: found.consumedAt };
        changes.push({ kind: 'collected', approved, collected });
      }
    } else {
      const refused = fresh.find((item) => item.status === 'denied' || item.status === 'expired');
      if (refused && refused.id !== problem?.id) {
        problem = { kind: refused.status === 'denied' ? 'denied' : 'expired', id: refused.id, at: refused.status === 'denied' ? refused.decidedAt : null };
        changes.push({ kind: 'problem', problem });
      }
    }
  }
  return { progress: { known: progress.known, approved, collected, problem }, changes };
}

export function ellipsize(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

export function widgetSeenOf(project: Project): WidgetSeen | null {
  const host = project.widget_first_seen_host;
  return host ? { host, at: project.widget_first_seen_at ?? null } : null;
}

export function reportOf(item: IssueListItem): FoundReport {
  const analysed = item.distill_state === 'done';
  const title = analysed && item.title ? issueTitle(item) : null;
  const severity = analysed ? item.severity : null;
  const facts: FirstReportFacts = {
    submissionId: item.id,
    issueId: item.issue_id,
    title,
    severity,
    category: analysed ? item.category : null
  };
  const label = ['first report in', severity, title === null ? null : ellipsize(title, CHECKLIST_TITLE_MAX)].filter((part): part is string => Boolean(part)).join(' · ');
  return { facts, createdAt: item.created_at, label };
}

export function reportTerminalText(facts: FirstReportFacts): string {
  return [`report ${facts.submissionId.slice(0, 8)}`, facts.severity, facts.title === null ? null : ellipsize(facts.title, CHECKLIST_TITLE_MAX)].filter((part): part is string => Boolean(part)).join(' · ');
}
