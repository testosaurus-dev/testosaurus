// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { PROJECT, bootConsole, createFixture, historyBack, historyForward, issue, mountDirect, press, requestsTo, settle, settleFake, shutdown, text } from './console-test-kit';
import { QUEUED_TOAST_KEY } from './console-front';
import type { Harness } from './console-test-kit';
import { fakeActions, fakeHost, issueOf, refOf, submissionOf, detailOf, occurrence } from './console-issue-parts-fixtures';

afterEach(async () => {
  vi.useRealTimers();
  await shutdown();
});

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

function byId<T extends HTMLElement = HTMLElement>(harness: Harness, id: string): T {
  return harness.root.getElementById(id) as T;
}

function tabLinks(harness: Harness): HTMLAnchorElement[] {
  return Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('header nav[aria-label="This app"] a'));
}

function consoleSheetOf(harness: Harness): CSSStyleSheet | undefined {
  return harness.root.adoptedStyleSheets.find((sheet) => Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('cx-topbar')));
}

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

function sampleReports(): Array<Record<string, unknown>> {
  return [issue('r1'), issue('r2')];
}

interface Gate {
  screen: ConsoleScreen;
  ctx(): ConsoleScreenContext;
  show(): void;
  finish(): void;
}

function heading(label: string): HTMLElement {
  const node = document.createElement('h1');
  node.textContent = label;
  return node;
}

function gated(label: string, options: { headingFirst?: boolean } = {}): Gate {
  let current: ConsoleScreenContext | null = null;
  return {
    ctx: () => current!,
    show: () => current!.screen.append(heading(label)),
    finish: () => current!.screen.removeAttribute('aria-busy'),
    screen: {
      needsProject: true,
      mount(ctx) {
        current = ctx;
        if (!options.headingFirst) return;
        ctx.screen.setAttribute('aria-busy', 'true');
        ctx.screen.append(heading(label));
      }
    }
  };
}

function stub(label: string, hints?: Array<{ keys: string; label: string }>): ConsoleScreen {
  return {
    needsProject: true,
    mount(ctx) {
      ctx.screen.append(heading(label));
      return hints ? { keyHints: () => hints } : undefined;
    }
  };
}

describe('console shell: frame', () => {
  it('1. marks the host, renders no legacy shell and adopts the console sheet after the base sheet', async () => {
    const harness = await bootConsole('?ui=console');
    expect(harness.host.getAttribute('data-ui')).toBe('console');
    expect(harness.root.querySelector('.shell')).toBeNull();
    expect(harness.root.getElementById('sidebar')).toBeNull();
    const sheets = harness.root.adoptedStyleSheets;
    const consoleSheet = consoleSheetOf(harness)!;
    expect(consoleSheet).toBeDefined();
    expect(sheets.length).toBeGreaterThanOrEqual(2);
    expect(sheets[sheets.length - 1]).toBe(consoleSheet);
    const base = sheets.find((sheet) => sheet !== consoleSheet)!;
    expect(sheets.indexOf(base)).toBeLessThan(sheets.indexOf(consoleSheet));
    expect(Array.from(base.cssRules).some((rule) => rule.cssText.includes('cx-topbar'))).toBe(false);
  });

  it('2. renders the landmarks, with the status footer after the first poll', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports(), openIssues: 8 }));
    const header = harness.root.querySelector('header')!;
    const nav = header.querySelector('nav[aria-label="This app"]')!;
    expect(nav.querySelectorAll('a')).toHaveLength(4);
    expect(harness.root.querySelector('main#view')).not.toBeNull();
    const footer = harness.root.querySelector('footer[aria-label="Status"]');
    expect(footer).not.toBeNull();
    expect(harness.root.querySelector('.cx-status-slot')).toBeNull();
    expect(text(nav.querySelector('a[aria-current="page"]'))).toBe('inbox8');
    expect(nav.querySelector('a[aria-current="page"]')!.getAttribute('aria-label')).toBe('inbox, 8 open');
  });

  it('3. makes the skip link the first stop and keeps the history alone when it is used', async () => {
    const harness = await bootConsole('?ui=console');
    const skip = harness.root.querySelector<HTMLAnchorElement>('a.cx-skip')!;
    expect(harness.root.querySelector(FOCUSABLE)).toBe(skip);
    expect(text(skip)).toBe('Skip to issues');
    const href = window.location.href;
    const length = window.history.length;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    skip.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(harness.root.activeElement).toBe(byId(harness, 'view'));
    expect(window.location.href).toBe(href);
    expect(window.history.length).toBe(length);
    byId(harness, 'global-search').focus();
    const enter = press(skip, 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(harness.root.activeElement).toBe(byId(harness, 'view'));
    expect(window.location.href).toBe(href);
    expect(window.history.length).toBe(length);
  });

  it('3b. names the skip link after the page', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=billing');
    expect(text(harness.root.querySelector('a.cx-skip'))).toBe('Skip to settings');
  });

  it('4. keeps the chrome in tab order', async () => {
    const harness = await bootConsole('?ui=console');
    const ordered = Array.from(harness.root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => !node.matches('.cx-status-button, #mobile-search'));
    const labels = ordered.slice(0, 11).map((node) => node.id || node.className || node.tagName);
    expect(labels.slice(0, 3)).toEqual(['cx-skip', 'cx-wordmark', 'project-picker']);
    const tabs = tabLinks(harness);
    expect(ordered.slice(3, 7)).toEqual(tabs);
    expect(ordered[7]).toBe(byId(harness, 'global-search'));
    expect(ordered[8].classList.contains('cx-docs')).toBe(true);
    expect(ordered[9]).toBe(byId(harness, 'account-trigger'));
    const inbox = harness.root.querySelector('main#view')!;
    expect(ordered[9].compareDocumentPosition(inbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('5. redirects legacy urls at boot without adding history', async () => {
    const cases: Array<[string, Record<string, string | null>]> = [
      ['?ui=console&view=usage', { view: 'settings', section: 'billing' }],
      ['?ui=console&view=workspace', { view: 'settings', section: 'agent' }],
      ['?ui=console&view=submissions', { view: 'inbox', section: null }],
      ['?ui=console&view=settings&section=installation', { view: 'settings', section: 'install' }],
      ['?ui=console&view=home', { view: 'overview', section: null }],
      ['?ui=console&view=integrations', { view: 'settings', section: 'integrations' }],
      ['?ui=console&view=settings&tab=routing', { view: 'settings', section: 'integrations' }]
    ];
    for (const [search, expected] of cases) {
      const harness = await bootConsole(search);
      for (const [name, value] of Object.entries(expected)) expect(params().get(name), `${search} ${name}`).toBe(value);
      expect(params().get('ui')).toBe('console');
      expect(params().get('project')).toBe('p1');
      expect(params().has('tab')).toBe(false);
      expect(window.history.length, search).toBe(harness.historyBefore);
    }
  });

  it('5b. gives a bare url a canonical view and the active app', async () => {
    const harness = await bootConsole('?ui=console');
    expect(params().get('view')).toBe('inbox');
    expect(params().get('project')).toBe('p1');
    expect(window.history.length).toBe(harness.historyBefore);
  });

  it('6. pushes one history entry per tab, with the page title and current tab', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports(), openIssues: 2 }));
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
    const before = window.history.length;
    tabLinks(harness)[1].click();
    await settle();
    expect(window.history.length).toBe(before + 1);
    expect(params().get('view')).toBe('insights');
    expect(tabLinks(harness)[1].getAttribute('aria-current')).toBe('page');
    expect(tabLinks(harness)[0].hasAttribute('aria-current')).toBe(false);
    expect(document.title).toBe('Insights · Demo · Testosaurus');
    tabLinks(harness)[3].click();
    await settle();
    expect(window.history.length).toBe(before + 2);
    expect(document.title).toBe('General · Demo · Testosaurus');
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="billing"]')!.click();
    await settle();
    expect(params().get('section')).toBe('billing');
    expect(document.title).toBe('Billing & usage · Testosaurus');
    tabLinks(harness)[0].click();
    await settle();
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
    tabLinks(harness)[0].click();
    await settle();
    expect(window.history.length).toBe(before + 4);
  });

  it('6b. moves focus to the new page heading, never on the first load, and leaves a moved focus alone', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports() }));
    expect(harness.root.activeElement).toBeNull();
    tabLinks(harness)[1].click();
    await settle();
    let heading = harness.root.querySelector('.cx-screen h1') as HTMLElement;
    expect(heading).not.toBeNull();
    expect(harness.root.activeElement).toBe(heading);
    expect(heading.getAttribute('tabindex')).toBe('-1');
    harness.root.querySelector<HTMLAnchorElement>('header a.ui-tab[href*="view=settings"]')!.click();
    await settle();
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="billing"]')!.click();
    await settle();
    heading = harness.root.querySelector('.cx-screen h1') as HTMLElement;
    expect(params().get('section')).toBe('billing');
    expect(harness.root.activeElement).toBe(heading);
    press(window, 'g');
    press(window, 's');
    await settle();
    heading = harness.root.querySelector('.cx-screen h1') as HTMLElement;
    expect(params().get('view')).toBe('settings');
    expect(harness.root.activeElement).toBe(heading);
  });

  it('6c. leaves focus alone when it moved before the heading rendered', async () => {
    const settings = gated('›general');
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports() }), { screens: { 'settings:general': settings.screen } });
    tabLinks(harness)[3].click();
    await settle();
    expect(harness.root.querySelector('.cx-screen h1')).toBeNull();
    const search = byId(harness, 'global-search');
    search.focus();
    settings.show();
    await settle();
    expect(harness.root.querySelector('.cx-screen h1')).not.toBeNull();
    expect(harness.root.activeElement).toBe(search);
  });

  it('6d. waits for the screen to finish loading before it moves focus to the heading', async () => {
    const inbox = gated('›inbox', { headingFirst: true });
    const harness = await bootConsole('?ui=console&view=insights', createFixture({ issues: sampleReports() }), { screens: { inbox: inbox.screen, insights: stub('›insights') } });
    tabLinks(harness)[0].click();
    await settle();
    expect(harness.root.querySelector('.cx-screen h1')).not.toBeNull();
    expect(harness.root.querySelector('.cx-screen[aria-busy="true"]')).not.toBeNull();
    expect(harness.root.activeElement).toBeNull();
    inbox.finish();
    const title = (): Element | null => harness.root.querySelector('.cx-screen h1');
    await vi.waitFor(() => expect(harness.root.activeElement).toBe(title()));
    expect(title()!.textContent).toBe('›inbox');
  });

  it('6e. stops waiting for a heading after ten seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const settings = gated('›general');
    const harness = await bootConsole('?ui=console', createFixture(), { fake: true, screens: { 'settings:general': settings.screen } });
    tabLinks(harness)[3].click();
    await settleFake();
    expect(harness.root.querySelector('.cx-screen h1')).toBeNull();
    await vi.advanceTimersByTimeAsync(10_500);
    settings.show();
    await settleFake();
    expect(harness.root.querySelector('.cx-screen h1')).not.toBeNull();
    expect(harness.root.activeElement).toBeNull();
  });
});

