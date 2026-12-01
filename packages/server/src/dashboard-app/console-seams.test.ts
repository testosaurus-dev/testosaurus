// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixBody, issueBody, seed } from './console-issue-test-data';
import { bootConsole, createFixture, historyBack, issue, press, settle, shutdown, text } from './console-test-kit';
import type { Fixture, Harness } from './console-test-kit';

interface NodeFs {
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
}

interface NodePath {
  dirname(path: string): string;
  join(...parts: string[]): string;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const nodeFs = await vi.importActual<NodeFs>('node:fs');
const nodePath = await vi.importActual<NodePath>('node:path');
const nodeUrl = await vi.importActual<NodeUrl>('node:url');

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await shutdown();
  for (let step = window.history.length; step > 0; step -= 1) window.history.forward();
});

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

function byId<T extends HTMLElement = HTMLElement>(harness: Harness, id: string): T {
  return harness.root.getElementById(id) as T;
}

function reportsFixture(): Fixture {
  const fixture = createFixture({ issues: [issue('r1', 'Needle report'), issue('r2', 'Second report')] });
  seed(fixture, { fixes: [fixBody()] });
  return fixture;
}

async function search(harness: Harness, query: string): Promise<HTMLElement[]> {
  if (!harness.root.getElementById('search-palette')) byId(harness, 'global-search').click();
  const input = byId<HTMLInputElement>(harness, 'search-palette-input');
  input.value = query;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(2);
  return Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]'));
}

function option(options: HTMLElement[], label: string): HTMLElement {
  const found = options.find((node) => text(node).includes(label));
  if (!found) throw new Error(`no palette option containing ${label}: ${options.map(text).join(' | ')}`);
  return found;
}

const EMPTY_LIST = { items: [], ids: [], total: 0, reportTotal: 0, page: 1, perPage: 25, stats: { total: 0, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } };

function paneOf(harness: Harness): HTMLElement | null {
  const pane = harness.root.querySelector<HTMLElement>('aside.cx-pane');
  return pane && !pane.hidden ? pane : null;
}

function pageOf(harness: Harness): HTMLElement | null {
  return harness.root.querySelector<HTMLElement>('.cxm-page:not([hidden])');
}

describe('palette seams', () => {
  it('opens a palette issue result in the pane on the inbox and as the full page from another page', async () => {
    window.innerWidth = 1280;
    const onInbox = await bootConsole('?ui=console&view=inbox&project=p1', reportsFixture());
    await vi.waitFor(() => expect(onInbox.root.querySelectorAll('.cxi-row')).toHaveLength(2));
    await vi.waitFor(async () => expect((await search(onInbox, 'needle')).some((node) => text(node).includes('Needle report'))).toBe(true));
    option(await search(onInbox, 'needle'), 'Needle report').click();
    await settle(4);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(paneOf(onInbox)).not.toBeNull();
    expect(onInbox.root.querySelector('.cxi-row')).not.toBeNull();
    expect(pageOf(onInbox)).toBeNull();
    await shutdown();

    const fromOverview = await bootConsole('?ui=console&view=overview&project=p1', reportsFixture());
    await vi.waitFor(async () => expect((await search(fromOverview, 'needle')).some((node) => text(node).includes('Needle report'))).toBe(true));
    option(await search(fromOverview, 'needle'), 'Needle report').click();
    await settle(4);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(pageOf(fromOverview)).not.toBeNull();
    expect(paneOf(fromOverview)).toBeNull();
  });

  it('searches all report text from any page into the inbox reports display with q', async () => {
    for (const view of ['inbox', 'overview', 'insights']) {
      const fixture = reportsFixture();
      fixture.route = ({ url }) => (url.searchParams.get('q') === 'zzzz' && /^\/api\/(issues|submissions)$/.test(url.pathname) ? { status: 200, data: EMPTY_LIST } : undefined);
      const harness = await bootConsole(`?ui=console&view=${view}&project=p1`, fixture);
      await vi.waitFor(async () => expect((await search(harness, 'zzzz')).some((node) => text(node).includes('search all report text'))).toBe(true));
      option(await search(harness, 'zzzz'), 'search all report text').click();
      await settle(4);
      expect(params().get('view')).toBe('inbox');
      expect(params().get('q')).toBe('zzzz');
      expect(params().get('display')).toBe('reports');
      expect(params().get('id')).toBeNull();
      await vi.waitFor(() => expect(harness.fixture.requests.some((request) => request.url.startsWith('/api/submissions') && request.url.includes('q=zzzz'))).toBe(true));
      await shutdown();
    }
  });

  it('offers export reports on the inbox only', async () => {
    const inbox = await bootConsole('?ui=console&view=inbox&project=p1', reportsFixture());
    expect((await search(inbox, 'export')).filter((node) => text(node).includes('export reports'))).toHaveLength(1);
    await shutdown();
    for (const view of ['overview', 'insights']) {
      const harness = await bootConsole(`?ui=console&view=${view}&project=p1`, reportsFixture());
      expect((await search(harness, 'export')).filter((node) => text(node).includes('export reports'))).toHaveLength(0);
      await shutdown();
    }
    const settings = await bootConsole('?ui=console&view=settings&section=general&project=p1', reportsFixture());
    expect((await search(settings, 'export')).filter((node) => text(node).includes('export reports'))).toHaveLength(0);
  });
});

