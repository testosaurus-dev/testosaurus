// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { ACTIVE_AGENT, BOTH_READY, GITHUB_READY, LINEAR_READY, fixBody, hostFake, issueBody, seed, submissionBody } from './console-issue-test-data';
import type { HostCalls } from './console-issue-test-data';
import type { IssueActions, IssueRef } from './console-issue-detail';

type Detail = typeof import('./console-issue-detail');

let detail: Detail;
let fixture: Fixture;
let actions: IssueActions;
let calls: HostCalls;
let written: string[];

const GROUPED: IssueRef = { submissionId: 'r1', issueId: 'i-r1', revision: 3, status: 'new', fixState: null };
const PLAIN: IssueRef = { submissionId: 'r1', issueId: null, revision: null, status: 'new', fixState: null };

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  detail = await import('./console-issue-detail');
});

function build(overrides: Parameters<typeof hostFake>[0] = {}): void {
  const made = hostFake(overrides);
  calls = made.calls;
  actions = detail.createIssueActions(made.host);
}

function statusPatches(): Array<{ url: string; body: unknown }> {
  return fixture.requests.filter((request) => request.method === 'PATCH' && request.url.endsWith('/status')).map((request) => ({ url: request.url, body: request.body }));
}

beforeEach(() => {
  vi.stubGlobal('open', vi.fn());
  localStorage.clear();
  fixture = createFixture();
  seed(fixture, { fixes: [fixBody()] });
  installFetch(fixture);
  written = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (text: string) => { written.push(text); }) } });
  build();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolve and dismiss with undo', () => {
  function grouped409(): void {
    fixture.route = ({ method, url, body }) => {
      if (method !== 'PATCH' || !url.pathname.endsWith('/status')) return undefined;
      const sent = body as { status: string; expectedRevision?: number };
      if (sent.status === 'resolved' || sent.status === 'dismissed') return { status: 200, data: { issue: issueBody({ revision: 4, status: sent.status }) } };
      if (sent.expectedRevision === 4) return { status: 200, data: { issue: issueBody({ revision: 5, status: 'new' }) } };
      return { status: 409, data: { error: 'Issue changed. Refresh and retry.' } };
    };
  }

  it('resolves with the ref revision and toasts with an undo only from new', async () => {
    grouped409();
    expect(await actions.resolve(GROUPED)).toBe(true);
    expect(statusPatches()).toEqual([{ url: '/api/submissions/r1/status', body: { status: 'resolved', expectedRevision: 3 } }]);
    expect(calls.toasts).toHaveLength(1);
    expect(calls.toasts[0].message).toBe('resolved ISS-IR1');
    expect(calls.toasts[0].tone).toBe('done');
    const undo = calls.toasts[0].options?.action;
    expect(undo).toMatchObject({ label: 'undo', hint: 'U', key: 'u' });
    expect(calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'status' }]);
  });

  it('undo reopens with the revision the status call returned, never the stale one', async () => {
    grouped409();
    await actions.resolve(GROUPED);
    calls.toasts[0].options!.action!.run();
    await settle();
    expect(statusPatches().at(-1)).toEqual({ url: '/api/submissions/r1/status', body: { status: 'new', expectedRevision: 4 } });
    expect(calls.toasts.at(-1)).toMatchObject({ message: 'reopened ISS-IR1', tone: 'done' });
    expect(calls.changed.at(-1)).toEqual({ submissionId: 'r1', issueId: 'i-r1', kind: 'status' });
  });

  it('proves the stale revision would fail: reopening with revision 3 answers 409', async () => {
    grouped409();
    expect(await actions.reopen({ ...GROUPED, status: 'resolved' })).toBe(false);
    expect(statusPatches().at(-1)?.body).toEqual({ status: 'new', expectedRevision: 3 });
    expect(calls.toasts.at(-1)).toMatchObject({ message: 'This issue changed since you opened it. Reload it and try again.', tone: 'error' });
  });

  it('dismisses the same way: tone, wording and an undo that carries the new revision', async () => {
    grouped409();
    expect(await actions.dismiss(GROUPED)).toBe(true);
    expect(statusPatches()[0].body).toEqual({ status: 'dismissed', expectedRevision: 3 });
    expect(calls.toasts[0]).toMatchObject({ message: 'dismissed ISS-IR1', tone: 'done' });
    calls.toasts[0].options!.action!.run();
    await settle();
    expect(statusPatches().at(-1)?.body).toEqual({ status: 'new', expectedRevision: 4 });
  });

  it.each(['resolved', 'dismissed', 'raised'])('offers no undo when the previous status was %s', async (status) => {
    grouped409();
    await actions.resolve({ ...GROUPED, status });
    await actions.dismiss({ ...GROUPED, status });
    expect(calls.toasts).toHaveLength(2);
    expect(calls.toasts[0].options?.action).toBeUndefined();
    expect(calls.toasts[1].options?.action).toBeUndefined();
  });

  it('sends no revision for a report without an issue, and its undo needs none', async () => {
    expect(await actions.resolve(PLAIN)).toBe(true);
    expect(statusPatches()[0].body).toEqual({ status: 'resolved' });
    calls.toasts[0].options!.action!.run();
    await settle();
    expect(statusPatches().at(-1)?.body).toEqual({ status: 'new' });
    expect(calls.toasts[0].message).toBe('resolved REP-R1');
  });

  it('reopens a grouped issue without a revision by reading the report first', async () => {
    seed(fixture, { submission: submissionBody({ status: 'resolved', issue: issueBody({ revision: 7, status: 'resolved' }) }), fixes: [] });
    expect(await actions.reopen({ ...GROUPED, revision: null, status: 'resolved' })).toBe(true);
    const order = fixture.requests.map((request) => `${request.method} ${request.url}`);
    expect(order.indexOf('GET /api/submissions/r1')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('GET /api/submissions/r1')).toBeLessThan(order.indexOf('PATCH /api/submissions/r1/status'));
    expect(statusPatches()[0].body).toEqual({ status: 'new', expectedRevision: 7 });
    expect(calls.toasts[0]).toMatchObject({ message: 'reopened ISS-IR1', tone: 'done' });
    expect(calls.toasts[0].options).toBeUndefined();
    expect(calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'status' }]);
  });

  it('reopens a report without an issue without reading it', async () => {
    expect(await actions.reopen({ ...PLAIN, status: 'resolved' })).toBe(true);
    expect(fixture.requests.some((request) => request.method === 'GET' && request.url === '/api/submissions/r1')).toBe(false);
    expect(statusPatches()[0].body).toEqual({ status: 'new' });
  });
});

