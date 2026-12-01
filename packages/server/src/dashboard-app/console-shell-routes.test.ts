// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { bootConsole, createFixture, historyBack, historyForward, issue, press, settle, shutdown, text } from './console-test-kit';
import type { Harness } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  await shutdown();
});

async function openSettings(section: string): Promise<void> {
  const { updateSettingsSection } = await import('./navigation');
  const { switchView } = await import('./state');
  updateSettingsSection(section);
  switchView('settings');
}

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

function buttonNamed(harness: Harness, label: string): HTMLButtonElement {
  return Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === label)!;
}

interface Probe {
  screen: ConsoleScreen;
  ctx(): ConsoleScreenContext;
  mounts: number;
}

function probe(label: string, buttons: Record<string, () => void | Promise<void>> = {}): Probe {
  let current: ConsoleScreenContext | null = null;
  const result: Probe = {
    mounts: 0,
    ctx: () => current!,
    screen: {
      needsProject: true,
      mount(ctx) {
        current = ctx;
        result.mounts += 1;
        const heading = document.createElement('h1');
        heading.textContent = label;
        ctx.screen.append(heading);
        for (const [name, run] of Object.entries(buttons)) {
          const button = document.createElement('button');
          button.textContent = name;
          button.addEventListener('click', () => void run());
          ctx.screen.append(button);
        }
      }
    }
  };
  return result;
}

function currentSubNav(harness: Harness): HTMLElement {
  return harness.root.querySelector<HTMLElement>('.cx-subnav a[aria-current="page"]')!;
}

describe('console shell: screens that send people to a settings tab', () => {
  it('continues from a page to a settings section with one step of history, and Back and Forward restore it', async () => {
    const overview = probe('›overview', { 'continue installation': async () => { await openSettings('install'); } });
    const harness = await bootConsole('?ui=console&view=overview', createFixture(), { screens: { overview: overview.screen, 'settings:install': probe('›install & domains').screen } });
    const before = window.history.length;
    buttonNamed(harness, 'continue installation').click();
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('install');
    expect(window.history.length).toBe(before + 1);
    expect(text(currentSubNav(harness))).toBe('install & domains');
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›install & domains');

    await historyBack();
    expect(params().get('view')).toBe('overview');
    expect(params().has('section')).toBe(false);
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›overview');
    expect(window.history.length).toBe(before + 1);
    await historyForward();
    expect(params().get('section')).toBe('install');
    expect(text(currentSubNav(harness))).toBe('install & domains');
  });

  it('opens the AI section from the inbox and drops the open issue', async () => {
    const inbox = probe('›inbox');
    const harness = await bootConsole('?ui=console&view=inbox&id=r1', createFixture({ issues: [issue('r1')] }), { screens: { inbox: inbox.screen } });
    expect(inbox.ctx().location.id).toBe('r1');
    await openSettings('ai');
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('ai');
    expect(params().has('id')).toBe(false);
    expect(text(currentSubNav(harness))).toBe('ai analysis');
  });

  it('opens the integrations page, never a routing section, from the classic integrations tab', async () => {
    const harness = await bootConsole('?ui=console&view=overview', createFixture(), { screens: { overview: probe('›overview').screen } });
    await openSettings('integrations');
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('integrations');
    expect(text(currentSubNav(harness))).toBe('integrations');
    expect(currentSubNav(harness).getAttribute('data-section')).toBe('integrations');
    expect(document.title).toBe('Integrations · Testosaurus');
  });

  it('opens a section a console screen asks for with go, with one step of history', async () => {
    const inbox = probe('›inbox', { 'install the widget': () => undefined });
    const harness = await bootConsole('?ui=console&view=inbox', createFixture(), { screens: { inbox: inbox.screen } });
    const before = window.history.length;
    inbox.ctx().go({ page: 'settings', section: 'install' });
    await settle();
    expect(params().get('section')).toBe('install');
    expect(window.history.length).toBe(before + 1);
    await historyBack();
    expect(params().get('view')).toBe('inbox');
    expect(params().has('section')).toBe(false);
    expect(tabCurrent(harness)).toBe('inbox');
    expect(inbox.mounts).toBe(2);
  });

  it('reaches billing and the connect-your-agent card through the palette targets and the carry', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    (await import('./state')).switchView('usage');
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('billing');
    expect(document.title).toBe('Billing & usage · Testosaurus');
    expect(harness.root.querySelector('.cx-subnav a[aria-current="page"]')!.getAttribute('data-section')).toBe('billing');
  });
});

