// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { createFixture, settle, shutdown } from './console-test-kit';

const ONE_LINER = 'Add Testosaurus to this app by following http://localhost:3000/docs/connect.md (read it with curl -fsSL).';
const T0 = Date.parse('2026-10-20T12:00:00.000Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const FIX_COMMAND = '/mcp__testosaurus__fix_top_issue';

interface World {
  offsetMs: number;
  requests: Array<Record<string, unknown>>;
  projects: Array<Record<string, unknown>>;
  issues: Array<Record<string, unknown>>;
  sinces: string[];
  requestCalls: number;
  projectCalls: number;
  issueQueries: URLSearchParams[];
  requestStatus: number;
}

let current: ScreenTest | null = null;
let world: World;
let written: string[] = [];

function emptyWorld(): World {
  return { offsetMs: 0, requests: [], projects: [], issues: [], sinces: [], requestCalls: 0, projectCalls: 0, issueQueries: [], requestStatus: 200 };
}

function serverNow(): string {
  return new Date(Date.now() + world.offsetMs).toISOString();
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function request(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    client: 'claude-code',
    status: 'approved',
    project: { id: 'p1', name: 'Pocket Recipes' },
    createdAt: iso(T0),
    decidedAt: iso(T0),
    consumedAt: null,
    ...overrides
  };
}

function appRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'p1',
    name: 'Pocket Recipes',
    created_at: iso(T0),
    turnstile_source: null,
    notify_new: true,
    notify_high_severity: true,
    notify_failed_distill: true,
    submission_count: 0,
    first_submission_at: null,
    widget_first_seen_at: null,
    widget_first_seen_host: null,
    ...overrides
  };
}

function reportRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'a1b2c3d4-0000-4000-8000-000000000001',
    project: 'Pocket Recipes',
    category: null,
    severity: null,
    title: null,
    raw_preview: 'Saving a recipe fails with a server error when I tap save',
    url: null,
    has_screenshot: false,
    has_replay: false,
    status: 'new',
    distill_state: 'pending',
    raised_ref: null,
    created_at: iso(T0 + 2 * MINUTE),
    console_issue: false,
    issue_id: 'iss-1',
    issue_revision: 1,
    report_count: 1,
    analysis_outdated: false,
    ...overrides
  };
}

function analysed(): Record<string, unknown> {
  return reportRow({ distill_state: 'done', severity: 'critical', category: 'bug', title: 'Saving a recipe fails with a server error' });
}

beforeEach(() => {
  world = emptyWorld();
  written = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { written.push(value); } }, configurable: true });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

async function mountAgent(options: Parameters<typeof mountScreenForTest>[1] = {}): Promise<ScreenTest> {
  const fixture = createFixture({ projects: [] });
  fixture.route = ({ method, url }) => {
    if (method !== 'GET') return undefined;
    if (url.pathname === '/api/connect/requests') {
      world.requestCalls += 1;
      const since = url.searchParams.get('since') ?? '';
      world.sinces.push(since);
      if (world.requestStatus !== 200) return { status: world.requestStatus, data: { error: 'down' } };
      const items = world.requests
        .filter((item) => String(item.decidedAt) >= since)
        .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)))
        .slice(0, 10);
      return { status: 200, data: { items, now: serverNow() } };
    }
    if (url.pathname === '/api/projects') {
      world.projectCalls += 1;
      return { status: 200, data: { items: world.projects } };
    }
    if (url.pathname === '/api/issues') {
      world.issueQueries.push(url.searchParams);
      const items = world.issues.slice(0, Number(url.searchParams.get('perPage')) || 25);
      return { status: 200, data: { items, ids: items.map((item) => item.id), total: world.issues.length, reportTotal: world.issues.length, page: 1, perPage: 1, stats: { total: world.issues.length, byCategory: {}, bySeverity: {}, byProject: {}, byStatus: {} } } };
    }
    return undefined;
  };
  current = await mountScreenForTest(async () => (await import('./console-setup')).setupScreen, { search: '?ui=console&view=setup', projectId: null, ...options, snapshot: { apps: { count: 0, limit: 1 }, ...options.snapshot }, fixture });
  await settle();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
  return current;
}