describe('console shell: navigation', () => {
  it('7. hands the screens the navigation hooks', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    const { switchView } = await import('./state');
    switchView('integrations');
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('integrations');
    expect(harness.root.querySelector('main#view')).not.toBeNull();
  });

  it('8. mounts a settings alias section without growing the history, and follows the sub-navigation', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=alerts');
    expect(window.history.length).toBe(harness.historyBefore);
    expect(params().get('section')).toBe('alerts');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›alerts');
    expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('alerts');
    const screen = harness.root.querySelector('.cx-screen');
    const length = window.history.length;
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="install"]')!.click();
    await settle();
    expect(params().get('section')).toBe('install');
    expect(window.history.length).toBe(length + 1);
    expect(harness.root.querySelector('.cx-screen')).not.toBe(screen);
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›install & domains');
    expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('install');
    expect(document.title).toBe('Install & domains · Demo · Testosaurus');
  });

  it('9. restores pages and settings sections from the browser history', async () => {
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture({ issues: sampleReports() }));
    const before = window.history.length;
    press(window, 'g');
    press(window, 'b');
    await settle();
    expect(params().get('section')).toBe('billing');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›billing & usage');
    await historyBack();
    expect(params().get('view')).toBe('inbox');
    expect(text(harness.root.querySelector('.cx-workspace .cx-screen h1'))).toBe('›inbox');
    expect(tabLinks(harness)[0].getAttribute('aria-current')).toBe('page');
    expect(window.history.length).toBe(before + 1);
    await historyForward();
    expect(params().get('section')).toBe('billing');
    expect(harness.root.querySelector('.cx-workspace')).toBeNull();
    expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('billing');

    tabLinks(harness)[3].click();
    await settle();
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="install"]')!.click();
    await settle();
    harness.root.querySelector<HTMLAnchorElement>('.cx-subnav a[data-section="widget"]')!.click();
    await settle();
    expect(params().get('section')).toBe('widget');
    await historyBack();
    expect(params().get('section')).toBe('install');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›install & domains');
    expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('install');
    await historyForward();
    expect(params().get('section')).toBe('widget');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›widget');
  });

  it('9b. never traps the back button when a page is left and entered again', async () => {
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture({ issues: sampleReports() }), { screens: { inbox: stub('›inbox'), insights: stub('›insights'), overview: stub('›overview') } });
    const start = window.history.length;
    tabLinks(harness)[1].click();
    await settle();
    tabLinks(harness)[2].click();
    await settle();
    expect(window.history.length).toBe(start + 2);
    await historyBack();
    expect(params().get('view')).toBe('insights');
    expect(tabLinks(harness)[1].getAttribute('aria-current')).toBe('page');
    await historyBack();
    expect(params().get('view')).toBe('inbox');
    expect(tabLinks(harness)[0].getAttribute('aria-current')).toBe('page');
    expect(window.history.length).toBe(start + 2);
  });

  it('10. keeps the page when a navigation guard does not proceed', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports() }));
    const { setNavigationGuard } = await import('./state');
    setNavigationGuard(() => undefined);
    const href = window.location.href;
    const screen = harness.root.querySelector('.cx-screen');
    tabLinks(harness)[1].click();
    await settle();
    expect(window.location.href).toBe(href);
    expect(harness.root.querySelector('.cx-screen')).toBe(screen);
    expect(tabLinks(harness)[0].getAttribute('aria-current')).toBe('page');
    setNavigationGuard(null);
  });

  it('15. shows page not found for an unknown view and sends non-operators from beta to the inbox', async () => {
    let harness = await bootConsole('?ui=console&view=reportz');
    expect(text(harness.root.querySelector('.cx-screen h2'))).toBe('Page not found');
    expect(harness.root.querySelector('.cx-screen')!.textContent).toContain("There's no reportz page.");
    expect(params().get('view')).toBe('reportz');
    const link = harness.root.querySelector<HTMLAnchorElement>('.cx-screen a[data-cx-nav]')!;
    expect(text(link)).toBe('go to the inbox');
    expect(document.title).toBe('Page not found · Testosaurus');
    link.click();
    await settle();
    expect(params().get('view')).toBe('inbox');
    harness = await bootConsole('?ui=console&view=beta');
    expect(params().get('view')).toBe('inbox');
    expect(text(harness.root.querySelector('.cx-workspace .cx-screen h1'))).toBe('›inbox');
  });

  it('19. keeps the active app when a link names none', async () => {
    const harness = await bootConsole('?ui=console');
    const link = document.createElement('a');
    link.setAttribute('data-cx-nav', '');
    link.setAttribute('href', '?ui=console&view=insights');
    link.textContent = 'insights';
    harness.root.querySelector('.cx-screen')!.append(link);
    link.click();
    await settle();
    expect(params().get('view')).toBe('insights');
    expect(params().get('project')).toBe('p1');
    expect(harness.root.querySelector('.cx-screen')!.textContent).not.toContain('Create your first app');
  });

  it('does not intercept links that are not marked, modified clicks or other origins', async () => {
    const harness = await bootConsole('?ui=console');
    const href = window.location.href;
    const make = (attributes: Record<string, string>): HTMLAnchorElement => {
      const link = document.createElement('a');
      for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
      harness.root.querySelector('.cx-screen')!.append(link);
      return link;
    };
    const plain = make({ href: '?ui=console&view=insights' });
    const outside = make({ 'data-cx-nav': '', href: 'https://example.com/dashboard/?view=insights' });
    const modified = make({ 'data-cx-nav': '', href: '?ui=console&view=insights' });
    const prevent = (event: Event): void => event.preventDefault();
    for (const link of [plain, outside]) {
      link.addEventListener('click', prevent);
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
      link.dispatchEvent(event);
    }
    modified.addEventListener('click', prevent);
    modified.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ctrlKey: true }));
    modified.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, button: 1 }));
    await settle();
    expect(window.location.href).toBe(href);
  });
});

