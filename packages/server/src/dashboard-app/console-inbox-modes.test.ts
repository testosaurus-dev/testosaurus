// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InboxListPort, InboxModes } from './console-inbox-modes';
import type { IssueNav, IssuePageOptions, IssuePaneOptions, IssueView } from './console-issue-detail';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import type { ListItem } from './submissions-api';

interface FakeView extends IssueView {
  reload: ReturnType<typeof vi.fn>;
  focusHeading: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  heading: string | null;
}

interface PageRecord {
  target: HTMLElement;
  id: string;
  nav: IssueNav;
  options: IssuePageOptions;
  view: FakeView;
  aborted: boolean;
}

interface Detail {
  paneOptions: IssuePaneOptions | null;
  rendered: string[];
  paneViews: FakeView[];
  pages: PageRecord[];
  titles: Record<string, string | null>;
}

interface FakeList extends InboxListPort {
  calls: string[];
  resolveLoaded(): void;
}

interface Viewport {
  set(width: number): void;
  listeners(): number;
}

const IDS = ['r1', 'r2', 'r3'];

function row(id: string): ListItem {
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
    issue_id: `i-${id}`,
    issue_revision: 1,
    report_count: 1
  };
}

function fakeList(ids: string[]): FakeList {
  const rows = ids.map(row);
  let release!: () => void;
  const loaded = new Promise<void>((resolve) => {
    release = resolve;
  });
  const calls: string[] = [];
  const indexOf = (id: string): number => rows.findIndex((item) => item.id === id);
  return {
    calls,
    resolveLoaded: () => release(),
    rows: () => rows,
    labelOf: (id) => `ISS-${id.toUpperCase()}`,
    position: (id) => (indexOf(id) < 0 ? null : { index: indexOf(id), total: rows.length }),
    neighbour: (id, step) => (indexOf(id) < 0 ? null : rows[indexOf(id) + step]?.id ?? null),
    sortLabel: () => 'ranked by priority',
    setOpenRow: (id) => calls.push(`open-row:${id}`),
    focusRow: (id) => calls.push(`focus:${id}`),
    setHidden: (hidden) => calls.push(`hidden:${hidden}`),
    loaded: () => loaded
  };
}

function installViewport(): Viewport {
  const listeners = new Map<string, Set<EventListener>>();
  const matches = (query: string): boolean => {
    const min = query.match(/min-width:\s*(\d+)px/);
    const max = query.match(/max-width:\s*(\d+)px/);
    if (min) return window.innerWidth >= Number(min[1]);
    if (max) return window.innerWidth <= Number(max[1]);
    return false;
  };
  window.matchMedia = ((query: string) => ({
    get matches() {
      return matches(query);
    },
    media: query,
    addEventListener: (type: string, listener: EventListener) => {
      if (type !== 'change') return;
      const set = listeners.get(query) ?? new Set<EventListener>();
      set.add(listener);
      listeners.set(query, set);
    },
    removeEventListener: (type: string, listener: EventListener) => {
      if (type === 'change') listeners.get(query)?.delete(listener);
    },
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null
  })) as unknown as typeof window.matchMedia;
  return {
    set(next) {
      const before = new Map(Array.from(listeners.keys()).map((query) => [query, matches(query)]));
      Object.defineProperty(window, 'innerWidth', { value: next, configurable: true, writable: true });
      for (const [query, set] of listeners) {
        if (before.get(query) === matches(query)) continue;
        for (const listener of Array.from(set)) listener(new Event('change'));
      }
    },
    listeners: () => Array.from(listeners.values()).reduce((sum, set) => sum + set.size, 0)
  };
}

let detail: Detail;
let current: ScreenTest | null = null;

function fakeView(id: string): FakeView {
  return {
    ref: () => ({ submissionId: id, issueId: `i-${id}`, revision: 1, status: 'new', fixState: null }),
    displayId: () => `ISS-${id.toUpperCase()}`,
    title: () => (id in detail.titles ? detail.titles[id] : `Title ${id}`),
    reload: vi.fn(),
    focusHeading: vi.fn(),
    destroy: vi.fn(),
    heading: null
  };
}