async function startAgentPath(options: Parameters<typeof mountScreenForTest>[1] = {}): Promise<ScreenTest> {
  const test = await mountAgent(options);
  test.ctx.screen.querySelector<HTMLButtonElement>('#cxp-option-agent')!.click();
  await advance(0);
  return test;
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.advanceTimersByTimeAsync(0);
}

function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function checklist(test: ScreenTest): string[] {
  return Array.from(test.ctx.screen.querySelectorAll('.cxp-steps > li')).map((item) => textOf(item));
}

function spaced(node: Element): string {
  return Array.from(node.children).map((child) => textOf(child)).filter((part) => part !== '').join(' ');
}

function line(test: ScreenTest, key: string): HTMLElement | null {
  return test.ctx.screen.querySelector<HTMLElement>(`.cxp-steps > li[data-line="${key}"]`);
}

function terminal(test: ScreenTest): string[] {
  return Array.from(test.ctx.screen.querySelectorAll('.cxc-term-body .cxc-line')).map((item) => spaced(item));
}

async function clock(ms: number): Promise<string> {
  const { clockSeconds } = await import('./console-issue-model');
  return clockSeconds(iso(ms));
}

const APPROVE_NOW = '… approve the request (it opens in a new tab)';
const KEY_WAIT = '○ waiting for your coding agent to collect its key';
const REPORT_WAIT = '○ waiting for the first report';

describe('agent path: the step', () => {
  it('shows the heading, the one-line command with "copy line" and the hint', async () => {
    const test = await startAgentPath();
    const screen = test.ctx.screen;
    const heading = screen.querySelector<HTMLElement>('h1.cxc-title')!;
    expect(textOf(heading)).toContain('paste this into claude code');
    expect(test.root.activeElement).toBe(heading);
    expect(textOf(screen.querySelector('.cxp-code code'))).toBe(ONE_LINER);
    const copy = screen.querySelector('.cxp-code .ui-btn')!;
    expect(spaced(copy)).toBe('copy line C');
    expect(textOf(screen.querySelector('.cxp-step > .cxp-hint'))).toBe("Run it in your app's folder. When it asks, approve the request on the page it opens.");
    expect(test.handle && test.handle.titleLeaf?.()).toBe('Paste this into Claude Code');
    expect(screen.querySelector('.cxp-code .ui-code-scroll')?.getAttribute('aria-label')).toBe('agent connect line');
  });

  it('shows the Claude Code plugin install lines under the connect line', async () => {
    const test = await startAgentPath();
    const screen = test.ctx.screen;
    const block = screen.querySelector<HTMLElement>('[aria-label="Claude Code plugin install lines"]')!;
    expect(textOf(block)).toContain('/plugin marketplace add testosaurus-dev/testosaurus-plugin');
    expect(block.textContent).toBe('/plugin marketplace add testosaurus-dev/testosaurus-plugin\n/plugin install testosaurus@testosaurus');
    expect(textOf(screen.querySelector('.cxp-connect > .cx-plugin > .cxp-hint'))).toBe('Using Claude Code? Install the plugin for /testosaurus:fix and the other commands:');
  });

  it('copies the line from the button and from the C key while the step shows, and frees the key afterwards', async () => {
    const test = await startAgentPath();
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxp-code .ui-btn')!.click();
    await advance(0);
    expect(written).toEqual([ONE_LINER]);
    expect(test.keys().map((binding) => binding.id)).toContain('copy-setup-line');
    (test.root.activeElement as HTMLElement | null)?.blur();
    test.press('c');
    await advance(0);
    expect(written).toEqual([ONE_LINER, ONE_LINER]);
    const back = Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.cxp-links button')).find((node) => textOf(node) === 'set it up myself instead')!;
    back.click();
    expect(test.keys().map((binding) => binding.id)).not.toContain('copy-setup-line');
  });

  it('offers "set it up myself instead" and "finish later" and goes where they say', async () => {
    const test = await startAgentPath();
    const links = Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.cxp-links button'));
    expect(links.map((node) => textOf(node))).toEqual(['set it up myself instead', 'finish later']);
    links[1].click();
    expect(sessionStorage.getItem('testosaurus.setupLater')).toBe('1');
    expect(test.calls.go.at(-1)?.target).toEqual({ page: 'inbox' });
    links[0].click();
    expect(test.ctx.screen.querySelector('.cxp-manual')).not.toBeNull();
    expect(test.ctx.screen.querySelector('.cxp-checklist')).toBeNull();
  });
});

