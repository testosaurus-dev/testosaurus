// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { AgentConnectionState } from './ui';
import type { MilestoneLinks } from './console-milestones';

type Milestones = typeof import('./console-milestones');
let ms: Milestones;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  ms = await import('./console-milestones');
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const LINKS: MilestoneLinks = {
  install: '/dashboard/?view=settings&section=install',
  agent: '/dashboard/?view=settings&section=agent',
  ai: '/dashboard/?view=settings&section=ai',
  report: (id) => `/dashboard/?view=submissions&id=${id}`
};

const NONE: AgentConnectionState = { kind: 'none' };
const ACTIVE: AgentConnectionState = { kind: 'active', agent: 'claude code', ago: '3 min' };
const IDLE: AgentConnectionState = { kind: 'idle', agent: 'claude code', ago: '2 d' };
const READY: AgentConnectionState = { kind: 'ready' };

const FRESH = { first_submission_at: null, first_insight_at: null, distill_enabled: true };
const SENT = { first_submission_at: '2026-10-01T10:00:00Z', first_insight_at: null, distill_enabled: true };
const DONE = { first_submission_at: '2026-10-01T10:00:00Z', first_insight_at: '2026-10-01T10:01:00Z', distill_enabled: true };

const MEMBER = { owner: false } as const;
const owner = (agent: AgentConnectionState | null): { owner: true; agent: AgentConnectionState | null } => ({ owner: true, agent });

describe('milestonesOf', () => {
  it('derives the report state from the first report and from what has happened, not from the token', () => {
    expect(ms.milestonesOf(FRESH, owner(NONE), false).report).toBe('todo');
    expect(ms.milestonesOf(FRESH, owner(NONE), true).report).toBe('todo');
    expect(ms.milestonesOf(SENT, owner(NONE), false).report).toBe('done');
    expect(ms.milestonesOf(SENT, owner(NONE), true).report).toBe('done');
    expect(ms.milestonesOf(FRESH, owner(NONE), true).tokenReady).toBe(true);
  });

  it('moves the report state to in progress for a recorded rejection or a widget that loaded', () => {
    const rejection = { code: 'domain_mismatch' as const, host: '127.0.0.1', at: '2026-10-20T09:00:00Z' };
    expect(ms.milestonesOf(FRESH, owner(NONE), true, null, { rejected: true }).report).toBe('progress');
    expect(ms.milestonesOf(FRESH, owner(NONE), true, null, { recentRejection: rejection }).report).toBe('progress');
    expect(ms.milestonesOf(FRESH, owner(NONE), true, null, { recentRejection: rejection }).recentRejection).toEqual(rejection);
    expect(ms.milestonesOf({ ...FRESH, widget_first_seen_at: '2026-10-20T08:00:00Z' }, owner(NONE), false).report).toBe('progress');
    expect(ms.milestonesOf({ ...SENT, widget_first_seen_at: '2026-10-20T08:00:00Z' }, owner(NONE), false).report).toBe('done');
  });

  it('lists the hosts the app allows', () => {
    expect(ms.milestonesOf({ ...FRESH, domains: 'localhost, app.example.com ,' }, owner(NONE), false).domains).toEqual(['localhost', 'app.example.com']);
    expect(ms.milestonesOf(FRESH, owner(NONE), false).domains).toEqual([]);
  });

  it('keeps analysis todo with no note until a report exists', () => {
    const result = ms.milestonesOf(FRESH, owner(NONE), false);
    expect(result.analysis).toBe('todo');
    expect(result.analysisNote).toBeNull();
    expect(ms.milestonesOf({ ...FRESH, distill_enabled: false }, owner(NONE), false).analysisNote).toBeNull();
  });

  it('marks analysis done when an insight exists and drops the note', () => {
    const result = ms.milestonesOf(DONE, owner(NONE), true);
    expect(result.analysis).toBe('done');
    expect(result.analysisNote).toBeNull();
  });

  it.each([
    ['pending', 'progress', 'running'],
    ['processing', 'progress', 'running'],
    ['failed', 'todo', 'not-run'],
    ['skipped', 'todo', 'not-run'],
    ['done', 'todo', 'not-run'],
    ['mystery', 'todo', 'not-run'],
    [null, 'todo', 'not-run']
  ] as const)('first report %s with analysis on gives %s and note %s', (state, analysis, note) => {
    const result = ms.milestonesOf(SENT, owner(NONE), true, { id: 'r1', state });
    expect(result.analysis).toBe(analysis);
    expect(result.analysisNote).toBe(note);
    expect(result.firstReportId).toBe('r1');
  });

  it('gives not-run without a report id when the first report is unknown', () => {
    const result = ms.milestonesOf(SENT, owner(NONE), true);
    expect(result.analysis).toBe('todo');
    expect(result.analysisNote).toBe('not-run');
    expect(result.firstReportId).toBeNull();
  });

  it('says off when analysis is disabled, whatever the state, and never progress', () => {
    const off = { ...SENT, distill_enabled: false };
    for (const state of ['pending', 'processing', 'failed', 'skipped', null]) {
      const result = ms.milestonesOf(off, owner(NONE), true, { id: 'r1', state });
      expect(result.analysis).toBe('todo');
      expect(result.analysisNote).toBe('off');
    }
  });

  it('treats a missing distill_enabled as on', () => {
    const result = ms.milestonesOf({ first_submission_at: SENT.first_submission_at, first_insight_at: null }, owner(NONE), true, { id: 'r1', state: 'pending' });
    expect(result.analysis).toBe('progress');
    expect(result.analysisNote).toBe('running');
  });

  it.each([
    [null, 'unknown'],
    [ACTIVE, 'done'],
    [IDLE, 'done'],
    [READY, 'progress'],
    [NONE, 'todo']
  ] as const)('agent %j -> %s', (agent, expected) => {
    expect(ms.milestonesOf(SENT, owner(agent), true).agent).toBe(expected);
  });
});