function hints(harness: Harness): string {
  return text(harness.root.querySelector('footer .status-keys'));
}

interface SheetEntry {
  caps: string;
  label: string;
}

async function sheetEntries(harness: Harness): Promise<SheetEntry[]> {
  press(window, '?', { shiftKey: true });
  await settle(2);
  const rows = Array.from(harness.root.querySelectorAll('#shortcut-sheet tbody tr')).map((row) => ({ caps: text(row.querySelector('th')), label: text(row.querySelector('td')) }));
  press(byId(harness, 'shortcut-sheet'), 'Escape');
  await settle(2);
  return rows;
}

describe('key hint seams', () => {
  it('follows the inbox handle between the list and an open issue, and lists each binding once', async () => {
    window.innerWidth = 1280;
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', reportsFixture());
    await vi.waitFor(() => expect(harness.root.querySelectorAll('.cxi-row')).toHaveLength(2));
    const listHints = 'j k move · ⏎ open · c copy · / filter · ? all keys';
    expect(hints(harness)).toBe(listHints);
    const listSheet = await sheetEntries(harness);

    harness.root.querySelector<HTMLAnchorElement>('.cxi-row a.cxi-link')!.click();
    await settle(4);
    expect(paneOf(harness)).not.toBeNull();
    expect(hints(harness)).toBe('j k next issue · p pull request · s fix shipped · r resolve · esc inbox');
    const openSheet = await sheetEntries(harness);

    press(window, 'Escape');
    await settle(4);
    expect(paneOf(harness)).toBeNull();
    expect(hints(harness)).toBe(listHints);

    for (const entries of [listSheet, openSheet]) {
      expect(entries.length).toBeGreaterThan(10);
      expect(new Set(entries.map((entry) => entry.caps)).size).toBe(entries.length);
      expect(new Set(entries.map((entry) => entry.label)).size).toBe(entries.length);
    }
    expect(openSheet).toEqual(listSheet);
  });

  it.each(['view=overview', 'view=insights', 'view=settings&section=general', 'view=settings&section=billing'])('lists no list or issue key on %s', async (query) => {
    const harness = await bootConsole(`?ui=console&${query}&project=p1`, reportsFixture());
    await settle(4);
    const caps = (await sheetEntries(harness)).map((entry) => entry.caps);
    for (const key of ['j ↓', 'k ↑', '⏎ o', 'x', 'v', 'e', 'c', 'r', 's', 'p', 't']) expect(caps).not.toContain(key);
    expect(caps).toContain('g i');
  });

  it('shows the full page hints on the open issue page', async () => {
    window.innerWidth = 1100;
    const harness = await bootConsole('?ui=console&view=inbox&project=p1&id=r1', reportsFixture());
    await settle(4);
    expect(pageOf(harness)).not.toBeNull();
    const shown = hints(harness);
    expect(shown).toContain('esc inbox');
    expect(shown).not.toContain('/ filter');
  });
});

