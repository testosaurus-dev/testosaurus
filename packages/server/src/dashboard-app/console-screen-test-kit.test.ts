// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleAuthHost, ConsoleSignedInHost } from './console-front';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle } from './console-screen';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest } from './console-screen-test-kit';
import { bootConsole, createFixture, installFetch, mountDirect, requestsTo, settle, shutdown } from './console-test-kit';
import type { Fixture } from './console-test-kit';

let current: ScreenTest | null = null;

afterEach(async () => {
  await current?.destroy();
  current = null;
  await shutdown();
});

interface Probe {
  ctx: ConsoleScreenContext | null;
  mounts: number;
  destroyed: number;
  seen: { projectId: string | null; toastsFound: boolean } | null;
}

function probeScreen(extra: (ctx: ConsoleScreenContext) => ConsoleScreenHandle | void = () => undefined): { probe: Probe; screen: ConsoleScreen } {
  const probe: Probe = { ctx: null, mounts: 0, destroyed: 0, seen: null };
  const screen: ConsoleScreen = {
    needsProject: false,
    mount(ctx) {
      probe.mounts += 1;
      probe.ctx = ctx;
      ctx.screen.textContent = 'probe screen';
      const handle = extra(ctx) ?? {};
      return { ...handle, destroy: () => { probe.destroyed += 1; handle.destroy?.(); } };
    }
  };
  return { probe, screen };
}

async function mount(screen: ConsoleScreen | (() => Promise<ConsoleScreen | null>), options: Parameters<typeof mountScreenForTest>[1] = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(typeof screen === 'function' ? screen : async () => screen, options);
  return current;
}