describe('console shell: app switcher', () => {
  it('11. opens a menu with open counts, arrow keys and an escape that returns focus', async () => {
    const fixture = createFixture({ projects: [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Field Notes', created_at: '2026-02-01T00:00:00Z' }], issues: sampleReports(), openIssues: 3 });
    const harness = await bootConsole('?ui=console&project=p1', fixture);
    const picker = byId<HTMLButtonElement>(harness, 'project-picker');
    expect(picker.getAttribute('aria-label')).toBe('App: Demo. Switch app');
    picker.click();
    const menu = byId(harness, 'project-picker-menu');
    expect(menu.hidden).toBe(false);
    expect(menu.getAttribute('role')).toBe('menu');
    expect(picker.getAttribute('aria-expanded')).toBe('true');
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(items.map((item) => item.id)).toEqual(['picker-app-p1', 'picker-app-p2', 'picker-new-project', 'picker-manage']);
    expect(text(items[0])).toContain('demo');
    expect(items[0].getAttribute('aria-current')).toBe('true');
    expect(harness.root.activeElement).toBe(items[0]);
    await settle();
    expect(text(items[0].querySelector('.cx-app-count'))).toBe('· 3 open');
    expect(text(items[1].querySelector('.cx-app-count'))).toBe('· 3 open');
    press(items[0], 'ArrowDown');
    expect(harness.root.activeElement).toBe(items[1]);
    press(items[1], 'ArrowUp');
    expect(harness.root.activeElement).toBe(items[0]);
    const escape = press(items[0], 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(menu.hidden).toBe(true);
    expect(harness.root.activeElement).toBe(picker);
    expect(picker.getAttribute('aria-expanded')).toBe('false');
  });

  it('11b. switches app with a fresh filter state and a new open count', async () => {
    const fixture = createFixture({ projects: [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Field Notes', created_at: '2026-02-01T00:00:00Z' }], issues: sampleReports(), openIssues: 3 });
    const harness = await bootConsole('?ui=console&project=p1&severity=high&page=2', fixture);
    const before = window.history.length;
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-app-p2').click();
    await settle();
    expect(params().get('project')).toBe('p2');
    expect(params().has('severity')).toBe(false);
    expect(params().has('page')).toBe(false);
    expect(params().get('view')).toBe('inbox');
    expect(window.history.length).toBe(before + 1);
    expect(byId(harness, 'project-picker').getAttribute('aria-label')).toBe('App: Field Notes. Switch app');
    expect(text(harness.root.querySelector('.cx-app-slug'))).toBe('field-notes');
    expect(requestsTo(harness, '/api/issues').some((request) => request.url.includes('project=p2'))).toBe(true);
    expect(requestsTo(harness, '/api/issues').some((request) => request.url.includes('project=p2') && request.url.includes('status=open') && request.url.includes('perPage=1'))).toBe(true);
  });

  it('11i. refreshes the open count when Back returns to the first app', async () => {
    const fixture = createFixture({ projects: [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Field Notes', created_at: '2026-02-01T00:00:00Z' }], issues: sampleReports(), openIssues: 3 });
    const harness = await bootConsole('?ui=console&project=p1', fixture);
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-app-p2').click();
    await settle();
    const polls = (project: string): number => requestsTo(harness, '/api/console/status').filter((request) => request.url.includes(`project=${project}`)).length;
    const first = polls('p1');
    await historyBack();
    expect(params().get('project')).toBe('p1');
    expect(byId(harness, 'project-picker').getAttribute('aria-label')).toBe('App: Demo. Switch app');
    expect(polls('p1')).toBe(first + 1);
  });

  it('11c. creates an app from the dialog and lands on its installation', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-new-project').click();
    const dialog = harness.root.querySelector('[role="dialog"][aria-modal="true"]')!;
    expect(text(dialog.querySelector('h2'))).toBe('Create an app');
    expect(byId(harness, 'project-picker-menu').hidden).toBe(true);
    (byId(harness, 'new-app-name') as unknown as HTMLInputElement).value = 'Field Notes';
    harness.root.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    expect(harness.root.querySelector('[role="dialog"][aria-modal="true"]')).toBeNull();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('install');
    expect(params().get('project')).toBe('p2');
    expect(requestsTo(harness, '/api/projects', 'POST')[0].body).toEqual({ name: 'Field Notes' });
    expect(text(harness.root.querySelector('.cx-app-slug'))).toBe('field-notes');
    expect(requestsTo(harness, '/api/console/status').length).toBeGreaterThanOrEqual(2);
  });

  it('11d. asks for a name and shows the server text when the plan limit refuses the app', async () => {
    const fixture = createFixture({ createError: { status: 403, data: { error: 'app limit reached for your plan' } } });
    const harness = await bootConsole('?ui=console', fixture);
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-new-project').click();
    const confirm = harness.root.querySelector<HTMLButtonElement>('.mdl-btn-primary')!;
    confirm.click();
    await settle();
    expect(harness.root.querySelector('.mdl-error')!.textContent).toBe('Enter an app name.');
    (byId(harness, 'new-app-name') as unknown as HTMLInputElement).value = 'Second';
    confirm.click();
    await settle();
    expect(harness.root.querySelector('.mdl-error')!.textContent).toBe('app limit reached for your plan');
    expect(harness.root.querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull();
    expect(params().get('project')).toBe('p1');
  });

  it('11e. hides the create item from members', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'owner@example.com' } }));
    byId(harness, 'project-picker').click();
    expect(harness.root.getElementById('picker-new-project')).toBeNull();
    expect(harness.root.getElementById('picker-manage')).not.toBeNull();
    expect(harness.root.querySelector('footer .status-agent')?.hasAttribute('hidden')).toBe(true);
  });

  it('11f. disables the create item at the plan limit and offers the plans', async () => {
    const fixture = createFixture({ plan: { plan: 'free', limits: { projects: 1, storageBytes: 1 }, usage: { projects: 1, storageBytes: 0, objects: 0 } } });
    const harness = await bootConsole('?ui=console', fixture);
    byId(harness, 'project-picker').click();
    const create = byId(harness, 'picker-new-project');
    expect(create.getAttribute('aria-disabled')).toBe('true');
    expect(create.getAttribute('aria-describedby')).toBe('picker-limit-hint');
    expect(text(byId(harness, 'picker-limit-hint'))).toBe('Free includes one app');
    const plans = harness.root.querySelector<HTMLAnchorElement>('#project-picker-menu a[role="menuitem"]')!;
    expect(text(plans)).toBe('see plans');
    expect(plans.hasAttribute('data-cx-nav')).toBe(true);
    create.click();
    expect(harness.root.querySelector('[role="dialog"][aria-modal="true"]')).toBeNull();
    plans.click();
    await settle();
    expect(params().get('section')).toBe('billing');
    expect(byId(harness, 'project-picker-menu').hidden).toBe(true);
  });

  it('11g. names a larger plan limit in the hint', async () => {
    const fixture = createFixture({ plan: { plan: 'pro', limits: { projects: 2, storageBytes: 1 }, usage: { projects: 1, storageBytes: 0, objects: 0 } }, projects: [{ ...PROJECT }, { ...PROJECT, id: 'p2', name: 'Second', created_at: '2026-02-01T00:00:00Z' }] });
    const harness = await bootConsole('?ui=console', fixture);
    byId(harness, 'project-picker').click();
    expect(text(byId(harness, 'picker-limit-hint'))).toBe('Your plan includes 2 apps');
  });

  it.each([
    ['internal', { period: '2026-10', plan: 'pro', allowance: -1, submissions: 12, overageSubmissions: 0, storage: { usedBytes: 0, quotaBytes: 1, objectCount: 0 }, access: { kind: 'internal', effectivePlan: 'enterprise', expiresAt: null, sponsoredBalanceMicros: 0 }, projects: [], history: [] }],
    ['enterprise', { period: '2026-10', plan: 'free', allowance: -1, submissions: 12, overageSubmissions: 0, storage: { usedBytes: 0, quotaBytes: 1, objectCount: 0 }, access: { kind: 'standard', effectivePlan: 'enterprise', commercialPlan: 'enterprise', expiresAt: null, sponsoredBalanceMicros: 0 }, projects: [], history: [] }]
  ])('11h. never caps an unlimited %s account', async (_name, usage) => {
    const fixture = createFixture({ usage, plan: { plan: 'enterprise', limits: { projects: -1, storageBytes: 1 }, usage: { projects: 1, storageBytes: 0, objects: 0 } } });
    const harness = await bootConsole('?ui=console', fixture);
    byId(harness, 'project-picker').click();
    expect(byId(harness, 'picker-new-project').hasAttribute('aria-disabled')).toBe(false);
    expect(harness.root.getElementById('picker-limit-hint')).toBeNull();
    expect(harness.root.querySelector('#project-picker-menu a')).toBeNull();
    const plan = harness.root.querySelector('footer .status-plan')!;
    expect(text(plan)).toBe('pro · 12 reports');
    expect(plan.querySelector('.status-meter')).toBeNull();
  });
});

describe('console shell: account menu', () => {
  it('12. lists what an owner needs and nothing more', async () => {
    const harness = await bootConsole('?ui=console');
    const trigger = byId<HTMLButtonElement>(harness, 'account-trigger');
    expect(trigger.getAttribute('aria-label')).toBe('Account menu, dev@example.com');
    trigger.click();
    const popover = byId(harness, 'account-menu');
    expect(popover.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(text(popover.querySelector('.cx-signed-in'))).toBe('signed in as dev@example.com');
    expect(harness.root.activeElement).toBe(byId(harness, 'account-security'));
    const labels = Array.from(popover.querySelectorAll('a, button')).filter((node) => !node.closest('.ui-segmented')).map((node) => text(node));
    expect(labels).toEqual(['account & security', 'keyboard shortcuts?', 'docs ↗ (opens in a new tab)', 'log out']);
    expect(Array.from(popover.querySelectorAll('.cx-popover-label')).map((node) => text(node))).toEqual(['appearance', 'motion']);
    const security = new URL(byId<HTMLAnchorElement>(harness, 'account-security').href).searchParams;
    expect(security.get('view')).toBe('settings');
    expect(security.get('section')).toBe('security');
    expect(security.get('project')).toBe('p1');
  });

  it('12b. adds the operator entries and the invitation entry when they apply', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ access: { access: null, operator: true, emailVerified: true, referralsEnabled: true, workspaceRole: 'owner', ownerEmail: null } }));
    byId(harness, 'account-trigger').click();
    const labels = Array.from(byId(harness, 'account-menu').querySelectorAll('a, button')).filter((node) => !node.closest('.ui-segmented')).map((node) => text(node));
    expect(labels).toEqual(['account & security', 'keyboard shortcuts?', 'docs ↗ (opens in a new tab)', 'operator: beta invitations', 'operator: offers', 'invite friends', 'log out']);
    const offers = Array.from(byId(harness, 'account-menu').querySelectorAll('button')).find((node) => text(node) === 'invite friends')!;
    offers.click();
    await settle();
    expect(params().get('view')).toBe('referrals');
    expect(byId(harness, 'account-menu').hidden).toBe(true);
  });

  it('12c. sets the theme and the motion preference and stores the motion choice', async () => {
    const harness = await bootConsole('?ui=console');
    byId(harness, 'account-trigger').click();
    const popover = byId(harness, 'account-menu');
    const appearance = popover.querySelector('[aria-label="appearance"]')!;
    const motion = popover.querySelector('[aria-label="motion"]')!;
    Array.from(appearance.querySelectorAll('button')).find((button) => text(button) === 'dark')!.click();
    expect(harness.host.getAttribute('data-theme')).toBe('dark');
    Array.from(appearance.querySelectorAll('button')).find((button) => text(button) === 'light')!.click();
    expect(harness.host.getAttribute('data-theme')).toBe('light');
    expect(harness.host.hasAttribute('data-motion')).toBe(false);
    Array.from(motion.querySelectorAll('button')).find((button) => text(button) === 'reduced')!.click();
    expect(harness.host.getAttribute('data-motion')).toBe('reduced');
    expect(localStorage.getItem('testosaurus.motion')).toBe('reduced');
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-trigger').click();
    const again = byId(harness, 'account-menu').querySelector('[aria-label="motion"]')!;
    expect(Array.from(again.querySelectorAll('button')).find((button) => button.getAttribute('aria-pressed') === 'true')!.textContent).toBe('reduced');
    Array.from(again.querySelectorAll('button')).find((button) => text(button) === 'system')!.click();
    expect(harness.host.hasAttribute('data-motion')).toBe(false);
    expect(localStorage.getItem('testosaurus.motion')).toBeNull();
  });

  it('12d. restores the stored motion preference at boot', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { storage: { 'testosaurus.motion': 'reduced' } });
    expect(harness.host.getAttribute('data-motion')).toBe('reduced');
  });

  it('12e. opens the keyboard shortcuts', async () => {
    const harness = await bootConsole('?ui=console');
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-shortcuts').click();
    const sheet = byId(harness, 'shortcut-sheet');
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    expect(text(sheet.querySelector('h2'))).toBe('Keyboard shortcuts');
    expect(byId(harness, 'account-menu').hidden).toBe(true);
  });

  it('12f. closes with escape and returns focus, and on an outside click', async () => {
    const harness = await bootConsole('?ui=console');
    const trigger = byId<HTMLButtonElement>(harness, 'account-trigger');
    trigger.click();
    const escape = press(harness.root.activeElement!, 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(byId(harness, 'account-menu').hidden).toBe(true);
    expect(harness.root.activeElement).toBe(trigger);
    trigger.click();
    harness.root.querySelector<HTMLElement>('.cx-main')!.click();
    expect(byId(harness, 'account-menu').hidden).toBe(true);
    trigger.click();
    press(harness.root.activeElement!, 'ArrowDown');
    expect(harness.root.activeElement).not.toBe(byId(harness, 'account-security'));
  });

  it('12g. logs out through the menu', async () => {
    const harness = await bootConsole('?ui=console');
    byId(harness, 'account-trigger').click();
    harness.fixture.signedIn = false;
    byId(harness, 'account-logout').click();
    await settle();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(text(harness.root.querySelector('.cxc-canvas h1'))).toBe('›sign in');
    expect(harness.root.getElementById('auth-screen')).toBeNull();
  });

  it('12h. logs out onto the signed-out marker through restart, never through the session-ended path, and leaves no app in the address', async () => {
    const harness = await mountDirect('?ui=console&view=settings&section=billing&project=p1');
    expect(params().get('project')).toBe('p1');
    const history = window.history.length;
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-logout').click();
    await settle();
    expect(requestsTo(harness, '/api/auth/sign-out', 'POST')).toHaveLength(1);
    expect(window.location.pathname).toBe('/dashboard/');
    expect(window.location.search).toBe('?signed-out=1');
    expect(params().has('project')).toBe(false);
    expect(window.history.length).toBe(history);
    expect(harness.restarts).toBe(1);
    expect(harness.authErrors).toBe(0);
  });

  it('12i. logs out from the palette the same way', async () => {
    const harness = await mountDirect('?ui=console&view=overview&project=p1');
    harness.root.getElementById('global-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'logout';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    (Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes('log out')) as HTMLElement).click();
    await settle();
    expect(window.location.search).toBe('?signed-out=1');
    expect(harness.restarts).toBe(1);
    expect(harness.authErrors).toBe(0);
  });

  it('12j. does not touch the address or restart when the shell ended before the sign-out answered', async () => {
    const harness = await mountDirect('?ui=console&view=overview&project=p1');
    byId(harness, 'account-trigger').click();
    harness.live = false;
    byId(harness, 'account-logout').click();
    await settle();
    expect(requestsTo(harness, '/api/auth/sign-out', 'POST')).toHaveLength(1);
    expect(params().get('project')).toBe('p1');
    expect(window.location.search).not.toContain('signed-out');
    expect(harness.restarts).toBe(0);
    expect(harness.authErrors).toBe(0);
  });

  it('12l. shows an error toast and stays signed in on screen when the sign-out request fails', async () => {
    const harness = await mountDirect('?ui=console&view=overview&project=p1');
    const real = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (raw.includes('/api/auth/sign-out')) return Promise.reject(new TypeError('network down'));
      return real(input, init);
    }) as typeof fetch;
    byId(harness, 'account-trigger').click();
    byId(harness, 'account-logout').click();
    await settle();
    expect(harness.restarts).toBe(0);
    expect(window.location.search).not.toContain('signed-out');
    expect(text(harness.root.querySelector('#cx-toasts .cx-toast-text'))).toBe('could not log out, try again');
  });

  it('12k. sends a session that ended inside a screen to onAuthError and not to restart', async () => {
    let seen: ConsoleScreenContext | null = null;
    const overview: ConsoleScreen = { needsProject: false, mount: (ctx) => { seen = ctx; ctx.screen.append(heading('›overview')); } };
    const harness = await mountDirect('?ui=console&view=overview&project=p1', createFixture(), { screens: { overview } });
    seen!.onAuthError();
    expect(harness.authErrors).toBe(1);
    expect(harness.restarts).toBe(0);
    expect(window.location.search).not.toContain('signed-out');
  });

  it('21. labels the account popover and keeps the balance slot hidden until it has a strip', async () => {
    let harness = await bootConsole('?ui=console');
    const popover = byId(harness, 'account-menu');
    expect(popover.getAttribute('role')).toBe('group');
    expect(popover.getAttribute('aria-label')).toBe('Account');
    expect(harness.root.querySelector<HTMLElement>('.cx-balance')!.hidden).toBe(true);
    const low = { period: '2026-10', plan: 'pro', allowance: 100, submissions: 0, overageSubmissions: 0, storage: { usedBytes: 0, quotaBytes: 1, objectCount: 0 }, balanceMicros: 1_000_000, resources: [{ id: 'submissions', policy: 'overage', overageAvailable: true, overageAllowed: true }], projects: [], history: [] };
    harness = await bootConsole('?ui=console', createFixture({ usage: low }));
    const balance = harness.root.querySelector<HTMLElement>('.cx-balance')!;
    expect(balance.hidden).toBe(false);
    expect(balance.querySelector('.balance-strip')).not.toBeNull();
  });
});

