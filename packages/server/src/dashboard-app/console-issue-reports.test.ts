// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHROME_MAC, SAFARI_IPHONE, context, detailOf, issueOf, occurrence } from './console-issue-parts-fixtures';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import type { IssueDetail, IssueOccurrence } from './submissions-api';

type Reports = typeof import('./console-issue-reports');

let reports: Reports;
let root: ShadowRoot;
let fixture: Fixture;
let controller: AbortController;
let shown: string[];
let authErrors: number;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  reports = await import('./console-issue-reports');
  root = (await import('./state')).shadow;
});

beforeEach(() => {
  fixture = createFixture();
  installFetch(fixture);
  controller = new AbortController();
  shown = [];
  authErrors = 0;
});

afterEach(() => {
  controller.abort();
  root.replaceChildren();
});

function mount(detail: IssueDetail): ReturnType<Reports['mountReports']> {
  const result = reports.mountReports({
    detail,
    signal: controller.signal,
    onShowEvidence: (id) => {
      shown.push(id);
    },
    onAuthError: () => {
      authErrors += 1;
    }
  });
  root.append(result.element);
  return result;
}

function threeReports(): IssueOccurrence[] {
  return [
    occurrence('r1', {
      raw: 'Tried to save my lasagna recipe and it just said "Something went wrong". [tags: bug, urgent]',
      createdAt: '2026-10-16T14:02:00Z',
      context: context()
    }),
    occurrence('r2', {
      raw: 'Save does not work.',
      createdAt: '2026-10-14T09:47:00Z',
      groupingReason: 'same failing request POST /api/recipes',
      context: context({ url: 'https://pocket.example.com/recipes/list', userAgent: SAFARI_IPHONE, viewport: { width: 390, height: 844 } })
    }),
    occurrence('r3', { raw: 'Clicking save shows an error', createdAt: '2026-10-09T20:15:00Z', context: context({ url: '', userAgent: '', viewport: { width: 0, height: 0 } }) })
  ];
}

function items(element: HTMLElement): HTMLElement[] {
  return Array.from(element.querySelectorAll<HTMLElement>('.cxe-report'));
}

function more(element: HTMLElement): HTMLButtonElement | null {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find((candidate) => candidate.textContent === 'load more reports') ?? null;
}

describe('mountReports list', () => {
  it('shows the count from the issue and newest first', () => {
    const detail = detailOf(threeReports(), { issue: issueOf({ reportCount: 12 }), nextCursor: 'c1' });
    const { element } = mount(detail);
    expect(element.getAttribute('aria-label')).toBe('reports in this issue');
    expect(element.querySelector('.ui-eyebrow')!.textContent).toBe('reports in this issue · 12');
    expect(element.querySelector('.cxe-reports-sort')!.textContent).toBe('newest first');
    expect(items(element)).toHaveLength(3);
  });

  it('shows the tester text with tags split off as tag chips', () => {
    const { element } = mount(detailOf(threeReports()));
    const first = items(element)[0];
    expect(first.querySelector('.cxe-report-text')!.textContent).toBe('Tried to save my lasagna recipe and it just said "Something went wrong".');
    expect(Array.from(first.querySelectorAll('.tag')).map((node) => node.textContent?.replace(/^category /, '').replace(/^tag /, ''))).toEqual(['[bug]', '[urgent]']);
  });

  it('shows received time, path, browser and viewport and leaves out missing parts', () => {
    const { element } = mount(detailOf(threeReports()));
    const metas = items(element).map((item) => item.querySelector('.cxe-report-meta')!.textContent);
    expect(metas[0]).toMatch(/^received Oct 1[56], \d\d:\d\d · \/recipes\/new · Chrome 129 · 1440×900$/);
    expect(metas[1]).toMatch(/^received Oct 1[34], \d\d:\d\d · \/recipes\/list · Safari 17 · 390×844$/);
    expect(metas[2]).toMatch(/^received Oct (9|10), \d\d:\d\d$/);
    expect(CHROME_MAC).toContain('Chrome');
  });

  it('shows why a report was grouped only when there is a reason', () => {
    const { element } = mount(detailOf(threeReports()));
    const reasons = items(element).map((item) => item.querySelector('.cxe-report-reason')?.textContent ?? null);
    expect(reasons).toEqual([null, 'grouped because: same failing request POST /api/recipes', null]);
  });

  it('shows no grouping reason for the report that started the issue', () => {
    const founder = occurrence('r1', { raw: 'Lasagna would not save', createdAt: '2026-10-01T09:00:00Z', groupingReason: 'No confident match to an open issue' });
    const joined = occurrence('r2', { raw: 'Save fails too', createdAt: '2026-10-02T09:00:00Z', groupingReason: 'same failing request POST /api/recipes' });
    const { element } = mount(detailOf([joined, founder], { issue: issueOf({ representativeSubmissionId: 'r1' }) }));
    const reasons = items(element).map((item) => item.querySelector('.cxe-report-reason')?.textContent ?? null);
    expect(reasons).toEqual(['grouped because: same failing request POST /api/recipes', null]);
  });

  it('says so when a report has no written feedback', () => {
    const { element } = mount(detailOf([occurrence('r1', { raw: ' [tags: bug]' })]));
    expect(items(element)[0].querySelector('.cxe-report-text')!.textContent).toBe('No written feedback.');
  });
});