describe('failures', () => {
  it('toasts the stale-issue text on a 409 and offers a reload that reports a status change', async () => {
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 409, data: { error: 'Issue changed. Refresh and retry.' } } : undefined);
    expect(await actions.resolve(GROUPED)).toBe(false);
    expect(calls.toasts).toHaveLength(1);
    expect(calls.toasts[0]).toMatchObject({ message: 'This issue changed since you opened it. Reload it and try again.', tone: 'error' });
    expect(calls.toasts[0].options?.action?.label).toBe('reload');
    calls.toasts[0].options!.action!.run();
    expect(calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'status' }]);
  });

  it('maps other failures through consoleFailureText with the error tone', async () => {
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 400, data: { error: '[body.status] Current issue revision required. Refresh and retry.' } } : undefined);
    expect(await actions.resolve(GROUPED)).toBe(false);
    expect(calls.toasts[0]).toMatchObject({ message: 'Current issue revision required. Refresh and retry.', tone: 'error' });
    expect(calls.changed).toEqual([]);
  });

  it('shows the server-side text for a 5xx', async () => {
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 500, data: { error: 'boom' } } : undefined);
    expect(await actions.dismiss(GROUPED)).toBe(false);
    expect(calls.toasts[0]).toMatchObject({ message: 'Something went wrong on our side. Try again in a minute.', tone: 'error' });
  });

  it('routes an expired session to onAuthError without a toast and never rejects', async () => {
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname.endsWith('/status') ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    await expect(actions.resolve(GROUPED)).resolves.toBe(false);
    expect(calls.authErrors).toBe(1);
    expect(calls.toasts).toEqual([]);
  });
});