describe('console shell: keys', () => {
  it('13. drives the keyboard: help, go to, filter, palette and the single-key switch', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports() }));
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
    const sheet = byId(harness, 'shortcut-sheet');
    const tables = Array.from(sheet.querySelectorAll('caption')).map((node) => text(node));
    expect(tables).toEqual(['everywhere', 'inbox and issue', 'go to']);
    press(sheet, 'Escape');
    expect(harness.root.getElementById('shortcut-sheet')).toBeNull();

    press(window, 'g');
    press(window, 'b');
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('billing');

    press(window, 'g');
    press(window, 'i');
    await settle();
    expect(params().get('view')).toBe('inbox');
    const input = byId<HTMLInputElement>(harness, 'inbox-search');
    press(window, '/');
    expect(harness.root.activeElement).toBe(input);

    press(input, 'g');
    press(input, 'i');
    expect(params().get('view')).toBe('inbox');
    input.blur();

    press(window, 'g');
    press(window, 'n');
    await settle();
    expect(params().get('view')).toBe('insights');
    press(window, '/');
    const dialog = harness.root.querySelector('#search-palette')!;
    expect(dialog.getAttribute('aria-label')).toBe('Search and commands');
    press(dialog, 'Escape');
    expect(harness.root.getElementById('search-palette')).toBeNull();
    expect(harness.root.activeElement).toBe(byId(harness, 'global-search'));

    press(window, 'k', { ctrlKey: true });
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
    press(harness.root.activeElement!, 'k', { ctrlKey: true });
    expect(harness.root.getElementById('search-palette')).toBeNull();
  });

  it('13b. stops the single keys but not control k when they are switched off', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { storage: { 'testosaurus.shortcuts': 'off' } });
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).toBeNull();
    press(window, 'g');
    press(window, 'b');
    await settle();
    expect(params().get('view')).toBe('inbox');
    press(window, 'k', { ctrlKey: true });
    expect(harness.root.getElementById('search-palette')).not.toBeNull();
    const hints = Array.from(harness.root.querySelectorAll('footer .status-keys .status-key')).map((node) => text(node));
    expect(hints).toEqual(['ctrl K']);
  });

  it('13c. shows a hint for a lone g', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const harness = await bootConsole('?ui=console', createFixture(), { fake: true });
    press(window, 'g');
    await vi.advanceTimersByTimeAsync(1600);
    expect(harness.root.getElementById('cx-toasts')!.textContent).toContain('g then i inbox · n insights · o overview · s settings');
  });

  it('13d. offers the toggle through the sheet and applies it at once', async () => {
    const harness = await bootConsole('?ui=console');
    press(window, '?', { shiftKey: true });
    const off = Array.from(byId(harness, 'shortcut-sheet').querySelectorAll<HTMLButtonElement>('.ui-segmented button')).find((button) => text(button) === 'off')!;
    off.click();
    expect(localStorage.getItem('testosaurus.shortcuts')).toBe('off');
    expect(Array.from(harness.root.querySelectorAll('footer .status-keys .status-key')).map((node) => text(node))).toEqual(['ctrl K']);
    press(byId(harness, 'shortcut-sheet'), 'Escape');
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).toBeNull();
  });

  it('22. opens the shortcuts from the palette even with the single keys off', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { storage: { 'testosaurus.shortcuts': 'off' } });
    byId(harness, 'global-search').click();
    const input = byId<HTMLInputElement>(harness, 'search-palette-input');
    input.value = 'shortcuts';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const option = Array.from(harness.root.querySelectorAll('[role="option"]')).find((node) => text(node).includes('keyboard shortcuts'))!;
    (option as HTMLElement).click();
    expect(harness.root.getElementById('search-palette')).toBeNull();
    expect(text(byId(harness, 'shortcut-sheet').querySelector('h2'))).toBe('Keyboard shortcuts');
  });
});