describe('agent path: the live checklist', () => {
  it('starts with line 1 in progress and the other two not started, in a polite status region', async () => {
    const test = await startAgentPath();
    expect(checklist(test)).toEqual([APPROVE_NOW, KEY_WAIT, REPORT_WAIT]);
    const region = test.ctx.screen.querySelector('.cxp-steps')!;
    expect(region.getAttribute('role')).toBe('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(spaced(test.ctx.screen.querySelector('.cxp-checklist-head')!)).toBe('live checklist checks every 3 s');
    expect(line(test, 'approve')!.querySelector('.agent-testo')).not.toBeNull();
    expect(line(test, 'collect')!.querySelector('.agent-testo')).toBeNull();
  });

  it('keeps the first call to the 24 hours before now and every later call to the server time of that first call', async () => {
    world.offsetMs = -10 * MINUTE;
    const test = await startAgentPath();
    const serverAtOpen = iso(T0 - 10 * MINUTE);
    expect(world.sinces[0]).toBe(iso(T0 - DAY));
    await advance(3 * SECOND);
    await advance(3 * SECOND);
    expect(world.sinces).toHaveLength(3);
    expect(world.sinces.slice(1)).toEqual([serverAtOpen, serverAtOpen]);
    expect(test.fixture.requests.filter((item) => item.url.startsWith('/api/connect/requests'))).toHaveLength(3);
  });

  it('polls every 3 seconds and changes nothing while there is no new request', async () => {
    const test = await startAgentPath();
    expect(world.requestCalls).toBe(1);
    await advance(2999);
    expect(world.requestCalls).toBe(1);
    await advance(1);
    expect(world.requestCalls).toBe(2);
    await advance(6 * SECOND);
    expect(world.requestCalls).toBe(4);
    expect(checklist(test)).toEqual([APPROVE_NOW, KEY_WAIT, REPORT_WAIT]);
    expect(world.projectCalls).toBe(0);
  });

  it('completes line 1 for the approved app, names it, tells the shell about the app and records the approval with its own time', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 2 * SECOND) })];
    await advance(2 * SECOND);
    expect(checklist(test)[0]).toBe(APPROVE_NOW);
    await advance(SECOND);
    expect(checklist(test)).toEqual(['✓ approved for Pocket Recipes', '… waiting for Claude Code to collect its key', REPORT_WAIT]);
    expect(line(test, 'approve')!.querySelector('.connect-done')).not.toBeNull();
    expect(line(test, 'approve')!.querySelector('.agent-testo')).toBeNull();
    expect(line(test, 'collect')!.querySelector('.agent-testo')).not.toBeNull();
    const state = await import('./state');
    expect(state.getProjectsCache().map((item) => item.id)).toEqual(['p1']);
    expect(state.getActiveProjectId()).toBe('p1');
    expect(textOf(test.ctx.screen.querySelector('.cxc-term-title'))).toBe('setup · Pocket Recipes');
    expect(terminal(test)).toContain(`✓ ${await clock(T0 + 2 * SECOND)} approved for Pocket Recipes`);
    expect(test.calls.appsChanged).toBe(0);
  });

  it('completes line 2 when the request is consumed, names the agent from its client and records the collection time', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), client: 'codex' })];
    await advance(6 * SECOND);
    expect(checklist(test)[1]).toBe('… waiting for Codex to collect its key');
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), client: 'codex', status: 'consumed', consumedAt: iso(T0 + 8 * SECOND) })];
    await advance(3 * SECOND);
    expect(checklist(test)).toEqual(['✓ approved for Pocket Recipes', '✓ key collected by Codex', '… waiting for the first report']);
    expect(terminal(test)).toContain(`✓ ${await clock(T0 + 8 * SECOND)} key collected by Codex`);
  });

  it('names an unknown client "your coding agent"', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), client: 'other', status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    expect(checklist(test)[1]).toBe('✓ key collected by your coding agent');
  });

  it('completes both lines at once when the first sight is already consumed, in order', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    expect(checklist(test)).toEqual(['✓ approved for Pocket Recipes', '✓ key collected by Claude Code', '… waiting for the first report']);
    const lines = terminal(test);
    expect(lines.findIndex((item) => item.includes('approved for'))).toBeLessThan(lines.findIndex((item) => item.includes('key collected')));
  });

  it('leaves the name out when the approved request no longer has an app', async () => {
    const test = await startAgentPath();
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), project: null })];
    await advance(6 * SECOND);
    expect(checklist(test)[0]).toBe('✓ approved');
    expect(world.projectCalls).toBe(0);
  });

  it('shows the widget seen line between lines 2 and 3 only when the app has a first seen host, with its time', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    expect(checklist(test)).not.toContain('✓ widget seen on localhost:5173');
    expect(line(test, 'widget')).toBeNull();
    world.projects = [appRow({ widget_first_seen_host: 'localhost:5173', widget_first_seen_at: iso(T0 + 30 * SECOND) })];
    await advance(3 * SECOND);
    expect(checklist(test)).toEqual(['✓ approved for Pocket Recipes', '✓ key collected by Claude Code', '✓ widget seen on localhost:5173', '… waiting for the first report']);
    expect(terminal(test)).toContain(`✓ ${await clock(T0 + 30 * SECOND)} widget seen on localhost:5173`);
    await advance(3 * SECOND);
    expect(terminal(test).filter((item) => item.includes('widget seen'))).toHaveLength(1);
  });

  it('asks for the first report of that app oldest first once the app has one', async () => {
    await startAgentPath();
    world.projects = [appRow({ first_submission_at: iso(T0 + 2 * MINUTE) })];
    world.issues = [analysed()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    expect(world.issueQueries).toHaveLength(1);
    expect(Object.fromEntries(world.issueQueries[0].entries())).toEqual({ project: 'p1', sort: 'created', dir: 'asc', perPage: '1' });
  });

  it('does not ask for reports before the app has a first report', async () => {
    await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(12 * SECOND);
    expect(world.issueQueries).toHaveLength(0);
  });
});

