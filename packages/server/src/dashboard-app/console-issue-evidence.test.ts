// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHROME_MAC, SAFARI_IPHONE, context, detailOf, issueOf, occurrence, submissionOf } from './console-issue-parts-fixtures';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import type { IssueData } from './console-issue-parts';

const replayMocks = vi.hoisted(() => ({
  mount: vi.fn(),
  stop: vi.fn(),
  pause: vi.fn()
}));

vi.mock('./console-replay', () => ({ mountConsoleReplay: replayMocks.mount, stopConsoleReplay: replayMocks.stop, pauseConsoleReplay: replayMocks.pause }));

type Evidence = typeof import('./console-issue-evidence');
type Facts = typeof import('./console-issue-evidence-facts');

let evidence: Evidence;
let facts: Facts;
let root: ShadowRoot;
let fixture: Fixture;
let controller: AbortController;
let authErrors: number;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  evidence = await import('./console-issue-evidence');
  facts = await import('./console-issue-evidence-facts');
  root = (await import('./state')).shadow;
});

beforeEach(() => {
  fixture = createFixture();
  installFetch(fixture);
  controller = new AbortController();
  authErrors = 0;
  replayMocks.mount.mockReset();
  replayMocks.stop.mockReset();
  replayMocks.mount.mockImplementation(async (container: HTMLElement) => {
    container.replaceChildren(Object.assign(document.createElement('div'), { className: 'fake-player', textContent: 'player' }));
    return true;
  });
});

afterEach(() => {
  controller.abort();
  root.replaceChildren();
});

const CONSOLE = [
  { level: 'log', text: 'GET /api/recipes/draft 200', time: '2026-10-16T14:02:09Z' },
  { level: 'warn', text: 'slow request', time: '2026-10-16T14:02:10Z' },
  { level: 'error', text: 'Uncaught (in promise) Error: save failed', time: '2026-10-16T14:02:11Z' }
];

function mount(data: IssueData): ReturnType<Evidence['mountEvidence']> {
  const result = evidence.mountEvidence({ data, root, signal: controller.signal, onAuthError: () => { authErrors += 1; } });
  root.append(result.element);
  return result;
}

function issueData(): IssueData {
  const reports = [
    occurrence('r1', { context: context({ console: CONSOLE, screenshotRef: 's1', replayRef: 'p1' }), createdAt: '2026-10-16T14:02:09Z' }),
    occurrence('r2', { context: context({ screenshotRef: 's2', userAgent: SAFARI_IPHONE, viewport: { width: 390, height: 844 }, url: 'https://pocket.example.com/recipes/list', language: 'de-DE' }), createdAt: '2026-10-14T09:47:00Z' }),
    occurrence('r3', { context: context({ console: [CONSOLE[0]], screenshotRef: 's3', replayRef: 'p3' }), createdAt: '2026-10-09T20:15:00Z' })
  ];
  return { submission: submissionOf({ id: 'r1', issue: issueOf() }), detail: detailOf(reports, { issue: issueOf({ representativeSubmissionId: 'r1' }) }) };
}

function tabButtons(element: HTMLElement): HTMLButtonElement[] {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
}

function tabNamed(element: HTMLElement, name: string): HTMLButtonElement {
  const tab = tabButtons(element).find((candidate) => candidate.querySelector('.ui-tab-label')!.textContent === name);
  if (!tab) throw new Error(`no tab ${name}`);
  return tab;
}

function panelOf(element: HTMLElement, name: string): HTMLElement {
  return element.querySelector<HTMLElement>(`#${tabNamed(element, name).getAttribute('aria-controls')}`)!;
}

