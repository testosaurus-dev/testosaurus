// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, DAY_MS, installFakes, item, lastMainList, listBody, listRequests, mainListRequests, mountInbox, resetFakes, rowsOf, textOf } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
import { bootConsole, createFixture, focusedOrWindow, historyBack, press, settle, shutdown } from './console-test-kit';

let fakes: Fakes;
let current: InboxMount | null = null;

beforeEach(() => {
  fakes = createFakes();
  installFakes(fakes);
});

afterEach(async () => {
  await current?.test.destroy();
  current = null;
  await shutdown();
  resetFakes();
});

async function mount(options: Parameters<typeof mountInbox>[1] = {}): Promise<InboxMount> {
  current = await mountInbox(fakes, options);
  return current;
}

function headLabels(root: ParentNode): string[] {
  return Array.from(root.querySelector('.cxi-head-cells')!.children).map((cell) => textOf(cell));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const MIXED = [
  item('r1', { severity: 'critical', category: 'bug', report_count: 4, title: 'Saving a recipe fails', url: 'https://app.example.com/recipes/new' }),
  item('r2', { severity: 'high', category: 'confusing', report_count: 1, title: 'No way to delete the account', url: 'https://app.example.com/settings' }),
  item('r3', { severity: 'medium', category: 'bug', title: 'Timer keeps running' }),
  item('r4', { severity: 'low', category: 'idea', title: 'Dark mode please' }),
  item('r5', { severity: null, category: null, distill_state: 'pending', title: null, raw_preview: 'It just broke' }),
  item('r6', { severity: null, category: null, distill_state: 'failed', title: null, raw_preview: 'Another one' })
];

describe('the list', () => {
  it('renders a list of rows, each a listitem holding a link and a checkbox outside the link', async () => {
    const { test } = await mount({ items: MIXED });
    const list = test.root.querySelector('[role="list"].cxi-list')!;
    const rows = rowsOf(list);
    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.getAttribute('role')).toBe('listitem');
      const link = row.querySelector('a.cxi-link')!;
      expect(link.querySelector('input')).toBeNull();
      expect(row.querySelector('label.cxi-check input[type="checkbox"]')).not.toBeNull();
    }
    const first = rows[0].querySelector('a.cxi-link')!;
    const href = new URL(first.getAttribute('href')!);
    expect(href.searchParams.get('view')).toBe('inbox');
    expect(href.searchParams.get('id')).toBe('r1');
    expect(href.searchParams.get('project')).toBe('p1');
    expect(first.hasAttribute('data-cx-nav')).toBe(false);
  });

  it('names each checkbox Select and the title, and each link by title, severity word, count and agent state', async () => {
    const { test } = await mount({ items: MIXED, snapshot: { agent: { kind: 'ready' } } });
    const rows = rowsOf(test.root);
    expect(rows[0].querySelector('input')!.getAttribute('aria-label')).toBe('Select Saving a recipe fails');
    expect(rows[0].querySelector('a')!.getAttribute('aria-label')).toBe('Saving a recipe fails, critical, 4 reports, no fix yet');
    expect(rows[1].querySelector('a')!.getAttribute('aria-label')).toBe('No way to delete the account, high, 1 report, no fix yet');
    expect(rows[4].querySelector('a')!.getAttribute('aria-label')).toBe('It just broke, analysing…, 3 reports, no fix yet');
  });

  it('draws the rail for critical, high and medium and not for low or unanalysed rows', async () => {
    const { test } = await mount({ items: MIXED });
    const rows = rowsOf(test.root);
    expect(rows.map((row) => Array.from(row.classList).filter((name) => name.startsWith('ui-rail-')))).toEqual([
      ['ui-rail-critical'],
      ['ui-rail-high'],
      ['ui-rail-medium'],
      [],
      [],
      []
    ]);
    expect(rows[0].classList.contains('ui-rail')).toBe(true);
    expect(rows[3].classList.contains('ui-rail')).toBe(false);
  });

  it('shows the meter and word, and for unanalysed rows a dash with analysing or not analysed', async () => {
    const { test } = await mount({ items: MIXED });
    const rows = rowsOf(test.root);
    expect(textOf(rows[0].querySelector('.cxi-sev'))).toBe('critical');
    expect(rows[0].querySelector('.cxi-sev svg')).not.toBeNull();
    expect(textOf(rows[3].querySelector('.cxi-sev'))).toBe('low');
    expect(textOf(rows[4].querySelector('.cxi-sev-none'))).toBe('—analysing…');
    expect(textOf(rows[5].querySelector('.cxi-sev-none'))).toBe('—not analysed');
    expect(rows[4].querySelector('.cxi-sev-none svg')).toBeNull();
    expect(rows[4].querySelector('.cxi-sev-dash')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows analysing while the analysis is pending or processing and not analysed otherwise', async () => {
    const { test } = await mount({
      items: [
        item('a', { severity: null, distill_state: 'pending' }),
        item('b', { severity: null, distill_state: 'processing' }),
        item('c', { severity: null, distill_state: 'failed' }),
        item('d', { severity: null, distill_state: undefined })
      ]
    });
    expect(rowsOf(test.root).map((row) => textOf(row.querySelector('.cxi-sev-word')))).toEqual(['analysing…', 'analysing…', 'not analysed', 'not analysed']);
  });

  it('says not analysed for a pending row when analysis is switched off for the app, and keeps analysing for a running one', async () => {
    const fixture = createFixture();
    fixture.projects = [{ ...fixture.projects[0], distill_enabled: false }];
    const { test } = await mount({
      fixture,
      items: [item('a', { severity: null, distill_state: 'pending' }), item('b', { severity: null, distill_state: 'processing' })]
    });
    const rows = rowsOf(test.root);
    expect(rows.map((row) => textOf(row.querySelector('.cxi-sev-word')))).toEqual(['not analysed', 'analysing…']);
    expect(rows[0].querySelector('a')!.getAttribute('aria-label')).toContain('not analysed');
  });

  it('keeps analysing for a pending row when analysis is on', async () => {
    const { test } = await mount({ items: [item('a', { severity: null, distill_state: 'pending' })] });
    expect(textOf(rowsOf(test.root)[0].querySelector('.cxi-sev-word'))).toBe('analysing…');
  });

  it('ranks the rows under the priority sort starting at the page offset', async () => {
    const rows = MIXED.slice(0, 3);
    const { test } = await mount({
      items: rows,
      search: '?ui=console&view=inbox&project=p1&page=3&perPage=10',
      route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '10' ? listBody(rows, { total: 40, page: 3, perPage: 10 }) : undefined)
    });
    expect(rowsOf(test.root).map((row) => textOf(row.querySelector('.cxi-rank')))).toEqual(['21', '22', '23']);
  });

  it('ranks from 01 on the first page and leaves the rank out under every other sort', async () => {
    const first = await mount({ items: MIXED.slice(0, 2) });
    expect(rowsOf(first.test.root).map((row) => textOf(row.querySelector('.cxi-rank')))).toEqual(['01', '02']);
    expect(first.test.root.querySelector('.cxi-head-cells')!.textContent).toContain('#');
    for (const sort of ['created', 'first', 'reports']) {
      const other = await mount({ items: MIXED.slice(0, 2), search: `?ui=console&view=inbox&project=p1&sort=${sort}` });
      expect(other.test.root.querySelector('.cxi-rank')).toBeNull();
      expect(other.test.root.querySelector('.cxi-head-cells')!.textContent).not.toContain('#');
      expect(other.test.root.querySelector('.cxi-region')!.hasAttribute('data-ranked')).toBe(false);
    }
  });

  it('writes the issue cell as title, then ID, category tag, path and how long ago, with the exact time in the title', async () => {
    const created = new Date(Date.now() - 2 * DAY_MS).toISOString();
    const { test } = await mount({ items: [item('r1', { issue_id: 'abcdef123', category: 'bug', title: 'Saving a recipe fails', created_at: created, url: 'https://app.example.com/recipes/new' })] });
    const row = rowsOf(test.root)[0];
    expect(textOf(row.querySelector('.cxi-title'))).toBe('Saving a recipe fails');
    const meta = row.querySelector('.cxi-meta')!;
    expect(textOf(meta.querySelector('.cxi-id'))).toBe('ISS-ABCDEF');
    expect(textOf(meta.querySelector('.tag'))).toBe('category [bug]');
    expect(textOf(meta.querySelector('.cxi-path'))).toBe('/recipes/new');
    const ago = meta.querySelector<HTMLElement>('.cxi-ago')!;
    const { exactTime } = await import('./console-issue-model');
    expect(textOf(ago)).toBe('2 d ago');
    expect(ago.title).toBe(exactTime(created));
  });

  it('leaves the tag and the path out when the category or the page is not known', async () => {
    const { test } = await mount({ items: [item('r1', { category: null, url: null })] });
    const meta = rowsOf(test.root)[0].querySelector('.cxi-meta')!;
    expect(meta.querySelector('.tag')).toBeNull();
    expect(meta.querySelector('.cxi-path')).toBeNull();
    expect(meta.querySelector('.cxi-id')).not.toBeNull();
  });

  it('shows the report count with its word', async () => {
    const { test } = await mount({ items: [item('a', { report_count: 4 }), item('b', { report_count: 1 })] });
    expect(rowsOf(test.root).map((row) => textOf(row.querySelector('.cxi-count')))).toEqual(['4reports', '1report']);
  });

});