describe('agent path: a refused request', () => {
  it('shows a denied request as a refusal, keeps line 1 pending and lets a new request complete it', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { status: 'denied', decidedAt: iso(T0 + 4 * SECOND), project: null })];
    await advance(6 * SECOND);
    expect(checklist(test)).toEqual(['✗ request denied · ask your agent to start again', APPROVE_NOW, KEY_WAIT, REPORT_WAIT]);
    expect(line(test, 'refusal')!.querySelector('.cxp-bad')).not.toBeNull();
    expect(terminal(test)).toContain(`✗ ${await clock(T0 + 4 * SECOND)} request denied`);
    await advance(6 * SECOND);
    expect(terminal(test).filter((item) => item.includes('request denied'))).toHaveLength(1);
    world.requests = [...world.requests, request('r2', { decidedAt: iso(T0 + 20 * SECOND) })];
    await advance(3 * SECOND);
    expect(checklist(test)).toEqual(['✓ approved for Pocket Recipes', '… waiting for Claude Code to collect its key', REPORT_WAIT]);
  });

  it('ignores a request that was already decided when the path opened', async () => {
    world.requests = [request('old', { status: 'denied', decidedAt: iso(T0 - MINUTE), project: null }), request('older', { decidedAt: iso(T0 - 2 * MINUTE) })];
    const test = await startAgentPath();
    await advance(9 * SECOND);
    expect(checklist(test)).toEqual([APPROVE_NOW, KEY_WAIT, REPORT_WAIT]);
  });

  it('treats an approved request that expired before its key was collected as a refusal and waits for a new one', async () => {
    const test = await startAgentPath();
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND) })];
    await advance(6 * SECOND);
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'expired' })];
    await advance(3 * SECOND);
    expect(checklist(test)).toEqual(['✗ request expired · ask your agent to start again', APPROVE_NOW, KEY_WAIT, REPORT_WAIT]);
  });
});

