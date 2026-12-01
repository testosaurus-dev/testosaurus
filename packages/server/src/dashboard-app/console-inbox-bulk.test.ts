// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, installFakes, item, listBody, mainListRequests, mountInbox, requestsWith, resetFakes, rowsOf, textOf } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
import { settle, shutdown } from './console-test-kit';
import type { FixtureRequest } from './console-test-kit';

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

const ROWS = [item('r1', { issue_revision: 4 }), item('r2', { issue_revision: 7 }), item('r3', { issue_revision: 2 })];

function triage(rows: Array<Record<string, unknown>>, options: { fail?: Record<string, number> } = {}) {
  const gone = new Set<string>();
  return ({ method, url }: FixtureRequest) => {
    const status = /^\/api\/submissions\/([^/]+)\/status$/.exec(url.pathname);
    if (method === 'PATCH' && status) {
      const failure = options.fail?.[status[1]];
      if (failure) return { status: failure, data: { error: failure === 401 ? 'unauthorized' : 'Issue changed. Refresh and retry.' } };
      gone.add(status[1]);
      return { status: 200, data: { ok: true } };
    }
    if (method === 'GET' && url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25') return listBody(rows.filter((row) => !gone.has(row.id as string)));
    return undefined;
  };
}

async function mount(options: Parameters<typeof mountInbox>[1] = {}): Promise<InboxMount> {
  current = await mountInbox(fakes, { items: ROWS, route: triage(ROWS), ...options });
  return current;
}

function rowOf(mounted: InboxMount, id: string): HTMLElement {
  return rowsOf(mounted.test.root).find((row) => row.dataset.id === id)!;
}

async function select(mounted: InboxMount, ...ids: string[]): Promise<void> {
  for (const id of ids) {
    const input = rowOf(mounted, id).querySelector<HTMLInputElement>('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await settle();
}

function bar(mounted: InboxMount): HTMLElement {
  return mounted.test.root.querySelector<HTMLElement>('.cxi-bulk')!;
}

function toolbar(mounted: InboxMount): HTMLElement {
  return mounted.test.root.querySelector<HTMLElement>('.cxi-toolbar')!;
}

function selectedIds(mounted: InboxMount): string[] {
  return rowsOf(mounted.test.root).filter((row) => row.querySelector<HTMLInputElement>('input')!.checked).map((row) => row.dataset.id!);
}

describe('selecting rows', () => {
  it('selects the cursor row with x and replaces the toolbar with the bulk bar', async () => {
    const mounted = await mount();
    expect(bar(mounted).hidden).toBe(true);
    expect(toolbar(mounted).hidden).toBe(false);
    mounted.test.press('x');
    await settle();
    expect(selectedIds(mounted)).toEqual(['r1']);
    expect(bar(mounted).hidden).toBe(false);
    expect(toolbar(mounted).hidden).toBe(true);
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('1 selected');
    mounted.test.press('x');
    await settle();
    expect(selectedIds(mounted)).toEqual([]);
    expect(bar(mounted).hidden).toBe(true);
    expect(toolbar(mounted).hidden).toBe(false);
  });

  it('writes the bar as the count, resolve R, dismiss and clear esc, and offers no tracker without one', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2');
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('2 selected');
    expect(Array.from(bar(mounted).querySelectorAll('button')).map((button) => textOf(button))).toEqual(['resolveR', 'dismiss', 'clearesc']);
    expect(bar(mounted).querySelector('#inbox-bulk-send')).toBeNull();
    expect(bar(mounted).querySelector('.ui-btn-primary')).toBeNull();
    expect(bar(mounted).getAttribute('role')).toBe('group');
  });

  it('selects every row on the page with the select all checkbox and shows a partial state', async () => {
    const mounted = await mount();
    const all = mounted.test.root.querySelector<HTMLInputElement>('#inbox-select-all')!;
    expect(all.getAttribute('aria-label')).toBe('Select all on this page');
    await select(mounted, 'r1');
    expect(all.indeterminate).toBe(true);
    expect(all.checked).toBe(false);
    all.checked = true;
    all.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(selectedIds(mounted)).toEqual(['r1', 'r2', 'r3']);
    expect(all.checked).toBe(true);
    expect(all.indeterminate).toBe(false);
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('3 selected');
    all.checked = false;
    all.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(selectedIds(mounted)).toEqual([]);
    expect(bar(mounted).hidden).toBe(true);
  });

  it('clears the selection with the clear button, with Escape and when a filter changes', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2');
    bar(mounted).querySelector<HTMLButtonElement>('#inbox-bulk-clear')!.click();
    await settle();
    expect(selectedIds(mounted)).toEqual([]);
    await select(mounted, 'r1');
    expect(mounted.test.handle!.onEscape!()).toBe(true);
    expect(selectedIds(mounted)).toEqual([]);
    expect(mounted.test.handle!.onEscape!()).toBe(false);
    await select(mounted, 'r1');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-severity')!.click();
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-severity-opt-high')!.click();
    await settle();
    expect(bar(mounted).hidden).toBe(true);
  });

  it('lets the modes close a view before it clears the selection', async () => {
    const mounted = await mount();
    await select(mounted, 'r1');
    fakes.escapeResult = true;
    expect(mounted.test.handle!.onEscape!()).toBe(true);
    expect(selectedIds(mounted)).toEqual(['r1']);
  });

  it('keeps only the current row checkbox in the tab order', async () => {
    const mounted = await mount();
    const tabindexes = (): Array<string | null> => rowsOf(mounted.test.root).map((row) => row.querySelector('input')!.getAttribute('tabindex'));
    expect(tabindexes()).toEqual(['0', '-1', '-1']);
    mounted.test.press('j');
    mounted.test.press('j');
    await settle();
    expect(tabindexes()).toEqual(['-1', '0', '-1']);
    expect(rowsOf(mounted.test.root).map((row) => row.querySelector('a')!.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
  });

  it('makes the checkbox label the hit area', async () => {
    const mounted = await mount();
    const label = rowOf(mounted, 'r1').querySelector('label.cxi-check')!;
    expect(label.contains(label.querySelector('input'))).toBe(true);
  });
});

describe('resolving the selection', () => {
  it('resolves one issue after the other with the revision of each row and shows the progress', async () => {
    const mounted = await mount();
    mounted.fixture.hold = ['/status'];
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.press('r');
    await settle();
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('resolving 1 of 3…');
    expect(bar(mounted).getAttribute('aria-busy')).toBe('true');
    expect(Array.from(bar(mounted).querySelectorAll('button')).every((button) => button.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(mounted.fixture.held).toHaveLength(1);
    mounted.fixture.held[0].release();
    await settle();
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('resolving 2 of 3…');
    mounted.fixture.held[1].release();
    await settle();
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('resolving 3 of 3…');
    mounted.fixture.hold = [];
    mounted.fixture.held[2].release();
    await settle();
    expect(requestsWith(mounted.fixture, 'PATCH', '/status')).toEqual([
      { url: '/api/submissions/r1/status', body: { status: 'resolved', expectedRevision: 4 } },
      { url: '/api/submissions/r2/status', body: { status: 'resolved', expectedRevision: 7 } },
      { url: '/api/submissions/r3/status', body: { status: 'resolved', expectedRevision: 2 } }
    ]);
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'resolved 3', tone: 'done' });
    expect(rowsOf(mounted.test.root)).toHaveLength(0);
    expect(bar(mounted).hidden).toBe(true);
  });

  it('reloads the list after the run and leaves the resolved rows out of it', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r3');
    const before = mainListRequests(mounted.fixture).length;
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-bulk-resolve')!.click();
    await settle();
    expect(mainListRequests(mounted.fixture)).toHaveLength(before + 1);
    expect(rowsOf(mounted.test.root).map((row) => row.dataset.id)).toEqual(['r2']);
    expect(selectedIds(mounted)).toEqual([]);
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'resolved 2', tone: 'done' });
  });

  it('counts the rows that share an issue once', async () => {
    const reports = [item('q1', { issue_id: 'i-shared', issue_revision: 5 }), item('q2', { issue_id: 'i-shared', issue_revision: 5 }), item('q3', { issue_id: 'i-other', issue_revision: 1 })];
    const mounted = await mount({
      items: reports,
      search: '?ui=console&view=inbox&project=p1&display=reports',
      route: ({ method, url }) => {
        if (method === 'PATCH') return { status: 200, data: { ok: true } };
        if (url.pathname === '/api/issues') return listBody([], { total: 2, reportTotal: 3 });
        return undefined;
      }
    });
    await select(mounted, 'q1', 'q2', 'q3');
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('3 selected');
    mounted.test.press('r');
    await settle();
    expect(requestsWith(mounted.fixture, 'PATCH', '/status').map((request) => request.url)).toEqual(['/api/submissions/q1/status', '/api/submissions/q3/status']);
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'resolved 2' });
    expect(selectedIds(mounted)).toEqual([]);
  });

  it('keeps the failed rows selected and says how many failed', async () => {
    const mounted = await mount({ route: triage(ROWS, { fail: { r2: 409 } }) });
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.press('r');
    await settle();
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'resolved 2 · 1 failed', tone: 'done' });
    expect(rowsOf(mounted.test.root).map((row) => row.dataset.id)).toEqual(['r2']);
    expect(selectedIds(mounted)).toEqual(['r2']);
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('1 selected');
    expect(bar(mounted).hidden).toBe(false);
  });

  it('shows an error toast with the mapped reason when every call fails', async () => {
    const mounted = await mount({ route: triage(ROWS, { fail: { r1: 409, r2: 409 } }) });
    await select(mounted, 'r1', 'r2');
    mounted.test.press('r');
    await settle();
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: "Couldn't resolve 2 issues. Issue changed. Refresh and retry.", tone: 'error' });
    expect(selectedIds(mounted)).toEqual(['r1', 'r2']);
  });

  it('keeps the bar buttons while it runs and returns focus to the cursor row afterwards', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2');
    const resolve = bar(mounted).querySelector<HTMLButtonElement>('#inbox-bulk-resolve')!;
    resolve.focus();
    expect(mounted.test.root.activeElement).toBe(resolve);
    resolve.click();
    await settle();
    expect(bar(mounted).hidden).toBe(true);
    const active = mounted.test.root.activeElement as HTMLElement;
    expect(active.closest('.cxi-row')).not.toBeNull();
    expect(bar(mounted).contains(active)).toBe(false);
  });

  it('returns focus to the cursor row after clear is pressed from the keyboard', async () => {
    const mounted = await mount();
    await select(mounted, 'r1');
    const clear = bar(mounted).querySelector<HTMLButtonElement>('#inbox-bulk-clear')!;
    clear.focus();
    clear.click();
    await settle();
    const active = mounted.test.root.activeElement as HTMLElement;
    expect(active.closest('.cxi-row')).not.toBeNull();
  });

  it('stops on an auth error and hands it to the shell', async () => {
    const mounted = await mount({ route: triage(ROWS, { fail: { r1: 401 } }) });
    await select(mounted, 'r1', 'r2');
    mounted.test.press('r');
    await settle();
    expect(mounted.test.calls.authErrors).toBe(1);
    expect(requestsWith(mounted.fixture, 'PATCH', '/status')).toHaveLength(1);
    expect(mounted.test.calls.toasts).toEqual([]);
    expect(selectedIds(mounted)).toEqual(['r1', 'r2']);
    expect(bar(mounted).getAttribute('aria-busy')).toBe('false');
  });

  it('dismisses the selection from the bar', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-bulk-dismiss')!.click();
    await settle();
    expect(requestsWith(mounted.fixture, 'PATCH', '/status').map((request) => request.body)).toEqual([
      { status: 'dismissed', expectedRevision: 4 },
      { status: 'dismissed', expectedRevision: 7 }
    ]);
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'dismissed 2', tone: 'done' });
  });

  it('resolves the selection with r instead of the cursor row and ignores a second press while it runs', async () => {
    const mounted = await mount();
    mounted.fixture.hold = ['/status'];
    await select(mounted, 'r2');
    mounted.test.press('r');
    mounted.test.press('r');
    await settle();
    expect(fakes.actionCalls).toEqual([]);
    expect(mounted.fixture.held).toHaveLength(1);
    mounted.fixture.hold = [];
    mounted.fixture.held[0].release();
    await settle();
    expect(requestsWith(mounted.fixture, 'PATCH', '/status')).toHaveLength(1);
  });

  it('refreshes an open view after the run', async () => {
    const mounted = await mount();
    fakes.view = (await import('./console-inbox-test-kit')).fakeView();
    await select(mounted, 'r1');
    mounted.test.press('r');
    await settle();
    expect(fakes.view.reloads).toBe(1);
  });
});

