// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InboxLive, InboxLivePort, InboxQuery } from './console-inbox-live';
import type { ConsoleScreenContext } from './console-screen';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import type { StatusSnapshot } from './console-status';
import type { ListItem } from './submissions-api';

interface FakeLive extends InboxLivePort {
  reloads: Array<string | null>;
  patched: ListItem[][];
  setRows(rows: ListItem[]): void;
  setTotals(totals: { total: number; reportTotal: number } | null): void;
  setQuery(query: InboxQuery): void;
  setCursor(id: string | null): void;
}

interface Harness {
  test: ScreenTest;
  ctx: ConsoleScreenContext;
  list: FakeLive;
  open: ReturnType<typeof vi.fn>;
  start(options?: { appHasReports?: boolean }): InboxLive;
  issuesUrls(): URL[];
  submissionUrls(): URL[];
}

const KEY = 'testosaurus.firstReportSeen.p1';

function item(id: string, extra: Partial<ListItem> = {}): ListItem {
  return {
    id,
    project: 'p1',
    category: 'bug',
    severity: 'high',
    title: `Title ${id}`,
    raw_preview: `raw ${id}`,
    url: null,
    has_screenshot: false,
    has_replay: false,
    status: 'new',
    raised_ref: null,
    created_at: '2026-10-01T00:00:00Z',
    console_issue: false,
    issue_id: `issue-${id}`,
    issue_revision: 1,
    report_count: 1,
    distill_state: 'done',
    ...extra
  };
}

function fakeLive(host: HTMLElement): FakeLive {
  let rows: ListItem[] = [];
  let totals: { total: number; reportTotal: number } | null = { total: 3, reportTotal: 5 };
  let query: InboxQuery = { display: 'issues', params: { project: 'p1', status: 'new', sort: 'impact', dir: 'desc', page: '2', perPage: '25' } };
  let cursor: string | null = 'r2';
  const momentSlot = document.createElement('div');
  host.append(momentSlot);
  const list: FakeLive = {
    reloads: [],
    patched: [],
    momentSlot,
    query: () => query,
    totals: () => totals,
    rows: () => rows,
    reload: vi.fn(async (keep: string | null) => {
      list.reloads.push(keep);
    }),
    patchRows: vi.fn((items: ReadonlyArray<ListItem>) => {
      list.patched.push([...items]);
      rows = [...items];
    }),
    cursorId: () => cursor,
    setRows: (next) => {
      rows = next;
    },
    setTotals: (next) => {
      totals = next;
    },
    setQuery: (next) => {
      query = next;
    },
    setCursor: (next) => {
      cursor = next;
    }
  };
  return list;
}

let current: ScreenTest | null = null;
let issuesReply: (url: URL) => { status: number; data: unknown };
let submissionsReply: (url: URL) => { status: number; data: unknown };

function issuesBody(items: ListItem[], total = items.length, reportTotal = total): unknown {
  return { items, ids: items.map((entry) => entry.id), total, reportTotal, page: 1, perPage: 25, stats: { total, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } };
}

async function setup(options: { member?: boolean; snapshot?: Partial<StatusSnapshot> } = {}): Promise<Harness> {
  let startLive: typeof import('./console-inbox-live').startInboxLive;
  const state = {} as Harness;
  const test = await mountScreenForTest(
    async () => {
      startLive = (await import('./console-inbox-live')).startInboxLive;
      return {
        needsProject: true,
        mount(ctx) {
          state.ctx = ctx;
          state.list = fakeLive(ctx.screen);
        }
      };
    },
    { member: options.member, snapshot: options.snapshot }
  );
  current = test;
  state.test = test;
  state.open = vi.fn();
  test.fixture.route = ({ method, url }) => {
    if (method !== 'GET') return undefined;
    if (url.pathname === '/api/issues') return issuesReply(url);
    if (url.pathname === '/api/submissions') return submissionsReply(url);
    return undefined;
  };
  state.start = (startOptions = {}) =>
    startLive({ ctx: state.ctx, list: state.list, appHasReports: startOptions.appHasReports ?? true, open: state.open as (id: string) => void });
  const urlsOf = (path: string): URL[] => test.fixture.requests.filter((request) => request.url.startsWith(path)).map((request) => new URL(request.url, 'http://localhost'));
  state.issuesUrls = () => urlsOf('/api/issues');
  state.submissionUrls = () => urlsOf('/api/submissions');
  return state;
}

