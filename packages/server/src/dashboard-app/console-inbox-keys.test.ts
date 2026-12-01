// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, fakeView, installFakes, item, listBody, mainListRequests, mountInbox, resetFakes, rowsOf } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
import type { IssueRef } from './console-issue-detail';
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

const ROWS = [
  item('r1', { issue_revision: 4, fix_state: 'proposed' }),
  item('r2', { issue_revision: 7 }),
  item('r3', { issue_revision: 2, fix_state: 'shipped' })
];

function refOf(id: string, revision: number, fixState: 'proposed' | 'shipped' | null): IssueRef {
  return { submissionId: id, issueId: `i-${id}`, revision, status: 'new', fixState };
}

async function mount(options: Parameters<typeof mountInbox>[1] = {}): Promise<InboxMount> {
  current = await mountInbox(fakes, { items: ROWS, ...options });
  return current;
}

function link(mounted: InboxMount, id: string): HTMLAnchorElement {
  return rowsOf(mounted.test.root).find((row) => row.dataset.id === id)!.querySelector<HTMLAnchorElement>('a.cxi-link')!;
}

function focusedId(mounted: InboxMount): string | null {
  const active = mounted.test.root.activeElement as HTMLElement | null;
  return active?.dataset?.id ?? null;
}

describe('the key bindings', () => {
  it('registers every inbox binding once, with the caps the sheet shows', async () => {
    const mounted = await mount();
    const bindings = mounted.test.keys().filter((binding) => binding.id.startsWith('inbox-'));
    expect(bindings.map((binding) => [binding.keys.join(' '), binding.caps ?? null, binding.label])).toEqual([
      ['j', ['j', '↓'], 'next row'],
      ['k', ['k', '↑'], 'previous row'],
      ['o', ['⏎', 'o'], 'open the issue'],
      ['x', null, 'select the row'],
      ['v', null, 'switch issues and reports'],
      ['e', null, 'export the list'],
      ['c', null, 'copy fix prompt'],
      ['r', null, 'resolve or reopen'],
      ['s', null, 'mark fix shipped'],
      ['p', null, 'open the pull request'],
      ['t', null, 'send to GitHub or Linear']
    ]);
    const keys = bindings.flatMap((binding) => binding.keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(bindings.some((binding) => binding.hidden)).toBe(false);
  });

  it('labels the copy key by whether an access key exists', async () => {
    const mounted = await mount({ snapshot: { agent: { kind: 'ready' } } });
    const copy = mounted.test.keys().find((binding) => binding.id === 'inbox-copy')!;
    expect(copy.label).toBe('copy for claude code');
  });

  it('lists exactly those bindings in the shortcut sheet', async () => {
    const mounted = await mount();
    mounted.test.ctx.keys.openSheet(null);
    const table = Array.from(mounted.test.root.querySelectorAll<HTMLTableElement>('.cx-keys-table')).find((node) => node.querySelector('caption')?.textContent === 'inbox and issue')!;
    const rows = Array.from(table.querySelectorAll('tr')).map((row) => [row.querySelector('th')!.textContent, row.querySelector('td')!.textContent]);
    expect(rows).toEqual([
      ['j ↓', 'next row'],
      ['k ↑', 'previous row'],
      ['⏎ o', 'open the issue'],
      ['x', 'select the row'],
      ['v', 'switch issues and reports'],
      ['e', 'export the list'],
      ['c', 'copy fix prompt'],
      ['r', 'resolve or reopen'],
      ['s', 'mark fix shipped'],
      ['p', 'open the pull request'],
      ['t', 'send to GitHub or Linear']
    ]);
  });
});

describe('moving', () => {
  it('focuses the current row on the first j and moves one row for each j and k after that', async () => {
    const mounted = await mount();
    expect(focusedId(mounted)).toBeNull();
    mounted.test.press('j');
    expect(focusedId(mounted)).toBe('r1');
    mounted.test.press('j');
    expect(focusedId(mounted)).toBe('r2');
    mounted.test.press('j');
    mounted.test.press('j');
    expect(focusedId(mounted)).toBe('r3');
    mounted.test.press('k');
    expect(focusedId(mounted)).toBe('r2');
    mounted.test.press('ArrowDown');
    expect(focusedId(mounted)).toBe('r3');
    mounted.test.press('ArrowUp');
    expect(focusedId(mounted)).toBe('r2');
    expect(fakes.modesCalls).toEqual([]);
  });

  it('moves one row for one j press when focus is on a row, not two', async () => {
    const mounted = await mount();
    link(mounted, 'r1').focus();
    mounted.test.press('j');
    expect(focusedId(mounted)).toBe('r2');
  });

  it('moves the cursor from a focused checkbox', async () => {
    const mounted = await mount();
    const box = rowsOf(mounted.test.root)[0].querySelector<HTMLInputElement>('input')!;
    box.focus();
    mounted.test.press('j');
    expect(focusedId(mounted)).toBe('r2');
  });

  it('asks the modes to move when a view is open, and leaves the list cursor alone', async () => {
    const mounted = await mount();
    fakes.mode = 'pane';
    fakes.openId = 'r1';
    mounted.test.press('j');
    mounted.test.press('k');
    expect(fakes.modesCalls).toEqual([
      { name: 'move', args: [1] },
      { name: 'move', args: [-1] }
    ]);
    expect(focusedId(mounted)).toBeNull();
  });

  it('follows the cursor when it moves inside the list with the pane open', async () => {
    const mounted = await mount();
    fakes.mode = 'pane';
    fakes.openId = 'r1';
    link(mounted, 'r1').focus();
    mounted.test.press('ArrowDown');
    expect(fakes.modesCalls).toEqual([{ name: 'move', args: [1] }]);
    fakes.openId = 'r2';
    mounted.test.press('j');
    expect(fakes.modesCalls.at(-1)).toEqual({ name: 'move', args: [1] });
    expect(fakes.modesCalls).toHaveLength(2);
  });

  it('does nothing when the modes cannot move', async () => {
    const mounted = await mount();
    fakes.mode = 'page';
    fakes.moveResult = false;
    const event = mounted.test.press('j');
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('opening', () => {
  it('opens the cursor row with o', async () => {
    const mounted = await mount();
    mounted.test.press('o');
    expect(fakes.modesCalls).toEqual([{ name: 'open', args: ['r1', 'list'] }]);
    mounted.test.press('j');
    mounted.test.press('j');
    mounted.test.press('o');
    expect(fakes.modesCalls.at(-1)).toEqual({ name: 'open', args: ['r2', 'list'] });
  });

  it('does not open from the hidden list while a page is open', async () => {
    const mounted = await mount();
    fakes.mode = 'phone';
    mounted.test.press('o');
    expect(fakes.modesCalls).toEqual([]);
  });

  it('opens a row on a plain click and prevents the navigation', async () => {
    const mounted = await mount();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link(mounted, 'r2').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(fakes.modesCalls).toEqual([{ name: 'open', args: ['r2', 'list'] }]);
    expect(focusedId(mounted)).toBeNull();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])('keeps the browser behaviour for a modified click %j', async (init) => {
    const mounted = await mount();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
    link(mounted, 'r2').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(fakes.modesCalls).toEqual([]);
  });
});

describe('acting on an issue', () => {
  it('runs copy, resolve and send on the cursor row', async () => {
    const mounted = await mount();
    mounted.test.press('j');
    mounted.test.press('j');
    for (const key of ['c', 'r', 't']) mounted.test.press(key);
    await settle();
    expect(fakes.actionCalls).toEqual([
      { name: 'copyPrompt', ref: refOf('r2', 7, null) },
      { name: 'resolve', ref: refOf('r2', 7, null) },
      { name: 'sendToTracker', ref: refOf('r2', 7, null) }
    ]);
  });

  it('leaves a bulk selection alone in a closed list instead of resolving it', async () => {
    const mounted = await mount({ items: [item('r1', { status: 'resolved' }), item('r2', { status: 'resolved' })], search: '?ui=console&view=inbox&project=p1&status=resolved' });
    mounted.test.press('j');
    mounted.test.press('x');
    mounted.test.press('r');
    await settle();
    expect(mounted.fixture.requests.filter((request) => request.method !== 'GET')).toEqual([]);
    expect(fakes.actionCalls).toEqual([]);
  });

  it('reopens a resolved issue with the same key that resolves an open one', async () => {
    const mounted = await mount();
    fakes.mode = 'pane';
    fakes.activeRef = { ...refOf('r3', 2, 'shipped'), status: 'resolved' };
    mounted.test.press('r');
    await settle();
    expect(fakes.actionCalls.map((call) => [call.name, call.ref.submissionId])).toEqual([['reopen', 'r3']]);
  });

  it('runs on the open view instead when a view is open', async () => {
    const mounted = await mount();
    fakes.mode = 'pane';
    fakes.activeRef = refOf('r3', 2, 'shipped');
    for (const key of ['c', 'r', 't', 'p']) mounted.test.press(key);
    await settle();
    expect(fakes.actionCalls.map((call) => [call.name, call.ref.submissionId])).toEqual([
      ['copyPrompt', 'r3'],
      ['resolve', 'r3'],
      ['sendToTracker', 'r3'],
      ['openPullRequest', 'r3']
    ]);
  });

  it('does nothing while a view is open but not loaded yet', async () => {
    const mounted = await mount();
    fakes.mode = 'pane';
    fakes.activeRef = null;
    for (const key of ['c', 'r', 't', 'p', 's']) mounted.test.press(key);
    await settle();
    expect(fakes.actionCalls).toEqual([]);
  });

  it('marks the fix shipped only when it is proposed', async () => {
    const mounted = await mount();
    const proposed = mounted.test.press('s');
    await settle();
    expect(proposed.defaultPrevented).toBe(true);
    expect(fakes.actionCalls).toEqual([{ name: 'markShipped', ref: refOf('r1', 4, 'proposed') }]);
    mounted.test.press('j');
    mounted.test.press('j');
    const none = mounted.test.press('s');
    mounted.test.press('j');
    const shipped = mounted.test.press('s');
    await settle();
    expect(none.defaultPrevented).toBe(false);
    expect(shipped.defaultPrevented).toBe(false);
    expect(fakes.actionCalls).toHaveLength(1);
  });

  it('opens the pull request only when there is a fix', async () => {
    const mounted = await mount();
    mounted.test.press('p');
    await settle();
    expect(fakes.actionCalls).toEqual([{ name: 'openPullRequest', ref: refOf('r1', 4, 'proposed') }]);
    mounted.test.press('j');
    mounted.test.press('j');
    const none = mounted.test.press('p');
    expect(none.defaultPrevented).toBe(false);
    expect(fakes.actionCalls).toHaveLength(1);
  });

  it('does nothing on p when the open issue is known to have no pull request, and asks the actions when it is unknown', async () => {
    const mounted = await mount();
    fakes.mode = 'page';
    fakes.activeRef = { ...refOf('r9', 3, 'proposed'), prUrl: null };
    const none = mounted.test.press('p');
    await settle();
    expect(none.defaultPrevented).toBe(false);
    expect(fakes.actionCalls).toEqual([]);
    fakes.activeRef = { ...refOf('r9', 3, 'proposed'), prUrl: 'https://github.com/acme/app/pull/7' };
    mounted.test.press('p');
    await settle();
    expect(fakes.actionCalls.map((call) => [call.name, call.ref.submissionId])).toEqual([['openPullRequest', 'r9']]);
  });

  it('uses the active view for s and p', async () => {
    const mounted = await mount();
    fakes.mode = 'page';
    fakes.activeRef = refOf('r9', 3, 'proposed');
    mounted.test.press('s');
    mounted.test.press('p');
    await settle();
    expect(fakes.actionCalls.map((call) => [call.name, call.ref.submissionId])).toEqual([
      ['markShipped', 'r9'],
      ['openPullRequest', 'r9']
    ]);
    fakes.actionCalls.length = 0;
    fakes.activeRef = refOf('r9', 3, null);
    mounted.test.press('s');
    mounted.test.press('p');
    expect(fakes.actionCalls).toEqual([]);
  });

  it('does nothing in an empty list', async () => {
    const mounted = await mount({ items: [], route: ({ url }) => (url.pathname === '/api/issues' ? listBody([], { total: 0 }) : undefined) });
    for (const key of ['j', 'k', 'o', 'x', 'c', 'r', 's', 'p', 't']) mounted.test.press(key);
    await settle();
    expect(fakes.actionCalls).toEqual([]);
    expect(fakes.modesCalls).toEqual([]);
  });
});

describe('the handle', () => {
  it('focuses and selects the filter field, and not while a page is open', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&q=dark' });
    const input = mounted.test.root.querySelector<HTMLInputElement>('#inbox-search')!;
    expect(mounted.test.handle!.focusFilter!()).toBe(true);
    expect(mounted.test.root.activeElement).toBe(input);
    fakes.mode = 'pane';
    expect(mounted.test.handle!.focusFilter!()).toBe(true);
    fakes.mode = 'page';
    expect(mounted.test.handle!.focusFilter!()).toBe(false);
    fakes.mode = 'phone';
    expect(mounted.test.handle!.focusFilter!()).toBe(false);
  });

  it('delegates the escape, the title and the item sync to the modes', async () => {
    const mounted = await mount();
    fakes.escapeResult = true;
    expect(mounted.test.handle!.onEscape!()).toBe(true);
    expect(fakes.modesCalls).toEqual([{ name: 'onEscape', args: [] }]);
    fakes.escapeResult = false;
    expect(mounted.test.handle!.onEscape!()).toBe(false);
    fakes.leaf = 'ISS-ABCDEF Saving a recipe fails';
    expect(mounted.test.handle!.titleLeaf!()).toBe('ISS-ABCDEF Saving a recipe fails');
    mounted.test.handle!.syncItem!('r5');
    mounted.test.handle!.syncItem!(null);
    expect(fakes.modesCalls.slice(-2)).toEqual([
      { name: 'syncItem', args: ['r5'] },
      { name: 'syncItem', args: [null] }
    ]);
  });

  it('writes the key hints for the list and for an open view', async () => {
    const mounted = await mount();
    const hints = (): string => mounted.test.handle!.keyHints!()!.map((hint) => `${hint.keys} ${hint.label}`).join(' · ');
    expect(hints()).toBe('j k move · ⏎ open · c copy · / filter · ? all keys');
    fakes.mode = 'pane';
    const withPr = (ref: IssueRef): IssueRef => ({ ...ref, prUrl: 'https://github.com/acme/app/pull/7' });
    fakes.activeRef = withPr(refOf('r1', 4, 'proposed'));
    expect(hints()).toBe('j k next issue · p pull request · s fix shipped · r resolve · esc inbox');
    fakes.activeRef = withPr(refOf('r1', 4, 'shipped'));
    expect(hints()).toBe('j k next issue · p pull request · r resolve · esc inbox');
    fakes.activeRef = { ...refOf('r1', 4, 'proposed'), prUrl: null };
    expect(hints()).toBe('j k next issue · s fix shipped · r resolve · esc inbox');
    fakes.activeRef = refOf('r1', 4, null);
    expect(hints()).toBe('j k next issue · r resolve · esc inbox');
    fakes.activeRef = null;
    expect(hints()).toBe('j k next issue · r resolve · esc inbox');
  });

  it('offers reopen instead of resolve for a resolved or dismissed issue and offers a retry when the issue failed to load', async () => {
    const mounted = await mount();
    const hints = (): string => mounted.test.handle!.keyHints!()!.map((hint) => `${hint.keys} ${hint.label}`).join(' · ');
    fakes.mode = 'page';
    fakes.activeRef = { ...refOf('r1', 4, 'shipped'), status: 'resolved', prUrl: 'https://github.com/acme/app/pull/7' };
    expect(hints()).toBe('j k next issue · p pull request · r reopen · esc inbox');
    fakes.activeRef = { ...refOf('r1', 4, null), status: 'dismissed' };
    expect(hints()).toBe('j k next issue · r reopen · esc inbox');
    fakes.activeRef = { ...refOf('r1', 4, null), loadFailed: true };
    expect(hints()).toBe('j k next issue · r retry · esc inbox');
    fakes.activeRef = null;
    const retry = document.createElement('button');
    retry.className = 'load-error-retry';
    mounted.test.ctx.frame.append(retry);
    expect(hints()).toBe('j k next issue · r retry · esc inbox');
    retry.remove();
    expect(hints()).toBe('j k next issue · r resolve · esc inbox');
  });

  it('writes no key hints of its own when single keys are off', async () => {
    const mounted = await mount();
    mounted.test.ctx.keys.singleKeysEnabled = () => false;
    expect(mounted.test.handle!.keyHints!()).toBeNull();
  });

  it('tears the live updates and the modes down on destroy', async () => {
    const mounted = await mount();
    expect(fakes.liveStarts).toBe(1);
    await mounted.test.destroy();
    expect(fakes.liveDestroys).toBe(1);
    expect(fakes.modesDestroys).toBe(1);
    const gone = mounted.test.press('x');
    expect(gone.defaultPrevented).toBe(false);
  });
});

describe('wiring the modes and the live updates', () => {
  it('opens the issue as a link when the URL has an id', async () => {
    const mounted = await mount({ search: '?ui=console&view=inbox&project=p1&id=r2' });
    expect(fakes.modesCalls[0]).toEqual({ name: 'open', args: ['r2', 'link'] });
    expect(mounted.test.calls.setParams).toEqual([]);
  });

  it('does not open anything without an id', async () => {
    await mount();
    expect(fakes.modesCalls).toEqual([]);
  });

  it('hands the modes the context, the host, the actions, the list port and an empty page container after the list', async () => {
    const mounted = await mount();
    const options = fakes.modesOptions!;
    expect(options.ctx).toBe(mounted.test.ctx);
    expect(options.host).toBe(fakes.host);
    expect(options.pageContainer.parentElement).toBe(mounted.test.ctx.screen);
    expect(options.pageContainer.childElementCount).toBe(0);
    expect(options.pageContainer.previousElementSibling).toBe(mounted.test.root.querySelector('.cxi-wrap'));
    expect(typeof options.list.rows).toBe('function');
    expect(fakes.liveOptions!.list).toBe(options.list);
    const moment = (fakes.liveOptions!.list as { momentSlot: HTMLElement }).momentSlot;
    expect(moment.className).toBe('cxi-moment');
    expect(moment.childElementCount).toBe(0);
    expect(moment.parentElement).toBe(mounted.test.root.querySelector('.cxi-wrap'));
    expect(fakes.liveOptions!.ctx).toBe(mounted.test.ctx);
  });

  it('starts the live updates after the first load with a callback that opens from the list', async () => {
    await mount();
    expect(fakes.liveStarts).toBe(1);
    fakes.liveOptions!.open('r3');
    expect(fakes.modesCalls).toEqual([{ name: 'open', args: ['r3', 'list'] }]);
  });

  it('does not start the live updates while the first load has failed, and starts them with what the retry found', async () => {
    let fail = true;
    const mounted = await mount({
      items: [],
      route: ({ url }) => {
        if (url.pathname !== '/api/issues' || url.searchParams.get('perPage') !== '25') return undefined;
        return fail ? { status: 500, data: { error: 'down' } } : { status: 200, data: { items: [], ids: [], total: 0, reportTotal: 0, page: 1, perPage: 25, stats: { total: 0, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } } };
      }
    });
    expect(fakes.liveStarts).toBe(0);
    fail = false;
    mounted.test.press('r');
    await settle();
    expect(fakes.liveStarts).toBe(1);
    expect(fakes.liveOptions!.appHasReports).toBe(false);
  });

  it('builds the host from the context', async () => {
    const mounted = await mount({ snapshot: { agent: { kind: 'ready' } } });
    const host = fakes.host!;
    expect(host.projectId()).toBe('p1');
    expect(host.appName()).toBe('Demo');
    expect(host.isMember()).toBe(false);
    expect(host.agent()).toEqual({ kind: 'ready' });
    const issueHref = new URL(host.issueHref('r7'));
    expect(issueHref.origin).toBe(window.location.origin);
    expect(issueHref.searchParams.get('view')).toBe('inbox');
    expect(issueHref.searchParams.get('id')).toBe('r7');
    expect(new URL(host.href({ page: 'settings', section: 'agent' })).searchParams.get('section')).toBe('agent');
    host.go({ page: 'insights' });
    expect(mounted.test.calls.go).toEqual([{ target: { page: 'insights' }, replace: false }]);
    host.toast('hello', 'agent');
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'hello', tone: 'agent' });
    host.openKeySheet(null);
    expect(mounted.test.calls.keySheets).toBe(1);
    host.onAuthError();
    expect(mounted.test.calls.authErrors).toBe(1);
  });

  it('gives members no agent', async () => {
    await mount({ member: true, snapshot: { agent: { kind: 'ready' } } });
    expect(fakes.host!.isMember()).toBe(true);
    expect(fakes.host!.agent()).toBeNull();
  });
});

describe('changes made by an issue action', () => {
  function dynamic(gone: Set<string>) {
    return ({ url }: { url: URL }) => (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25' ? listBody(ROWS.filter((row) => !gone.has(row.id as string))) : undefined);
  }

  it('reloads the list and the open view in place for every kind but deleted', async () => {
    for (const kind of ['status', 'fix', 'raised', 'grouping', 'analysis', 'notes'] as const) {
      const mounted = await mount({ route: dynamic(new Set()) });
      fakes.view = fakeView();
      const before = mainListRequests(mounted.fixture).length;
      fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind });
      await settle();
      expect(mainListRequests(mounted.fixture)).toHaveLength(before + 1);
      expect(fakes.view.reloads).toBe(1);
      expect(fakes.modesCalls.some((call) => call.name === 'close')).toBe(false);
    }
  });

  it('refreshes the pane position each time the list loads, so a resolved row drops out of the n of m', async () => {
    await mount({ route: dynamic(new Set()) });
    const before = fakes.positionRefreshes;
    expect(before).toBeGreaterThan(0);
    fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind: 'status' });
    await settle();
    expect(fakes.positionRefreshes).toBeGreaterThan(before);
  });

  it('reloads the full page only after the list, so its n of m reads the new list, and the pane at once', async () => {
    const mounted = await mount({ route: dynamic(new Set()) });
    fakes.view = fakeView();
    fakes.mode = 'page';
    const before = mainListRequests(mounted.fixture).length;
    fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind: 'status' });
    expect(fakes.view.reloads).toBe(0);
    await settle();
    expect(mainListRequests(mounted.fixture)).toHaveLength(before + 1);
    expect(fakes.view.reloads).toBe(1);
    fakes.mode = 'pane';
    fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind: 'status' });
    expect(fakes.view.reloads).toBe(2);
    await settle();
    expect(fakes.view.reloads).toBe(2);
  });

  it('reloads the briefing after an action too', async () => {
    const mounted = await mount({ route: dynamic(new Set()) });
    const briefs = (): number => mounted.fixture.requests.filter((request) => request.url.includes('perPage=100')).length;
    const before = briefs();
    fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind: 'status' });
    await settle();
    expect(briefs()).toBe(before + 1);
  });

  it('keeps the cursor at the same index when the row leaves the list', async () => {
    const gone = new Set<string>();
    const mounted = await mount({ route: dynamic(gone) });
    mounted.test.press('j');
    mounted.test.press('j');
    expect(focusedId(mounted)).toBe('r2');
    gone.add('r2');
    fakes.host!.onChanged({ submissionId: 'r2', issueId: 'i-r2', kind: 'status' });
    await settle();
    expect(rowsOf(mounted.test.root).map((row) => row.dataset.id)).toEqual(['r1', 'r3']);
    expect(focusedId(mounted)).toBe('r3');
  });

  it('keeps the cursor on the row when it stays in the list', async () => {
    const mounted = await mount({ route: dynamic(new Set()) });
    mounted.test.press('j');
    mounted.test.press('j');
    fakes.host!.onChanged({ submissionId: 'r2', issueId: 'i-r2', kind: 'fix' });
    await settle();
    expect(focusedId(mounted)).toBe('r2');
  });

  it('closes the view, reloads and focuses the neighbour when the report is deleted', async () => {
    const gone = new Set<string>();
    const mounted = await mount({ route: dynamic(gone) });
    fakes.view = fakeView();
    fakes.mode = 'pane';
    gone.add('r2');
    fakes.host!.onChanged({ submissionId: 'r2', issueId: 'i-r2', kind: 'deleted' });
    expect(fakes.modesCalls.map((call) => call.name)).toEqual(['close']);
    await settle();
    expect(fakes.view.reloads).toBe(0);
    expect(rowsOf(mounted.test.root).map((row) => row.dataset.id)).toEqual(['r1', 'r3']);
    expect(focusedId(mounted)).toBe('r3');
  });

  it('focuses the previous row when the last one is deleted and the filter field when nothing is left', async () => {
    const gone = new Set<string>();
    const mounted = await mount({ route: dynamic(gone) });
    gone.add('r3');
    fakes.host!.onChanged({ submissionId: 'r3', issueId: 'i-r3', kind: 'deleted' });
    await settle();
    expect(focusedId(mounted)).toBe('r2');
    gone.add('r1');
    gone.add('r2');
    fakes.host!.onChanged({ submissionId: 'r2', issueId: 'i-r2', kind: 'deleted' });
    await settle();
    expect(rowsOf(mounted.test.root)).toHaveLength(0);
    expect(mounted.test.root.activeElement).toBe(mounted.test.root.querySelector('#inbox-search'));
  });
});