describe('mountScreenForTest', () => {
  it('mounts a screen into a workspace frame for the inbox and a plain frame elsewhere', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    expect(probe.ctx!.screen.classList.contains('cx-screen')).toBe(true);
    expect(probe.ctx!.frame.className).toBe('cx-frame cx-workspace');
    expect(probe.ctx!.frame.contains(probe.ctx!.screen)).toBe(true);
    expect(test.root.querySelector('.cx-shell main#view .cx-frame')).not.toBeNull();
    expect(probe.ctx!.location).toMatchObject({ page: 'inbox', project: 'p1' });
    const other = probeScreen();
    await mount(other.screen, { search: '?ui=console&view=insights&project=p1' });
    expect(other.probe.ctx!.frame.className).toBe('cx-frame');
  });

  it('mounts a setup screen into a takeover frame and marks the shell like the real one', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen, { search: '?ui=console&view=setup', projectId: null });
    expect(probe.ctx!.location).toMatchObject({ page: 'setup', section: null, id: null });
    expect(probe.ctx!.frame.className).toBe('cx-frame cx-takeover');
    expect(test.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(true);
    await test.remount();
    expect(test.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(true);
    const other = probeScreen();
    const inbox = await mount(other.screen);
    expect(other.probe.ctx!.frame.className).toBe('cx-frame cx-workspace');
    expect(inbox.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
  });

  it('gives the screen the context values the options describe', async () => {
    const { probe, screen } = probeScreen();
    await mount(screen, { projectId: 'p1', appName: 'Shop', narrow: true, width: 390 });
    expect(probe.ctx!.projectId).toBe('p1');
    expect(probe.ctx!.appName).toBe('Shop');
    expect(probe.ctx!.narrow).toBe(true);
    expect(probe.ctx!.session).toEqual({ id: 'u1', email: 'dev@example.com' });
    expect(window.innerWidth).toBe(390);
    expect(probe.ctx!.isCurrent()).toBe(true);
    expect(probe.ctx!.signal.aborted).toBe(false);
  });

  it('derives the app name from the projects and a desktop width when the options say nothing', async () => {
    const { probe, screen } = probeScreen();
    await mount(screen);
    expect(probe.ctx!.appName).toBe('Demo');
    expect(probe.ctx!.narrow).toBe(false);
    expect(window.innerWidth).toBe(1280);
  });

  it('treats a narrow width as a phone unless told otherwise', async () => {
    const { probe, screen } = probeScreen();
    await mount(screen, { width: 390 });
    expect(probe.ctx!.narrow).toBe(true);
  });

  it('serves the owner by default and a member when asked', async () => {
    const owner = probeScreen();
    await mount(owner.screen);
    expect(owner.probe.ctx!.isMember()).toBe(false);
    expect(owner.probe.ctx!.isOperator()).toBe(false);
    expect(owner.probe.ctx!.access()).toMatchObject({ workspaceRole: 'owner' });
    const member = probeScreen();
    await mount(member.screen, { member: true });
    expect(member.probe.ctx!.isMember()).toBe(true);
    expect(member.probe.ctx!.access()).toMatchObject({ workspaceRole: 'member', ownerEmail: 'owner@example.com' });
  });

  it('records navigation and writes the URL for setParams', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const before = window.history.length;
    probe.ctx!.go({ page: 'inbox', id: 'r2' }, { replace: true });
    probe.ctx!.go({ page: 'insights' });
    probe.ctx!.goHref('https://example.com/x');
    probe.ctx!.setParams({ q: 'crash', page: '2' }, 'push');
    expect(new URL(window.location.href).searchParams.get('q')).toBe('crash');
    expect(window.history.length).toBe(before + 1);
    probe.ctx!.setParams({ page: null, q: 'boom' }, 'replace');
    expect(window.history.length).toBe(before + 1);
    expect(new URL(window.location.href).searchParams.has('page')).toBe(false);
    expect(new URL(window.location.href).searchParams.get('q')).toBe('boom');
    expect(test.calls.go).toEqual([{ target: { page: 'inbox', id: 'r2' }, replace: true }, { target: { page: 'insights' }, replace: false }]);
    expect(test.calls.goHref).toEqual([{ href: 'https://example.com/x', replace: false }]);
    expect(test.calls.setParams).toEqual([{ patch: { q: 'crash', page: '2' }, mode: 'push' }, { patch: { page: null, q: 'boom' }, mode: 'replace' }]);
  });

  it('builds hrefs from the current URL and the active app', async () => {
    const { probe, screen } = probeScreen();
    await mount(screen, { search: '?ui=console&view=inbox&project=p1&severity=low&id=r1' });
    const href = new URL(probe.ctx!.href({ page: 'settings', section: 'billing' }));
    expect(href.searchParams.get('view')).toBe('settings');
    expect(href.searchParams.get('section')).toBe('billing');
    expect(href.searchParams.get('project')).toBe('p1');
    const inbox = new URL(probe.ctx!.inboxHref({ status: 'all' }));
    expect(Object.fromEntries(inbox.searchParams.entries())).toEqual({ ui: 'console', view: 'inbox', project: 'p1', status: 'all' });
    expect(new URL(probe.ctx!.inboxHref({}, 'p9')).searchParams.get('project')).toBe('p9');
  });

  it('records the toasts a screen raises and draws them in the shared toast stack', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const handle = probe.ctx!.toast('Saved.', 'done', { persistent: true });
    probe.ctx!.toast('Plain.');
    expect(test.calls.toasts).toEqual([{ message: 'Saved.', tone: 'done', options: { persistent: true } }, { message: 'Plain.', tone: undefined, options: undefined }]);
    expect(test.root.querySelector('#cx-toasts .toast .cx-toast-text')!.textContent).toBe('Saved.');
    expect(handle.isVisible()).toBe(true);
    handle.dismiss();
    expect(handle.isVisible()).toBe(false);
  });

  it('runs a toast action on u while its toast is up and not afterwards', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const run = vi.fn();
    probe.ctx!.toast('Resolved.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run } });
    expect(test.press('u').defaultPrevented).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(test.root.querySelector('#cx-toasts .toast')).toBeNull();
    expect(test.press('u').defaultPrevented).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('lists the screen bindings and drops them when the screen is destroyed', async () => {
    const run = vi.fn(() => true);
    const { probe, screen } = probeScreen((ctx) => {
      ctx.keys.register([{ id: 'fake-open', keys: ['o'], group: 'inbox', label: 'open the fake', run }]);
    });
    const test = await mount(screen);
    expect(test.keys().map((binding) => binding.id)).toContain('fake-open');
    test.press('o');
    expect(run).toHaveBeenCalledTimes(1);
    expect(probe.ctx!.keys.singleKeysEnabled()).toBe(true);
    await test.destroy();
    current = null;
    expect(test.keys().map((binding) => binding.id)).not.toContain('fake-open');
    expect(probe.ctx!.signal.aborted).toBe(true);
    expect(probe.destroyed).toBe(1);
  });

  it('ignores navigation, keys, chrome and subscriptions from a destroyed screen like the shell does', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const ctx = probe.ctx!;
    await test.remount();
    const listener = vi.fn();
    const chrome = test.calls.chrome;
    const immersive = test.calls.immersive.length;
    ctx.go({ page: 'insights' });
    ctx.goHref('/dashboard/?ui=console&view=insights');
    ctx.setParams({ q: 'late' }, 'replace');
    ctx.setImmersive(true);
    ctx.chromeChanged();
    const off = ctx.keys.register([{ id: 'late-key', keys: ['l'], group: 'inbox', label: 'late', run: () => true }]);
    ctx.status.subscribe(listener)();
    off();
    test.setSnapshot({});
    expect(test.calls.go).toHaveLength(0);
    expect(test.calls.goHref).toHaveLength(0);
    expect(test.calls.setParams).toHaveLength(0);
    expect(test.calls.immersive).toHaveLength(immersive);
    expect(test.calls.chrome).toBe(chrome);
    expect(new URL(window.location.href).searchParams.get('q')).toBeNull();
    expect(test.keys().map((binding) => binding.id)).not.toContain('late-key');
    expect(listener).not.toHaveBeenCalled();
  });

  it('destroys the handle before it aborts the screen signal', async () => {
    let abortedAtDestroy: boolean | null = null;
    const { screen } = probeScreen((ctx) => ({ destroy: () => { abortedAtDestroy = ctx.signal.aborted; } }));
    const test = await mount(screen);
    await test.remount();
    expect(abortedAtDestroy).toBe(false);
  });

  it('does not run single keys while a layer with data-cx-layer is open', async () => {
    const run = vi.fn(() => true);
    const { screen } = probeScreen((ctx) => {
      ctx.keys.register([{ id: 'fake-open', keys: ['o'], group: 'inbox', label: 'open the fake', run }]);
    });
    const test = await mount(screen);
    const layer = document.createElement('div');
    layer.setAttribute('data-cx-layer', '');
    test.root.append(layer);
    test.press('o');
    expect(run).not.toHaveBeenCalled();
    layer.remove();
    test.press('o');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('counts key sheet requests, immersive changes, chrome updates, app changes and auth errors', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const shell = test.root.querySelector('.cx-shell')!;
    probe.ctx!.setImmersive(true);
    expect(shell.hasAttribute('data-immersive')).toBe(true);
    probe.ctx!.setImmersive(false);
    expect(shell.hasAttribute('data-immersive')).toBe(false);
    probe.ctx!.chromeChanged();
    probe.ctx!.openCreateApp();
    probe.ctx!.appRenamed('p1', 'Renamed');
    await probe.ctx!.appsChanged();
    probe.ctx!.onAuthError();
    probe.ctx!.keys.openSheet(null);
    expect(test.calls).toMatchObject({ immersive: [true, false], chrome: 1, created: 1, renamed: [{ id: 'p1', name: 'Renamed' }], appsChanged: 1, authErrors: 1, keySheets: 1 });
    expect(test.root.getElementById('shortcut-sheet')).not.toBeNull();
  });

  it('serves a ready status snapshot and tells subscribers about setSnapshot', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen, { snapshot: { openIssues: 4 } });
    expect(probe.ctx!.status.snapshot()).toMatchObject({ ready: true, heartbeat: { state: 'live' }, agent: { kind: 'none' }, plan: { plan: 'free' }, apps: { count: 1, limit: 1 }, openIssues: 4 });
    const seen: Array<number | null> = [];
    const off = probe.ctx!.status.subscribe((snapshot) => seen.push(snapshot.openIssues));
    test.setSnapshot({ openIssues: 9 });
    expect(seen).toEqual([9]);
    expect(probe.ctx!.status.snapshot().openIssues).toBe(9);
    off();
    test.setSnapshot({ openIssues: 10 });
    expect(seen).toEqual([9]);
    await expect(probe.ctx!.status.refresh()).resolves.toBeUndefined();
  });

  it('stops notifying a subscriber when the screen goes away', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const listener = vi.fn();
    probe.ctx!.status.subscribe(listener);
    await test.remount();
    test.setSnapshot({ openIssues: 3 });
    expect(listener).not.toHaveBeenCalled();
  });

  it('remounts the same screen with a fresh context', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen);
    const first = test.ctx;
    await test.remount();
    expect(probe.mounts).toBe(2);
    expect(probe.destroyed).toBe(1);
    expect(first.signal.aborted).toBe(true);
    expect(test.ctx).not.toBe(first);
    expect(test.ctx.signal.aborted).toBe(false);
    expect(test.root.querySelectorAll('.cx-screen')).toHaveLength(1);
  });

  it('shares the module instances with the screen it loads', async () => {
    const seen: Probe['seen'][] = [];
    const loaded = async (): Promise<ConsoleScreen> => {
      const state = await import('./state');
      const toasts = await import('./console-toast');
      return {
        needsProject: false,
        mount(ctx) {
          seen.push({ projectId: state.getActiveProjectId(), toastsFound: false });
          ctx.toast('From the screen module.', 'agent');
          toasts.showConsoleToast('Straight from the module.', 'done');
          seen[0]!.toastsFound = true;
        }
      };
    };
    const test = await mount(loaded, { projectId: 'p7' });
    expect(seen[0]).toEqual({ projectId: 'p7', toastsFound: true });
    expect(test.root.querySelector('#cx-toasts .cx-toast-text')!.textContent).toBe('From the screen module.');
    test.root.querySelector<HTMLButtonElement>('#cx-toasts .cx-toast-dismiss')!.click();
    expect(test.root.querySelector('#cx-toasts .cx-toast-text')!.textContent).toBe('Straight from the module.');
  });

  it('keeps no active app when the options say so', async () => {
    const { probe, screen } = probeScreen();
    const test = await mount(screen, { projectId: null });
    expect(probe.ctx!.projectId).toBeNull();
    expect(test.ctx.appName).toBeNull();
  });

  it('refuses a screen that is null', async () => {
    await expect(mountScreenForTest(async () => null)).rejects.toThrow(/null/);
  });

  it('serves the fixture through its fake fetch and records every request', async () => {
    const fixture = createFixture();
    fixture.responses['/api/fake'] = { hello: 'world' };
    const { probe, screen } = probeScreen();
    const test = await mount(screen, { fixture });
    const response = await fetch('/api/fake');
    expect(await response.json()).toEqual({ hello: 'world' });
    expect(test.fixture).toBe(fixture);
    expect(fixture.requests.map((request) => request.url)).toContain('/api/fake');
    expect(probe.mounts).toBe(1);
  });
});