function useTimers(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.advanceTimersByTimeAsync(0);
}

function toasts(h: Harness): string[] {
  return Array.from(h.test.root.querySelectorAll('#cx-toasts .cx-toast-text')).map((node) => node.textContent ?? '');
}

function toastButton(h: Harness, label: string): HTMLButtonElement {
  const found = Array.from(h.test.root.querySelectorAll<HTMLButtonElement>('#cx-toasts .cx-toast-action')).find((button) => button.textContent?.startsWith(label));
  if (!found) throw new Error(`no toast action ${label}`);
  return found;
}

function card(h: Harness): HTMLElement | null {
  return h.list.momentSlot.querySelector<HTMLElement>('.moment-card');
}

function cardButton(h: Harness, label: string): HTMLButtonElement {
  const found = Array.from(card(h)!.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent?.includes(label));
  if (!found) throw new Error(`no card button ${label}`);
  return found;
}

beforeEach(() => {
  issuesReply = () => ({ status: 200, data: issuesBody([], 0) });
  submissionsReply = () => ({ status: 200, data: issuesBody([], 0) });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
});

describe('startInboxLive: the first report', () => {
  it('polls the oldest report every 5 seconds only while the app has none', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    await advance(4999);
    expect(h.issuesUrls()).toHaveLength(0);
    await advance(1);
    expect(h.issuesUrls()).toHaveLength(1);
    const url = h.issuesUrls()[0];
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({ project: 'p1', sort: 'created', dir: 'asc', perPage: '1' });
    await advance(10000);
    expect(h.issuesUrls()).toHaveLength(3);
  });

  it('does not poll when the app already has reports', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: true });
    await advance(30000);
    expect(h.issuesUrls()).toHaveLength(0);
  });

  it('skips polls while the tab is hidden and resumes when it is visible', async () => {
    const h = await setup();
    useTimers();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    h.start({ appHasReports: false });
    await advance(20000);
    expect(h.issuesUrls()).toHaveLength(0);
    hidden.mockReturnValue(false);
    await advance(5000);
    expect(h.issuesUrls()).toHaveLength(1);
  });

  it('stops on destroy and on the screen signal', async () => {
    const h = await setup();
    useTimers();
    const live = h.start({ appHasReports: false });
    await advance(5000);
    live.destroy();
    await advance(30000);
    expect(h.issuesUrls()).toHaveLength(1);
    vi.useRealTimers();
    const second = await setup();
    useTimers();
    second.start({ appHasReports: false });
    await advance(5000);
    await second.test.destroy();
    current = null;
    await advance(30000);
    expect(second.issuesUrls()).toHaveLength(1);
  });

  it('reloads the list, shows the moment card and the toast when the first report arrives, and remembers it as pending', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    await advance(5000);
    expect(h.list.reloads).toEqual([]);
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { issue_id: '7babe1aa-0000', severity: 'critical', category: 'bug', title: 'Saving a recipe fails' })]) });
    await advance(5000);
    expect(h.list.reloads).toEqual([null]);
    const shown = card(h)!;
    expect(shown.classList.contains('agent-moment')).toBe(true);
    expect(shown.querySelector('.moment-eyebrow')!.textContent).toBe('first report');
    expect(shown.querySelector('.moment-headline')!.textContent).toBe('First report in.');
    expect(shown.querySelector('.moment-body')!.textContent).toBe('Testo sorted it: critical [bug], “Saving a recipe fails”.');
    expect(shown.querySelector('.moment-pose')!.getAttribute('data-pose')).toBe('big-find');
    expect(toasts(h)).toEqual(['first report received · ISS-7BABE1']);
    expect(h.test.calls.toasts.at(-1)).toMatchObject({ tone: 'agent', options: { action: { label: 'open' } } });
    expect(window.localStorage.getItem(KEY)).toBe('pending');
    const requests = h.issuesUrls().length;
    await advance(30000);
    expect(h.issuesUrls().length).toBe(requests);
  });

  it('refreshes the shell status when the first report arrives, so the open count and the plan usage follow', async () => {
    const h = await setup();
    useTimers();
    const refresh = vi.spyOn(h.ctx.status, 'refresh');
    h.start({ appHasReports: false });
    await advance(5000);
    expect(refresh).not.toHaveBeenCalled();
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('says Testo is reading it while the first report is not analysed yet, cutting the text at 80 characters', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { distill_state: 'pending', severity: null, category: null, title: null, raw_preview: 'a'.repeat(100) })]) });
    await advance(5000);
    expect(card(h)!.querySelector('.moment-body')!.textContent).toBe(`Testo is reading it now: “${'a'.repeat(80)}…”.`);
  });

  it('does not say Testo is reading it when analysis is switched off for the app', async () => {
    const h = await setup();
    h.test.fixture.projects[0] = { ...h.test.fixture.projects[0], distill_enabled: false };
    (await import('./state')).setProjectsCache(h.test.fixture.projects as never);
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { distill_state: 'pending', severity: null, category: null, title: null, raw_preview: 'It broke' })]) });
    await advance(5000);
    expect(card(h)!.querySelector('.moment-body')!.textContent).toBe('A tester wrote: “It broke”.');
  });

  it('does not claim analysis when it is not running for the first report', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { distill_state: 'skipped', severity: null, category: null, title: null, raw_preview: 'checkout button does nothing' })]) });
    await advance(5000);
    expect(card(h)!.querySelector('.moment-body')!.textContent).toBe('A tester wrote: “checkout button does nothing”.');
  });

  it('hands an authentication failure of the poll to the context and stops', async () => {
    const h = await setup();
    useTimers();
    issuesReply = () => ({ status: 401, data: { error: 'unauthorized' } });
    h.start({ appHasReports: false });
    await advance(5000);
    expect(h.test.calls.authErrors).toBe(1);
    const requests = h.issuesUrls().length;
    await advance(30000);
    expect(h.issuesUrls().length).toBe(requests);
  });

  it('keeps polling after a failure that is not an authentication failure', async () => {
    const h = await setup();
    useTimers();
    issuesReply = () => ({ status: 500, data: { error: 'down' } });
    h.start({ appHasReports: false });
    await advance(5000);
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    expect(card(h)).not.toBeNull();
    expect(h.test.calls.authErrors).toBe(0);
  });

  it('opens the first report from the toast action and from the card, and remembers it as seen', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    expect(window.localStorage.getItem(KEY)).toBe('pending');
    toastButton(h, 'open').click();
    expect(h.open).toHaveBeenCalledWith('r1');
    expect(window.localStorage.getItem(KEY)).toBe('seen');
    expect(card(h)).toBeNull();
  });

  it('opens the first report from the card and remembers it as seen', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    cardButton(h, 'Open it').click();
    expect(h.open).toHaveBeenCalledWith('r1');
    expect(window.localStorage.getItem(KEY)).toBe('seen');
    expect(card(h)).toBeNull();
  });

  it('remembers the card as seen when it is dismissed', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    card(h)!.querySelector<HTMLButtonElement>('.moment-dismiss')!.click();
    expect(window.localStorage.getItem(KEY)).toBe('seen');
    expect(card(h)).toBeNull();
  });

  it('sends a builder without an access key to the agent settings from "Let Claude Code fix it"', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    cardButton(h, 'Let Claude Code fix it').click();
    expect(h.test.calls.go).toEqual([{ target: { page: 'settings', section: 'agent' }, replace: false }]);
    expect(h.test.calls.toasts.filter((toast) => toast.tone === 'done')).toEqual([]);
  });

  it('copies the line for Claude Code when an access key exists and says so', async () => {
    const h = await setup({ snapshot: { agent: { kind: 'ready' } } });
    useTimers();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { issue_id: 'issue-full-1' })]) });
    await advance(5000);
    cardButton(h, 'Let Claude Code fix it').click();
    await advance(0);
    expect(writeText).toHaveBeenCalledWith('Fix Testosaurus issue issue-full-1 and record the fix with record_fix.');
    expect(h.test.calls.toasts.at(-1)).toMatchObject({ message: 'copied the line for claude code', tone: 'done' });
    expect(h.test.calls.go).toEqual([]);
  });

  it('says so when the line could not be copied', async () => {
    const h = await setup({ snapshot: { agent: { kind: 'active', agent: 'claude-code', ago: '2 min' } } });
    useTimers();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new Error('denied'); }) }, configurable: true });
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    cardButton(h, 'Let Claude Code fix it').click();
    await advance(0);
    expect(h.test.calls.toasts.at(-1)).toMatchObject({ tone: 'error' });
  });

  it('leaves out "Let Claude Code fix it" for a member', async () => {
    const h = await setup({ member: true, snapshot: { agent: null } });
    useTimers();
    h.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    expect(card(h)).not.toBeNull();
    expect(card(h)!.textContent).not.toContain('Let Claude Code fix it');
    expect(card(h)!.textContent).toContain('Open it');
  });

  it('turns "reading it now" into the analysed sentence when a later poll shows the analysis', async () => {
    const h = await setup();
    useTimers();
    h.start({ appHasReports: false });
    const pending = item('r1', { distill_state: 'pending', severity: null, category: null, title: null, raw_preview: 'checkout button does nothing' });
    issuesReply = () => ({ status: 200, data: issuesBody([pending]) });
    await advance(5000);
    h.list.setRows([pending]);
    expect(card(h)!.querySelector('.moment-body')!.textContent).toBe('Testo is reading it now: “checkout button does nothing”.');
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { title: 'Checkout does nothing', severity: 'high', category: 'bug' })]) });
    await advance(4000);
    expect(card(h)!.querySelector('.moment-body')!.textContent).toBe('Testo sorted it: high [bug], “Checkout does nothing”.');
  });
});