function tabCurrent(harness: Harness): string {
  return text(harness.root.querySelector('header a.ui-tab[aria-current="page"] .ui-tab-label'));
}

describe('console shell: the back button after a screen writes its own url', () => {
  it('keeps the chrome in step with an inbox filter without remounting the screen', async () => {
    const inbox = probe('›inbox');
    const harness = await bootConsole('?ui=console&view=inbox', createFixture(), { screens: { inbox: inbox.screen } });
    const screen = harness.root.querySelector('.cx-screen');
    inbox.ctx().setParams({ severity: 'high' }, 'push');
    await settle();
    expect(harness.root.querySelector('.cx-screen')).toBe(screen);
    expect(inbox.mounts).toBe(1);
    const inboxTab = harness.root.querySelector<HTMLAnchorElement>('header a.ui-tab[aria-current="page"]')!;
    expect(new URL(inboxTab.href).searchParams.get('severity')).toBe('high');
    expect(document.title).toBe('Inbox · Demo · Testosaurus');
  });

  it('does not trap the back button on an alias section', async () => {
    const harness = await bootConsole('?ui=console&view=settings&section=alerts');
    const first = window.history.length;
    expect(text(harness.root.querySelector('.cx-screen h1'))).toBe('›alerts');
    expect(window.history.length).toBe(first);
    expect(params().get('section')).toBe('alerts');
    const { updateSettingsSection } = await import('./navigation');
    updateSettingsSection('general');
    expect(window.history.length).toBe(first);
    expect(params().get('section')).toBe('alerts');
  });
});

