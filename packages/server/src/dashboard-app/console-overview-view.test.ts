// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, issue, settle, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let current: ScreenTest | null = null;

afterEach(async () => {
  vi.useRealTimers();
  await current?.destroy();
  current = null;
});

interface World {
  open: number;
  reports: number;
  critical: number;
  high: number;
  fixes: number;
  week: number;
  weekClosed: number;
  top: Array<Record<string, unknown>>;
  proposed: Array<Record<string, unknown>>;
  recent: Array<Record<string, unknown>>;
  integrations: Record<string, unknown>;
  github: Record<string, unknown>;
  linear: Record<string, unknown>;
  teams: Array<{ id: string; name: string }>;
  failTop: boolean;
}

function world(overrides: Partial<World> = {}): World {
  return {
    open: 0,
    reports: 0,
    critical: 0,
    high: 0,
    fixes: 0,
    week: 0,
    weekClosed: 0,
    top: [],
    proposed: [],
    recent: [],
    integrations: { configured: null, github: null, linear: null },
    github: { repo: '', labels: [] },
    linear: { teamId: '' },
    teams: [],
    failTop: false,
    ...overrides
  };
}

function listBody(total: number, reportTotal: number, items: Array<Record<string, unknown>>, bySeverity: Record<string, number> = {}): unknown {
  return { items, ids: items.map((item) => item.id), total, reportTotal, page: 1, perPage: items.length || 1, stats: { total, byCategory: {}, bySeverity, byProject: {}, byStatus: {} } };
}

function route(fixture: Fixture, data: World): void {
  fixture.route = ({ method, url }) => {
    if (method !== 'GET') return undefined;
    const q = url.searchParams;
    switch (url.pathname) {
      case '/api/issues':
        if (q.get('fix') === 'proposed') return { status: 200, data: listBody(data.fixes, data.fixes, data.proposed) };
        if (q.get('perPage') === '5') return data.failTop ? { status: 500, data: { error: 'down' } } : { status: 200, data: listBody(data.open, data.reports, data.top) };
        if (q.get('sort') === 'created') return { status: 200, data: listBody(data.reports, data.reports, [issue('first')]) };
        return { status: 200, data: listBody(data.open, data.reports, [], { critical: data.critical, high: data.high }) };
      case '/api/submissions':
        return { status: 200, data: { items: [], ids: [], total: q.get('status') === 'open' ? data.week : data.week + data.weekClosed, page: 1, perPage: 1, stats: { total: data.week, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } } };
      case '/api/fixes/recent':
        return { status: 200, data: { items: data.recent } };
      case '/api/integrations':
        return { status: 200, data: data.integrations };
      case '/api/projects/p1/github':
        return { status: 200, data: data.github };
      case '/api/projects/p1/linear':
        return { status: 200, data: data.linear };
      case '/api/integrations/linear/teams':
        return { status: 200, data: { teams: data.teams } };
      default:
        return undefined;
    }
  };
}

function finishedApp(fixture: Fixture): void {
  Object.assign(fixture.projects[0], { first_submission_at: '2026-10-01T10:00:00Z', first_insight_at: '2026-10-01T10:01:00Z', distill_enabled: true });
}

async function mount(data: World, options: Parameters<typeof mountScreenForTest>[1] = {}, prepare?: (fixture: Fixture) => void, beforeMount?: () => void): Promise<ScreenTest> {
  const fixture = options.fixture ?? createFixture();
  route(fixture, data);
  prepare?.(fixture);
  current = await mountScreenForTest(async () => {
    beforeMount?.();
    return (await import('./console-overview-view')).overviewScreen;
  }, { search: '?ui=console&view=overview&project=p1', ...options, fixture });
  await settle(6);
  return current;
}

const q = <T extends Element = HTMLElement>(test: ScreenTest, selector: string): T | null => test.root.querySelector<T>(selector);
const all = (test: ScreenTest, selector: string): HTMLElement[] => Array.from(test.root.querySelectorAll<HTMLElement>(selector));
const requestsTo = (test: ScreenTest, path: string): string[] => test.fixture.requests.filter((request) => request.url.startsWith(path)).map((request) => request.url);

