import { agentLabel } from './console-agent-label';
import { AuthError, apiFetch, fetchIssues, type AccountAccess, type ManagementKey } from './api';
import { el, formatDate } from './dom';
import { createPixelTesto, type PixelTesto } from './pixel-testo';
import { formatClockSeconds, formatCount, planParts, type StatusBarData, type StatusHeartbeat, type StatusKeyHint, type StatusPlan } from './status-bar';
import { agentConnection, agentConnectionState, formatAge, type AgentConnectionState } from './ui';

export interface ConsoleVisit {
  since: string | null;
  newReports: number;
  newIssues: number;
}

export interface ConsoleStatusResponse {
  usage: { period: string; plan: string; allowance: number; submissions: number; access?: AccountAccess };
  keys: ManagementKey[] | null;
  openIssues: number | null;
  visit?: ConsoleVisit | null;
  apps: { limit: number | null };
}

export interface StatusSources {
  status(projectId: string | null): Promise<ConsoleStatusResponse>;
  openCount(projectId: string): Promise<number>;
}

export interface StatusSnapshot {
  ready: boolean;
  heartbeat: StatusHeartbeat;
  lastCheckAt: number | null;
  agent: AgentConnectionState | null;
  plan: StatusPlan | null;
  apps: { count: number; limit: number | null };
  openIssues: number | null;
  visit?: ConsoleVisit | null;
}

export interface StatusHrefs {
  agent: string;
  billing: string;
}

export interface StatusControllerOptions {
  sources: StatusSources;
  projectId: () => string | null;
  appCount: () => number;
  hrefs: () => StatusHrefs;
  onChange: (snapshot: StatusSnapshot) => void;
  onAuthError: () => void;
  signal: AbortSignal;
  onPoll?: (phase: 'start' | 'end', ok: boolean) => void;
  now?: () => number;
  intervalMs?: number;
}

export interface StatusController {
  start(): void;
  refresh(): Promise<void>;
  snapshot(): StatusSnapshot;
}

export interface StatusButton {
  element: HTMLButtonElement;
  testo: PixelTesto;
  update(snapshot: StatusSnapshot): void;
  pollStarted(): void;
  pollFinished(ok: boolean): void;
  destroy(): void;
}

export const STATUS_POLL_MS = 30_000;
export const STATUS_RETRY_SECONDS: readonly number[] = [20, 40, 80];
export const STATUS_RETRY_PAUSE_MS = 1500;

const POLL_SECONDS = STATUS_POLL_MS / 1000;
const UNLIMITED = -1;

export function defaultStatusSources(): StatusSources {
  return {
    status: (projectId) => apiFetch<ConsoleStatusResponse>('/api/console/status', projectId ? { project: projectId } : undefined),
    openCount: async (projectId) => (await fetchIssues({ project: projectId, status: 'open', perPage: '1' })).total
  };
}

export function resetDate(period: string): Date {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1));
}

export function planFromUsage(usage: ConsoleStatusResponse['usage'], billingHref: string): StatusPlan {
  const effective = usage.access?.effectivePlan;
  const plan: StatusPlan['plan'] = usage.access?.kind === 'beta' ? 'beta' : usage.plan === 'pro' || effective === 'pro' || effective === 'enterprise' ? 'pro' : 'free';
  const result: StatusPlan = {
    plan,
    used: usage.submissions,
    limit: Number.isFinite(usage.allowance) && usage.allowance >= 0 ? usage.allowance : UNLIMITED,
    resetsOn: resetDate(usage.period),
    href: billingHref
  };
  if (plan === 'beta' && usage.access?.expiresAt) result.proUntil = usage.access.expiresAt;
  return result;
}

export function agentFromKeys(keys: ReadonlyArray<ManagementKey>, nowMs: number): AgentConnectionState {
  const live = keys.filter((key) => !key.revokedAt);
  if (live.length === 0) return { kind: 'none' };
  let latest: ManagementKey | null = null;
  for (const key of live) {
    if (key.lastUsedAt && (!latest || Date.parse(key.lastUsedAt) > Date.parse(latest.lastUsedAt!))) latest = key;
  }
  if (!latest) return { kind: 'ready' };
  return agentConnectionState({ hasKey: true, agent: agentLabel(latest.client, latest.name) ?? latest.name, lastUsedMs: Date.parse(latest.lastUsedAt!), nowMs });
}

export function heartbeatText(heartbeat: StatusHeartbeat, nowMs: number): string {
  switch (heartbeat.state) {
    case 'live':
      return 'live';
    case 'paused':
      return 'paused';
    case 'stale':
      return `updated ${formatAge(nowMs - new Date(heartbeat.updatedAt).getTime())} ago`;
    case 'offline':
      return `offline · retrying in ${heartbeat.retryInSeconds} s`;
  }
}

export function heartbeatExplanation(lastCheckAt: number | null): string {
  const base = `Checks for new reports every ${POLL_SECONDS} seconds while this tab is open.`;
  return lastCheckAt === null ? base : `${base} Last check ${formatClockSeconds(lastCheckAt)}.`;
}