describe('goto chord seams', () => {
  const CASES: Array<{ key: string; view: string; section: string | null; heading: string }> = [
    { key: 'i', view: 'inbox', section: null, heading: 'inbox' },
    { key: 'n', view: 'insights', section: null, heading: 'insights' },
    { key: 'o', view: 'overview', section: null, heading: 'overview' },
    { key: 's', view: 'settings', section: null, heading: 'general' },
    { key: 'a', view: 'settings', section: 'agent', heading: 'agent access' },
    { key: 'b', view: 'settings', section: 'billing', heading: 'billing & usage' }
  ];

  it('lands each g chord on its screen and focuses the page heading', async () => {
    const harness = await bootConsole('?ui=console&view=overview&project=p1', reportsFixture());
    for (const target of CASES) {
      const start = target.view === 'overview' ? 'settings' : 'overview';
      window.history.pushState({}, '', `/dashboard/?ui=console&view=${start}&project=p1`);
      window.dispatchEvent(new PopStateEvent('popstate'));
      await settle(4);
      press(window, 'g');
      press(window, target.key);
      await vi.waitFor(() => {
        expect(params().get('view')).toBe(target.view);
        expect(params().get('section')).toBe(target.section);
        const heading = harness.root.querySelector('main#view h1');
        expect(text(heading)).toBe(`›${target.heading}`);
        expect(harness.root.activeElement).toBe(heading);
      });
    }
  });
});

describe('links into the inbox', () => {
  const INSIGHTS = {
    trend: { days: 30, series: [{ date: '2026-10-17', count: 1 }, { date: '2026-10-18', count: 2 }] },
    urls: [{ url: 'https://app.example.com/checkout', count: 2 }],
    failures: [],
    consoleIssues: 0,
    undistilled: 0,
    total: 3,
    projects: [],
    recurring: [],
    byCategory: { bug: 2 },
    bySeverity: { high: 2 },
    byStatus: { new: 3 }
  };

  it('opens the filtered list from insights links marked exact', async () => {
    const fixture = reportsFixture();
    fixture.responses['/api/insights'] = INSIGHTS;
    const harness = await bootConsole('?ui=console&view=insights&project=p1', fixture);
    await vi.waitFor(() => expect(harness.root.querySelector('#cxo-severity a[data-cx-nav="exact"]')).not.toBeNull());
    const link = Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('#cxo-severity a[data-cx-nav="exact"]')).find((node) => node.href.includes('severity=high'))!;
    link.click();
    await settle(4);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('severity')).toBe('high');
    expect(params().get('status')).toBe('all');
    await vi.waitFor(() => expect(text(harness.root.querySelector('#inbox-severity .cxk-pill-value'))).toBe('high'));
    expect(harness.fixture.requests.some((request) => request.url.startsWith('/api/issues') && request.url.includes('severity=high'))).toBe(true);
  });

  it('opens the filtered list from the overview counts and the full page from a top issue row', async () => {
    window.innerWidth = 1280;
    const fixture = reportsFixture();
    const harness = await bootConsole('?ui=console&view=overview&project=p1', fixture);
    await vi.waitFor(() => expect(harness.root.querySelector('a.cxo-stat-link[data-cx-nav="exact"]')).not.toBeNull());
    const review = Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('a.cxo-stat-link')).find((node) => text(node) === 'review →')!;
    review.click();
    await settle(4);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('fix')).toBe('proposed');
    expect(harness.fixture.requests.some((request) => request.url.startsWith('/api/issues') && request.url.includes('fix=proposed'))).toBe(true);
    await shutdown();

    const second = await bootConsole('?ui=console&view=overview&project=p1', reportsFixture());
    await vi.waitFor(() => expect(second.root.querySelector('a.cxo-issue')).not.toBeNull());
    second.root.querySelector<HTMLAnchorElement>('a.cxo-issue')!.click();
    await settle(4);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(pageOf(second)).not.toBeNull();
    expect(paneOf(second)).toBeNull();
  });
});

