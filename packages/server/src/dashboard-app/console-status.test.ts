// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManagementKey } from './api';
import type { ConsoleStatusResponse, StatusSnapshot, StatusSources } from './console-status';
import type { StatusPlan } from './status-bar';

let cs: typeof import('./console-status');
let AuthError: typeof import('./api').AuthError;

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  cs = await import('./console-status');
  ({ AuthError } = await import('./api'));
});

const NOW = Date.UTC(2026, 9, 18, 12, 0, 0);
const hrefs = { agent: '#/agent', billing: '#/billing' };

function usage(over: Record<string, unknown> = {}): ConsoleStatusResponse['usage'] {
  return { period: '2026-10', plan: 'free', allowance: 100, submissions: 15, ...over } as ConsoleStatusResponse['usage'];
}

function statusResponse(over: Partial<ConsoleStatusResponse> = {}): ConsoleStatusResponse {
  return { usage: usage(), keys: [key({ lastUsedAt: agoIso(60_000) })], openIssues: 7, apps: { limit: 10 }, ...over };
}

function key(over: Partial<ManagementKey> = {}): ManagementKey {
  return { id: 'k1', name: 'claude-code', prefix: 'tk_', createdAt: '2026-10-01T00:00:00Z', lastUsedAt: null, revokedAt: null, ...over };
}

const agoIso = (ms: number): string => new Date(NOW - ms).toISOString();

function plan(over: Partial<StatusPlan> = {}): StatusPlan {
  return { plan: 'free', used: 15, limit: 100, resetsOn: new Date(Date.UTC(2026, 10, 1)), href: '#/billing', ...over };
}

function snapshot(over: Partial<StatusSnapshot> = {}): StatusSnapshot {
  return { ready: true, heartbeat: { state: 'live' }, lastCheckAt: null, agent: { kind: 'active', agent: 'claude-code', ago: '2 min' }, plan: plan(), apps: { count: 1, limit: null }, openIssues: null, ...over };
}

const planText = (value: StatusPlan): string => cs.statusSheetBody(snapshot({ plan: value }), hrefs, { onOpenApps: () => undefined }, NOW).querySelector('.status-plan')!.textContent!;