describe('bootConsole', () => {
  it('boot the real screen set by default', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    expect(Object.keys((await import('./console-screen-set')).CONSOLE_SCREENS)).toHaveLength(15);
    expect(harness.root.querySelector('.cx-screen')).not.toBeNull();
  });

  it('boot with a given set', async () => {
    const { probe, screen } = probeScreen();
    const harness = await bootConsole('?ui=console&view=overview', createFixture(), { screens: { overview: screen } });
    expect(probe.mounts).toBe(1);
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('probe screen');
  });

  it('boots a directly mounted console with a set, and with the real set by default', async () => {
    const { probe, screen } = probeScreen();
    const direct = await mountDirect('?ui=console&view=overview', createFixture(), { screens: { overview: screen } });
    expect(probe.mounts).toBe(1);
    expect(direct.root.querySelector('.cx-screen')!.textContent).toBe('probe screen');
    await mountDirect('?ui=console&view=overview', createFixture());
    expect(Object.keys((await import('./console-screen-set')).CONSOLE_SCREENS)).toHaveLength(15);
  });
});

describe('Fixture.route', () => {
  async function call(fixture: Fixture, path: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
    installFetch(fixture);
    const response = await fetch(path, init);
    return { status: response.status, body: await response.json() };
  }

  it('answers by method and path with any status', async () => {
    const fixture = createFixture();
    fixture.route = ({ method, url }) => {
      if (method === 'PATCH' && url.pathname === '/api/submissions/r1/status') return { status: 409, data: { error: 'Issue changed. Refresh and retry.' } };
      return undefined;
    };
    expect(await call(fixture, '/api/submissions/r1/status', { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) })).toEqual({ status: 409, body: { error: 'Issue changed. Refresh and retry.' } });
    expect(fixture.requests).toEqual([{ url: '/api/submissions/r1/status', method: 'PATCH', body: { status: 'resolved' } }]);
  });

  it('answers by query string', async () => {
    const fixture = createFixture();
    fixture.route = ({ method, url }) => {
      if (method === 'GET' && url.pathname === '/api/issues') return { status: 200, data: { items: [], status: url.searchParams.get('status') } };
      return undefined;
    };
    expect((await call(fixture, '/api/issues?status=resolved')).body).toEqual({ items: [], status: 'resolved' });
    expect((await call(fixture, '/api/issues?status=new')).body).toEqual({ items: [], status: 'new' });
    expect((await call(fixture, '/api/issues')).body).toEqual({ items: [], status: null });
  });

  it('tells GET from POST on the same path and hands over the parsed body', async () => {
    const fixture = createFixture();
    const bodies: unknown[] = [];
    fixture.route = ({ method, url, body }) => {
      if (url.pathname !== '/api/management/keys') return undefined;
      bodies.push(body);
      return method === 'POST' ? { status: 201, data: { key: 'tsk_example' } } : { status: 200, data: { items: ['listed'] } };
    };
    expect(await call(fixture, '/api/management/keys', { method: 'POST', body: JSON.stringify({ name: 'ci' }) })).toEqual({ status: 201, body: { key: 'tsk_example' } });
    expect(await call(fixture, '/api/management/keys')).toEqual({ status: 200, body: { items: ['listed'] } });
    expect(bodies).toEqual([{ name: 'ci' }, null]);
  });

  it('falls through to the built-in answers when the route returns undefined', async () => {
    const fixture = createFixture({ keys: [{ id: 'k1' }] });
    fixture.route = () => undefined;
    expect(await call(fixture, '/api/management/keys')).toEqual({ status: 200, body: { items: [{ id: 'k1' }] } });
    expect((await call(fixture, '/api/projects')).body).toMatchObject({ items: [{ id: 'p1' }] });
  });

  it('is consulted before the session and sign-out paths and before the signed-out guard', async () => {
    const fixture = createFixture({ signedIn: false });
    fixture.route = ({ url }) => {
      if (url.pathname === '/api/auth/get-session') return { status: 200, data: { user: { id: 'routed', email: 'routed@example.com' } } };
      if (url.pathname === '/api/auth/sign-out') return { status: 500, data: { error: 'down' } };
      if (url.pathname === '/api/projects') return { status: 200, data: { items: ['routed'] } };
      return undefined;
    };
    expect((await call(fixture, '/api/auth/get-session')).body).toEqual({ user: { id: 'routed', email: 'routed@example.com' } });
    expect((await call(fixture, '/api/auth/sign-out', { method: 'POST' })).status).toBe(500);
    expect(fixture.signedIn).toBe(false);
    expect((await call(fixture, '/api/projects')).body).toEqual({ items: ['routed'] });
    expect((await call(fixture, '/api/usage')).status).toBe(401);
  });

  it('turns a 4xx reply into the ApiError a screen sees from apiFetch', async () => {
    const fixture = createFixture();
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/submissions/r1/status' ? { status: 409, data: { error: 'Issue changed. Refresh and retry.', code: 'stale' } } : undefined);
    installFetch(fixture);
    const { apiFetch, ApiError } = await import('./api');
    const failure = await apiFetch('/api/submissions/r1/status', undefined, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 409, code: 'stale', message: 'Issue changed. Refresh and retry.' });
  });
});

