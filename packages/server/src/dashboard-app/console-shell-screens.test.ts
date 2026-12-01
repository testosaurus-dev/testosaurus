// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleScreen, ConsoleScreenContext, ConsoleScreenHandle, ConsoleScreenKey, ConsoleScreenSet } from './console-screen';
import { PROJECT, bootConsole, controllableViewport, createFixture, historyBack, issue, mountDirect, narrowViewport, press, settle, shutdown, text } from './console-test-kit';
import type { Fixture, Harness } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  narrowViewport(false);
  await shutdown();
  for (let step = window.history.length; step > 0; step -= 1) window.history.forward();
});

interface Fake {
  screen: ConsoleScreen;
  mounts: ConsoleScreenContext[];
  destroyed: number;
  ctx(): ConsoleScreenContext;
}

interface FakeOptions {
  needsProject?: boolean;
  handle?: (ctx: ConsoleScreenContext) => ConsoleScreenHandle | void;
  onMount?: (ctx: ConsoleScreenContext) => void;
  throws?: boolean;
  label?: string;
}

function fake(options: FakeOptions = {}): Fake {
  const mounts: ConsoleScreenContext[] = [];
  const result: Fake = {
    mounts,
    destroyed: 0,
    ctx: () => mounts[mounts.length - 1],
    screen: {
      needsProject: options.needsProject ?? false,
      mount(ctx) {
        mounts.push(ctx);
        if (options.throws) throw new Error('screen exploded');
        ctx.screen.textContent = options.label ?? 'fake screen';
        options.onMount?.(ctx);
        const handle = options.handle?.(ctx) ?? {};
        return { ...handle, destroy: () => { result.destroyed += 1; handle.destroy?.(); } };
      }
    }
  };
  return result;
}

const reports = (): Array<Record<string, unknown>> => [issue('r1'), issue('r2')];

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

function byId<T extends HTMLElement = HTMLElement>(harness: Harness, id: string): T {
  return harness.root.getElementById(id) as T;
}

function sheetRows(harness: Harness): string[] {
  return Array.from(harness.root.querySelectorAll('#shortcut-sheet tbody tr td')).map((node) => text(node));
}

async function openSheet(harness: Harness): Promise<string[]> {
  press(window, '?', { shiftKey: true });
  await settle(1);
  const rows = sheetRows(harness);
  press(byId(harness, 'shortcut-sheet'), 'Escape');
  await settle(1);
  return rows;
}

async function boot(search: string, screens: ConsoleScreenSet, fixture: Fixture = createFixture({ issues: reports() })): Promise<Harness> {
  return bootConsole(search, fixture, { screens });
}

describe('console shell: screen dispatch', () => {
  it('1. mounts the real inbox, settings and overview screens when no set is given', async () => {
    const inbox = await bootConsole('?ui=console&view=inbox&project=p1', createFixture({ issues: reports() }));
    expect(text(inbox.root.querySelector('.cx-workspace .cx-screen h1'))).toBe('›inbox');
    const settings = await bootConsole('?ui=console&view=settings&section=general&project=p1');
    expect(text(settings.root.querySelector('.cx-settings .cx-screen h1'))).toBe('›general');
    const overview = await bootConsole('?ui=console&view=overview&project=p1');
    expect(text(overview.root.querySelector('.cx-screen h1'))).toBe('›overview');
  });

  it('1b. registers no row keys of its own on any page', async () => {
    const harness = await bootConsole('?ui=console&view=insights&project=p1');
    const rows = await openSheet(harness);
    expect(rows).not.toContain('next row');
    expect(rows).not.toContain('previous row');
    expect(rows).not.toContain('open the issue');
    press(window, 'j');
    expect(harness.root.activeElement).toBeNull();
  });
});

describe('console shell: what a console screen gets', () => {
  it('2. mounts into the workspace frame with the context values and none of the classic inbox wiring', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const ctx = inbox.ctx();
    expect(inbox.mounts).toHaveLength(1);
    expect(ctx.projectId).toBe('p1');
    expect(ctx.appName).toBe('Demo');
    expect(ctx.narrow).toBe(false);
    expect(ctx.frame.classList.contains('cx-workspace')).toBe(true);
    expect(ctx.frame.classList.contains('cx-frame')).toBe(true);
    expect(ctx.frame.contains(ctx.screen)).toBe(true);
    expect(ctx.screen.classList.contains('cx-screen')).toBe(true);
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('fake screen');
    expect(harness.root.querySelector('.inbox-view')).toBeNull();
    expect(harness.root.querySelector('#inbox-table')).toBeNull();
    expect(ctx.location).toMatchObject({ page: 'inbox', project: 'p1', id: null });
    expect(ctx.session).toEqual({ id: 'u1', email: 'dev@example.com' });
    expect(ctx.isMember()).toBe(false);
    expect(ctx.isOperator()).toBe(false);
    expect(ctx.access()).toMatchObject({ workspaceRole: 'owner' });
    expect(ctx.isCurrent()).toBe(true);
    const rows = await openSheet(harness);
    expect(rows).not.toContain('next row');
    press(window, 'j');
    expect(params().get('id')).toBeNull();
  });

  it('2b. gives a settings screen the settings frame and a plain page the plain frame', async () => {
    const general = fake();
    const insights = fake();
    const harness = await boot('?ui=console&view=settings&section=general&project=p1', { 'settings:general': general.screen, insights: insights.screen });
    expect(general.ctx().frame.className).toBe('cx-frame cx-settings');
    expect(general.ctx().screen.closest('.cx-settings-body')).not.toBeNull();
    expect(harness.root.querySelector('.cx-subnav')).not.toBeNull();
    expect(harness.root.querySelector('.settings-heading')).toBeNull();
    press(window, 'g');
    press(window, 'n');
    await settle();
    expect(insights.ctx().frame.className).toBe('cx-frame');
  });

  it('2c. reports a phone to the screen and keeps the settings root on the shell', async () => {
    narrowViewport(true);
    const general = fake();
    const harness = await boot('?ui=console&view=settings&project=p1', { 'settings:general': general.screen });
    expect(general.mounts).toHaveLength(0);
    expect(harness.root.querySelector('.cx-settings.is-root')).not.toBeNull();
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(inbox.ctx().narrow).toBe(true);
  });

  it('2d. turns the routing section and tab into the integrations screen without an extra history entry', async () => {
    for (const search of ['?ui=console&view=settings&section=routing&project=p1', '?ui=console&view=settings&tab=routing&project=p1']) {
      const integrations = fake();
      const harness = await boot(search, { 'settings:integrations': integrations.screen });
      expect(integrations.mounts, search).toHaveLength(1);
      expect(params().get('view')).toBe('settings');
      expect(params().get('section')).toBe('integrations');
      expect(params().has('tab')).toBe(false);
      expect(window.history.length, search).toBe(harness.historyBefore);
      expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('integrations');
    }
  });

  it('2d2. follows a popped routing url to the integrations screen and canonicalises it', async () => {
    const integrations = fake();
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1', { 'settings:integrations': integrations.screen, inbox: inbox.screen });
    window.history.pushState({}, '', `${window.location.pathname}?ui=console&view=settings&section=routing&project=p1`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    expect(integrations.mounts).toHaveLength(1);
    expect(params().get('section')).toBe('integrations');
  });

  it('2e. mounts the fake bindings while it is mounted and takes them away when the page changes', async () => {
    const run = vi.fn(() => true);
    const inbox = fake({
      handle: (ctx) => {
        ctx.keys.register([{ id: 'fake-open', keys: ['o'], group: 'inbox', label: 'open the fake', run }]);
      }
    });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(await openSheet(harness)).toContain('open the fake');
    press(window, 'o');
    expect(run).toHaveBeenCalledTimes(1);
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(params().get('view')).toBe('overview');
    expect(await openSheet(harness)).not.toContain('open the fake');
    press(window, 'o');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('2f. aborts the signal and destroys the handle when the page changes, and when the console goes away', async () => {
    const order: string[] = [];
    const inbox = fake({
      handle: (ctx) => {
        ctx.signal.addEventListener('abort', () => order.push('abort'));
        return { destroy: () => { order.push('destroy'); } };
      }
    });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const first = inbox.ctx();
    expect(first.signal.aborted).toBe(false);
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(first.signal.aborted).toBe(true);
    expect(order).toEqual(['destroy', 'abort']);
    expect(inbox.destroyed).toBe(1);
    expect(first.isCurrent()).toBe(false);
    press(window, 'g');
    press(window, 'i');
    await settle();
    expect(inbox.mounts).toHaveLength(2);
    const second = inbox.ctx();
    await shutdown();
    expect(second.signal.aborted).toBe(true);
    expect(inbox.destroyed).toBe(2);
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
  });

  it('2h. leaves the open item to the screen: no pane and no detail dialog open for a link with an id', async () => {
    const inbox = fake();
    const harness = await bootConsole('?ui=console&view=inbox&project=p1&id=r1', createFixture({ issues: reports() }), {
      screens: { inbox: inbox.screen },
      prepare: () => {
        Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true, writable: true });
      }
    });
    await settle();
    expect(inbox.ctx().location.id).toBe('r1');
    expect(harness.root.querySelector('aside')).toBeNull();
    expect(harness.root.getElementById('detail')).toBeNull();
    expect(params().get('id')).toBe('r1');
  });

  it('2g. ignores navigation and keys from a screen that is no longer current', async () => {
    const run = vi.fn(() => true);
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const stale = inbox.ctx();
    press(window, 'g');
    press(window, 'o');
    await settle();
    const before = window.location.href;
    stale.go({ page: 'insights' });
    stale.goHref(before.replace('overview', 'insights'));
    stale.setParams({ q: 'late' }, 'push');
    stale.keys.register([{ id: 'late', keys: ['x'], group: 'inbox', label: 'late', run }]);
    stale.setImmersive(true);
    await settle();
    expect(window.location.href).toBe(before);
    press(window, 'x');
    expect(run).not.toHaveBeenCalled();
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-immersive')).toBe(false);
  });
});