describe('the agent column', () => {
  it('reads agent with a chip per row when an access key exists', async () => {
    const { test } = await mount({ items: [item('r1'), item('r2', { fix_state: 'proposed', fix_agent: 'claude-code' })], snapshot: { agent: { kind: 'ready' } } });
    expect(headLabels(test.root)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    const rows = rowsOf(test.root);
    expect(textOf(rows[0].querySelector('.cxi-agent'))).toBe('no fix yet');
    expect(textOf(rows[1].querySelector('.cxi-agent'))).toBe('●claude-code→fix proposed');
    expect(rows[0].querySelector('.cxi-agent-last')).toBeNull();
  });

  it('reads last report with the time when there is no key', async () => {
    const { test } = await mount({ items: [item('r1')], snapshot: { agent: { kind: 'none' } } });
    expect(headLabels(test.root)).toEqual(['#', 'severity', 'issue', 'reports', 'last report']);
    const cell = rowsOf(test.root)[0].querySelector('.cxi-agent')!;
    expect(cell.classList.contains('cxi-agent-last')).toBe(true);
    expect(textOf(cell)).toBe('2 d ago');
    expect(cell.querySelector('.agent-chip')).toBeNull();
  });

  it('reads last report for members, whose agent is null', async () => {
    const { test } = await mount({ items: [item('r1')], member: true, snapshot: { agent: null } });
    expect(headLabels(test.root)).toEqual(['#', 'severity', 'issue', 'reports', 'last report']);
    expect(textOf(rowsOf(test.root)[0].querySelector('.cxi-agent'))).toBe('2 d ago');
  });

  it('shows no fix yet, fix shipped, failed checks, resolved, dismissed and sent to a tracker as the chip', async () => {
    const { test } = await mount({
      items: [
        item('a'),
        item('b', { fix_state: 'shipped', fix_agent: 'claude-code' }),
        item('c', { fix_state: 'proposed', fix_agent: 'codex', fix_checks: { failed: 1, total: 2 } }),
        item('d', { status: 'resolved' }),
        item('e', { status: 'dismissed' }),
        item('f', { status: 'raised', raised_ref: 'https://github.com/acme/app/issues/12' })
      ],
      search: '?ui=console&view=inbox&project=p1&status=all',
      snapshot: { agent: { kind: 'active', agent: 'claude-code', ago: '2 min' } }
    });
    const chips = rowsOf(test.root).map((row) => textOf(row.querySelector('.agent-chip')));
    expect(chips).toEqual(['no fix yet', '✓claude-code→fix shipped', '●codex→fix proposed✗1 of 2 checks failed', '✓resolved', 'dismissed', 'sent to GitHub #12↗']);
    expect(test.root.querySelector('.cxi-link a')).toBeNull();
    expect(test.root.querySelectorAll('a a')).toHaveLength(0);
  });

  it('keeps the last report column to the time and puts the status chip in the meta line when there is no key', async () => {
    const { test } = await mount({ items: [item('a'), item('b', { status: 'resolved' })], search: '?ui=console&view=inbox&project=p1&status=all', snapshot: { agent: { kind: 'none' } } });
    const rows = rowsOf(test.root);
    expect(textOf(rows[0].querySelector('.cxi-agent-last'))).toBe('2 d ago');
    expect(textOf(rows[1].querySelector('.cxi-agent-last'))).toBe('2 d ago');
    expect(rows[1].querySelector('.cxi-agent-last .agent-chip')).toBeNull();
    expect(rows[0].querySelector('.cxi-meta .agent-chip')).toBeNull();
    expect(textOf(rows[1].querySelector('.cxi-meta .agent-chip'))).toBe('✓resolved');
  });

  it('shows the members the fix chip in the meta line and only the time in the last report column', async () => {
    const { test } = await mount({
      items: [item('a'), item('b', { fix_state: 'proposed', fix_agent: 'triage key', fix_client: 'codex' })],
      member: true,
      snapshot: { agent: null }
    });
    const rows = rowsOf(test.root);
    expect(rows.map((row) => textOf(row.querySelector('.cxi-agent-last')))).toEqual(['2 d ago', '2 d ago']);
    expect(rows.map((row) => row.querySelectorAll('.cxi-agent-last .agent-chip').length)).toEqual([0, 0]);
    expect(rows[0].querySelector('.cxi-meta .agent-chip')).toBeNull();
    expect(textOf(rows[1].querySelector('.cxi-meta .cxi-agent-meta .agent-chip'))).toBe('●codex→fix proposed');
  });

  it('names the agent by its connect client on the chip', async () => {
    const { test } = await mount({ items: [item('a', { fix_state: 'shipped', fix_agent: 'triage key', fix_client: 'claude-code' })], snapshot: { agent: { kind: 'ready' } } });
    expect(textOf(rowsOf(test.root)[0].querySelector('.agent-chip'))).toBe('✓claude-code→fix shipped');
  });

  it('shows the new reports since the last visit under the count and in the accessible name', async () => {
    const { test } = await mount({ items: [item('a', { report_count: 5, new_reports: 2 }), item('b', { report_count: 3 })], snapshot: { visit: { since: '2026-10-10T08:00:00Z', newReports: 2, newIssues: 1 } } });
    const rows = rowsOf(test.root);
    expect(textOf(rows[0].querySelector('.cxi-count'))).toBe('5reports+2 new');
    expect(textOf(rows[0].querySelector('.cxi-count .ui-count-new'))).toBe('+2 new');
    expect(rows[0].querySelector('a.cxi-link')!.getAttribute('aria-label')).toContain('5 reports, 2 new');
    expect(rows[1].querySelector('.ui-count-new')).toBeNull();
  });

  it('waits for the first status poll so the column does not flip from last report to agent', async () => {
    const { test } = await mount({ items: [item('r1')], snapshot: { ready: false, agent: null } });
    expect(rowsOf(test.root)).toHaveLength(0);
    test.setSnapshot({ ready: true, agent: { kind: 'ready' } });
    await settle();
    expect(rowsOf(test.root)).toHaveLength(1);
    expect(headLabels(test.root)).toContain('agent');
  });

  it('shows the list with last report when the status poll takes too long', async () => {
    const { test } = await mount({ items: [item('r1')], snapshot: { ready: false, agent: null } });
    expect(rowsOf(test.root)).toHaveLength(0);
    await sleep(1700);
    expect(rowsOf(test.root)).toHaveLength(1);
    expect(headLabels(test.root)).toContain('last report');
  });

  it('switches to the agent column when the status poll reports a key', async () => {
    const { test } = await mount({ items: [item('r1')], snapshot: { agent: { kind: 'none' } } });
    expect(headLabels(test.root)).toContain('last report');
    test.setSnapshot({ agent: { kind: 'ready' } });
    await settle();
    expect(headLabels(test.root)).toContain('agent');
    expect(textOf(rowsOf(test.root)[0].querySelector('.cxi-agent'))).toBe('no fix yet');
  });
});

describe('the reports display', () => {
  const REPORTS = [
    item('q1', { severity: 'high', raw_preview: 'The save button does nothing when I press it twice', issue_id: 'abcdef999', created_at: new Date().toISOString(), url: 'https://app.example.com/checkout' }),
    item('q2', { severity: null, distill_state: 'pending', raw_preview: 'Older report', issue_id: null, created_at: new Date(Date.now() - 40 * DAY_MS).toISOString(), url: null })
  ];

  it('shows the meter, the report text, the issue it belongs to, the path and when it was received', async () => {
    const { test, fixture } = await mount({
      items: REPORTS,
      search: '?ui=console&view=inbox&project=p1&display=reports',
      route: ({ url }) => (url.pathname === '/api/issues' ? listBody([], { total: 5, reportTotal: 9 }) : undefined)
    });
    const rows = rowsOf(test.root);
    const { clockTime, shortDate } = await import('./console-issue-model');
    expect(rows).toHaveLength(2);
    expect(textOf(rows[0].querySelector('.cxi-title'))).toBe('The save button does nothing when I press it twice');
    expect(textOf(rows[0].querySelector('.cxi-sev'))).toBe('high');
    expect(textOf(rows[0].querySelector('.cxi-id'))).toBe('→ ISS-ABCDEF');
    expect(textOf(rows[0].querySelector('.cxi-path'))).toBe('/checkout');
    expect(textOf(rows[0].querySelector('.cxi-ago'))).toBe(`received ${clockTime(REPORTS[0].created_at as string)}`);
    expect(textOf(rows[1].querySelector('.cxi-id'))).toBe('→ REP-Q2');
    expect(textOf(rows[1].querySelector('.cxi-ago'))).toBe(`received ${shortDate(REPORTS[1].created_at as string)}`);
    expect(textOf(rows[1].querySelector('.cxi-sev-word'))).toBe('analysing…');
    expect(rows[0].querySelector('.cxi-rank')).toBeNull();
    expect(rows[0].querySelector('.cxi-agent')).toBeNull();
    expect(rows[0].querySelector('.cxi-count')).toBeNull();
    expect(headLabels(test.root)).toEqual(['severity', 'report']);
    const url = lastMainList(fixture, '/api/submissions');
    expect(url.searchParams.get('sort')).toBe('created');
    expect(url.searchParams.get('status')).toBe('open');
    expect(mainListRequests(fixture, '/api/issues')).toHaveLength(0);
  });

  it('reads the counts for the segmented control from one extra issues request', async () => {
    const { test, fixture } = await mount({
      items: REPORTS,
      search: '?ui=console&view=inbox&project=p1&display=reports&severity=high',
      route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '1' ? listBody([], { total: 5, reportTotal: 9 }) : undefined)
    });
    const buttons = Array.from(test.root.querySelectorAll('.ui-segmented button'));
    expect(buttons.map((button) => textOf(button))).toEqual(['issues5', 'reports9']);
    const countUrl = listRequests(fixture).find((url) => url.searchParams.get('perPage') === '1' && url.searchParams.get('severity') === 'high')!;
    expect(countUrl).toBeDefined();
    expect(countUrl.searchParams.get('project')).toBe('p1');
    expect(countUrl.searchParams.get('status')).toBe('open');
    expect(countUrl.searchParams.get('page')).toBe('1');
  });

  it('counts issues and reports from the issues list in the issues display', async () => {
    const { test } = await mount({ items: MIXED, route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? listBody(MIXED, { total: 6, reportTotal: 15 }) : undefined) });
    expect(Array.from(test.root.querySelectorAll('.ui-segmented button')).map((button) => textOf(button))).toEqual(['issues6', 'reports15']);
  });
});