describe('startInboxLive: the card on a later visit', () => {
  it('shows the card again for an app whose stored value is pending, from its oldest report', async () => {
    const h = await setup();
    useTimers();
    window.localStorage.setItem(KEY, 'pending');
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1', { issue_id: 'issue-oldest' })]) });
    h.start({ appHasReports: true });
    await advance(0);
    expect(Object.fromEntries(h.issuesUrls()[0].searchParams.entries())).toEqual({ project: 'p1', sort: 'created', dir: 'asc', perPage: '1' });
    expect(card(h)).not.toBeNull();
    expect(toasts(h)).toEqual([]);
    expect(h.list.reloads).toEqual([]);
  });

  it('shows nothing when the value is seen or absent', async () => {
    const seen = await setup();
    useTimers();
    window.localStorage.setItem(KEY, 'seen');
    seen.start({ appHasReports: true });
    await advance(0);
    expect(card(seen)).toBeNull();
    expect(seen.issuesUrls()).toHaveLength(0);
    vi.useRealTimers();
    const absent = await setup();
    useTimers();
    absent.start({ appHasReports: true });
    await advance(0);
    expect(card(absent)).toBeNull();
    expect(absent.issuesUrls()).toHaveLength(0);
  });

  it('keeps the value per app', async () => {
    const h = await setup();
    useTimers();
    window.localStorage.setItem('testosaurus.firstReportSeen.p2', 'pending');
    h.start({ appHasReports: true });
    await advance(0);
    expect(card(h)).toBeNull();
  });

  it('tolerates storage that throws on read and on write', async () => {
    const reading = await setup();
    useTimers();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => reading.start({ appHasReports: true })).not.toThrow();
    await advance(0);
    expect(card(reading)).toBeNull();
    vi.restoreAllMocks();
    vi.useRealTimers();
    const writing = await setup();
    useTimers();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    writing.start({ appHasReports: false });
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1')]) });
    await advance(5000);
    expect(card(writing)).not.toBeNull();
    expect(toasts(writing)).toEqual(['first report received · ISS-ISSUER']);
    cardButton(writing, 'Open it').click();
    expect(writing.open).toHaveBeenCalledWith('r1');
  });

  it('shows no card when the oldest report cannot be fetched', async () => {
    const h = await setup();
    useTimers();
    window.localStorage.setItem(KEY, 'pending');
    issuesReply = () => ({ status: 500, data: { error: 'down' } });
    h.start({ appHasReports: true });
    await advance(0);
    expect(card(h)).toBeNull();
  });
});