describe('mountReports show its evidence', () => {
  it('calls onShowEvidence with the report id and moves focus to the evidence caption', () => {
    const caption = document.createElement('p');
    caption.className = 'cxe-evidence-caption';
    caption.setAttribute('tabindex', '-1');
    root.append(caption);
    const { element } = mount(detailOf(threeReports()));
    const link = items(element)[1].querySelector<HTMLButtonElement>('button')!;
    expect(link.textContent).toBe('show its evidence');
    link.click();
    expect(shown).toEqual(['r2']);
    expect(root.activeElement).toBe(caption);
  });

  it('still reports the choice when there is no caption to focus', () => {
    const { element } = mount(detailOf(threeReports()));
    items(element)[0].querySelector<HTMLButtonElement>('button')!.click();
    expect(shown).toEqual(['r1']);
  });
});

describe('mountReports load more', () => {
  function pages(): void {
    fixture.route = ({ url }) => {
      if (url.pathname !== '/api/issues/iss-1') return undefined;
      const cursor = url.searchParams.get('cursor');
      if (cursor === 'c1') return { status: 200, data: detailOf([occurrence('r4', { raw: 'Fourth' }), occurrence('r5', { raw: 'Fifth' })], { nextCursor: 'c2' }) };
      if (cursor === 'c2') return { status: 200, data: detailOf([occurrence('r6', { raw: 'Sixth' })], { nextCursor: null }) };
      return undefined;
    };
  }

  it('has no button when there is no next page', () => {
    const { element } = mount(detailOf(threeReports()));
    expect(more(element)).toBeNull();
  });

  it('fetches with the cursor, appends, and disappears when the cursor is null', async () => {
    pages();
    const { element } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/issues/iss-1')).map((request) => request.url)).toEqual(['/api/issues/iss-1?cursor=c1']);
    expect(items(element).map((item) => item.querySelector('.cxe-report-text')!.textContent).slice(3)).toEqual(['Fourth', 'Fifth']);
    expect(more(element)).not.toBeNull();
    more(element)!.click();
    await settle();
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/issues/iss-1')).map((request) => request.url)).toEqual(['/api/issues/iss-1?cursor=c1', '/api/issues/iss-1?cursor=c2']);
    expect(items(element)).toHaveLength(6);
    expect(more(element)).toBeNull();
  });

  it('does not repeat a report the next page returns again', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/issues/iss-1' ? { status: 200, data: detailOf([occurrence('r3', { raw: 'Again' }), occurrence('r4', { raw: 'Fourth' })]) } : undefined);
    const { element } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    expect(items(element)).toHaveLength(4);
  });

  it('marks the button busy while the page loads and ignores a second click', async () => {
    pages();
    fixture.hold = ['/api/issues/iss-1'];
    const { element } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    const button = more(element)!;
    button.click();
    await settle();
    expect(button.getAttribute('aria-busy')).toBe('true');
    button.click();
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/issues/iss-1'))).toHaveLength(1);
    fixture.held.forEach((held) => held.release());
    await settle();
    expect(items(element)).toHaveLength(5);
  });

  it('shows the error with a retry in place and recovers', async () => {
    let attempts = 0;
    fixture.route = ({ url }) => {
      if (url.pathname !== '/api/issues/iss-1') return undefined;
      attempts += 1;
      return attempts === 1 ? { status: 500, data: { error: 'down' } } : { status: 200, data: detailOf([occurrence('r4', { raw: 'Fourth' })]) };
    };
    const { element } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    const alert = element.querySelector('.cxe-reports-more [role="alert"]')!;
    expect(alert.textContent).toContain("Couldn't load more reports.");
    expect(items(element)).toHaveLength(3);
    alert.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(attempts).toBe(2);
    expect(items(element)).toHaveLength(4);
    expect(element.querySelector('.cxe-reports-more [role="alert"]')).toBeNull();
    expect(more(element)).toBeNull();
  });

  it('sends a signed out answer to onAuthError and stays quiet', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/issues/iss-1' ? { status: 401, data: {} } : undefined);
    const { element } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    expect(authErrors).toBe(1);
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('ignores an answer that arrives after the signal aborts', async () => {
    pages();
    fixture.hold = ['/api/issues/iss-1'];
    const { element } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    controller.abort();
    fixture.held.forEach((held) => held.release());
    await settle();
    expect(items(element)).toHaveLength(3);
  });
});