describe('agent path: the clock', () => {
  it('completes line 1 for an approval decided after the path opened even when the browser clock is ten minutes ahead', async () => {
    world.offsetMs = -10 * MINUTE;
    const serverOpen = T0 - 10 * MINUTE;
    world.requests = [request('before', { decidedAt: iso(serverOpen - 30 * SECOND), project: { id: 'p0', name: 'Earlier App' } })];
    const test = await startAgentPath();
    world.projects = [appRow()];
    await advance(6 * SECOND);
    expect(checklist(test)[0]).toBe(APPROVE_NOW);
    world.requests = [...world.requests, request('after', { decidedAt: iso(serverOpen + 5 * SECOND) })];
    await advance(3 * SECOND);
    expect(checklist(test)[0]).toBe('✓ approved for Pocket Recipes');
  });

  it('never completes line 1 for a request decided before the path opened, however many polls pass', async () => {
    world.offsetMs = -10 * MINUTE;
    world.requests = [request('before', { decidedAt: iso(T0 - 10 * MINUTE - 30 * SECOND) })];
    const test = await startAgentPath();
    await advance(30 * SECOND);
    expect(checklist(test)[0]).toBe(APPROVE_NOW);
    expect(world.sinces.slice(1).every((since) => since === iso(T0 - 10 * MINUTE))).toBe(true);
  });

  it('keeps asking for the baseline until the first call succeeds', async () => {
    world.requestStatus = 500;
    const test = await startAgentPath();
    world.requests = [request('before', { decidedAt: iso(T0 - MINUTE) })];
    await advance(3 * SECOND);
    world.requestStatus = 200;
    await advance(3 * SECOND);
    expect(world.sinces).toHaveLength(3);
    expect(world.sinces[2]).toBe(iso(T0 + 6 * SECOND - DAY));
    await advance(3 * SECOND);
    expect(checklist(test)[0]).toBe(APPROVE_NOW);
  });
});

describe('agent path: the stalled notice', () => {
  it('shows nothing before 5 minutes and then names this page host and opens /connect', async () => {
    const test = await startAgentPath();
    await advance(5 * MINUTE - 1);
    expect(test.ctx.screen.querySelector('.cxp-stalled .ui-notice')).toBeNull();
    await advance(1);
    const notice = test.ctx.screen.querySelector('.cxp-stalled .ui-notice')!;
    expect(textOf(notice)).toBe(`Nothing yet? Check that Claude Code is running in your app's folder, or open ${window.location.host}/connect and type the code it shows.`);
    const link = notice.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/connect');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(test.ctx.screen.querySelector('.cxp-stalled')!.getAttribute('role')).toBe('status');
  });

  it('is not shown when a request was approved in time', async () => {
    const test = await startAgentPath();
    world.requests = [request('r1', { decidedAt: iso(T0 + 2 * SECOND), project: null })];
    await advance(5 * MINUTE + SECOND);
    expect(test.ctx.screen.querySelector('.cxp-stalled .ui-notice')).toBeNull();
  });

  it('goes away when a request is approved after it showed', async () => {
    const test = await startAgentPath();
    await advance(5 * MINUTE + SECOND);
    expect(test.ctx.screen.querySelector('.cxp-stalled .ui-notice')).not.toBeNull();
    world.requests = [request('r2', { decidedAt: iso(Date.now() + world.offsetMs), project: null })];
    await advance(3 * SECOND);
    expect(test.ctx.screen.querySelector('.cxp-stalled .ui-notice')).toBeNull();
  });
});