describe('milestonesOf viewers', () => {
  it('gives a member no agent cell and an owner whose agent is unknown a distinct unknown cell', () => {
    expect(ms.milestonesOf(SENT, MEMBER, true).agent).toBeNull();
    expect(ms.milestonesOf(SENT, owner(null), true).agent).toBe('unknown');
  });

  it('re-derives only an owner agent cell when the agent arrives', () => {
    const unknown = ms.milestonesOf(SENT, owner(null), true);
    expect(ms.milestonesWithAgent(unknown, NONE).agent).toBe('todo');
    expect(ms.milestonesWithAgent(unknown, ACTIVE).agent).toBe('done');
    const member = ms.milestonesOf(SENT, MEMBER, true);
    expect(ms.milestonesWithAgent(member, ACTIVE)).toBe(member);
  });
});

describe('milestonesComplete', () => {
  it('is never true while the owner agent is unknown', () => {
    expect(ms.milestonesComplete(ms.milestonesOf(DONE, owner(null), true))).toBe(false);
  });

  it('is true only when every non-null milestone is done', () => {
    expect(ms.milestonesComplete(ms.milestonesOf(DONE, owner(ACTIVE), true))).toBe(true);
    expect(ms.milestonesComplete(ms.milestonesOf(DONE, MEMBER, false))).toBe(true);
    expect(ms.milestonesComplete(ms.milestonesOf(DONE, owner(READY), true))).toBe(false);
    expect(ms.milestonesComplete(ms.milestonesOf(SENT, owner(ACTIVE), true))).toBe(false);
    expect(ms.milestonesComplete(ms.milestonesOf(FRESH, owner(NONE), false))).toBe(false);
  });
});