beforeEach(() => {
  detail = { paneOptions: null, rendered: [], paneViews: [], pages: [], titles: {} };
  vi.doMock('./console-issue-detail', () => ({
    refOfRow: (item: ListItem) => ({ submissionId: item.id, issueId: item.issue_id ?? null, revision: item.issue_revision ?? null, status: item.status, fixState: item.fix_state ?? null }),
    createIssueActions: () => ({}),
    issuePaneProvider: (_host: unknown, _actions: unknown, options: IssuePaneOptions) => {
      detail.paneOptions = options;
      return {
        label: (id: string) => options.labelOf(id),
        render: (id: string, slots: { heading: HTMLElement }, signal: AbortSignal) => {
          detail.rendered.push(id);
          slots.heading.textContent = options.labelOf(id);
          const view = fakeView(id);
          detail.paneViews.push(view);
          options.onView(view);
          signal.addEventListener('abort', () => options.onView(null), { once: true });
        }
      };
    },
    mountIssuePage: (target: HTMLElement, id: string, _host: unknown, _actions: unknown, nav: IssueNav, options: IssuePageOptions) => {
      const heading = document.createElement('h2');
      heading.setAttribute('tabindex', '-1');
      heading.textContent = options.label;
      target.replaceChildren(heading);
      const view = fakeView(id);
      const record: PageRecord = { target, id, nav, options, view, aborted: false };
      options.signal.addEventListener('abort', () => {
        record.aborted = true;
      }, { once: true });
      detail.pages.push(record);
      return view;
    }
  }));
});

afterEach(async () => {
  await current?.destroy();
  current = null;
  vi.doUnmock('./console-issue-detail');
  vi.restoreAllMocks();
});

interface Harness {
  test: ScreenTest;
  ctx: ConsoleScreenContext;
  modes: InboxModes;
  list: FakeList;
  container: HTMLElement;
  viewport: Viewport;
  back: ReturnType<typeof vi.spyOn>;
}