describe('facts', () => {
  it('reads the browser and system from a user agent', () => {
    expect(facts.browserName(CHROME_MAC)).toBe('Chrome 129');
    expect(facts.systemName(CHROME_MAC)).toBe('macOS');
    expect(facts.browserName(SAFARI_IPHONE)).toBe('Safari 17');
    expect(facts.systemName(SAFARI_IPHONE)).toBe('iOS');
    expect(facts.browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0')).toBe('Firefox 131');
    expect(facts.systemName('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0')).toBe('Windows');
    expect(facts.browserName('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0')).toBe('Edge 128');
    expect(facts.systemName('Mozilla/5.0 (Linux; Android 14; SM-S901B) AppleWebKit/537.36 Chrome/127.0.0.0 Mobile Safari/537.36')).toBe('Android');
    expect(facts.browserName('curl/8')).toBeNull();
    expect(facts.systemName('')).toBeNull();
  });

  it('formats the viewport and drops an empty one', () => {
    expect(facts.viewportText({ viewport: { width: 1440, height: 900 } })).toBe('1440×900');
    expect(facts.viewportText({ viewport: { width: 0, height: 0 } })).toBeNull();
  });

  it('formats received times and drops invalid ones', () => {
    expect(facts.receivedAt('2026-10-16T14:02:09Z')).toMatch(/^Oct 1[56], \d\d:\d\d$/);
    expect(facts.receivedAt('nope')).toBeNull();
    expect(facts.clockSeconds('2026-10-16T14:02:09Z')).toMatch(/^\d\d:\d\d:09$/);
  });
});

describe('mountEvidence tabs and counts', () => {
  it('shows console, screenshot, replay and context with counts and skips tabs with none', () => {
    const { element } = mount(issueData());
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['console3', 'screenshot3', 'replay2', 'context']);
    expect(element.getAttribute('aria-label')).toBe('evidence');
  });

  it('leaves out tabs that have nothing, except context', () => {
    const data: IssueData = { submission: submissionOf({ context: context() }), detail: null };
    const { element } = mount(data);
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['context']);
    expect(tabButtons(element)[0].getAttribute('aria-selected')).toBe('true');
  });

  it('uses the report itself when there is no issue', () => {
    const data: IssueData = { submission: submissionOf({ id: 'solo', context: context({ console: CONSOLE, screenshotRef: 's' }) }), detail: null };
    const { element } = mount(data);
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['console3', 'screenshot1', 'context']);
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Oct 1[56], \d\d:\d\d$/);
  });

  it('starts on the first tab and on the representative report', () => {
    const data = issueData();
    data.detail!.issue.representativeSubmissionId = 'r2';
    const { element } = mount(data);
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['screenshot3', 'replay2', 'context']);
    expect(tabButtons(element)[0].getAttribute('aria-selected')).toBe('true');
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Oct 14, \d\d:\d\d$/);
  });

  it('adds the report itself when it is not in the loaded page', () => {
    const data = issueData();
    data.submission = submissionOf({ id: 'old', issue: issueOf({ representativeSubmissionId: 'old' }), context: context({ console: [CONSOLE[2]] }), created_at: '2026-10-01T08:00:00Z' });
    data.detail!.issue.representativeSubmissionId = 'old';
    const { element } = mount(data);
    expect(tabNamed(element, 'console').textContent).toBe('console1');
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Oct 1, \d\d:\d\d$/);
  });
});

describe('mountEvidence console block', () => {
  it('renders each entry with its time and level class, and marks errors with a cross', () => {
    const { element } = mount(issueData());
    const lines = Array.from(panelOf(element, 'console').querySelectorAll<HTMLElement>('.cxe-line'));
    expect(lines).toHaveLength(3);
    expect(lines.map((line) => line.className)).toEqual(['cxe-line cxe-line-log', 'cxe-line cxe-line-warn', 'cxe-line cxe-line-error']);
    expect(lines[0].querySelector('.cxe-time')!.textContent).toMatch(/^\d\d:\d\d:09$/);
    expect(lines[0].querySelector('.cxe-time')!.getAttribute('datetime')).toBe('2026-10-16T14:02:09Z');
    expect(lines[2].textContent).toContain('✗');
    expect(lines[2].textContent).toContain('Uncaught (in promise) Error: save failed');
    expect(lines[0].textContent).not.toContain('✗');
    expect(lines[1].textContent).not.toContain('✗');
    expect(lines[2].querySelector('.sr-only')!.textContent).toBe('error ');
    expect(lines[1].querySelector('.sr-only')!.textContent).toBe('warning ');
  });
});