function strip(project: Parameters<Milestones['milestonesOf']>[0], agent: AgentConnectionState | null | 'member', tokenReady: boolean, firstReport?: { id: string; state: string | null } | null): HTMLElement | null {
  return ms.milestoneStrip(ms.milestonesOf(project, agent === 'member' ? MEMBER : owner(agent), tokenReady, firstReport), LINKS);
}

function cells(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>('.cxk-milestone'));
}

function glyphWord(cell: HTMLElement): string {
  return cell.querySelector('.cxk-sr')!.textContent!;
}

describe('milestoneStrip', () => {
  it('is null when everything is done', () => {
    expect(strip(DONE, ACTIVE, true)).toBeNull();
    expect(strip(DONE, 'member', false)).toBeNull();
  });

  it('is a labelled section of three cells with step numbers, labels and glyphs', () => {
    const node = strip(FRESH, NONE, false)!;
    expect(node.tagName).toBe('SECTION');
    expect(node.getAttribute('aria-label')).toBe('setup');
    expect(node.classList.contains('cxk-milestones')).toBe(true);
    const all = cells(node);
    expect(all).toHaveLength(3);
    expect(all.map((cell) => cell.querySelector('.cxk-milestone-step')!.textContent)).toEqual(['01', '02', '03']);
    expect(all.map((cell) => cell.querySelector('.cxk-milestone-label')!.textContent)).toEqual(['widget sent a report', 'AI analysed it', 'agent connected']);
    expect(all.map((cell) => cell.querySelector('.cxk-milestone-glyph')!.textContent)).toEqual(['○', '○', '○']);
    expect(all.map(glyphWord)).toEqual(['not started', 'not started', 'not started']);
  });

  it('shows ✓ for done, … for in progress and ○ for todo, with the agent tick in the agent class', () => {
    const node = strip({ ...SENT }, ACTIVE, true, { id: 'r1', state: 'pending' })!;
    const all = cells(node);
    expect(all.map((cell) => cell.querySelector('.cxk-milestone-glyph')!.textContent)).toEqual(['✓', '…', '✓']);
    expect(all.map(glyphWord)).toEqual(['done', 'in progress', 'done']);
    expect(all[0].querySelector('.agent-milestone-done')).toBeNull();
    expect(all[2].querySelector('.agent-milestone-done')).not.toBeNull();
    expect(all[2].querySelector('.agent-milestone-done')!.textContent).toBe('✓');
  });

  it('shows two cells for a member', () => {
    const node = strip(FRESH, 'member', false)!;
    expect(cells(node)).toHaveLength(2);
    expect(node.textContent).not.toContain('agent connected');
  });

  it('shows three cells for an owner whose agent is unknown, with a checking cell and no connect step', () => {
    const node = strip(DONE, null, true)!;
    expect(node).not.toBeNull();
    const all = cells(node);
    expect(all).toHaveLength(3);
    expect(all[2].dataset.state).toBe('unknown');
    expect(all[2].textContent).toContain('agent connected');
    expect(all[2].querySelector('.cxk-milestone-glyph')!.textContent).toBe('·');
    expect(all[2].textContent).toContain('checking');
    expect(node.querySelector('.cxk-milestone-action')).toBeNull();
  });

  it('offers install the widget as the primary while no token exists', () => {
    const node = strip(FRESH, NONE, false)!;
    const primary = node.querySelector<HTMLAnchorElement>('a.ui-btn-primary')!;
    expect(primary.textContent).toContain('install the widget');
    expect(primary.getAttribute('href')).toBe(LINKS.install);
    expect(primary.hasAttribute('data-cx-nav')).toBe(true);
    expect(node.querySelectorAll('.ui-btn-primary')).toHaveLength(1);
  });

  it('offers send a test report once a token is ready', () => {
    const primary = strip(FRESH, NONE, true)!.querySelector<HTMLAnchorElement>('a.ui-btn-primary')!;
    expect(primary.textContent).toContain('send a test report');
    expect(primary.getAttribute('href')).toBe(LINKS.install);
  });

  it('keeps the first step at ○ with a token and nothing else, and shows … once the widget has loaded', () => {
    const glyph = (project: Parameters<Milestones['milestonesOf']>[0]): string => cells(strip(project, NONE, true)!)[0].querySelector('.cxk-milestone-glyph')!.textContent!;
    expect(glyph(FRESH)).toBe('○');
    expect(glyph({ ...FRESH, widget_first_seen_at: '2026-10-20T08:00:00Z' })).toBe('…');
  });

  it('says analysing only when the first report is pending or processing', () => {
    const node = strip(SENT, NONE, true, { id: 'r1', state: 'processing' })!;
    expect(node.querySelector('.ui-btn-primary')).toBeNull();
    expect(node.querySelector('.cxk-milestone-note')!.textContent).toBe('… analysing your first report');
  });

  it('says analysis is off with a link to the AI settings and no primary', () => {
    const node = strip({ ...SENT, distill_enabled: false }, NONE, true, { id: 'r1', state: 'pending' })!;
    const note = node.querySelector('.cxk-milestone-note')!;
    expect(note.textContent).toBe('AI analysis is off for this app · turn it on');
    const link = note.querySelector('a')!;
    expect(link.textContent).toBe('turn it on');
    expect(link.getAttribute('href')).toBe(LINKS.ai);
    expect(link.hasAttribute('data-cx-nav')).toBe(true);
    expect(node.querySelector('.ui-btn-primary')).toBeNull();
    expect(node.textContent).not.toContain('analysing');
  });

  it.each(['skipped', 'failed'])('never claims analysis is running for a %s first report and links to that report', (state) => {
    const node = strip(SENT, NONE, true, { id: 'r9', state })!;
    const note = node.querySelector('.cxk-milestone-note')!;
    expect(note.textContent).toBe('AI analysis did not run on your first report · see why');
    expect(note.querySelector('a')!.getAttribute('href')).toBe(LINKS.report('r9'));
    expect(node.textContent).not.toContain('analysing');
    expect(node.querySelector('.ui-btn-primary')).toBeNull();
  });

  it('shows the not-run line without a link when the first report id is unknown', () => {
    const note = strip(SENT, NONE, true)!.querySelector('.cxk-milestone-note')!;
    expect(note.textContent).toBe('AI analysis did not run on your first report');
    expect(note.querySelector('a')).toBeNull();
  });

  it('offers connect claude code once the report and the analysis are done', () => {
    const node = strip(DONE, NONE, true)!;
    const primary = node.querySelector<HTMLAnchorElement>('a.ui-btn-primary')!;
    expect(primary.textContent).toContain('connect claude code');
    expect(primary.getAttribute('href')).toBe(LINKS.agent);
    expect(primary.hasAttribute('data-cx-nav')).toBe(true);
    expect(node.querySelector('.cxk-milestone-note')).toBeNull();
  });
});

