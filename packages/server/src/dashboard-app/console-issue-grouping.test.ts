// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { context, detailOf, fakeHost, issueOf, occurrence, submissionOf } from './console-issue-parts-fixtures';
import { createFixture, installFetch, narrowViewport, settle } from './console-test-kit';
import type { FakeHost } from './console-issue-parts-fixtures';
import type { Fixture, FixtureReply, FixtureRequest } from './console-test-kit';
import type { IssueDetail, IssueLink, IssueOccurrence, Submission } from './submissions-api';

type Grouping = typeof import('./console-issue-grouping');

let grouping: Grouping;
let root: ShadowRoot;
let fixture: Fixture;
let host: FakeHost;
let changes: number;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  grouping = await import('./console-issue-grouping');
  root = (await import('./state')).shadow;
});

beforeEach(() => {
  narrowViewport(false);
  fixture = createFixture();
  installFetch(fixture);
  host = fakeHost();
  changes = 0;
});

afterEach(() => {
  root.replaceChildren();
});

type Handler = (request: FixtureRequest) => FixtureReply | undefined;

function serve(detail: () => IssueDetail, extra: Handler = () => undefined): void {
  fixture.route = (request) => {
    const answered = extra(request);
    if (answered) return answered;
    if (request.method === 'GET' && request.url.pathname === '/api/issues/iss-1' && !request.url.searchParams.has('cursor')) return { status: 200, data: detail() };
    return undefined;
  };
}

function threeReports(): IssueOccurrence[] {
  return [
    occurrence('r1', { raw: 'Saving my lasagna recipe fails. [tags: bug, urgent]', createdAt: '2026-10-16T14:02:00Z', groupingReason: 'No confident match to an open issue', context: context({ screenshotRef: 'shot-1' } as never) }),
    occurrence('r2', { raw: 'Save does not work.', createdAt: '2026-10-14T21:47:00Z', groupingReason: 'same failing request POST /api/recipes', groupingLocked: true, context: context({ url: 'https://pocket.example.com/recipes/list' }) }),
    occurrence('r3', { raw: 'Clicking save shows an error', createdAt: '2026-10-09T20:15:00Z', context: context({ url: '' }) })
  ];
}

function open(overrides: { submission?: Partial<Submission>; changed?: () => void } = {}): void {
  const submission = submissionOf({ id: 'r1', issue: issueOf(), ...overrides.submission });
  grouping.openGroupingSheet({ submission, host, changed: overrides.changed ?? (() => { changes += 1; }) });
}

async function show(detail: IssueDetail = detailOf(threeReports(), { issue: issueOf({ reportCount: 3 }) }), extra?: Handler): Promise<HTMLElement> {
  serve(() => detail, extra);
  open();
  await settle();
  return root.querySelector<HTMLElement>('.cx-sheet-overlay')!;
}

function rows(sheet: HTMLElement): HTMLElement[] {
  return Array.from(sheet.querySelectorAll<HTMLElement>('.cxe-grouping-report'));
}

function text(node: Element | null): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function check(sheet: HTMLElement, id: string, on = true): void {
  const box = sheet.querySelector<HTMLInputElement>(`[data-select-report="${id}"]`)!;
  box.checked = on;
  box.dispatchEvent(new Event('change', { bubbles: true }));
}

function click(node: Element | null): void {
  (node as HTMLElement).click();
}

function requestsTo(path: string, method: string): Array<{ url: string; body: unknown }> {
  return fixture.requests.filter((request) => request.url.split('?')[0] === path && request.method === method);
}

const SPLIT_RESULT = {
  source: issueOf({ id: 'iss-1', reportCount: 2, revision: 4, representativeSubmissionId: 'r2' }),
  created: issueOf({ id: 'iss-9', reportCount: 1, revision: 1, representativeSubmissionId: 'r3' }),
  sourceQueued: true,
  createdQueued: true,
  queued: true
};