describe('overview requests', () => {
  it('asks for exactly the numbers it shows', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    const test = await mount(world({ open: 3, reports: 8 }), {}, finishedApp);
    expect(requestsTo(test, '/api/issues')).toEqual(expect.arrayContaining([
      '/api/issues?project=p1&status=open&perPage=1',
      '/api/issues?project=p1&status=open&fix=proposed&perPage=100',
      '/api/issues?project=p1&status=open&sort=impact&dir=desc&perPage=5'
    ]));
    expect(requestsTo(test, '/api/submissions')).toEqual(['/api/submissions?project=p1&status=open&from=2026-10-13&perPage=1']);
    expect(requestsTo(test, '/api/fixes/recent')).toEqual(['/api/fixes/recent?project=p1&limit=5']);
  });

  it('renders the page header with the lower case app name and no subtitle', async () => {
    const test = await mount(world());
    expect(text(q(test, 'h1'))).toBe('›overview');
    expect(text(q(test, '.ui-page-scope'))).toBe('demo');
    expect(q(test, '.ui-page-description')).toBeNull();
  });

  it('shows a skeleton with aria-busy while loading and removes it afterwards', async () => {
    const fixture = createFixture();
    fixture.hold = ['/api/issues'];
    route(fixture, world());
    current = await mountScreenForTest(async () => (await import('./console-overview-view')).overviewScreen, { search: '?ui=console&view=overview&project=p1', fixture });
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(q(current, '[aria-busy="true"] .skel')).not.toBeNull();
    for (const held of fixture.held.splice(0)) held.release();
    await settle(8);
    await new Promise((resolve) => setTimeout(resolve, 450));
    await settle(4);
    expect(q(current, '[aria-busy="true"]')).toBeNull();
    expect(q(current, '.cxo-stat')).not.toBeNull();
  });
});

describe('overview stats', () => {
  it('shows three stats with one layout and their links', async () => {
    const test = await mount(world({ open: 8, reports: 12, critical: 1, high: 2, fixes: 2, week: 5 }), {}, finishedApp);
    const stats = all(test, '.cxo-stat');
    expect(stats).toHaveLength(3);
    expect(stats.map((stat) => text(stat.querySelector('.cxo-stat-eyebrow')))).toEqual(['open issues', 'new reports this week', 'fixes waiting for review']);
    expect(stats.map((stat) => text(stat.querySelector('.cxo-stat-num')))).toEqual(['8', '5', '2']);
    const links = stats.map((stat) => stat.querySelector<HTMLAnchorElement>('a.cxo-stat-link')!);
    expect(links.map((link) => text(link))).toEqual(['view inbox →', 'view →', 'review →']);
    expect(links.every((link) => link.getAttribute('data-cx-nav') === 'exact')).toBe(true);
    expect(new URL(links[0].href).searchParams.get('view')).toBe('inbox');
    expect(new URL(links[0].href).searchParams.get('status')).toBeNull();
    const reports = new URL(links[1].href).searchParams;
    expect([reports.get('display'), reports.get('status')]).toEqual(['reports', null]);
    expect(reports.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new URL(links[2].href).searchParams.get('fix')).toBe('proposed');
    expect(test.root.textContent).not.toContain('Review new feedback');
  });

  it('counts the week on reports in open issues, so the card agrees with the headline when a sixth report sits in a resolved issue', async () => {
    const test = await mount(world({ open: 5, reports: 5, week: 5, weekClosed: 1 }), {}, finishedApp);
    expect(text(q(test, '.cxk-brief'))).toContain('5 reports, grouped into 5 issues');
    expect(text(all(test, '.cxo-stat')[1].querySelector('.cxo-stat-num'))).toBe('5');
  });

  it('adds the critical line only when something is critical', async () => {
    const test = await mount(world({ open: 8, reports: 12, critical: 1 }), {}, finishedApp);
    expect(text(q(test, '.cxo-stat-critical'))).toBe('1 critical');
    expect(all(test, '.cxo-stat-critical')).toHaveLength(1);
    const none = await mount(world({ open: 8, reports: 12 }), {}, finishedApp);
    expect(q(none, '.cxo-stat-critical')).toBeNull();
  });

  it('marks the fix numeral green above zero and muted at zero', async () => {
    const some = await mount(world({ open: 1, reports: 1, fixes: 2 }), {}, finishedApp);
    expect(q(some, '.cxo-stat-num.fix-count')).not.toBeNull();
    expect(text(q(some, '.cxo-stat-num.fix-count'))).toBe('2');
    const zero = await mount(world({ open: 1, reports: 1 }), {}, finishedApp);
    expect(q(zero, '.fix-count')).toBeNull();
    expect(text(all(zero, '.cxo-stat-num')[2])).toBe('0');
  });

  it('writes the briefing sentence with links into the inbox', async () => {
    const test = await mount(world({ open: 3, reports: 8, critical: 1, high: 1, fixes: 1, proposed: [{ ...issue('f1'), fix_state: 'proposed', fix_agent: 'claude code' }] }), {}, finishedApp);
    const sentence = q(test, '.cxk-brief')!;
    expect(text(sentence)).toBe('8 reports, grouped into 3 issues. 1 critical, 1 high. claude code proposed 1 fix.');
    const hrefs = Array.from(sentence.querySelectorAll<HTMLAnchorElement>('a')).map((link) => new URL(link.href).searchParams);
    expect(hrefs[0].get('display')).toBe('reports');
    expect(hrefs[2].get('severity')).toBe('critical');
    expect(hrefs[3].get('severity')).toBe('high');
    expect(hrefs[4].get('fix')).toBe('proposed');
  });
});

