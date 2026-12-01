// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

type Status = typeof import('./console-status');
let status: Status;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  status = await import('./console-status');
});

const usage = { period: '2026-10', plan: 'free', allowance: 100, submissions: 1 };

interface Pending {
  project: string | null;
  resolve: (value: number) => void;
}

async function flush(): Promise<void> {
  for (let round = 0; round < 20; round++) await Promise.resolve();
}

function build(counts: Record<string, number>, state: { active: string | null }) {
  const pending: Pending[] = [];
  const statusCalls: Array<string | null> = [];
  const snapshots: Array<number | null> = [];
  const controller = new AbortController();
  const poller = status.createStatusController({
    sources: {
      status: (project) =>
        new Promise((resolve) => {
          statusCalls.push(project);
          pending.push({ project, resolve: (openIssues) => resolve({ usage, keys: null, openIssues, apps: { limit: 5 } }) });
        }),
      openCount: async () => 0
    },
    projectId: () => state.active,
    appCount: () => 2,
    hrefs: () => ({ agent: '/agent', billing: '/billing' }),
    onChange: (snapshot) => snapshots.push(snapshot.openIssues),
    onAuthError: () => undefined,
    signal: controller.signal
  });
  const answer = async (): Promise<void> => {
    await flush();
    for (const request of pending.splice(0)) request.resolve(counts[request.project!]);
    await flush();
  };
  return { poller, controller, answer, pending, statusCalls, snapshots };
}

describe('status poll when the app changes while a request is in flight', () => {
  it('shows the new app open count once refresh settles, not the count of the app the poll started for', async () => {
    const state: { active: string | null } = { active: 'a' };
    const { poller, controller, answer } = build({ a: 5, b: 9 }, state);
    poller.start();
    await flush();
    state.active = 'b';
    let settled = false;
    const refreshed = poller.refresh().then(() => {
      settled = true;
    });
    await answer();
    await answer();
    await refreshed;
    expect(settled).toBe(true);
    expect(poller.snapshot().openIssues).toBe(9);
    controller.abort();
  });

  it('never publishes the open count of the app the poll started for after the app changed', async () => {
    const state: { active: string | null } = { active: 'a' };
    const { poller, controller, answer, snapshots } = build({ a: 5, b: 9 }, state);
    poller.start();
    await flush();
    state.active = 'b';
    void poller.refresh();
    await answer();
    expect(snapshots.every((count) => count !== 5)).toBe(true);
    await answer();
    expect(poller.snapshot().openIssues).toBe(9);
    controller.abort();
  });

  it('clears the open count when the active app becomes none while a poll for an app is in flight', async () => {
    const state: { active: string | null } = { active: 'a' };
    const { poller, controller, answer } = build({ a: 5 }, state);
    poller.start();
    await answer();
    expect(poller.snapshot().openIssues).toBe(5);
    const next = poller.refresh();
    await Promise.resolve();
    state.active = null;
    await answer();
    await next;
    expect(poller.snapshot().openIssues).toBeNull();
    controller.abort();
  });

  it('runs one follow-up poll for several refreshes that arrive after the app changed', async () => {
    const state: { active: string | null } = { active: 'a' };
    const { poller, controller, answer, pending, statusCalls } = build({ a: 5, b: 9 }, state);
    poller.start();
    await flush();
    state.active = 'b';
    const first = poller.refresh();
    const second = poller.refresh();
    expect(first).toBe(second);
    await answer();
    expect(pending.length).toBe(1);
    expect(pending[0].project).toBe('b');
    expect(statusCalls).toEqual(['a', 'b']);
    await answer();
    await first;
    expect(poller.snapshot().openIssues).toBe(9);
    controller.abort();
  });

  it('still joins the poll in flight when the app and the plan flag are unchanged', async () => {
    const state: { active: string | null } = { active: 'a' };
    const { poller, controller, answer, statusCalls } = build({ a: 5 }, state);
    poller.start();
    await flush();
    const first = poller.refresh();
    expect(poller.refresh()).toBe(first);
    await answer();
    await first;
    expect(statusCalls).toEqual(['a']);
    controller.abort();
  });
});