describe('the grouping sheet shell', () => {
  it('opens a wide sheet with the issue grouping eyebrow, the merge or split title and a close button in the footer', async () => {
    const sheet = await show();
    expect(sheet.querySelector('.ui-eyebrow')!.textContent).toBe('issue grouping');
    expect(sheet.querySelector('.cx-sheet-title')!.textContent).toBe('merge or split');
    expect(sheet.querySelector('.cx-sheet')!.classList.contains('cx-sheet-wide')).toBe(true);
    const footer = sheet.querySelector('.cx-sheet-footer')!;
    expect(Array.from(footer.querySelectorAll('button')).map((node) => text(node))).toEqual(['move selected to a new issue', 'closeesc']);
    click(Array.from(footer.querySelectorAll('button')).find((node) => text(node).startsWith('close')) ?? null);
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
  });

  it('uses a bottom sheet on a phone', async () => {
    narrowViewport(true);
    const sheet = await show();
    expect(sheet.getAttribute('data-variant')).toBe('bottom');
  });

  it('shows a loading line until the issue arrives', async () => {
    serve(() => detailOf(threeReports(), { issue: issueOf({ reportCount: 3 }) }));
    open();
    expect(text(root.querySelector('.cxe-grouping-loading'))).toBe('Loading reports…');
    await settle();
    expect(root.querySelector('.cxe-grouping-loading')).toBeNull();
  });
});