describe('startInboxLive: new data while viewing', () => {
  it('shows one "show" toast when the totals grew and reloads only when it is used', async () => {
    const h = await setup();
    useTimers();
    issuesReply = () => ({ status: 200, data: issuesBody([], 4, 7) });
    h.start();
    h.test.setSnapshot({});
    await advance(0);
    const url = h.issuesUrls()[0];
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({ project: 'p1', status: 'new', sort: 'impact', dir: 'desc', page: '1', perPage: '1' });
    expect(toasts(h)).toEqual(['2 new reports · 1 new issue']);
    expect(h.test.calls.toasts.at(-1)).toMatchObject({ tone: 'agent', options: { action: { label: 'show' } } });
    expect(h.list.reloads).toEqual([]);
    toastButton(h, 'show').click();
    expect(h.list.reloads).toEqual(['r2']);
  });

  it('hands an authentication failure of the show reload to the context', async () => {
    const h = await setup();
    useTimers();
    issuesReply = () => ({ status: 200, data: issuesBody([], 4, 7) });
    h.start();
    h.test.setSnapshot({});
    await advance(0);
    const { AuthError } = await import('./http');
    h.list.reload = vi.fn(async () => {
      throw new AuthError();
    });
    toastButton(h, 'show').click();
    await advance(0);
    expect(h.test.calls.authErrors).toBe(1);
  });

  it('names only what grew', async () => {
    const h = await setup();
    useTimers();
    h.start();
    issuesReply = () => ({ status: 200, data: issuesBody([], 3, 6) });
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual(['1 new report']);
    h.list.setTotals({ total: 3, reportTotal: 6 });
    issuesReply = () => ({ status: 200, data: issuesBody([], 5, 6) });
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual(['2 new issues']);
  });

  it('updates the toast instead of stacking when more arrives, and does not repeat for the same counts', async () => {
    const h = await setup();
    useTimers();
    h.start();
    issuesReply = () => ({ status: 200, data: issuesBody([], 4, 7) });
    h.test.setSnapshot({});
    await advance(0);
    h.test.setSnapshot({});
    await advance(0);
    expect(h.test.calls.toasts).toHaveLength(1);
    issuesReply = () => ({ status: 200, data: issuesBody([], 5, 9) });
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual(['4 new reports · 2 new issues']);
    expect(h.test.calls.toasts).toHaveLength(2);
  });

  it('shows nothing when the totals did not grow or are not known yet', async () => {
    const h = await setup();
    useTimers();
    h.start();
    issuesReply = () => ({ status: 200, data: issuesBody([], 3, 5) });
    h.test.setSnapshot({});
    await advance(0);
    issuesReply = () => ({ status: 200, data: issuesBody([], 2, 4) });
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual([]);
    h.list.setTotals(null);
    const requests = h.issuesUrls().length;
    h.test.setSnapshot({});
    await advance(0);
    expect(h.issuesUrls().length).toBe(requests);
  });

  it('asks the same query for the reports display and counts both kinds', async () => {
    const h = await setup();
    useTimers();
    h.list.setQuery({ display: 'reports', params: { project: 'p1', status: 'new', sort: 'created', dir: 'desc', page: '3', perPage: '25' } });
    issuesReply = () => ({ status: 200, data: issuesBody([], 4, 6) });
    h.start();
    h.test.setSnapshot({});
    await advance(0);
    const url = h.issuesUrls()[0];
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('perPage')).toBe('1');
    expect(url.searchParams.get('sort')).toBe('created');
    expect(toasts(h)).toEqual(['1 new report · 1 new issue']);
  });

  it('waits for the first report instead of announcing it as new data', async () => {
    const h = await setup();
    useTimers();
    h.list.setTotals({ total: 0, reportTotal: 0 });
    issuesReply = () => ({ status: 200, data: issuesBody([], 1, 1) });
    h.start({ appHasReports: false });
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual([]);
  });

  it('skips the check while the tab is hidden and stops after destroy', async () => {
    const h = await setup();
    useTimers();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    issuesReply = () => ({ status: 200, data: issuesBody([], 4, 7) });
    const live = h.start();
    h.test.setSnapshot({});
    await advance(0);
    expect(h.issuesUrls()).toHaveLength(0);
    hidden.mockReturnValue(false);
    live.destroy();
    h.test.setSnapshot({});
    await advance(0);
    expect(h.issuesUrls()).toHaveLength(0);
  });

  it('hands an authentication failure to the context and stops asking', async () => {
    const h = await setup();
    useTimers();
    issuesReply = () => ({ status: 401, data: { error: 'unauthorized' } });
    h.start();
    h.test.setSnapshot({});
    await advance(0);
    expect(h.test.calls.authErrors).toBe(1);
    const requests = h.issuesUrls().length;
    h.test.setSnapshot({});
    await advance(10000);
    expect(h.issuesUrls().length).toBe(requests);
  });

  it('ignores other failures and asks again at the next status update', async () => {
    const h = await setup();
    useTimers();
    issuesReply = () => ({ status: 500, data: { error: 'down' } });
    h.start();
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual([]);
    expect(h.test.calls.authErrors).toBe(0);
    issuesReply = () => ({ status: 200, data: issuesBody([], 4, 5) });
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual(['1 new issue']);
  });
});