describe('agent path: the first report', () => {
  async function toFirstReport(row: Record<string, unknown>): Promise<ScreenTest> {
    const test = await startAgentPath();
    world.projects = [appRow({ first_submission_at: iso(T0 + 2 * MINUTE), widget_first_seen_host: 'localhost:5173', widget_first_seen_at: iso(T0 + MINUTE) })];
    world.issues = [row];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    return test;
  }

  it('completes line 3 with severity and title when the report is analysed, and shows the next step with its copy button', async () => {
    const test = await toFirstReport(analysed());
    expect(checklist(test)).toEqual([
      '✓ approved for Pocket Recipes',
      '✓ key collected by Claude Code',
      '✓ widget seen on localhost:5173',
      '✓ first report in · critical · Saving a recipe fails with a server error',
      `next: in a new Claude Code session run ${FIX_COMMAND}copy command`
    ]);
    expect(spaced(test.ctx.screen.querySelector('.cxp-checklist-head')!)).toBe('live checklist');
    const copy = Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.cxp-next button')).find((node) => textOf(node) === 'copy command')!;
    copy.click();
    await advance(0);
    expect(written).toEqual([FIX_COMMAND]);
  });

  it.each([
    ['codex', 'next: restart Codex from a new shell and ask it to fix the top Testosaurus issue copy line'],
    ['cursor', 'next: restart Cursor and ask it to fix the top Testosaurus issue copy line'],
    ['other', 'next: restart your coding agent and ask it to fix the top Testosaurus issue copy line']
  ])('gives a %s session no Claude Code slash command and copies a plain ask instead', async (client, text) => {
    const test = await startAgentPath();
    world.projects = [appRow({ first_submission_at: iso(T0 + 2 * MINUTE) })];
    world.issues = [analysed()];
    world.requests = [request('r1', { client, decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    expect(checklist(test)[checklist(test).length - 1]).toBe(text);
    expect(test.ctx.screen.querySelector('.cxp-next')!.textContent).not.toContain('/mcp__');
    test.ctx.screen.querySelector<HTMLButtonElement>('.cxp-next button')!.click();
    await advance(0);
    expect(written).toEqual(['Fix the top Testosaurus issue.']);
  });

  it('hides the checklist glyphs from assistive technology', async () => {
    const test = await startAgentPath();
    const glyphs = Array.from(test.ctx.screen.querySelectorAll('.cxp-steps .cxp-glyph'));
    expect(glyphs.length).toBeGreaterThan(0);
    expect(glyphs.every((glyph) => glyph.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('waits for the key before it follows reports, even when the app already has one, and then lets the moment copy the fix line', async () => {
    const test = await startAgentPath({ snapshot: { agent: { kind: 'none' } } });
    world.projects = [appRow({ first_submission_at: iso(T0 + 2 * MINUTE) })];
    world.issues = [analysed()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND) })];
    await advance(6 * SECOND);
    expect(checklist(test)).toEqual(['✓ approved for Pocket Recipes', '… waiting for Claude Code to collect its key', REPORT_WAIT]);
    expect(world.issueQueries).toHaveLength(0);
    expect(test.ctx.screen.querySelector('.moment-card')).toBeNull();
    expect(localStorage.getItem('testosaurus.firstReportSeen.p1')).toBeNull();
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 8 * SECOND) })];
    await advance(3 * SECOND);
    expect(terminal(test).some((item) => item.includes('key collected by Claude Code'))).toBe(true);
    expect(test.ctx.screen.querySelector('.moment-card')).not.toBeNull();
    Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.moment-actions button')).find((node) => textOf(node).startsWith('Let Claude Code fix it'))!.click();
    await advance(0);
    expect(written).toEqual(['Fix Testosaurus issue iss-1 and record the fix with record_fix.']);
    expect(test.ctx.screen.querySelector('.cxp-code')).toBeNull();
  });

  it('completes line 3 without severity and title when the report is not analysed yet', async () => {
    const test = await toFirstReport(reportRow());
    expect(checklist(test)[3]).toBe('✓ first report in');
  });

  it('shortens a long title in the checklist and in the terminal', async () => {
    const title = 'Saving a recipe fails with a server error after tapping the save button twice in a row';
    const test = await toFirstReport(reportRow({ distill_state: 'done', severity: 'high', category: 'bug', title }));
    const shortened = `${title.slice(0, 59).trimEnd()}…`;
    expect(checklist(test)[3]).toBe(`✓ first report in · high · ${shortened}`);
    expect(terminal(test).at(-1)).toContain(`report a1b2c3d4 · high · ${shortened}`);
  });

  it('records the report in the terminal with its created time and then stops asking', async () => {
    const test = await toFirstReport(analysed());
    expect(terminal(test).at(-1)).toBe(`✓ ${await clock(T0 + 2 * MINUTE)} report a1b2c3d4 · critical · Saving a recipe fails with a server error`);
    const calls = world.requestCalls;
    await advance(30 * SECOND);
    expect(world.requestCalls).toBe(calls);
    expect(world.issueQueries).toHaveLength(1);
  });

  it('records only real events in the terminal and keeps the waiting line last until the report arrives', async () => {
    const test = await startAgentPath();
    expect(terminal(test).map((item) => item.replace(/\d\d:\d\d:\d\d/g, '').replace(/\s+\d+:\d\d$/, '').replace(/\s+/g, ' ').trim())).toEqual(['● setup started', '… waiting for approval']);
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 4 * SECOND), status: 'consumed', consumedAt: iso(T0 + 5 * SECOND) })];
    await advance(6 * SECOND);
    const lines = terminal(test);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('setup started');
    expect(lines[1]).toContain('approved for Pocket Recipes');
    expect(lines[2]).toContain('key collected by Claude Code');
    expect(lines[3]).toContain('waiting for the first report');
    expect(test.ctx.screen.querySelector('.cxc-term-body .cxc-line:last-child .cxc-testo')).not.toBeNull();
  });

  it('replaces the step with the moment card and keeps the finished checklist under it', async () => {
    const test = await toFirstReport(analysed());
    const screen = test.ctx.screen;
    expect(screen.querySelector('.cxp-code')).toBeNull();
    expect(screen.querySelector('.moment-card')).not.toBeNull();
    expect(screen.querySelector('.cxp-checklist')).not.toBeNull();
    expect(screen.querySelector('.cxp-moment')!.nextElementSibling).toBe(screen.querySelector('.cxp-checklist'));
    expect(test.keys().map((binding) => binding.id)).not.toContain('copy-setup-line');
    expect(world.issueQueries).toHaveLength(1);
  });
});