describe('top issues', () => {
  const top = [
    { ...issue('a1', 'Checkout button does nothing'), severity: 'critical', report_count: 4 },
    { ...issue('a2', 'Slow search'), severity: 'low', report_count: 1, fix_state: 'proposed', fix_agent: 'claude code' },
    { ...issue('a3', 'Report awaiting'), severity: null, title: null, raw_preview: 'raw words', report_count: 2 }
  ];

  it('renders compact rows that open the issue as a page', async () => {
    const test = await mount(world({ open: 8, reports: 12, top }), {}, finishedApp);
    const rows = all(test, 'a.cxo-issue');
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.getAttribute('data-cx-nav') === '')).toBe(true);
    const url = new URL((rows[0] as HTMLAnchorElement).href);
    expect([url.searchParams.get('view'), url.searchParams.get('id')]).toEqual(['inbox', 'a1']);
    expect(text(rows[0].querySelector('.cxo-issue-title'))).toBe('Checkout button does nothing');
    expect(rows[0].classList.contains('ui-rail-critical')).toBe(true);
    expect(text(rows[0].querySelector('.ui-sev'))).toBe('critical');
    expect(text(rows[0].querySelector('.ui-count'))).toBe('4reports');
    expect(rows[0].querySelector('.agent-chip-none')).not.toBeNull();
    expect(text(rows[1].querySelector('.ui-sev'))).toBe('low');
    expect(rows[1].querySelector('.agent-chip-proposed')).not.toBeNull();
    expect(text(rows[2].querySelector('.cxo-sev-none'))).toBe('—');
    expect(text(rows[2].querySelector('.cxo-issue-title'))).toBe('raw words');
  });

  it('shows a no-fix chip once an agent is connected', async () => {
    const test = await mount(world({ open: 1, reports: 1, top: [top[0]] }), { snapshot: { agent: { kind: 'active', agent: 'claude code', ago: '3 min' } } }, finishedApp);
    expect(q(test, 'a.cxo-issue .agent-chip-no-fix')).not.toBeNull();
  });

  it('links to the whole open list with the true count', async () => {
    const test = await mount(world({ open: 8, reports: 12, top }), {}, finishedApp);
    const footer = q<HTMLAnchorElement>(test, '.cxo-top-all')!;
    expect(text(footer)).toBe('all 8 open issues →');
    expect(footer.getAttribute('data-cx-nav')).toBe('exact');
  });

  it('says there are no open issues when reports exist but none is open', async () => {
    const test = await mount(world({ open: 0, reports: 0 }), {}, finishedApp);
    expect(text(q(test, '.cxo-top'))).toContain('No open issues.');
    expect(q(test, '.cxo-top-all')).toBeNull();
  });

  it('shows nothing in the card while the app has no reports yet', async () => {
    const test = await mount(world());
    expect(q(test, '.cxk-milestones')).not.toBeNull();
    expect(q(test, '.cxo-top')).toBeNull();
  });
});