describe('mountEvidence showReport', () => {
  it('switches the caption and every tab to the other report and keeps the chosen tab when it still exists', () => {
    const { element, showReport } = mount(issueData());
    tabNamed(element, 'screenshot').click();
    showReport('r2');
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Oct 14, \d\d:\d\d$/);
    expect(tabNamed(element, 'screenshot').getAttribute('aria-selected')).toBe('true');
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['screenshot3', 'replay2', 'context']);
    expect(panelOf(element, 'screenshot').querySelector('img')!.getAttribute('src')).toBe('/api/screenshot/r2');
  });

  it('falls back to the first tab when the chosen one is gone for that report', () => {
    const { element, showReport } = mount(issueData());
    tabNamed(element, 'console').click();
    showReport('r2');
    expect(tabNamed(element, 'screenshot').getAttribute('aria-selected')).toBe('true');
    showReport('r1');
    expect(tabNamed(element, 'screenshot').getAttribute('aria-selected')).toBe('true');
  });

  it('does not move focus by itself', () => {
    const { element, showReport } = mount(issueData());
    const outside = document.createElement('button');
    root.append(outside);
    outside.focus();
    showReport('r2');
    expect(root.activeElement).toBe(outside);
    expect(element.contains(root.activeElement)).toBe(false);
  });

  it('loads a report that is not in the loaded page and shows it', async () => {
    fixture.responses['/api/submissions/r9'] = submissionOf({ id: 'r9', created_at: '2026-09-30T07:30:00Z', context: context({ console: [CONSOLE[1]] }) });
    const { element, showReport } = mount(issueData());
    showReport('r9');
    await settle();
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Sep 30, \d\d:\d\d$/);
    expect(tabNamed(element, 'console').textContent).toBe('console1');
    expect(fixture.requests.filter((request) => request.url === '/api/submissions/r9')).toHaveLength(1);
  });

  it('says so when an older report cannot be loaded and retries', async () => {
    let attempts = 0;
    fixture.route = ({ url }) => {
      if (url.pathname !== '/api/submissions/r9') return undefined;
      attempts += 1;
      return attempts === 1 ? { status: 500, data: { error: 'down' } } : { status: 200, data: submissionOf({ id: 'r9', created_at: '2026-09-30T07:30:00Z', context: context({ console: [CONSOLE[1]] }) }) };
    };
    const { element, showReport } = mount(issueData());
    const before = element.querySelector('.cxe-evidence-caption')!.textContent;
    showReport('r9');
    await settle();
    const alert = element.querySelector('.cxe-evidence-status[role="alert"]')!;
    expect(alert.textContent).toContain("Couldn't load that report's evidence.");
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toBe(before);
    alert.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(element.querySelector('.cxe-evidence-status')!.textContent).toBe('');
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Sep 30/);
  });

  it('sends a signed out answer to onAuthError', async () => {
    fixture.route = ({ url }) => (url.pathname === '/api/submissions/r9' ? { status: 401, data: {} } : undefined);
    const { showReport } = mount(issueData());
    showReport('r9');
    await settle();
    expect(authErrors).toBe(1);
  });
});