async function setup(options: { width?: number; search?: string; ids?: string[]; loaded?: boolean } = {}): Promise<Harness> {
  let create: typeof import('./console-inbox-modes').createInboxModes;
  const state = {} as Harness;
  state.back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
  const screen: ConsoleScreen = {
    needsProject: true,
    mount(ctx) {
      state.viewport = installViewport();
      state.list = fakeList(options.ids ?? IDS);
      if (options.loaded !== false) state.list.resolveLoaded();
      state.container = document.createElement('div');
      ctx.screen.append(state.container);
      state.ctx = ctx;
      const host = { projectId: () => 'p1' } as never;
      state.modes = create({ ctx, host, actions: {} as never, list: state.list, pageContainer: state.container });
      if (ctx.location.id) state.modes.open(ctx.location.id, 'link');
      return {
        syncItem: (id) => state.modes.syncItem(id),
        onEscape: () => state.modes.onEscape(),
        titleLeaf: () => state.modes.titleLeaf(),
        destroy: () => state.modes.destroy()
      };
    }
  };
  state.test = await mountScreenForTest(
    async () => {
      create = (await import('./console-inbox-modes')).createInboxModes;
      return screen;
    },
    { width: options.width ?? 1280, search: options.search }
  );
  current = state.test;
  return state;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('createInboxModes: the pane at 1024 px and wider', () => {
  it('opens a row in the pane, pushes the id, marks the row and focuses the pane heading', async () => {
    const h = await setup({ width: 1280 });
    const before = window.history.length;
    h.modes.open('r1', 'list');
    expect(h.test.calls.setParams).toEqual([{ patch: { id: 'r1' }, mode: 'push' }]);
    expect(window.history.length).toBe(before + 1);
    expect(h.modes.mode()).toBe('pane');
    expect(h.modes.openId()).toBe('r1');
    expect(detail.rendered).toEqual(['r1']);
    expect(h.ctx.frame.dataset.paneOpen).toBe('true');
    expect(h.ctx.frame.querySelector('aside.cx-pane')).not.toBeNull();
    expect(h.list.calls).toContain('open-row:r1');
    expect(h.list.calls).not.toContain('hidden:true');
    expect(h.test.root.activeElement?.tagName).toBe('H2');
    expect(h.test.root.activeElement?.textContent).toBe('ISS-R1');
  });

  it('gives the pane the list position of the open row', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r2', 'list');
    expect(h.ctx.frame.querySelector('.cx-pane-pos')!.textContent).toBe('2 of 3');
  });

  it('recomputes the pane position when the list changes and drops it when the open row left the list', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r3', 'list');
    expect(h.ctx.frame.querySelector('.cx-pane-pos')!.textContent).toBe('3 of 3');
    (h.list.rows() as ListItem[]).splice(0, 1);
    h.modes.refreshPosition();
    expect(h.ctx.frame.querySelector('.cx-pane-pos')!.textContent).toBe('2 of 2');
    (h.list.rows() as ListItem[]).splice(1, 1);
    h.modes.refreshPosition();
    expect(h.ctx.frame.querySelector('.cx-pane-pos')).toBeNull();
    (h.list.rows() as ListItem[]).push(row('r3'));
    h.modes.refreshPosition();
    expect(h.ctx.frame.querySelector('.cx-pane-pos')!.textContent).toBe('2 of 2');
    expect(h.ctx.frame.querySelectorAll('.cx-pane-pos')).toHaveLength(1);
  });

  it('creates the pane once per mount', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    h.modes.close();
    h.modes.open('r2', 'list');
    expect(h.ctx.frame.querySelectorAll('aside.cx-pane')).toHaveLength(1);
  });

  it('moves with replace, follows the pane after the debounce and returns false at the ends', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    const pushes = window.history.length;
    expect(h.modes.move(-1)).toBe(false);
    expect(h.modes.move(1)).toBe(true);
    expect(h.modes.openId()).toBe('r2');
    expect(h.test.calls.setParams.at(-1)).toEqual({ patch: { id: 'r2' }, mode: 'replace' });
    expect(h.list.calls.at(-1)).toBe('open-row:r2');
    expect(window.history.length).toBe(pushes);
    await wait(200);
    expect(detail.rendered).toEqual(['r1', 'r2']);
    expect(h.modes.move(1)).toBe(true);
    expect(h.modes.move(1)).toBe(false);
    expect(h.modes.openId()).toBe('r3');
    expect(h.test.root.activeElement?.tagName).not.toBe('H2');
  });

  it('moves nothing when nothing is open', async () => {
    const h = await setup({ width: 1280 });
    expect(h.modes.move(1)).toBe(false);
    expect(h.test.calls.setParams).toEqual([]);
  });

  it('replaces instead of pushing when another row is opened while the pane is already open', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    h.modes.open('r3', 'list');
    expect(h.test.calls.setParams.map((call) => call.mode)).toEqual(['push', 'replace']);
    expect(detail.rendered).toEqual(['r1', 'r3']);
    h.modes.close();
    expect(h.back).toHaveBeenCalledTimes(1);
  });

  it('closes by going back one entry when it pushed the id, then clears the mark and focuses the row', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r2', 'list');
    h.list.calls.length = 0;
    h.modes.close();
    expect(h.back).toHaveBeenCalledTimes(1);
    expect(h.test.calls.setParams).toHaveLength(1);
    expect(h.modes.mode()).toBeNull();
    expect(h.modes.openId()).toBeNull();
    expect(h.ctx.frame.dataset.paneOpen).toBeUndefined();
    expect(h.ctx.frame.querySelector('aside.cx-pane')!.hasAttribute('hidden')).toBe(true);
    expect(h.list.calls).toEqual(['open-row:null', 'focus:r2']);
  });

  it('closes by replacing the id away when it did not push it', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1' });
    h.modes.syncItem('r1');
    h.modes.close();
    expect(h.back).not.toHaveBeenCalled();
    expect(h.test.calls.setParams).toEqual([{ patch: { id: null }, mode: 'replace' }]);
  });

  it('answers Esc only while something is open', async () => {
    const h = await setup({ width: 1280 });
    expect(h.modes.onEscape()).toBe(false);
    h.modes.open('r1', 'list');
    expect(h.modes.onEscape()).toBe(true);
    expect(h.modes.mode()).toBeNull();
    expect(h.modes.onEscape()).toBe(false);
  });

  it('describes the open issue through the view the provider reports', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    expect(h.modes.view()).toBe(detail.paneViews[0]);
    expect(h.modes.activeRef()).toEqual({ submissionId: 'r1', issueId: 'i-r1', revision: 1, status: 'new', fixState: null });
    h.modes.close();
    expect(h.modes.view()).toBeNull();
    expect(h.modes.activeRef()).toBeNull();
  });

  it('wires the pane options: label from the list, full page and close', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    expect(detail.paneOptions!.labelOf('r3')).toBe('ISS-R3');
    detail.paneOptions!.openFullPage('r1');
    expect(h.modes.mode()).toBe('page');
    expect(h.test.calls.setParams.at(-1)).toEqual({ patch: { id: 'r1' }, mode: 'replace' });
    expect(h.ctx.frame.dataset.paneOpen).toBeUndefined();
    h.modes.close();
    h.modes.open('r2', 'list');
    detail.paneOptions!.close();
    expect(h.modes.mode()).toBeNull();
  });
});