describe('the reports of the issue', () => {
  it('titles the issue with its count and lists every report with a 24-hour time', async () => {
    const sheet = await show();
    expect(text(sheet.querySelector('.cxe-grouping-heading'))).toBe('3 reports · one issue');
    expect(rows(sheet)).toHaveLength(3);
    const metas = rows(sheet).map((row) => text(row.querySelector('.cxe-report-meta')));
    expect(metas[0]).toMatch(/^received Oct 1[56], \d\d:\d\d · viewing this report · screenshot$/);
    expect(metas[1]).toMatch(/^received Oct 1[45], \d\d:\d\d · grouping locked by you$/);
    expect(sheet.textContent).not.toMatch(/\b[AP]M\b/);
  });

  it('shows the grouped because reason for every report except the one that started the issue', async () => {
    const sheet = await show();
    const reasons = rows(sheet).map((row) => row.querySelector('.cxe-grouping-reason')?.textContent ?? null);
    expect(reasons).toEqual([null, 'Grouped because: same failing request POST /api/recipes', null]);
    expect(sheet.textContent).not.toContain('No confident match');
  });

  it('never shows the leader a reason, whichever report leads', async () => {
    const reports = threeReports();
    const sheet = await show(detailOf(reports, { issue: issueOf({ reportCount: 3, representativeSubmissionId: 'r2' }) }));
    const reasons = rows(sheet).map((row) => row.querySelector('.cxe-grouping-reason')?.textContent ?? null);
    expect(reasons).toEqual([null, null, null]);
  });

  it('shows a hand-merged sheet the reason on the merged reports only, as an auto-grouped sheet does', async () => {
    const reports = threeReports();
    reports[0] = { ...reports[0], groupingReason: 'Manually merged' };
    reports[1] = { ...reports[1], groupingReason: 'Manually merged' };
    const sheet = await show(detailOf(reports, { issue: issueOf({ reportCount: 3, representativeSubmissionId: 'r1' }) }));
    const reasons = rows(sheet).map((row) => row.querySelector('.cxe-grouping-reason')?.textContent ?? null);
    expect(reasons).toEqual([null, 'Grouped because: Manually merged', null]);
  });

  it('shows the written text, its tags, the page path and a placeholder for a report with no page', async () => {
    const sheet = await show();
    const first = rows(sheet)[0];
    expect(text(first.querySelector('.cxe-report-text'))).toBe('Saving my lasagna recipe fails.');
    expect(Array.from(first.querySelectorAll('.tag')).map((node) => node.textContent?.replace('category', '').replace('tag', '').trim())).toEqual(['[bug]', '[urgent]']);
    expect(text(first.querySelector('.cxe-grouping-path'))).toBe('/recipes/new');
    expect(text(rows(sheet)[2].querySelector('.cxe-grouping-path'))).toBe('no page captured');
  });

  it('drops the report list and the split button for an issue with one report', async () => {
    const sheet = await show(detailOf([occurrence('r1')], { issue: issueOf({ reportCount: 1 }) }));
    expect(text(sheet.querySelector('.cxe-grouping-heading'))).toBe('1 report · one issue');
    expect(sheet.querySelector('.cxe-grouping-reports')).toBeNull();
    expect(sheet.querySelector<HTMLElement>('[data-split-issue]')!.hidden).toBe(true);
    expect(sheet.querySelector('.cxe-grouping-merge')).not.toBeNull();
  });

  it('leaves the selection line empty for an issue with one report', async () => {
    const sheet = await show(detailOf([occurrence('r1')], { issue: issueOf({ reportCount: 1 }) }));
    expect(text(sheet.querySelector('.cxe-grouping-selection'))).toBe('');
  });

  it('opens a report from its inspect button and closes the sheet', async () => {
    const sheet = await show();
    click(rows(sheet)[1].querySelector('.cxe-report-actions button'));
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(host.went).toEqual([{ page: 'inbox', id: 'r2' }]);
  });

  it('links the original tracker issue of a report when it has a web link only', async () => {
    const reports = threeReports();
    reports[0] = { ...reports[0], raisedRef: 'https://github.com/acme/shop/issues/7' };
    reports[1] = { ...reports[1], raisedRef: 'javascript:alert(1)' };
    const sheet = await show(detailOf(reports, { issue: issueOf({ reportCount: 3 }) }));
    const link = rows(sheet)[0].querySelector<HTMLAnchorElement>('a')!;
    expect(link.getAttribute('href')).toBe('https://github.com/acme/shop/issues/7');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(rows(sheet)[1].querySelector('a')).toBeNull();
  });

  it('loads the next page of reports with the cursor and refuses a page of a changed issue', async () => {
    const detail = detailOf(threeReports(), { issue: issueOf({ reportCount: 5 }), nextCursor: 'c1' });
    const sheet = await show(detail, ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/issues/iss-1' && url.searchParams.get('cursor') === 'c1') {
        return { status: 200, data: detailOf([occurrence('r4'), occurrence('r5'), occurrence('r1')], { issue: issueOf({ reportCount: 5 }), nextCursor: null }) };
      }
      return undefined;
    });
    click(sheet.querySelector('[data-load-reports]'));
    await settle();
    expect(rows(sheet).map((row) => row.dataset.report)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
    expect(sheet.querySelector('[data-load-reports]')).toBeNull();
  });

  it('says the issue changed when the next page belongs to another revision', async () => {
    const detail = detailOf(threeReports(), { issue: issueOf({ reportCount: 5 }), nextCursor: 'c1' });
    const sheet = await show(detail, ({ method, url }) => (method === 'GET' && url.searchParams.get('cursor') === 'c1' ? { status: 200, data: detailOf([occurrence('r4')], { issue: issueOf({ reportCount: 5, revision: 9 }) }) } : undefined));
    click(sheet.querySelector('[data-load-reports]'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-alert'))).toBe('This issue changed. Refresh and retry.refresh');
    expect(rows(sheet)).toHaveLength(3);
  });
});

describe('moving reports to a new issue', () => {
  it('starts with the split button disabled and says how many reports can be picked', async () => {
    const sheet = await show();
    const split = sheet.querySelector<HTMLButtonElement>('[data-split-issue]')!;
    expect(split.disabled).toBe(true);
    expect(text(sheet.querySelector('.cxe-grouping-selection'))).toBe('Select up to 100 reports that describe a different issue.');
    check(sheet, 'r2');
    expect(split.disabled).toBe(false);
    expect(text(sheet.querySelector('.cxe-grouping-selection'))).toBe('1 selected');
  });

  it('keeps at least one report in the issue', async () => {
    const sheet = await show();
    check(sheet, 'r1');
    check(sheet, 'r2');
    check(sheet, 'r3');
    expect(sheet.querySelector<HTMLButtonElement>('[data-split-issue]')!.disabled).toBe(true);
    expect(text(sheet.querySelector('.cxe-grouping-selection'))).toBe('3 selected · Leave at least one report in this issue.');
    check(sheet, 'r3', false);
    expect(sheet.querySelector<HTMLButtonElement>('[data-split-issue]')!.disabled).toBe(false);
  });

  it('refuses the 101st report', async () => {
    const many = Array.from({ length: 101 }, (_, index) => occurrence(`m${index}`));
    const sheet = await show(detailOf(many, { issue: issueOf({ reportCount: 150 }) }));
    for (let index = 0; index < 100; index += 1) check(sheet, `m${index}`);
    expect(text(sheet.querySelector('.cxe-grouping-selection'))).toBe('100 selected');
    check(sheet, 'm100');
    expect(sheet.querySelector<HTMLInputElement>('[data-select-report="m100"]')!.checked).toBe(false);
    expect(text(sheet.querySelector('.cxe-grouping-status'))).toBe('Select up to 100 reports at a time.');
  });

  it('splits the selection with the issue revision, tells the host and opens the new issue', async () => {
    const sheet = await show(undefined, ({ method, url }) => (method === 'POST' && url.pathname === '/api/issues/iss-1/split' ? { status: 200, data: SPLIT_RESULT } : undefined));
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    expect(requestsTo('/api/issues/iss-1/split', 'POST')[0].body).toEqual({ submissionIds: ['r3'], expectedRevision: 3 });
    expect(changes).toBe(1);
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(host.went).toEqual([{ page: 'inbox', id: 'r3' }]);
    expect(host.toasts.at(-1)).toEqual({ message: 'moved the report to a new issue', tone: 'done' });
  });

  it('locks the sheet when an analysis refresh was not queued and retries it', async () => {
    const queuedLater = { ...SPLIT_RESULT, createdQueued: false, sourceQueued: false };
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/split') return { status: 200, data: queuedLater };
      if (method === 'GET' && url.pathname === '/api/issues/iss-9') return { status: 200, data: detailOf([occurrence('r3')], { issue: SPLIT_RESULT.created }) };
      if (method === 'POST' && url.pathname === '/api/submissions/r3/re-distill') return { status: 200, data: { ok: true, queued: true } };
      return undefined;
    });
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    expect(root.querySelector('.cx-sheet-overlay')).not.toBeNull();
    expect(text(sheet.querySelector('.cxe-grouping-alert'))).toContain('Grouping saved, but the analysis refresh was not queued. Your reports are safe.');
    expect(Array.from(sheet.querySelectorAll('.cxe-grouping-content button, .cxe-grouping-content input')).every((node) => (node as HTMLButtonElement).disabled)).toBe(true);
    expect(sheet.querySelector<HTMLButtonElement>('[data-split-issue]')!.disabled).toBe(true);
    click(sheet.querySelector('[data-retry-analysis]'));
    await settle();
    expect(requestsTo('/api/submissions/r3/re-distill', 'POST')[0].body).toEqual({ expectedRevision: 1 });
  });

  it('uses one alert for the locked notice and splits several reports in one request', async () => {
    const queuedLater = { ...SPLIT_RESULT, createdQueued: false, sourceQueued: false };
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/split') return { status: 200, data: queuedLater };
      return undefined;
    });
    check(sheet, 'r2');
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    expect(sheet.querySelectorAll('[role="alert"]').length).toBe(1);
    expect(requestsTo('/api/issues/iss-1/split', 'POST')[0].body).toEqual({ submissionIds: ['r2', 'r3'], expectedRevision: 3 });
  });

  it('keeps the locked sheet when the retry is still refused, then leads to the updated issue', async () => {
    const queuedLater = { ...SPLIT_RESULT, createdQueued: false, sourceQueued: true };
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/split') return { status: 200, data: queuedLater };
      if (method === 'GET' && url.pathname === '/api/issues/iss-9') return { status: 200, data: detailOf([occurrence('r3')], { issue: SPLIT_RESULT.created }) };
      if (method === 'POST' && url.pathname === '/api/submissions/r3/re-distill') return { status: 200, data: { ok: true, queued: false } };
      return undefined;
    });
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    click(sheet.querySelector('[data-retry-analysis]'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-alert'))).toContain('1 issue still needs analysis queued. The analysis was not queued. Try again.');
    expect(root.querySelector('.cx-sheet-overlay')).not.toBeNull();
    const view = Array.from(sheet.querySelectorAll('.cxe-grouping-alert button')).find((node) => text(node) === 'view updated issue');
    click(view ?? null);
    expect(host.went).toEqual([{ page: 'inbox', id: 'r3' }]);
  });

  it('says the issue changed on a conflict and refreshes from the refresh button', async () => {
    let revision = 3;
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/split') {
        revision = 4;
        return { status: 409, data: { error: 'Issue changed or work on the app is in progress. Refresh and retry.' } };
      }
      if (method === 'GET' && url.pathname === '/api/issues/iss-1') return { status: 200, data: detailOf(threeReports(), { issue: issueOf({ reportCount: 3, revision }) }) };
      return undefined;
    });
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    const alert = sheet.querySelector<HTMLElement>('.cxe-grouping-alert')!;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(text(alert)).toBe('This issue changed. Refresh and retry.refresh');
    expect(host.went).toEqual([]);
    click(alert.querySelector('button'));
    await settle();
    expect(alert.textContent).toBe('');
    check(sheet, 'r3');
    expect(sheet.querySelector<HTMLInputElement>('[data-select-report="r3"]')!.checked).toBe(true);
    expect(text(sheet.querySelector('.cxe-grouping-selection'))).toBe('1 selected');
  });

  it('shows another conflict the way the server worded it', async () => {
    const sheet = await show(undefined, ({ method, url }) => (method === 'POST' && url.pathname === '/api/issues/iss-1/split' ? { status: 409, data: { error: 'A coding run is still active on this issue.' } } : undefined));
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-alert p'))).toBe('A coding run is still active on this issue.');
  });

  it('shows a short sentence for a server error and sends a signed out answer to the host', async () => {
    let status = 500;
    const sheet = await show(undefined, ({ method, url }) => (method === 'POST' && url.pathname === '/api/issues/iss-1/split' ? { status, data: { error: 'stack trace' } } : undefined));
    check(sheet, 'r3');
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-alert p'))).toBe('Something went wrong on our side. Try again in a minute.');
    expect(sheet.textContent).not.toContain('stack trace');
    status = 401;
    click(sheet.querySelector('[data-split-issue]'));
    await settle();
    expect(host.authErrors).toBe(1);
  });
});