describe('mountEvidence screenshot and context', () => {
  it('links the screenshot to the full image and describes it', () => {
    const { element } = mount(issueData());
    tabNamed(element, 'screenshot').click();
    const link = panelOf(element, 'screenshot').querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/api/screenshot/r1');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
    const image = link.querySelector('img')!;
    expect(image.getAttribute('alt')).toMatch(/^Screenshot from the report sent Oct 1[56], \d\d:\d\d$/);
  });

  it('shows a note when the shown report has no screenshot but others do', () => {
    const data = issueData();
    data.detail!.occurrences[0].context.screenshotRef = undefined;
    const { element } = mount(data);
    tabNamed(element, 'screenshot').click();
    expect(panelOf(element, 'screenshot').querySelector('img')).toBeNull();
    expect(panelOf(element, 'screenshot').textContent).toContain('This report has no screenshot.');
  });

  it('lists page, browser, viewport and language and leaves out missing ones', () => {
    const { element, showReport } = mount(issueData());
    tabNamed(element, 'context').click();
    const rows = (): string[] => Array.from(panelOf(element, 'context').querySelectorAll('dt, dd')).map((node) => node.textContent ?? '');
    expect(rows()).toEqual(['page', 'https://pocket.example.com/recipes/new', 'browser', 'Chrome 129 · macOS', 'viewport', '1440×900', 'language', 'en-US']);
    showReport('r2');
    expect(rows()).toEqual(['page', 'https://pocket.example.com/recipes/list', 'browser', 'Safari 17 · iOS', 'viewport', '390×844', 'language', 'de-DE']);
  });

  it('leaves out rows with no value', () => {
    const data: IssueData = { submission: submissionOf({ context: context({ url: '', userAgent: '', language: '', viewport: { width: 0, height: 0 } }) }), detail: null };
    const { element } = mount(data);
    expect(panelOf(element, 'context').querySelectorAll('dt')).toHaveLength(0);
  });

  it('shows the raw user agent when it is not recognised', () => {
    const data: IssueData = { submission: submissionOf({ context: context({ userAgent: 'CustomClient/2.0' }) }), detail: null };
    const { element } = mount(data);
    expect(panelOf(element, 'context').textContent).toContain('CustomClient/2.0');
  });
});

describe('mountEvidence replay', () => {
  it('fetches the replay only when the replay tab is first opened for that report', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    const { element } = mount(issueData());
    await settle();
    expect(fixture.requests.some((request) => request.url.startsWith('/api/replay'))).toBe(false);
    tabNamed(element, 'replay').click();
    await settle();
    expect(fixture.requests.filter((request) => request.url === '/api/replay/r1')).toHaveLength(1);
    expect(replayMocks.mount).toHaveBeenCalledTimes(1);
    expect(replayMocks.mount.mock.calls[0][1]).toEqual([{ type: 4 }, { type: 2 }]);
    expect(replayMocks.mount.mock.calls[0][2]).toBe(root);
    tabNamed(element, 'context').click();
    tabNamed(element, 'replay').click();
    await settle();
    expect(fixture.requests.filter((request) => request.url === '/api/replay/r1')).toHaveLength(1);
    expect(replayMocks.mount).toHaveBeenCalledTimes(1);
  });

  it('fetches again for another report that has a replay', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    fixture.responses['/api/replay/p3'] = [{ type: 4 }, { type: 2 }];
    const { element, showReport } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    showReport('r3');
    await settle();
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/replay')).map((request) => request.url)).toEqual(['/api/replay/r1', '/api/replay/r3']);
    expect(element.querySelectorAll('.cxe-replay')).toHaveLength(2);
    expect(Array.from(element.querySelectorAll<HTMLElement>('.cxe-replay')).map((host) => host.hidden)).toEqual([true, false]);
  });

  it('opens straight on the replay when nothing else is there to show first', async () => {
    fixture.responses['/api/replay/solo'] = [{ type: 4 }, { type: 2 }];
    const data: IssueData = { submission: submissionOf({ id: 'solo', context: context({ replayRef: 'p' }) }), detail: null };
    const { element } = mount(data);
    await settle();
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['replay1', 'context']);
    expect(fixture.requests.some((request) => request.url === '/api/replay/solo')).toBe(true);
  });

  it('shows the failure with a retry that fetches again', async () => {
    let attempts = 0;
    fixture.route = ({ url }) => {
      if (url.pathname !== '/api/replay/r1') return undefined;
      attempts += 1;
      return attempts === 1 ? { status: 500, data: { error: 'down' } } : { status: 200, data: [{ type: 4 }, { type: 2 }] };
    };
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    const host = element.querySelector('.cxe-replay')!;
    expect(host.textContent).toContain("Couldn't load the session replay.");
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(replayMocks.mount).not.toHaveBeenCalled();
    host.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(attempts).toBe(2);
    expect(replayMocks.mount).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain("Couldn't load");
  });

  it('shows the same failure when the player cannot start', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    replayMocks.mount.mockImplementation(() => {
      throw new Error('boom');
    });
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    expect(element.querySelector('.cxe-replay')!.textContent).toContain("Couldn't load the session replay.");
  });

  it('keeps the loading note while the replay chunk downloads', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    let release: (mounted: boolean) => void = () => undefined;
    replayMocks.mount.mockImplementation((container: HTMLElement) => new Promise<boolean>((resolve) => {
      release = (mounted) => {
        if (mounted) container.replaceChildren(Object.assign(document.createElement('div'), { className: 'fake-player' }));
        resolve(mounted);
      };
    }));
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    const host = element.querySelector('.cxe-replay')!;
    expect(host.textContent).toContain('Loading session replay…');
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    release(true);
    await settle();
    expect(host.textContent).not.toContain('Loading session replay…');
    expect(host.querySelector('.fake-player')).not.toBeNull();
  });

  it('loads again on reopening the tab when the host left the page before the player mounted', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    replayMocks.mount.mockImplementationOnce(async () => false);
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    expect(replayMocks.mount).toHaveBeenCalledTimes(1);
    tabNamed(element, 'context').click();
    tabNamed(element, 'replay').click();
    await settle();
    expect(replayMocks.mount).toHaveBeenCalledTimes(2);
    expect(element.querySelector('.cxe-replay')!.querySelector('.fake-player')).not.toBeNull();
  });

  it('says there was nothing recorded for a replay with fewer than two events', async () => {
    fixture.responses['/api/replay/r1'] = [];
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    expect(replayMocks.mount).not.toHaveBeenCalled();
    expect(element.querySelector('.cxe-replay')!.textContent).toContain('This session replay has no recorded activity.');
  });

  it('sends a signed out answer to onAuthError', async () => {
    fixture.route = ({ url }) => (url.pathname.startsWith('/api/replay') ? { status: 401, data: {} } : undefined);
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    expect(authErrors).toBe(1);
  });

  it('shows a note on a report without a replay while the tab stays for the others', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    const { element, showReport } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    showReport('r2');
    await settle();
    expect(element.querySelector('.cxe-evidence-empty')!.textContent).toBe('This report has no session replay.');
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/replay'))).toHaveLength(1);
  });
});