function shortDate(value: string | number | Date): string {
  return formatDate(new Date(value).toISOString(), { utc: true, short: true });
}

const limitReached = (plan: StatusPlan): boolean => plan.limit > 0 && plan.used >= plan.limit;

export function statusBarData(snapshot: StatusSnapshot, hrefs: StatusHrefs, keys: StatusKeyHint[]): StatusBarData {
  return {
    heartbeat: snapshot.heartbeat,
    agent: snapshot.agent ? { content: agentConnection(snapshot.agent), href: hrefs.agent } : null,
    plan: snapshot.plan,
    apps: snapshot.apps,
    keys
  };
}

function labelHeartbeat(heartbeat: StatusHeartbeat, nowMs: number): string {
  if (heartbeat.state === 'offline') return `offline, retrying in ${heartbeat.retryInSeconds} s`;
  return heartbeatText(heartbeat, nowMs);
}

function labelAgent(agent: AgentConnectionState): string {
  switch (agent.kind) {
    case 'active':
      return `${agent.agent} active ${agent.ago} ago`;
    case 'idle':
      return `${agent.agent} last active ${agent.ago} ago`;
    case 'ready':
      return 'agent key ready, not used yet';
    case 'none':
      return 'no agent';
  }
}

function labelPlan(plan: StatusPlan): string {
  if (limitReached(plan)) return 'report limit reached';
  if (plan.plan === 'beta') return `beta, pro until ${shortDate(plan.proUntil ?? plan.resetsOn)}`;
  if (plan.limit < 0) return `${formatCount(plan.used)} reports`;
  return `${formatCount(plan.used)} of ${formatCount(plan.limit)} reports`;
}

export function statusButtonLabel(snapshot: StatusSnapshot, nowMs: number): string {
  const parts = [labelHeartbeat(snapshot.heartbeat, nowMs)];
  if (snapshot.agent) parts.push(labelAgent(snapshot.agent));
  if (snapshot.plan) parts.push(labelPlan(snapshot.plan));
  return `Status: ${parts.join(', ')}`;
}

function appsText(apps: StatusSnapshot['apps']): string {
  if (apps.limit !== null && apps.limit > 1) return `${formatCount(apps.count)} of ${formatCount(apps.limit)} apps`;
  return `${formatCount(apps.count)} ${apps.count === 1 ? 'app' : 'apps'}`;
}

export function statusButton(): StatusButton {
  const testo = createPixelTesto({ size: 32 });
  const dot = el('span', { class: 'agent-status-dot', 'aria-hidden': 'true' });
  const element = el('button', { type: 'button', class: 'cx-status-button', 'aria-haspopup': 'dialog' });
  element.append(testo.element, dot);
  let state: StatusHeartbeat['state'] = 'paused';
  return {
    element,
    testo,
    update(snapshot) {
      state = snapshot.heartbeat.state;
      element.setAttribute('aria-label', statusButtonLabel(snapshot, Date.now()));
      element.setAttribute('data-state', state);
      if (state !== 'live') testo.stop();
    },
    pollStarted() {
      if (state === 'live') testo.start();
    },
    pollFinished(ok) {
      if (ok && state === 'live') testo.pulse();
      else testo.stop();
    },
    destroy() {
      testo.destroy();
    }
  };
}

export function statusSheetBody(snapshot: StatusSnapshot, hrefs: StatusHrefs, handlers: { onOpenApps: () => void }, nowMs: number): HTMLElement {
  const heartbeat = snapshot.heartbeat;
  const heartbeatClass = heartbeat.state === 'live' ? 'live' : heartbeat.state === 'offline' ? 'status-danger' : '';
  const rows: HTMLElement[] = [
    el('li', {}, [el('span', { class: heartbeatClass, text: heartbeatText(heartbeat, nowMs) }), el('p', { class: 'cx-status-note', text: heartbeatExplanation(snapshot.lastCheckAt) })])
  ];
  if (snapshot.agent) rows.push(el('li', {}, [el('a', { href: hrefs.agent, 'data-cx-nav': '' }, [agentConnection(snapshot.agent)])]));
  if (snapshot.plan) {
    const plan = planParts(snapshot.plan);
    rows.push(el('li', {}, [el('a', { class: 'status-plan', href: hrefs.billing, 'data-cx-nav': '', 'data-state': plan.state }, plan.nodes as HTMLElement[])]));
  }
  const apps = el('button', { type: 'button', text: `${appsText(snapshot.apps)} · switch app` });
  apps.addEventListener('click', () => handlers.onOpenApps());
  rows.push(el('li', {}, [apps]));
  return el('ul', { class: 'cx-status-rows' }, rows);
}