describe('the header', () => {
  it.each([
    ['', 'demo · ranked by priority'],
    ['&sort=created', 'demo · sorted by last report'],
    ['&sort=first', 'demo · sorted by first seen'],
    ['&sort=reports', 'demo · sorted by reports'],
    ['&display=reports', 'demo · sorted by received']
  ])('reads the scope for %s as "%s"', async (extra, expected) => {
    const { test } = await mount({ items: [item('r1')], search: `?ui=console&view=inbox&project=p1${extra}` });
    expect(textOf(test.root.querySelector('h1'))).toBe('›inbox');
    expect(textOf(test.root.querySelector('.ui-page-scope'))).toBe(expected);
  });

  it('writes only the sort phrase when the app has no name', async () => {
    const { test } = await mount({ items: [item('r1')], appName: null });
    expect(textOf(test.root.querySelector('.ui-page-scope'))).toBe('ranked by priority');
  });
});

describe('the briefing', () => {
  function briefingRoute(extra: Record<string, unknown> = {}) {
    return ({ url }: { url: URL }) => {
      if (url.pathname !== '/api/issues') return undefined;
      if (url.searchParams.get('perPage') === '1' && url.searchParams.get('status') === 'open') {
        return listBody([], { total: 8, reportTotal: 15, stats: { total: 8, byCategory: {}, bySeverity: { critical: 1, high: 2 }, byProject: {}, byStatus: {} } });
      }
      if (url.searchParams.get('fix') === 'proposed') return listBody([item('f1', { fix_agent: 'claude-code' })], { total: 1, ...extra });
      return undefined;
    };
  }

  it('writes the counts as links with exact navigation and the exact parameters', async () => {
    const { test } = await mount({ items: MIXED, route: briefingRoute() });
    const brief = test.root.querySelector('.cxi-brief')!;
    expect(textOf(brief)).toBe('15 reports, grouped into 8 issues. 1 critical, 2 high. claude-code proposed 1 fix.');
    const links = Array.from(brief.querySelectorAll<HTMLAnchorElement>('a'));
    expect(links.every((link) => link.getAttribute('data-cx-nav') === 'exact')).toBe(true);
    const hrefs = links.map((link) => new URL(link.href));
    const paramsOf = (url: URL): Record<string, string> => Object.fromEntries(Array.from(url.searchParams.entries()).filter(([key]) => !['ui', 'view', 'project'].includes(key)));
    expect(hrefs.map(paramsOf)).toEqual([{ display: 'reports' }, {}, { severity: 'critical' }, { severity: 'high' }, { fix: 'proposed' }]);
    expect(hrefs.every((url) => url.searchParams.get('view') === 'inbox' && url.searchParams.get('project') === 'p1')).toBe(true);
  });

  it('describes open issues whatever the toolbar says and does not reload when the filters change', async () => {
    const { test, fixture } = await mount({ items: MIXED, search: '?ui=console&view=inbox&project=p1&severity=low&q=dark', route: briefingRoute() });
    expect(textOf(test.root.querySelector('.cxi-brief'))).toContain('15 reports, grouped into 8 issues');
    const briefRequests = (): number => fixture.requests.filter((request) => request.url.includes('perPage=100')).length;
    expect(briefRequests()).toBe(1);
    const severity = test.root.querySelector<HTMLButtonElement>('#inbox-severity')!;
    severity.click();
    test.root.querySelector<HTMLButtonElement>('#inbox-severity-opt-high')!.click();
    await settle();
    expect(briefRequests()).toBe(1);
  });

  it('is hidden while the list shows resolved, dismissed or sent issues, so it never describes other issues than the rows', async () => {
    const { test } = await mount({ items: [item('r1', { status: 'resolved' })], search: '?ui=console&view=inbox&project=p1&status=resolved', route: briefingRoute() });
    expect(rowsOf(test.root)).toHaveLength(1);
    const brief = test.root.querySelector<HTMLElement>('.cxi-brief')!;
    expect(brief.hidden).toBe(true);
    expect(textOf(brief)).toBe('');
  });

  it('is hidden when the app has no reports at all', async () => {
    const { test } = await mount({
      items: [],
      route: ({ url }) => {
        if (url.pathname !== '/api/issues') return undefined;
        return listBody([], { total: 0, reportTotal: 0 });
      }
    });
    const brief = test.root.querySelector<HTMLElement>('.cxi-brief')!;
    expect(brief.hidden).toBe(true);
    expect(textOf(brief)).toBe('');
  });

  it('keeps the briefing from the app when the list is filtered to nothing', async () => {
    const { test } = await mount({
      items: [],
      search: '?ui=console&view=inbox&project=p1&severity=low',
      route: ({ url }) => {
        if (url.pathname !== '/api/issues') return undefined;
        if (url.searchParams.get('perPage') === '1' && url.searchParams.get('status') === 'open') return listBody([], { total: 8, reportTotal: 15 });
        return listBody([], { total: 0 });
      }
    });
    expect(test.root.querySelector<HTMLElement>('.cxi-brief')!.hidden).toBe(false);
    expect(textOf(test.root.querySelector('.cxi-brief'))).toContain('15 reports');
  });
});

