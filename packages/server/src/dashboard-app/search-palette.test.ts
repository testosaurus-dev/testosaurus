// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleAction, ConsoleGoTarget, PaletteHost, SearchPalette } from './search-palette';

type Palette = typeof import('./search-palette');
type State = typeof import('./state');
type Recent = typeof import('./search-palette-recent');
type Styles = typeof import('./search-palette-styles');

interface Reply {
  status?: number;
  body: unknown;
}

let palette: Palette;
let state: State;
let recent: Recent;
let styles: Styles;
let shadow: ShadowRoot;
let issueRequests: URL[];
let issueHandler: (url: URL) => Reply | Promise<Reply>;
let detailHandler: (id: string) => Reply;
let detailRequests: string[];
let calls: { openIssue: Array<[string, string | null]>; searchAll: string[]; authErrors: number; go: string[]; action: string[] };

const emptyList = { items: [], ids: [], total: 0, reportTotal: 0, page: 1, perPage: 5, stats: { total: 0, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } };
const base = { turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true };

function issue(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'r1', project: 'Checkout portal', category: 'bug', severity: 'high', title: 'Checkout button does nothing', raw_preview: 'dead button', url: null,
    has_screenshot: false, has_replay: false, status: 'new', raised_ref: null, created_at: '2026-10-01T00:00:00Z', console_issue: false,
    issue_id: 'i1', issue_revision: 1, report_count: 3, analysis_outdated: false, ...over
  };
}

function issueList(items: Array<Record<string, unknown>>, total = items.length): Reply {
  return { body: { ...emptyList, items, ids: items.map((item) => String(item.id)), total } };
}

function reply(status: number, data: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => data, text: async () => '' } as unknown as Response;
}

function installFetch(): void {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = new URL(url, 'http://localhost');
    if (parsed.pathname === '/api/issues') {
      issueRequests.push(parsed);
      return new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        Promise.resolve(issueHandler(parsed)).then((result) => resolve(reply(result.status ?? 200, result.body)), reject);
      });
    }
    const detail = /^\/api\/issues\/([^/]+)$/.exec(parsed.pathname);
    if (detail) {
      detailRequests.push(detail[1]);
      const result = detailHandler(detail[1]);
      return Promise.resolve(reply(result.status ?? 200, result.body));
    }
    return Promise.resolve(reply(200, {}));
  }) as typeof fetch;
}

function goTarget(id: string, label: string, context: string, keywords: string[]): ConsoleGoTarget {
  return { id, label, context, keywords, run: () => { calls.go.push(id); } };
}

function actionItem(id: string, label: string, keywords: string[], hint?: string): ConsoleAction {
  return { id, label, keywords, hint, run: () => { calls.action.push(id); } };
}

function goTargets(): ConsoleGoTarget[] {
  return [
    goTarget('inbox', 'Inbox', 'Reports', ['issues', 'feedback', 'triage']),
    goTarget('integrations', 'Integrations', 'Settings', ['connections', 'github', 'linear']),
    goTarget('agent-access', 'Agent access', 'Settings', ['management', 'keys', 'tokens', 'api', 'key', 'mcp']),
    goTarget('settings', 'Settings', 'Workspace', ['workspace', 'general']),
    goTarget('billing', 'Billing & usage', 'Settings', ['billing', 'plan', 'usage', 'invoice'])
  ];
}

function actions(): ConsoleAction[] {
  return [
    actionItem('copy-connect', 'copy agent connect line', ['copy', 'agent', 'connect', 'line']),
    actionItem('export', 'export reports', ['export', 'csv'], 'csv'),
    actionItem('theme', 'switch theme', ['theme', 'dark', 'light']),
    actionItem('new-app', 'new app', ['create', 'app']),
    actionItem('log-out', 'log out', ['sign', 'out'])
  ];
}

let suggested: string[];
let currentTargets: () => ConsoleGoTarget[];

function makeHost(): PaletteHost {
  return {
    goTargets: () => currentTargets(),
    actions: () => actions(),
    suggestedIds: () => suggested,
    openIssue: (id, projectId) => { calls.openIssue.push([id, projectId]); },
    searchAllText: (query) => { calls.searchAll.push(query); },
    recentKey: recentKey(),
    onAuthError: () => { calls.authErrors += 1; }
  };
}

function recentKey(): string {
  return recent.recentKeyFor('u1');
}

function mountOpener(rect?: Partial<DOMRect>): HTMLButtonElement {
  const trigger = palette.buildConsoleSearchTrigger();
  if (rect) trigger.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, height: 34, width: 0, x: 0, y: 0, toJSON: () => ({}), ...rect }) as DOMRect;
  shadow.append(trigger);
  return trigger;
}

function openPalette(rect?: Partial<DOMRect>): { api: SearchPalette; trigger: HTMLButtonElement } {
  const api = palette.createSearchPalette(makeHost());
  const trigger = mountOpener(rect);
  trigger.focus();
  expect(api.open(trigger)).toBe(true);
  return { api, trigger };
}

function setViewport(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
}

function input(): HTMLInputElement {
  return shadow.getElementById('search-palette-input') as HTMLInputElement;
}

function listbox(): HTMLElement {
  return shadow.getElementById('search-palette-list') as HTMLElement;
}

function panel(): HTMLElement {
  return shadow.querySelector('.cx-palette-panel') as HTMLElement;
}

function closeButton(): HTMLElement {
  return shadow.querySelector('.cx-palette-close') as HTMLElement;
}

