// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, installFakes, item, lastMainList, listBody, mountInbox, requestsWith, resetFakes, rowsOf, textOf } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
import { settle, shutdown } from './console-test-kit';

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
  current = await mountInbox(fakes, { items: [item('r1'), item('r2'), item('r3')], ...options });
  return current;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function choose(mounted: InboxMount, pill: string, value: string): Promise<void> {
  mounted.test.root.querySelector<HTMLButtonElement>(`#inbox-${pill}`)!.click();
  mounted.test.root.querySelector<HTMLButtonElement>(`#inbox-${pill}-opt-${value}`)!.click();
  await settle();
}

function lastParams(mounted: InboxMount): { patch: Record<string, string | null>; mode: string } {
  const calls = mounted.test.calls.setParams;
  return calls[calls.length - 1];
}

describe('the toolbar', () => {
  it('lays out the segmented control, the four pills, the filter field and the export button from left to right', async () => {
    const mounted = await mount();
    const toolbar = mounted.test.root.querySelector('.cxi-toolbar')!;
    const parts = Array.from(toolbar.children).map((child) => child.className.split(' ')[0]);
    expect(parts).toEqual(['ui-segmented', 'cxk-pill', 'cxk-pill', 'cxk-pill', 'cxk-pill', 'cxi-filter', 'cxi-chip', 'ui-btn']);
    expect(toolbar.querySelector('.ui-segmented')!.getAttribute('aria-label')).toBe('show');
    expect(Array.from(toolbar.querySelectorAll('.cxk-pill-name')).map((node) => textOf(node))).toEqual(['sort', 'severity', 'category', 'status']);
    expect(Array.from(toolbar.querySelectorAll('.cxk-pill-value')).map((node) => textOf(node))).toEqual(['priority ↓', 'all', 'all', 'open']);
  });

  it('keeps the filter field id, gives it a label, a placeholder and a slash key cap', async () => {
    const mounted = await mount();
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('placeholder')).toBe('› filter');
    expect(textOf(mounted.test.root.querySelector('label[for="inbox-search"]'))).toBe('filter');
    expect(textOf(mounted.test.root.querySelector('.cxi-filter .ui-kbd'))).toBe('/');
    expect(textOf(mounted.test.root.querySelector('#inbox-export'))).toBe('exportE');
    expect(mounted.test.root.querySelector('#inbox-export')!.className).toContain('ui-btn-ghost');
  });

  it('shows the values the URL names', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&sort=first&severity=high&category=idea&status=raised&q=dark' });
    const values = Array.from(mounted.test.root.querySelectorAll('.cxk-pill-value')).map((node) => textOf(node));
    expect(values).toEqual(['first seen', 'high', 'idea', 'sent to tracker']);
    expect(mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!.value).toBe('dark');
    const request = lastMainList(mounted.fixture);
    expect(Object.fromEntries(request.searchParams.entries())).toEqual({
      project: 'p1',
      q: 'dark',
      status: 'raised',
      category: 'idea',
      severity: 'high',
      sort: 'first',
      dir: 'desc',
      page: '1',
      perPage: '25'
    });
  });

  it.each([
    ['severity', 'high', { severity: 'high', page: null }, { severity: 'high' }],
    ['severity', 'all', { severity: null, page: null }, {}],
    ['category', 'bug', { category: 'bug', page: null }, { category: 'bug' }],
    ['category', 'idea', { category: 'idea', page: null }, { category: 'idea' }],
    ['status', 'resolved', { status: 'resolved', page: null }, { status: 'resolved' }],
    ['status', 'dismissed', { status: 'dismissed', page: null }, { status: 'dismissed' }],
    ['status', 'raised', { status: 'raised', page: null }, { status: 'raised' }],
    ['status', 'all', { status: 'all', page: null }, {}],
    ['sort', 'created', { sort: 'created', order: null, page: null }, { sort: 'created' }],
    ['sort', 'first', { sort: 'first', order: null, page: null }, { sort: 'first' }],
    ['sort', 'reports', { sort: 'reports', order: null, page: null }, { sort: 'reports' }]
  ])('writes the %s pill choice %s with push and resets the page', async (pill, value, patch, api) => {
    const filter = pill === 'severity' && value === 'all' ? '&severity=high' : '';
    const mounted = await mount({
      search: `?ui=console&view=inbox&project=p1&page=3&perPage=10${filter}`,
      route: ({ url }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '10' ? listBody([item('r1'), item('r2'), item('r3')], { total: 40 }) : undefined)
    });
    const before = mounted.test.calls.setParams.length;
    await choose(mounted, pill, value);
    expect(mounted.test.calls.setParams.slice(before)).toEqual([{ patch, mode: 'push' }]);
    const request = lastMainList(mounted.fixture);
    expect(request.searchParams.get('page')).toBe('1');
    for (const [key, expected] of Object.entries(api)) expect(request.searchParams.get(key)).toBe(expected === undefined ? null : expected);
  });

  it('writes the open status as no parameter', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&status=resolved' });
    await choose(mounted, 'status', 'open');
    expect(lastParams(mounted)).toEqual({ patch: { status: null, page: null }, mode: 'push' });
    expect(lastMainList(mounted.fixture).searchParams.get('status')).toBe('open');
  });

  it('writes the all status as no status filter', async () => {
    const mounted = await mount();
    await choose(mounted, 'status', 'all');
    expect(lastMainList(mounted.fixture).searchParams.has('status')).toBe(false);
  });

  it('paints the new pill value, the header scope and keeps the list working after a choice', async () => {
    const mounted = await mount();
    await choose(mounted, 'sort', 'created');
    expect(textOf(mounted.test.root.querySelector('#inbox-sort .cxk-pill-value'))).toBe('last report');
    expect(textOf(mounted.test.root.querySelector('.ui-page-scope'))).toBe('demo · sorted by last report');
    expect(rowsOf(mounted.test.root)).toHaveLength(3);
    expect(mounted.test.root.querySelector('.cxi-rank')).toBeNull();
  });

  it('offers only received as the sort in the reports display', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&display=reports' });
    const button = mounted.test.root.querySelector<HTMLButtonElement>('#inbox-sort')!;
    button.click();
    const options = Array.from(mounted.test.root.querySelectorAll('#inbox-sort-menu [role="menuitemradio"]')).map((node) => textOf(node));
    expect(options).toEqual(['●received']);
    expect(textOf(mounted.test.root.querySelector('#inbox-sort .cxk-pill-value'))).toBe('received');
  });

  it('offers priority, last report, first seen and reports in the issues display', async () => {
    const mounted = await mount();
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-sort')!.click();
    expect(Array.from(mounted.test.root.querySelectorAll('#inbox-sort-menu [role="menuitemradio"]')).map((node) => textOf(node))).toEqual(['●priority ↓', 'last report', 'first seen', 'reports']);
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-status')!.click();
    expect(Array.from(mounted.test.root.querySelectorAll('#inbox-status-menu [role="menuitemradio"]')).map((node) => textOf(node))).toEqual(['●open', 'resolved', 'dismissed', 'sent to tracker', 'all']);
  });
});

