import { vi } from 'vitest';
import type { ConsoleScreenSet } from './console-screen';

type ObserverCallback = (records: never[], observer: PollingMutationObserver) => void;

class PollingMutationObserver {
  private readonly timers = new Map<Node, ReturnType<typeof setInterval>>();

  constructor(private readonly callback: ObserverCallback) {}

  observe(target: Node): void {
    const current = this.timers.get(target);
    if (current !== undefined) clearInterval(current);
    const read = (): string => (target as Element).innerHTML ?? '';
    let last = read();
    this.timers.set(target, setInterval(() => {
      const next = read();
      if (next === last) return;
      last = next;
      this.callback([], this);
    }, vi.isFakeTimers() ? 50 : 2));
  }

  disconnect(): void {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
  }

  takeRecords(): never[] {
    return [];
  }
}

export function installPollingObserver(): void {
  globalThis.MutationObserver = PollingMutationObserver as unknown as typeof MutationObserver;
}

installPollingObserver();

export interface RecordedRequest {
  url: string;
  method: string;
  body: unknown;
}

export interface FixtureRequest {
  method: string;
  url: URL;
  body: unknown;
}

export interface FixtureReply {
  status: number;
  data: unknown;
}

export interface Fixture {
  email: string;
  userId: string;
  signedIn: boolean;
  projects: Array<Record<string, unknown>>;
  access: Record<string, unknown>;
  usage: Record<string, unknown>;
  plan: Record<string, unknown>;
  keys: Array<Record<string, unknown>>;
  issues: Array<Record<string, unknown>>;
  openIssues: number | null;
  failProjectsWith: unknown;
  createError: { status: number; data: unknown } | null;
  projectsStatus: number | null;
  requests: RecordedRequest[];
  held: Array<{ match: string; release: () => void; answer: (status: number, body: unknown) => void }>;
  hold: string[];
  responses: Record<string, unknown>;
  failPaths: string[];
  route?: (request: FixtureRequest) => FixtureReply | undefined;
}

export const PROJECT = { id: 'p1', name: 'Demo', created_at: '2026-01-01T00:00:00Z', turnstile_source: null, notify_new: true, notify_high_severity: true, notify_failed_distill: true };

export function issue(id: string, title = `Report ${id}`): Record<string, unknown> {
  return {
    id,
    project: 'Demo',
    category: 'bug',
    severity: 'high',
    title,
    raw_preview: `${title} raw`,
    url: null,
    has_screenshot: false,
    has_replay: false,
    status: 'new',
    raised_ref: null,
    created_at: '2026-10-01T00:00:00Z',
    console_issue: false,
    issue_id: `i-${id}`,
    issue_revision: 1,
    report_count: 1,
    analysis_outdated: false
  };
}

export function createFixture(overrides: Partial<Fixture> = {}): Fixture {
  return {
    email: 'dev@example.com',
    userId: 'u1',
    signedIn: true,
    projects: [{ ...PROJECT }],
    access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'owner', ownerEmail: null },
    usage: { period: '2026-10', plan: 'free', allowance: 100, submissions: 2, overageSubmissions: 0, storage: { usedBytes: 0, quotaBytes: 104857600, objectCount: 0 }, balanceMicros: 0, projects: [], history: [] },
    plan: { plan: 'free', limits: { projects: 10, storageBytes: 104857600 }, usage: { projects: 1, storageBytes: 0, objects: 0 } },
    keys: [],
    issues: [],
    openIssues: null,
    failProjectsWith: undefined,
    createError: null,
    projectsStatus: null,
    requests: [],
    held: [],
    hold: [],
    responses: {},
    failPaths: [],
    ...overrides
  };
}

const NO_CREDIT = { availableMicros: 0, reservedMicros: 0, grantedMicros: 0, spentMicros: 0, nextExpiresAt: null, grants: [] };

const NO_OFFERS = {
  ownerId: 'u1',
  workspace: { ownerId: 'u1', promotionalCredit: NO_CREDIT },
  promotionalCredit: NO_CREDIT,
  referral: null,
  sharing: { eligible: false, code: null, displayName: null, rewardedThisMonth: 0, referrals: [] }
};

function response(status: number, data: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => '' } as unknown as Response;
}

function listOf(fixture: Fixture, url: URL): unknown {
  const perPage = url.searchParams.get('perPage');
  const total = perPage === '1' && fixture.openIssues !== null ? fixture.openIssues : fixture.issues.length;
  const items = perPage === '1' ? [] : fixture.issues;
  return {
    items,
    ids: items.map((item) => item.id),
    total,
    reportTotal: total,
    page: Number(url.searchParams.get('page')) || 1,
    perPage: Number(perPage) || 25,
    stats: { total, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} }
  };
}

function statusBody(fixture: Fixture, url: URL): FixtureReply {
  const { period, plan, allowance, submissions, access } = fixture.usage as Record<string, unknown>;
  const limits = ((fixture.plan.limits ?? {}) as { enforcedProjects?: number | null; projects?: number });
  const hasProject = url.searchParams.has('project');
  const limit = limits.enforcedProjects ?? ((limits.projects ?? 0) > 0 ? limits.projects! : null);
  return {
    status: 200,
    data: {
      usage: { period, plan, allowance, submissions, ...(access === undefined ? {} : { access }) },
      keys: fixture.access.workspaceRole === 'member' ? null : fixture.keys,
      openIssues: hasProject ? (fixture.openIssues ?? fixture.issues.length) : null,
      apps: { limit }
    }
  };
}