describe('merging with another issue', () => {
  const OTHER = issueOf({ id: 'iss-2', revision: 5, reportCount: 2, representativeSubmissionId: 'x1', distilled: { title: 'Recipe save returns a 500', category: 'bug', severity: 'high', summary: 'Saving a recipe fails on the server.', steps: [] } });

  function listing(items: unknown[]): Handler {
    return ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/issues') return { status: 200, data: { items, total: items.length, page: 1, perPage: 20, ids: [], reportTotal: 0, stats: {} } };
      if (method === 'GET' && url.pathname === '/api/issues/iss-2') return { status: 200, data: detailOf([occurrence('x1'), occurrence('x2')], { issue: OTHER }) };
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/merge') return { status: 200, data: { issue: OTHER, queued: true } };
      return undefined;
    };
  }

  async function search(sheet: HTMLElement, query = 'recipe'): Promise<void> {
    const input = sheet.querySelector<HTMLInputElement>('#cxe-grouping-search')!;
    input.value = query;
    click(sheet.querySelector('[data-search-issues]'));
    await settle();
  }

  it('searches the open issues of the app, leaving the issue itself out', async () => {
    const sheet = await show(undefined, listing([
      { id: 'a', issue_id: 'iss-1', title: 'This one', raw_preview: 'x', report_count: 3 },
      { id: 'b', issue_id: 'iss-2', title: 'Recipe save returns a 500', raw_preview: 'x', report_count: 2 },
      { id: 'c', issue_id: null, title: 'Loose', raw_preview: 'x' }
    ]));
    await search(sheet);
    const request = fixture.requests.find((entry) => entry.url.startsWith('/api/issues?'))!;
    const params = new URL(request.url, 'http://x').searchParams;
    expect(Object.fromEntries(params)).toEqual({ project: 'p1', status: 'open', q: 'recipe', perPage: '20' });
    expect(Array.from(sheet.querySelectorAll('.cxe-grouping-result')).map((node) => text(node))).toEqual(['Recipe save returns a 500 · 2 reports']);
  });

  it('searches on Enter and says when nothing matches', async () => {
    const sheet = await show(undefined, listing([]));
    const input = sheet.querySelector<HTMLInputElement>('#cxe-grouping-search')!;
    input.value = 'nothing';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-count'))).toBe('No matching open issues.');
    expect(sheet.querySelectorAll('.cxe-grouping-result')).toHaveLength(0);
  });

  it('puts the focus back on the search field after a search', async () => {
    const sheet = await show(undefined, listing([]));
    const input = sheet.querySelector<HTMLInputElement>('#cxe-grouping-search')!;
    input.focus();
    input.value = 'x';
    click(sheet.querySelector('[data-search-issues]'));
    await settle();
    expect(root.activeElement).toBe(input);
  });

  it('writes the number of matches beside the list, not in the sheet status above the heading', async () => {
    const sheet = await show(undefined, listing([{ id: 'b', issue_id: 'iss-2', title: 'Recipe save returns a 500', raw_preview: 'x', report_count: 2 }]));
    await search(sheet);
    expect(text(sheet.querySelector('.cxe-grouping-count'))).toBe('1 open issue found.');
    expect(text(sheet.querySelector('.cxe-grouping-status'))).toBe('');
    const empty = await show(undefined, listing([]));
    await search(empty);
    expect(text(empty.querySelector('.cxe-grouping-count'))).toBe('No matching open issues.');
  });

  it('words a preview of a sent issue with its tracker name', async () => {
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/issues') return { status: 200, data: { items: [{ id: 'b', issue_id: 'iss-2', title: 'Sent one', raw_preview: 'x', report_count: 2 }], total: 1, page: 1, perPage: 20, ids: [], reportTotal: 0, stats: {} } };
      if (method === 'GET' && url.pathname === '/api/issues/iss-2') return { status: 200, data: detailOf([occurrence('x1')], { issue: issueOf({ id: 'iss-2', status: 'raised', reportCount: 2 }), links: [{ issueId: 'iss-2', provider: 'linear', destination: 'ENG', state: 'created', url: null, error: null }] }) };
      return undefined;
    });
    await search(sheet);
    click(sheet.querySelector('.cxe-grouping-result'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-preview'))).toContain('2 reports · sent to Linear.');
  });

  it('gives every match a visible merge action that previews the issue like its title does', async () => {
    const sheet = await show(undefined, listing([{ id: 'b', issue_id: 'iss-2', title: 'Recipe save returns a 500', raw_preview: 'x', report_count: 2 }]));
    await search(sheet);
    const act = sheet.querySelector<HTMLButtonElement>('.cxe-grouping-merge-into')!;
    expect(text(act)).toBe('merge into this');
    expect(act.getAttribute('aria-label')).toBe('merge into this issue: Recipe save returns a 500');
    click(act);
    await settle();
    expect(sheet.querySelector('.cxe-grouping-result')!.getAttribute('aria-pressed')).toBe('true');
    expect(sheet.querySelector('[data-merge-issue]')).not.toBeNull();
    expect(act.hasAttribute('aria-pressed')).toBe(false);
    expect(sheet.querySelector('.cxe-grouping-result')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('previews the chosen issue and merges into it with both revisions, then opens it', async () => {
    const sheet = await show(undefined, listing([{ id: 'b', issue_id: 'iss-2', title: 'Recipe save returns a 500', raw_preview: 'x', report_count: 2 }]));
    await search(sheet);
    click(sheet.querySelector('.cxe-grouping-result'));
    await settle();
    expect(sheet.querySelector('.cxe-grouping-result')!.getAttribute('aria-pressed')).toBe('true');
    const preview = sheet.querySelector<HTMLElement>('.cxe-grouping-preview')!;
    expect(text(preview.querySelector('.cxe-grouping-preview-title'))).toBe('Recipe save returns a 500');
    expect(text(preview.querySelector('.cxe-grouping-preview-summary'))).toBe('Saving a recipe fails on the server.');
    expect(text(preview)).toContain('2 reports · open. All 3 reports from this issue will move into it.');
    click(preview.querySelector('[data-merge-issue]'));
    await settle();
    expect(requestsTo('/api/issues/iss-1/merge', 'POST')[0].body).toEqual({ targetIssueId: 'iss-2', expectedRevision: 3, expectedTargetRevision: 5 });
    expect(changes).toBe(1);
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(host.went).toEqual([{ page: 'inbox', id: 'x1' }]);
    expect(host.toasts.at(-1)).toEqual({ message: 'merged the issues', tone: 'done' });
  });

  it('refuses an issue of another app', async () => {
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/issues') return { status: 200, data: { items: [{ id: 'b', issue_id: 'iss-2', title: 'Elsewhere', raw_preview: 'x' }], total: 1, page: 1, perPage: 20, ids: [], reportTotal: 0, stats: {} } };
      if (method === 'GET' && url.pathname === '/api/issues/iss-2') return { status: 200, data: detailOf([occurrence('x1')], { issue: issueOf({ id: 'iss-2', projectId: 'p2' }) }) };
      return undefined;
    });
    await search(sheet);
    click(sheet.querySelector('.cxe-grouping-result'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-alert p'))).toBe('Choose another issue in this app.');
    expect(sheet.querySelector('[data-merge-issue]')).toBeNull();
  });

  it('opens the merge section and the preview from a possible match', async () => {
    serve(() => detailOf(threeReports(), { issue: issueOf({ reportCount: 3 }) }), listing([]));
    open({ submission: { possibleIssueId: 'iss-2' } });
    await settle();
    const sheet = root.querySelector<HTMLElement>('.cx-sheet-overlay')!;
    expect(text(sheet.querySelector('.cxe-grouping-possible'))).toContain('Possible match. It was kept separate because the match was uncertain.');
    const merge = sheet.querySelector<HTMLDetailsElement>('.cxe-grouping-merge')!;
    expect(merge.open).toBe(false);
    click(sheet.querySelector('.cxe-grouping-possible button'));
    await settle();
    expect(merge.open).toBe(true);
    expect(sheet.querySelector('[data-merge-issue]')).not.toBeNull();
  });

  it('keeps the sheet locked after a merge whose analysis was not queued', async () => {
    const sheet = await show(undefined, ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/merge') return { status: 200, data: { issue: OTHER, queued: false } };
      return listing([{ id: 'b', issue_id: 'iss-2', title: 'Recipe save returns a 500', raw_preview: 'x', report_count: 2 }])({ method, url } as FixtureRequest);
    });
    await search(sheet);
    click(sheet.querySelector('.cxe-grouping-result'));
    await settle();
    click(sheet.querySelector('[data-merge-issue]'));
    await settle();
    expect(text(sheet.querySelector('.cxe-grouping-alert'))).toContain('Grouping saved, but the analysis refresh was not queued.');
    expect(sheet.querySelector<HTMLButtonElement>('[data-search-issues]')!.disabled).toBe(true);
  });
});

describe('linked trackers', () => {
  function links(...entries: Array<Partial<IssueLink>>): IssueDetail {
    return detailOf(threeReports(), {
      issue: issueOf({ reportCount: 3 }),
      links: entries.map((entry) => ({ issueId: 'iss-1', provider: 'github', destination: 'acme/shop', state: 'created', url: null, error: null, ...entry }))
    });
  }

  it('words a created link as sent to GitHub with a link to the issue, and offers nothing else for created or failed links', async () => {
    const sheet = await show(links({ url: 'https://github.com/acme/shop/issues/1' }, { state: 'failed', provider: 'linear', destination: 'ENG' }));
    const rowsFound = Array.from(sheet.querySelectorAll('.cxe-grouping-link'));
    expect(text(rowsFound[0])).toBe('GitHub · acme/shopSent to GitHub. open issue ↗');
    expect(rowsFound[0].querySelector('a')!.getAttribute('href')).toBe('https://github.com/acme/shop/issues/1');
    expect(text(rowsFound[1])).toBe('Linear · ENGSending to Linear failed. You can send it again.');
    expect(sheet.querySelector('[data-discard-link]')).toBeNull();
    expect(sheet.querySelector('[data-reconcile-link]')).toBeNull();
  });

  it('does not call a link the owner marked as not created a failure', async () => {
    const sheet = await show(links({ state: 'failed', error: 'Marked as not created by the owner' }));
    expect(text(sheet.querySelector('.cxe-grouping-link'))).toBe('GitHub · acme/shopNot sent to GitHub. You can send it again.');
  });

  it('discards an unconfirmed link and loads the issue again', async () => {
    let discarded = false;
    const sheet = await show(links({ state: 'uncertain' }), ({ method, url }) => {
      if (method === 'POST' && url.pathname === '/api/issues/iss-1/links/discard') {
        discarded = true;
        return { status: 200, data: { ok: true } };
      }
      return undefined;
    });
    expect(text(sheet.querySelector('.cxe-grouping-link'))).toContain('Not confirmed. Check GitHub and link the existing issue to avoid a duplicate');
    click(sheet.querySelector('[data-discard-link]'));
    await settle();
    expect(discarded).toBe(true);
    expect(requestsTo('/api/issues/iss-1/links/discard', 'POST')[0].body).toEqual({ provider: 'github', destination: 'acme/shop' });
    expect(requestsTo('/api/issues/iss-1', 'GET').length).toBeGreaterThanOrEqual(2);
    expect(changes).toBe(1);
  });

  it('shows the server message when a link cannot be discarded yet', async () => {
    const sheet = await show(links({ state: 'creating' }), ({ method, url }) => (method === 'POST' && url.pathname.endsWith('/links/discard') ? { status: 409, data: { error: 'The tracker request may still be running. Wait two minutes before marking it as not created.' } } : undefined));
    click(sheet.querySelector('[data-discard-link]'));
    await settle();
    expect(sheet.querySelector('.cxe-grouping-alert')!.textContent).toContain('Wait two minutes');
  });

  it('asks for a full https address before linking an existing issue, then links it', async () => {
    const sheet = await show(links({ state: 'uncertain' }), ({ method, url }) => (method === 'POST' && url.pathname.endsWith('/links/reconcile') ? { status: 200, data: { ok: true, url: 'https://github.com/acme/shop/issues/5' } } : undefined));
    const input = sheet.querySelector<HTMLInputElement>('[data-reconcile-url]')!;
    input.value = 'http://github.com/acme/shop/issues/5';
    click(sheet.querySelector('[data-reconcile-link]'));
    await settle();
    expect(requestsTo('/api/issues/iss-1/links/reconcile', 'POST')).toHaveLength(0);
    expect(text(sheet.querySelector('.field-error'))).toBe('Enter the full HTTPS URL of the existing issue.');
    input.value = 'https://github.com/acme/shop/issues/5';
    click(sheet.querySelector('[data-reconcile-link]'));
    await settle();
    expect(requestsTo('/api/issues/iss-1/links/reconcile', 'POST')[0].body).toEqual({ provider: 'github', destination: 'acme/shop', url: 'https://github.com/acme/shop/issues/5' });
  });
});

describe('failures while loading', () => {
  it('shows a refresh when the issue cannot be loaded and loads it on refresh', async () => {
    let down = true;
    serve(() => detailOf(threeReports(), { issue: issueOf({ reportCount: 3 }) }), ({ method, url }) => (down && method === 'GET' && url.pathname === '/api/issues/iss-1' ? { status: 500, data: { error: 'down' } } : undefined));
    open();
    await settle();
    const sheet = root.querySelector<HTMLElement>('.cx-sheet-overlay')!;
    expect(text(sheet.querySelector('.cxe-grouping-alert'))).toBe('Something went wrong on our side. Try again in a minute.refresh');
    expect(sheet.querySelector('.cxe-grouping-loading')).toBeNull();
    down = false;
    click(sheet.querySelector('.cxe-grouping-alert button'));
    await settle();
    expect(rows(sheet)).toHaveLength(3);
  });

  it('does nothing after the sheet closed', async () => {
    serve(() => detailOf(threeReports(), { issue: issueOf({ reportCount: 3 }) }));
    open();
    click(root.querySelector('.cx-sheet-close'));
    await settle();
    expect(root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(host.authErrors).toBe(0);
  });
});