describe('the filter field', () => {
  it('replaces the filter in the URL 250 ms after typing stops and reloads the list', async () => {
    const mounted = await mount();
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    const before = mounted.test.calls.setParams.length;
    input.value = 'sav';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.value = 'save';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(120);
    expect(mounted.test.calls.setParams).toHaveLength(before);
    await sleep(250);
    await settle();
    expect(mounted.test.calls.setParams.slice(before)).toEqual([{ patch: { q: 'save', page: null }, mode: 'replace' }]);
    expect(lastMainList(mounted.fixture).searchParams.get('q')).toBe('save');
  });

  it('commits at once on Enter', async () => {
    const mounted = await mount();
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    input.value = 'crash';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { q: 'crash', page: null }, mode: 'replace' });
    expect(lastMainList(mounted.fixture).searchParams.get('q')).toBe('crash');
    const writes = mounted.test.calls.setParams.length;
    await sleep(320);
    expect(mounted.test.calls.setParams).toHaveLength(writes);
  });

  it('does not write anything when the text did not change', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&q=dark' });
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    expect(mounted.test.calls.setParams).toHaveLength(0);
  });

  it('removes the filter from the URL when the field is cleared', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&q=dark' });
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    input.value = '';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { q: null, page: null }, mode: 'replace' });
  });

  it('does not run single keys while typing in the field', async () => {
    const mounted = await mount();
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    input.focus();
    for (const key of ['j', 'k', 'x', 'v', 'e', 'r', 'c', 'o', 's', 'p', 't']) mounted.test.press(key);
    await settle();
    expect(fakes.actionCalls).toEqual([]);
    expect(fakes.modesCalls).toEqual([]);
    expect(mounted.test.calls.setParams).toEqual([]);
    expect(fakes.exportCalls).toEqual([]);
  });
});

