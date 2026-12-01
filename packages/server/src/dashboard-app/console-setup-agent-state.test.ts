// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';
import type { ConnectRequestSummary } from './connect-api';
import type { IssueListItem } from './submissions-api';

type State = typeof import('./console-setup-agent-state');

let state: State;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  state = await import('./console-setup-agent-state');
});

function summary(id: string, overrides: Partial<ConnectRequestSummary> = {}): ConnectRequestSummary {
  return { id, client: 'claude-code', status: 'approved', project: { id: 'p1', name: 'Pocket Recipes' }, createdAt: '2026-10-20T12:00:00Z', decidedAt: '2026-10-20T12:00:10Z', consumedAt: null, ...overrides };
}

function item(overrides: Partial<IssueListItem> = {}): IssueListItem {
  return {
    id: 'a1b2c3d4-0000',
    project: 'Pocket Recipes',
    category: null,
    severity: null,
    title: null,
    raw_preview: 'Saving fails',
    url: null,
    has_screenshot: false,
    has_replay: false,
    status: 'new',
    distill_state: 'pending',
    raised_ref: null,
    created_at: '2026-10-20T12:02:00Z',
    console_issue: false,
    issue_id: 'iss-1',
    issue_revision: 1,
    report_count: 1,
    analysis_outdated: false,
    ...overrides
  };
}

describe('advanceRequests', () => {
  it('does nothing for an empty list and for requests that were already there', () => {
    const start = state.startProgress(['old', 'older']);
    expect(state.advanceRequests(start, []).changes).toEqual([]);
    const result = state.advanceRequests(start, [summary('old'), summary('older', { status: 'denied' })]);
    expect(result.changes).toEqual([]);
    expect(result.progress.approved).toBeNull();
    expect(result.progress.problem).toBeNull();
  });

  it('locks onto the newest fresh approved request, whatever the order of the list', () => {
    const start = state.startProgress([]);
    const result = state.advanceRequests(start, [summary('r1', { decidedAt: '2026-10-20T12:00:10Z' }), summary('r2', { decidedAt: '2026-10-20T12:00:30Z', project: { id: 'p2', name: 'Second' } })]);
    expect(result.progress.approved).toMatchObject({ id: 'r2', appId: 'p2', appName: 'Second', client: 'claude-code' });
    expect(result.changes.map((change) => change.kind)).toEqual(['approved']);
  });

  it('keeps its request and ignores a later one', () => {
    const first = state.advanceRequests(state.startProgress([]), [summary('r1')]);
    const second = state.advanceRequests(first.progress, [summary('r1'), summary('r2', { decidedAt: '2026-10-20T12:05:00Z' })]);
    expect(second.progress.approved?.id).toBe('r1');
    expect(second.changes).toEqual([]);
  });

  it('records the collection when the request becomes consumed, once', () => {
    const first = state.advanceRequests(state.startProgress([]), [summary('r1')]);
    const second = state.advanceRequests(first.progress, [summary('r1', { status: 'consumed', consumedAt: '2026-10-20T12:00:20Z' })]);
    expect(second.progress.collected).toEqual({ at: '2026-10-20T12:00:20Z' });
    expect(second.changes.map((change) => change.kind)).toEqual(['collected']);
    const third = state.advanceRequests(second.progress, [summary('r1', { status: 'consumed', consumedAt: '2026-10-20T12:00:20Z' })]);
    expect(third.changes).toEqual([]);
  });

  it('reports approval and collection together when the first sight is already consumed', () => {
    const result = state.advanceRequests(state.startProgress([]), [summary('r1', { status: 'consumed', consumedAt: '2026-10-20T12:00:20Z' })]);
    expect(result.changes.map((change) => change.kind)).toEqual(['approved', 'collected']);
  });

  it('keeps the state when its request falls out of the list', () => {
    const first = state.advanceRequests(state.startProgress([]), [summary('r1')]);
    const second = state.advanceRequests(first.progress, []);
    expect(second.progress.approved?.id).toBe('r1');
    expect(second.changes).toEqual([]);
  });

  it('reports a fresh denied request once and clears it when a request is approved', () => {
    const denied = state.advanceRequests(state.startProgress([]), [summary('r1', { status: 'denied', project: null })]);
    expect(denied.progress.problem).toEqual({ kind: 'denied', id: 'r1', at: '2026-10-20T12:00:10Z' });
    expect(denied.progress.approved).toBeNull();
    const again = state.advanceRequests(denied.progress, [summary('r1', { status: 'denied', project: null })]);
    expect(again.changes).toEqual([]);
    const approved = state.advanceRequests(again.progress, [summary('r1', { status: 'denied', project: null }), summary('r2', { decidedAt: '2026-10-20T12:01:00Z' })]);
    expect(approved.progress.problem).toBeNull();
    expect(approved.progress.approved?.id).toBe('r2');
  });

  it('reports a second denial of another request', () => {
    const first = state.advanceRequests(state.startProgress([]), [summary('r1', { status: 'denied', project: null })]);
    const second = state.advanceRequests(first.progress, [summary('r1', { status: 'denied', project: null }), summary('r2', { status: 'denied', project: null, decidedAt: '2026-10-20T12:03:00Z' })]);
    expect(second.progress.problem?.id).toBe('r2');
    expect(second.changes.map((change) => change.kind)).toEqual(['problem']);
  });

  it('turns an approved request that expired before collection into a problem and lets a new one take over', () => {
    const first = state.advanceRequests(state.startProgress([]), [summary('r1')]);
    const expired = state.advanceRequests(first.progress, [summary('r1', { status: 'expired' })]);
    expect(expired.progress.approved).toBeNull();
    expect(expired.progress.problem).toEqual({ kind: 'expired', id: 'r1', at: null });
    const again = state.advanceRequests(expired.progress, [summary('r1', { status: 'expired' })]);
    expect(again.changes).toEqual([]);
    const next = state.advanceRequests(again.progress, [summary('r1', { status: 'expired' }), summary('r2', { decidedAt: '2026-10-20T12:09:00Z' })]);
    expect(next.progress.approved?.id).toBe('r2');
  });

  it('does not expire a request that was collected', () => {
    const first = state.advanceRequests(state.startProgress([]), [summary('r1', { status: 'consumed', consumedAt: '2026-10-20T12:00:20Z' })]);
    const later = state.advanceRequests(first.progress, [summary('r1', { status: 'expired', consumedAt: '2026-10-20T12:00:20Z' })]);
    expect(later.progress.approved?.id).toBe('r1');
    expect(later.progress.problem).toBeNull();
  });
});