describe('agent card', () => {
  const recent = [
    { id: 'x1', issueId: 'abc123zz', submissionId: 'r1', title: 'Broken', state: 'proposed', agent: 'claude code', createdAt: '2026-10-17T12:00:00Z' },
    { id: 'x2', issueId: 'def456zz', submissionId: null, title: null, state: 'shipped', agent: null, createdAt: '2026-10-19T11:00:00Z' },
    { id: 'x3', issueId: 'ghi789zz', submissionId: 'r3', title: 'Slow', state: 'proposed', agent: 'triage key', client: 'codex', createdAt: '2026-10-19T11:30:00Z' }
  ];

  it('shows the connection chip and the recorded fixes as log lines', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    const test = await mount(world({ open: 1, reports: 1, recent }), { snapshot: { agent: { kind: 'active', agent: 'claude code', ago: '3 min' } } }, finishedApp);
    const card = q(test, '#cxo-agent')!;
    expect(text(card.querySelector('h2'))).toBe('Agent');
    expect(text(card.querySelector('.agent-connection'))).toBe('●claude code · active 3 min ago');
    const lines = Array.from(card.querySelectorAll<HTMLElement>('li.cxo-log'));
    expect(lines.map((line) => text(line))).toEqual([
      '✓ claude code proposed a fix for ISS-ABC123 · 2 d ago',
      '✓ your agent shipped a fix for ISS-DEF456 · 1 h ago',
      '✓ codex proposed a fix for ISS-GHI789 · 30 min ago'
    ]);
    expect(lines[0].querySelector('.fix-mark')).not.toBeNull();
    expect(text(lines[0].querySelector('.fix-word'))).toBe('proposed a fix');
    const link = lines[0].querySelector<HTMLAnchorElement>('a')!;
    expect(text(link)).toBe('ISS-ABC123');
    expect(new URL(link.href).searchParams.get('id')).toBe('r1');
    expect(lines[1].querySelector('a')).toBeNull();
  });

  it('points the chip at the agent settings when no agent is connected', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), {}, finishedApp);
    const chip = q<HTMLAnchorElement>(test, '#cxo-agent a.agent-connection')!;
    expect(text(chip)).toBe('○no agent · connect');
    const url = new URL(chip.href);
    expect([url.searchParams.get('view'), url.searchParams.get('section')]).toEqual(['settings', 'agent']);
  });

  it('explains how to get the first fix when none is recorded', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), {}, finishedApp);
    expect(text(q(test, '#cxo-agent'))).toContain('No fixes recorded yet. Ask your agent to run /mcp__testosaurus__fix_top_issue.');
    expect(q(test, '#cxo-agent li')).toBeNull();
  });
});