describe('destroying the screen', () => {
  it('closes an open pill menu and drops a pending filter debounce', async () => {
    const mounted = await mount();
    const pill = mounted.test.root.querySelector<HTMLButtonElement>('#inbox-severity')!;
    pill.click();
    expect(pill.getAttribute('aria-expanded')).toBe('true');
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    input.value = 'crash';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const before = mounted.test.calls.setParams.length;
    await mounted.test.destroy();
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(mounted.test.calls.setParams.length).toBe(before);
  });
});

describe('the display toggle', () => {
  it('switches to reports with the v key, drops the fix filter and loads /api/submissions', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&fix=proposed&sort=created' });
    mounted.test.press('v');
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { display: 'reports', page: null, fix: null }, mode: 'push' });
    const reports = lastMainList(mounted.fixture, '/api/submissions');
    expect(reports.searchParams.get('sort')).toBe('created');
    expect(reports.searchParams.has('fix')).toBe(false);
    expect(mounted.test.root.querySelector('.cxi-region')!.getAttribute('data-display')).toBe('reports');
    expect(mounted.test.root.querySelector('.ui-segmented button[aria-pressed="true"]')!.textContent).toContain('reports');
  });

  it('switches back to issues with v and with the segmented control', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&display=reports' });
    mounted.test.press('v');
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { display: null, page: null }, mode: 'push' });
    const buttons = Array.from(mounted.test.root.querySelectorAll<HTMLButtonElement>('.ui-segmented button'));
    buttons[1].click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { display: 'reports', page: null, fix: null }, mode: 'push' });
    buttons[0].click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { display: null, page: null }, mode: 'push' });
  });

  it('keeps the issues sort across issues, reports, issues', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&sort=first' });
    const scope = (): string => textOf(mounted.test.root.querySelector('.ui-page-scope'));
    const pill = (): string => textOf(mounted.test.root.querySelector('#inbox-sort .cxk-pill-value'));
    expect(scope()).toBe('demo · sorted by first seen');
    mounted.test.press('v');
    await settle();
    expect(lastMainList(mounted.fixture, '/api/submissions').searchParams.get('sort')).toBe('created');
    expect(scope()).toBe('demo · sorted by received');
    expect(pill()).toBe('received');
    mounted.test.press('v');
    await settle();
    expect(lastMainList(mounted.fixture).searchParams.get('sort')).toBe('first');
    expect(scope()).toBe('demo · sorted by first seen');
    expect(pill()).toBe('first seen');
    mounted.test.press('v');
    await settle();
    mounted.test.press('v');
    await settle();
    expect(lastMainList(mounted.fixture).searchParams.get('sort')).toBe('first');
    expect(scope()).toBe('demo · sorted by first seen');
    expect(pill()).toBe('first seen');
  });

  it('keeps the issues sort when the reports display is mounted from the URL', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&display=reports&sort=first' });
    expect(lastMainList(mounted.fixture, '/api/submissions').searchParams.get('sort')).toBe('created');
    mounted.test.press('v');
    await settle();
    expect(lastMainList(mounted.fixture).searchParams.get('sort')).toBe('first');
    expect(textOf(mounted.test.root.querySelector('#inbox-sort .cxk-pill-value'))).toBe('first seen');
  });

  it('does not switch while a view takes the whole page', async () => {
    const mounted = await mount();
    fakes.mode = 'page';
    mounted.test.press('v');
    await settle();
    expect(mounted.test.calls.setParams).toEqual([]);
  });
});

describe('the fix chip', () => {
  it('shows a removable chip for the fix filter and removes only that filter', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&fix=shipped&severity=high' });
    const chip = mounted.test.root.querySelector<HTMLButtonElement>('.cxi-chip')!;
    expect(chip.hidden).toBe(false);
    expect(textOf(chip)).toBe('fix shipped×');
    expect(chip.getAttribute('aria-label')).toBe('Remove filter: fix shipped');
    expect(lastMainList(mounted.fixture).searchParams.get('fix')).toBe('shipped');
    chip.click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { fix: null, page: null }, mode: 'push' });
    expect(lastMainList(mounted.fixture).searchParams.has('fix')).toBe(false);
    expect(lastMainList(mounted.fixture).searchParams.get('severity')).toBe('high');
    expect(mounted.test.root.querySelector<HTMLButtonElement>('.cxi-chip')!.hidden).toBe(true);
  });

  it('is hidden without a fix filter', async () => {
    const mounted = await mount();
    expect(mounted.test.root.querySelector<HTMLButtonElement>('.cxi-chip')!.hidden).toBe(true);
  });
});