describe('milestone storage', () => {
  it('remembers completion per app', () => {
    expect(ms.milestonesDismissed('p1')).toBe(false);
    ms.rememberMilestonesDone('p1');
    expect(localStorage.getItem('testosaurus.milestones.done.p1')).toBe('1');
    expect(ms.milestonesDismissed('p1')).toBe(true);
    expect(ms.milestonesDismissed('p2')).toBe(false);
  });

  it('tolerates a storage that throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    });
    expect(() => ms.rememberMilestonesDone('p1')).not.toThrow();
    expect(ms.milestonesDismissed('p1')).toBe(false);
  });
});

describe('loadMilestones', () => {
  function project(overrides: Record<string, unknown>): Record<string, unknown> {
    return { id: 'p1', name: 'Demo', created_at: '2026-01-01T00:00:00Z', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true, distill_enabled: true, first_submission_at: null, first_insight_at: null, ...overrides };
  }

  function listOf(items: Array<Record<string, unknown>>): Record<string, unknown> {
    return { items, ids: items.map((item) => item.id), total: items.length, reportTotal: items.length, page: 1, perPage: 1, stats: { total: items.length, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } };
  }

  function paths(fixture: ReturnType<typeof createFixture>): string[] {
    return fixture.requests.map((request) => request.url);
  }

  it('reads the app, the tokens and the install status when no report has arrived', async () => {
    const fixture = createFixture({ projects: [project({})] });
    fixture.responses['/api/projects/p1/tokens'] = { items: [{ id: 't1', revoked_at: '2026-02-01T00:00:00Z' }, { id: 't2', revoked_at: null }] };
    fixture.responses['/api/projects/p1/install-status'] = { rejection: null, recentRejection: null, firstReport: null };
    installFetch(fixture);
    const result = await ms.loadMilestones('p1', NONE, { owner: true });
    await settle();
    expect(paths(fixture).some((path) => path.startsWith('/api/issues'))).toBe(false);
    expect(paths(fixture)).toContain('/api/projects');
    expect(paths(fixture)).toContain('/api/projects/p1/tokens');
    expect(paths(fixture).filter((path) => path === '/api/projects/p1/install-status')).toHaveLength(1);
    expect(result.report).toBe('todo');
    expect(result.tokenReady).toBe(true);
    expect(result.firstReportId).toBeNull();
    expect(result.agent).toBe('todo');
  });

  it('shows the report step in progress when the install status records a rejection', async () => {
    const rejection = { code: 'cors_origin', host: '127.0.0.1', at: '2026-10-20T09:00:00Z' };
    const fixture = createFixture({ projects: [project({})] });
    fixture.responses['/api/projects/p1/install-status'] = { rejection, recentRejection: rejection, firstReport: null };
    installFetch(fixture);
    const result = await ms.loadMilestones('p1', NONE, { owner: true });
    expect(result.report).toBe('progress');
    expect(result.recentRejection).toEqual(rejection);
  });

  it('keeps the report step todo when the install status cannot be read, and skips it for members and for apps with a report', async () => {
    const broken = createFixture({ projects: [project({})], route: ({ url }) => (url.pathname === '/api/projects/p1/install-status' ? { status: 500, data: { error: 'down' } } : undefined) });
    installFetch(broken);
    expect((await ms.loadMilestones('p1', NONE, { owner: true })).report).toBe('todo');
    const member = createFixture({ projects: [project({})] });
    installFetch(member);
    await ms.loadMilestones('p1', null, { owner: false });
    expect(member.requests.some((request) => request.url.includes('install-status'))).toBe(false);
    const sent = createFixture({ projects: [project({ first_submission_at: '2026-10-01T10:00:00Z' })] });
    installFetch(sent);
    await ms.loadMilestones('p1', NONE, { owner: true });
    expect(sent.requests.some((request) => request.url.includes('install-status'))).toBe(false);
  });

  it('reports no token ready when every token is revoked, and skips tokens for members', async () => {
    const owner = createFixture({ projects: [project({})] });
    owner.responses['/api/projects/p1/tokens'] = { items: [{ id: 't1', revoked_at: '2026-02-01T00:00:00Z' }] };
    installFetch(owner);
    expect((await ms.loadMilestones('p1', NONE, { owner: true })).tokenReady).toBe(false);
    const member = createFixture({ projects: [project({})] });
    installFetch(member);
    const result = await ms.loadMilestones('p1', null, { owner: false });
    expect(member.requests.some((request) => request.url.includes('/tokens'))).toBe(false);
    expect(result.tokenReady).toBe(false);
    expect(result.agent).toBeNull();
  });

  it('requests the first report only when the report is done and the insight is not', async () => {
    const fixture = createFixture({ projects: [project({ first_submission_at: '2026-10-01T10:00:00Z' })] });
    fixture.responses['/api/issues'] = listOf([{ id: 'r7', distill_state: 'skipped', status: 'new' }]);
    installFetch(fixture);
    const result = await ms.loadMilestones('p1', NONE, { owner: true });
    const issueRequests = fixture.requests.filter((request) => request.url.startsWith('/api/issues'));
    expect(issueRequests).toHaveLength(1);
    expect(Object.fromEntries(new URL(issueRequests[0].url, 'http://x').searchParams)).toEqual({ project: 'p1', sort: 'created', dir: 'asc', perPage: '1' });
    expect(result.firstReportId).toBe('r7');
    expect(result.analysis).toBe('todo');
    expect(result.analysisNote).toBe('not-run');
  });

  it('reads a pending first report as analysing', async () => {
    const fixture = createFixture({ projects: [project({ first_submission_at: '2026-10-01T10:00:00Z' })] });
    fixture.responses['/api/issues'] = listOf([{ id: 'r7', distill_state: 'pending', status: 'new' }]);
    installFetch(fixture);
    const result = await ms.loadMilestones('p1', NONE, { owner: true });
    expect(result.analysis).toBe('progress');
    expect(result.analysisNote).toBe('running');
  });

  it('does not request the first report when the insight exists or no report exists', async () => {
    const analysed = createFixture({ projects: [project({ first_submission_at: '2026-10-01T10:00:00Z', first_insight_at: '2026-10-01T10:01:00Z' })] });
    installFetch(analysed);
    const result = await ms.loadMilestones('p1', ACTIVE, { owner: true });
    expect(analysed.requests.some((request) => request.url.startsWith('/api/issues'))).toBe(false);
    expect(ms.milestonesComplete(result)).toBe(true);
    const empty = createFixture({ projects: [project({})] });
    installFetch(empty);
    await ms.loadMilestones('p1', NONE, { owner: false });
    expect(empty.requests.some((request) => request.url.startsWith('/api/issues'))).toBe(false);
  });

  it('passes the abort signal to the first report request', async () => {
    const fixture = createFixture({ projects: [project({ first_submission_at: '2026-10-01T10:00:00Z' })] });
    fixture.responses['/api/issues'] = listOf([{ id: 'r7', distill_state: 'failed' }]);
    installFetch(fixture);
    const original = globalThis.fetch;
    const signals: Array<AbortSignal | null | undefined> = [];
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/issues')) signals.push(init?.signal);
      return original(input, init);
    }) as typeof fetch;
    const controller = new AbortController();
    await ms.loadMilestones('p1', NONE, { owner: true, signal: controller.signal });
    expect(signals).toEqual([controller.signal]);
  });

  it('does not start the first report request once the signal is aborted', async () => {
    const fixture = createFixture({ projects: [project({ first_submission_at: '2026-10-01T10:00:00Z' })] });
    fixture.responses['/api/issues'] = listOf([{ id: 'r7', distill_state: 'failed' }]);
    installFetch(fixture);
    const original = globalThis.fetch;
    const requested: string[] = [];
    const controller = new AbortController();
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      requested.push(String(input));
      if (String(input).includes('/api/projects')) controller.abort();
      return original(input, init);
    }) as typeof fetch;
    await expect(ms.loadMilestones('p1', NONE, { owner: true, signal: controller.signal })).rejects.toBeTruthy();
    expect(requested.some((url) => url.includes('/api/issues'))).toBe(false);
  });

  it('rejects when the app is not in the list so the caller can retry', async () => {
    const fixture = createFixture({ projects: [project({ id: 'other' })] });
    installFetch(fixture);
    await expect(ms.loadMilestones('p1', NONE, { owner: true })).rejects.toThrow();
  });

  it('propagates a failed request', async () => {
    const fixture = createFixture({ projects: [project({})] });
    fixture.failPaths = ['/api/projects'];
    installFetch(fixture);
    await expect(ms.loadMilestones('p1', NONE, { owner: true })).rejects.toThrow();
  });
});
