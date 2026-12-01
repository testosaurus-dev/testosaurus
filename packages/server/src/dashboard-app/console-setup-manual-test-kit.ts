import type { Canvas } from './console-canvas';
import type { FirstReportFacts, SetupHost, SetupPath } from './console-setup-flow';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle } from './console-test-kit';
import type { Fixture, FixtureReply } from './console-test-kit';
import type { Project } from './projects-api';

const APP_ID = 'p7';

interface TokenRow {
  id: string;
  name: string;
  mode: 'passive' | 'active';
  token: string;
  created_at: string;
  revoked_at: string | null;
  submissionCount: number;
  lastUsedAt: string | null;
}

export interface ManualServer {
  created: boolean;
  app: Record<string, unknown>;
  tokens: TokenRow[];
  status: Record<string, unknown>;
  issues: Array<Record<string, unknown>>;
  createFailure: FixtureReply | null;
  domainFailures: number;
  versionFailures: number;
  statusFailures: number;
  statusReply: FixtureReply | null;
  projectsFailures: number;
}

interface ManualCalls {
  appCreated: Project[];
  firstReport: FirstReportFacts[];
  choosePath: Array<SetupPath | null>;
  finishLater: number;
}

export interface ManualTest {
  screen: ScreenTest;
  fixture: Fixture;
  server: ManualServer;
  calls: ManualCalls;
  host: SetupHost;
  root: HTMLElement;
  canvas: Canvas;
  controller: AbortController;
  shadow: ShadowRoot;
  mount(): void;
  requests(method: string, path: string): Array<{ url: string; body: unknown }>;
  destroy(): Promise<void>;
}

export function token(over: Partial<TokenRow> = {}): TokenRow {
  return { id: 't1', name: 'Web application', mode: 'passive', token: 'tok_public_one', created_at: '2026-10-20T09:00:00Z', revoked_at: null, submissionCount: 0, lastUsedAt: null, ...over };
}

export function firstIssue(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 's1',
    project: APP_ID,
    category: 'bug',
    severity: 'critical',
    title: 'Saving a recipe fails',
    raw_preview: 'saving fails',
    url: null,
    has_screenshot: false,
    has_replay: false,
    status: 'new',
    distill_state: 'done',
    raised_ref: null,
    created_at: '2026-10-20T10:00:00Z',
    console_issue: false,
    issue_id: 'i1',
    issue_revision: 1,
    report_count: 1,
    analysis_outdated: false,
    ...over
  };
}

export function createServer(): ManualServer {
  return {
    created: false,
    app: { id: APP_ID, name: 'Pocket Recipes', created_at: '2026-10-20T09:00:00Z', turnstile_source: null, notify_new: false, notify_high_severity: false, notify_failed_distill: false, domains: '', first_submission_at: null, first_insight_at: null, widget_first_seen_at: null, widget_first_seen_host: null },
    tokens: [],
    status: { rejection: null, recentRejection: null, firstReport: null },
    issues: [],
    createFailure: null,
    domainFailures: 0,
    versionFailures: 0,
    statusFailures: 0,
    statusReply: null,
    projectsFailures: 0
  };
}