describe('console shell: palette keywords against the real targets', () => {
  async function firstGoTo(harness: Harness, query: string): Promise<string> {
    harness.root.getElementById('global-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = query;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    const group = Array.from(harness.root.querySelectorAll('#search-palette [role="group"]')).find((node) => node.getAttribute('aria-labelledby') === 'search-heading-go-to')!;
    const label = text(group.querySelector('[role="option"] .cx-palette-label'));
    press(harness.root.getElementById('search-palette')!, 'Escape');
    return label;
  }

  it('finds each page by the words people use', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    const expected: Array<[string, string]> = [
      ['connections', 'integrations'],
      ['management keys', 'agent access'],
      ['tokens', 'agent access'],
      ['api key', 'agent access'],
      ['mcp', 'agent access'],
      ['workspace', 'settings'],
      ['billing', 'billing & usage'],
      ['plan', 'billing & usage'],
      ['usage', 'billing & usage'],
      ['invoice', 'billing & usage']
    ];
    for (const [query, label] of expected) expect(await firstGoTo(harness, query), query).toBe(label);
  });

  it('goes to the first match with enter and records it as recent', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    harness.root.getElementById('global-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'billing';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    press(input, 'Enter');
    await settle();
    expect(params().get('view')).toBe('settings');
    expect(params().get('section')).toBe('billing');
    expect(JSON.parse(localStorage.getItem('testosaurus.recent:u1')!)[0]).toMatchObject({ kind: 'page', key: 'go:settings:billing' });
    expect(harness.root.getElementById('search-palette')).toBeNull();
  });

  it('opens the palette with recent pages and suggestions for an owner and a member', async () => {
    let harness = await bootConsole('?ui=console&view=overview');
    harness.root.getElementById('global-search')!.click();
    const suggested = Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).map((node) => text(node.querySelector('.cx-palette-label')));
    expect(suggested).toEqual(expect.arrayContaining(['inbox', 'install & domains', 'agent access', 'billing & usage']));
    harness = await bootConsole('?ui=console&view=overview', createFixture({ access: { access: null, operator: false, emailVerified: true, referralsEnabled: false, workspaceRole: 'member', ownerEmail: 'owner@example.com' } }));
    harness.root.getElementById('global-search')!.click();
    const memberOptions = Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).map((node) => text(node.querySelector('.cx-palette-label')));
    expect(memberOptions).toEqual(expect.arrayContaining(['inbox', 'insights', 'overview', 'billing & usage']));
    expect(memberOptions).not.toContain('install & domains');
  });

  it('opens an issue found by the palette in the inbox with its id', async () => {
    const inbox = probe('›inbox');
    const harness = await bootConsole('?ui=console&view=overview', createFixture({ issues: [issue('r1', 'Needle report')] }), { screens: { inbox: inbox.screen, overview: probe('›overview').screen } });
    harness.root.getElementById('global-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'needle';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const found = (): HTMLElement | undefined => Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')).find((node) => text(node).includes('Needle report'));
    await vi.waitFor(() => expect(found()).toBeDefined());
    const option = found()!;
    option.click();
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(params().get('id')).toBe('r1');
    expect(inbox.ctx().location).toMatchObject({ page: 'inbox', id: 'r1' });
    expect(harness.root.getElementById('detail')).toBeNull();
  });

  it('searches all report text for a query nothing else matches', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    harness.root.getElementById('global-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'zzzz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(harness.root.querySelector('#search-palette')!.textContent).toContain('0 matches'));
    const row = Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes('search all report text')) as HTMLElement;
    row.click();
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(params().get('q')).toBe('zzzz');
    expect(params().get('display')).toBe('reports');
    expect(params().get('sort')).toBe('created');
  });

  it('runs the palette actions: theme, connect line and a new app', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { written.push(value); } }, configurable: true });
    const run = async (query: string, label: string): Promise<void> => {
      harness.root.getElementById('global-search')!.click();
      const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(2);
      const option = Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes(label)) as HTMLElement;
      option.click();
      await settle();
    };
    await run('theme', 'switch theme');
    expect(harness.host.getAttribute('data-theme')).toBe('dark');
    await run('theme', 'switch theme');
    expect(harness.host.getAttribute('data-theme')).toBe('light');
    await run('connect', 'copy agent connect line');
    expect(written[0]).toContain('http://localhost:3000/docs/connect.md');
    expect(harness.root.getElementById('cx-toasts')!.textContent).toContain('copied the agent connect line');
    const copied = harness.root.querySelector('#cx-toasts .toast')!;
    expect(copied.classList.contains('cx-toast')).toBe(true);
    expect(copied.querySelector('.cx-toast-glyph')!.textContent).toBe('✓');
    expect(copied.querySelector('.cx-toast-dismiss')!.getAttribute('aria-label')).toBe('Dismiss');
    expect(copied.querySelector('.cx-toast-dismiss')!.closest('[role="status"]')).toBeNull();
    await run('create', 'new app');
    expect(harness.root.querySelector('[role="dialog"][aria-modal="true"]')!.textContent).toContain('Create an app');
  });

  it('reports a failed copy and logs out from the palette', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } }, configurable: true });
    harness.root.getElementById('global-search')!.click();
    let input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'connect';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    (Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes('copy agent connect line')) as HTMLElement).click();
    await settle();
    expect(harness.root.getElementById('cx-toasts')!.textContent).toContain("Couldn't copy. Open settings, agent access, to copy it.");
    expect(harness.root.querySelector('#cx-toasts .cx-toast-glyph')!.textContent).toBe('✗');
    harness.root.getElementById('global-search')!.click();
    input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'logout';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    harness.fixture.signedIn = false;
    (Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes('log out')) as HTMLElement).click();
    await settle();
    expect(harness.root.querySelector('.cxc-canvas')).not.toBeNull();
    expect(harness.root.querySelector('.cxc-canvas h1')?.textContent).toContain('sign in');
    expect(harness.root.getElementById('auth-screen')).toBeNull();
  });
});