describe('send issues to', () => {
  const dest = (test: ScreenTest): string[] => all(test, '#cxo-send a.cxo-dest').map((row) => text(row));

  it('reads not connected for both trackers and links to the integrations settings', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), {}, finishedApp);
    expect(dest(test)).toEqual(['GitHub · not connected · connect', 'Linear · not connected · connect']);
    const url = new URL(all(test, '#cxo-send a.cxo-dest')[0].getAttribute('href')!, 'http://x');
    expect([url.searchParams.get('view'), url.searchParams.get('section')]).toEqual(['settings', 'integrations']);
    expect(text(q(test, '#cxo-send h2'))).toBe('Send issues to');
  });

  it('names the repository and the team when connected', async () => {
    const test = await mount(world({
      open: 1,
      reports: 1,
      integrations: { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: { maskedToken: 'y', teamId: 't9' } },
      github: { repo: 'acme/shop', labels: [] },
      linear: { teamId: 't1' },
      teams: [{ id: 't1', name: 'Platform' }]
    }), {}, finishedApp);
    expect(dest(test)).toEqual(['GitHub · connected · acme/shop', 'Linear · connected · Platform']);
    expect(requestsTo(test, '/api/integrations/linear/teams')).toHaveLength(1);
  });

  it('asks to choose a repository or a team when the app has none', async () => {
    const test = await mount(world({
      open: 1,
      reports: 1,
      integrations: { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: { maskedToken: 'y', teamId: 't9' } }
    }), {}, finishedApp);
    expect(dest(test)).toEqual(['GitHub · connected · choose a repository', 'Linear · connected · choose a team']);
    expect(requestsTo(test, '/api/integrations/linear/teams')).toHaveLength(0);
  });

  it('falls back to a neutral label when the team name cannot be read', async () => {
    const data = world({ open: 1, reports: 1, integrations: { configured: 'linear', github: null, linear: { maskedToken: 'y', teamId: 't9' } }, linear: { teamId: 't1' } });
    const test = await mount(data, {}, (f) => {
      finishedApp(f);
      const base = f.route!;
      f.route = (request) => request.url.pathname === '/api/integrations/linear/teams' ? { status: 500, data: { error: 'down' } } : base(request);
    });
    expect(dest(test)[1]).toBe('Linear · connected · Linear team');
  });

  it('shows one tracker as unavailable when only its request fails and keeps the other', async () => {
    const data = world({
      open: 1,
      reports: 1,
      integrations: { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: { maskedToken: 'y', teamId: 't1' } },
      linear: { teamId: 't1' },
      teams: [{ id: 't1', name: 'Platform' }]
    });
    const test = await mount(data, {}, (f) => {
      finishedApp(f);
      const base = f.route!;
      f.route = (request) => request.url.pathname === '/api/projects/p1/github' ? { status: 500, data: { error: 'down' } } : base(request);
    });
    expect(dest(test)).toEqual(['GitHub · unavailable', 'Linear · connected · Platform']);
    expect(q(test, '#cxo-send .ui-error')).toBeNull();
  });

  it('comes before the agent card until an agent is connected and after it once one is', async () => {
    const before = await mount(world({ open: 1, reports: 1 }), {}, finishedApp);
    const idsBefore = all(before, '#cxo-send, #cxo-agent').map((node) => node.id);
    expect(idsBefore).toEqual(['cxo-send', 'cxo-agent']);
    const after = await mount(world({ open: 1, reports: 1 }), { snapshot: { agent: { kind: 'idle', agent: 'claude code', ago: '2 d' } } }, finishedApp);
    expect(all(after, '#cxo-send, #cxo-agent').map((node) => node.id)).toEqual(['cxo-agent', 'cxo-send']);
  });
});