describe('the briefing while the list loads', () => {
  it('stays out of the page until the list has resolved, so no empty summary sits above the skeleton rows', async () => {
    const fixture = createFixture();
    fixture.hold = ['/api/issues'];
    current = await mountInbox(fakes, {
      fixture,
      items: MIXED,
      route: ({ url }) => (url.pathname === '/api/issues' && (url.searchParams.get('perPage') === '1' || url.searchParams.has('fix')) ? listBody([], { total: 0, reportTotal: 0 }) : undefined)
    });
    const root = current.test.root;
    const asked = fixture.requests.filter((request) => request.url.startsWith('/api/issues'));
    asked.forEach((request, index) => {
      if (/perPage=1(&|$)|fix=proposed/.test(request.url)) fixture.held[index]?.release();
    });
    await sleep(300);
    expect(root.querySelectorAll('.skel-row').length).toBeGreaterThan(0);
    expect(root.querySelector<HTMLElement>('.cxi-brief')!.hidden).toBe(true);
    expect(textOf(root.querySelector('.cxi-brief'))).toBe('');
    expect(textOf(root.querySelector('.cxi-region'))).not.toContain('No open issues');
    expect(root.textContent ?? '').not.toContain('No open issues.');
  });
});

describe('the briefing after a failed reload', () => {
  it('goes away with the list instead of keeping text for rows that are gone', async () => {
    let fail = false;
    const { test, fixture } = await mount({
      items: MIXED,
      route: ({ url }) => {
        if (url.pathname !== '/api/issues') return undefined;
        if (url.searchParams.get('perPage') === '1' && url.searchParams.get('status') === 'open') return listBody([], { total: 8, reportTotal: 15 });
        return fail && url.searchParams.get('perPage') === '25' ? { status: 500, data: { error: 'down' } } : undefined;
      }
    });
    expect(textOf(test.root.querySelector('.cxi-brief'))).toContain('15 reports');
    fail = true;
    test.press('v');
    await settle();
    test.press('v');
    await settle();
    expect(fixture.requests.length).toBeGreaterThan(0);
    expect(test.root.querySelector<HTMLElement>('.cxi-brief')!.hidden).toBe(true);
    expect(textOf(test.root.querySelector('.cxi-brief'))).toBe('');
  });
});