describe('console shell: the URL belongs to the screen', () => {
  it('3. writes parameters with setParams without remounting, and Back restores the previous URL', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const ctx = inbox.ctx();
    const start = window.history.length;
    const first = window.location.href;
    ctx.setParams({ q: 'crash', page: '2' }, 'push');
    expect(params().get('q')).toBe('crash');
    expect(params().get('page')).toBe('2');
    expect(window.history.length).toBe(start + 1);
    expect(inbox.mounts).toHaveLength(1);
    ctx.setParams({ page: null, sort: 'reports' }, 'replace');
    expect(params().has('page')).toBe(false);
    expect(params().get('sort')).toBe('reports');
    expect(window.history.length).toBe(start + 1);
    expect(inbox.mounts).toHaveLength(1);
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
    await historyBack();
    expect(window.location.href).toBe(first);
  });

  it('3b. refreshes the remembered URL and the chrome after setParams', async () => {
    const inbox = fake({ handle: () => ({ titleLeaf: () => `leaf ${new URL(window.location.href).searchParams.get('q') ?? 'none'}` }) });
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(document.title).toBe('leaf none · Testosaurus');
    inbox.ctx().setParams({ q: 'crash' }, 'replace');
    expect(document.title).toBe('leaf crash · Testosaurus');
    expect(inbox.mounts).toHaveLength(1);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    expect(inbox.mounts).toHaveLength(1);
  });

  it('3c. moves between issues with go and syncItem, without remounting', async () => {
    const synced: Array<string | null> = [];
    const inbox = fake({ handle: () => ({ syncItem: (id) => { synced.push(id); } }) });
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const start = window.history.length;
    inbox.ctx().go({ page: 'inbox', id: 'r2' });
    await settle();
    expect(synced).toEqual(['r2']);
    expect(params().get('id')).toBe('r2');
    expect(window.history.length).toBe(start + 1);
    expect(inbox.mounts).toHaveLength(1);
    inbox.ctx().go({ page: 'inbox', id: 'r1' }, { replace: true });
    await settle();
    expect(synced).toEqual(['r2', 'r1']);
    expect(params().get('id')).toBe('r1');
    expect(window.history.length).toBe(start + 1);
    inbox.ctx().go({ page: 'inbox' });
    await settle();
    expect(synced).toEqual(['r2', 'r1', null]);
    expect(params().has('id')).toBe(false);
    expect(inbox.mounts).toHaveLength(1);
  });

  it('3d. remounts when more than the id changes or the screen has no syncItem', async () => {
    const withSync = fake({ handle: () => ({ syncItem: () => undefined }) });
    await boot('?ui=console&view=inbox&project=p1', { inbox: withSync.screen });
    withSync.ctx().go({ page: 'insights' });
    await settle();
    expect(withSync.mounts).toHaveLength(1);
    expect(params().get('view')).toBe('insights');
    const without = fake();
    await boot('?ui=console&view=inbox&project=p1', { inbox: without.screen });
    without.ctx().go({ page: 'inbox', id: 'r2' });
    await settle();
    expect(without.mounts).toHaveLength(2);
    expect(params().get('id')).toBe('r2');
  });

  it('3e. sends the palette to an issue through syncItem too', async () => {
    const synced: Array<string | null> = [];
    const inbox = fake({ handle: () => ({ syncItem: (id) => { synced.push(id); } }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen }, createFixture({ issues: [issue('r1', 'Haystack report'), issue('r2', 'Needle report')] }));
    harness.root.getElementById('global-search')!.click();
    const input = byId<HTMLInputElement>(harness, 'search-palette-input');
    input.value = 'needle';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const found = (): HTMLElement | undefined => Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')).find((node) => text(node).includes('Needle report'));
    await vi.waitFor(() => expect(found()).toBeDefined());
    found()!.click();
    await settle();
    expect(synced).toEqual(['r2']);
    expect(params().get('id')).toBe('r2');
    expect(inbox.mounts).toHaveLength(1);
  });

  it('3f. calls syncItem when a popstate changes only the id, and remounts when more changed', async () => {
    const synced: Array<string | null> = [];
    const inbox = fake({ handle: () => ({ syncItem: (id) => { synced.push(id); } }) });
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const start = window.history.length;
    inbox.ctx().go({ page: 'inbox', id: 'r2' });
    await settle();
    await historyBack();
    expect(synced).toEqual(['r2', null]);
    expect(params().has('id')).toBe(false);
    expect(inbox.mounts).toHaveLength(1);
    expect(window.history.length).toBe(start + 1);
    window.history.pushState({}, '', `${window.location.pathname}?ui=console&view=inbox&project=p1&id=r1`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    expect(synced).toEqual(['r2', null, 'r1']);
    window.history.pushState({}, '', `${window.location.pathname}?ui=console&view=inbox&project=p1&id=r1&q=x`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    expect(inbox.mounts).toHaveLength(2);
    expect(synced).toEqual(['r2', null, 'r1']);
  });

  it('3g. remounts on Back after a pushed parameter change, so the screen reads the restored URL', async () => {
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    inbox.ctx().setParams({ q: 'crash' }, 'push');
    await historyBack();
    expect(params().has('q')).toBe(false);
    expect(inbox.mounts).toHaveLength(2);
    expect(inbox.ctx().location.id).toBeNull();
  });

  it('3h. takes the same-page id change through goHref as well', async () => {
    const synced: Array<string | null> = [];
    const inbox = fake({ handle: () => ({ syncItem: (id) => { synced.push(id); } }) });
    await boot('?ui=console&view=inbox&project=p1&severity=high', { inbox: inbox.screen });
    const ctx = inbox.ctx();
    ctx.goHref(window.location.href + '&id=r2');
    await settle();
    expect(synced).toEqual(['r2']);
    expect(inbox.mounts).toHaveLength(1);
    ctx.goHref(window.location.href.replace('&id=r2', '&id=r1'), { replace: true });
    await settle();
    expect(synced).toEqual(['r2', 'r1']);
    expect(params().get('id')).toBe('r1');
    ctx.goHref(ctx.inboxHref({ severity: 'critical' }));
    await settle();
    expect(inbox.mounts).toHaveLength(2);
    expect(params().get('severity')).toBe('critical');
    expect(params().has('id')).toBe(false);
  });

  it('3i. goHref canonicalises, keeps the app of the href, pushes or replaces and ignores other pages', async () => {
    const insights = fake();
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen, insights: insights.screen });
    const ctx = inbox.ctx();
    const start = window.history.length;
    ctx.goHref(`${window.location.origin}${window.location.pathname}?ui=console&view=insights&project=p1&tab=routing`);
    await settle();
    expect(insights.mounts).toHaveLength(1);
    expect(params().get('view')).toBe('insights');
    expect(params().has('tab')).toBe(false);
    expect(window.history.length).toBe(start + 1);
    insights.ctx().goHref(`${window.location.origin}${window.location.pathname}?ui=console&view=inbox&project=p1&q=a`, { replace: true });
    await settle();
    expect(window.history.length).toBe(start + 1);
    expect(inbox.mounts).toHaveLength(2);
    const here = window.location.href;
    inbox.ctx().goHref('https://example.com/elsewhere?view=insights');
    inbox.ctx().goHref(`${window.location.origin}${window.location.pathname}?ui=console&view=nowhere`);
    await settle();
    expect(window.location.href).toBe(here);
  });

  it('3j. does not navigate through a navigation guard that stops', async () => {
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const { setNavigationGuard } = await import('./state');
    setNavigationGuard(() => undefined);
    const here = window.location.href;
    inbox.ctx().go({ page: 'insights' });
    inbox.ctx().goHref(here.replace('inbox', 'insights'));
    await settle();
    expect(window.location.href).toBe(here);
    setNavigationGuard(null);
  });
});