describe('copyPrompt', () => {
  it.each([['active'], ['idle'], ['ready']] as const)('copies the one-line instruction when an access key exists (%s)', async (kind) => {
    const agent = kind === 'ready' ? { kind } : { kind, agent: 'claude-code', ago: '2 min' };
    build({ agent: () => agent });
    expect(await actions.copyPrompt(GROUPED)).toBe(true);
    expect(written).toEqual(['Fix Testosaurus issue i-r1 and record the fix with record_fix.']);
    expect(calls.toasts).toEqual([{ message: 'copied the line for claude code', tone: 'done', options: undefined }]);
    expect(fixture.requests.some((request) => request.url.includes('/agent-prompt'))).toBe(false);
  });

  function promptRoute(): void {
    fixture.route = ({ method, url, body }) => {
      if (method === 'POST' && url.pathname === '/api/issues/i-r1/agent-prompt') return { status: 200, data: { issueId: 'i-r1', guidanceRevision: 2, evidenceRevision: 1, prompt: `PROMPT for ${JSON.stringify(body)}`, abbreviated: false } };
      return undefined;
    };
  }

  it('fetches the guidance revision, then the prompt, without a key and without a stored style', async () => {
    promptRoute();
    expect(await actions.copyPrompt(GROUPED)).toBe(true);
    const post = fixture.requests.find((request) => request.method === 'POST' && request.url === '/api/issues/i-r1/agent-prompt')!;
    expect(post.body).toEqual({ expectedGuidanceRevision: 2, expectedGuidanceIssueId: 'i-r1' });
    expect(written).toHaveLength(1);
    expect(written[0]).toContain('PROMPT for');
    expect(calls.toasts).toEqual([{ message: 'copied the fix prompt', tone: 'done', options: undefined }]);
  });

  it('passes the stored prompt style as roleSlug when it is one of the issue roles', async () => {
    promptRoute();
    localStorage.setItem('testosaurus.promptStyle', 'backend');
    await actions.copyPrompt(GROUPED);
    const post = fixture.requests.find((request) => request.method === 'POST' && request.url === '/api/issues/i-r1/agent-prompt')!;
    expect(post.body).toEqual({ roleSlug: 'backend', expectedGuidanceRevision: 2, expectedGuidanceIssueId: 'i-r1' });
  });

  it('ignores a stored prompt style that is not one of the roles', async () => {
    promptRoute();
    localStorage.setItem('testosaurus.promptStyle', 'ghost');
    await actions.copyPrompt(GROUPED);
    const post = fixture.requests.find((request) => request.method === 'POST' && request.url === '/api/issues/i-r1/agent-prompt')!;
    expect(post.body).toEqual({ expectedGuidanceRevision: 2, expectedGuidanceIssueId: 'i-r1' });
  });

  it('says copying needs an issue and returns false for a report without one', async () => {
    build({ agent: () => ({ kind: 'active', agent: 'claude-code', ago: '2 min' }) });
    expect(await actions.copyPrompt(PLAIN)).toBe(false);
    expect(calls.toasts).toEqual([{ message: 'Copying needs an issue. This report is still being grouped.', tone: undefined, options: undefined }]);
    expect(written).toEqual([]);
  });

  it('toasts that copying failed, with the error tone, when the clipboard throws', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    build({ agent: () => ACTIVE_AGENT });
    expect(await actions.copyPrompt(GROUPED)).toBe(false);
    expect(calls.toasts).toEqual([{ message: "Couldn't copy. Select the text instead.", tone: 'error', options: undefined }]);
  });

  it('refuses to copy the prompt while the notes have unsaved changes', async () => {
    promptRoute();
    const controller = { getState: () => ({ loaded: true, dirty: true, revision: 2, issueId: 'i-r1', error: null }), subscribe: () => () => undefined };
    const { bindGuidance } = await import('./console-issue-actions');
    const unbind = bindGuidance(actions, 'i-r1', controller);
    expect(await actions.copyPrompt(GROUPED)).toBe(false);
    expect(calls.toasts[0].message).toBe('Save or discard your notes first, then copy the prompt.');
    expect(written).toEqual([]);
    unbind();
    expect(await actions.copyPrompt(GROUPED)).toBe(true);
  });
});