describe('since the last visit', () => {
  const SINCE = new Date(2026, 9, 17, 9, 0, 0).toISOString();
  const route = ({ url }: { url: URL }) => {
    if (url.pathname !== '/api/issues') return undefined;
    if (url.searchParams.get('perPage') === '1' && url.searchParams.get('status') === 'open') return listBody([], { total: 8, reportTotal: 15 });
    return undefined;
  };

  it('asks the list for the new reports since the last visit and writes the clause in front of the counts', async () => {
    const { test, fixture } = await mount({ items: [item('a', { new_reports: 2 }), item('b')], route, snapshot: { visit: { since: SINCE, newReports: 4, newIssues: 3 } } });
    expect(lastMainList(fixture).searchParams.get('newSince')).toBe(SINCE);
    const brief = test.root.querySelector('.cxi-brief')!;
    expect(textOf(brief)).toMatch(/^Since [^:]+: 4 new reports\. They are in 3 issues\. 15 reports, grouped into 8 issues\./);
    expect(rowsOf(test.root).map((row) => textOf(row.querySelector('.ui-count-new')))).toEqual(['+2 new', '']);
    const countRequests = listRequests(fixture).filter((url) => url.searchParams.get('perPage') === '1');
    expect(countRequests.every((url) => !url.searchParams.has('newSince'))).toBe(true);
  });

  it('shows neither the clause nor the new count on a first visit', async () => {
    const { test, fixture } = await mount({ items: [item('a'), item('b')], route, snapshot: { visit: { since: null, newReports: 0, newIssues: 0 } } });
    expect(lastMainList(fixture).searchParams.has('newSince')).toBe(false);
    expect(textOf(test.root.querySelector('.cxi-brief'))).toMatch(/^15 reports, grouped into 8 issues\./);
    expect(test.root.querySelector('.ui-count-new')).toBeNull();
  });

  it('shows no clause when nothing is new, and asks the list all the same', async () => {
    const { test, fixture } = await mount({ items: [item('a')], route, snapshot: { visit: { since: SINCE, newReports: 0, newIssues: 0 } } });
    expect(lastMainList(fixture).searchParams.get('newSince')).toBe(SINCE);
    expect(textOf(test.root.querySelector('.cxi-brief'))).not.toContain('Since');
  });

  it('asks for the list at once on a cold load and asks again with the visit when the status lands', async () => {
    const { test, fixture } = await mount({ items: [item('a', { new_reports: 2 }), item('b')], route, snapshot: { ready: false, agent: null, visit: null } });
    expect(mainListRequests(fixture).length).toBeGreaterThan(0);
    expect(mainListRequests(fixture).every((url) => !url.searchParams.has('newSince'))).toBe(true);
    test.setSnapshot({ ready: true, agent: { kind: 'ready' }, visit: { since: SINCE, newReports: 4, newIssues: 3 } });
    await settle();
    expect(lastMainList(fixture).searchParams.get('newSince')).toBe(SINCE);
    expect(rowsOf(test.root).map((row) => textOf(row.querySelector('.ui-count-new')))).toEqual(['+2 new', '']);
  });

  it('does not ask the reports display for new reports', async () => {
    const { fixture } = await mount({ items: [item('a')], route, search: '?ui=console&view=inbox&project=p1&display=reports', snapshot: { visit: { since: SINCE, newReports: 4, newIssues: 3 } } });
    expect(lastMainList(fixture, '/api/submissions').searchParams.has('newSince')).toBe(false);
  });
});