describe('console shell: links', () => {
  it('4. builds an inbox href from exactly the given parameters', async () => {
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1&id=r1&q=old&severity=low&status=all&sort=created&page=3&perPage=50&fix=shipped&section=billing&tab=routing', { inbox: inbox.screen });
    const ctx = inbox.ctx();
    const href = new URL(ctx.inboxHref({ severity: 'critical' }));
    expect(Object.fromEntries(href.searchParams.entries())).toEqual({ ui: 'console', view: 'inbox', project: 'p1', severity: 'critical' });
    const other = new URL(ctx.inboxHref({ q: 'a b', fix: 'proposed' }, 'p9'));
    expect(Object.fromEntries(other.searchParams.entries())).toEqual({ ui: 'console', view: 'inbox', project: 'p9', q: 'a b', fix: 'proposed' });
    expect(new URL(ctx.inboxHref({}, null)).searchParams.has('project')).toBe(false);
    expect(new URL(ctx.href({ page: 'settings', section: 'billing' })).searchParams.get('project')).toBe('p1');
    expect(new URL(ctx.href({ page: 'insights', project: 'p3' })).searchParams.get('project')).toBe('p3');
    expect(new URL(ctx.href({ page: 'insights', project: null })).searchParams.has('project')).toBe(false);
  });

  it('4b. follows an anchor marked exact to exactly its parameters, and a plain anchor as before', async () => {
    const insights = fake();
    const inbox = fake({
      onMount: (ctx) => {
        const exact = document.createElement('a');
        exact.id = 'exact-link';
        exact.setAttribute('data-cx-nav', 'exact');
        exact.href = `${window.location.pathname}?ui=console&view=inbox&project=p1&severity=critical&sort=reports&order=desc`;
        exact.textContent = 'exact';
        const plain = document.createElement('a');
        plain.id = 'plain-link';
        plain.setAttribute('data-cx-nav', '');
        plain.href = `${window.location.pathname}?ui=console&view=insights&project=p1&severity=critical&sort=reports`;
        plain.textContent = 'plain';
        ctx.screen.append(exact, plain);
      }
    });
    const harness = await boot('?ui=console&view=inbox&project=p1&severity=low', { inbox: inbox.screen, insights: insights.screen });
    const start = window.history.length;
    byId(harness, 'plain-link').click();
    await settle();
    expect(params().get('view')).toBe('insights');
    expect(params().get('severity')).toBe('low');
    expect(params().has('sort')).toBe(false);
    expect(window.history.length).toBe(start + 1);
    await historyBack();
    expect(params().get('view')).toBe('inbox');
    byId(harness, 'exact-link').click();
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(params().get('severity')).toBe('critical');
    expect(params().get('sort')).toBe('reports');
    expect(params().get('order')).toBe('desc');
    expect(params().get('ui')).toBe('console');
    expect(inbox.mounts.length).toBeGreaterThanOrEqual(2);
    expect(inbox.ctx().location.project).toBe('p1');
  });

  it('4c. leaves a modified click on an exact anchor to the browser', async () => {
    const inbox = fake({
      onMount: (ctx) => {
        const exact = document.createElement('a');
        exact.id = 'exact-link';
        exact.setAttribute('data-cx-nav', 'exact');
        exact.href = `${window.location.pathname}?ui=console&view=inbox&project=p1&severity=critical`;
        ctx.screen.append(exact);
      }
    });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const event = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ctrlKey: true });
    let preventedByShell: boolean | null = null;
    const stop = (click: Event): void => {
      preventedByShell = click.defaultPrevented;
      click.preventDefault();
    };
    window.addEventListener('click', stop);
    byId(harness, 'exact-link').dispatchEvent(event);
    window.removeEventListener('click', stop);
    expect(preventedByShell).toBe(false);
    expect(inbox.mounts).toHaveLength(1);
  });

  it('4d. drops the fix filter and the item when the app is switched', async () => {
    const fixture = createFixture({ issues: reports() });
    fixture.projects.push({ ...PROJECT, id: 'p2', name: 'Field Notes', created_at: '2026-02-01T00:00:00Z' });
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1&fix=shipped&q=x&id=r1', { inbox: inbox.screen }, fixture);
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-app-p2').click();
    await settle();
    expect(params().get('project')).toBe('p2');
    expect(params().has('fix')).toBe(false);
    expect(params().has('q')).toBe(false);
    expect(params().has('id')).toBe(false);
    expect(inbox.mounts).toHaveLength(2);
    expect(inbox.ctx().projectId).toBe('p2');
  });
});

