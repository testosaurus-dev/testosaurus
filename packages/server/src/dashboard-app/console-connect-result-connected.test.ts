// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readConnectRequest, storeConnectCode } from './connect-state';
import type { ConnectStatus } from './connect-api';
import { appFixtureProject, approvedState, connectedState, createRig, NOW, REQUEST_ID, setVisibility } from './console-connect-result-test-kit';
import type { Rig } from './console-connect-result-test-kit';
import { clockSeconds } from './console-issue-model';
import { issue } from './console-test-kit';

vi.hoisted(() => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
});

let rig: Rig;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
  sessionStorage.clear();
  window.history.replaceState({}, '', '/dashboard/?ui=console');
});

afterEach(() => {
  rig?.stop();
  setVisibility('visible');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

const REPORT_ID = 'abcdef0123456789';
const WIDGET_AT = '2026-10-20T12:00:20.000Z';
const REPORT_AT = '2026-10-20T12:01:10.000Z';

function issuesRoute(items: unknown[]): NonNullable<Parameters<typeof createRig>[0]> {
  return { route: ({ url }) => (url.pathname === '/api/issues' ? { status: 200, data: { items, ids: [], total: items.length, reportTotal: items.length, page: 1, perPage: 1, stats: {} } } : undefined) };
}

function paperLines(): string[] {
  return Array.from(rig.canvas.paper.querySelectorAll('.cxt-card .cxt-step')).map((node) => node.textContent ?? '');
}

describe('connected: the moment', () => {
  it('shows the eyebrow, heading, body, buttons and the revoke note, with focus on the heading', async () => {
    rig = await createRig();
    rig.render(connectedState());
    const eyebrow = rig.canvas.paper.querySelector('.cxc-eyebrow')!;
    expect(eyebrow.textContent).toBe('■ connected');
    expect(eyebrow.classList.contains('connect-eyebrow')).toBe(true);
    expect(rig.heading()!.textContent).toBe('›claude code is connected');
    expect(rig.root.activeElement).toBe(rig.heading());
    expect(rig.paper()).toContain('Pocket Recipes is ready. Go back to your terminal; Claude Code finishes installing the widget.');
    expect(rig.buttons()).toEqual(['Open the inbox', 'app settings']);
    expect(rig.button('Open the inbox').classList.contains('ui-btn-primary')).toBe(true);
    expect(rig.canvas.paper.querySelectorAll('.ui-btn-primary')).toHaveLength(1);
    expect(rig.canvas.paper.querySelector('.cxt-note')!.textContent).toBe('You can revoke this under Settings → Agent access.');
    expect(rig.canvas.element.querySelector('.cxc-art')!.getAttribute('data-art')).toBe('celebrate');
    expect(rig.canvas.paper.querySelector('.cxt-announce')!.getAttribute('role')).toBe('status');
    expect(rig.titles.at(-1)).toBe('Claude Code is connected');
  });

  it('names the agent from the data', async () => {
    rig = await createRig();
    rig.render(connectedState({ client: 'codex' }));
    expect(rig.heading()!.textContent).toBe('›codex is connected');
    expect(rig.paper()).toContain('Codex finishes installing the widget.');
  });
});

describe('connected: the live card before any widget load', () => {
  it('lists approved, key collected and the first-report wait with elapsed time, and the generic next line', async () => {
    rig = await createRig();
    rig.render(approvedState({ approvedAt: '2026-10-20T11:59:50.000Z' }));
    rig.render(connectedState({ connectedAt: '2026-10-20T11:59:58.000Z' }));
    const card = rig.canvas.paper.querySelector('.cxt-card')!;
    expect(card.classList.contains('connect-live')).toBe(true);
    expect(card.querySelector('.cxt-card-eyebrow')!.textContent).toBe('live');
    expect(card.querySelector('.cxt-card-meta')!.textContent).toBe('pocket recipes · checks every 3 s');
    const lines = paperLines();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('approved for Pocket Recipes');
    expect(lines[0]).toContain(clockSeconds('2026-10-20T11:59:50.000Z'));
    expect(lines[1]).toContain('key collected by Claude Code');
    expect(lines[1]).toContain(clockSeconds('2026-10-20T11:59:58.000Z'));
    expect(lines[2]).toContain('waiting for the first report');
    expect(lines[2]).toContain('0:02');
    expect(rig.canvas.paper.querySelector('.cxt-card .cxt-next')!.textContent).toBe('next: open your app, click the feedback button and send anything.');
    expect(card.textContent).not.toContain('widget seen');
  });

  it('counts the elapsed time up and keeps it out of the accessibility tree', async () => {
    rig = await createRig();
    rig.render(connectedState());
    const elapsed = rig.canvas.paper.querySelector('.cxt-elapsed')!;
    expect(elapsed.textContent).toBe('0:00');
    expect(elapsed.getAttribute('aria-hidden')).toBe('true');
    await advance(5000);
    expect(elapsed.textContent).toBe('0:05');
  });

  it('leaves the elapsed time and the approval time out without a recorded time', async () => {
    rig = await createRig();
    rig.render(connectedState({ connectedAt: null }));
    expect(rig.canvas.paper.querySelector('.cxt-elapsed')).toBeNull();
    expect(rig.canvas.paper.querySelector('.cxt-card .cxt-time')).toBeNull();
    expect(rig.inkLines().at(-1)).toContain('waiting for the first report');
  });

  it('writes the key collected, waiting lines on the ink with recorded times', async () => {
    rig = await createRig();
    rig.render(approvedState({ approvedAt: '2026-10-20T11:59:50.000Z' }));
    rig.render(connectedState({ connectedAt: '2026-10-20T11:59:58.000Z' }));
    const lines = rig.inkLines();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('approved for Pocket Recipes');
    expect(lines[0]).toContain(clockSeconds('2026-10-20T11:59:50.000Z'));
    expect(lines[1]).toContain('key collected by Claude Code');
    expect(lines[1]).toContain(clockSeconds('2026-10-20T11:59:58.000Z'));
    expect(lines[2]).toContain('waiting for the first report');
    expect(lines.some((line) => line.includes('collect the key'))).toBe(false);
    const waiting = rig.canvas.terminal!.element.querySelectorAll('.cxc-line')[2];
    expect(waiting.querySelector('.cxc-testo')).not.toBeNull();
    expect(waiting.querySelector('.cxc-elapsed')).not.toBeNull();
  });

  it('follows the poll from approved to connected through the router', async () => {
    const answer: ConnectStatus = { status: 'consumed', project: { id: 'p1', name: 'Pocket Recipes' }, connectedAt: '2026-10-20T12:00:03.000Z', consumedAt: '2026-10-20T12:00:03.000Z', client: 'claude-code', domains: ['localhost'] };
    rig = await createRig({ follow: true, route: ({ url }) => (url.pathname === `/api/connect/requests/${REQUEST_ID}` ? { status: 200, data: answer } : undefined) });
    rig.fixture.projects = [appFixtureProject()];
    rig.canvas.terminal!.append({ glyph: '…', text: 'waiting for approval: TVMT-XRQH', live: true, since: NOW });
    rig.render(approvedState());
    await advance(3000);
    expect(rig.heading()!.textContent).toBe('›claude code is connected');
    const lines = rig.inkLines();
    expect(lines.map((line) => line.replace(/\s*\d\d:\d\d:\d\d\s*/, ' ').trim().replace(/\s*\d+:\d\d$/, ''))).toEqual([
      '✓ approved for Pocket Recipes',
      '✓ key collected by Claude Code',
      '… waiting for the first report'
    ]);
  });
});

describe('connected: watching the app', () => {
  it('checks the apps at once and then every 3 seconds, only while visible', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    rig.render(connectedState());
    await advance(0);
    expect(rig.requestsTo('/api/projects')).toBe(1);
    await advance(3000);
    expect(rig.requestsTo('/api/projects')).toBe(2);
    setVisibility('hidden');
    await advance(30_000);
    expect(rig.requestsTo('/api/projects')).toBe(2);
    setVisibility('visible');
    await advance(0);
    expect(rig.requestsTo('/api/projects')).toBe(3);
  });

  it('adds the widget-seen line, with its time and host, and names the host in the next line', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    rig.render(connectedState());
    await advance(0);
    expect(paperLines()).toHaveLength(3);
    rig.fixture.projects = [appFixtureProject({ widget_first_seen_host: 'localhost:5173', widget_first_seen_at: WIDGET_AT })];
    await advance(3000);
    const lines = paperLines();
    expect(lines).toHaveLength(4);
    expect(lines[2]).toContain('widget seen on localhost:5173');
    expect(lines[2]).toContain(clockSeconds(WIDGET_AT));
    expect(lines[3]).toContain('waiting for the first report');
    expect(rig.canvas.paper.querySelector('.cxt-card .cxt-next')!.textContent).toBe('next: Open localhost:5173, click the feedback button and send anything.');
    const ink = rig.inkLines();
    expect(ink.map((line) => line.replace(/\s*\d\d:\d\d:\d\d/, '').replace(/\s*\d+:\d\d$/, ''))).toEqual([
      '✓ approved for Pocket Recipes',
      '✓ key collected by Claude Code',
      '✓ widget seen on localhost:5173',
      '… waiting for the first report'
    ]);
    expect(ink[2]).toContain(clockSeconds(WIDGET_AT));
  });

  it('shows the first report with its facts when it was analysed, and stops polling', async () => {
    rig = await createRig(issuesRoute([{ ...issue(REPORT_ID, 'saving a recipe fails'), severity: 'critical', created_at: REPORT_AT }]));
    rig.fixture.projects = [appFixtureProject({ widget_first_seen_host: 'localhost:5173', widget_first_seen_at: WIDGET_AT })];
    rig.render(connectedState());
    await advance(0);
    expect(paperLines().at(-1)).toContain('waiting for the first report');
    rig.fixture.projects = [appFixtureProject({ widget_first_seen_host: 'localhost:5173', widget_first_seen_at: WIDGET_AT, first_submission_at: REPORT_AT })];
    await advance(3000);
    const lines = paperLines();
    expect(lines.at(-1)).toContain('first report in · critical · saving a recipe fails');
    expect(lines.at(-1)).toContain(clockSeconds(REPORT_AT));
    expect(lines.some((line) => line.includes('waiting for the first report'))).toBe(false);
    expect(rig.canvas.paper.querySelector('.cxt-card-eyebrow')!.textContent).toBe('done');
    expect(rig.canvas.paper.querySelector('.cxt-card-meta')!.textContent).toBe('pocket recipes');
    expect(rig.canvas.paper.querySelector('.cxt-elapsed')).toBeNull();
    const issueCall = rig.fixture.requests.find((request) => request.url.startsWith('/api/issues'))!;
    expect(issueCall.url).toContain('project=p1');
    expect(issueCall.url).toContain('perPage=1');
    const ink = rig.inkLines();
    expect(ink.at(-1)).toContain('report abcdef01 · critical · saving a recipe fails');
    expect(ink.at(-1)).toContain(clockSeconds(REPORT_AT));
    expect(ink.some((line) => line.includes('waiting for the first report'))).toBe(false);
    const polled = rig.requestsTo('/api/projects');
    await advance(60_000);
    expect(rig.requestsTo('/api/projects')).toBe(polled);
  });

  it('states only facts it has when the first report is not analysed', async () => {
    rig = await createRig(issuesRoute([{ ...issue(REPORT_ID), severity: null, title: null, category: null, created_at: REPORT_AT }]));
    rig.fixture.projects = [appFixtureProject({ first_submission_at: REPORT_AT })];
    rig.render(connectedState());
    await advance(0);
    expect(paperLines().at(-1)).toMatch(/first report in\d\d:/);
    expect(paperLines().at(-1)).not.toContain('·');
    expect(rig.inkLines().at(-1)).toContain('report abcdef01');
    expect(rig.inkLines().at(-1)).not.toContain('·');
  });

  it('still says a first report is in when the report list cannot be read', async () => {
    rig = await createRig({ route: ({ url }) => (url.pathname === '/api/issues' ? { status: 500, data: { error: 'down' } } : undefined) });
    rig.fixture.projects = [appFixtureProject({ first_submission_at: REPORT_AT })];
    rig.render(connectedState());
    await advance(0);
    expect(rig.fail).not.toHaveBeenCalled();
    expect(paperLines().at(-1)).toContain('first report in');
    expect(rig.inkLines().at(-1)).toContain('first report in');
    expect(rig.inkLines().at(-1)).toContain(clockSeconds(REPORT_AT));
  });

  it('stops watching when the signal aborts', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    rig.render(connectedState());
    await advance(3000);
    const count = rig.requestsTo('/api/projects');
    rig.stop();
    await advance(60_000);
    expect(rig.requestsTo('/api/projects')).toBe(count);
  });

  it('keeps waiting through a server error on the apps list', async () => {
    rig = await createRig();
    rig.fixture.projectsStatus = 500;
    rig.render(connectedState());
    await advance(6000);
    expect(rig.fail).not.toHaveBeenCalled();
    rig.fixture.projectsStatus = null;
    rig.fixture.projects = [appFixtureProject({ widget_first_seen_host: 'localhost:5173', widget_first_seen_at: WIDGET_AT })];
    await advance(3000);
    expect(paperLines().some((line) => line.includes('widget seen on localhost:5173'))).toBe(true);
  });

  it('sends a 401 to the host restart and an unexpected rejection to flow.fail', async () => {
    rig = await createRig();
    rig.fixture.signedIn = false;
    rig.render(connectedState());
    await advance(0);
    expect(rig.restart).toHaveBeenCalledTimes(1);
    rig.stop();
    const boom = new TypeError('network down');
    rig = await createRig({
      route: ({ url }) => {
        if (url.pathname === '/api/projects') throw boom;
        return undefined;
      }
    });
    rig.render(connectedState());
    await advance(0);
    expect(rig.fail).toHaveBeenCalledWith(boom);
  });

  it('does not watch an app it does not know, and leaves out app settings', async () => {
    rig = await createRig();
    rig.render(connectedState({ project: null }));
    await advance(10_000);
    expect(rig.requestsTo('/api/projects')).toBe(0);
    expect(rig.buttons()).toEqual(['Open the inbox']);
    expect(rig.paper()).toContain('Your app is ready.');
    expect(rig.canvas.paper.querySelector('.cxt-elapsed')).toBeNull();
  });
});

