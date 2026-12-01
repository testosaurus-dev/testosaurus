import { vi } from 'vitest';
import type { Mock } from 'vitest';
import type { ConsoleToastHandle, ConsoleToastOptions, ConsoleToastTone } from './console-screen';
import type { IssueActions, IssueChange, IssueDetailHost } from './console-issue-detail';
import type { EvidenceOptions, IssueEvidence, IssueReports, MoreMenuState, ReportsOptions } from './console-issue-parts';
import type { Fixture } from './console-test-kit';
import type { ConsoleTarget } from './console-routes';
import type { AgentConnectionState } from './ui';

export interface RecordedToast {
  message: string;
  tone?: ConsoleToastTone;
  options?: ConsoleToastOptions;
}

export interface HostCalls {
  toasts: RecordedToast[];
  go: ConsoleTarget[];
  changed: IssueChange[];
  keySheets: Array<HTMLElement | null>;
  authErrors: number;
}

export interface HostFake {
  host: IssueDetailHost;
  calls: HostCalls;
}

export function hostFake(overrides: Partial<IssueDetailHost> = {}): HostFake {
  const calls: HostCalls = { toasts: [], go: [], changed: [], keySheets: [], authErrors: 0 };
  const host: IssueDetailHost = {
    projectId: () => 'p1',
    appName: () => 'Demo',
    isMember: () => false,
    agent: () => ({ kind: 'none' }),
    onAuthError: () => {
      calls.authErrors += 1;
    },
    toast: (message: string, tone?: ConsoleToastTone, options?: ConsoleToastOptions): ConsoleToastHandle => {
      calls.toasts.push({ message, tone, options });
      return { dismiss: () => undefined, isVisible: () => true };
    },
    href: (target) => `/dashboard/?view=${target.page}${target.section ? `&section=${target.section}` : ''}`,
    go: (target) => {
      calls.go.push(target);
    },
    issueHref: (submissionId) => `https://app.example.com/dashboard/?view=inbox&id=${submissionId}`,
    openKeySheet: (opener) => {
      calls.keySheets.push(opener);
    },
    onChanged: (change) => {
      calls.changed.push(change);
    },
    ...overrides
  };
  return { host, calls };
}

export const ACTIVE_AGENT: AgentConnectionState = { kind: 'active', agent: 'claude-code', ago: '2 min' };

export const DISTILLED = {
  title: 'Saving a recipe fails with a server error',
  category: 'bug',
  severity: 'high',
  summary: 'Pressing Save shows `Something went wrong` and nothing is stored.',
  suggested_cause: 'The `POST /api/recipes` handler returns 501.',
  steps: ['Open `/recipes/new` and fill in a title', 'Press Save', 'The toast says it went wrong']
};

export function issueBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'i-r1',
    projectId: 'p1',
    representativeSubmissionId: 'r1',
    distilled: DISTILLED,
    distillState: 'done',
    distillError: null,
    status: 'new',
    revision: 3,
    evidenceRevision: 1,
    analyzedEvidenceRevision: 1,
    analysisOutdated: false,
    createdAt: '2026-10-05T12:00:00Z',
    lastSeenAt: '2026-10-16T12:00:00Z',
    reportCount: 4,
    ...overrides
  };
}

export function submissionBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'r1',
    project: 'Demo',
    projectId: 'p1',
    client_key: 'k',
    raw: 'Saving the lasagna recipe fails',
    context: { url: 'https://app.example.com/recipes/new', title: 'New recipe', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
    distilled: DISTILLED,
    distill_state: 'done',
    distill_error: null,
    status: 'new',
    raised_ref: null,
    created_at: '2026-10-16T12:00:00Z',
    issue: issueBody(),
    groupingReason: null,
    groupingLocked: false,
    possibleIssueId: null,
    ...overrides
  };
}

export function fixBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'f1',
    issueId: 'i-r1',
    state: 'proposed',
    summary: 'The route was a stub. Implemented the `POST /api/recipes` handler.',
    prUrl: 'https://github.com/example-org/pocket-recipes/pull/42',
    commit: '3fa9c21e5d7b',
    tests: [{ command: 'npm test -- recipes', passed: true, note: '14 passed' }, { command: 'npm run lint', passed: true }],
    keyId: 'key1',
    keyName: 'claude-code',
    userId: null,
    userName: null,
    createdAt: '2026-10-16T12:31:00Z',
    ...overrides
  };
}