describe('console shell: handle hooks', () => {
  it('5. asks the screen first on Esc and lets the key fall through when it says no', async () => {
    const answers = [true, false];
    const asked = vi.fn(() => answers.shift() ?? false);
    const inbox = fake({ handle: () => ({ onEscape: asked }) });
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const first = press(window, 'Escape');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);
    const second = press(window, 'Escape');
    expect(asked).toHaveBeenCalledTimes(2);
    expect(second.defaultPrevented).toBe(false);
  });

  it('5b. does not ask the screen on Esc while a layer is open', async () => {
    const asked = vi.fn(() => true);
    const inbox = fake({ handle: () => ({ onEscape: asked }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const layer = document.createElement('div');
    layer.setAttribute('data-cx-layer', '');
    harness.root.append(layer);
    press(window, 'Escape');
    expect(asked).not.toHaveBeenCalled();
    layer.remove();
    press(window, 'Escape');
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('5c. focuses the filter on / when the screen takes it and opens the palette when it does not', async () => {
    let takes = true;
    const focusFilter = vi.fn(() => takes);
    const inbox = fake({ handle: () => ({ focusFilter }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    press(window, '/');
    expect(focusFilter).toHaveBeenCalledTimes(1);
    expect(harness.root.getElementById('search-palette')).toBeNull();
    takes = false;
    press(window, '/');
    expect(focusFilter).toHaveBeenCalledTimes(2);
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
  });

  it('5d. opens the palette on / for a screen without a filter hook', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    press(window, '/');
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
  });

  it('5e. shows the screen key hints in the status bar and its leaf in the title, and takes updates through chromeChanged', async () => {
    let hints = [{ keys: 'x', label: 'fake hint' }];
    let leaf: string | null = 'Fake issue';
    const inbox = fake({ handle: () => ({ keyHints: () => hints, titleLeaf: () => leaf }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(document.title).toBe('Fake issue · Testosaurus');
    const keys = (): string => text(harness.root.querySelector('footer .status-keys'));
    expect(keys()).toBe('x fake hint');
    hints = [{ keys: 'y', label: 'other hint' }];
    leaf = null;
    inbox.ctx().chromeChanged();
    expect(keys()).toBe('y other hint');
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
  });

  it('5f. falls back to the page hints and title when the hooks say nothing', async () => {
    const inbox = fake({ handle: () => ({ keyHints: () => null, titleLeaf: () => null }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
    expect(text(harness.root.querySelector('footer .status-keys'))).toBe('ctrl K search · g i inbox · ? all keys');
  });

  it('5g. offers export reports in the palette only while the screen can export', async () => {
    const exportList = vi.fn();
    const inbox = fake({ handle: () => ({ exportList }) });
    const overview = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen, overview: overview.screen });
    const search = async (query: string): Promise<HTMLElement[]> => {
      byId(harness, 'global-search').click();
      const input = byId<HTMLInputElement>(harness, 'search-palette-input');
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(2);
      return Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')).filter((node) => text(node).includes('export reports'));
    };
    const found = await search('export');
    expect(found).toHaveLength(1);
    expect(text(found[0])).toContain('E');
    found[0].click();
    await settle();
    expect(exportList).toHaveBeenCalledTimes(1);
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(await search('export')).toHaveLength(0);
  });

  it('5h. runs the undo action on u while its toast is up, and lists the key in the sheet', async () => {
    const run = vi.fn();
    const inbox = fake({ handle: (ctx) => { ctx.toast('Resolved the issue.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run } }); } });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(harness.root.querySelector('#cx-toasts .cx-toast-action')).not.toBeNull();
    press(window, 'u');
    expect(run).toHaveBeenCalledTimes(1);
    expect(harness.root.querySelector('#cx-toasts .toast')).toBeNull();
    press(window, 'u');
    expect(run).toHaveBeenCalledTimes(1);
    expect(await openSheet(harness)).toContain('undo');
  });

  it('5h2. lists the undo key in the sheet under everywhere even when no toast offers it', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(await openSheet(harness)).toContain('undo');
    press(window, '?', { shiftKey: true });
    await settle(1);
    const everywhere = Array.from(harness.root.querySelectorAll('#shortcut-sheet table')).find((table) => text(table.querySelector('caption')) === 'everywhere');
    expect(Array.from(everywhere!.querySelectorAll('tbody tr')).map((row) => text(row)).at(-1)).toMatch(/^u\s*undo$/);
  });

  it('5i. keeps u quiet while a layer is open', async () => {
    const run = vi.fn();
    const inbox = fake({ handle: (ctx) => { ctx.toast('Resolved the issue.', 'done', { action: { label: 'undo', key: 'u', run } }); } });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const layer = document.createElement('div');
    layer.setAttribute('data-cx-layer', '');
    harness.root.append(layer);
    press(window, 'u');
    expect(run).not.toHaveBeenCalled();
  });
});

describe('console shell: immersive mode and status', () => {
  it('6. marks the shell immersive for a screen and clears it on the next render', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const shell = harness.root.querySelector('.cx-shell')!;
    expect(shell.hasAttribute('data-immersive')).toBe(false);
    inbox.ctx().setImmersive(true);
    expect(shell.hasAttribute('data-immersive')).toBe(true);
    inbox.ctx().setImmersive(false);
    expect(shell.hasAttribute('data-immersive')).toBe(false);
    inbox.ctx().setImmersive(true);
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(shell.hasAttribute('data-immersive')).toBe(false);
  });

  it('6b. clears the immersive mode when the screen is rendered again', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    inbox.ctx().setImmersive(true);
    inbox.ctx().go({ page: 'inbox' });
    await settle();
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-immersive')).toBe(false);
  });

  it('6c. passes the status snapshot and updates to the screen, and stops when the screen goes away', async () => {
    const seen: Array<number | null> = [];
    const inbox = fake({ handle: (ctx) => { ctx.status.subscribe((snapshot) => seen.push(snapshot.openIssues)); } });
    const fixture = createFixture({ issues: reports(), openIssues: 5 });
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen }, fixture);
    const ctx = inbox.ctx();
    expect(ctx.status.snapshot().ready).toBe(true);
    expect(ctx.status.snapshot().openIssues).toBe(5);
    seen.length = 0;
    fixture.openIssues = 7;
    await ctx.status.refresh();
    await settle();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[seen.length - 1]).toBe(7);
    press(window, 'g');
    press(window, 'o');
    await settle();
    seen.length = 0;
    fixture.openIssues = 9;
    await ctx.status.refresh();
    await settle();
    expect(seen).toEqual([]);
  });

  it('6d. exposes the keys object of the keymap', async () => {
    const inbox = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const ctx = inbox.ctx();
    expect(ctx.keys.singleKeysEnabled()).toBe(true);
    ctx.keys.openSheet(null);
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
  });
});

describe('console shell: apps', () => {
  it('7. goes to the inbox of the remaining app, replacing the entry, when the active app is gone', async () => {
    const fixture = createFixture({ issues: reports() });
    fixture.projects = [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Shop', created_at: '2026-02-01T00:00:00Z' }];
    const overview = fake();
    const inbox = fake();
    await boot('?ui=console&view=overview&project=p1', { overview: overview.screen, inbox: inbox.screen }, fixture);
    const start = window.history.length;
    fixture.projects = [{ ...PROJECT, id: 'p2', name: 'Shop', created_at: '2026-02-01T00:00:00Z' }];
    await overview.ctx().appsChanged();
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(params().get('project')).toBe('p2');
    expect(window.history.length).toBe(start);
    expect(inbox.mounts).toHaveLength(1);
    expect(inbox.ctx().projectId).toBe('p2');
    expect(inbox.ctx().appName).toBe('Shop');
    expect(fixture.requests.filter((request) => request.url === '/api/projects' && request.method === 'GET').length).toBeGreaterThanOrEqual(2);
  });

  it('7b. re-renders the current page in place when the app is still there', async () => {
    const fixture = createFixture({ issues: reports() });
    fixture.projects = [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Shop', created_at: '2026-02-01T00:00:00Z' }];
    const overview = fake();
    await boot('?ui=console&view=overview&project=p1', { overview: overview.screen }, fixture);
    const start = window.history.length;
    fixture.projects = [{ ...PROJECT, name: 'Renamed' }, { ...PROJECT, id: 'p2', name: 'Shop', created_at: '2026-02-01T00:00:00Z' }];
    await overview.ctx().appsChanged();
    await settle();
    expect(overview.mounts).toHaveLength(2);
    expect(overview.ctx().appName).toBe('Renamed');
    expect(params().get('view')).toBe('overview');
    expect(params().get('project')).toBe('p1');
    expect(window.history.length).toBe(start);
  });

  it('7c. refreshes the status after the app list changes', async () => {
    const fixture = createFixture({ issues: reports() });
    const overview = fake();
    await boot('?ui=console&view=overview&project=p1', { overview: overview.screen }, fixture);
    const before = fixture.requests.filter((request) => request.url.startsWith('/api/console/status')).length;
    await overview.ctx().appsChanged();
    await settle();
    expect(fixture.requests.filter((request) => request.url.startsWith('/api/console/status')).length).toBeGreaterThan(before);
  });

  it('7d. sends an auth error from the app list to the host and keeps the page', async () => {
    const fixture = createFixture({ issues: reports() });
    const overview = fake();
    const direct = await mountDirect('?ui=console&view=overview&project=p1', fixture, { screens: { overview: overview.screen } });
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/projects' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    await overview.ctx().appsChanged();
    await settle();
    expect(direct.authErrors).toBe(1);
    expect(overview.mounts).toHaveLength(1);
    expect(params().get('view')).toBe('overview');
  });

  it('7e. keeps the page and the list when the app list cannot be read', async () => {
    const fixture = createFixture({ issues: reports() });
    const overview = fake();
    await boot('?ui=console&view=overview&project=p1', { overview: overview.screen }, fixture);
    fixture.route = ({ method, url }) => (method === 'GET' && url.pathname === '/api/projects' ? { status: 500, data: { error: 'down' } } : undefined);
    await expect(overview.ctx().appsChanged()).resolves.toBeUndefined();
    await settle();
    expect(overview.mounts).toHaveLength(1);
  });

  it('7f. renames an app in the chrome and opens the create dialog', async () => {
    const overview = fake();
    const harness = await boot('?ui=console&view=overview&project=p1', { overview: overview.screen });
    overview.ctx().appRenamed('p1', 'Renamed app');
    expect(text(harness.root.querySelector('.cx-app-slug'))).toBe('renamed-app');
    overview.ctx().openCreateApp();
    await settle(1);
    expect(harness.root.querySelector('[role="dialog"][aria-modal="true"]')!.textContent).toContain('Create an app');
  });
});

describe('console shell: failures and special pages', () => {
  it('8. shows the load error when a screen throws and keeps the shell working', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const inbox = fake({ throws: true });
    const overview = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen, overview: overview.screen });
    const block = harness.root.querySelector('.cx-screen .load-error')!;
    expect(block).not.toBeNull();
    expect(text(block)).toContain("Couldn't load this page.");
    expect(error).toHaveBeenCalled();
    expect(String(error.mock.calls[0][0])).toContain('screen exploded');
    expect(harness.root.querySelector('header.cx-topbar')).not.toBeNull();
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(params().get('view')).toBe('overview');
    expect(overview.mounts).toHaveLength(1);
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('fake screen');
  });

  it('8b. retries the screen from the load error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    const inbox = fake();
    const flaky: ConsoleScreen = {
      needsProject: false,
      mount(ctx) {
        inbox.mounts.push(ctx);
        if (fail) throw new Error('first try');
        ctx.screen.textContent = 'recovered';
      }
    };
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: flaky });
    fail = false;
    harness.root.querySelector<HTMLButtonElement>('.cx-screen .load-error-retry')!.click();
    await settle();
    expect(inbox.mounts).toHaveLength(2);
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('recovered');
  });

  it('8c. releases the keys a throwing screen registered before it failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const run = vi.fn(() => true);
    const broken = fake({ throws: true });
    const flaky: ConsoleScreen = {
      needsProject: false,
      mount(ctx) {
        ctx.keys.register([{ id: 'half', keys: ['x'], group: 'inbox', label: 'half mounted', run }]);
        return broken.screen.mount(ctx);
      }
    };
    await boot('?ui=console&view=inbox&project=p1', { inbox: flaky });
    press(window, 'x');
    expect(run).not.toHaveBeenCalled();
  });

  it('9. shows the project-required page for a screen that needs an app, and mounts one that does not', async () => {
    const needs = fake({ needsProject: true });
    const free = fake({ needsProject: false });
    const empty = createFixture({ projects: [] });
    const harness = await boot('?ui=console&view=overview', { overview: needs.screen }, empty);
    expect(needs.mounts).toHaveLength(0);
    expect(text(harness.root.querySelector('.cx-screen'))).toContain('Create your first app');
    const second = await boot('?ui=console&view=overview', { overview: free.screen }, createFixture({ projects: [] }));
    expect(free.mounts).toHaveLength(1);
    expect(second.root.querySelector('.cx-screen')!.textContent).toBe('fake screen');
  });

  it('9b. asks the real screen for needsProject when no set is given', async () => {
    const harness = await bootConsole('?ui=console&view=overview', createFixture({ projects: [] }));
    expect(text(harness.root.querySelector('.cx-screen'))).toContain('Create your first app');
  });

  it('10. ends on the inbox with the issue open and no extra history entry for a link to another page with an id', async () => {
    const insights = fake();
    const inbox = fake();
    const before = window.history.length;
    await boot('?ui=console&view=insights&project=p1&id=r1', { inbox: inbox.screen, insights: insights.screen });
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(inbox.mounts).toHaveLength(1);
    expect(inbox.ctx().location.id).toBe('r1');
    expect(insights.mounts).toHaveLength(0);
    expect(window.history.length).toBe(before);
  });

  it('10b. rewrites a drill-through navigation from a console page the same way', async () => {
    const insights = fake();
    const inbox = fake();
    await boot('?ui=console&view=insights&project=p1', { inbox: inbox.screen, insights: insights.screen });
    expect(insights.mounts).toHaveLength(1);
    const start = window.history.length;
    insights.ctx().go({ page: 'insights', id: 'r1' });
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(params().get('project')).toBe('p1');
    expect(window.history.length).toBe(start + 1);
    expect(inbox.mounts).toHaveLength(1);
    expect(insights.mounts).toHaveLength(1);
    await historyBack();
    expect(params().get('view')).toBe('insights');
    expect(params().has('id')).toBe(false);
  });

  it('11. blocks single keys while an element with data-cx-layer is open', async () => {
    const run = vi.fn(() => true);
    const inbox = fake({ handle: (ctx) => { ctx.keys.register([{ id: 'fake-x', keys: ['x'], group: 'inbox', label: 'fake x', run }]); } });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    const layer = document.createElement('div');
    layer.setAttribute('data-cx-layer', '');
    harness.root.append(layer);
    press(window, 'x');
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(run).not.toHaveBeenCalled();
    expect(params().get('view')).toBe('inbox');
    layer.remove();
    press(window, 'x');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('12. remounts between two console settings sections instead of sharing the classic screen', async () => {
    const general = fake();
    const install = fake();
    const harness = await boot('?ui=console&view=settings&section=general&project=p1', { 'settings:general': general.screen, 'settings:install': install.screen });
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="install"]')!.click();
    await settle();
    expect(install.mounts).toHaveLength(1);
    expect(general.destroyed).toBe(1);
    await historyBack();
    expect(general.mounts).toHaveLength(2);
    expect(install.destroyed).toBe(1);
    expect(params().get('section')).toBe('general');
  });

  it('12b. remounts the real settings screens on every section change, in both directions', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=general&project=p1');
    const first = harness.root.querySelector('.cx-screen');
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="install"]')!.click();
    await settle();
    expect(harness.root.querySelector('.cx-screen')).not.toBe(first);
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›install & domains');
    await historyBack();
    expect(params().get('section')).toBe('general');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›general');
  });

  it('12c. leaves an empty page when a settings section has no screen in the set', async () => {
    const general = fake();
    const harness = await boot('?ui=console&view=settings&section=general&project=p1', { 'settings:general': general.screen });
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="install"]')!.click();
    await settle();
    expect(general.destroyed).toBe(1);
    expect(harness.root.querySelector('.cx-screen')!.childElementCount).toBe(0);
    expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('install');
    await historyBack();
    expect(general.mounts).toHaveLength(2);
  });

  it('12d. focuses the heading of a console page whose classic twin was a scroll target', async () => {
    const agent = fake({
      onMount: (ctx) => {
        const heading = document.createElement('h1');
        heading.textContent = 'agent access';
        ctx.screen.replaceChildren(heading);
      }
    });
    const overview = fake();
    const harness = await boot('?ui=console&view=overview&project=p1', { overview: overview.screen, 'settings:agent': agent.screen });
    press(window, 'g');
    press(window, 'a');
    await settle();
    expect(params().get('section')).toBe('agent');
    await vi.waitFor(() => expect(harness.root.activeElement?.tagName).toBe('H1'));
    expect(text(harness.root.activeElement)).toBe('agent access');
  });

  it('13. gives members the member context and operators the operator flag', async () => {
    const fixture = createFixture({ issues: reports() });
    fixture.access = { ...fixture.access, workspaceRole: 'member', ownerEmail: 'owner@example.com', operator: true };
    const inbox = fake();
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen }, fixture);
    expect(inbox.ctx().isMember()).toBe(true);
    expect(inbox.ctx().isOperator()).toBe(true);
  });
});