describe('connected: announcements', () => {
  it('keeps one status region across progress updates', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    rig.render(connectedState());
    await advance(0);
    const region = rig.canvas.paper.querySelector('.cxt-live-lines')!;
    expect(region.getAttribute('role')).toBe('status');
    rig.fixture.projects = [appFixtureProject({ widget_first_seen_host: 'localhost:5173', widget_first_seen_at: WIDGET_AT })];
    await advance(3000);
    expect(rig.canvas.paper.querySelector('.cxt-live-lines')).toBe(region);
    expect(region.textContent).toContain('widget seen on localhost:5173');
  });

  it('has no done label when there is no app to watch', async () => {
    rig = await createRig();
    rig.render(connectedState({ project: null }));
    expect(rig.canvas.paper.querySelector('.cxt-card-eyebrow')).toBeNull();
  });
});

describe('connected: leaving', () => {
  it('Open the inbox clears the stored request, lands on the app inbox and restarts', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    storeConnectCode('BCDFGHJK');
    rig.render(connectedState());
    rig.button('Open the inbox').click();
    const url = new URL(window.location.href);
    expect(url.pathname).toBe('/dashboard/');
    expect(url.searchParams.get('view')).toBe('inbox');
    expect(url.searchParams.get('project')).toBe('p1');
    expect(url.searchParams.get('ui')).toBe('console');
    expect(readConnectRequest()).toBeNull();
    expect(rig.restart).toHaveBeenCalledTimes(1);
  });

  it('app settings opens the install page of the app the same way', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    storeConnectCode('BCDFGHJK');
    rig.render(connectedState());
    rig.button('app settings').click();
    const url = new URL(window.location.href);
    expect(url.searchParams.get('view')).toBe('settings');
    expect(url.searchParams.get('section')).toBe('install');
    expect(url.searchParams.get('project')).toBe('p1');
    expect(readConnectRequest()).toBeNull();
    expect(rig.restart).toHaveBeenCalledTimes(1);
  });

  it('Enter on the page opens the inbox, but not from a button or a link', async () => {
    rig = await createRig();
    rig.fixture.projects = [appFixtureProject()];
    rig.render(connectedState());
    const settings = rig.button('app settings');
    settings.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(rig.restart).not.toHaveBeenCalled();
    rig.heading()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(rig.restart).toHaveBeenCalledTimes(1);
    expect(new URL(window.location.href).searchParams.get('view')).toBe('inbox');
  });
});