describe('createInboxModes: the full page and the phone view', () => {
  it('opens the page below 1024 px with a push, hides the list and stays out of immersive mode at 900 px', async () => {
    const h = await setup({ width: 900 });
    h.modes.open('r2', 'list');
    expect(h.modes.mode()).toBe('page');
    expect(h.test.calls.setParams).toEqual([{ patch: { id: 'r2' }, mode: 'push' }]);
    expect(h.list.calls).toContain('hidden:true');
    expect(h.list.calls).toContain('open-row:r2');
    expect(detail.pages).toHaveLength(1);
    expect(detail.pages[0]).toMatchObject({ id: 'r2', target: h.container });
    expect(detail.pages[0].options.layout).toBe('page');
    expect(detail.pages[0].options.label).toBe('ISS-R2');
    expect(h.test.calls.immersive).toEqual([]);
    expect(h.container.classList.contains('cxm-page')).toBe(true);
    expect(h.container.hidden).toBe(false);
    expect(h.ctx.frame.dataset.paneOpen).toBeUndefined();
    expect(detail.pages[0].view.focusHeading).toHaveBeenCalledTimes(1);
  });

  it('opens the phone view with immersive mode at 390 px', async () => {
    const h = await setup({ width: 390 });
    h.modes.open('r2', 'list');
    expect(h.modes.mode()).toBe('phone');
    expect(detail.pages[0].options.layout).toBe('phone');
    expect(h.test.calls.immersive).toEqual([true]);
    expect(h.list.calls).toContain('hidden:true');
    expect(h.container.dataset.layout).toBe('phone');
  });

  it('reverses the list, the page container and immersive mode on close', async () => {
    const h = await setup({ width: 390 });
    h.modes.open('r2', 'list');
    h.list.calls.length = 0;
    h.modes.close();
    expect(detail.pages[0].aborted).toBe(true);
    expect(h.list.calls).toEqual(['hidden:false', 'open-row:null', 'focus:r2']);
    expect(h.test.calls.immersive).toEqual([true, false]);
    expect(h.container.hidden).toBe(true);
    expect(h.container.childElementCount).toBe(0);
    expect(h.back).toHaveBeenCalledTimes(1);
    expect(h.modes.mode()).toBeNull();
  });

  it('reverses the list on close at 900 px without touching immersive mode', async () => {
    const h = await setup({ width: 900 });
    h.modes.open('r2', 'list');
    h.modes.close();
    expect(h.list.calls).toContain('hidden:false');
    expect(h.test.calls.immersive).toEqual([]);
  });

  it('shows the page for a link without touching the URL and answers the position once the list loaded', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2', loaded: false });
    expect(h.modes.mode()).toBe('page');
    expect(h.modes.openId()).toBe('r2');
    expect(h.test.calls.setParams).toEqual([]);
    expect(detail.pages).toHaveLength(1);
    expect(detail.pages[0].options.layout).toBe('page');
    expect(h.list.calls).toContain('hidden:true');
    expect(detail.pages[0].nav.position()).toBeNull();
    expect(detail.pages[0].nav.sortLabel()).toBe('ranked by priority');
    h.list.resolveLoaded();
    await wait(0);
    expect(detail.pages[0].nav.position()).toEqual({ index: 1, total: 3 });
    expect(detail.pages[0].view.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload the view when it never asked for the position before the list loaded', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2', loaded: false });
    h.list.resolveLoaded();
    await wait(0);
    expect(detail.pages[0].view.reload).not.toHaveBeenCalled();
    expect(detail.pages[0].nav.position()).toEqual({ index: 1, total: 3 });
  });

  it('closes a link-opened page by replacing the id away', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2' });
    h.modes.close();
    expect(h.back).not.toHaveBeenCalled();
    expect(h.test.calls.setParams).toEqual([{ patch: { id: null }, mode: 'replace' }]);
    expect(h.list.calls.slice(-2)).toEqual(['open-row:null', 'focus:r2']);
  });

  it('focuses the row of a link-opened page closed before the list loaded, once the list has loaded', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2', loaded: false });
    h.modes.close();
    h.list.calls.length = 0;
    h.list.resolveLoaded();
    await wait(0);
    expect(h.list.calls).toEqual(['focus:r2']);
  });

  it('leaves focus alone after the late load when the reader moved it elsewhere', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2', loaded: false });
    h.modes.close();
    const other = document.createElement('button');
    h.test.ctx.screen.append(other);
    other.focus();
    h.list.calls.length = 0;
    h.list.resolveLoaded();
    await wait(0);
    expect(h.list.calls).toEqual([]);
  });

  it('does not refocus after the load when the list was already loaded at close', async () => {
    const h = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2' });
    h.modes.close();
    h.list.calls.length = 0;
    await wait(0);
    expect(h.list.calls).toEqual([]);
  });

  it('moves in page mode by mounting the page again for the neighbour with a replace', async () => {
    const h = await setup({ width: 900 });
    h.modes.open('r1', 'list');
    expect(h.modes.move(1)).toBe(true);
    expect(h.test.calls.setParams.at(-1)).toEqual({ patch: { id: 'r2' }, mode: 'replace' });
    expect(detail.pages.map((page) => page.id)).toEqual(['r1', 'r2']);
    expect(detail.pages[0].aborted).toBe(true);
    expect(detail.pages[1].aborted).toBe(false);
    expect(detail.pages[1].view.focusHeading).toHaveBeenCalled();
    expect(h.list.calls.at(-1)).toBe('open-row:r2');
    expect(h.modes.openId()).toBe('r2');
    expect(h.modes.move(-1)).toBe(true);
    expect(h.modes.move(-1)).toBe(false);
  });

  it('runs the same moves from the page navigation the view receives', async () => {
    const h = await setup({ width: 390 });
    h.modes.open('r2', 'list');
    detail.pages[0].nav.move(1);
    expect(h.modes.openId()).toBe('r3');
    detail.pages[1].nav.close();
    expect(h.modes.mode()).toBeNull();
    expect(h.list.calls.at(-1)).toBe('focus:r3');
  });
});