export function manualFixture(server: ManualServer): Fixture {
  const fixture = createFixture({ projects: [] });
  fixture.route = ({ method, url, body }) => {
    const path = url.pathname;
    if (path === '/api/projects' && method === 'POST') {
      if (server.createFailure) return server.createFailure;
      server.created = true;
      server.app.name = (body as { name: string }).name;
      return { status: 201, data: { id: APP_ID, name: server.app.name } };
    }
    if (path === '/api/projects' && method === 'GET') {
      if (server.projectsFailures > 0) {
        server.projectsFailures -= 1;
        return { status: 500, data: { error: 'down' } };
      }
    }
    if (path === '/api/projects' && method === 'GET') return { status: 200, data: { items: server.created ? [server.app] : [] } };
    if (path === `/api/projects/${APP_ID}` && method === 'PATCH') {
      if (server.domainFailures > 0) {
        server.domainFailures -= 1;
        return { status: 500, data: { error: 'down' } };
      }
      const stored = String((body as { domains: string }).domains).split(',').map((entry) => entry.trim()).filter(Boolean);
      server.app.domains = stored.join(', ');
      return { status: 200, data: { ok: true, domains: stored } };
    }
    if (path === `/api/projects/${APP_ID}/tokens` && method === 'GET') return { status: 200, data: { items: server.tokens } };
    if (path === `/api/projects/${APP_ID}/tokens` && method === 'POST') {
      const minted = token({ id: `t${server.tokens.length + 1}`, token: 'tok_public_new' });
      server.tokens.push(minted);
      return { status: 201, data: { id: minted.id, name: minted.name, mode: minted.mode, token: minted.token } };
    }
    if (path === '/testosaurus.version.json') {
      if (server.versionFailures > 0) {
        server.versionFailures -= 1;
        return { status: 500, data: { error: 'down' } };
      }
      return { status: 200, data: { hash: 'abc', url: '/sdk/testosaurus.abc.js' } };
    }
    if (path === `/api/projects/${APP_ID}/install-status`) {
      if (server.statusReply) return server.statusReply;
      if (server.statusFailures > 0) return { status: 500, data: { error: 'down' } };
      return { status: 200, data: server.status };
    }
    if (path === '/api/issues') {
      const items = server.issues;
      return { status: 200, data: { items, ids: items.map((item) => item.id), total: items.length, page: 1, perPage: 1, stats: { total: items.length, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } } };
    }
    return undefined;
  };
  return fixture;
}

export async function mountManual(options: { apps?: { count: number; limit: number | null }; server?: ManualServer } = {}): Promise<ManualTest> {
  const server = options.server ?? createServer();
  const fixture = manualFixture(server);
  const screen = await mountScreenForTest(async () => ({ needsProject: false, mount: () => undefined }), {
    search: '?ui=console&view=setup',
    fixture,
    projectId: null,
    snapshot: options.apps ? { apps: options.apps } : undefined
  });
  const state = await import('./state');
  const { buildCanvas } = await import('./console-canvas');
  const manual = await import('./console-setup-manual');
  const canvas = buildCanvas({ ink: 'live' });
  screen.ctx.screen.append(canvas.element);
  const root = document.createElement('div');
  canvas.paper.append(root);
  const calls: ManualCalls = { appCreated: [], firstReport: [], choosePath: [], finishLater: 0 };
  const host: SetupHost = {
    ctx: screen.ctx,
    canvas,
    startedAt: Date.now(),
    appCreated: (project) => calls.appCreated.push(project),
    firstReport: (facts) => calls.firstReport.push(facts),
    choosePath: (path) => calls.choosePath.push(path),
    finishLater: () => {
      calls.finishLater += 1;
    }
  };
  const controller = new AbortController();
  return {
    screen,
    fixture,
    server,
    calls,
    host,
    root,
    canvas,
    controller,
    shadow: state.shadow,
    mount: () => manual.mountManualPath(host, root, controller.signal),
    requests: (method, path) => fixture.requests.filter((request) => request.method === method && request.url.split('?')[0] === path).map((request) => ({ url: request.url, body: request.body })),
    destroy: async () => {
      controller.abort();
      canvas.destroy();
      await screen.destroy();
    }
  };
}

function typeInto(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export async function createApp(test: ManualTest, hosts: string[] = []): Promise<void> {
  test.mount();
  await settle();
  typeInto(test.root.querySelector<HTMLInputElement>('#cxq-name')!, 'Pocket Recipes');
  const add = Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => item.textContent === '+ add another');
  hosts.forEach((host, index) => {
    if (index > 0) add?.click();
    typeInto(test.root.querySelectorAll<HTMLInputElement>('input[id^="cxq-host-"]')[index], host);
  });
  test.root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  await settle();
}