describe('console shell: contract keys', () => {
  const keys: ConsoleScreenKey[] = ['inbox', 'insights', 'overview', 'settings:general', 'settings:install', 'settings:widget', 'settings:ai', 'settings:alerts', 'settings:data', 'settings:agent', 'settings:integrations', 'settings:team', 'settings:billing', 'settings:security', 'setup'];
  const paths: Record<ConsoleScreenKey, string> = {
    inbox: 'view=inbox',
    insights: 'view=insights',
    overview: 'view=overview',
    'settings:general': 'view=settings&section=general',
    'settings:install': 'view=settings&section=install',
    'settings:widget': 'view=settings&section=widget',
    'settings:ai': 'view=settings&section=ai',
    'settings:alerts': 'view=settings&section=alerts',
    'settings:data': 'view=settings&section=data',
    'settings:agent': 'view=settings&section=agent',
    'settings:integrations': 'view=settings&section=integrations',
    'settings:team': 'view=settings&section=team',
    'settings:billing': 'view=settings&section=billing',
    'settings:security': 'view=settings&section=security',
    setup: 'view=setup'
  };

  for (const key of keys) {
    it(`mounts the screen registered for ${key}`, async () => {
      const screen = fake({ label: key });
      const harness = await boot(`?ui=console&${paths[key]}&project=p1`, { [key]: screen.screen });
      expect(screen.mounts).toHaveLength(1);
      expect(harness.root.querySelector('.cx-screen')!.textContent).toBe(key);
      expect(screen.ctx().location.project).toBe('p1');
    });
  }
});