describe('the briefing and the empty block', () => {
  it('leaves the briefing out when the empty block says there are no open issues', async () => {
    const { test } = await mount({
      items: [],
      route: ({ url }) => {
        if (url.pathname !== '/api/issues') return undefined;
        if (url.searchParams.get('status') === 'resolved') return listBody([], { total: 12, reportTotal: 20 });
        return listBody([], { total: 0, reportTotal: 0 });
      }
    });
    expect(textOf(test.root.querySelector('.cxi-empty .ui-empty-heading'))).toBe('No open issues');
    const brief = test.root.querySelector<HTMLElement>('.cxi-brief')!;
    expect(brief.hidden).toBe(true);
    expect(textOf(brief)).toBe('');
  });
});

describe('loading and failing', () => {
  it('shows six skeleton rows with the loading label while the list loads', async () => {
    const fixture = createFixture();
    fixture.issues = MIXED;
    fixture.hold = ['/api/issues'];
    current = await mountInbox(fakes, { fixture });
    const root = current.test.root;
    await sleep(500);
    expect(root.querySelector('.cxi-region')!.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelectorAll('.skel-row')).toHaveLength(6);
    expect(textOf(root.querySelector('.cxi-region [role="status"]'))).toBe('Loading issues…');
    fixture.hold = [];
    for (const held of fixture.held) held.release();
    await sleep(600);
    expect(root.querySelector('.cxi-region')!.hasAttribute('aria-busy')).toBe(false);
    expect(rowsOf(root)).toHaveLength(6);
  });

  it('shows the retry block when the list fails and retries with the R key', async () => {
    let fail = true;
    const { test, fixture } = await mount({
      items: MIXED,
      route: ({ url }) => (fail && url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? { status: 500, data: { error: 'down' } } : undefined)
    });
    expect(textOf(test.root.querySelector('.load-error-title'))).toBe("✗ Couldn't load issues.");
    expect(textOf(test.root.querySelector('.load-error-retry'))).toBe('retryR');
    expect(test.root.querySelector('.load-error')!.getAttribute('role')).toBe('alert');
    expect(rowsOf(test.root)).toHaveLength(0);
    const before = mainListRequests(fixture).length;
    fail = false;
    test.press('r');
    await settle();
    expect(mainListRequests(fixture)).toHaveLength(before + 1);
    expect(rowsOf(test.root)).toHaveLength(6);
    expect(fakes.actionCalls).toEqual([]);
  });

  it('blames Testosaurus, not the connection, after a server error, and keeps the connection hint for a network failure', async () => {
    let reply: { status: number; data: unknown } | 'network' = { status: 500, data: { error: 'down' } };
    const { test } = await mount({
      items: MIXED,
      route: ({ url }) => {
        if (url.pathname !== '/api/issues' || url.searchParams.get('perPage') !== '25') return undefined;
        if (reply === 'network') throw new TypeError('Failed to fetch');
        return reply;
      }
    });
    expect(textOf(test.root.querySelector('.load-error-detail'))).toMatch(/^This is on Testosaurus's side, not your connection\. Retrying in \d+ s\.$/);
    reply = 'network';
    test.press('r');
    await settle();
    expect(textOf(test.root.querySelector('.load-error-detail'))).toMatch(/^Check your connection\. Retrying in \d+ s\.$/);
  });

  it('asks again when a report arrives between the empty open list and the check that the app has reports', async () => {
    let mainCalls = 0;
    const { test } = await mount({
      items: [],
      route: ({ url }) => {
        if (url.pathname !== '/api/issues') return undefined;
        const perPage = url.searchParams.get('perPage');
        if (perPage === '25') {
          mainCalls += 1;
          return mainCalls === 1 ? listBody([]) : listBody([item('r1')]);
        }
        if (perPage === '1') return listBody([item('r1')], { total: url.searchParams.get('status') === 'resolved' ? 0 : 1 });
        return undefined;
      }
    });
    expect(mainCalls).toBe(2);
    expect(rowsOf(test.root).map((row) => row.dataset.id)).toEqual(['r1']);
    expect(textOf(test.root.querySelector('.cxi-region'))).not.toContain('No open issues');
  });

  it('calls the retry in the reports display "reports"', async () => {
    const { test } = await mount({
      items: MIXED,
      search: '?ui=console&view=inbox&project=p1&display=reports',
      route: ({ url }) => (url.pathname === '/api/submissions' ? { status: 500, data: { error: 'down' } } : undefined)
    });
    expect(textOf(test.root.querySelector('.load-error-title'))).toBe("✗ Couldn't load reports.");
  });

  it('sends an auth error to the shell', async () => {
    const { test } = await mount({ items: MIXED, route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? { status: 401, data: { error: 'unauthorized' } } : undefined) });
    await settle();
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });
});