describe('mountEvidence update', () => {
  it('keeps the chosen tab and the shown report and refreshes the counts', () => {
    const data = issueData();
    const { element, showReport, update } = mount(data);
    showReport('r3');
    tabNamed(element, 'context').click();
    const next = issueData();
    next.detail!.occurrences[2].context.console = CONSOLE;
    update(next);
    expect(tabNamed(element, 'context').getAttribute('aria-selected')).toBe('true');
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Oct 9, \d\d:\d\d$/);
    expect(tabNamed(element, 'console').textContent).toBe('console3');
  });

  it('keeps the console block, screenshot link and image when the shown report is unchanged', () => {
    const { element, update } = mount(issueData());
    const consoleBlock = panelOf(element, 'console');
    const line = consoleBlock.querySelector('.cxe-line');
    const link = panelOf(element, 'screenshot').querySelector('a');
    const image = panelOf(element, 'screenshot').querySelector('img');
    const rows = panelOf(element, 'context').firstElementChild;
    expect(line).not.toBeNull();
    expect(image).not.toBeNull();
    update(issueData());
    expect(panelOf(element, 'console')).toBe(consoleBlock);
    expect(consoleBlock.querySelector('.cxe-line')).toBe(line);
    expect(panelOf(element, 'screenshot').querySelector('a')).toBe(link);
    expect(panelOf(element, 'screenshot').querySelector('img')).toBe(image);
    expect(panelOf(element, 'context').firstElementChild).toBe(rows);
  });

  it('rebuilds the panels when the shown report gains console lines or a new screenshot', () => {
    const { element, update } = mount(issueData());
    const image = panelOf(element, 'screenshot').querySelector('img');
    const next = issueData();
    next.detail!.occurrences[0].context.console = [...CONSOLE, { level: 'log', text: 'one more', time: '2026-10-16T14:02:12Z' }];
    next.detail!.occurrences[0].context.screenshotRef = 's9';
    update(next);
    expect(panelOf(element, 'console').querySelectorAll('.cxe-line')).toHaveLength(4);
    expect(panelOf(element, 'screenshot').querySelector('img')).not.toBe(image);
  });

  it('goes back to the representative report when the shown one disappeared', () => {
    const { element, showReport, update } = mount(issueData());
    showReport('r3');
    const next = issueData();
    next.detail!.occurrences = next.detail!.occurrences.slice(0, 2);
    update(next);
    expect(element.querySelector('.cxe-evidence-caption')!.textContent).toMatch(/^from report Oct 1[56]/);
  });

  it('keeps the player and a focused tab when nothing about the tabs changed', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    const { element, update } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    const player = element.querySelector('.fake-player');
    tabNamed(element, 'replay').focus();
    update(issueData());
    await settle();
    expect(element.querySelector('.fake-player')).toBe(player);
    expect(replayMocks.mount).toHaveBeenCalledTimes(1);
    expect(root.activeElement).toBe(tabNamed(element, 'replay'));
  });

  it('restores focus to the same tab after the tab row is rebuilt', () => {
    const { element, update } = mount(issueData());
    tabNamed(element, 'context').focus();
    const next = issueData();
    next.detail!.occurrences.forEach((report) => {
      report.context.replayRef = undefined;
    });
    update(next);
    expect(tabButtons(element).map((tab) => tab.textContent)).toEqual(['console3', 'screenshot3', 'context']);
    expect(root.activeElement).toBe(tabNamed(element, 'context'));
  });
});