describe('createInboxModes: Back, Forward and the palette (syncItem)', () => {
  it('closes without touching the URL history and returns focus to the row', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    const calls = h.test.calls.setParams.length;
    h.list.calls.length = 0;
    h.modes.syncItem(null);
    expect(h.modes.mode()).toBeNull();
    expect(h.back).not.toHaveBeenCalled();
    expect(h.test.calls.setParams).toHaveLength(calls);
    expect(h.list.calls).toEqual(['open-row:null', 'focus:r1']);
  });

  it('does nothing for null while nothing is open', async () => {
    const h = await setup({ width: 1280 });
    h.modes.syncItem(null);
    expect(h.list.calls).toEqual([]);
  });

  it('follows an open pane to the new id without writing the URL', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    const calls = h.test.calls.setParams.length;
    h.modes.syncItem('r3');
    expect(h.modes.openId()).toBe('r3');
    expect(h.list.calls.at(-1)).toBe('open-row:r3');
    expect(h.test.calls.setParams).toHaveLength(calls);
    await wait(200);
    expect(detail.rendered).toEqual(['r1', 'r3']);
  });

  it('opens the pane when nothing is open at 1280 px and the page below 1024 px', async () => {
    const wide = await setup({ width: 1280 });
    wide.modes.syncItem('r2');
    expect(wide.modes.mode()).toBe('pane');
    expect(wide.test.calls.setParams).toEqual([]);
    const narrow = await setup({ width: 900 });
    narrow.modes.syncItem('r2');
    expect(narrow.modes.mode()).toBe('page');
    expect(narrow.test.calls.setParams).toEqual([]);
    const phone = await setup({ width: 390 });
    phone.modes.syncItem('r2');
    expect(phone.modes.mode()).toBe('phone');
    expect(phone.test.calls.immersive).toEqual([true]);
  });

  it('mounts the page again for a new id while a page is open', async () => {
    const h = await setup({ width: 900 });
    h.modes.open('r1', 'list');
    h.modes.syncItem('r3');
    expect(detail.pages.map((page) => page.id)).toEqual(['r1', 'r3']);
    expect(h.test.calls.setParams).toHaveLength(1);
    h.modes.syncItem('r3');
    expect(detail.pages).toHaveLength(2);
  });

  it('closes by going back again after Back and Forward reopen the entry this mount pushed', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    h.modes.syncItem(null);
    h.modes.syncItem('r1');
    h.modes.close();
    expect(h.back).toHaveBeenCalledTimes(1);
  });

  it('closes by going back again after Esc and the browser Forward reopen the entry', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    h.modes.close();
    h.modes.syncItem('r1');
    expect(h.modes.mode()).toBe('pane');
    h.modes.close();
    expect(h.back).toHaveBeenCalledTimes(2);
  });

  it('forgets the entry to go forward to when another row is opened', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    h.modes.close();
    h.modes.open('r2', 'list');
    h.modes.close();
    h.modes.syncItem('r1');
    h.modes.close();
    expect(h.back).toHaveBeenCalledTimes(2);
    expect(h.test.calls.setParams.at(-1)).toEqual({ patch: { id: null }, mode: 'replace' });
  });

  it('closes a palette-opened pane by replacing the id away', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    h.modes.syncItem(null);
    h.modes.syncItem('r2');
    h.modes.close();
    expect(h.back).not.toHaveBeenCalled();
    expect(h.test.calls.setParams.at(-1)).toEqual({ patch: { id: null }, mode: 'replace' });
  });
});