export const GUIDANCE = {
  issueId: 'i-r1',
  guidance: { issueId: 'i-r1', revision: 2, body: '', author: null, createdAt: null },
  history: [],
  nextCursor: null,
  roles: [{ slug: 'frontend', label: 'Frontend' }, { slug: 'backend', label: 'Backend' }],
  viewerId: 'u1',
  workspaceId: 'w1'
};

export interface SeedOptions {
  submission?: Record<string, unknown>;
  detail?: Record<string, unknown> | null;
  fixes?: Array<Record<string, unknown>>;
  integrations?: Record<string, unknown>;
  github?: Record<string, unknown>;
  linear?: Record<string, unknown>;
  workflow?: Record<string, unknown> | null;
}

export function seed(fixture: Fixture, options: SeedOptions = {}): void {
  const submission = options.submission ?? submissionBody();
  const issue = (submission.issue ?? null) as Record<string, unknown> | null;
  fixture.responses['/api/submissions/r1'] = submission;
  if (issue) {
    fixture.responses[`/api/issues/${String(issue.id)}`] = options.detail ?? { issue, occurrences: [], nextCursor: null, links: [] };
    fixture.responses[`/api/issues/${String(issue.id)}/fixes`] = { fixes: options.fixes ?? [], total: (options.fixes ?? []).length };
    fixture.responses[`/api/issues/${String(issue.id)}/guidance`] = { ...GUIDANCE, issueId: String(issue.id) };
  }
  fixture.responses['/api/integrations'] = options.integrations ?? { configured: null, github: null, linear: null };
  fixture.responses['/api/projects/p1/github'] = options.github ?? { repo: '', labels: [] };
  fixture.responses['/api/projects/p1/linear'] = options.linear ?? { teamId: '' };
  if (options.workflow !== null) {
    fixture.responses['/api/projects/p1/coding-workflow'] = options.workflow ?? { repository: '', defaultBranch: 'main', branch: 'main', path: '.github/workflows/testosaurus.yml', status: 'missing', workflow: '', htmlUrl: '' };
  }
}

export const GITHUB_READY = { integrations: { configured: 'github', github: { maskedToken: 'ghp_***', scopes: [] }, linear: null }, github: { repo: 'example-org/pocket-recipes', labels: [] } };
export const LINEAR_READY = { integrations: { configured: 'linear', github: null, linear: { maskedToken: 'lin_***', teamId: 'team1' } }, linear: { teamId: 'team1' } };
export const BOTH_READY = { integrations: { configured: 'github', github: { maskedToken: 'ghp_***', scopes: [] }, linear: { maskedToken: 'lin_***', teamId: 'team1' } }, github: { repo: 'example-org/pocket-recipes', labels: [] }, linear: { teamId: 'team1' } };

export interface PartsLog {
  evidence: Array<{ options: EvidenceOptions; handle: IssueEvidence & { showReport: Mock; update: Mock } }>;
  reports: Array<{ options: ReportsOptions; handle: IssueReports & { update: Mock } }>;
  more: Array<{ state: MoreMenuState; host: IssueDetailHost; actions: IssueActions }>;
  menuRuns: Mock;
}

export function installPartsFakes(): PartsLog {
  const log: PartsLog = { evidence: [], reports: [], more: [], menuRuns: vi.fn() };
  vi.doMock('./console-issue-parts', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./console-issue-parts')>();
    return {
      ...actual,
      mountEvidence: (options: EvidenceOptions) => {
        const element = document.createElement('section');
        element.setAttribute('aria-label', 'fake evidence');
        element.textContent = 'fake evidence';
        const handle = { element, showReport: vi.fn(), update: vi.fn() };
        log.evidence.push({ options, handle });
        return handle;
      },
      mountReports: (options: ReportsOptions) => {
        const element = document.createElement('section');
        element.setAttribute('aria-label', 'fake reports');
        element.textContent = 'fake reports';
        const handle = { element, update: vi.fn() };
        log.reports.push({ options, handle });
        return handle;
      },
      moreMenuItems: (state: MoreMenuState, host: IssueDetailHost, actions: IssueActions) => {
        log.more.push({ state, host, actions });
        return [
          { id: 'send-github', label: 'send to GitHub', hint: 'T', run: () => log.menuRuns('send-github') },
          { id: 'dismiss', label: 'dismiss', run: () => log.menuRuns('dismiss') }
        ];
      }
    };
  });
  return log;
}

export function clearPartsLog(log: PartsLog): void {
  log.evidence.length = 0;
  log.reports.length = 0;
  log.more.length = 0;
  log.menuRuns.mockClear();
}