describe('milestones', () => {
  it('shows the strip with the install button as the one primary until setup is done', async () => {
    const test = await mount(world());
    expect(q(test, '.cxk-milestones')).not.toBeNull();
    const primaries = all(test, '.ui-btn-primary');
    expect(primaries.map((node) => text(node))).toEqual(['install the widget']);
    const href = new URL((primaries[0] as HTMLAnchorElement).href);
    expect([href.searchParams.get('view'), href.searchParams.get('section')]).toEqual(['settings', 'install']);
  });

  it('hides the strip and remembers it when setup is complete', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), { snapshot: { agent: { kind: 'active', agent: 'claude code', ago: '1 min' } } }, finishedApp);
    expect(q(test, '.cxk-milestones')).toBeNull();
    expect(localStorage.getItem('testosaurus.milestones.done.p1')).toBe('1');
  });

  it('never shows the strip once it was remembered, and does not ask for it', async () => {
    const test = await mount(world(), {}, undefined, () => localStorage.setItem('testosaurus.milestones.done.p1', '1'));
    expect(q(test, '.cxk-milestones')).toBeNull();
    expect(requestsTo(test, '/api/projects/p1/tokens')).toHaveLength(0);
  });

  it('gives an owner three cells when the status is still loading and fills the agent cell in when it arrives, remembering nothing meanwhile', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), { snapshot: { ready: false, agent: null } }, finishedApp);
    const cells = all(test, '.cxk-milestone');
    expect(cells.map((node) => node.dataset.state)).toEqual(['done', 'done', 'unknown']);
    expect(all(test, '.ui-btn-primary')).toHaveLength(0);
    expect(localStorage.getItem('testosaurus.milestones.done.p1')).toBeNull();
    test.setSnapshot({ ready: true, agent: { kind: 'none' } });
    await settle(8);
    expect(all(test, '.cxk-milestone').map((node) => node.dataset.state)).toEqual(['done', 'done', 'todo']);
    expect(all(test, '.cxk-milestones .ui-btn-primary').map((node) => text(node))).toEqual(['connect claude code']);
    expect(localStorage.getItem('testosaurus.milestones.done.p1')).toBeNull();
    test.setSnapshot({ agent: { kind: 'active', agent: 'claude code', ago: '1 min' } });
    await settle(8);
    expect(q(test, '.cxk-milestones')).toBeNull();
    expect(localStorage.getItem('testosaurus.milestones.done.p1')).toBe('1');
  });

  it('gives a fresh owner app three cells while the status is still loading', async () => {
    const test = await mount(world(), { snapshot: { ready: false, agent: null } });
    expect(all(test, '.cxk-milestone')).toHaveLength(3);
  });

  it('picks up an agent that arrived while the setup steps were loading', async () => {
    const fixture = createFixture();
    fixture.hold = ['/api/projects/p1/tokens'];
    route(fixture, world({ open: 1, reports: 1 }));
    finishedApp(fixture);
    current = await mountScreenForTest(async () => (await import('./console-overview-view')).overviewScreen, { search: '?ui=console&view=overview&project=p1', fixture, snapshot: { ready: false, agent: null } });
    await settle(6);
    current.setSnapshot({ ready: true, agent: { kind: 'none' } });
    await settle(4);
    fixture.hold = [];
    for (const held of fixture.held.splice(0)) held.release();
    await settle(10);
    expect(all(current, '.cxk-milestone').map((node) => node.dataset.state)).toEqual(['done', 'done', 'todo']);
  });

  it('gives the strip no agent cell to members', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), { member: true, snapshot: { agent: null } }, (f) => {
      Object.assign(f.projects[0], { first_submission_at: '2026-10-01T10:00:00Z', first_insight_at: null, distill_enabled: true });
    });
    expect(all(test, '.cxk-milestone')).toHaveLength(2);
    expect(requestsTo(test, '/api/projects/p1/tokens')).toHaveLength(0);
  });
});

describe('members', () => {
  it('see the same page without an agent chip', async () => {
    const test = await mount(world({ open: 1, reports: 1, top: [{ ...issue('m1'), severity: 'high' }] }), { member: true, snapshot: { agent: null } }, finishedApp);
    expect(q(test, '#cxo-agent .agent-connection')).toBeNull();
    expect(q(test, '#cxo-agent')).not.toBeNull();
    expect(q(test, 'a.cxo-issue')).not.toBeNull();
    expect(q(test, 'a.cxo-issue .agent-chip')).toBeNull();
    expect(q(test, 'a.cxo-issue .cxo-issue-chip')).toBeNull();
    expect(all(test, '#cxo-send, #cxo-agent').map((node) => node.id)).toEqual(['cxo-send', 'cxo-agent']);
  });
});