describe('reportOf and its text', () => {
  it('carries severity, category and title only when the report is analysed', () => {
    const analysed = state.reportOf(item({ distill_state: 'done', severity: 'critical', category: 'bug', title: 'Saving a recipe fails' }));
    expect(analysed.facts).toEqual({ submissionId: 'a1b2c3d4-0000', issueId: 'iss-1', title: 'Saving a recipe fails', severity: 'critical', category: 'bug' });
    expect(analysed.label).toBe('first report in · critical · Saving a recipe fails');
    expect(analysed.createdAt).toBe('2026-10-20T12:02:00Z');
    const pending = state.reportOf(item({ severity: 'high', category: 'bug', title: 'Leaked early' }));
    expect(pending.facts).toEqual({ submissionId: 'a1b2c3d4-0000', issueId: 'iss-1', title: null, severity: null, category: null });
    expect(pending.label).toBe('first report in');
  });

  it('keeps an ungrouped report with a null issue id', () => {
    expect(state.reportOf(item({ issue_id: null })).facts.issueId).toBeNull();
  });

  it('writes the terminal text from the facts', () => {
    expect(state.reportTerminalText({ submissionId: 'a1b2c3d4-0000', issueId: null, title: 'Saving a recipe fails', severity: 'critical', category: 'bug' })).toBe('report a1b2c3d4 · critical · Saving a recipe fails');
    expect(state.reportTerminalText({ submissionId: 'a1b2c3d4-0000', issueId: null, title: null, severity: null, category: null })).toBe('report a1b2c3d4');
  });
});

describe('small helpers', () => {
  it('shortens only what is too long and flattens white space', () => {
    expect(state.ellipsize('short', 10)).toBe('short');
    expect(state.ellipsize('  one\n two  ', 20)).toBe('one two');
    expect(state.ellipsize('abcdefghij', 10)).toBe('abcdefghij');
    expect(state.ellipsize('abcdefghijk', 10)).toBe('abcdefghi…');
  });

  it('reads the widget first seen fields only when a host is set', () => {
    const base = { id: 'p1', name: 'A', created_at: 'x', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true } as const;
    expect(state.widgetSeenOf({ ...base })).toBeNull();
    expect(state.widgetSeenOf({ ...base, widget_first_seen_host: null, widget_first_seen_at: null })).toBeNull();
    expect(state.widgetSeenOf({ ...base, widget_first_seen_host: 'localhost:5173', widget_first_seen_at: '2026-10-20T12:01:00Z' })).toEqual({ host: 'localhost:5173', at: '2026-10-20T12:01:00Z' });
  });
});