describe('console shell: a screen that navigates while it mounts', () => {
  function redirecting(): { overview: Fake; insights: Fake; insightsEscape: ReturnType<typeof vi.fn> } {
    const insightsEscape = vi.fn(() => true);
    const overview = fake({ onMount: (ctx) => ctx.go({ page: 'insights' }) });
    const insights = fake({ handle: () => ({ titleLeaf: () => 'Insights leaf', keyHints: () => [{ keys: 'z', label: 'insights hint' }], onEscape: insightsEscape }) });
    return { overview, insights, insightsEscape };
  }

  function expectInsights(harness: Harness, set: ReturnType<typeof redirecting>): void {
    expect(params().get('view')).toBe('insights');
    expect(document.title).toBe('Insights leaf · Testosaurus');
    expect(text(harness.root.querySelector('footer .status-keys'))).toBe('z insights hint');
    press(window, 'Escape');
    expect(set.insightsEscape).toHaveBeenCalledTimes(1);
    expect(set.overview.destroyed).toBe(1);
    expect(set.insights.destroyed).toBe(0);
  }

  it('14. ends on the page it redirected to when the first render mounts it', async () => {
    const set = redirecting();
    const harness = await boot('?ui=console&view=overview&project=p1', { overview: set.overview.screen, insights: set.insights.screen });
    expectInsights(harness, set);
  });

  it('14b. ends on the page it redirected to when it is reached later', async () => {
    const set = redirecting();
    const harness = await boot('?ui=console&view=inbox&project=p1', { overview: set.overview.screen, insights: set.insights.screen });
    press(window, 'g');
    press(window, 'o');
    await settle();
    expectInsights(harness, set);
  });
});