describe('createInboxModes: crossing widths', () => {
  it('turns the open pane into a page for the same id below 1024 px and back above it', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r2', 'list');
    const setParams = h.test.calls.setParams.length;
    h.viewport.set(1000);
    expect(h.modes.mode()).toBe('page');
    expect(h.modes.openId()).toBe('r2');
    expect(detail.pages.at(-1)!.id).toBe('r2');
    expect(detail.pages.at(-1)!.options.layout).toBe('page');
    expect(h.list.calls.filter((call) => call.startsWith('hidden:')).at(-1)).toBe('hidden:true');
    expect(h.ctx.frame.dataset.paneOpen).toBeUndefined();
    expect(h.test.calls.setParams).toHaveLength(setParams);
    h.viewport.set(1100);
    expect(h.modes.mode()).toBe('pane');
    expect(h.modes.openId()).toBe('r2');
    expect(detail.rendered.at(-1)).toBe('r2');
    expect(detail.pages.at(-1)!.aborted).toBe(true);
    expect(h.list.calls).toContain('hidden:false');
    expect(h.ctx.frame.dataset.paneOpen).toBe('true');
    expect(h.test.calls.setParams).toHaveLength(setParams);
  });

  it('keeps a page that was opened as a page when the window widens', async () => {
    const h = await setup({ width: 900 });
    h.modes.open('r2', 'list');
    h.viewport.set(1280);
    expect(h.modes.mode()).toBe('page');
    const link = await setup({ width: 1280, search: '?ui=console&view=inbox&project=p1&id=r2' });
    link.viewport.set(900);
    link.viewport.set(1280);
    expect(link.modes.mode()).toBe('page');
    expect(link.ctx.frame.dataset.paneOpen).toBeUndefined();
  });

  it('keeps a page opened with "open full page" when the window widens', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r2', 'list');
    detail.paneOptions!.openFullPage('r2');
    h.viewport.set(900);
    h.viewport.set(1280);
    expect(h.modes.mode()).toBe('page');
  });

  it('closes a page that came from the pane by going back when the pane open pushed the entry', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r2', 'list');
    h.viewport.set(1000);
    h.modes.close();
    expect(h.back).toHaveBeenCalledTimes(1);
  });

  it('mounts in the phone layout with immersive mode when the shell remounts the screen below 640 px', async () => {
    const h = await setup({ width: 900 });
    h.modes.open('r2', 'list');
    expect(detail.pages.at(-1)!.options.layout).toBe('page');
    h.viewport.set(390);
    await h.test.remount();
    const pages = detail.pages;
    expect(pages.at(-1)!.options.layout).toBe('phone');
    expect(pages.at(-1)!.id).toBe('r2');
    expect(h.test.calls.immersive).toContain(true);
    expect(h.test.calls.setParams.filter((call) => call.mode === 'push')).toHaveLength(1);
  });

  it('mounts the page layout again when the shell remounts the screen above 640 px', async () => {
    const h = await setup({ width: 390, search: '?ui=console&view=inbox&project=p1&id=r2' });
    expect(detail.pages.at(-1)!.options.layout).toBe('phone');
    h.viewport.set(700);
    await h.test.remount();
    expect(detail.pages.at(-1)!.options.layout).toBe('page');
    expect(h.modes.mode()).toBe('page');
  });
});