describe('sending the selection to a tracker', () => {
  function configured(kind: 'github' | 'linear'): Record<string, unknown> {
    return {
      '/api/integrations': kind === 'github' ? { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: null } : { configured: 'linear', github: null, linear: { maskedToken: 'x', teamId: 'team-1' } },
      '/api/projects/p1/github': { repo: kind === 'github' ? 'acme/app' : '', labels: [] },
      '/api/projects/p1/linear': { teamId: kind === 'linear' ? 'team-1' : '' }
    };
  }

  it('offers send to GitHub with T when GitHub is set up and sends one issue after the other', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    Object.assign(fixture.responses, configured('github'));
    const mounted = await mount({ fixture });
    await select(mounted, 'r1', 'r2');
    await settle();
    const send = bar(mounted).querySelector<HTMLButtonElement>('#inbox-bulk-send')!;
    expect(textOf(send)).toBe('send to GitHubT');
    send.click();
    await settle();
    expect(fakes.actionCalls.map((call) => [call.name, call.ref.submissionId, call.ref.revision])).toEqual([
      ['sendToTracker', 'r1', 4],
      ['sendToTracker', 'r2', 7]
    ]);
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: 'sent 2 to GitHub', tone: 'done' });
  });

  it('keeps the same bar buttons while it sends and returns focus to the row afterwards', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    Object.assign(fixture.responses, configured('github'));
    let release: (value: boolean) => void = () => undefined;
    fakes.actionResults.sendToTracker = new Promise<boolean>((resolve) => {
      release = resolve;
    });
    const mounted = await mount({ fixture });
    await select(mounted, 'r1', 'r2');
    await settle();
    const send = bar(mounted).querySelector<HTMLButtonElement>('#inbox-bulk-send')!;
    send.focus();
    send.click();
    await settle();
    expect(textOf(bar(mounted).querySelector('.cxi-bulk-count'))).toBe('sending 1 of 2…');
    expect(bar(mounted).querySelector('#inbox-bulk-send')).toBe(send);
    release(true);
    await settle();
    expect(bar(mounted).contains(mounted.test.root.activeElement)).toBe(false);
    expect((mounted.test.root.activeElement as HTMLElement).closest('.cxi-row')).not.toBeNull();
  });

  it('labels it Linear when Linear is the destination and runs from the t key', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    Object.assign(fixture.responses, configured('linear'));
    const mounted = await mount({ fixture });
    await select(mounted, 'r3');
    await settle();
    expect(textOf(bar(mounted).querySelector('#inbox-bulk-send'))).toBe('send to LinearT');
    mounted.test.press('t');
    await settle();
    expect(fakes.actionCalls.map((call) => call.ref.submissionId)).toEqual(['r3']);
  });

  it('counts a send that did not apply as failed', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    Object.assign(fixture.responses, configured('github'));
    const mounted = await mount({ fixture });
    fakes.actionResults.sendToTracker = false;
    await select(mounted, 'r1');
    await settle();
    bar(mounted).querySelector<HTMLButtonElement>('#inbox-bulk-send')!.click();
    await settle();
    expect(mounted.test.calls.toasts.at(-1)).toMatchObject({ message: "Couldn't send 1 issue.", tone: 'error' });
    expect(selectedIds(mounted)).toEqual(['r1']);
  });

  it('does nothing on t with a selection when no tracker is set up', async () => {
    const mounted = await mount();
    await select(mounted, 'r1');
    await settle();
    mounted.test.press('t');
    await settle();
    expect(fakes.actionCalls).toEqual([]);
  });
});