describe('console shell: the stale tail of a redirected render', () => {
  it('14c. draws the title and top bar of the page it redirected to', async () => {
    const overview = fake({ onMount: (ctx) => ctx.go({ page: 'insights' }) });
    const insights = fake();
    const harness = await boot('?ui=console&view=overview&project=p1', { overview: overview.screen, insights: insights.screen });
    expect(params().get('view')).toBe('insights');
    expect(document.title).toBe('Insights · Demo · Testosaurus');
    expect(text(harness.root.querySelector('.cx-views [aria-current="page"]'))).toBe('insights');
    expect(overview.destroyed).toBe(1);
    expect(insights.destroyed).toBe(0);
  });
});

describe('console shell: a width change', () => {
  it('15. remounts a console screen with the new narrow value', async () => {
    let viewport = controllableViewport(1200);
    const narrows: boolean[] = [];
    const inbox = fake({ onMount: (ctx) => { narrows.push(ctx.narrow); } });
    await bootConsole('?ui=console&view=inbox&project=p1', createFixture({ issues: reports() }), {
      screens: { inbox: inbox.screen },
      prepare: () => { viewport = controllableViewport(1200); }
    });
    expect(narrows).toEqual([false]);
    viewport.set(500);
    await settle();
    expect(narrows).toEqual([false, true]);
    expect(inbox.destroyed).toBe(1);
    viewport.set(900);
    await settle();
    expect(narrows).toEqual([false, true, false]);
    expect(inbox.destroyed).toBe(2);
  });

  it('15b. swaps the settings screen for the phone root list when the width crosses the breakpoint on the settings root', async () => {
    let viewport = controllableViewport(1200);
    const general = fake();
    const harness = await bootConsole('?ui=console&view=settings&project=p1', createFixture(), {
      screens: { 'settings:general': general.screen },
      prepare: () => { viewport = controllableViewport(1200); }
    });
    expect(general.mounts).toHaveLength(1);
    expect(harness.root.querySelector('.cx-settings.is-root')).toBeNull();
    viewport.set(500);
    await settle();
    expect(general.destroyed).toBe(1);
    expect(harness.root.querySelector('.cx-settings.is-root')).not.toBeNull();
    viewport.set(1200);
    await settle();
    expect(general.mounts).toHaveLength(2);
    expect(harness.root.querySelector('.cx-settings.is-root')).toBeNull();
  });
});

describe('console shell: a width change on setup', () => {
  it('15c. keeps the mounted setup screen when the width crosses a breakpoint', async () => {
    let viewport = controllableViewport(1200);
    const setup = fake();
    await bootConsole('?ui=console&view=setup&project=p1', createFixture(), {
      screens: { setup: setup.screen },
      prepare: () => { viewport = controllableViewport(1200); }
    });
    expect(setup.mounts).toHaveLength(1);
    viewport.set(500);
    await settle();
    viewport.set(1200);
    await settle();
    expect(setup.mounts).toHaveLength(1);
    expect(setup.destroyed).toBe(0);
  });
});