describe('markShipped', () => {
  it('records the fix as shipped with the current revision and toasts without the agent glyph', async () => {
    fixture.route = ({ method, url, body }) => {
      if (method === 'POST' && url.pathname === '/api/issues/i-r1/fixes') return { status: 201, data: { fix: fixBody({ state: 'shipped' }), echo: body } };
      return undefined;
    };
    expect(await actions.markShipped({ ...GROUPED, fixState: 'proposed' })).toBe(true);
    const post = fixture.requests.find((request) => request.method === 'POST' && request.url === '/api/issues/i-r1/fixes')!;
    expect(post.body).toEqual({ expectedRevision: 3 });
    expect(calls.toasts).toEqual([{ message: 'fix shipped · ISS-IR1', tone: 'done', options: undefined }]);
    expect(calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'fix' }]);
  });

  it.each([
    ['no issue', { ...PLAIN, fixState: 'proposed' as const }],
    ['no fix', GROUPED],
    ['already shipped', { ...GROUPED, fixState: 'shipped' as const }]
  ])('does nothing and returns false with %s', async (_name, ref) => {
    expect(await actions.markShipped(ref)).toBe(false);
    expect(fixture.requests.filter((request) => request.method === 'POST')).toEqual([]);
    expect(calls.toasts).toEqual([]);
    expect(calls.changed).toEqual([]);
  });

  it('reports a stale revision with the reload action', async () => {
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/issues/i-r1/fixes' ? { status: 409, data: { error: 'revision' } } : undefined);
    expect(await actions.markShipped({ ...GROUPED, fixState: 'proposed' })).toBe(false);
    expect(calls.toasts[0].message).toBe('This issue changed since you opened it. Reload it and try again.');
    expect(calls.toasts[0].options?.action?.label).toBe('reload');
  });
});

describe('openPullRequest', () => {
  it('opens the latest fix pull request in a new tab without opener access', async () => {
    expect(await actions.openPullRequest(GROUPED)).toBe(true);
    expect(window.open).toHaveBeenCalledWith('https://github.com/example-org/pocket-recipes/pull/42', '_blank', 'noopener,noreferrer');
  });

  it('returns false without an issue, without a fix and for a link that is not https', async () => {
    expect(await actions.openPullRequest(PLAIN)).toBe(false);
    seed(fixture, { fixes: [] });
    expect(await actions.openPullRequest(GROUPED)).toBe(false);
    seed(fixture, { fixes: [fixBody({ prUrl: 'http://github.com/example-org/pocket-recipes/pull/42' })] });
    expect(await actions.openPullRequest(GROUPED)).toBe(false);
    seed(fixture, { fixes: [fixBody({ prUrl: 'javascript:alert(1)' })] });
    expect(await actions.openPullRequest(GROUPED)).toBe(false);
    seed(fixture, { fixes: [fixBody({ prUrl: null })] });
    expect(await actions.openPullRequest(GROUPED)).toBe(false);
    expect(window.open).not.toHaveBeenCalled();
  });
});

