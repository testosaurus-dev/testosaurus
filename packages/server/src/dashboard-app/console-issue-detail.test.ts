// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ListItem } from './submissions-api';

type Detail = typeof import('./console-issue-detail');

let detail: Detail;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  detail = await import('./console-issue-detail');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ROW: ListItem = {
  id: 'r1',
  project: 'p1',
  category: 'bug',
  severity: 'high',
  title: 'Saving fails',
  raw_preview: 'raw',
  url: null,
  has_screenshot: false,
  has_replay: false,
  status: 'new',
  raised_ref: null,
  created_at: '2026-10-01T00:00:00Z',
  console_issue: false
};

describe('the contract file', () => {
  it('exports exactly the four functions the other lanes import', () => {
    expect(Object.keys(detail).sort()).toEqual(['createIssueActions', 'issuePaneProvider', 'mountIssuePage', 'refOfRow']);
  });

  it('builds the ref of an issue row from its issue columns and fix state', () => {
    expect(detail.refOfRow({ ...ROW, issue_id: 'i1', issue_revision: 4, report_count: 3, fix_state: 'proposed' })).toEqual({
      submissionId: 'r1',
      issueId: 'i1',
      revision: 4,
      status: 'new',
      fixState: 'proposed'
    });
  });

  it('builds the ref of a report row without an issue with no revision and no fix', () => {
    expect(detail.refOfRow(ROW)).toEqual({ submissionId: 'r1', issueId: null, revision: null, status: 'new', fixState: null });
    expect(detail.refOfRow({ ...ROW, issue_id: null, issue_revision: null, status: 'resolved', fix_state: 'shipped' })).toEqual({
      submissionId: 'r1',
      issueId: null,
      revision: null,
      status: 'resolved',
      fixState: 'shipped'
    });
  });

  it('returns one action set with all eight actions', () => {
    const host = { toast: vi.fn() } as never;
    const actions = detail.createIssueActions(host);
    expect(Object.keys(actions).sort()).toEqual(['copyLink', 'copyPrompt', 'dismiss', 'markShipped', 'openPullRequest', 'reopen', 'resolve', 'sendToTracker']);
  });
});

describe('no module-level side effects', () => {
  const LOADERS: Record<string, () => Promise<unknown>> = {
    'console-issue-detail': () => import('./console-issue-detail'),
    'console-issue-actions': () => import('./console-issue-actions'),
    'console-issue-data': () => import('./console-issue-data'),
    'console-issue-state': () => import('./console-issue-state'),
    'console-issue-body': () => import('./console-issue-body'),
    'console-issue-action-block': () => import('./console-issue-action-block'),
    'console-issue-footer': () => import('./console-issue-footer'),
    'console-issue-view': () => import('./console-issue-view'),
    'console-issue-page': () => import('./console-issue-page'),
    'console-issue-pane': () => import('./console-issue-pane'),
    'console-issue-styles': () => import('./console-issue-styles')
  };

  it.each(Object.keys(LOADERS))('%s does no DOM work, no timers, no storage and no fetch when imported', async (name) => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const storage = vi.spyOn(Storage.prototype, 'getItem');
    const listeners = vi.spyOn(window, 'addEventListener');
    vi.resetModules();
    document.getElementById('root')?.remove();
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    const rootHtml = document.body.innerHTML;
    await LOADERS[name]();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
    expect(listeners).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.body.innerHTML).toBe(rootHtml);
    vi.unstubAllGlobals();
  });
});