describe('console shell: a screen hook that throws', () => {
  function silence(): void {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  }

  it('16. still renders when titleLeaf and keyHints throw, falls back to the page title and lets the user navigate away', async () => {
    silence();
    const boom = (): never => {
      throw new Error('hook exploded');
    };
    const inbox = fake({ handle: () => ({ titleLeaf: boom, keyHints: boom }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('fake screen');
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
    expect(text(harness.root.querySelector('footer .status-keys'))).toBe('ctrl K search · g i inbox · ? all keys');
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(params().get('view')).toBe('overview');
    expect(inbox.destroyed).toBe(1);
  });

  it('16b. lets Esc fall through when onEscape and focusFilter throw', async () => {
    silence();
    const boom = (): never => {
      throw new Error('hook exploded');
    };
    const inbox = fake({ handle: () => ({ onEscape: boom, focusFilter: boom }) });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    expect(press(window, 'Escape').defaultPrevented).toBe(false);
    press(window, '/');
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
  });

  it('16c. changes the URL even when syncItem throws', async () => {
    silence();
    const inbox = fake({
      handle: () => ({
        syncItem: () => {
          throw new Error('hook exploded');
        }
      })
    });
    await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    inbox.ctx().go({ page: 'inbox', id: 'r1' });
    await settle();
    expect(params().get('id')).toBe('r1');
    expect(inbox.mounts).toHaveLength(1);
  });

  it('16d. keeps the palette working when exportList throws', async () => {
    silence();
    const inbox = fake({
      handle: () => ({
        exportList: () => {
          throw new Error('hook exploded');
        }
      })
    });
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: inbox.screen });
    byId(harness, 'global-search').click();
    const input = byId<HTMLInputElement>(harness, 'search-palette-input');
    input.value = 'export';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    const option = Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')).find((node) => text(node).includes('export reports'));
    expect(option).toBeDefined();
    expect(() => option!.click()).not.toThrow();
    await settle();
    expect(harness.root.querySelector('.cx-shell')).not.toBeNull();
  });
});

interface Deferred {
  screen: ConsoleScreen;
  mounts: ConsoleScreenContext[];
  destroyed: number;
  resolve(handle?: ConsoleScreenHandle): void;
  reject(error: unknown): void;
}

function deferred(needsProject = false): Deferred {
  const mounts: ConsoleScreenContext[] = [];
  let settleMount: { resolve(handle?: ConsoleScreenHandle): void; reject(error: unknown): void } = { resolve: () => undefined, reject: () => undefined };
  const result: Deferred = {
    mounts,
    destroyed: 0,
    resolve: (handle) => settleMount.resolve(handle),
    reject: (error) => settleMount.reject(error),
    screen: {
      needsProject,
      mount(ctx) {
        mounts.push(ctx);
        return new Promise<ConsoleScreenHandle | void>((resolve, reject) => {
          settleMount = {
            resolve: (handle) => {
              ctx.screen.textContent = 'loaded screen';
              resolve(handle ? { ...handle, destroy: () => { result.destroyed += 1; handle.destroy?.(); } } : { destroy: () => { result.destroyed += 1; } });
            },
            reject
          };
        });
      }
    }
  };
  return result;
}

function staleScreen(reloading: boolean): ConsoleScreen {
  return {
    needsProject: false,
    async mount() {
      const { StaleChunkError } = await import('./load-chunk');
      throw new StaleChunkError(reloading, new TypeError('Failed to fetch dynamically imported module: x'));
    }
  };
}

describe('console shell: screens that load before they mount', () => {
  it('13. awaits a screen whose mount returns a promise and keeps its handle once it resolves', async () => {
    const slow = deferred();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: slow.screen });
    expect(slow.mounts).toHaveLength(1);
    expect(harness.root.querySelector('.cx-screen .load-error')).toBeNull();
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('');
    slow.resolve({ titleLeaf: () => 'late leaf' });
    await settle();
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('loaded screen');
    expect(document.title).toBe('late leaf · Testosaurus');
    expect(slow.destroyed).toBe(0);
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(slow.destroyed).toBe(1);
  });

  it('13b. destroys the handle of a screen that finishes loading after the person moved on, and mounts nothing', async () => {
    const slow = deferred();
    const overview = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: slow.screen, overview: overview.screen });
    const first = slow.mounts[0];
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(first.signal.aborted).toBe(true);
    expect(overview.mounts).toHaveLength(1);
    const onScreen = harness.root.querySelector('.cx-screen')!.textContent;
    slow.resolve({ titleLeaf: () => 'stale leaf' });
    await settle();
    expect(slow.destroyed).toBe(1);
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe(onScreen);
    expect(document.title).not.toContain('stale leaf');
    expect(harness.root.querySelector('.load-error')).toBeNull();
  });

  it('13c. destroys the handle of a screen that finishes loading after the console went away', async () => {
    const slow = deferred();
    await boot('?ui=console&view=inbox&project=p1', { inbox: slow.screen });
    await shutdown();
    slow.resolve();
    await settle();
    expect(slow.destroyed).toBe(1);
  });

  it('13d. shows the load error for a screen whose promise rejects, logs it, and retries from the block', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const slow = deferred();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: slow.screen });
    slow.reject(new Error('chunk exploded'));
    await settle();
    const block = harness.root.querySelector('.cx-screen .load-error')!;
    expect(text(block)).toContain("Couldn't load this page.");
    expect(String(error.mock.calls[0][0])).toContain('chunk exploded');
    harness.root.querySelector<HTMLButtonElement>('.cx-screen .load-error-retry')!.click();
    await settle();
    expect(slow.mounts).toHaveLength(2);
    slow.resolve();
    await settle();
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('loaded screen');
  });

  it('13e. logs a rejection that arrives after the person moved on, and leaves the page they moved to alone', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const slow = deferred();
    const overview = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: slow.screen, overview: overview.screen });
    press(window, 'g');
    press(window, 'o');
    await settle();
    const onScreen = harness.root.querySelector('.cx-screen')!.textContent;
    slow.reject(new Error('late failure'));
    await settle();
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe(onScreen);
    expect(harness.root.querySelector('.load-error')).toBeNull();
    expect(String(error.mock.calls[0][0])).toContain('late failure');
  });

  it('14. shows "A new version is available." with Reload for a stale chunk, keeps the top bar and the palette, and reloads through the guard', async () => {
    const reload = vi.fn();
    vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const overview = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: staleScreen(false), overview: overview.screen });
    const block = harness.root.querySelector('.cx-screen .load-error')!;
    expect(block).not.toBeNull();
    expect(text(block)).toContain('A new version is available.');
    const button = harness.root.querySelector<HTMLButtonElement>('.cx-screen .load-error-retry')!;
    expect(text(button)).toContain('Reload');
    expect(error).not.toHaveBeenCalled();
    expect(harness.root.querySelector('header.cx-topbar')).not.toBeNull();
    press(window, 'k', { ctrlKey: true });
    await settle();
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
    press(harness.root.activeElement!, 'Escape');
    await settle();
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('14b. keeps the block, the top bar, the palette and the other screens when the person declines the reload prompt', async () => {
    const reload = vi.fn();
    vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
    const overview = fake();
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: staleScreen(true), overview: overview.screen });
    const { setNavigationGuard } = await import('./state');
    const asked = vi.fn();
    setNavigationGuard(asked);
    harness.root.querySelector<HTMLButtonElement>('.cx-screen .load-error-retry')!.click();
    await settle();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(text(harness.root.querySelector('.cx-screen .load-error'))).toContain('A new version is available.');
    expect(harness.root.querySelector('header.cx-topbar')).not.toBeNull();
    press(window, 'k', { ctrlKey: true });
    await settle();
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
    press(harness.root.activeElement!, 'Escape');
    await settle();
    setNavigationGuard(null);
    press(window, 'g');
    press(window, 'o');
    await settle();
    expect(overview.mounts).toHaveLength(1);
    expect(harness.root.querySelector('.cx-screen')!.textContent).toBe('fake screen');
    expect(reload).not.toHaveBeenCalled();
  });

  it('14c. shows the same block when the reload was just spent', async () => {
    const harness = await boot('?ui=console&view=inbox&project=p1', { inbox: staleScreen(false) });
    expect(text(harness.root.querySelector('.cx-screen .load-error'))).toContain('A new version is available.');
  });

  it.each([
    { view: 'referrals', seam: 'referrals' },
    { view: 'beta', seam: 'beta' },
    { view: 'invite', seam: 'invite' }
  ] as const)('15. shows the stale block in the $view page when its chunk is stale and the reload was just spent', async ({ view, seam }) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootConsole(`?view=${view}`, createFixture({ access: { access: null, operator: true, emailVerified: true, referralsEnabled: true, workspaceRole: 'owner', ownerEmail: null } }), {
      session: { 'testosaurus.chunkReload': String(Date.now()) },
      prepare: async () => {
        const { seams } = await import('./lazy-seams');
        vi.spyOn(seams, seam).mockRejectedValue(new TypeError('Failed to fetch dynamically imported module: x'));
      }
    });
    expect(text(harness.root.querySelector('.cx-screen .load-error'))).toContain('A new version is available.');
    expect(harness.root.querySelector('header.cx-topbar')).not.toBeNull();
    expect(error).not.toHaveBeenCalled();
  });

  it('15a. shows the settings skeleton in the referrals page after the delay while its chunk loads, and removes it once the chunk settles', async () => {
    let fail: (reason: unknown) => void = () => undefined;
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootConsole('?view=referrals', createFixture(), {
      prepare: async () => {
        const { seams } = await import('./lazy-seams');
        vi.spyOn(seams, 'referrals').mockRejectedValueOnce(new Error('preload')).mockImplementation(() => new Promise((_, reject) => (fail = reject)) as never);
      }
    });
    expect(harness.root.querySelector('.cx-screen .skel')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(harness.root.querySelector('.cx-screen .skel')).not.toBeNull();
    fail(new Error('boom'));
    await settle();
    expect(harness.root.querySelector('.cx-screen .skel')).toBeNull();
    expect(error).toHaveBeenCalled();
  });

  it('15b. shows the load error with a retry in the referrals page for any other chunk failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const harness = await bootConsole('?view=referrals', createFixture(), {
      prepare: async () => {
        const { seams } = await import('./lazy-seams');
        vi.spyOn(seams, 'referrals').mockRejectedValue(new Error('boom'));
      }
    });
    expect(text(harness.root.querySelector('.cx-screen .load-error'))).toContain("Couldn't load this page.");
    expect(harness.root.querySelector('.cx-screen .load-error-retry')).not.toBeNull();
    expect(String(error.mock.calls[0][0])).toContain('boom');
  });
});