describe('leave guard seams', () => {
  function dialogs(harness: Harness): HTMLElement[] {
    return Array.from(harness.root.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'));
  }

  function subnavLink(harness: Harness, label: string): HTMLAnchorElement {
    return Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('a.cx-subnav-link')).find((node) => text(node) === label)!;
  }

  it('asks once before leaving a dirty settings page and not again after discarding', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=general&project=p1', reportsFixture());
    await vi.waitFor(() => expect(harness.root.querySelector('#cxa-app-name')).not.toBeNull());
    const name = harness.root.querySelector<HTMLInputElement>('#cxa-app-name')!;
    name.value = 'Renamed';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    subnavLink(harness, 'install & domains').click();
    await settle(3);
    expect(dialogs(harness)).toHaveLength(1);
    expect(params().get('section')).toBe('general');
    const discard = Array.from(dialogs(harness)[0].querySelectorAll<HTMLButtonElement>('button')).find((node) => /discard/i.test(text(node)))!;
    discard.click();
    await settle(4);
    expect(dialogs(harness)).toHaveLength(0);
    expect(params().get('section')).toBe('install');
    await vi.waitFor(() => expect(text(harness.root.querySelector('main#view h1'))).toBe('›install & domains'));
    expect(dialogs(harness)).toHaveLength(0);
  });

  it('asks once with the console prompt on the widget page and leaves no guard behind', async () => {
    const fixture = reportsFixture();
    fixture.access = { ...fixture.access, access: { effectivePlan: 'pro', kind: 'paid' } };
    const harness = await bootConsole('?ui=console&view=settings&section=widget&project=p1', fixture);
    await vi.waitFor(() => expect(harness.root.querySelector('.cxw-page .cxw-swatch')).not.toBeNull());
    expect(harness.root.querySelector('.cxa-widget-body, #widget-section')).toBeNull();
    harness.root.querySelector<HTMLButtonElement>('.cxw-swatch[data-color="#22d3ee"]')!.click();
    await settle(2);
    subnavLink(harness, 'install & domains').click();
    await settle(3);
    expect(dialogs(harness)).toHaveLength(1);
    expect(harness.root.querySelectorAll('#settings-discard-dialog')).toHaveLength(0);
    expect(text(dialogs(harness)[0])).toContain('Leave without saving?');
    expect(params().get('section')).toBe('widget');
    Array.from(dialogs(harness)[0].querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node) === 'discard changes')!.click();
    await settle(4);
    expect(dialogs(harness)).toHaveLength(0);
    expect(params().get('section')).toBe('install');
    subnavLink(harness, 'general').click();
    await settle(4);
    expect(dialogs(harness)).toHaveLength(0);
    expect(params().get('section')).toBe('general');
  });

  it('asks once when Back leaves a dirty settings page', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=install&project=p1', reportsFixture());
    await vi.waitFor(() => expect(harness.root.querySelector('main#view h1')).not.toBeNull());
    subnavLink(harness, 'general').click();
    await vi.waitFor(() => expect(harness.root.querySelector('#cxa-app-name')).not.toBeNull());
    const name = harness.root.querySelector<HTMLInputElement>('#cxa-app-name')!;
    name.value = 'Renamed';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    await historyBack();
    await settle(3);
    expect(dialogs(harness)).toHaveLength(1);
    expect(params().get('section')).toBe('general');
  });
});

describe('app switcher and deletion seams', () => {
  function twoApps(): Fixture {
    const fixture = reportsFixture();
    fixture.projects = [
      { id: 'p1', name: 'Demo', created_at: '2026-01-01T00:00:00Z', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true },
      { id: 'p2', name: 'Garden', created_at: '2026-01-02T00:00:00Z', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true }
    ];
    return fixture;
  }

  it('sends manage apps to general', async () => {
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', twoApps());
    byId(harness, 'project-picker').click();
    await settle(2);
    byId(harness, 'picker-manage').click();
    await settle(4);
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('general');
    await vi.waitFor(() => expect(text(harness.root.querySelector('main#view h1'))).toBe('›general'));
  });

  it('lands on another app inbox after the open app is deleted on general', async () => {
    const fixture = twoApps();
    fixture.route = ({ method, url }) => {
      if (method === 'DELETE' && url.pathname === '/api/projects/p1') {
        fixture.projects = fixture.projects.filter((item) => item.id !== 'p1');
        return { status: 200, data: { ok: true } };
      }
      return undefined;
    };
    const harness = await bootConsole('?ui=console&view=settings&section=general&project=p1', fixture);
    await vi.waitFor(() => expect(harness.root.querySelector('.cxa-general-rows')).not.toBeNull());
    const remove = Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cxa-general-rows button')).find((node) => text(node) === 'delete app')!;
    remove.click();
    await settle(2);
    const typed = harness.root.querySelector<HTMLInputElement>('.mdl-input')!;
    typed.value = 'demo';
    typed.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(1);
    harness.root.querySelector<HTMLButtonElement>('.mdl-btn-danger')!.click();
    await settle(6);
    expect(harness.fixture.requests.some((request) => request.method === 'DELETE' && request.url === '/api/projects/p1')).toBe(true);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('project')).toBe('p2');
    expect(params().get('section')).toBeNull();
    await vi.waitFor(() => expect(text(harness.root.querySelector('main#view h1'))).toBe('›inbox'));
    expect(byId(harness, 'project-picker').getAttribute('aria-label')).toBe('App: Garden. Switch app');
  });
});