describe('agent path: the moment card', () => {
  async function toMoment(): Promise<ScreenTest> {
    const test = await startAgentPath({ snapshot: { agent: { kind: 'none' } } });
    world.projects = [appRow({ first_submission_at: iso(T0 + 2 * MINUTE) })];
    world.issues = [analysed()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 2 * SECOND), status: 'consumed', consumedAt: iso(T0 + 2 * SECOND) })];
    await advance(3 * SECOND);
    return test;
  }

  function secondary(test: ScreenTest): HTMLButtonElement {
    return Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.moment-actions button')).find((node) => textOf(node).startsWith('Let Claude Code fix it'))!;
  }

  it('shows the sorted body, writes the inbox marker and opens the report in the inbox of the approved app', async () => {
    const test = await toMoment();
    expect(textOf(test.ctx.screen.querySelector('.moment-body'))).toBe('Testo sorted it: critical bug, “Saving a recipe fails with a server error”.');
    expect(localStorage.getItem('testosaurus.firstReportSeen.p1')).toBe('seen');
    Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.moment-actions button')).find((node) => textOf(node).startsWith('Open it'))!.click();
    expect(test.calls.go.at(-1)?.target).toEqual({ page: 'inbox', project: 'p1', id: 'a1b2c3d4-0000-4000-8000-000000000001' });
  });

  it('copies the fix line instead of starting the agent path, because this path collected the key before the status caught up', async () => {
    const test = await toMoment();
    secondary(test).click();
    await advance(0);
    expect(written).toEqual(['Fix Testosaurus issue iss-1 and record the fix with record_fix.']);
    expect(test.calls.toasts.at(-1)).toMatchObject({ message: 'copied the line for claude code', tone: 'done' });
    expect(test.ctx.screen.querySelector('.cxp-code')).toBeNull();
  });

  it('asks the shell for a fresh status once the key is collected', async () => {
    const test = await startAgentPath();
    const refresh = vi.spyOn(test.ctx.status, 'refresh');
    world.projects = [appRow()];
    world.requests = [request('r1', { decidedAt: iso(T0 + 2 * SECOND), status: 'consumed', consumedAt: iso(T0 + 2 * SECOND) })];
    await advance(3 * SECOND);
    expect(refresh).toHaveBeenCalled();
  });
});

