import { vi } from 'vitest';
import type { IssueActions, IssueChange, IssueDetailHost, IssueRef } from './console-issue-detail';
import type { ConsoleToastHandle } from './console-screen';
import type { Issue, IssueDetail, IssueOccurrence, Submission, SubmissionContext } from './submissions-api';

export const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';
export const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

export function context(overrides: Partial<SubmissionContext> = {}): SubmissionContext {
  return {
    url: 'https://pocket.example.com/recipes/new',
    title: 'New recipe',
    userAgent: CHROME_MAC,
    viewport: { width: 1440, height: 900 },
    language: 'en-US',
    console: [],
    ...overrides
  };
}

export function issueOf(overrides: Partial<Issue> = {}): Issue {
  return {
    id: 'iss-1',
    projectId: 'p1',
    representativeSubmissionId: 'r1',
    distilled: null,
    distillState: 'done',
    distillError: null,
    status: 'new',
    revision: 3,
    evidenceRevision: 1,
    analyzedEvidenceRevision: 1,
    analysisOutdated: false,
    createdAt: '2026-10-05T09:00:00Z',
    lastSeenAt: '2026-10-16T14:02:00Z',
    reportCount: 3,
    ...overrides
  };
}

export function occurrence(id: string, overrides: Partial<IssueOccurrence> = {}): IssueOccurrence {
  return {
    id,
    raw: `Tester text ${id}`,
    context: context(),
    createdAt: '2026-10-16T14:02:09Z',
    groupingReason: null,
    groupingLocked: false,
    possibleIssueId: null,
    raisedRef: null,
    ...overrides
  };
}

export function detailOf(occurrences: IssueOccurrence[], overrides: Partial<IssueDetail> = {}): IssueDetail {
  return {
    issue: issueOf({ reportCount: occurrences.length }),
    occurrences,
    nextCursor: null,
    links: [],
    ...overrides
  };
}

export function submissionOf(overrides: Partial<Submission> = {}): Submission {
  return {
    id: 'r1',
    project: 'Demo',
    projectId: 'p1',
    client_key: 'k',
    raw: 'Saving fails',
    context: context(),
    distilled: null,
    distill_state: 'done',
    status: 'new',
    raised_ref: null,
    created_at: '2026-10-16T14:02:09Z',
    issue: null,
    groupingReason: null,
    groupingLocked: false,
    possibleIssueId: null,
    ...overrides
  };
}

export interface FakeHost extends IssueDetailHost {
  toasts: Array<{ message: string; tone: string | undefined }>;
  went: Array<unknown>;
  changes: IssueChange[];
  authErrors: number;
}

export function fakeHost(overrides: Partial<IssueDetailHost> = {}): FakeHost {
  const host: FakeHost = {
    toasts: [],
    went: [],
    changes: [],
    authErrors: 0,
    projectId: () => 'p1',
    appName: () => 'Demo',
    isMember: () => false,
    agent: () => null,
    onAuthError: () => {
      host.authErrors += 1;
    },
    toast: (message, tone) => {
      host.toasts.push({ message, tone });
      return { dismiss: vi.fn() } as unknown as ConsoleToastHandle;
    },
    href: () => '#',
    go: (target) => {
      host.went.push(target);
    },
    issueHref: (id) => `https://app.example.com/?id=${id}`,
    openKeySheet: () => undefined,
    onChanged: (change) => {
      host.changes.push(change);
    },
    ...overrides
  };
  return host;
}

export interface FakeActions extends IssueActions {
  calls: Array<{ name: string; ref: IssueRef; kind?: string }>;
}

export function fakeActions(): FakeActions {
  const calls: FakeActions['calls'] = [];
  const record = (name: string) => async (ref: IssueRef, kind?: string): Promise<boolean> => {
    calls.push({ name, ref, ...(kind ? { kind } : {}) });
    return true;
  };
  return {
    calls,
    resolve: record('resolve'),
    reopen: record('reopen'),
    dismiss: record('dismiss'),
    copyPrompt: record('copyPrompt'),
    markShipped: record('markShipped'),
    openPullRequest: record('openPullRequest'),
    sendToTracker: record('sendToTracker') as IssueActions['sendToTracker'],
    copyLink: record('copyLink')
  };
}

export function refOf(overrides: Partial<IssueRef> = {}): IssueRef {
  return { submissionId: 'r1', issueId: 'iss-1', revision: 3, status: 'new', fixState: null, ...overrides };
}