describe('members and the fix and tracker lines', () => {
  it('shows a member the fix chip in the meta line under the title and keeps the owner chip in its column', async () => {
    const top = [
      { ...issue('m1'), severity: 'high', report_count: 2, fix_state: 'proposed', fix_agent: 'triage key', fix_client: 'claude-code' },
      { ...issue('m2'), severity: 'low', report_count: 1 }
    ];
    const member = await mount(world({ open: 2, reports: 3, top }), { member: true, snapshot: { agent: null } }, finishedApp);
    const rows = all(member, 'a.cxo-issue');
    expect(all(member, 'a.cxo-issue > *')).toHaveLength(6);
    expect(rows[0].classList.contains('cxo-issue-member')).toBe(true);
    expect(text(rows[0].querySelector('.cxo-issue-main .cxo-issue-meta .agent-chip-proposed'))).toBe('●claude-code→fix proposed');
    expect(rows[0].querySelector('.cxo-issue-chip')).toBeNull();
    expect(rows[1].querySelector('.cxo-issue-main')).toBeNull();
    expect(rows[1].querySelector('.agent-chip')).toBeNull();
    const owner = await mount(world({ open: 1, reports: 1, top: [top[0]] }), { snapshot: { agent: { kind: 'idle', agent: 'claude code', ago: '2 d' } } }, finishedApp);
    expect(text(q(owner, 'a.cxo-issue .cxo-issue-chip .agent-chip-proposed'))).toBe('●claude-code→fix proposed');
    expect(q(owner, 'a.cxo-issue .cxo-issue-meta')).toBeNull();
  });

  it('lays every proposed chip out the same way: the agent first, then the fix, then the failed checks', async () => {
    const failing = { ...issue('m1'), severity: 'high', report_count: 2, fix_state: 'proposed', fix_agent: 'triage key', fix_client: 'claude-code', fix_checks: { failed: 1, total: 2 } };
    const passing = { ...issue('m2'), severity: 'low', report_count: 1, fix_state: 'proposed', fix_agent: 'triage key', fix_client: 'claude-code' };
    const owner = await mount(world({ open: 2, reports: 3, top: [failing, passing] }), { snapshot: { agent: { kind: 'idle', agent: 'claude code', ago: '2 d' } } }, finishedApp);
    const lines = (chip: Element | null): string[] => Array.from(chip!.children).map((line) => text(line));
    const chips = all(owner, 'a.cxo-issue .cxo-issue-chip .agent-chip-proposed');
    expect(lines(chips[0])).toEqual(['●claude-code→fix proposed', '✗1 of 2 checks failed']);
    expect(lines(chips[1])).toEqual(['●claude-code→fix proposed']);
    expect(chips[1].querySelector('.agent-line > .agent-name + .agent-state')).not.toBeNull();
    const member = await mount(world({ open: 2, reports: 3, top: [failing] }), { member: true, snapshot: { agent: null } }, finishedApp);
    expect(lines(q(member, 'a.cxo-issue .cxo-issue-meta .agent-chip-proposed'))).toEqual(['●claude-code→fix proposed', '✗1 of 2 checks failed']);
  });

  it('draws the sent-to-tracker chip without a link of its own inside the row link', async () => {
    const sent = { ...issue('s1'), severity: 'high', report_count: 1, status: 'raised', raised_ref: 'https://github.com/acme/app/issues/12' };
    const owner = await mount(world({ open: 1, reports: 1, top: [sent] }), { snapshot: { agent: { kind: 'idle', agent: 'claude code', ago: '2 d' } } }, finishedApp);
    const chip = q(owner, 'a.cxo-issue .cxo-issue-chip .agent-chip-raised');
    expect(text(chip)).toContain('sent to GitHub #12');
    expect(all(owner, 'a.cxo-issue a')).toHaveLength(0);
  });

  it('shows a member the tracker lines read only, without a connect prompt', async () => {
    const member = await mount(world({ open: 1, reports: 1 }), { member: true, snapshot: { agent: null } }, finishedApp);
    expect(all(member, '#cxo-send a.cxo-dest').map((row) => text(row))).toEqual(['GitHub · not connected', 'Linear · not connected']);
    expect(q(member, '#cxo-send .cxo-dest-action')).toBeNull();
  });
});

describe('top issue columns', () => {
  it('gives the count and chip columns fixed widths so every row lines up', async () => {
    const { consoleOverviewStyles } = await import('./console-overview-styles');
    expect(consoleOverviewStyles).toMatch(/\.cxo-issue \{[^}]*grid-template-columns: 104px minmax\(0, 1fr\) 64px 200px;/);
    expect(consoleOverviewStyles).not.toMatch(/\.cxo-issue \{[^}]*grid-template-columns:[^;]*minmax\(132px, auto\)/);
    expect(consoleOverviewStyles).toMatch(/\.cxo-issue-member \{ grid-template-columns: 104px minmax\(0, 1fr\) 64px; \}/);
    expect(consoleOverviewStyles).toMatch(/\.cxo-issue-chip \{[^}]*justify-self: stretch/);
    expect(consoleOverviewStyles).toMatch(/\.cxo-issue \.agent-chip \.agent-line \{[^}]*overflow-wrap: anywhere/);
  });
});