describe('console shell: status bar', () => {
  it('14. links the agent and plan segments into the app', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports(), openIssues: 2 }));
    const agent = harness.root.querySelector<HTMLAnchorElement>('footer .status-agent')!;
    const plan = harness.root.querySelector<HTMLAnchorElement>('footer .status-plan')!;
    expect(agent.hidden).toBe(false);
    expect(text(agent)).toBe('○no agent · connect');
    expect(new URL(agent.href).searchParams.get('section')).toBe('agent');
    expect(new URL(plan.href).searchParams.get('section')).toBe('billing');
    expect(text(plan)).toContain('free · ');
    expect(text(plan)).toContain('2/100 reports this month');
    const before = window.history.length;
    agent.click();
    await settle();
    expect(window.history.length).toBe(before + 1);
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('agent');
    plan.click();
    await settle();
    expect(params().get('section')).toBe('billing');
    expect(harness.root.querySelector('footer .status-keys')!.textContent).toContain('ctrl K');
  });

  it('14b. shows the agent that last asked, and leaves members without an agent segment', async () => {
    const used = new Date(Date.now() - 120_000).toISOString();
    const harness = await bootConsole('?ui=console', createFixture({ keys: [{ id: 'k1', name: 'claude-code', prefix: 'tk_', createdAt: used, lastUsedAt: used, revokedAt: null }] }));
    expect(text(harness.root.querySelector('footer .status-agent'))).toContain('claude-code');
    const member = await bootConsole('?ui=console', createFixture({ access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'owner@example.com' }, keys: [] }));
    expect(member.root.querySelector<HTMLElement>('footer .status-agent')!.hidden).toBe(true);
    expect(requestsTo(member, '/api/console/status').length).toBeGreaterThan(0);
    expect(requestsTo(member, '/api/management/keys')).toHaveLength(0);
  });

  it('14c. names the keys the screen offers, and the shell keys elsewhere', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { screens: { inbox: stub('›inbox', [{ keys: 'j k', label: 'move' }, { keys: '/', label: 'filter' }]), insights: stub('›insights') } });
    const keys = (): string[] => Array.from(harness.root.querySelectorAll('footer .status-keys .status-key')).map((node) => text(node));
    expect(keys()).toEqual(['j k', '/']);
    tabLinks(harness)[1].click();
    await settle();
    expect(keys()).toEqual(['ctrl K', 'g i', '?']);
  });

  it('14d. opens the apps menu from the apps segment and the keys sheet from the keys segment', async () => {
    const harness = await bootConsole('?ui=console');
    harness.root.querySelector<HTMLButtonElement>('footer .status-apps')!.click();
    expect(byId(harness, 'project-picker-menu').hidden).toBe(false);
    byId(harness, 'project-picker').focus();
    press(harness.root.activeElement!, 'Escape');
    harness.root.querySelector<HTMLButtonElement>('footer .status-keys')!.click();
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
  });
});

