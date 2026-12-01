// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, installFakes, item, listBody, mainListRequests, mountInbox, requestsWith, resetFakes, rowsOf } from './console-inbox-test-kit';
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
const RETURNED: Record<string, number> = { r1: 11, r2: 12, r3: 13 };

interface Triage {
  failing: Set<string>;
  failFirst: Set<string>;
  route(request: FixtureRequest): { status: number; data: unknown } | undefined;
}

function triage(rows: Array<Record<string, unknown>>, options: { withIssue?: boolean; unauthorizedUndo?: string } = {}): Triage {
  const gone = new Set<string>();
  const failing = new Set<string>();
  const failFirst = new Set<string>();
  const route = ({ method, url }: FixtureRequest): { status: number; data: unknown } | undefined => {
    const status = /^\/api\/submissions\/([^/]+)\/status$/.exec(url.pathname);
    if (method === 'PATCH' && status) {
      const id = status[1];
      const undoing = gone.has(id);
      if (undoing && options.unauthorizedUndo === id) return { status: 401, data: { error: 'unauthorized' } };
      if (undoing && failing.has(id)) return { status: 409, data: { error: 'Issue changed. Refresh and retry.' } };
      if (!undoing && failFirst.has(id)) return { status: 409, data: { error: 'Issue changed. Refresh and retry.' } };
      if (undoing) gone.delete(id);
      else gone.add(id);
      return { status: 200, data: options.withIssue === false ? { ok: true } : { ok: true, issue: { revision: RETURNED[id] } } };
    }
    if (method === 'GET' && url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25') return listBody(rows.filter((row) => !gone.has(row.id as string)));
    return undefined;
  };
  return { failing, failFirst, route };
}

async function mount(rows: Array<Record<string, unknown>> = ROWS, plan: Triage = triage(rows), options: Parameters<typeof mountInbox>[1] = {}): Promise<InboxMount> {
  current = await mountInbox(fakes, { items: rows, route: plan.route, ...options });
  return current;
}

async function select(mounted: InboxMount, ...ids: string[]): Promise<void> {
  for (const id of ids) {
    const input = rowsOf(mounted.test.root).find((row) => row.dataset.id === id)!.querySelector<HTMLInputElement>('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await settle();
}

function lastToast(mounted: InboxMount) {
  return mounted.test.calls.toasts.at(-1)!;
}

function patches(mounted: InboxMount): Array<{ url: string; body: unknown }> {
  return requestsWith(mounted.fixture, 'PATCH', '/status');
}

async function undo(mounted: InboxMount): Promise<void> {
  lastToast(mounted).options!.action!.run();
  await settle();
}

describe('undo after a bulk resolve or dismiss', () => {
  it('ends bulk resolve with a summary toast whose undo action has the u key', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.press('r');
    await settle();
    expect(lastToast(mounted)).toMatchObject({ message: 'resolved 3', tone: 'done' });
    expect(lastToast(mounted).options?.action).toMatchObject({ label: 'undo', hint: 'U', key: 'u' });
  });

  it('ends bulk dismiss with the same undo action', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-bulk-dismiss')!.click();
    await settle();
    expect(lastToast(mounted)).toMatchObject({ message: 'dismissed 2', tone: 'done' });
    expect(lastToast(mounted).options?.action).toMatchObject({ label: 'undo', key: 'u' });
  });

  it('puts every changed issue back to its status with the revision its status call returned', async () => {
    const mounted = await mount();
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.press('r');
    await settle();
    const first = patches(mounted).length;
    await undo(mounted);
    expect(patches(mounted).slice(first)).toEqual([
      { url: '/api/submissions/r1/status', body: { status: 'new', expectedRevision: 11 } },
      { url: '/api/submissions/r2/status', body: { status: 'new', expectedRevision: 12 } },
      { url: '/api/submissions/r3/status', body: { status: 'new', expectedRevision: 13 } }
    ]);
    expect(lastToast(mounted)).toMatchObject({ message: 'restored 3', tone: 'done' });
    expect(rowsOf(mounted.test.root).map((row) => row.dataset.id)).toEqual(['r1', 'r2', 'r3']);
  });

  it('sends no revision back when the status call returned none', async () => {
    const rows = ROWS;
    const mounted = await mount(rows, triage(rows, { withIssue: false }));
    await select(mounted, 'r2');
    mounted.test.press('r');
    await settle();
    await undo(mounted);
    expect(patches(mounted).at(-1)).toEqual({ url: '/api/submissions/r2/status', body: { status: 'new' } });
  });

  it('restores the status each row had, including sent to GitHub with its reference', async () => {
    const rows = [
      item('r1', { issue_revision: 4, status: 'resolved' }),
      item('r2', { issue_revision: 7, status: 'new' }),
      item('r3', { issue_revision: 2, status: 'raised', raised_ref: 'acme/app#4' })
    ];
    const mounted = await mount(rows);
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-bulk-dismiss')!.click();
    await settle();
    const first = patches(mounted).length;
    await undo(mounted);
    expect(patches(mounted).slice(first).map((request) => request.body)).toEqual([
      { status: 'resolved', expectedRevision: 11 },
      { status: 'new', expectedRevision: 12 },
      { status: 'raised', ref: 'acme/app#4', expectedRevision: 13 }
    ]);
  });

  it('undoes only the issues that changed when part of the run failed', async () => {
    const plan = triage(ROWS);
    plan.failFirst.add('r2');
    const mounted = await mount(ROWS, plan);
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.press('r');
    await settle();
    expect(lastToast(mounted)).toMatchObject({ message: 'resolved 2 · 1 failed', tone: 'done' });
    const first = patches(mounted).length;
    await undo(mounted);
    expect(patches(mounted).slice(first).map((request) => request.url)).toEqual(['/api/submissions/r1/status', '/api/submissions/r3/status']);
  });

  it('says how many could not be undone in an error toast and keeps restoring the rest', async () => {
    const plan = triage(ROWS);
    const mounted = await mount(ROWS, plan);
    await select(mounted, 'r1', 'r2', 'r3');
    mounted.test.press('r');
    await settle();
    plan.failing.add('r2');
    await undo(mounted);
    const toasts = mounted.test.calls.toasts.slice(-2);
    expect(toasts[0]).toMatchObject({ message: 'restored 2', tone: 'done' });
    expect(toasts[1]).toMatchObject({ message: "Couldn't undo 1 issue.", tone: 'error' });
  });

  it('shows only the error toast when no undo call works', async () => {
    const plan = triage(ROWS);
    const mounted = await mount(ROWS, plan);
    await select(mounted, 'r1', 'r2');
    mounted.test.press('r');
    await settle();
    plan.failing.add('r1');
    plan.failing.add('r2');
    const before = mounted.test.calls.toasts.length;
    await undo(mounted);
    expect(mounted.test.calls.toasts.slice(before)).toMatchObject([{ message: "Couldn't undo 2 issues.", tone: 'error' }]);
  });

  it('hands an auth error during undo to the shell and stops', async () => {
    const mounted = await mount(ROWS, triage(ROWS, { unauthorizedUndo: 'r1' }));
    await select(mounted, 'r1', 'r2');
    mounted.test.press('r');
    await settle();
    const first = patches(mounted).length;
    const before = mounted.test.calls.toasts.length;
    await undo(mounted);
    expect(mounted.test.calls.authErrors).toBe(1);
    expect(patches(mounted).slice(first)).toHaveLength(1);
    expect(mounted.test.calls.toasts).toHaveLength(before);
  });

  it('reloads the list before the auth hand-off when earlier undo calls worked', async () => {
    const mounted = await mount(ROWS, triage(ROWS, { unauthorizedUndo: 'r2' }));
    await select(mounted, 'r1', 'r2');
    mounted.test.press('r');
    await settle();
    const lists = mainListRequests(mounted.fixture).length;
    await undo(mounted);
    expect(mounted.test.calls.authErrors).toBe(1);
    expect(mainListRequests(mounted.fixture).length).toBeGreaterThan(lists);
  });

  it('reloads the list and the status count after the undo', async () => {
    const mounted = await mount();
    let refreshed = 0;
    mounted.test.ctx.status.refresh = async () => {
      refreshed += 1;
    };
    await select(mounted, 'r1');
    mounted.test.press('r');
    await settle();
    const afterRun = refreshed;
    expect(afterRun).toBeGreaterThan(0);
    const lists = mainListRequests(mounted.fixture).length;
    await undo(mounted);
    expect(mainListRequests(mounted.fixture).length).toBeGreaterThan(lists);
    expect(refreshed).toBeGreaterThan(afterRun);
  });

  it('gives bulk send to a tracker no undo', async () => {
    const fixture = (await import('./console-test-kit')).createFixture();
    Object.assign(fixture.responses, {
      '/api/integrations': { configured: 'github', github: { maskedToken: 'x', scopes: [] }, linear: null },
      '/api/projects/p1/github': { repo: 'acme/app', labels: [] },
      '/api/projects/p1/linear': { teamId: '' }
    });
    const mounted = await mount(ROWS, triage(ROWS), { fixture });
    await select(mounted, 'r1', 'r2');
    await settle();
    mounted.test.root.querySelector<HTMLButtonElement>('#inbox-bulk-send')!.click();
    await settle();
    expect(lastToast(mounted)).toMatchObject({ message: 'sent 2 to GitHub', tone: 'done' });
    expect(lastToast(mounted).options?.action).toBeUndefined();
  });

  it('gives a run where every call failed no undo', async () => {
    const plan = triage(ROWS);
    plan.failFirst.add('r1');
    const mounted = await mount(ROWS, plan);
    await select(mounted, 'r1');
    mounted.test.press('r');
    await settle();
    expect(lastToast(mounted).tone).toBe('error');
    expect(lastToast(mounted).options?.action).toBeUndefined();
  });
});
