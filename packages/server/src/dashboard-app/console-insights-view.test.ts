// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { consoleOverviewStyles } from './console-overview-styles';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, text } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let current: ScreenTest | null = null;

afterEach(async () => {
  await current?.destroy();
  current = null;
});

interface Data {
  days: number;
  counts: Record<string, number>;
  urls: Array<{ url: string; count: number }>;
  failures: Array<{ id: string; project: string; error: string | null; created_at: string }>;
  total: number;
  bySeverity: Record<string, number>;
  byCategory: Record<string, number>;
}

function seriesOf(days: number, counts: Record<string, number>): Array<{ date: string; count: number }> {
  const end = Date.UTC(2026, 9, 19);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(end - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    return { date, count: counts[date] ?? 0 };
  });
}

function body(data: Data): unknown {
  return {
    trend: { days: data.days, series: seriesOf(data.days, data.counts) },
    urls: data.urls,
    failures: data.failures,
    consoleIssues: 0,
    undistilled: 0,
    total: data.total,
    projects: [],
    recurring: [],
    byCategory: data.byCategory,
    bySeverity: data.bySeverity,
    byStatus: {}
  };
}

function data(overrides: Partial<Data> = {}): Data {
  return { days: 30, counts: {}, urls: [], failures: [], total: 0, bySeverity: {}, byCategory: {}, ...overrides };
}

const BUSY: Partial<Data> = {
  counts: { '2026-10-12': 3, '2026-10-14': 4, '2026-10-18': 8 },
  total: 15,
  bySeverity: { low: 2, medium: 4, high: 6, critical: 1, undistilled: 2 },
  byCategory: { bug: 9, confusing: 0, idea: 3, other: 1, undistilled: 2, billing: 5 },
  urls: [{ url: 'https://app.example.com/checkout', count: 9 }, { url: 'https://app.example.com/', count: 4 }]
};

function route(fixture: Fixture, current: () => Data): void {
  fixture.route = ({ url }) => {
    if (url.pathname !== '/api/insights') return undefined;
    const days = Number(url.searchParams.get('days')) || 30;
    return { status: 200, data: body({ ...current(), days }) };
  };
}

async function mount(overrides: Partial<Data> = {}, search = '?ui=console&view=insights&project=p1', options: Parameters<typeof mountScreenForTest>[1] = {}): Promise<ScreenTest> {
  const fixture = options.fixture ?? createFixture();
  route(fixture, () => data(overrides));
  current = await mountScreenForTest(async () => (await import('./console-insights-view')).insightsScreen, { search, ...options, fixture });
  await settle(6);
  return current;
}

const q = <T extends Element = HTMLElement>(test: ScreenTest, selector: string): T | null => test.root.querySelector<T>(selector);
const all = (test: ScreenTest, selector: string): HTMLElement[] => Array.from(test.root.querySelectorAll<HTMLElement>(selector));
const insightRequests = (test: ScreenTest): string[] => test.fixture.requests.filter((request) => request.url.startsWith('/api/insights')).map((request) => request.url);