describe('console shell: escape and single keys', () => {
  it('18. lets escape close a menu before it asks the screen', async () => {
    const onEscape = vi.fn(() => true);
    const inbox: ConsoleScreen = { needsProject: true, mount: (ctx) => { ctx.screen.append(heading('›inbox')); return { onEscape }; } };
    const harness = await bootConsole('?ui=console&view=inbox&id=r1', createFixture({ issues: sampleReports() }), { screens: { inbox } });
    byId(harness, 'project-picker').click();
    press(harness.root.activeElement!, 'Escape');
    expect(byId(harness, 'project-picker-menu').hidden).toBe(true);
    expect(onEscape).not.toHaveBeenCalled();
    press(window, 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('keeps the single keys away from other pages', async () => {
    const harness = await bootConsole('?ui=console&view=insights');
    const event = press(window, 'j');
    expect(event.defaultPrevented).toBe(false);
    expect(harness.root.activeElement).toBeNull();
  });
});

describe('console shell: lifecycle', () => {
  it('17. tears everything down when the person logs out', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports() }), { fake: true, storage: { 'testosaurus.motion': 'reduced' } });
    expect(harness.host.getAttribute('data-motion')).toBe('reduced');
    const sheet = consoleSheetOf(harness)!;
    expect(requestsTo(harness, '/api/console/status').length).toBeGreaterThan(0);
    byId(harness, 'account-trigger').click();
    harness.fixture.signedIn = false;
    byId(harness, 'account-logout').click();
    await settleFake();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(text(harness.root.querySelector('.cxc-canvas h1'))).toBe('›sign in');
    expect(harness.host.getAttribute('data-ui')).toBe('console');
    expect(harness.host.getAttribute('data-motion')).toBe('reduced');
    expect(harness.root.adoptedStyleSheets).not.toContain(sheet);
    expect(consoleSheetOf(harness)).toBeUndefined();
    expect(harness.root.adoptedStyleSheets.some((item) => Array.from(item.cssRules).some((rule) => rule.cssText.includes('cxc-canvas')))).toBe(true);
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).toBeNull();
    press(window, 'k', { ctrlKey: true });
    expect(harness.root.getElementById('search-palette')).toBeNull();
    const usage = requestsTo(harness, '/api/console/status').length;
    await vi.advanceTimersByTimeAsync(180_000);
    expect(requestsTo(harness, '/api/console/status')).toHaveLength(usage);
  });

  it('17a. keeps polling the status every thirty seconds while it is mounted', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const harness = await bootConsole('?ui=console', createFixture({ issues: sampleReports(), openIssues: 4 }), { fake: true });
    const polls = (): number => requestsTo(harness, '/api/console/status').length;
    const before = polls();
    expect(text(harness.root.querySelector('header a.ui-tab[aria-current="page"]'))).toBe('inbox4');
    harness.fixture.openIssues = 6;
    harness.fixture.usage = { ...harness.fixture.usage, submissions: 3 };
    await vi.advanceTimersByTimeAsync(29_000);
    expect(polls()).toBe(before);
    await vi.advanceTimersByTimeAsync(2_000);
    await settleFake();
    expect(polls()).toBe(before + 1);
    expect(text(harness.root.querySelector('header a.ui-tab[aria-current="page"]'))).toBe('inbox6');
    expect(text(harness.root.querySelector('footer .status-plan'))).toContain('3/100 reports this month');
  });

  it('17b. closes what is open, and drops every listener, when the host signal aborts', async () => {
    const harness = await mountDirect('?ui=console');
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
    const sheet = consoleSheetOf(harness)!;
    expect(sheet).toBeDefined();
    harness.controller.abort();
    expect(harness.root.getElementById('shortcut-sheet')).toBeNull();
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(harness.host.hasAttribute('data-ui')).toBe(false);
    expect(harness.root.adoptedStyleSheets).not.toContain(sheet);
    const before = window.location.href;
    press(window, 'g');
    press(window, 'b');
    press(window, 'k', { ctrlKey: true });
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    expect(window.location.href).toBe(before);
    expect(harness.root.getElementById('search-palette')).toBeNull();
    expect(document.title).not.toContain('Testosaurus · ');
  });

  it('17c. removes the window and shadow listeners it added when the host signal aborts', async () => {
    const added: Array<{ target: unknown; type: unknown; listener: unknown }> = [];
    const owner = (target: object): { addEventListener: (...args: unknown[]) => void; removeEventListener: (...args: unknown[]) => void } => {
      let proto: object | null = target;
      while (proto && !Object.prototype.hasOwnProperty.call(proto, 'addEventListener')) proto = Object.getPrototypeOf(proto);
      return proto as never;
    };
    const probe = document.createElement('div').attachShadow({ mode: 'open' });
    const patched: Array<{ owner: ReturnType<typeof owner>; add: unknown; remove: unknown }> = [];
    for (const holder of [owner(window), owner(probe)]) {
      if (patched.some((entry) => entry.owner === holder)) continue;
      const add = holder.addEventListener;
      const remove = holder.removeEventListener;
      patched.push({ owner: holder, add, remove });
      holder.addEventListener = function (this: unknown, type: unknown, listener: unknown, options?: unknown) {
        if (this === window || this instanceof ShadowRoot) added.push({ target: this, type, listener });
        return (add as (...args: unknown[]) => void).call(this, type, listener, options);
      };
      holder.removeEventListener = function (this: unknown, type: unknown, listener: unknown, options?: unknown) {
        const index = added.findIndex((entry) => entry.target === this && entry.type === type && entry.listener === listener);
        if (index >= 0) added.splice(index, 1);
        return (remove as (...args: unknown[]) => void).call(this, type, listener, options);
      };
    }
    try {
      const harness = await mountDirect('?ui=console');
      const mine = (): string[] => added.filter((entry) => entry.type === 'popstate' || entry.type === 'keydown' || entry.target instanceof ShadowRoot).map((entry) => String(entry.type));
      expect(mine()).toEqual(expect.arrayContaining(['click', 'keydown', 'popstate']));
      harness.controller.abort();
      expect(mine()).toEqual([]);
    } finally {
      for (const entry of patched) {
        entry.owner.addEventListener = entry.add as never;
        entry.owner.removeEventListener = entry.remove as never;
      }
    }
  });

  it('20. falls back to a load error that offers only a retry', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ failProjectsWith: null }));
    const text = harness.root.textContent ?? '';
    expect(text).toContain("Couldn't load the console.");
    expect(harness.root.querySelector('.cx-fallback a')).toBeNull();
    expect(harness.root.querySelectorAll('.cx-fallback button')).toHaveLength(1);
    expect(harness.root.getElementById('auth-email')).toBeNull();
    expect(harness.root.querySelector('header')).toBeNull();
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).toBeNull();
    expect(harness.host.getAttribute('data-ui')).toBe('console');
  });

  it('20b. resolves instead of rejecting when a step throws', async () => {
    const harness = await mountDirect('?ui=console', createFixture({ failProjectsWith: null }));
    expect(harness.root.textContent).toContain("Couldn't load the console.");
    expect(harness.authErrors).toBe(0);
    expect(harness.restarts).toBe(0);
    const retry = harness.root.querySelector<HTMLButtonElement>('.load-error-retry')!;
    retry.click();
    expect(harness.restarts).toBe(1);
  });

  it('shows a retry when the apps cannot be loaded', async () => {
    const harness = await mountDirect('?ui=console', createFixture({ projectsStatus: 500 }));
    expect(harness.root.querySelector('.cx-screen')!.textContent).toContain("Couldn't load your apps.");
    expect(harness.root.querySelector('header')).not.toBeNull();
    harness.root.querySelector<HTMLButtonElement>('.cx-screen .load-error-retry')!.click();
    expect(harness.restarts).toBe(1);
  });

  it('restarts the app when the session ends while the apps load', async () => {
    const harness = await mountDirect('?ui=console', createFixture({ projectsStatus: 401 }));
    expect(harness.restarts).toBe(1);
    expect(harness.authErrors).toBe(0);
  });

  it('does nothing further when the host stopped being live during the apps request', async () => {
    const fixture = createFixture({ projectsStatus: 401 });
    const harness = await mountDirect('?ui=console', fixture);
    expect(harness.restarts).toBe(1);
    harness.controller.abort();
    harness.live = false;
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
  });

  it('does not render when the signal is already aborted', async () => {
    const harness = await mountDirect('?ui=console');
    harness.controller.abort();
    const { mountConsoleApp } = await import('./console-shell');
    const aborted = new AbortController();
    aborted.abort();
    await mountConsoleApp({
      session: { id: 'u1', email: 'dev@example.com' },
      signal: aborted.signal,
      isLive: () => true,
      onAuthError: () => undefined,
      restart: () => undefined,
      access: () => null,
      reloadAccess: async () => undefined,
      readOAuthResults: () => undefined
    });
    expect(harness.root.querySelector('.cx-shell')).toBeNull();
    expect(harness.host.hasAttribute('data-ui')).toBe(false);
  });
});