describe('inside the console', () => {
  async function boot(search = '?ui=console&view=inbox&project=p1') {
    resetFakes();
    const fixture = createFixture();
    fixture.issues = MIXED;
    const harness = await bootConsole(search, fixture);
    await settle();
    return harness;
  }

  it('shows this screen instead of the classic table and report dialog', async () => {
    const harness = await boot();
    expect(harness.root.querySelector('#inbox-table')).toBeNull();
    expect(harness.root.querySelector('.cxi-list')).not.toBeNull();
    expect(harness.root.querySelectorAll('.cxi-row')).toHaveLength(6);
    expect(textOf(harness.root.querySelector('main#view h1'))).toBe('›inbox');
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
    expect(harness.root.querySelector('.detail-overlay, .report-dialog')).toBeNull();
  });

  it('lets the slash key focus the filter field and shows the list key hints in the status bar', async () => {
    const harness = await boot();
    press(focusedOrWindow(harness.root), '/');
    expect(harness.root.activeElement).toBe(harness.root.querySelector('#inbox-search'));
    expect(textOf(harness.root.querySelector('footer.status-bar'))).toContain('j k move · ⏎ open · c copy · / filter · ? all keys');
  });

  it('writes a pill change to the URL and restores the unfiltered URL, list and pill on Back', async () => {
    const harness = await boot();
    const unfiltered = window.location.href;
    harness.root.querySelector<HTMLButtonElement>('#inbox-severity')!.click();
    harness.root.querySelector<HTMLButtonElement>('#inbox-severity-opt-high')!.click();
    await settle();
    expect(new URL(window.location.href).searchParams.get('severity')).toBe('high');
    expect(textOf(harness.root.querySelector('#inbox-severity .cxk-pill-value'))).toBe('high');
    await historyBack();
    expect(window.location.href).toBe(unfiltered);
    expect(textOf(harness.root.querySelector('#inbox-severity .cxk-pill-value'))).toBe('all');
    expect(harness.root.querySelectorAll('.cxi-row')).toHaveLength(6);
  });

  it('keeps the inbox search field reachable for the phase three palette and slash tests', async () => {
    const harness = await boot('?ui=console&view=inbox&project=p1&q=crash');
    expect(harness.root.querySelector<HTMLInputElement>('input#inbox-search')!.value).toBe('crash');
  });
});