export function createStatusController(options: StatusControllerOptions): StatusController {
  const now = options.now ?? Date.now;
  const intervalMs = options.intervalMs ?? STATUS_POLL_MS;
  const state: StatusSnapshot = {
    ready: false,
    heartbeat: { state: 'paused' },
    lastCheckAt: null,
    agent: null,
    plan: null,
    apps: { count: options.appCount(), limit: null },
    openIssues: null,
    visit: null
  };
  let failures = 0;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let inFlight: Promise<void> | null = null;
  let followUp: Promise<void> | null = null;
  let flightProject: string | null = null;
  let stopped = false;
  let started = false;
  let visitProject: string | null = null;

  const snapshot = (): StatusSnapshot => ({
    ...state,
    apps: { ...state.apps },
    visit: state.visit && visitProject !== null && visitProject === options.projectId() ? { ...state.visit } : null
  });
  const emit = (): void => {
    if (!stopped) options.onChange(snapshot());
  };

  function clearTimers(): void {
    if (pollTimer !== null) clearTimeout(pollTimer);
    if (tickTimer !== null) clearInterval(tickTimer);
    pollTimer = null;
    tickTimer = null;
  }

  function stop(): void {
    stopped = true;
    clearTimers();
    document.removeEventListener('visibilitychange', onVisibility);
  }

  function schedule(): void {
    clearTimers();
    if (stopped || !started || document.hidden) return;
    if (state.heartbeat.state === 'offline') {
      tickTimer = setInterval(() => {
        const heartbeat = state.heartbeat;
        if (heartbeat.state !== 'offline') return;
        if (heartbeat.retryInSeconds <= 1) {
          void poll();
          return;
        }
        state.heartbeat = { ...heartbeat, retryInSeconds: heartbeat.retryInSeconds - 1 };
        emit();
      }, 1000);
      return;
    }
    pollTimer = setTimeout(() => void poll(), intervalMs);
  }

  function poll(): Promise<void> {
    if (inFlight) return inFlight;
    flightProject = options.projectId();
    inFlight = runPoll().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function runPoll(): Promise<void> {
    clearTimers();
    options.onPoll?.('start', true);
    const projectId = options.projectId();
    let [outcome] = await Promise.allSettled([options.sources.status(projectId)]);
    if (stopped) return;
    if (outcome.status === 'rejected' && !(outcome.reason instanceof AuthError) && !document.hidden) {
      await new Promise<void>((resolve) => setTimeout(resolve, STATUS_RETRY_PAUSE_MS));
      if (stopped) return;
      if (!document.hidden) [outcome] = await Promise.allSettled([options.sources.status(projectId)]);
      if (stopped) return;
    }
    if (outcome.status === 'rejected' && outcome.reason instanceof AuthError) {
      stop();
      options.onAuthError();
      return;
    }
    const at = now();
    const ok = outcome.status === 'fulfilled';
    if (outcome.status === 'fulfilled') {
      const response = outcome.value;
      state.plan = planFromUsage(response.usage, options.hrefs().billing);
      state.agent = response.keys === null ? null : agentFromKeys(response.keys, at);
      state.apps.limit = response.apps.limit;
      const activeNow = options.projectId();
      if (!activeNow) {
        state.openIssues = null;
        state.visit = null;
      } else if (activeNow === projectId) {
        state.openIssues = response.openIssues;
        state.visit = response.visit ?? null;
        visitProject = projectId;
      }
      state.lastCheckAt = at;
      state.heartbeat = { state: 'live', lastCheckAt: at };
      failures = 0;
    } else if (!document.hidden) {
      failures += 1;
      state.heartbeat = { state: 'offline', retryInSeconds: STATUS_RETRY_SECONDS[Math.min(failures - 1, 2)], ...(state.lastCheckAt === null ? {} : { lastCheckAt: state.lastCheckAt }) };
    }
    if (document.hidden) state.heartbeat = pausedHeartbeat();
    state.apps.count = options.appCount();
    state.ready = true;
    options.onPoll?.('end', ok);
    emit();
    schedule();
  }

  function pausedHeartbeat(): StatusHeartbeat {
    return { state: 'paused', ...(state.lastCheckAt === null ? {} : { lastCheckAt: state.lastCheckAt }) };
  }

  function pause(): void {
    clearTimers();
    state.heartbeat = pausedHeartbeat();
    state.ready = true;
    emit();
  }

  function onVisibility(): void {
    if (!started) return;
    if (document.hidden) pause();
    else void poll();
  }

  options.signal.addEventListener('abort', stop, { once: true });
  document.addEventListener('visibilitychange', onVisibility, { signal: options.signal });

  return {
    start() {
      if (started || stopped) return;
      started = true;
      if (document.hidden) pause();
      else void poll();
    },
    refresh() {
      if (stopped) return Promise.resolve();
      if (inFlight) {
        if (options.projectId() === flightProject) return inFlight;
        followUp ??= inFlight.then(() => {
          followUp = null;
          return stopped ? undefined : poll();
        });
        return followUp;
      }
      clearTimers();
      return poll();
    },
    snapshot
  };
}