describe('resetDate', () => {
  it('returns the first of the next month in UTC', () => {
    expect(cs.resetDate('2026-10').toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(cs.resetDate('2026-12').toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('planFromUsage', () => {
  it('maps free, pro and beta', () => {
    expect(cs.planFromUsage(usage(), '#/b')).toMatchObject({ plan: 'free', used: 15, limit: 100, href: '#/b' });
    expect(cs.planFromUsage(usage({ plan: 'pro' }), '#/b').plan).toBe('pro');
    expect(cs.planFromUsage(usage({ access: { kind: 'paid', effectivePlan: 'pro' } }), '#/b').plan).toBe('pro');
    const beta = cs.planFromUsage(usage({ access: { kind: 'beta', effectivePlan: 'pro', expiresAt: '2026-12-31T00:00:00Z' } }), '#/b');
    expect(beta).toMatchObject({ plan: 'beta', proUntil: '2026-12-31T00:00:00Z' });
    expect(cs.planFromUsage(usage({ access: { kind: 'beta', effectivePlan: 'pro', expiresAt: null } }), '#/b').proUntil).toBeUndefined();
  });

  it('treats internal and enterprise accounts as unlimited pro', () => {
    for (const access of [{ internal: true, effectivePlan: 'enterprise' }, { kind: 'enterprise', effectivePlan: 'enterprise' }]) {
      const mapped = cs.planFromUsage(usage({ allowance: -1, submissions: 5, access }), '#/b');
      expect(mapped).toMatchObject({ plan: 'pro', limit: -1 });
      expect(planText(mapped)).toBe('pro · 5 reports');
      expect(cs.statusButtonLabel(snapshot({ plan: mapped }), NOW)).toContain(', 5 reports');
    }
    expect(cs.planFromUsage(usage({ allowance: undefined }), '#/b').limit).toBe(-1);
  });
});

describe('agentFromKeys', () => {
  it('maps key lists to connection states', () => {
    expect(cs.agentFromKeys([], NOW)).toEqual({ kind: 'none' });
    expect(cs.agentFromKeys([key({ revokedAt: '2026-10-02T00:00:00Z', lastUsedAt: agoIso(1000) })], NOW)).toEqual({ kind: 'none' });
    expect(cs.agentFromKeys([key()], NOW)).toEqual({ kind: 'ready' });
    expect(cs.agentFromKeys([key({ lastUsedAt: agoIso(2 * 60_000) })], NOW)).toEqual({ kind: 'active', agent: 'claude-code', ago: '2 min' });
    expect(cs.agentFromKeys([key({ lastUsedAt: agoIso(3 * 86_400_000) })], NOW)).toMatchObject({ kind: 'idle', ago: '3 d' });
  });

  it('uses the most recently used key', () => {
    const state = cs.agentFromKeys([key({ id: 'a', name: 'old', lastUsedAt: agoIso(86_400_000) }), key({ id: 'b', name: 'new', lastUsedAt: agoIso(60_000) }), key({ id: 'c', name: 'unused' })], NOW);
    expect(state).toMatchObject({ kind: 'active', agent: 'new' });
  });
});

describe('agent slug', () => {
  it('names the latest key by its connect client and falls back to the key name', () => {
    expect(cs.agentFromKeys([key({ name: 'triage 2026-10-16', client: 'codex', lastUsedAt: agoIso(60_000) })], NOW)).toMatchObject({ kind: 'active', agent: 'codex' });
    expect(cs.agentFromKeys([key({ name: 'triage 2026-10-16', client: 'other', lastUsedAt: agoIso(60_000) })], NOW)).toMatchObject({ agent: 'triage 2026-10-16' });
    expect(cs.agentFromKeys([key({ name: 'triage 2026-10-16', client: null, lastUsedAt: agoIso(60_000) })], NOW)).toMatchObject({ agent: 'triage 2026-10-16' });
  });
});

describe('text helpers', () => {
  it('formats the heartbeat', () => {
    expect(cs.heartbeatText({ state: 'live' }, NOW)).toBe('live');
    expect(cs.heartbeatText({ state: 'paused' }, NOW)).toBe('paused');
    expect(cs.heartbeatText({ state: 'stale', updatedAt: NOW - 5 * 60_000 }, NOW)).toBe('updated 5 min ago');
    expect(cs.heartbeatText({ state: 'offline', retryInSeconds: 20 }, NOW)).toBe('offline · retrying in 20 s');
  });

  it('explains the heartbeat', () => {
    expect(cs.heartbeatExplanation(null)).toBe('Checks for new reports every 30 seconds while this tab is open.');
    const at = new Date(2026, 9, 18, 14, 2, 11).getTime();
    expect(cs.heartbeatExplanation(at)).toBe('Checks for new reports every 30 seconds while this tab is open. Last check 14:02:11.');
  });

  it('formats the plan in every form', () => {
    expect(planText(plan({ plan: 'free', used: 1500, limit: 2000 }))).toBe('free · 1,500/2,000 reports this month');
    expect(planText(plan({ plan: 'pro', used: 1500, limit: 20000 }))).toBe('pro · 1,500/20,000 reports');
    expect(planText(plan({ plan: 'beta', proUntil: '2026-12-31T00:00:00Z' }))).toBe('beta · pro until Dec 31');
    expect(planText(plan({ used: 100, limit: 100 }))).toBe('limit reached · resets Nov 1');
    expect(planText(plan({ plan: 'free', used: 2, limit: -1 }))).toBe('free · 2 reports this month');
  });

  it('builds the status button label', () => {
    expect(cs.statusButtonLabel(snapshot(), NOW)).toBe('Status: live, claude-code active 2 min ago, 15 of 100 reports');
    expect(cs.statusButtonLabel(snapshot({ agent: null }), NOW)).toBe('Status: live, 15 of 100 reports');
    expect(cs.statusButtonLabel(snapshot({ plan: null }), NOW)).toBe('Status: live, claude-code active 2 min ago');
    expect(cs.statusButtonLabel(snapshot({ heartbeat: { state: 'offline', retryInSeconds: 40 }, agent: { kind: 'none' }, plan: plan({ used: 100 }) }), NOW)).toBe('Status: offline, retrying in 40 s, no agent, report limit reached');
    expect(cs.statusButtonLabel(snapshot({ agent: { kind: 'ready' } }), NOW)).toContain('agent key ready, not used yet');
    expect(cs.statusButtonLabel(snapshot({ agent: { kind: 'idle', agent: 'x', ago: '3 d' } }), NOW)).toContain('x last active 3 d ago');
  });
});

describe('statusBarData', () => {
  it('passes a plain agent node and hides missing segments', () => {
    const full = cs.statusBarData(snapshot(), hrefs, []);
    expect(full.agent!.href).toBe('#/agent');
    expect((full.agent!.content as HTMLElement).tagName).toBe('SPAN');
    const bare = cs.statusBarData(snapshot({ agent: null, plan: null }), hrefs, []);
    expect(bare.agent).toBeNull();
    expect(bare.plan).toBeNull();
  });
});

describe('status controller', () => {
  let abort: AbortController;
  let changes: StatusSnapshot[];
  let sources: { status: ReturnType<typeof vi.fn>; openCount: ReturnType<typeof vi.fn> };
  let projectId: string | null;
  let onAuthError: ReturnType<typeof vi.fn>;
  let onPoll: ReturnType<typeof vi.fn>;
  let hidden: boolean;

  function create(): ReturnType<typeof cs.createStatusController> {
    return cs.createStatusController({
      sources: sources as unknown as StatusSources,
      projectId: () => projectId,
      appCount: () => 2,
      hrefs: () => hrefs,
      onChange: (next) => changes.push(next),
      onAuthError,
      signal: abort.signal,
      onPoll,
      now: () => Date.now()
    });
  }

  const last = (): StatusSnapshot => changes[changes.length - 1];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    abort = new AbortController();
    changes = [];
    projectId = 'p1';
    hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    onAuthError = vi.fn();
    onPoll = vi.fn();
    sources = {
      status: vi.fn().mockResolvedValue(statusResponse()),
      openCount: vi.fn().mockResolvedValue(7)
    };
  });

  afterEach(() => {
    abort.abort();
    vi.useRealTimers();
  });

  it('starts idle and polls on start', async () => {
    const controller = create();
    expect(controller.snapshot()).toMatchObject({ ready: false, heartbeat: { state: 'paused' }, agent: null, plan: null, apps: { count: 2, limit: null }, openIssues: null });
    expect(sources.status).not.toHaveBeenCalled();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources.status).toHaveBeenCalledTimes(1);
    expect(last()).toMatchObject({ ready: true, heartbeat: { state: 'live' }, openIssues: 7, apps: { count: 2, limit: 10 } });
    expect(last().agent).toMatchObject({ kind: 'active' });
    expect(last().plan).toMatchObject({ plan: 'free', used: 15 });
    expect(onPoll.mock.calls).toEqual([['start', true], ['end', true]]);
  });

  it('polls again after 30 seconds with one request per poll', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(sources.status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sources.status).toHaveBeenCalledTimes(2);
    await controller.refresh();
    expect(sources.status).toHaveBeenCalledTimes(3);
    expect(sources.openCount).not.toHaveBeenCalled();
  });

  it('carries the visit of the active app and nothing without one', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(last().visit).toBeNull();
    const visit = { since: '2026-10-17T09:00:00.000Z', newReports: 4, newIssues: 3 };
    sources.status.mockResolvedValue(statusResponse({ visit }));
    await controller.refresh();
    expect(last().visit).toEqual(visit);
    expect(controller.snapshot().visit).not.toBe(last().visit);
    sources.status.mockResolvedValue(statusResponse({ visit: { since: null, newReports: 0, newIssues: 0 } }));
    await controller.refresh();
    expect(last().visit).toEqual({ since: null, newReports: 0, newIssues: 0 });
    projectId = null;
    await controller.refresh();
    expect(last().visit).toBeNull();
  });

  it('shows no visit for another app until that app has been polled', async () => {
    const visit = { since: '2026-10-17T09:00:00.000Z', newReports: 4, newIssues: 3 };
    sources.status.mockResolvedValue(statusResponse({ visit }));
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.snapshot().visit).toEqual(visit);
    projectId = 'p2';
    expect(controller.snapshot().visit).toBeNull();
    sources.status.mockResolvedValue(statusResponse({ visit: { since: '2026-10-18T09:00:00.000Z', newReports: 1, newIssues: 1 } }));
    await controller.refresh();
    expect(controller.snapshot().visit).toEqual({ since: '2026-10-18T09:00:00.000Z', newReports: 1, newIssues: 1 });
    projectId = 'p1';
    expect(controller.snapshot().visit).toBeNull();
  });

  it('takes the app limit from every response, including null', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(last().apps.limit).toBe(10);
    sources.status.mockResolvedValue(statusResponse({ apps: { limit: null } }));
    await controller.refresh();
    expect(last().apps.limit).toBeNull();
    sources.status.mockResolvedValue(statusResponse({ apps: { limit: 1 } }));
    await controller.refresh();
    expect(last().apps.limit).toBe(1);
  });

  it('asks for the active app, or for none', async () => {
    projectId = null;
    sources.status.mockResolvedValue(statusResponse({ openIssues: null }));
    create().start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources.status).toHaveBeenCalledWith(null);
    expect(last().openIssues).toBeNull();
    abort.abort();
    abort = new AbortController();
    projectId = 'p9';
    sources.status.mockResolvedValue(statusResponse());
    create().start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources.status).toHaveBeenLastCalledWith('p9');
    expect(last().openIssues).toBe(7);
  });

  it('retries once after the pause when a poll fails', async () => {
    sources.status.mockRejectedValueOnce(new Error('down'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS - 1);
    expect(sources.status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sources.status).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sources.status).toHaveBeenCalledTimes(2);
  });

  it('backs off 20, 40, 80, 80 seconds and recovers', async () => {
    sources.status.mockRejectedValue(new Error('down'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS);
    expect(last().heartbeat).toMatchObject({ state: 'offline', retryInSeconds: 20 });
    expect(onPoll).toHaveBeenLastCalledWith('end', false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(last().heartbeat).toMatchObject({ retryInSeconds: 19 });
    await vi.advanceTimersByTimeAsync(18_000);
    expect(sources.status).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sources.status).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS);
    expect(sources.status).toHaveBeenCalledTimes(4);
    expect(last().heartbeat).toMatchObject({ retryInSeconds: 40 });
    await vi.advanceTimersByTimeAsync(40_000 + cs.STATUS_RETRY_PAUSE_MS);
    expect(sources.status).toHaveBeenCalledTimes(6);
    expect(last().heartbeat).toMatchObject({ retryInSeconds: 80 });
    await vi.advanceTimersByTimeAsync(80_000 + cs.STATUS_RETRY_PAUSE_MS);
    expect(sources.status).toHaveBeenCalledTimes(8);
    expect(last().heartbeat).toMatchObject({ retryInSeconds: 80 });
    sources.status.mockResolvedValue(statusResponse());
    await vi.advanceTimersByTimeAsync(80_000);
    expect(last().heartbeat.state).toBe('live');
  });

  it('stays live when one usage request fails and the retry succeeds', async () => {
    sources.status.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS - 1);
    expect(changes).toHaveLength(0);
    expect(sources.status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sources.status).toHaveBeenCalledTimes(2);
    expect(changes).toHaveLength(1);
    expect(last().heartbeat).toMatchObject({ state: 'live' });
    expect(onPoll.mock.calls).toEqual([['start', true], ['end', true]]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sources.status).toHaveBeenCalledTimes(3);
    sources.status.mockRejectedValueOnce(new Error('down'));
    await vi.advanceTimersByTimeAsync(30_000 + cs.STATUS_RETRY_PAUSE_MS);
    expect(last().heartbeat.state).toBe('live');
    sources.status.mockRejectedValue(new Error('down'));
    await vi.advanceTimersByTimeAsync(30_000 + cs.STATUS_RETRY_PAUSE_MS);
    expect(last().heartbeat).toMatchObject({ state: 'offline', retryInSeconds: 20 });
  });

  it('never asks for usage, keys or the plan separately', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    await controller.refresh();
    expect(Object.keys(sources)).toEqual(['status', 'openCount']);
  });

  it('goes offline with 20 seconds when the retry fails too', async () => {
    sources.status.mockRejectedValue(new Error('down'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS);
    expect(sources.status).toHaveBeenCalledTimes(2);
    expect(last().heartbeat).toMatchObject({ state: 'offline', retryInSeconds: 20 });
    expect(onPoll).toHaveBeenLastCalledWith('end', false);
  });

  it('reports an auth error from the first usage request without a retry', async () => {
    sources.status.mockRejectedValue(new AuthError('no'));
    create().start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onAuthError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    expect(changes).toHaveLength(0);
  });

  it('makes no further request and no change when stopped during the retry pause', async () => {
    sources.status.mockRejectedValue(new Error('down'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS / 2);
    abort.abort();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    expect(changes).toHaveLength(0);
    expect(onAuthError).not.toHaveBeenCalled();
  });

  it('skips the retry when the tab goes hidden during the pause', async () => {
    sources.status.mockRejectedValueOnce(new Error('down'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS / 2);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    expect(last().heartbeat.state).toBe('paused');
  });

  it('does not count a failure when the retry was skipped for a hidden tab', async () => {
    sources.status.mockRejectedValue(new Error('down'));
    create().start();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS / 2);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS);
    expect(last().heartbeat.state).toBe('paused');
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS);
    expect(last().heartbeat).toMatchObject({ state: 'offline', retryInSeconds: 20 });
  });

  it('has no agent for members', async () => {
    sources.status.mockResolvedValue(statusResponse({ keys: null }));
    create().start();
    await vi.advanceTimersByTimeAsync(0);
    expect(last().agent).toBeNull();
  });

  it('keeps the previous agent and plan when a poll fails', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    sources.status.mockRejectedValue(new Error('x'));
    const refreshed = controller.refresh();
    await vi.advanceTimersByTimeAsync(cs.STATUS_RETRY_PAUSE_MS);
    await refreshed;
    expect(last().agent).toMatchObject({ kind: 'active' });
    expect(last().plan).toMatchObject({ used: 15 });
    expect(last().heartbeat.state).toBe('offline');
  });

  it('stops on an auth error', async () => {
    sources.status.mockRejectedValue(new AuthError('no'));
    create().start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onAuthError).toHaveBeenCalledTimes(1);
    expect(changes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
  });

  it('pauses while hidden and polls at once when visible', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(last().heartbeat.state).toBe('paused');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(sources.status).toHaveBeenCalledTimes(2);
    expect(last().heartbeat.state).toBe('live');
  });

  it('publishes paused, not live, when a poll resolves while the tab is hidden', async () => {
    let resolveUsage: (value: ConsoleStatusResponse) => void = () => undefined;
    sources.status.mockReturnValueOnce(new Promise<ConsoleStatusResponse>((resolve) => { resolveUsage = resolve; }));
    create().start();
    hidden = true;
    resolveUsage(statusResponse());
    await vi.advanceTimersByTimeAsync(0);
    expect(last().heartbeat).toMatchObject({ state: 'paused' });
    expect(last().heartbeat).toHaveProperty('lastCheckAt');
    expect(last().plan).not.toBeNull();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(last().heartbeat.state).toBe('live');
  });

  it('does not poll on a visibility change before it starts', async () => {
    create();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).not.toHaveBeenCalled();
    expect(onPoll).not.toHaveBeenCalled();
  });

  it('does not keep polling after a refresh when it was never started', async () => {
    const controller = create();
    await controller.refresh();
    expect(sources.status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
  });

  it('only pauses when started while hidden', async () => {
    hidden = true;
    create().start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources.status).not.toHaveBeenCalled();
    expect(last()).toMatchObject({ ready: true, heartbeat: { state: 'paused' } });
  });

  it('shares an in-flight poll', async () => {
    const controller = create();
    controller.start();
    const first = controller.refresh();
    expect(controller.refresh()).toBe(first);
    await first;
    expect(sources.status).toHaveBeenCalledTimes(1);
  });

  it('goes quiet after abort', async () => {
    const controller = create();
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    const count = changes.length;
    abort.abort();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources.status).toHaveBeenCalledTimes(1);
    expect(changes).toHaveLength(count);
  });

  it('does not report a poll that resolves after abort', async () => {
    create().start();
    abort.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(changes).toHaveLength(0);
  });
});