function type(value: string): void {
  const field = input();
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function press(target: EventTarget, init: KeyboardEventInit & { key: string }): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function options(): HTMLElement[] {
  return Array.from(shadow.querySelectorAll<HTMLElement>('#search-palette [role="option"]'));
}

function optionLabel(option: HTMLElement): string {
  return option.querySelector('.cx-palette-label, .cx-palette-title')?.textContent ?? '';
}

function labels(): string[] {
  return options().map(optionLabel);
}

function eyebrows(): string[] {
  return Array.from(shadow.querySelectorAll('#search-palette .cx-palette-eyebrow')).map((node) => node.textContent ?? '');
}

function groupLabels(group: string): string[] {
  const heading = shadow.getElementById(`search-heading-${group}`);
  const items = heading?.parentElement?.querySelector('[role="group"]');
  return Array.from(items?.querySelectorAll<HTMLElement>('[role="option"]') ?? []).map(optionLabel);
}

function selectedIndex(): number {
  return options().findIndex((option) => option.getAttribute('aria-selected') === 'true');
}

function statusText(): string {
  return shadow.querySelector('#search-palette [role="status"]')?.textContent ?? '';
}

async function typeAndSettle(value: string): Promise<void> {
  type(value);
  await vi.advanceTimersByTimeAsync(260);
}

beforeEach(async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  localStorage.clear();
  calls = { openIssue: [], searchAll: [], authErrors: 0, go: [], action: [] };
  issueRequests = [];
  detailRequests = [];
  issueHandler = () => issueList([]);
  detailHandler = () => ({ body: { issue: { projectId: 'p-detail' } } });
  suggested = ['inbox', 'export', 'unknown-id', 'billing'];
  currentTargets = goTargets;
  Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64', configurable: true });
  setViewport(1440);
  installFetch();
  vi.resetModules();
  palette = await import('./search-palette');
  state = await import('./state');
  recent = await import('./search-palette-recent');
  styles = await import('./search-palette-styles');
  shadow = state.shadow;
  state.setProjectsCache([
    { ...base, id: 'p1', name: 'Checkout portal', created_at: '2026-01-01T00:00:00Z' },
    { ...base, id: 'p2', name: 'Twin', created_at: '2026-01-02T00:00:00Z' },
    { ...base, id: 'p3', name: 'Twin', created_at: '2026-01-03T00:00:00Z' }
  ]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('console search trigger', () => {
  it('is a button whose accessible name is its visible text', () => {
    const trigger = palette.buildConsoleSearchTrigger();
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.id).toBe('global-search');
    expect(trigger.getAttribute('type')).toBe('button');
    expect(trigger.hasAttribute('aria-label')).toBe(false);
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.classList.contains('cx-search-trigger')).toBe(true);
    expect(trigger.classList.contains('search-trigger')).toBe(false);
    expect(trigger.querySelector('.cx-search-text')?.textContent).toBe('search issues or run a command');
    expect(Array.from(trigger.childNodes).filter((node) => !(node instanceof HTMLElement) || node.getAttribute('aria-hidden') !== 'true').map((node) => node.textContent).join('')).toBe('search issues or run a command');
  });

  it('shows prompt, text, keys and icon in order with the platform shortcut', () => {
    const trigger = palette.buildConsoleSearchTrigger();
    expect(Array.from(trigger.children).map((child) => child.className)).toEqual(['cx-search-prompt', 'cx-search-text', 'cx-search-keys', 'cx-search-icon']);
    expect(trigger.querySelector('.cx-search-prompt')?.textContent).toBe('›');
    expect(trigger.querySelector('.cx-search-prompt')?.getAttribute('aria-hidden')).toBe('true');
    expect(trigger.querySelector('.cx-search-keys')?.getAttribute('aria-hidden')).toBe('true');
    expect(Array.from(trigger.querySelectorAll('.cx-search-keys kbd')).map((key) => key.textContent)).toEqual(['ctrl', 'K']);
    expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Control+K');
    expect(trigger.title).toBe('ctrl K');
    const svg = trigger.querySelector('.cx-search-icon svg');
    expect(svg?.getAttribute('width')).toBe('16');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
  });

  it('uses the command key on Apple platforms', () => {
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
    const trigger = palette.buildConsoleSearchTrigger();
    expect(Array.from(trigger.querySelectorAll('.cx-search-keys kbd')).map((key) => key.textContent)).toEqual(['⌘', 'K']);
    expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Meta+K');
    expect(trigger.title).toBe('⌘ K');
  });

  it('keeps the text in the page as the name when it is an icon', () => {
    const rule = styles.consolePaletteStyles.match(/\.is-icon \.cx-search-text\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('clip-path');
    expect(rule).not.toContain('display: none');
    expect(rule).toContain('position: absolute');
    const hidden = styles.consolePaletteStyles.match(/\.is-icon \.cx-search-prompt[^{]*\{([^}]*)\}/)?.[1] ?? '';
    expect(hidden).toContain('display: none');
  });

  it('keeps the legacy sheet byte for byte apart from the new export', () => {
    expect(styles.searchPaletteStyles).not.toContain('cx-palette');
    expect(styles.consolePaletteStyles).not.toMatch(/backdrop-filter|var\(--signal-|#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe('console palette anchoring', () => {
  it('sits 8px under the opener, centred on it', () => {
    openPalette({ left: 700, width: 480, bottom: 41 });
    expect(panel().style.top).toBe('49px');
    expect(panel().style.left).toBe('620px');
    expect(panel().hasAttribute('data-anchored')).toBe(true);
  });

  it('clamps to the right edge and the left margin', () => {
    openPalette({ left: 1300, width: 480, bottom: 41 });
    expect(panel().style.left).toBe(`${1440 - 16 - 640}px`);
    shadow.getElementById('search-palette')?.remove();
    const second = palette.createSearchPalette(makeHost());
    const trigger = mountOpener({ left: 0, width: 100, bottom: 41 });
    second.open(trigger);
    expect(panel().style.left).toBe('16px');
  });

  it('follows the opener when the window resizes and stops after close', () => {
    const { api, trigger } = openPalette({ left: 700, width: 480, bottom: 41 });
    trigger.getBoundingClientRect = () => ({ left: 500, width: 480, bottom: 60, height: 34 }) as DOMRect;
    window.dispatchEvent(new Event('resize'));
    expect(panel().style.top).toBe('68px');
    expect(panel().style.left).toBe('420px');
    const removed = vi.spyOn(window, 'removeEventListener');
    api.close();
    expect(removed).toHaveBeenCalledWith('resize', expect.any(Function));
  });

  it('falls back to the CSS default on a phone or without an opener', () => {
    setViewport(390);
    openPalette({ left: 100, width: 200, bottom: 41 });
    expect(panel().style.top).toBe('');
    expect(panel().style.left).toBe('');
    expect(panel().hasAttribute('data-anchored')).toBe(false);
  });

  it('falls back when there is no opener or the opener is hidden', () => {
    const api = palette.createSearchPalette(makeHost());
    expect(api.open(null)).toBe(true);
    expect(panel().style.top).toBe('');
    expect(panel().hasAttribute('data-anchored')).toBe(false);
    api.close();
    const hidden = mountOpener({ left: 0, width: 0, bottom: 0 });
    api.open(hidden);
    expect(panel().style.left).toBe('');
    expect(panel().hasAttribute('data-anchored')).toBe(false);
  });

  it('drops the anchor when a resize makes the window a phone', () => {
    openPalette({ left: 700, width: 480, bottom: 41 });
    expect(panel().hasAttribute('data-anchored')).toBe(true);
    setViewport(500);
    window.dispatchEvent(new Event('resize'));
    expect(panel().hasAttribute('data-anchored')).toBe(false);
    expect(panel().style.top).toBe('');
  });
});

describe('console palette dialog', () => {
  it('renders the named dialog, focuses the combobox and uses no legacy classes', () => {
    openPalette();
    const dialog = shadow.getElementById('search-palette') as HTMLElement;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Search and commands');
    expect(dialog.className).toBe('cx-palette');
    expect(shadow.activeElement).toBe(input());
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-label')).toBe('search issues, pages and actions');
    expect(input().getAttribute('placeholder')).toBe('search issues, pages and actions');
    expect(input().getAttribute('aria-controls')).toBe('search-palette-list');
    expect(input().getAttribute('aria-autocomplete')).toBe('list');
    expect(listbox().getAttribute('role')).toBe('listbox');
    expect(listbox().getAttribute('aria-label')).toBe('Results');
    expect(listbox().getAttribute('tabindex')).toBe('0');
    expect(closeButton().getAttribute('aria-label')).toBe('Close search');
    expect(closeButton().querySelector('kbd')?.textContent).toBe('esc');
    expect(dialog.querySelector('.search-palette, .palette-panel, .palette-input, .palette-option')).toBeNull();
    expect(dialog.querySelector('[role="status"][aria-live="polite"].sr-only')).not.toBeNull();
  });

  it('carries a close mark next to the esc key cap for touch, and tags the enter hint so touch can hide it', () => {
    openPalette();
    const mark = closeButton().querySelector('.cx-palette-close-touch')!;
    expect(mark.textContent).toBe('×');
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    const hints = Array.from(shadow.querySelectorAll('.cx-palette-hint'));
    const enter = hints.filter((hint) => hint.classList.contains('cx-palette-enter'));
    expect(enter.length).toBeGreaterThan(0);
    expect(enter.every((hint) => hint.textContent === '' || hint.textContent === '⏎')).toBe(true);
    expect(hints.filter((hint) => !hint.classList.contains('cx-palette-enter')).every((hint) => hint.textContent !== '⏎')).toBe(true);
  });

  it('refuses to open over another modal or itself', () => {
    const api = palette.createSearchPalette(makeHost());
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    shadow.append(modal);
    expect(api.canOpen()).toBe(false);
    expect(api.open(null)).toBe(false);
    modal.remove();
    expect(api.open(null)).toBe(true);
    expect(api.isOpen()).toBe(true);
    expect(api.canOpen()).toBe(false);
    api.close();
    expect(api.isOpen()).toBe(false);
    expect(shadow.getElementById('search-palette')).toBeNull();
  });
});

describe('console palette empty query', () => {
  it('shows recent then suggested, skipping pages that are gone', () => {
    recent.recordRecent({ kind: 'page', key: 'ghost', label: 'Ghost', context: 'Gone' }, undefined, recentKey());
    recent.recordRecent({ kind: 'page', key: 'settings', label: 'Settings', context: 'Workspace' }, undefined, recentKey());
    recent.recordRecent({ kind: 'issue', id: 'r9', projectId: 'p1', title: 'Login fails', severity: 'critical' }, undefined, recentKey());
    openPalette();
    expect(eyebrows()).toEqual(['recent', 'suggested']);
    expect(groupLabels('recent')).toEqual(['Login fails', 'Settings']);
    expect(groupLabels('suggested')).toEqual(['Inbox', 'export reports', 'Billing & usage']);
    const issueRow = options()[0];
    expect(issueRow.querySelector('.ui-sev-critical')).not.toBeNull();
    expect(issueRow.querySelector('.cx-palette-hint')?.textContent).toBe('Checkout portal');
    expect(statusText()).toBe('5 matches');
  });

  it('does not suggest a page that already sits under recent and fills the slot with the next candidate', () => {
    recent.recordRecent({ kind: 'page', key: 'inbox', label: 'Inbox', context: 'Reports' }, undefined, recentKey());
    recent.recordRecent({ kind: 'page', key: 'billing', label: 'Billing & usage', context: 'Settings' }, undefined, recentKey());
    suggested = ['inbox', 'billing', 'integrations', 'agent-access', 'settings'];
    openPalette();
    expect(groupLabels('recent')).toEqual(['Billing & usage', 'Inbox']);
    expect(groupLabels('suggested')).toEqual(['Integrations', 'Agent access', 'Settings']);
  });

  it('suggests at most four rows', () => {
    suggested = ['inbox', 'integrations', 'agent-access', 'settings', 'billing', 'export'];
    openPalette();
    expect(groupLabels('suggested')).toEqual(['Inbox', 'Integrations', 'Agent access', 'Settings']);
  });

  it('leaves the recent group out when nothing was opened', () => {
    openPalette();
    expect(eyebrows()).toEqual(['suggested']);
    expect(groupLabels('suggested')).toEqual(['Inbox', 'export reports', 'Billing & usage']);
  });

  it('shows the enter hint only on the active go to row', () => {
    openPalette();
    const hints = options().map((option) => option.querySelector('.cx-palette-hint')?.textContent);
    expect(hints).toEqual(['⏎', 'csv', '']);
    press(input(), { key: 'ArrowDown' });
    expect(options().map((option) => option.querySelector('.cx-palette-hint')?.textContent)).toEqual(['', 'csv', '']);
  });

  it('follows suggestedIds order, with go to targets looked up before actions', () => {
    suggested = ['theme', 'billing', 'inbox'];
    openPalette();
    expect(labels()).toEqual(['switch theme', 'Billing & usage', 'Inbox']);
  });
});

describe('console palette matching', () => {
  async function findIn(targets: ConsoleGoTarget[], query: string): Promise<string[]> {
    currentTargets = () => targets;
    const { api } = openPalette();
    await typeAndSettle(query);
    const found = groupLabels('go-to');
    api.close();
    return found;
  }
  const find = (query: string): Promise<string[]> => findIn(goTargets(), query);
  const bare = (label: string, keywords: string[], context = ''): ConsoleGoTarget => goTarget(label, label, context, keywords);

  it.each([
    ['billing', 'Billing & usage'],
    ['invoice', 'Billing & usage'],
    ['plan', 'Billing & usage'],
    ['connections', 'Integrations'],
    ['management keys', 'Agent access'],
    ['tokens', 'Agent access'],
    ['api key', 'Agent access'],
    ['mcp', 'Agent access'],
    ['workspace', 'Settings']
  ])('finds %s', async (query, label) => {
    expect(await find(query)).toContain(label);
  });

  it('lists the billing target under go to for the query billing', async () => {
    openPalette();
    await typeAndSettle('billing');
    expect(groupLabels('go-to')).toEqual(['Billing & usage']);
  });

  it('requires every word to match', async () => {
    expect(await find('billing zzzz')).toEqual([]);
    expect(await find('api billing')).toEqual([]);
    expect(await find('')).toEqual([]);
  });

  it('scores label start over word start over contains over keyword over context', async () => {
    const targets = [
      bare('xxcontainsetting', []),
      bare('Keyword only', ['setting']),
      bare('A setting word', []),
      bare('Setting first', []),
      bare('Other', [], 'a setting here')
    ];
    expect(await findIn(targets, 'setting')).toEqual([
      'Setting first', 'A setting word', 'xxcontainsetting', 'Keyword only', 'Other'
    ]);
  });

  it('keeps the original order for equal scores and sums the words', async () => {
    const targets = [bare('Alpha one', []), bare('Alpha two', []), bare('Alpha one two', [])];
    expect(await findIn(targets, 'alpha')).toEqual(['Alpha one', 'Alpha two', 'Alpha one two']);
    expect(await findIn(targets, 'alpha two')).toEqual(['Alpha two', 'Alpha one two']);
  });

  it('splits on punctuation and ignores case', async () => {
    expect(await find('BILLING,  usage!')).toEqual(['Billing & usage']);
  });
});

describe('console palette issue search', () => {
  it('orders groups issues, go to, actions', async () => {
    issueHandler = () => issueList([issue()]);
    openPalette();
    await typeAndSettle('rep');
    expect(eyebrows()).toEqual(['issues', 'go to', 'actions']);
    expect(groupLabels('go-to')).toEqual(['Inbox']);
    expect(groupLabels('actions')).toEqual(['export reports']);
  });

  it('searches after the debounce, aborts stale requests and skips one character', async () => {
    issueHandler = () => issueList([issue()]);
    openPalette();
    type('b');
    await vi.advanceTimersByTimeAsync(400);
    expect(issueRequests).toHaveLength(0);
    expect(shadow.querySelector('.cx-palette-note')).toBeNull();
    type('bu');
    await vi.advanceTimersByTimeAsync(199);
    expect(issueRequests).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(issueRequests).toHaveLength(1);
    expect(issueRequests[0].searchParams.get('q')).toBe('bu');
    expect(issueRequests[0].searchParams.get('perPage')).toBe('5');
  });

  it('renders the issue row with meter, title and app name', async () => {
    issueHandler = () => issueList([issue(), issue({ id: 'r2', severity: null, title: null, raw_preview: '', project: 'Twin' })]);
    openPalette();
    await typeAndSettle('check');
    const [first, second] = groupLabels('issues');
    expect(first).toBe('Checkout button does nothing');
    expect(second).toBe('Feedback awaiting analysis');
    const row = options()[0];
    expect(row.querySelector('.ui-sev-high')).not.toBeNull();
    expect(row.querySelector('.cx-palette-title')).not.toBeNull();
    expect(row.querySelector('.cx-palette-hint')?.textContent).toBe('Checkout portal');
    expect(options()[1].querySelector('.ui-sev')).toBeNull();
  });

  it('falls back to the raw preview when the title is missing', async () => {
    issueHandler = () => issueList([issue({ title: null, raw_preview: 'dead button' })]);
    openPalette();
    await typeAndSettle('check');
    expect(groupLabels('issues')).toEqual(['dead button']);
  });

  it('adds show all when the total is above five and runs the full text search', async () => {
    issueHandler = () => issueList([issue(), issue({ id: 'r2' })], 12);
    openPalette();
    await typeAndSettle('check');
    expect(groupLabels('issues').at(-1)).toBe('show all 12 matches in the inbox');
    options().at(-1)?.click();
    expect(calls.searchAll).toEqual(['check']);
    expect(shadow.getElementById('search-palette')).toBeNull();
  });

  it('shows no show all row for exactly five matches', async () => {
    issueHandler = () => issueList([1, 2, 3, 4, 5].map((n) => issue({ id: `r${n}` })), 5);
    openPalette();
    await typeAndSettle('check');
    expect(groupLabels('issues')).toHaveLength(5);
  });

  it('shows a loading note that is not a match, then replaces it', async () => {
    let release: (reply: Reply) => void = () => {};
    issueHandler = () => new Promise<Reply>((resolve) => { release = resolve; });
    openPalette();
    type('zz');
    await vi.advanceTimersByTimeAsync(220);
    expect(shadow.querySelector('.cx-palette-note')?.textContent).toBe('searching…');
    expect(statusText()).toBe('searching…');
    expect(shadow.querySelector('.cx-palette-empty')).toBeNull();
    release(issueList([issue()]));
    await vi.advanceTimersByTimeAsync(1);
    expect(shadow.querySelector('.cx-palette-note')).toBeNull();
    expect(statusText()).toBe('1 match');
  });

  it('shows the error note without counting it', async () => {
    issueHandler = () => ({ status: 500, body: { error: 'boom' } });
    openPalette();
    await typeAndSettle('bill');
    expect(shadow.querySelector('.cx-palette-note')?.textContent).toBe('Couldn\'t search reports. Try again in a moment.');
    expect(statusText()).toBe('1 match');
    expect(eyebrows()).toEqual(['issues', 'go to']);
  });

  it('closes and reports an expired session', async () => {
    issueHandler = () => ({ status: 401, body: {} });
    const { api } = openPalette();
    await typeAndSettle('bill');
    expect(api.isOpen()).toBe(false);
    expect(calls.authErrors).toBe(1);
  });
});

describe('console palette no matches', () => {
  it('says so, offers one fallback row and counts zero matches', async () => {
    openPalette();
    await typeAndSettle('zzzz');
    expect(shadow.querySelector('.cx-palette-empty')?.textContent).toBe('No issues, pages or actions match “zzzz”.');
    const rows = options();
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('› search all report text for “zzzz”');
    expect(rows[0].querySelector('.cx-palette-hint')?.textContent).toBe('⏎');
    expect(statusText()).toBe('0 matches');
  });

  it('waits for the remote search before declaring no matches', async () => {
    issueHandler = () => new Promise<Reply>(() => {});
    openPalette();
    type('zzzz');
    await vi.advanceTimersByTimeAsync(220);
    expect(shadow.querySelector('.cx-palette-empty')).toBeNull();
    expect(options()).toHaveLength(0);
  });

  it('declares no matches straight away for one unmatched character', () => {
    openPalette();
    type('q');
    expect(shadow.querySelector('.cx-palette-empty')?.textContent).toBe('No issues, pages or actions match “q”.');
  });

  it('runs the full text search on Enter', async () => {
    openPalette();
    await typeAndSettle('zzzz');
    press(input(), { key: 'Enter' });
    expect(calls.searchAll).toEqual(['zzzz']);
    expect(shadow.getElementById('search-palette')).toBeNull();
  });

  it('does not show the fallback when there are matches', async () => {
    openPalette();
    await typeAndSettle('billing');
    expect(shadow.querySelector('.cx-palette-empty')).toBeNull();
  });
});

describe('console palette status', () => {
  it('says 1 match and n matches', async () => {
    openPalette();
    await typeAndSettle('billing');
    expect(statusText()).toBe('1 match');
    await typeAndSettle('set');
    expect(statusText()).toBe('4 matches');
  });
});

describe('console palette keys', () => {
  it('moves with the arrows from the input and wraps', () => {
    openPalette();
    expect(selectedIndex()).toBe(0);
    expect(input().getAttribute('aria-activedescendant')).toBe('search-option-0');
    press(input(), { key: 'ArrowUp' });
    expect(selectedIndex()).toBe(2);
    expect(input().getAttribute('aria-activedescendant')).toBe('search-option-2');
    press(input(), { key: 'ArrowDown' });
    expect(selectedIndex()).toBe(0);
    press(input(), { key: 'ArrowDown' });
    expect(selectedIndex()).toBe(1);
  });

  it('ignores keys while composing', () => {
    openPalette();
    press(input(), { key: 'ArrowDown', isComposing: true });
    expect(selectedIndex()).toBe(0);
    press(input(), { key: 'Enter', isComposing: true });
    expect(calls.go).toEqual([]);
  });

  it('cycles Tab through input, listbox and close button', () => {
    openPalette();
    const tab = (shift = false): KeyboardEvent => press(shadow.activeElement as HTMLElement, { key: 'Tab', shiftKey: shift });
    expect(tab().defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(listbox());
    expect(listbox().getAttribute('aria-activedescendant')).toBe('search-option-0');
    tab();
    expect(shadow.activeElement).toBe(closeButton());
    tab();
    expect(shadow.activeElement).toBe(input());
    tab(true);
    expect(shadow.activeElement).toBe(closeButton());
    tab(true);
    expect(shadow.activeElement).toBe(listbox());
  });

  it('moves, jumps and runs from the listbox', () => {
    openPalette();
    listbox().focus();
    press(listbox(), { key: 'ArrowDown' });
    expect(selectedIndex()).toBe(1);
    expect(listbox().getAttribute('aria-activedescendant')).toBe('search-option-1');
    press(listbox(), { key: 'End' });
    expect(selectedIndex()).toBe(2);
    press(listbox(), { key: 'ArrowDown' });
    expect(selectedIndex()).toBe(0);
    press(listbox(), { key: 'ArrowUp' });
    expect(selectedIndex()).toBe(2);
    press(listbox(), { key: 'Home' });
    expect(selectedIndex()).toBe(0);
    press(listbox(), { key: 'ArrowDown' });
    press(listbox(), { key: 'Enter' });
    expect(calls.action).toEqual(['export']);
  });

  it('drops aria-activedescendant from the listbox when focus leaves it', () => {
    openPalette();
    listbox().focus();
    expect(listbox().hasAttribute('aria-activedescendant')).toBe(true);
    input().focus();
    expect(listbox().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('closes on Escape from the input, the listbox and the close button and returns focus to the trigger', () => {
    const { api, trigger } = openPalette();
    for (const target of [input(), listbox(), closeButton()]) {
      if (!api.isOpen()) api.open(trigger);
      const event = press(target, { key: 'Escape' });
      expect(event.defaultPrevented).toBe(true);
      expect(api.isOpen()).toBe(false);
      expect(shadow.activeElement).toBe(trigger);
    }
  });

  it('closes from the close button', () => {
    const { api, trigger } = openPalette();
    closeButton().click();
    expect(api.isOpen()).toBe(false);
    expect(shadow.activeElement).toBe(trigger);
  });

  it('highlights on hover and keeps focus in the input on mousedown', () => {
    openPalette();
    options()[2].dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(selectedIndex()).toBe(2);
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    options()[1].dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(input());
  });
});

describe('console palette activation', () => {
  it('closes, focuses the opener, runs a go to row and records the page', () => {
    const { api, trigger } = openPalette();
    let focusAtRun: Element | null = null;
    currentTargets = () => goTargets().map((target) => (target.id === 'inbox' ? { ...target, run: () => { focusAtRun = shadow.activeElement; calls.go.push('inbox'); } } : target));
    api.close();
    api.open(trigger);
    press(input(), { key: 'Enter' });
    expect(calls.go).toEqual(['inbox']);
    expect(focusAtRun).toBe(trigger);
    expect(api.isOpen()).toBe(false);
    expect(recent.readRecent(undefined, recentKey())).toEqual([{ kind: 'page', key: 'inbox', label: 'Inbox', context: 'Reports' }]);
  });

  it('runs an action without recording it', async () => {
    openPalette();
    await typeAndSettle('theme');
    options()[0].click();
    expect(calls.action).toEqual(['theme']);
    expect(recent.readRecent(undefined, recentKey())).toEqual([]);
  });

  it('opens an issue in the app resolved by its unique name and records it', async () => {
    issueHandler = () => issueList([issue()]);
    openPalette();
    await typeAndSettle('check');
    options()[0].click();
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.openIssue).toEqual([['r1', 'p1']]);
    expect(detailRequests).toEqual([]);
    expect(recent.readRecent(undefined, recentKey())).toEqual([{ kind: 'issue', id: 'r1', projectId: 'p1', title: 'Checkout button does nothing', severity: 'high' }]);
  });

  it('asks the server for the app when the name is ambiguous', async () => {
    issueHandler = () => issueList([issue({ id: 'r7', project: 'Twin', issue_id: 'i7' })]);
    openPalette();
    await typeAndSettle('check');
    options()[0].click();
    await vi.advanceTimersByTimeAsync(1);
    expect(detailRequests).toEqual(['i7']);
    expect(calls.openIssue).toEqual([['r7', 'p-detail']]);
  });

  it('opens without an app when the lookup fails', async () => {
    issueHandler = () => issueList([issue({ id: 'r7', project: 'Twin', issue_id: 'i7' })]);
    detailHandler = () => ({ status: 500, body: { error: 'x' } });
    openPalette();
    await typeAndSettle('check');
    options()[0].click();
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.openIssue).toEqual([['r7', null]]);
  });

  it('reports an expired session during the lookup instead of opening', async () => {
    issueHandler = () => issueList([issue({ id: 'r7', project: 'Twin', issue_id: 'i7' })]);
    detailHandler = () => ({ status: 401, body: {} });
    openPalette();
    await typeAndSettle('check');
    options()[0].click();
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.authErrors).toBe(1);
    expect(calls.openIssue).toEqual([]);
  });

  it('reopens a recent issue and moves it to the front', () => {
    recent.recordRecent({ kind: 'issue', id: 'r9', projectId: 'p1', title: 'Login fails', severity: 'critical' }, undefined, recentKey());
    recent.recordRecent({ kind: 'page', key: 'settings', label: 'Settings', context: 'Workspace' }, undefined, recentKey());
    openPalette();
    options()[1].click();
    expect(calls.openIssue).toEqual([['r9', 'p1']]);
    expect((recent.readRecent(undefined, recentKey())[0] as { id: string }).id).toBe('r9');
  });
});

describe('console palette highlight', () => {
  const scrolled: Element[] = [];
  const realScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');

  beforeEach(() => {
    scrolled.length = 0;
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value(this: Element) { scrolled.push(this); } });
  });

  afterEach(() => {
    if (realScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', realScroll);
    else delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('puts the best server match under the highlight when results land quickly', async () => {
    issueHandler = () => issueList([issue({ id: 'r2', title: 'Report page broken' })]);
    openPalette();
    await typeAndSettle('rep');
    expect(selectedIndex()).toBe(0);
    expect(labels()[0]).toBe('Report page broken');
  });

  it('keeps the row the user moved to and scrolls it back into view when results push it down', async () => {
    let finish: (reply: Reply) => void = () => {};
    issueHandler = () => new Promise<Reply>((resolve) => { finish = resolve; });
    openPalette();
    await typeAndSettle('rep');
    press(input(), { key: 'ArrowDown' });
    const moved = labels()[selectedIndex()];
    expect(moved).toBe('export reports');
    scrolled.length = 0;
    finish(issueList([issue({ id: 'r2', title: 'Report page broken' })]));
    await vi.advanceTimersByTimeAsync(1);
    expect(labels()[0]).toBe('Report page broken');
    const now = options()[selectedIndex()];
    expect(optionLabel(now)).toBe(moved);
    expect(scrolled).toContain(now);
    press(input(), { key: 'Enter' });
    expect(calls.action).toEqual(['export']);
    expect(calls.openIssue).toEqual([]);
  });

  it('keeps the row the pointer moved to when results land', async () => {
    let finish: (reply: Reply) => void = () => {};
    issueHandler = () => new Promise<Reply>((resolve) => { finish = resolve; });
    openPalette();
    await typeAndSettle('rep');
    options()[1].dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(optionLabel(options()[selectedIndex()])).toBe('export reports');
    finish(issueList([issue({ id: 'r2', title: 'Report page broken' })]));
    await vi.advanceTimersByTimeAsync(1);
    expect(optionLabel(options()[selectedIndex()])).toBe('export reports');
  });

  it('starts from the top again when the text changes', async () => {
    openPalette();
    await typeAndSettle('rep');
    press(input(), { key: 'ArrowDown' });
    expect(selectedIndex()).toBe(1);
    type('repo');
    expect(selectedIndex()).toBe(0);
  });

  it('starts from the top again when the moved row no longer matches', async () => {
    openPalette();
    await typeAndSettle('rep');
    press(input(), { key: 'ArrowDown' });
    expect(selectedIndex()).toBe(1);
    await typeAndSettle('inbox');
    expect(selectedIndex()).toBe(0);
  });
});

describe('console palette accessibility tree', () => {
  it('announces a search once, through the one live region', async () => {
    issueHandler = () => new Promise<Reply>(() => {});
    openPalette();
    await typeAndSettle('checkout');
    const dialog = shadow.getElementById('search-palette') as HTMLElement;
    const live = dialog.querySelectorAll('[role="status"]');
    expect(live).toHaveLength(1);
    expect(live[0].textContent).toBe('searching…');
    expect(live[0].getAttribute('aria-live')).toBe('polite');
    expect(listbox().querySelector('[role="status"]')).toBeNull();
    expect(dialog.querySelector('.cx-palette-note')?.textContent).toBe('searching…');
  });

  it('keeps one live region after a failed search and counts the matches in it', async () => {
    issueHandler = () => ({ status: 500, body: { error: 'database down' } });
    openPalette();
    await typeAndSettle('bill');
    const dialog = shadow.getElementById('search-palette') as HTMLElement;
    expect(dialog.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(dialog.querySelector('.cx-palette-note.error')?.textContent).toBe('Couldn\'t search reports. Try again in a moment.');
    expect(statusText()).toBe('1 match');
    expect(listbox().querySelector('[role="status"]')).toBeNull();
  });

  it('drops the note and lists the issue rows once the search has results', async () => {
    issueHandler = () => issueList([issue()]);
    openPalette();
    await typeAndSettle('checkout');
    const dialog = shadow.getElementById('search-palette') as HTMLElement;
    expect(dialog.querySelector('.cx-palette-note')).toBeNull();
    expect(listbox().querySelector('[role="option"]')?.textContent).toContain('Checkout button does nothing');
    expect(listbox().querySelector('[role="status"]')).toBeNull();
    expect(dialog.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('gives every group of options a name and leaves no group empty', async () => {
    issueHandler = () => issueList([issue()]);
    openPalette();
    await typeAndSettle('rep');
    const roles = Array.from(listbox().querySelectorAll('[role]')).map((node) => node.getAttribute('role'));
    expect(roles.every((role) => role === 'group' || role === 'option' || role === 'presentation')).toBe(true);
    for (const group of Array.from(listbox().querySelectorAll('[role="group"]'))) {
      expect(group.hasAttribute('aria-labelledby') || group.hasAttribute('aria-label')).toBe(true);
      expect(group.querySelector('[role="option"]')).not.toBeNull();
    }
  });
});

describe('console palette outside click', () => {
  it('closes on a click outside the panel and not on a click inside', () => {
    const { api } = openPalette();
    panel().click();
    input().click();
    expect(api.isOpen()).toBe(true);
    (shadow.getElementById('search-palette') as HTMLElement).click();
    expect(api.isOpen()).toBe(false);
  });
});

describe('revealWhenRendered', () => {
  let view: HTMLElement;
  const scrolled: Element[] = [];
  const realScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');

  beforeEach(() => {
    scrolled.length = 0;
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value(this: Element) { scrolled.push(this); } });
    view = document.createElement('div');
    view.id = 'view';
    view.setAttribute('tabindex', '-1');
    shadow.append(view);
  });

  afterEach(() => {
    palette.revealWhenRendered(null);
    if (realScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', realScroll);
    else delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  async function rendered(): Promise<void> {
    await new Promise<void>((resolve) => { setTimeout(resolve, 20); });
  }

  function heading(text: string, tag = 'h3'): HTMLElement {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  it('focuses the first heading of the list that renders', () => {
    const first = heading('Beta billing');
    view.append(heading('Other'), heading('Purchases unavailable'), first);
    palette.revealWhenRendered({ heading: ['Prepaid balance', 'Beta billing', 'Purchases unavailable'] });
    expect(shadow.activeElement?.textContent).toBe('Beta billing');
    expect(shadow.activeElement).toBe(first);
    expect(first.getAttribute('tabindex')).toBe('-1');
    expect(scrolled).toContain(first);
  });

  it('focuses a single heading given as text and a node given as a selector', () => {
    const target = heading('Referral review', 'h2');
    view.append(target);
    palette.revealWhenRendered({ heading: 'Referral review' });
    expect(shadow.activeElement).toBe(target);
    const field = document.createElement('input');
    field.id = 'invite-email';
    view.append(field);
    palette.revealWhenRendered({ selector: '#invite-email' });
    expect(shadow.activeElement).toBe(field);
  });

  it('skips a heading inside a hidden block', () => {
    const hiddenBlock = document.createElement('div');
    hiddenBlock.hidden = true;
    hiddenBlock.append(heading('Team'));
    const shown = heading('Team');
    view.append(hiddenBlock, shown);
    palette.revealWhenRendered({ heading: 'Team' });
    expect(shadow.activeElement).toBe(shown);
  });

  it('waits for a later render', async () => {
    vi.useRealTimers();
    palette.revealWhenRendered({ heading: 'Referral review' });
    expect(shadow.activeElement).toBeNull();
    const late = heading('Referral review');
    view.append(late);
    await rendered();
    expect(shadow.activeElement).toBe(late);
  });

  it('never takes focus while a modal is open', async () => {
    vi.useRealTimers();
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    shadow.append(modal);
    view.append(heading('Referral review'));
    palette.revealWhenRendered({ heading: 'Referral review' });
    expect(shadow.activeElement).not.toBe(view.querySelector('h3'));
    modal.remove();
    palette.revealWhenRendered({ heading: 'Other heading' });
    const later = heading('Other heading');
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    shadow.append(dialog);
    view.append(later);
    await rendered();
    expect(shadow.activeElement).not.toBe(later);
  });

  it('never takes focus from an element the person moved to', async () => {
    vi.useRealTimers();
    const elsewhere = document.createElement('button');
    shadow.append(elsewhere);
    palette.revealWhenRendered({ heading: 'Referral review' });
    elsewhere.focus();
    const late = heading('Referral review');
    view.append(late);
    await rendered();
    expect(shadow.activeElement).toBe(elsewhere);
    expect(late.hasAttribute('tabindex')).toBe(false);
  });

  it('stops after its timeout', async () => {
    palette.revealWhenRendered({ heading: 'Referral review' });
    await vi.advanceTimersByTimeAsync(10_001);
    vi.useRealTimers();
    const late = heading('Referral review');
    view.append(late);
    await rendered();
    expect(shadow.activeElement).not.toBe(late);
  });

  it('replaces a pending reveal with the next one', async () => {
    vi.useRealTimers();
    palette.revealWhenRendered({ heading: 'First' });
    palette.revealWhenRendered({ heading: 'Second' });
    const first = heading('First');
    const second = heading('Second');
    view.append(first, second);
    await rendered();
    expect(shadow.activeElement).toBe(second);
  });
});