describe('paging', () => {
  const PAGED = [item('r1'), item('r2')];
  const route = ({ url }: { url: URL }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '10' ? listBody(PAGED, { total: 23 }) : undefined);

  it('shows prev, the range and next when the total exceeds the page size', async () => {
    const mounted = await mount({ items: PAGED, search: '?ui=console&view=inbox&project=p1&perPage=10&page=2', route });
    const pager = mounted.test.root.querySelector('.cxi-pager')!;
    expect(Array.from(pager.children).map((child) => textOf(child))).toEqual(['‹ prev', '·', '11–20 of 23', '·', 'next ›']);
    expect(Array.from(pager.querySelectorAll('.cxi-sep')).every((dot) => dot.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(mounted.test.root.querySelector('#inbox-prev')!.getAttribute('aria-disabled')).toBeNull();
    expect(mounted.test.root.querySelector('#inbox-next')!.getAttribute('aria-disabled')).toBeNull();
  });

  it('shows no pager when everything fits and disables prev on the first page', async () => {
    const small = await mount();
    expect(small.test.root.querySelector('.cxi-pager')).toBeNull();
    const first = await mount({ items: PAGED, search: '?ui=console&view=inbox&project=p1&perPage=10', route });
    expect(first.test.root.querySelector('#inbox-prev')!.getAttribute('aria-disabled')).toBe('true');
    expect(textOf(first.test.root.querySelector('.cxi-pager-range'))).toBe('1–10 of 23');
  });

  it('pushes the next page and loads it', async () => {
    const mounted = await mount({ items: PAGED, search: '?ui=console&view=inbox&project=p1&perPage=10', route });
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-next')!.click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { page: '2' }, mode: 'push' });
    expect(lastMainList(mounted.fixture).searchParams.get('page')).toBe('2');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-prev')!.click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { page: null }, mode: 'push' });
  });

  it('does not go past the last page and falls back to the last page for a page that does not exist', async () => {
    const mounted = await mount({ items: PAGED, search: '?ui=console&view=inbox&project=p1&perPage=10&page=3', route });
    expect(mounted.test.root.querySelector('#inbox-next')!.getAttribute('aria-disabled')).toBe('true');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-next')!.click();
    await settle();
    expect(mounted.test.calls.setParams).toEqual([]);
    const beyond = await mount({
      items: PAGED,
      search: '?ui=console&view=inbox&project=p1&perPage=10&page=9',
      route: ({ url }) => {
        if (url.pathname !== '/api/issues' || url.searchParams.get('perPage') !== '10') return undefined;
        return url.searchParams.get('page') === '9' ? listBody([], { total: 23 }) : listBody(PAGED, { total: 23 });
      }
    });
    expect(textOf(beyond.test.root.querySelector('.cxi-pager-range'))).toBe('21–23 of 23');
    expect(beyond.test.calls.setParams).toEqual([{ patch: { page: '3' }, mode: 'replace' }]);
  });

  it('writes the end line only on the last page', async () => {
    const middle = await mount({ items: PAGED, search: '?ui=console&view=inbox&project=p1&perPage=10&page=2', route });
    expect(middle.test.root.querySelector('.cxi-end-count')).toBeNull();
    const last = await mount({ items: PAGED, search: '?ui=console&view=inbox&project=p1&perPage=10&page=3', route });
    expect(textOf(last.test.root.querySelector('.cxi-end-count'))).toBe('— end · 23 of 23 open issues');
  });
});

describe('the end line', () => {
  it.each([
    ['', '— end · 3 of 3 open issues'],
    ['&status=resolved', '— end · 3 of 3 resolved issues'],
    ['&status=all', '— end · 3 of 3 issues'],
    ['&status=dismissed', '— end · 3 of 3 dismissed issues'],
    ['&display=reports', '— end · 3 of 3 reports']
  ])('reads the count for %s', async (extra, expected) => {
    const mounted = await mount({ search: `?ui=console&view=inbox&project=p1${extra}` });
    expect(textOf(mounted.test.root.querySelector('.cxi-end-count'))).toBe(expected);
  });

  it('offers a link to last report under the priority sort, with exact navigation', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&severity=high' });
    const end = mounted.test.root.querySelector('.cxi-end-sort')!;
    expect(textOf(end)).toBe('priority = severity, then report count · switch to last report');
    const link = end.querySelector<HTMLAnchorElement>('a')!;
    expect(link.getAttribute('data-cx-nav')).toBe('exact');
    const url = new URL(link.href);
    expect(url.searchParams.get('sort')).toBe('created');
    expect(url.searchParams.get('severity')).toBe('high');
    expect(url.searchParams.get('view')).toBe('inbox');
  });

  it('offers a link back to priority under another sort and none in the reports display', async () => {
    const created = await mount({ search: '?ui=console&view=inbox&project=p1&sort=created&severity=high' });
    expect(textOf(created.test.root.querySelector('.cxi-end-sort'))).toBe('sorted by last report · switch to priority');
    const link = created.test.root.querySelector<HTMLAnchorElement>('.cxi-end-sort a')!;
    expect(new URL(link.href).searchParams.has('sort')).toBe(false);
    expect(new URL(link.href).searchParams.get('severity')).toBe('high');
    const first = await mount({ search: '?ui=console&view=inbox&project=p1&sort=first' });
    expect(textOf(first.test.root.querySelector('.cxi-end-sort'))).toBe('sorted by first seen · switch to priority');
    const reports = await mount({ search: '?ui=console&view=inbox&project=p1&display=reports' });
    expect(reports.test.root.querySelector('.cxi-end-sort')).toBeNull();
  });
});

describe('the empty states', () => {
  function emptyRoute(resolvedTotal: number, everything: number) {
    return ({ url }: { url: URL }) => {
      if (url.pathname !== '/api/issues') return undefined;
      const params = url.searchParams;
      if (params.get('perPage') === '1' && params.get('status') === 'resolved') return listBody([], { total: resolvedTotal, reportTotal: resolvedTotal * 3 });
      if (params.get('perPage') === '1' && !params.has('status')) return listBody([], { total: everything, reportTotal: everything });
      return undefined;
    };
  }

  function block(mounted: InboxMount): HTMLElement {
    return mounted.test.root.querySelector<HTMLElement>('.cxi-empty .ui-empty')!;
  }

  it('shows no reports yet with the milestone strip as the one next step for an owner', async () => {
    const mounted = await mount({ items: [], route: emptyRoute(0, 0) });
    const strip = mounted.test.root.querySelector('.cxi-empty > .cxk-milestones')!;
    expect(strip).not.toBeNull();
    expect(strip.nextElementSibling).toBe(block(mounted));
    expect(textOf(block(mounted).querySelector('.ui-eyebrow'))).toBe('inbox');
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No reports yet');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('Reports land here a few seconds after a tester sends one. Send a test report from your app to see the whole loop.');
    const action = strip.querySelector<HTMLAnchorElement>('.cxk-milestone-action a')!;
    expect(textOf(action)).toBe('install the widget');
    expect(new URL(action.href).searchParams.get('section')).toBe('install');
    expect(new URL(action.href).searchParams.get('view')).toBe('settings');
    expect(action.hasAttribute('data-cx-nav')).toBe(true);
    expect(block(mounted).querySelector('.ui-empty-actions')).toBeNull();
    expect(block(mounted).querySelector('.ui-empty-art .agent-testo-lane')).not.toBeNull();
    expect(mounted.test.root.querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    expect(block(mounted).querySelector('.ui-btn-primary')).toBeNull();
    expect(strip.querySelector('.cxk-milestone .cxk-milestone-glyph')!.textContent).toBe('○');
  });

  it('points to the quickstart for a member and shows no milestone strip', async () => {
    const mounted = await mount({ items: [], member: true, route: emptyRoute(0, 0) });
    expect(mounted.test.root.querySelector('.cxk-milestones')).toBeNull();
    const action = block(mounted).querySelector<HTMLAnchorElement>('.ui-empty-actions a')!;
    expect(textOf(action)).toBe('read the quickstart');
    expect(action.getAttribute('href')).toBe('/docs/quickstart');
    expect(action.getAttribute('target')).toBe('_blank');
  });

  it('leaves the connect step to the strip once the first report is in and an agent key is missing', async () => {
    const mounted = await mount({
      items: [],
      route: ({ url }) => {
        if (url.pathname === '/api/projects') return { status: 200, data: { items: [{ id: 'p1', name: 'Demo', first_submission_at: '2026-10-01T00:00:00Z', first_insight_at: '2026-10-01T00:05:00Z', distill_enabled: true }] } };
        return emptyRoute(0, 0)({ url });
      },
      snapshot: { agent: { kind: 'none' } }
    });
    const action = mounted.test.root.querySelector<HTMLAnchorElement>('.cxk-milestone-action a')!;
    expect(textOf(action)).toBe('connect claude code');
    expect(new URL(action.href).searchParams.get('section')).toBe('agent');
    expect(block(mounted).querySelector('.ui-empty-actions')).toBeNull();
  });

  describe('a blocked host', () => {
    const rejection = { code: 'domain_mismatch', host: '127.0.0.1', at: '2026-10-20T09:00:00Z' };
    const route = (status: unknown, domains = 'localhost') => ({ url, method }: { url: URL; method: string }) => {
      if (url.pathname === '/api/projects') return { status: 200, data: { items: [{ id: 'p1', name: 'Demo', domains, first_submission_at: null, first_insight_at: null, distill_enabled: true }] } };
      if (url.pathname === '/api/projects/p1/install-status') return { status: 200, data: status };
      if (method === 'PATCH' && url.pathname === '/api/projects/p1') return { status: 200, data: { ok: true, domains: [...domains.split(', '), '127.0.0.1'] } };
      return emptyRoute(0, 0)({ url });
    };

    it('tells an owner which host was refused and offers to allow it', async () => {
      const mounted = await mount({ items: [], route: route({ rejection, recentRejection: rejection, firstReport: null }) });
      const notice = mounted.test.root.querySelector('.cxi-empty .cxi-blocked .ui-notice')!;
      expect(textOf(notice.querySelector('.ui-notice-text'))).toBe("We saw reports from 127.0.0.1 in the last 24 hours. Demo doesn't allow it yet.");
      expect(textOf(notice.querySelector('button'))).toBe('allow 127.0.0.1');
      expect(mounted.test.root.querySelector('.cxk-milestones')!.nextElementSibling).toBe(mounted.test.root.querySelector('.cxi-blocked'));
      expect(mounted.test.root.querySelector('.cxi-blocked')!.nextElementSibling).toBe(block(mounted));
      expect(mounted.test.root.querySelector('.cxk-milestone .cxk-milestone-glyph')!.textContent).toBe('…');
      expect(requestsWith(mounted.fixture, 'GET', '/api/projects/p1/install-status')).toHaveLength(1);
    });

    it('saves the host with the app hosts and says to send the report again', async () => {
      const mounted = await mount({ items: [], route: route({ rejection, recentRejection: rejection, firstReport: null }) });
      mounted.test.root.querySelector<HTMLButtonElement>('.cxi-blocked button')!.click();
      await settle();
      expect(requestsWith(mounted.fixture, 'PATCH', '/api/projects/p1')[0].body).toEqual({ domains: 'localhost, 127.0.0.1' });
      const added = mounted.test.root.querySelector('.cxi-blocked .cxi-blocked-added')!;
      expect(textOf(added)).toBe('Added. Send the report again.');
      expect(added.getAttribute('role')).toBe('status');
      expect(added.getAttribute('tabindex')).toBe('-1');
      expect((added.getRootNode() as Document | ShadowRoot).activeElement).toBe(added);
    });

    it('reads the app hosts again before saving so a host added elsewhere stays', async () => {
      let reads = 0;
      const base = route({ rejection, recentRejection: rejection, firstReport: null });
      const mounted = await mount({
        items: [],
        route: (request: { url: URL; method: string }) => {
          if (request.url.pathname === '/api/projects') {
            reads += 1;
            return { status: 200, data: { items: [{ id: 'p1', name: 'Demo', domains: reads > 1 ? 'localhost, added.test' : 'localhost', first_submission_at: null, first_insight_at: null, distill_enabled: true }] } };
          }
          return base(request);
        }
      });
      mounted.test.root.querySelector<HTMLButtonElement>('.cxi-blocked button')!.click();
      await settle();
      expect(requestsWith(mounted.fixture, 'PATCH', '/api/projects/p1')[0].body).toEqual({ domains: 'localhost, added.test, 127.0.0.1' });
    });

    it('shows nothing when no recent rejection is recorded, when the host is allowed already, or to a member', async () => {
      const none = await mount({ items: [], route: route({ rejection: null, recentRejection: null, firstReport: null }) });
      expect(none.test.root.querySelector('.cxi-blocked')).toBeNull();
      expect(none.test.root.querySelector('.cxk-milestone .cxk-milestone-glyph')!.textContent).toBe('○');
      const allowed = await mount({ items: [], route: route({ rejection, recentRejection: rejection, firstReport: null }, 'localhost, 127.0.0.1') });
      expect(allowed.test.root.querySelector('.cxi-blocked')).toBeNull();
      const member = await mount({ items: [], member: true, route: route({ rejection, recentRejection: rejection, firstReport: null }) });
      expect(member.test.root.querySelector('.cxi-blocked')).toBeNull();
      expect(requestsWith(member.fixture, 'GET', '/api/projects/p1/install-status')).toHaveLength(0);
    });
  });

  it('says so when the filters match nothing and clears them but keeps the display and sort', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&severity=high&category=bug&sort=created&display=reports&status=resolved&fix=proposed&q=save', route: emptyRoute(2, 5) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No reports match these filters');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('Status: resolved · Severity: high · Category: bug · Filter: “save”');
    const issues = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&severity=high&category=bug&sort=created', route: emptyRoute(2, 5) });
    expect(textOf(block(issues).querySelector('h2'))).toBe('No issues match these filters');
    expect(textOf(block(issues).querySelector('.ui-empty-body'))).toBe('Severity: high · Category: bug');
    const clear = block(issues).querySelector<HTMLButtonElement>('.ui-empty-actions button')!;
    expect(textOf(clear)).toBe('clear filters');
    clear.click();
    await settle();
    expect(lastParams(issues)).toEqual({
      patch: { q: null, category: null, severity: null, url: null, from: null, to: null, fix: null, status: null, page: null },
      mode: 'push'
    });
    const request = lastMainList(issues.fixture);
    expect(request.searchParams.get('sort')).toBe('created');
    expect(request.searchParams.has('severity')).toBe(false);
  });

  it('says so when the filter text matches nothing and clears only the text', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&q=save&severity=', route: emptyRoute(0, 4) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No issues match “save”');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('The filter searches titles, paths and report text.');
    const clear = block(mounted).querySelector<HTMLButtonElement>('.ui-empty-actions button')!;
    expect(textOf(clear)).toBe('clear filter');
    clear.click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { q: null, page: null }, mode: 'push' });
    expect(mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!.value).toBe('');
  });

  it('says nothing resolved yet without any action element', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&status=resolved', route: emptyRoute(0, 4) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('Nothing resolved yet');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('Resolve an issue with R, or once its fix ships.');
    expect(block(mounted).querySelector('.ui-empty-actions')).toBeNull();
    expect(block(mounted).querySelector('button, a')).toBeNull();
  });

  it('lets the no open block end its blink on the same side as the walk of the other blocks', async () => {
    const quiet = await mount({ items: [], route: emptyRoute(12, 12) });
    expect(block(quiet).querySelector('.ui-empty-art .agent-testo-lane')!.classList.contains('cxi-testo-rest')).toBe(true);
    const walking = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&status=resolved', route: emptyRoute(0, 4) });
    expect(block(walking).querySelector('.ui-empty-art .agent-testo-lane')!.classList.contains('cxi-testo-rest')).toBe(false);
  });

  it('says there are no open issues and reads the resolved count from a second request', async () => {
    const mounted = await mount({ items: [], route: emptyRoute(12, 12) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No open issues');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('12 resolved so far.');
    const resolvedRequests = mounted.fixture.requests.filter((request) => request.url.startsWith('/api/issues') && request.url.includes('status=resolved'));
    expect(resolvedRequests).toHaveLength(1);
    const asked = new URL(`http://x${resolvedRequests[0].url}`);
    expect(Object.fromEntries(asked.searchParams.entries())).toEqual({ project: 'p1', status: 'resolved', perPage: '1' });
    expect(block(mounted).querySelector('.ui-empty-art .agent-testo-lane')).not.toBeNull();
    expect(mounted.test.root.querySelector('.cxk-milestones')).toBeNull();
    const action = block(mounted).querySelector<HTMLButtonElement>('.ui-empty-actions button')!;
    expect(textOf(action)).toBe('view resolved');
    action.click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { status: 'resolved', page: null }, mode: 'push' });
    expect(lastMainList(mounted.fixture).searchParams.get('status')).toBe('resolved');
  });

  it('counts reports in the reports display and says so about what is left', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&display=reports', route: emptyRoute(12, 12) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No open reports');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('36 resolved so far.');
  });

  it('does not claim there are no reports when only dismissed or sent issues exist', async () => {
    const mounted = await mount({ items: [], route: emptyRoute(0, 3) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No open issues');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('Everything else is dismissed.');
    const action = block(mounted).querySelector<HTMLButtonElement>('.ui-empty-actions button')!;
    expect(textOf(action)).toBe('view all');
    action.click();
    await settle();
    expect(lastParams(mounted)).toEqual({ patch: { status: 'all', page: null }, mode: 'push' });
  });

  it('shows no reports yet for the all status with nothing in it', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&status=all', route: emptyRoute(0, 0) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No reports yet');
  });

  it('describes a dismissed or sent status that has nothing in it as a filter', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&status=dismissed', route: emptyRoute(0, 3) });
    expect(textOf(block(mounted).querySelector('h2'))).toBe('No issues match these filters');
    expect(textOf(block(mounted).querySelector('.ui-empty-body'))).toBe('Status: dismissed');
  });

  it('keeps the toolbar for a filtered or empty open list and hides it only for no reports yet', async () => {
    const filtered = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&severity=high', route: emptyRoute(2, 5) });
    expect(filtered.test.root.querySelector<HTMLElement>('.cxi-bar')!.hidden).toBe(false);
    const none = await mount({ items: [], route: emptyRoute(0, 0) });
    expect(none.test.root.querySelector<HTMLElement>('.cxi-bar')!.hidden).toBe(true);
  });

  it('starts the live updates with appHasReports false only for no reports yet', async () => {
    await mount({ items: [], route: emptyRoute(0, 0) });
    expect(fakes.liveOptions!.appHasReports).toBe(false);
    await mount({ items: [], search: '?ui=console&view=inbox&project=p1&severity=high', route: emptyRoute(2, 5) });
    expect(fakes.liveOptions!.appHasReports).toBe(true);
    await mount({ items: [], route: emptyRoute(12, 12) });
    expect(fakes.liveOptions!.appHasReports).toBe(true);
    await mount({ items: [item('r1')] });
    expect(fakes.liveOptions!.appHasReports).toBe(true);
  });

  it('reports each case with no list requests beyond the ones it needs', async () => {
    const mounted = await mount({ items: [], search: '?ui=console&view=inbox&project=p1&status=resolved', route: emptyRoute(0, 4) });
    expect(requestsWith(mounted.fixture, 'GET', 'status=resolved&perPage=1')).toHaveLength(0);
  });
});