describe('the tracker lookup', () => {
  it('hands an auth error from the integrations request to the shell', async () => {
    const mounted = await mount({
      items: MIXED,
      route: ({ url }) => (url.pathname === '/api/integrations' ? { status: 401, data: { error: 'unauthorized' } } : undefined)
    });
    const before = mounted.test.calls.authErrors;
    const input = rowsOf(mounted.test.root)[0].querySelector<HTMLInputElement>('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(mounted.test.calls.authErrors).toBe(before + 1);
  });

  it('stays quiet when the integrations request fails for another reason', async () => {
    const mounted = await mount({
      items: MIXED,
      route: ({ url }) => (url.pathname === '/api/integrations' ? { status: 500, data: { error: 'boom' } } : undefined)
    });
    const input = rowsOf(mounted.test.root)[0].querySelector<HTMLInputElement>('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(mounted.test.calls.authErrors).toBe(0);
  });
});

describe('following the cursor with a view open', () => {
  it('moves the view once for one row and opens the target once for a longer jump', async () => {
    const mounted = await mount({ items: MIXED });
    fakes.mode = 'pane';
    fakes.openId = 'r1';
    const links = rowsOf(mounted.test.root).map((row) => row.querySelector<HTMLElement>('a')!);
    links[0].focus();
    links[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await settle();
    expect(fakes.modesCalls.filter((call) => call.name === 'move' || call.name === 'open')).toEqual([{ name: 'move', args: [1] }]);
    fakes.modesCalls.length = 0;
    (mounted.test.root.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await settle();
    expect(fakes.modesCalls.filter((call) => call.name === 'move' || call.name === 'open')).toEqual([{ name: 'open', args: ['r6', 'list'] }]);
  });
});