describe('startInboxLive: analysis in progress', () => {
  const pendingRows = (): ListItem[] => [item('r1', { distill_state: 'pending' }), item('r2', { distill_state: 'processing' }), item('r3')];

  function doneRows(): ListItem[] {
    return [item('r1', { title: 'Now analysed' }), item('r2'), item('r3')];
  }

  it('re-fetches the current page every 4 seconds, growing by half up to 15 seconds, for at most 180 seconds', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(pendingRows(), 3, 5) });
    const start = Date.now();
    const times: number[] = [];
    h.start();
    for (let elapsed = 0; elapsed < 200000; elapsed += 500) {
      const before = h.issuesUrls().length;
      await advance(500);
      if (h.issuesUrls().length > before) times.push(Date.now() - start);
    }
    expect(times.slice(0, 6)).toEqual([4000, 10000, 19000, 32500, 47500, 62500]);
    expect(times.at(-1)! - times[0]).toBeLessThanOrEqual(180000);
    expect(times.at(-1)! - times[0]).toBeGreaterThan(160000);
    const url = h.issuesUrls()[0];
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({ project: 'p1', status: 'new', sort: 'impact', dir: 'desc', page: '2', perPage: '25' });
    expect(h.list.reloads).toEqual([]);
  });

  it('patches the rows in place when the ids and their order are unchanged and stops once nothing is pending', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(doneRows(), 3, 5) });
    h.start();
    await advance(4000);
    expect(h.list.patched).toHaveLength(1);
    expect(h.list.patched[0].map((entry) => entry.id)).toEqual(['r1', 'r2', 'r3']);
    expect(h.list.patched[0][0].title).toBe('Now analysed');
    expect(toasts(h)).toEqual([]);
    const requests = h.issuesUrls().length;
    await advance(60000);
    expect(h.issuesUrls().length).toBe(requests);
  });

  it('does not patch when nothing changed', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(pendingRows(), 3, 5) });
    h.start();
    await advance(4000);
    expect(h.issuesUrls()).toHaveLength(1);
    expect(h.list.patched).toHaveLength(0);
  });

  it('waits for the show toast when the order changed and stops polling', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    const reordered = [item('r2'), item('r1'), item('r3')];
    issuesReply = () => ({ status: 200, data: issuesBody(reordered, 3, 5) });
    h.start();
    await advance(4000);
    expect(h.list.patched).toHaveLength(0);
    expect(toasts(h)).toEqual(['list updated']);
    expect(h.test.calls.toasts.at(-1)).toMatchObject({ tone: 'agent', options: { action: { label: 'show' } } });
    expect(h.list.reloads).toEqual([]);
    const requests = h.issuesUrls().length;
    await advance(30000);
    expect(h.issuesUrls().length).toBe(requests);
  });

  it('reloads the list at the cursor with the show action of the "list updated" toast and then watches the rows again', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody([item('r2'), item('r1'), item('r3')], 3, 5) });
    h.start();
    await advance(4000);
    toastButton(h, 'show').click();
    expect(h.list.reloads).toEqual(['r2']);
    const requests = h.issuesUrls().length;
    await advance(4000);
    expect(h.issuesUrls().length).toBeGreaterThan(requests);
  });

  it('treats a changed membership like a changed order', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody([item('r1'), item('r2'), item('r9')], 3, 5) });
    h.start();
    await advance(4000);
    expect(h.list.patched).toHaveLength(0);
    expect(toasts(h)).toEqual(['list updated']);
  });

  it('keeps a visible new-reports toast instead of replacing it with "list updated"', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = (url) => (url.searchParams.get('perPage') === '1' ? { status: 200, data: issuesBody([], 4, 7) } : { status: 200, data: issuesBody([item('r2'), item('r1'), item('r3')], 3, 5) });
    h.start();
    h.test.setSnapshot({});
    await advance(0);
    expect(toasts(h)).toEqual(['2 new reports · 1 new issue']);
    await advance(4000);
    expect(toasts(h)).toEqual(['2 new reports · 1 new issue']);
  });

  it('asks the reports endpoint in the reports display', async () => {
    const h = await setup();
    useTimers();
    h.list.setQuery({ display: 'reports', params: { project: 'p1', sort: 'created', dir: 'desc', page: '1', perPage: '25' } });
    h.list.setRows(pendingRows());
    submissionsReply = () => ({ status: 200, data: issuesBody(doneRows()) });
    h.start();
    await advance(4000);
    expect(h.submissionUrls()).toHaveLength(1);
    expect(h.issuesUrls()).toHaveLength(0);
    expect(h.list.patched).toHaveLength(1);
  });

  it('drops an answer for a query the list no longer shows', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    h.test.fixture.hold = ['/api/issues'];
    h.start();
    await advance(4000);
    expect(h.test.fixture.held).toHaveLength(1);
    h.list.setQuery({ display: 'issues', params: { project: 'p1', status: 'resolved', page: '1', perPage: '25' } });
    h.list.setRows([item('r7')]);
    h.test.fixture.held[0].answer(200, issuesBody([item('r2'), item('r1')]));
    h.test.fixture.hold = [];
    await advance(0);
    expect(h.list.patched).toHaveLength(0);
    expect(toasts(h)).toEqual([]);
  });

  it('skips polls while the tab is hidden', async () => {
    const h = await setup();
    useTimers();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(doneRows()) });
    h.start();
    await advance(30000);
    expect(h.issuesUrls()).toHaveLength(0);
    hidden.mockReturnValue(false);
    await advance(8000);
    expect(h.issuesUrls().length).toBeGreaterThan(0);
  });

  it('stops on destroy and on the screen signal', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(pendingRows()) });
    const live = h.start();
    await advance(4000);
    live.destroy();
    await advance(60000);
    expect(h.issuesUrls()).toHaveLength(1);
    vi.useRealTimers();
    const second = await setup();
    useTimers();
    second.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(pendingRows()) });
    second.start();
    await advance(4000);
    await second.test.destroy();
    current = null;
    await advance(60000);
    expect(second.issuesUrls()).toHaveLength(1);
  });

  it('starts again for rows that became pending after the poll ended, but not for the same stuck rows', async () => {
    const h = await setup();
    useTimers();
    h.list.setRows(pendingRows());
    issuesReply = () => ({ status: 200, data: issuesBody(pendingRows()) });
    h.start();
    await advance(190000);
    const stuck = h.issuesUrls().length;
    await advance(60000);
    expect(h.issuesUrls().length).toBe(stuck);
    h.list.setRows([item('r5', { distill_state: 'pending' }), item('r6')]);
    await advance(10000);
    expect(h.issuesUrls().length).toBeGreaterThan(stuck);
  });
});