describe('sendToTracker', () => {
  function raiseRoute(url: string): void {
    fixture.route = ({ method, url: target, body }) => {
      if (method === 'POST' && target.pathname === '/api/integrations/raise') return { status: 200, data: { ok: true, url, status: 'raised', echo: body } };
      return undefined;
    };
  }

  function raised(): { submissionId: string; kind: string } {
    return fixture.requests.find((request) => request.url === '/api/integrations/raise')!.body as { submissionId: string; kind: string };
  }

  it('offers integrations when nothing is connected and returns false', async () => {
    expect(await actions.sendToTracker(GROUPED)).toBe(false);
    expect(calls.toasts).toHaveLength(1);
    expect(calls.toasts[0].message).toBe('Connect GitHub or Linear to send issues.');
    expect(calls.toasts[0].options?.action?.label).toBe('open integrations');
    calls.toasts[0].options!.action!.run();
    expect(calls.go).toEqual([{ page: 'settings', section: 'integrations' }]);
    expect(fixture.requests.some((request) => request.url === '/api/integrations/raise')).toBe(false);
  });

  it('sends to the only tracker that is set up and toasts with the link', async () => {
    seed(fixture, { ...LINEAR_READY, fixes: [] });
    raiseRoute('https://linear.app/acme/issue/ACM-12/saving-fails');
    expect(await actions.sendToTracker(GROUPED)).toBe(true);
    expect(raised()).toEqual({ submissionId: 'r1', kind: 'linear' });
    expect(calls.toasts[0]).toMatchObject({ message: 'sent to Linear · ACM-12', tone: 'done' });
    expect(calls.toasts[0].options?.action?.label).toBe('open');
    calls.toasts[0].options!.action!.run();
    expect(window.open).toHaveBeenCalledWith('https://linear.app/acme/issue/ACM-12/saving-fails', '_blank', 'noopener,noreferrer');
    expect(calls.changed).toEqual([{ submissionId: 'r1', issueId: 'i-r1', kind: 'raised' }]);
  });

  it('prefers GitHub when both are set up and no kind is given', async () => {
    seed(fixture, { ...BOTH_READY, fixes: [] });
    raiseRoute('https://github.com/example-org/pocket-recipes/issues/123');
    expect(await actions.sendToTracker(GROUPED)).toBe(true);
    expect(raised().kind).toBe('github');
    expect(calls.toasts[0].message).toBe('sent to GitHub · #123');
  });

  it('sends to Linear when the more menu asks for it explicitly', async () => {
    seed(fixture, { ...BOTH_READY, fixes: [] });
    raiseRoute('https://linear.app/acme/issue/ACM-12/x');
    expect(await actions.sendToTracker(GROUPED, 'linear')).toBe(true);
    expect(raised().kind).toBe('linear');
  });

  it('returns false for a kind that is not set up, with nothing sent', async () => {
    seed(fixture, { ...GITHUB_READY, fixes: [] });
    expect(await actions.sendToTracker(GROUPED, 'linear')).toBe(false);
    expect(fixture.requests.some((request) => request.url === '/api/integrations/raise')).toBe(false);
  });

  it('needs a GitHub repo on the app and a Linear team on the app or the account', async () => {
    seed(fixture, { integrations: { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: { maskedToken: 'y', teamId: '' } }, github: { repo: '', labels: [] }, linear: { teamId: '' }, fixes: [] });
    expect(await actions.sendToTracker(GROUPED)).toBe(false);
    expect(calls.toasts[0].message).toBe('Connect GitHub or Linear to send issues.');
    seed(fixture, { integrations: { configured: 'linear', github: null, linear: { maskedToken: 'y', teamId: 'acct-team' } }, linear: { teamId: '' }, fixes: [] });
    raiseRoute('https://linear.app/acme/issue/ACM-9/x');
    expect(await actions.sendToTracker(GROUPED)).toBe(true);
  });

  it('reads the app from the report when the host has none', async () => {
    build({ projectId: () => null });
    seed(fixture, { ...GITHUB_READY, fixes: [] });
    raiseRoute('https://github.com/example-org/pocket-recipes/issues/9');
    expect(await actions.sendToTracker(GROUPED)).toBe(true);
    expect(fixture.requests.some((request) => request.url === '/api/submissions/r1')).toBe(true);
  });

  it('reports a failed send with the error tone', async () => {
    seed(fixture, { ...GITHUB_READY, fixes: [] });
    fixture.route = ({ method, url }) => (method === 'POST' && url.pathname === '/api/integrations/raise' ? { status: 400, data: { error: 'GitHub rejected the token' } } : undefined);
    expect(await actions.sendToTracker(GROUPED)).toBe(false);
    expect(calls.toasts[0]).toMatchObject({ message: 'GitHub rejected the token.', tone: 'error' });
    expect(calls.changed).toEqual([]);
  });
});

describe('copyLink', () => {
  it('copies the absolute link and says so', async () => {
    expect(await actions.copyLink(GROUPED)).toBe(true);
    expect(written).toEqual(['https://app.example.com/dashboard/?view=inbox&id=r1']);
    expect(calls.toasts).toEqual([{ message: 'copied the link', tone: 'done', options: undefined }]);
  });

  it('tells the person to select the text when the clipboard throws', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    expect(await actions.copyLink(GROUPED)).toBe(false);
    expect(calls.toasts).toEqual([{ message: "Couldn't copy. Select the text instead.", tone: 'error', options: undefined }]);
  });
});