describe('agent path: polling lifetime', () => {
  it('skips polls while the tab is hidden and polls at once when it comes back', async () => {
    await startAgentPath();
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await advance(30 * SECOND);
    expect(world.requestCalls).toBe(1);
    hidden.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await advance(0);
    expect(world.requestCalls).toBe(2);
    await advance(3 * SECOND);
    expect(world.requestCalls).toBe(3);
  });

  it('stops polling when the screen is destroyed', async () => {
    const test = await startAgentPath();
    await advance(3 * SECOND);
    const calls = world.requestCalls;
    test.handle?.destroy?.();
    await advance(60 * SECOND);
    expect(world.requestCalls).toBe(calls);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops polling when the path changes to the manual path', async () => {
    const test = await startAgentPath();
    const calls = world.requestCalls;
    Array.from(test.ctx.screen.querySelectorAll<HTMLButtonElement>('.cxp-links button')).find((node) => textOf(node) === 'set it up myself instead')!.click();
    await advance(30 * SECOND);
    expect(world.requestCalls).toBe(calls);
    expect(terminal(test).some((item) => item.includes('waiting for approval'))).toBe(false);
  });

  it('sends an expired session to the shell and stops', async () => {
    const test = await startAgentPath();
    world.requestStatus = 401;
    await advance(3 * SECOND);
    expect(test.calls.authErrors).toBe(1);
    const calls = world.requestCalls;
    await advance(30 * SECOND);
    expect(world.requestCalls).toBe(calls);
  });

  it('shows elapsed time on the waiting line from the moment the path opened', async () => {
    const test = await startAgentPath();
    await advance(65 * SECOND);
    const waiting = test.ctx.screen.querySelector('.cxc-term-body .cxc-line:last-child')!;
    expect(textOf(waiting)).toContain('waiting for approval');
    expect(textOf(waiting.querySelector('.cxc-elapsed'))).toBe('1:05');
  });
});