describe('statusButton', () => {
  it('follows the snapshot and hides its decoration', () => {
    const button = cs.statusButton();
    button.update(snapshot());
    expect(button.element.className).toBe('cx-status-button');
    expect(button.element.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.element.getAttribute('data-state')).toBe('live');
    expect(button.element.getAttribute('aria-label')).toMatch(/^Status: live, claude-code active 2 min ago, 15 of 100 reports$/);
    expect(button.testo.element.getAttribute('aria-hidden')).toBe('true');
    expect(button.element.querySelector('.agent-status-dot')!.getAttribute('aria-hidden')).toBe('true');
    button.pollStarted();
    button.pollFinished(true);
    button.update(snapshot({ heartbeat: { state: 'offline', retryInSeconds: 20 } }));
    expect(button.element.getAttribute('data-state')).toBe('offline');
    button.destroy();
  });
});

describe('statusSheetBody', () => {
  it('renders four rows with links and the apps button', () => {
    const onOpenApps = vi.fn();
    const body = cs.statusSheetBody(snapshot({ apps: { count: 3, limit: 10 } }), hrefs, { onOpenApps }, NOW);
    expect(body.className).toBe('cx-status-rows');
    const rows = body.children;
    expect(rows).toHaveLength(4);
    expect(rows[0].querySelector('.live')!.textContent).toBe('live');
    expect(rows[0].querySelector('p.cx-status-note')).not.toBeNull();
    const links = body.querySelectorAll('a');
    expect(links[0].getAttribute('href')).toBe('#/agent');
    expect(links[1].getAttribute('href')).toBe('#/billing');
    for (const link of links) expect(link.hasAttribute('data-cx-nav')).toBe(true);
    expect(links[0].querySelector('a')).toBeNull();
    const apps = body.querySelector('button')!;
    expect(apps.textContent).toBe('3 of 10 apps · switch app');
    apps.click();
    expect(onOpenApps).toHaveBeenCalledTimes(1);
  });

  it('shows the usage meter on the plan row and marks the limit', () => {
    const open = cs.statusSheetBody(snapshot({ plan: plan({ used: 50, limit: 100 }) }), hrefs, { onOpenApps: () => undefined }, NOW);
    const link = open.querySelector('.status-plan')!;
    expect(link.getAttribute('data-state')).toBe('free');
    expect(link.querySelector('.status-meter')).not.toBeNull();
    expect((link.querySelector('.status-meter-fill') as HTMLElement).style.width).toBe('50%');
    const full = cs.statusSheetBody(snapshot({ plan: plan({ used: 100, limit: 100 }) }), hrefs, { onOpenApps: () => undefined }, NOW);
    expect(full.querySelector('.status-plan')!.getAttribute('data-state')).toBe('limit');
    expect(full.querySelector('.status-plan .status-meter')).not.toBeNull();
    const pro = cs.statusSheetBody(snapshot({ plan: plan({ plan: 'pro', used: 3, limit: 100 }) }), hrefs, { onOpenApps: () => undefined }, NOW);
    expect(pro.querySelector('.status-plan .status-meter')).toBeNull();
  });

  it('omits missing rows and marks offline', () => {
    const body = cs.statusSheetBody(snapshot({ agent: null, plan: null, heartbeat: { state: 'offline', retryInSeconds: 20 } }), hrefs, { onOpenApps: () => undefined }, NOW);
    expect(body.children).toHaveLength(2);
    expect(body.querySelector('.status-danger')).not.toBeNull();
    expect(body.querySelector('button')!.textContent).toBe('1 app · switch app');
  });
});