describe('toast and undo seams', () => {
  function patches(harness: Harness): Array<{ url: string; body: unknown }> {
    return harness.fixture.requests.filter((request) => request.method === 'PATCH' && request.url.endsWith('/status')).map((request) => ({ url: request.url, body: request.body }));
  }

  function toasts(harness: Harness): string[] {
    return Array.from(harness.root.querySelectorAll('#cx-toasts .toast')).map((node) => text(node.querySelector('.cx-toast-text')));
  }

  async function bootWithTriage(): Promise<Harness> {
    const fixture = reportsFixture();
    const gone = new Set<string>();
    fixture.route = ({ method, url }) => {
      const status = /^\/api\/submissions\/([^/]+)\/status$/.exec(url.pathname);
      if (method === 'PATCH' && status) {
        if (gone.has(status[1])) gone.delete(status[1]);
        else gone.add(status[1]);
        return { status: 200, data: { ok: true, issue: { revision: 9 } } };
      }
      return undefined;
    };
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', fixture);
    await vi.waitFor(() => expect(harness.root.querySelectorAll('.cxi-row')).toHaveLength(2));
    return harness;
  }

  async function bulkResolve(harness: Harness): Promise<void> {
    for (const row of Array.from(harness.root.querySelectorAll<HTMLInputElement>('.cxi-row input[type="checkbox"]'))) {
      row.checked = true;
      row.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await settle(2);
    press(window, 'r');
    await vi.waitFor(() => expect(toasts(harness)).toEqual(['resolved 2']));
  }

  it('undoes a bulk resolve on u, keeps another status toast queued behind it and ignores u afterwards', async () => {
    const harness = await bootWithTriage();
    await bulkResolve(harness);
    expect(patches(harness)).toHaveLength(2);

    byId(harness, 'global-search').click();
    const input = byId<HTMLInputElement>(harness, 'search-palette-input');
    input.value = 'connect';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
    option(Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')), 'copy agent connect line').click();
    await settle(3);
    expect(toasts(harness)).toEqual(['resolved 2']);

    press(window, 'u');
    await vi.waitFor(() => expect(patches(harness)).toHaveLength(4));
    await vi.waitFor(() => expect(toasts(harness)).toContain('copied the agent connect line'));
    expect(toasts(harness)).toEqual(['copied the agent connect line']);
    harness.root.querySelector<HTMLButtonElement>('#cx-toasts .cx-toast-dismiss')!.click();
    await vi.waitFor(() => expect(toasts(harness)).toEqual(['restored 2']));
    press(window, 'u');
    await settle(3);
    expect(patches(harness)).toHaveLength(4);
  });

  it('ignores u once the undo toast was dismissed', async () => {
    const harness = await bootWithTriage();
    await bulkResolve(harness);
    harness.root.querySelector<HTMLButtonElement>('#cx-toasts .cx-toast-dismiss')!.click();
    await settle(2);
    expect(toasts(harness)).toEqual([]);
    press(window, 'u');
    await settle(3);
    expect(patches(harness)).toHaveLength(2);
  });

  it('replaces a visible status toast with the undo toast at once', async () => {
    const harness = await bootWithTriage();
    byId(harness, 'global-search').click();
    const input = byId<HTMLInputElement>(harness, 'search-palette-input');
    input.value = 'connect';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
    option(Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')), 'copy agent connect line').click();
    await settle(3);
    expect(toasts(harness)).toEqual(['copied the agent connect line']);
    await bulkResolve(harness);
    expect(toasts(harness)).toEqual(['resolved 2']);
  });

  it('undoes r on a grouped issue open in the pane with the revision the resolve returned', async () => {
    window.innerWidth = 1280;
    const fixture = reportsFixture();
    fixture.route = ({ method, url, body }) => {
      if (method === 'PATCH' && url.pathname === '/api/submissions/r1/status') {
        const sent = body as { status: string; expectedRevision?: number };
        if (sent.status === 'resolved' && sent.expectedRevision === 3) return { status: 200, data: { issue: issueBody({ revision: 4, status: 'resolved' }) } };
        if (sent.status === 'new' && sent.expectedRevision === 4) return { status: 200, data: { issue: issueBody({ revision: 5, status: 'new' }) } };
        return { status: 409, data: { error: 'Issue changed. Refresh and retry.' } };
      }
      return undefined;
    };
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', fixture);
    await vi.waitFor(() => expect(harness.root.querySelectorAll('.cxi-row')).toHaveLength(2));
    harness.root.querySelector<HTMLAnchorElement>('.cxi-row a.cxi-link')!.click();
    await vi.waitFor(() => expect(harness.root.querySelector('aside.cx-pane [data-section="action"]')).not.toBeNull());
    press(window, 'r');
    await vi.waitFor(() => expect(toasts(harness)[0]).toMatch(/^resolved ISS-/));
    press(window, 'u');
    await vi.waitFor(() => expect(patches(harness).at(-1)).toEqual({ url: '/api/submissions/r1/status', body: { status: 'new', expectedRevision: 4 } }));
    await vi.waitFor(() => expect(toasts(harness)[0]).toMatch(/^reopened ISS-/));
  });
});

describe('classic toasts inside the console', () => {
  const dir = nodePath.dirname(nodeUrl.fileURLToPath(import.meta.url));

  function sources(): Map<string, string> {
    const found = new Map<string, string>();
    for (const name of nodeFs.readdirSync(dir)) {
      if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
      found.set(name, nodeFs.readFileSync(nodePath.join(dir, name), 'utf8'));
    }
    return found;
  }

  it('has no module that raises a classic toast', () => {
    const raisers = Array.from(sources().entries()).filter(([, body]) => /\b(showToast|presentToast)\b/.test(body)).map(([name]) => name);
    expect(raisers).toEqual([]);
  });

  it('queues the email-confirmed note from main.ts boot as a console toast and raises no classic toast', () => {
    const main = sources().get('main.ts') ?? '';
    expect(main).not.toMatch(/\b(showToast|presentToast)\b/);
    expect(main).toContain("if (takeEmailConfirmedMarker()) queueConsoleToast(`email confirmed · you're still signed in as ${session.email}`, 'done');");
  });

  it('shows the email-confirmed note from the address as one console toast, and no classic one', async () => {
    const harness = await bootConsole('?ui=console&emailConfirmed=1');
    const stack = Array.from(harness.root.querySelectorAll('#cx-toasts .toast')).map((node) => [text(node.querySelector('.cx-toast-glyph')), text(node.querySelector('.cx-toast-text'))]);
    expect(stack).toEqual([['✓', "email confirmed · you're still signed in as dev@example.com"]]);
    expect(harness.root.querySelectorAll('#toast-stack .toast')).toHaveLength(0);
    expect(params().has('emailConfirmed')).toBe(false);
    expect(sessionStorage.getItem('testosaurus.queuedToast')).toBeNull();
  });

  it('shows that note on the setup takeover of a person with no apps', async () => {
    const harness = await bootConsole('?ui=console&emailConfirmed=1', createFixture({ projects: [] }));
    expect(params().get('view')).toBe('setup');
    expect(text(harness.root.querySelector('#cx-toasts .cx-toast-text'))).toBe("email confirmed · you're still signed in as dev@example.com");
  });
});