describe('console shell: setup takeover', () => {
  interface SetupFake {
    screen: ConsoleScreen;
    mounts: ConsoleScreenContext[];
    ctx(): ConsoleScreenContext;
  }

  function setupFake(): SetupFake {
    const mounts: ConsoleScreenContext[] = [];
    return {
      mounts,
      ctx: () => mounts[mounts.length - 1],
      screen: {
        needsProject: false,
        mount(ctx) {
          mounts.push(ctx);
          ctx.screen.append(heading('›set up'));
        }
      }
    };
  }

  function takeover(harness: Harness): boolean {
    return harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover');
  }

  it('t1. mounts the setup screen alone in a takeover frame, with its own title and skip link', async () => {
    const setup = setupFake();
    const harness = await bootConsole('?ui=console&view=setup&project=p1', createFixture(), { screens: { setup: setup.screen } });
    expect(setup.mounts).toHaveLength(1);
    expect(takeover(harness)).toBe(true);
    const frame = harness.root.querySelector('main#view > .cx-frame')!;
    expect(frame.className).toBe('cx-frame cx-takeover');
    expect(setup.ctx().frame).toBe(frame);
    expect(frame.children).toHaveLength(1);
    expect(frame.firstElementChild!.classList.contains('cx-screen')).toBe(true);
    expect(text(frame.querySelector('h1'))).toBe('›set up');
    expect(setup.ctx().location).toMatchObject({ page: 'setup', section: null, project: 'p1', id: null });
    expect(setup.ctx().projectId).toBe('p1');
    expect(document.title).toBe('Set up · Testosaurus');
    expect(text(harness.root.querySelector('a.cx-skip'))).toBe('Skip to setup');
    expect(tabLinks(harness).some((link) => link.hasAttribute('aria-current'))).toBe(false);
    expect(params().get('view')).toBe('setup');
    expect(params().get('project')).toBe('p1');
  });

  it('t2. refines the title through the screen and keeps the setup out of the classic route vocabulary', async () => {
    const screen: ConsoleScreen = { needsProject: false, mount: (ctx) => { ctx.screen.append(heading('›set up')); return { titleLeaf: () => 'Add testosaurus' }; } };
    await bootConsole('?ui=console&view=setup', createFixture(), { screens: { setup: screen } });
    expect(document.title).toBe('Add testosaurus · Testosaurus');
    const { readDashboardRoute } = await import('./navigation');
    expect(readDashboardRoute().view).toBe('submissions');
  });

  it('t3. removes the takeover when the person leaves setup and brings it back with Back', async () => {
    const setup = setupFake();
    const harness = await bootConsole('?ui=console&view=setup&project=p1', createFixture(), { screens: { setup: setup.screen, inbox: stub('›inbox') } });
    setup.ctx().go({ page: 'inbox' });
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(takeover(harness)).toBe(false);
    const frame = harness.root.querySelector('main#view > .cx-frame')!;
    expect(frame.classList.contains('cx-takeover')).toBe(false);
    expect(frame.classList.contains('cx-workspace')).toBe(true);
    expect(text(harness.root.querySelector('a.cx-skip'))).toBe('Skip to issues');
    await historyBack();
    expect(params().get('view')).toBe('setup');
    expect(takeover(harness)).toBe(true);
    expect(harness.root.querySelector('main#view > .cx-frame')!.classList.contains('cx-takeover')).toBe(true);
    expect(setup.mounts).toHaveLength(2);
  });

  it('t4. moves focus to the setup heading when the person arrives from another page', async () => {
    const setup = setupFake();
    let inboxCtx: ConsoleScreenContext | null = null;
    const inbox: ConsoleScreen = { needsProject: true, mount: (ctx) => { inboxCtx = ctx; ctx.screen.append(heading('›inbox')); } };
    const harness = await bootConsole('?ui=console&project=p1', createFixture(), { screens: { setup: setup.screen, inbox } });
    expect(harness.root.activeElement).toBeNull();
    inboxCtx!.go({ page: 'setup' });
    await settle();
    expect(takeover(harness)).toBe(true);
    expect(harness.root.activeElement).toBe(harness.root.querySelector('.cx-screen h1'));
    expect(document.title).toBe('Set up · Testosaurus');
  });

  it('t5. leaves the keys working: the palette opens with control k and gives focus back to the page', async () => {
    const setup = setupFake();
    const harness = await bootConsole('?ui=console&view=setup', createFixture(), { screens: { setup: setup.screen } });
    press(window, 'k', { ctrlKey: true });
    const dialog = harness.root.querySelector('#search-palette');
    expect(dialog).not.toBeNull();
    press(dialog!, 'Escape');
    expect(harness.root.getElementById('search-palette')).toBeNull();
    expect(harness.root.activeElement).toBe(harness.root.querySelector('main#view'));
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
  });

  it('t6. shows the toasts a setup screen raises', async () => {
    const setup = setupFake();
    const harness = await bootConsole('?ui=console&view=setup', createFixture(), { screens: { setup: setup.screen } });
    expect(harness.root.getElementById('cx-toasts')).not.toBeNull();
    setup.ctx().toast('copied', 'done');
    await settle(1);
    expect(text(harness.root.querySelector('#cx-toasts .cx-toast-text'))).toBe('copied');
  });
});

describe('console shell: queued toast', () => {
  const queue = (message: string, tone: string): Record<string, string> => ({ [QUEUED_TOAST_KEY]: JSON.stringify({ message, tone }) });

  function shown(harness: Harness): Array<[string, string]> {
    return Array.from(harness.root.querySelectorAll('#cx-toasts .toast')).map((node) => [text(node.querySelector('.cx-toast-glyph')), text(node.querySelector('.cx-toast-text'))]);
  }

  it('q1. shows a queued toast once after the shell mounts, with its tone, and removes it from storage', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { session: queue("password changed · you're signed in", 'done') });
    expect(shown(harness)).toEqual([['✓', "password changed · you're signed in"]]);
    expect(sessionStorage.getItem(QUEUED_TOAST_KEY)).toBeNull();
    const { takeQueuedConsoleToast } = await import('./console-front');
    expect(takeQueuedConsoleToast()).toBeNull();
  });

  it('q2. shows a queued error with the error glyph', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { session: queue('Something went wrong', 'error') });
    expect(shown(harness)).toEqual([['✗', 'Something went wrong']]);
  });

  it('q3. shows nothing for a stored value that is not a toast', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { session: { [QUEUED_TOAST_KEY]: '{"message":3}' } });
    expect(shown(harness)).toEqual([]);
    expect(sessionStorage.getItem(QUEUED_TOAST_KEY)).toBeNull();
  });

  it('q4. shows the toast on the setup takeover too', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ projects: [] }), { session: queue('email confirmed', 'done') });
    expect(params().get('view')).toBe('setup');
    expect(shown(harness)).toEqual([['✓', 'email confirmed']]);
  });
});

describe('console shell: operator and invite pages', () => {
  const operator = { access: null, operator: true, emailVerified: true, referralsEnabled: false, workspaceRole: 'owner', ownerEmail: null };
  const operatorOffers = {
    program: { termsVersion: 't', referralProgram: 'beta', admissionCap: 0, admitted: 0, placesRemaining: 0, rewardMicros: 3_000_000, friendRewardMicros: 0, rewardsPerMonth: 5, promoExpiryDays: 180, discountPercent: 30, discountMonths: 12, paidProgramEnabled: false, referralsEnabled: false, month: '2026-10' },
    discountInvites: [],
    referrals: [],
    metrics: { claimedPlaces: 0, pending: 0, underReview: 0, awarded: 0, creditGrantedMicros: 0, providerCostMicros: 0 }
  };

  it('o1. wraps the beta page in the operator container before the page renders', async () => {
    const harness = await bootConsole('?ui=console&view=beta', createFixture({ access: operator, responses: { '/api/operator/beta': { invites: [], accounts: [] }, '/api/operator/offers': operatorOffers } }));
    expect(params().get('view')).toBe('beta');
    const screen = harness.root.querySelector('.cx-screen')!;
    expect(screen.classList.contains('cxy-operator')).toBe(true);
    expect(screen.classList.contains('cx-screen')).toBe(true);
    expect(text(screen)).toContain('Beta access');
  });

  it('o2. puts the operator container on no other page', async () => {
    let harness = await bootConsole('?ui=console&view=referrals');
    expect(harness.root.querySelector('.cx-screen')!.classList.contains('cxy-operator')).toBe(false);
    harness = await bootConsole('?ui=console&view=insights');
    expect(harness.root.querySelector('.cx-screen')!.classList.contains('cxy-operator')).toBe(false);
  });

  it('o3. gives the invite page a hidden main heading that survives the page rendering', async () => {
    const fixture = createFixture({ responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } } });
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    const screen = harness.root.querySelector('.cx-screen')!;
    const headings = Array.from(screen.querySelectorAll('h1'));
    expect(headings).toHaveLength(1);
    expect(headings[0].className).toBe('sr-only');
    expect(headings[0].getAttribute('tabindex')).toBe('-1');
    expect(text(headings[0])).toBe('Join workspace');
    expect(screen.firstElementChild).toBe(headings[0]);
    expect(text(screen.querySelector('h2'))).toBe('Join a Testosaurus workspace');
    expect(Array.from(screen.querySelectorAll('button')).some((node) => text(node) === 'Join the workspace')).toBe(true);
  });

  it('o4. leaves the other standalone pages without the invite heading', async () => {
    const harness = await bootConsole('?ui=console&view=referrals');
    expect(harness.root.querySelector('.cx-screen .sr-only')).toBeNull();
  });
});