describe('range', () => {
  it('asks for thirty days by default and offers three ranges', async () => {
    const test = await mount(BUSY);
    expect(insightRequests(test)).toEqual(['/api/insights?days=30&project=p1']);
    const range = q(test, '.ui-segmented')!;
    expect(range.getAttribute('aria-label')).toBe('range');
    expect(Array.from(range.querySelectorAll('button')).map((button) => [text(button), button.getAttribute('aria-pressed')])).toEqual([['7 days', 'false'], ['30 days', 'true'], ['90 days', 'false']]);
    expect(text(q(test, 'h1'))).toBe('›insights');
    expect(text(q(test, '.ui-page-scope'))).toBe('demo');
  });

  it('reads the range from the url and ignores anything else', async () => {
    const week = await mount(BUSY, '?ui=console&view=insights&project=p1&days=7');
    expect(insightRequests(week)).toEqual(['/api/insights?days=7&project=p1']);
    const odd = await mount(BUSY, '?ui=console&view=insights&project=p1&days=12');
    expect(insightRequests(odd)).toEqual(['/api/insights?days=30&project=p1']);
  });

  it('writes the chosen range to the url and loads it', async () => {
    const test = await mount(BUSY);
    const ninety = all(test, '.ui-segmented button')[2];
    ninety.click();
    await settle(8);
    expect(test.calls.setParams).toEqual([{ patch: { days: '90' }, mode: 'replace' }]);
    expect(insightRequests(test)).toEqual(['/api/insights?days=30&project=p1', '/api/insights?days=90&project=p1']);
    expect(text(q(test, '.cxo-summary'))).toContain('in the last 90 days');
    expect(all(test, '.ui-segmented button').map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });
});

describe('summary', () => {
  it('counts reports in plain words and names the peak day', async () => {
    const test = await mount(BUSY);
    expect(text(q(test, '.cxo-summary'))).toBe('15 reports in the last 30 days, peak 8 on Oct 18.');
    expect(q(test, 'svg[role="img"]')!.getAttribute('aria-label')).toBe('15 reports in the last 30 days, peak 8 on Oct 18.');
  });

  it('uses the singular for one report', async () => {
    const test = await mount({ counts: { '2026-10-14': 1 }, total: 1 });
    expect(text(q(test, '.cxo-summary'))).toBe('1 report in the last 30 days, peak 1 on Oct 14.');
  });

  it('drops the peak when every day is zero', async () => {
    const test = await mount({ total: 6 });
    expect(text(q(test, '.cxo-summary'))).toBe('No reports in the last 30 days.');
    expect(q(test, '.ui-empty')).toBeNull();
    expect(q(test, 'svg[role="img"]')).not.toBeNull();
  });
});

describe('volume chart', () => {
  it('labels the y axis at zero, the middle and the maximum, and the x axis at three dates', async () => {
    const test = await mount(BUSY);
    expect(all(test, '.cxo-y-label').map((node) => text(node))).toEqual(['0', '4', '8']);
    expect(all(test, '.cxo-x-label').map((node) => text(node))).toEqual(['Sep 20', 'Oct 5', 'Oct 19']);
  });

  it('rounds the middle label and drops it when it repeats an end', async () => {
    const odd = await mount({ counts: { '2026-10-18': 5 }, total: 5 });
    expect(all(odd, '.cxo-y-label').map((node) => text(node))).toEqual(['0', '3', '5']);
    const one = await mount({ counts: { '2026-10-18': 1 }, total: 1 });
    expect(all(one, '.cxo-y-label').map((node) => text(node))).toEqual(['0', '1']);
  });

  it('draws one bar per day that has reports, scaled to the maximum', async () => {
    const test = await mount(BUSY);
    const bars = Array.from(test.root.querySelectorAll('svg.cxo-chart-svg rect.cxo-chart-bar'));
    expect(bars).toHaveLength(3);
    const heights = bars.map((bar) => Number(bar.getAttribute('height')));
    expect(heights[2]).toBeGreaterThan(heights[0]);
    expect(heights[2] / heights[1]).toBeCloseTo(2, 5);
  });

  it('puts every day in a table under a disclosure', async () => {
    const test = await mount(BUSY);
    const details = q<HTMLDetailsElement>(test, 'details.cxk-disclosure')!;
    expect(text(details.querySelector('summary'))).toContain('view daily counts');
    expect(Array.from(details.querySelectorAll('th')).map((cell) => text(cell))).toEqual(['day', 'reports']);
    const rows = Array.from(details.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(30);
    const busiest = rows.find((row) => (row as HTMLElement).dataset.key === '2026-10-18')!;
    expect(Array.from(busiest.querySelectorAll('td')).map((cell) => text(cell))).toEqual(['Oct 18', '8']);
  });
});

describe('breakdowns', () => {
  it('orders severity from critical to low whatever order the server sends, with counts and links', async () => {
    const test = await mount(BUSY);
    const rows = all(test, '#cxo-severity a.cxo-row');
    expect(rows.map((row) => text(row.querySelector('.ui-sev-word')))).toEqual(['critical', 'high', 'medium', 'low']);
    expect(rows.map((row) => text(row.querySelector('.cxo-row-count')))).toEqual(['1', '6', '4', '2']);
    expect(rows.every((row) => row.getAttribute('data-cx-nav') === 'exact')).toBe(true);
    const url = new URL((rows[1] as HTMLAnchorElement).href);
    expect([url.searchParams.get('severity'), url.searchParams.get('status')]).toEqual(['high', 'all']);
    const widths = rows.map((row) => row.querySelector<HTMLElement>('.cxo-row-fill')!.style.getPropertyValue('--w'));
    expect(widths).toEqual(['16.7%', '100%', '66.7%', '33.3%']);
    expect(text(q(test, '#cxo-severity .cxo-row-plain'))).toContain('not analysed');
    expect(text(q(test, '#cxo-severity .cxo-row-plain .cxo-row-count'))).toBe('2');
  });

  it('keeps four severity rows with zero counts and leaves out not analysed at zero', async () => {
    const test = await mount({ counts: { '2026-10-18': 1 }, total: 1, bySeverity: { critical: 0, high: 1, medium: 0, low: 0, undistilled: 0 } });
    expect(all(test, '#cxo-severity a.cxo-row')).toHaveLength(4);
    expect(q(test, '#cxo-severity .cxo-row-plain')).toBeNull();
  });

  it('lists categories as tags with counts, links and neutral bars', async () => {
    const test = await mount(BUSY);
    const rows = all(test, '#cxo-category a.cxo-row');
    expect(rows.map((row) => text(row.querySelector('.tag')))).toEqual(['category [bug]', 'category [idea]', 'category [other]', 'category [billing]']);
    expect(rows.map((row) => text(row.querySelector('.cxo-row-count')))).toEqual(['9', '3', '1', '5']);
    const url = new URL((rows[3] as HTMLAnchorElement).href);
    expect([url.searchParams.get('category'), url.searchParams.get('status')]).toEqual(['billing', 'all']);
  });

  it('lists top pages with a path, a count and a link to the issues on that page', async () => {
    const test = await mount(BUSY);
    const rows = all(test, '#cxo-pages .cxo-page-row');
    expect(rows.map((row) => text(row.querySelector('.cxo-page-path')))).toEqual(['/checkout', '/']);
    expect(rows.map((row) => text(row.querySelector('.cxo-row-count')))).toEqual(['9', '4']);
    const link = rows[0].querySelector<HTMLAnchorElement>('a')!;
    expect(text(link)).toBe('open issues on this page →');
    expect(link.getAttribute('data-cx-nav')).toBe('exact');
    const url = new URL(link.href);
    expect([url.searchParams.get('url'), url.searchParams.get('status')]).toEqual(['https://app.example.com/checkout', 'all']);
  });

  it('says how many reports could not be analysed and links to the reports', async () => {
    const test = await mount({ ...BUSY, failures: [{ id: 'f1', project: 'Demo', error: null, created_at: '2026-10-18T00:00:00Z' }, { id: 'f2', project: 'Demo', error: null, created_at: '2026-10-18T00:00:00Z' }] });
    const line = q(test, '.cxo-failures')!;
    expect(text(line)).toBe("2 reports couldn't be analysed · view reports →");
    const url = new URL(line.querySelector<HTMLAnchorElement>('a')!.href);
    expect([url.searchParams.get('display'), url.searchParams.get('status')]).toEqual(['reports', 'all']);
    const none = await mount(BUSY);
    expect(q(none, '.cxo-failures')).toBeNull();
  });
});

describe('the ghost chart styles', () => {
  const rule = (selector: string): string => new RegExp(`${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(consoleOverviewStyles)![1];

  it('clips the ghost to its box and draws it without opacity', () => {
    expect(rule('.cxo-ghost')).toContain('overflow: hidden');
    expect(rule('.cxo-ghost')).not.toContain('opacity');
    expect(rule('.cxo-ghost-bar')).toContain('fill: var(--line-strong)');
    expect(rule('.cxo-ghost-bar')).not.toContain('opacity');
  });

  it('keeps the example eyebrow in the muted text colour', () => {
    expect(rule('.cxo-ghost-eyebrow')).toContain('color: var(--text-muted)');
  });
});

describe('empty and sparse', () => {
  it('shows one empty block and a ghost chart for an app without reports', async () => {
    const test = await mount();
    expect(all(test, '.ui-empty')).toHaveLength(1);
    expect(text(q(test, '.ui-empty-heading'))).toBe('Insights appear after your first reports');
    expect(text(q(test, '.ui-empty-body'))).toBe('Send a test report to see the first chart.');
    const action = q<HTMLAnchorElement>(test, '.ui-empty a')!;
    expect(text(action)).toBe('install the widget');
    expect(action.getAttribute('data-cx-nav')).toBe('');
    const url = new URL(action.href);
    expect([url.searchParams.get('view'), url.searchParams.get('section')]).toEqual(['settings', 'install']);
    const ghost = q(test, '.cxo-ghost')!;
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(text(ghost.querySelector('.cxo-ghost-eyebrow'))).toBe('example');
    expect(ghost.querySelectorAll('rect.cxo-ghost-bar').length).toBeGreaterThan(0);
    expect(ghost.querySelector('.cxo-chart-bar')).toBeNull();
    expect(q(test, '.cxo-summary')).toBeNull();
    expect(q(test, '.cxk-card')).toBeNull();
    expect(q(test, 'details')).toBeNull();
  });

  it('notes early days when there are one to four reports', async () => {
    const test = await mount({ counts: { '2026-10-18': 2, '2026-10-19': 1 }, total: 3 });
    expect(text(q(test, '.cxo-sparse'))).toBe('Early days: 3 reports so far.');
    expect(q(test, 'svg[role="img"]')).not.toBeNull();
    const one = await mount({ counts: { '2026-10-19': 1 }, total: 1 });
    expect(text(q(one, '.cxo-sparse'))).toBe('Early days: 1 report so far.');
    const five = await mount({ counts: { '2026-10-19': 5 }, total: 5 });
    expect(q(five, '.cxo-sparse')).toBeNull();
  });
});

describe('loading and failure', () => {
  it('shows an error block with retry and recovers', async () => {
    const fixture = createFixture();
    let fail = true;
    const base = (): Data => data(BUSY);
    route(fixture, base);
    const inner = fixture.route!;
    fixture.route = (request) => (fail && request.url.pathname === '/api/insights' ? { status: 500, data: { error: 'down' } } : inner(request));
    current = await mountScreenForTest(async () => (await import('./console-insights-view')).insightsScreen, { search: '?ui=console&view=insights&project=p1', fixture });
    await settle(6);
    expect(q(current, '.load-error')).not.toBeNull();
    expect(q(current, '.ui-segmented')).not.toBeNull();
    fail = false;
    q<HTMLButtonElement>(current, '.load-error-retry')!.click();
    await settle(8);
    expect(q(current, '.load-error')).toBeNull();
    expect(q(current, '.cxo-summary')).not.toBeNull();
  });

  it('hands an unauthorised answer to the shell once', async () => {
    const fixture = createFixture();
    fixture.route = ({ url }) => (url.pathname === '/api/insights' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    current = await mountScreenForTest(async () => (await import('./console-insights-view')).insightsScreen, { search: '?ui=console&view=insights&project=p1', fixture });
    await settle(8);
    expect(current.calls.authErrors).toBe(1);
  });

  it('uses no classic insights classes', async () => {
    const test = await mount(BUSY);
    expect(q(test, '[class*="insights-"]')).toBeNull();
  });
});