const BASE_STYLESHEET = '/dashboard/base.css';

function bodyFor(fixture: Fixture, url: URL, method: string, body: unknown): FixtureReply {
  const routed = fixture.route?.({ method, url, body });
  if (routed) return routed;
  const path = url.pathname;
  if (path === BASE_STYLESHEET) return { status: 200, data: {} };
  if (path.includes('/api/auth/get-session')) return { status: 200, data: fixture.signedIn ? { user: { id: fixture.userId, email: fixture.email } } : null };
  if (path.includes('/api/auth/sign-out')) {
    fixture.signedIn = false;
    return { status: 200, data: { success: true } };
  }
  if (!fixture.signedIn) return { status: 401, data: { error: 'unauthorized' } };
  if (fixture.failPaths.includes(path)) return { status: 500, data: { error: 'down' } };
  if (path in fixture.responses) return { status: 200, data: fixture.responses[path] };
  if (path === '/api/account/access') return { status: 200, data: fixture.access };
  if (path === '/api/account/plan') return { status: 200, data: fixture.plan };
  if (path === '/api/projects' && method === 'POST') {
    if (fixture.createError) return fixture.createError;
    const name = (body as { name: string }).name;
    const created = { ...PROJECT, id: `p${fixture.projects.length + 1}`, name };
    fixture.projects.push(created);
    return { status: 201, data: { id: created.id, name } };
  }
  if (path === '/api/projects' && fixture.projectsStatus !== null) return { status: fixture.projectsStatus, data: { error: 'unavailable' } };
  if (path === '/api/projects') return { status: 200, data: { items: fixture.failProjectsWith !== undefined ? fixture.failProjectsWith : fixture.projects } };
  if (path === '/api/console/status') return statusBody(fixture, url);
  if (path === '/api/usage') return { status: 200, data: fixture.usage };
  if (path === '/api/offers') return { status: 200, data: NO_OFFERS };
  if (path === '/api/integrations') return { status: 200, data: { configured: null, github: null, linear: null } };
  if (path === '/api/management/keys') return { status: 200, data: { items: fixture.keys } };
  if (path === '/api/issues') return { status: 200, data: listOf(fixture, url) };
  if (path === '/api/submissions') return { status: 200, data: listOf(fixture, url) };
  if (path.includes('/api/models')) return { status: 200, data: { default: 'openai/gpt-4o-mini', models: [] } };
  if (path.includes('/api/insights')) return { status: 200, data: { trend: { days: 30, series: [] }, urls: [], failures: [], consoleIssues: 0, undistilled: 0, total: 0, projects: [], recurring: [], byCategory: {}, bySeverity: {}, byStatus: {} } };
  if (path.includes('/api/members')) return { status: 200, data: { items: [], seats: { included: 1, occupied: 0, rateMicros: 0, overageAllowed: false, plan: 'free' } } };
  if (path.includes('/api/storage/top')) return { status: 200, data: { items: [] } };
  if (path.includes('/api/storage')) return { status: 200, data: { usedBytes: 0, objectCount: 0, quotaBytes: 104857600 } };
  if (path.includes('/github')) return { status: 200, data: { maskedToken: 'github-masked', repo: '', labels: [], public: false } };
  if (path.includes('/linear')) return { status: 200, data: { teamId: null } };
  if (path.includes('/tokens')) return { status: 200, data: { items: [] } };
  return { status: 200, data: { ok: true, items: [] } };
}

export function installFetch(fixture: Fixture): void {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(raw, window.location.origin);
    const method = init?.method ?? 'GET';
    let parsed: unknown = null;
    if (typeof init?.body === 'string') {
      try {
        parsed = JSON.parse(init.body);
      } catch {
        parsed = init.body;
      }
    }
    fixture.requests.push({ url: `${url.pathname}${url.search}`, method, body: parsed });
    const answer = bodyFor(fixture, url, method, parsed);
    const waits = fixture.hold.find((fragment) => url.pathname.includes(fragment));
    if (waits !== undefined && fixture.signedIn) {
      return new Promise<Response>((resolve) => {
        fixture.held.push({ match: waits, release: () => resolve(response(answer.status, answer.data)), answer: (status, data) => resolve(response(status, data)) });
      });
    }
    return Promise.resolve(response(answer.status, answer.data));
  }) as typeof fetch;
}

export async function settle(rounds = 4): Promise<void> {
  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < 60; i++) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

export async function settleFake(): Promise<void> {
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 60; i++) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
  }
}

export interface Harness {
  fixture: Fixture;
  root: ShadowRoot;
  host: HTMLElement;
  historyBefore: number;
}

let current: Harness | null = null;

export function requestsTo(harness: Harness, fragment: string, method = 'GET'): RecordedRequest[] {
  return harness.fixture.requests.filter((request) => request.url.includes(fragment) && request.method === method);
}