describe('shutdown and the front doors', () => {
  const sheetsOf = (host: HTMLElement): CSSStyleSheet[] => Array.from(host.shadowRoot!.adoptedStyleSheets).filter((sheet) => Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('cxc-canvas')));

  afterEach(() => {
    vi.doUnmock('./console-auth');
    vi.doUnmock('./console-connect');
    vi.doUnmock('./console-claim');
  });

  function fakeFrontDoor(opened: Array<{ host: HTMLElement; signal: AbortSignal }>): (life: { signal: AbortSignal }) => boolean {
    return (life) => {
      const host = document.getElementById('root')!;
      const root = host.shadowRoot!;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('.cxc-canvas { display: block; }');
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      host.setAttribute('data-ui', 'console');
      const canvas = document.createElement('div');
      canvas.className = 'cxc-canvas';
      root.append(canvas);
      const poll = setInterval(() => {
        if (!canvas.isConnected || life.signal.aborted) {
          clearInterval(poll);
          return;
        }
        void fetch('/api/front-door-poll');
      }, 1000);
      life.signal.addEventListener('abort', () => clearInterval(poll), { once: true });
      opened.push({ host, signal: life.signal });
      return true;
    };
  }

  it('answers the base stylesheet signed out, so a signed-out page adopts it', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ signedIn: false }));
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.adoptedStyleSheets).toHaveLength(2);
    const response = await fetch('/dashboard/base.css');
    expect(response.ok).toBe(true);
  });

  it('boots signed out twice and leaves no front door, sheet, attribute, root or request behind', async () => {
    const first = await bootConsole('', createFixture({ signedIn: false }));
    expect(first.root.querySelector('.cxc-canvas')).not.toBeNull();
    const firstHost = first.host;
    await shutdown();
    expect(document.getElementById('root')).toBeNull();
    expect(firstHost.isConnected).toBe(false);
    expect(firstHost.hasAttribute('data-ui')).toBe(false);
    expect(sheetsOf(firstHost)).toHaveLength(0);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const opened: Array<{ host: HTMLElement; signal: AbortSignal }> = [];
    const fixture = createFixture({ signedIn: false });
    const second = await bootConsole('', fixture, {
      fake: true,
      prepare: () => {
        vi.doMock('./console-auth', () => ({ mountConsoleAuth: fakeFrontDoor(opened) }));
      }
    });
    expect(opened).toHaveLength(1);
    expect(second.host.getAttribute('data-ui')).toBe('console');
    expect(sheetsOf(second.host)).toHaveLength(1);
    expect(second.root.getElementById('auth-screen')).toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    expect(requestsTo(second, '/api/front-door-poll').length).toBeGreaterThan(0);

    await shutdown();
    expect(document.getElementById('root')).toBeNull();
    expect(document.querySelector('[data-ui]')).toBeNull();
    expect(second.host.hasAttribute('data-ui')).toBe(false);
    expect(second.host.hasAttribute('data-motion')).toBe(false);
    expect(sheetsOf(second.host)).toHaveLength(0);
    const before = fixture.requests.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fixture.requests).toHaveLength(before);
    vi.useRealTimers();
  });

  it('logs a console shell out once, removes the root and the attribute and leaves nothing running', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const fixture = createFixture();
    const harness = await bootConsole('?view=overview', fixture, { fake: true });
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
    expect(harness.host.getAttribute('data-ui')).toBe('console');
    let finished = false;
    const closing = shutdown().then(() => { finished = true; });
    while (!finished) await vi.advanceTimersByTimeAsync(10);
    await closing;
    expect(requestsTo(harness, '/api/auth/sign-out', 'POST')).toHaveLength(1);
    expect(document.getElementById('root')).toBeNull();
    expect(harness.host.hasAttribute('data-ui')).toBe(false);
    const before = fixture.requests.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fixture.requests).toHaveLength(before);
    vi.useRealTimers();
  });

  it('removes the root of a directly mounted console and of a booted console too', async () => {
    await mountDirect('?ui=console&view=overview');
    expect(document.getElementById('root')).not.toBeNull();
    await shutdown();
    expect(document.getElementById('root')).toBeNull();
    const booted = await bootConsole('');
    expect(booted.root.querySelector('.cx-shell')).not.toBeNull();
    await shutdown();
    expect(document.getElementById('root')).toBeNull();
    await shutdown();
  });

  it('hands a connect front door its signed-in host, answers its requests through the route first and cleans up after it', async () => {
    const hosts: ConsoleSignedInHost[] = [];
    const fixture = createFixture();
    fixture.route = ({ url }) => (url.pathname === '/api/connect/routed' ? { status: 200, data: { routed: true } } : undefined);
    const harness = await bootConsole('?ui=console&connect=BCDFGHJK&agent=claude-code', fixture, {
      prepare: () => {
        vi.doMock('./console-connect', () => ({
          mountConsoleConnect: (host: ConsoleSignedInHost) => {
            hosts.push(host);
            return true;
          }
        }));
      }
    });
    expect(hosts).toHaveLength(1);
    expect(hosts[0].session).toEqual({ id: 'u1', email: 'dev@example.com' });
    expect(hosts[0].isLive()).toBe(true);
    expect(hosts[0].signal.aborted).toBe(false);
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(await (await fetch('/api/connect/routed')).json()).toEqual({ routed: true });
    await shutdown();
    expect(document.getElementById('root')).toBeNull();
  });

  it('hands a claim front door its signed-in host for a beta invitation address', async () => {
    const hosts: ConsoleSignedInHost[] = [];
    const token = 'b'.repeat(64);
    const harness = await bootConsole(`?ui=console&betaInvite=${token}`, createFixture(), {
      prepare: () => {
        vi.doMock('./console-claim', () => ({
          mountConsoleClaim: (host: ConsoleSignedInHost) => {
            hosts.push(host);
            return true;
          }
        }));
      }
    });
    expect(hosts).toHaveLength(1);
    expect(hosts[0].session.email).toBe('dev@example.com');
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(new URL(window.location.href).searchParams.has('betaInvite')).toBe(false);
    await shutdown();
    expect(document.getElementById('root')).toBeNull();
  });

  it('hands a sign-in front door a host whose restart boots again', async () => {
    const hosts: ConsoleAuthHost[] = [];
    const fixture = createFixture({ signedIn: false });
    await bootConsole('?ui=console', fixture, {
      prepare: () => {
        vi.doMock('./console-auth', () => ({
          mountConsoleAuth: (host: ConsoleAuthHost) => {
            hosts.push(host);
            return true;
          }
        }));
      }
    });
    expect(hosts).toHaveLength(1);
    const sessionsBefore = fixture.requests.filter((request) => request.url.includes('/api/auth/get-session')).length;
    hosts[0].restart();
    await settle();
    expect(fixture.requests.filter((request) => request.url.includes('/api/auth/get-session')).length).toBe(sessionsBefore + 1);
    expect(hosts[0].isLive()).toBe(false);
    expect(hosts).toHaveLength(2);
  });
});