describe('createInboxModes: hooks, chrome and the title', () => {
  it('asks the shell to re-read the chrome on open, view load, move and close', async () => {
    const h = await setup({ width: 1280 });
    const base = h.test.calls.chrome;
    h.modes.open('r1', 'list');
    expect(h.test.calls.chrome).toBeGreaterThan(base);
    const afterOpen = h.test.calls.chrome;
    h.modes.move(1);
    expect(h.test.calls.chrome).toBeGreaterThan(afterOpen);
    const afterMove = h.test.calls.chrome;
    h.modes.close();
    expect(h.test.calls.chrome).toBeGreaterThan(afterMove);
    const phone = await setup({ width: 390 });
    const phoneBase = phone.test.calls.chrome;
    phone.modes.open('r1', 'list');
    expect(phone.test.calls.chrome).toBeGreaterThan(phoneBase);
  });

  it('calls chromeChanged when the pane reports its view', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    const before = h.test.calls.chrome;
    detail.paneOptions!.onView(fakeView('r1'));
    expect(h.test.calls.chrome).toBe(before + 1);
  });

  it('asks the shell to re-read the chrome when the full page finishes loading and its ref changes', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'link');
    expect(h.modes.mode()).toBe('page');
    await wait(20);
    const page = detail.pages[0];
    const before = h.test.calls.chrome;
    page.view.ref = () => ({ submissionId: 'r1', issueId: 'i-r1', revision: 1, status: 'new', fixState: 'proposed', prUrl: 'https://github.com/acme/app/pull/7' });
    page.target.append(document.createElement('div'));
    await wait(20);
    expect(h.test.calls.chrome).toBe(before + 1);
    expect(h.modes.activeRef()?.prUrl).toBe('https://github.com/acme/app/pull/7');
    page.target.append(document.createElement('div'));
    await wait(20);
    expect(h.test.calls.chrome).toBe(before + 1);
    page.view.ref = () => ({ submissionId: 'r1', issueId: 'i-r1', revision: 2, status: 'resolved', fixState: 'proposed', prUrl: 'https://github.com/acme/app/pull/7' });
    page.target.append(document.createElement('div'));
    await wait(20);
    expect(h.test.calls.chrome).toBe(before + 2);
  });

  it('asks the shell to re-read the chrome when the pane shows a load error block', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    await wait(20);
    const before = h.test.calls.chrome;
    const retry = document.createElement('button');
    retry.className = 'load-error-retry';
    h.ctx.frame.querySelector('aside.cx-pane')!.append(retry);
    await wait(20);
    expect(h.test.calls.chrome).toBe(before + 1);
  });

  it('builds the title leaf from the view and cuts a long title at 60 characters', async () => {
    const h = await setup({ width: 1280 });
    expect(h.modes.titleLeaf()).toBeNull();
    h.modes.open('r1', 'list');
    expect(h.modes.titleLeaf()).toBe('ISS-R1 Title r1');
    detail.titles.r1 = 'x'.repeat(80);
    expect(h.modes.titleLeaf()).toBe(`ISS-R1 ${'x'.repeat(60)}…`);
    detail.titles.r1 = 'y'.repeat(60);
    expect(h.modes.titleLeaf()).toBe(`ISS-R1 ${'y'.repeat(60)}`);
    detail.titles.r1 = null;
    expect(h.modes.titleLeaf()).toBe('ISS-R1');
    h.modes.close();
    expect(h.modes.titleLeaf()).toBeNull();
  });

  it('ignores a late view of the previous issue while the pane waits to follow', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    const late = fakeView('r1');
    h.modes.move(1);
    expect(h.modes.openId()).toBe('r2');
    const before = h.test.calls.chrome;
    detail.paneOptions!.onView(late);
    expect(h.test.calls.chrome).toBe(before);
    expect(h.modes.view()).toBeNull();
    expect(h.modes.activeRef()).toBeNull();
    expect(h.modes.titleLeaf()).toBe('ISS-R2');
    detail.paneOptions!.onView(fakeView('r2'));
    expect(h.modes.activeRef()?.submissionId).toBe('r2');
  });

  it('falls back to the list label while the pane view is still loading', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    detail.paneOptions!.onView(null);
    expect(h.modes.view()).toBeNull();
    expect(h.modes.titleLeaf()).toBe('ISS-R1');
  });
});