describe('failures', () => {
  it('shows an error block with retry in the card that failed and leaves the rest', async () => {
    const data = world({ open: 3, reports: 8, failTop: true });
    const test = await mount(data, {}, finishedApp);
    expect(q(test, '.cxo-top .load-error')).not.toBeNull();
    expect(all(test, '.load-error')).toHaveLength(1);
    expect(q(test, '.cxo-stat')).not.toBeNull();
    data.failTop = false;
    data.top = [{ ...issue('r1', 'Recovered'), severity: 'high' }];
    q<HTMLButtonElement>(test, '.cxo-top .load-error-retry')!.click();
    await settle(6);
    expect(q(test, '.cxo-top .load-error')).toBeNull();
    expect(text(q(test, '.cxo-issue-title'))).toBe('Recovered');
  });

  it('hands an unauthorised answer to the shell once', async () => {
    const fixture = createFixture();
    route(fixture, world());
    const base = fixture.route!;
    fixture.route = (request) => request.url.pathname.startsWith('/api/issues') || request.url.pathname === '/api/submissions' ? { status: 401, data: { error: 'unauthorized' } } : base(request);
    current = await mountScreenForTest(async () => (await import('./console-overview-view')).overviewScreen, { search: '?ui=console&view=overview&project=p1', fixture });
    await settle(8);
    expect(current.calls.authErrors).toBe(1);
  });
});

describe('refresh', () => {
  it('reloads the stats, top issues and fixes when the open count changes', async () => {
    const data = world({ open: 3, reports: 8, top: [{ ...issue('t1', 'First'), severity: 'high' }] });
    const test = await mount(data, { snapshot: { openIssues: 3 } }, finishedApp);
    expect(text(all(test, '.cxo-stat-num')[0])).toBe('3');
    data.open = 4;
    data.top = [{ ...issue('t2', 'Second'), severity: 'high' }];
    test.setSnapshot({ openIssues: 4 });
    await settle(6);
    expect(text(all(test, '.cxo-stat-num')[0])).toBe('4');
    expect(text(q(test, '.cxo-issue-title'))).toBe('Second');
  });

  it('does nothing when a status poll leaves the open count alone', async () => {
    const test = await mount(world({ open: 3, reports: 8 }), { snapshot: { openIssues: 3 } }, finishedApp);
    const before = test.fixture.requests.length;
    test.setSnapshot({ openIssues: 3 });
    await settle(4);
    expect(test.fixture.requests.length).toBe(before);
  });
});

describe('quiet repaints', () => {
  it('keeps focus on the same issue row when a refresh repaints the card', async () => {
    const data = world({ open: 3, reports: 8, top: [{ ...issue('t1', 'First'), severity: 'high' }, { ...issue('t2', 'Second'), severity: 'high' }] });
    const test = await mount(data, { snapshot: { openIssues: 3 } }, finishedApp);
    const rows = all(test, 'a.cxo-issue');
    rows[1].focus();
    const href = rows[1].getAttribute('href');
    expect((test.root as unknown as ShadowRoot).activeElement).toBe(rows[1]);
    data.open = 4;
    test.setSnapshot({ openIssues: 4 });
    await settle(6);
    const after = (test.root as unknown as ShadowRoot).activeElement;
    expect(after).not.toBe(rows[1]);
    expect(after?.getAttribute('href')).toBe(href);
    expect(after?.classList.contains('cxo-issue')).toBe(true);
  });

  it('refreshes the setup strip when the agent connects while the page is open', async () => {
    const test = await mount(world({ open: 1, reports: 1 }), { snapshot: { agent: { kind: 'none' } } }, (f) => {
      Object.assign(f.projects[0], { first_submission_at: '2026-10-01T10:00:00Z', first_insight_at: '2026-10-01T10:01:00Z', distill_enabled: true });
    });
    expect(q(test, '.agent-milestone-done')).toBeNull();
    expect(text(q(test, '.cxk-milestone-action'))).toBe('connect claude code');
    test.setSnapshot({ agent: { kind: 'active', agent: 'claude code', ago: '1 min' } });
    await settle(8);
    expect(q(test, '.cxk-milestones')).toBeNull();
    expect(localStorage.getItem('testosaurus.milestones.done.p1')).toBe('1');
  });
});

describe('green', () => {
  it('uses no classic overview classes', async () => {
    const test = await mount(world({ open: 1, reports: 1, top: [{ ...issue('z1'), severity: 'high' }] }), {}, finishedApp);
    expect(q(test, '[class*="overview-"]')).toBeNull();
  });
});