function discardRoot(): void {
  const host = document.getElementById('root');
  if (!host) return;
  host.remove();
  host.removeAttribute('data-ui');
  host.removeAttribute('data-motion');
  if (host.shadowRoot) host.shadowRoot.adoptedStyleSheets = [];
}

export async function shutdown(): Promise<void> {
  const direct = currentDirect;
  currentDirect = null;
  direct?.controller.abort();
  const harness = current;
  current = null;
  try {
    if (harness) {
      harness.fixture.signedIn = false;
      const trigger = harness.root.getElementById('account-trigger');
      if (trigger instanceof HTMLElement) {
        trigger.click();
        (harness.root.getElementById('account-logout') as HTMLButtonElement | null)?.click();
        await settle(2);
      }
    }
  } catch {
    return;
  } finally {
    discardRoot();
  }
}

export interface DirectHarness extends Harness {
  controller: AbortController;
  restarts: number;
  authErrors: number;
  live: boolean;
}

let currentDirect: DirectHarness | null = null;

export async function mountDirect(search: string, fixture: Fixture = createFixture(), options: BootOptions = {}): Promise<DirectHarness> {
  await shutdown();
  document.getElementById('root')?.remove();
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  sessionStorage.clear();
  localStorage.clear();
  for (const [key, value] of Object.entries(options.storage ?? {})) localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(options.session ?? {})) sessionStorage.setItem(key, value);
  window.history.replaceState({}, '', `/dashboard/${search}`);
  vi.resetModules();
  useScreens(options.screens);
  installFetch(fixture);
  await options.prepare?.();
  const historyBefore = window.history.length;
  await preloadSeams();
  const { mountConsoleApp } = await import('./console-shell');
  const harness: DirectHarness = { fixture, root: host.shadowRoot!, host, historyBefore, controller: new AbortController(), restarts: 0, authErrors: 0, live: true };
  currentDirect = harness;
  await mountConsoleApp({
    session: { id: fixture.userId, email: fixture.email },
    signal: harness.controller.signal,
    isLive: () => harness.live,
    onAuthError: () => { harness.authErrors += 1; },
    restart: () => { harness.restarts += 1; },
    access: () => fixture.access as never,
    reloadAccess: async () => undefined,
    readOAuthResults: () => undefined
  });
  if (options.fake) await settleFake();
  else await settle();
  return harness;
}

export interface BootOptions {
  storage?: Record<string, string>;
  session?: Record<string, string>;
  fake?: boolean;
  prepare?: () => Promise<void> | void;
  screens?: ConsoleScreenSet;
}

async function preloadSeams(): Promise<void> {
  const { seams } = await import('./lazy-seams');
  await Promise.allSettled(Object.values(seams).map((load) => load()));
}

function useScreens(screens: BootOptions['screens']): void {
  if (screens === undefined) {
    vi.doUnmock('./console-screen-set');
    return;
  }
  vi.doMock('./console-screen-set', () => ({ CONSOLE_SCREENS: screens }));
}

export async function bootConsole(search: string, fixture: Fixture = createFixture(), options: BootOptions = {}): Promise<Harness> {
  await shutdown();
  document.getElementById('root')?.remove();
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  sessionStorage.clear();
  localStorage.clear();
  for (const [key, value] of Object.entries(options.storage ?? {})) localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(options.session ?? {})) sessionStorage.setItem(key, value);
  window.history.replaceState({}, '', `/dashboard/${search}`);
  vi.resetModules();
  useScreens(options.screens);
  installFetch(fixture);
  await options.prepare?.();
  const historyBefore = window.history.length;
  await preloadSeams();
  await import('./main');
  if (options.fake) await settleFake();
  else await settle();
  const harness: Harness = { fixture, root: host.shadowRoot!, host, historyBefore };
  current = harness;
  return harness;
}

export async function historyBack(): Promise<void> {
  window.history.back();
  window.dispatchEvent(new PopStateEvent('popstate'));
  await settle();
}

export async function historyForward(): Promise<void> {
  window.history.forward();
  window.dispatchEvent(new PopStateEvent('popstate'));
  await settle();
}

export function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

export function focusedOrWindow(root: ShadowRoot): EventTarget {
  return root.activeElement ?? window;
}

export function narrowViewport(narrow: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: narrow && /max-width:\s*640px/.test(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null
  })) as unknown as typeof window.matchMedia;
}

export function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export interface ViewportControl {
  set(width: number): void;
}

export function controllableViewport(initial: number): ViewportControl {
  let width = initial;
  const listeners = new Map<string, Set<EventListener>>();
  const limitOf = (query: string): number | null => {
    const match = query.match(/max-width:\s*(\d+)px/);
    return match ? Number(match[1]) : null;
  };
  const matches = (query: string): boolean => {
    const limit = limitOf(query);
    return limit !== null && width <= limit;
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
      width = next;
      for (const [query, set] of listeners) {
        if (before.get(query) === matches(query)) continue;
        for (const listener of Array.from(set)) listener(new Event('change'));
      }
    }
  };
}