describe('mountEvidence replay pause', () => {
  it('pauses the hidden player when another report is shown', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    const { element, showReport } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    const host = element.querySelector<HTMLElement>('.cxe-replay')!;
    replayMocks.pause.mockClear();
    showReport('r2');
    expect(host.hidden).toBe(true);
    expect(replayMocks.pause).toHaveBeenCalledTimes(1);
    expect(replayMocks.pause).toHaveBeenCalledWith(host);
    showReport('r2');
    expect(replayMocks.pause).toHaveBeenCalledTimes(1);
  });
});

describe('mountEvidence caption', () => {
  it('is a polite live region so a late switch is announced', () => {
    const { element } = mount(issueData());
    const caption = element.querySelector('.cxe-evidence-caption')!;
    expect(caption.getAttribute('role')).toBe('status');
    expect(caption.getAttribute('aria-live')).toBe('polite');
    expect(caption.getAttribute('aria-atomic')).toBe('true');
  });
});

describe('mountEvidence teardown', () => {
  it('stops every replay and ignores late answers after the signal aborts', async () => {
    fixture.hold = ['/api/replay/r1'];
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    controller.abort();
    fixture.held.forEach((held) => held.release());
    await settle();
    expect(replayMocks.mount).not.toHaveBeenCalled();
    expect(replayMocks.stop).toHaveBeenCalled();
  });

  it('stops a running player on abort', async () => {
    fixture.responses['/api/replay/r1'] = [{ type: 4 }, { type: 2 }];
    const { element } = mount(issueData());
    tabNamed(element, 'replay').click();
    await settle();
    const host = element.querySelector('.cxe-replay');
    controller.abort();
    expect(replayMocks.stop).toHaveBeenCalledWith(host);
  });

  it('ignores clicks and report switches after the signal aborts', async () => {
    fixture.responses['/api/replay/r3'] = [{ type: 4 }, { type: 2 }];
    const { element, showReport } = mount(issueData());
    controller.abort();
    showReport('r3');
    tabNamed(element, 'replay').click();
    await settle();
    expect(fixture.requests.some((request) => request.url.startsWith('/api/replay'))).toBe(false);
  });
});