describe('export', () => {
  it('exports the current filters and downloads testosaurus-export.ndjson, with a toast', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&severity=high&category=bug&status=resolved&q=crash&sort=created&page=2&fix=shipped' });
    const button = mounted.test.root.querySelector<HTMLButtonElement>('#inbox-export')!;
    button.click();
    await settle();
    expect(fakes.exportCalls).toEqual([{ project: 'p1', q: 'crash', status: 'resolved', category: 'bug', severity: 'high' }]);
    expect(fakes.downloads).toHaveLength(1);
    expect(fakes.downloads[0].name).toBe('testosaurus-export.ndjson');
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'downloaded testosaurus-export.ndjson', tone: 'done' });
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  it('shows the button loading while it runs and runs once at a time', async () => {
    const mounted = await mount();
    let release: () => void = () => undefined;
    fakes.exportGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const button = mounted.test.root.querySelector<HTMLButtonElement>('#inbox-export')!;
    mounted.test.press('e');
    mounted.test.press('e');
    button.click();
    await settle();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(fakes.exportCalls).toHaveLength(1);
    expect(fakes.downloads).toHaveLength(0);
    release();
    await settle();
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(fakes.downloads).toHaveLength(1);
  });

  it('toasts an error and keeps the page working when the export fails', async () => {
    const mounted = await mount();
    fakes.exportError = new TypeError('network');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-export')!.click();
    await settle();
    expect(fakes.downloads).toEqual([]);
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ tone: 'error', message: "Couldn't reach Testosaurus. Check your connection and try again." });
  });

  it('sends an auth error to the shell instead of a toast', async () => {
    const mounted = await mount();
    const { AuthError } = await import('./http');
    fakes.exportError = new AuthError();
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-export')!.click();
    await settle();
    expect(mounted.test.calls.authErrors).toBe(1);
    expect(mounted.test.calls.toasts).toEqual([]);
  });

  it('exports from the e key and from the handle', async () => {
    const mounted = await mount();
    mounted.test.press('e');
    await settle();
    expect(fakes.exportCalls).toHaveLength(1);
    mounted.test.handle!.exportList!();
    await settle();
    expect(fakes.exportCalls).toHaveLength(2);
  });
});