describe('createInboxModes: destroy and the screen signal', () => {
  it('removes the pane, data-pane-open, immersive mode and the width listener on destroy', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    expect(h.viewport.listeners()).toBeGreaterThan(0);
    h.modes.destroy();
    expect(h.ctx.frame.querySelector('aside.cx-pane')).toBeNull();
    expect(h.ctx.frame.dataset.paneOpen).toBeUndefined();
    expect(h.viewport.listeners()).toBe(0);
    expect(h.modes.mode()).toBeNull();
    const phone = await setup({ width: 390 });
    phone.modes.open('r1', 'list');
    phone.modes.destroy();
    expect(phone.test.calls.immersive.at(-1)).toBe(false);
    expect(phone.container.childElementCount).toBe(0);
    expect(detail.pages.at(-1)!.aborted).toBe(true);
  });

  it('does the same when the screen signal aborts', async () => {
    const h = await setup({ width: 1280 });
    h.modes.open('r1', 'list');
    await h.test.destroy();
    current = null;
    expect(h.ctx.frame.querySelector('aside.cx-pane')).toBeNull();
    expect(h.ctx.frame.dataset.paneOpen).toBeUndefined();
    expect(h.viewport.listeners()).toBe(0);
  });

  it('ignores every call after destroy', async () => {
    const h = await setup({ width: 1280 });
    h.modes.destroy();
    const setParams = h.test.calls.setParams.length;
    h.modes.open('r1', 'list');
    h.modes.syncItem('r2');
    expect(h.modes.move(1)).toBe(false);
    h.modes.close();
    expect(h.modes.onEscape()).toBe(false);
    expect(h.modes.titleLeaf()).toBeNull();
    h.modes.destroy();
    expect(h.modes.mode()).toBeNull();
    expect(h.test.calls.setParams).toHaveLength(setParams);
    expect(h.ctx.frame.querySelector('aside.cx-pane')).toBeNull();
  });
});