describe('console shell: overrides at boot', () => {
  it('sends a billing return to billing and an invitation to the join page', async () => {
    let harness = await bootConsole('?ui=console&billing=success');
    expect(params().get('section')).toBe('billing');
    expect(params().get('view')).toBe('settings');
    const fixture = createFixture({ responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } } });
    harness = await bootConsole('?ui=console&view=insights', fixture, { session: { testosaurus_invite_token: 'tok' } });
    expect(params().get('view')).toBe('invite');
    expect(harness.root.querySelector('.cx-screen')!.textContent).toContain('Join a Testosaurus workspace');
    expect(document.title).toBe('Join workspace · Testosaurus');
  });

  it('opens a report link in the inbox and keeps the id', async () => {
    let seen: ConsoleScreenContext | null = null;
    const inbox: ConsoleScreen = { needsProject: true, mount: (ctx) => { seen = ctx; ctx.screen.append(heading('›inbox')); } };
    const harness = await bootConsole('?ui=console&view=overview&id=r1', createFixture({ issues: sampleReports() }), { screens: { inbox, overview: stub('›overview') } });
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(seen!.location.id).toBe('r1');
    expect(harness.root.getElementById('detail')).toBeNull();
    expect(harness.root.querySelector('.cx-screen h1')!.textContent).toBe('›inbox');
  });

  it('sends an owner with no apps and an inbox destination to the setup takeover without a history entry', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ projects: [] }));
    expect(params().get('view')).toBe('setup');
    expect(params().has('project')).toBe(false);
    expect(window.history.length).toBe(harness.historyBefore);
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(true);
    expect(harness.root.getElementById('onboarding')).toBeNull();
    expect(document.title).toBe('Set up · Testosaurus');
  });

  it('lands on the inbox with the setup link first once setup was put off in this browser session', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ projects: [] }), { session: { 'testosaurus.setupLater': '1' } });
    expect(params().get('view')).toBe('inbox');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
    expect(harness.root.getElementById('onboarding')).toBeNull();
    const actions = Array.from(harness.root.querySelectorAll('.cx-screen .ui-empty-actions > *'));
    expect(actions.map((node) => text(node))).toEqual(['set up your app']);
    const link = actions[0] as HTMLAnchorElement;
    expect(new URL(link.href).searchParams.get('view')).toBe('setup');
    link.click();
    await settle();
    expect(params().get('view')).toBe('setup');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(true);
  });

  it('never sends a person to setup when the destination is explicit, an invitation is waiting or the person is a member', async () => {
    let harness = await bootConsole('?ui=console&view=insights', createFixture({ projects: [] }));
    expect(params().get('view')).toBe('insights');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
    expect(harness.root.getElementById('onboarding')).toBeNull();
    expect(harness.root.querySelector('.cx-screen')!.textContent).toContain('Create your first app');
    harness = await bootConsole('?ui=console&view=inbox&id=r1', createFixture({ projects: [] }), { screens: { inbox: stub('›inbox') } });
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
    const invitation = createFixture({ projects: [], responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } } });
    harness = await bootConsole('?ui=console', invitation, { session: { testosaurus_invite_token: 'tok' } });
    expect(params().get('view')).toBe('invite');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
    harness = await bootConsole('?ui=console', createFixture({ projects: [], access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'owner@example.com' } }));
    expect(params().get('view')).toBe('inbox');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
    expect(harness.root.getElementById('onboarding')).toBeNull();
    expect(harness.root.querySelector('.cx-screen')!.textContent).toContain('owner@example.com has not created an app in this workspace');
    expect(harness.root.querySelector('.cx-screen a[href*="view=setup"]')).toBeNull();
  });

  it('sends a member who opens the setup address to the inbox', async () => {
    const harness = await bootConsole('?ui=console&view=setup', createFixture({ projects: [], access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'owner@example.com' } }), { screens: { setup: { needsProject: false, mount: (ctx) => { ctx.screen.append(heading('›set up')); } } } });
    expect(params().get('view')).toBe('inbox');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
    expect(harness.root.querySelector('.cx-screen')!.textContent).not.toContain('›set up');
  });

  it('does not send a person with an app to setup', async () => {
    const harness = await bootConsole('?ui=console');
    expect(params().get('view')).toBe('inbox');
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('data-takeover')).toBe(false);
  });
});

describe('console shell: first run and invitations', () => {
  it('creates the first app from the app picker and lands on its installation', async () => {
    const harness = await bootConsole('?ui=console&view=insights', createFixture({ projects: [] }));
    expect(Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).some((node) => text(node) === 'create app')).toBe(false);
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-new-project').click();
    expect(text(harness.root.querySelector('[role="dialog"][aria-modal="true"] h2'))).toBe('Create an app');
    (byId(harness, 'new-app-name') as unknown as HTMLInputElement).value = 'First app';
    harness.root.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('install');
    expect(params().get('project')).toBe('p1');
    expect(text(harness.root.querySelector('.cx-app-slug'))).toBe('first-app');
    expect(harness.root.querySelector('.cx-screen')!.textContent).not.toContain('Create your first app');
  });

  it('joins a workspace and lands on its inbox with the new apps and role', async () => {
    const fixture = createFixture({ responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } } });
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    expect(params().get('view')).toBe('invite');
    fixture.access = { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'owner@example.com' };
    fixture.projects = [{ ...PROJECT, id: 'p9', name: 'Shared App', created_at: '2026-03-01T00:00:00Z' }];
    const accessBefore = requestsTo(harness, '/api/account/access').length;
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Join the workspace')!.click();
    await settle();
    expect(requestsTo(harness, '/api/members/accept', 'POST')).toHaveLength(1);
    expect(requestsTo(harness, '/api/account/access').length).toBeGreaterThan(accessBefore);
    expect(params().get('view')).toBe('inbox');
    expect(params().get('project')).toBe('p9');
    expect(sessionStorage.getItem('testosaurus_invite_token')).toBeNull();
    expect(text(harness.root.querySelector('.cx-app-slug'))).toBe('shared-app');
    harness.root.getElementById('project-picker')!.click();
    expect(harness.root.getElementById('picker-new-project')).toBeNull();
  });

  it('goes to the overview when the invitation is declined', async () => {
    const fixture = createFixture({ responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } } });
    const harness = await bootConsole('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Not now')!.click();
    await settle();
    expect(params().get('view')).toBe('overview');
    expect(sessionStorage.getItem('testosaurus_invite_token')).toBeNull();
  });
});


describe('ending the shell while a lazy chunk is pending', () => {
  const operator = { access: null, operator: true, emailVerified: true, referralsEnabled: true, workspaceRole: 'owner', ownerEmail: null } as never;

  it('18. opens no fix sheet and no toast when the shell ends while the fix panel loads, and lets a later click load again', async () => {
    const harness = await mountDirect('?view=overview&project=p1');
    const { seams } = await import('./lazy-seams');
    const more = await import('./console-issue-more');
    let release: (value: unknown) => void = () => undefined;
    const coding = vi.fn(() => document.createElement('section'));
    const spy = vi.spyOn(seams, 'codingRuns').mockImplementation(() => new Promise((resolve) => (release = resolve)) as never);
    const host = fakeHost();
    const submission = submissionOf({ id: 'r1', issue: issueOf() });
    const menu = more.moreMenuItems({ ref: refOf(), data: { submission, detail: detailOf([occurrence('r1')]) }, trackers: { github: false, linear: false }, codingWorkflow: true, roles: [], guidance: null, analysisRunning: false, signal: new AbortController().signal }, host, fakeActions());
    const run = menu.find((entry) => entry.id === 'run-fix')!.run!;
    run();
    harness.controller.abort();
    release({ buildCodingPanel: coding });
    await settle();
    expect(harness.root.querySelector('.cx-sheet-overlay')).toBeNull();
    expect(coding).not.toHaveBeenCalled();
    expect(host.toasts).toEqual([]);
    run();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('18a. lets a click after the view changes load again although the first load never settles', async () => {
    await mountDirect('?view=overview&project=p1');
    const { seams } = await import('./lazy-seams');
    const more = await import('./console-issue-more');
    const state = await import('./state');
    const spy = vi.spyOn(seams, 'codingRuns').mockImplementation(() => new Promise(() => undefined) as never);
    const submission = submissionOf({ id: 'r1', issue: issueOf() });
    const menu = more.moreMenuItems({ ref: refOf(), data: { submission, detail: detailOf([occurrence('r1')]) }, trackers: { github: false, linear: false }, codingWorkflow: true, roles: [], guidance: null, analysisRunning: false, signal: new AbortController().signal }, fakeHost(), fakeActions());
    const run = menu.find((entry) => entry.id === 'run-fix')!.run!;
    run();
    run();
    expect(spy).toHaveBeenCalledTimes(1);
    state.nextViewGen();
    run();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it.each([
    { view: 'invite', seam: 'invite', mount: 'mountInvite' },
    { view: 'beta', seam: 'beta', mount: 'mountBeta' },
    { view: 'referrals', seam: 'referrals', mount: 'mountReferrals' }
  ] as const)('19. mounts nothing in the $view page when the shell ends while its chunk loads', async ({ view, seam, mount }) => {
    let release: (value: unknown) => void = () => undefined;
    const mounted = vi.fn();
    const harness = await mountDirect(`?view=${view}`, createFixture({ access: operator }), {
      prepare: async () => {
        const { seams } = await import('./lazy-seams');
        vi.spyOn(seams, seam).mockResolvedValueOnce({ [mount]: mounted } as never).mockImplementation(() => new Promise((resolve) => (release = resolve)) as never);
      }
    });
    harness.controller.abort();
    release({ [mount]: mounted });
    await settle();
    expect(mounted).not.toHaveBeenCalled();
  });
});