describe('mountReports update', () => {
  it('re-renders from the new first page and drops pages loaded before', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/issues/iss-1' ? { status: 200, data: detailOf([occurrence('r4', { raw: 'Fourth' })]) } : undefined);
    const { element, update } = mount(detailOf(threeReports(), { nextCursor: 'c1', issue: issueOf({ reportCount: 4 }) }));
    more(element)!.click();
    await settle();
    expect(items(element)).toHaveLength(4);
    update(detailOf(threeReports().slice(0, 2), { nextCursor: 'c9', issue: issueOf({ reportCount: 5 }) }));
    expect(items(element)).toHaveLength(2);
    expect(element.querySelector('.ui-eyebrow')!.textContent).toBe('reports in this issue · 5');
    expect(more(element)).not.toBeNull();
    fixture.requests.length = 0;
    more(element)!.click();
    await settle();
    expect(fixture.requests[0].url).toBe('/api/issues/iss-1?cursor=c9');
  });

  it('drops an answer that was still on its way when the page was replaced', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/issues/iss-1' ? { status: 200, data: detailOf([occurrence('r4', { raw: 'Fourth' })]) } : undefined);
    fixture.hold = ['/api/issues/iss-1'];
    const { element, update } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    update(detailOf(threeReports(), { nextCursor: 'c1' }));
    fixture.held.forEach((held) => held.release());
    await settle();
    expect(items(element)).toHaveLength(3);
    expect(more(element)!.getAttribute('aria-busy')).toBeNull();
  });

  it('keeps the button from a failed load usable after an update', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/issues/iss-1' ? { status: 500, data: { error: 'down' } } : undefined);
    const { element, update } = mount(detailOf(threeReports(), { nextCursor: 'c1' }));
    more(element)!.click();
    await settle();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    update(detailOf(threeReports(), { nextCursor: 'c1' }));
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(more(element)).not.toBeNull();
  });
});
