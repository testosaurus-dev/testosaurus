// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootConsole, createFixture, issue, narrowViewport, press, settle, shutdown, text } from './console-test-kit';
import type { Harness } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  narrowViewport(false);
  await shutdown();
});

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

async function bootNarrow(search = '?ui=console', fixture = createFixture({ issues: [issue('r1'), issue('r2')], openIssues: 2 })): Promise<Harness> {
  return bootConsole(search, fixture, { prepare: () => narrowViewport(true) });
}

function statusButton(harness: Harness): HTMLButtonElement {
  return harness.root.querySelector<HTMLButtonElement>('header .cx-status-button')!;
}

describe('console shell on a phone: top bar and tab bar', () => {
  it('keeps the five top bar items and a tab bar with four links', async () => {
    const harness = await bootNarrow();
    const header = harness.root.querySelector('header.cx-topbar')!;
    expect(header.querySelector('a.cx-wordmark')!.getAttribute('aria-label')).toBe('Testosaurus, go to inbox');
    expect(header.querySelector('.cx-mark-t')!.textContent).toBe('t.');
    expect(header.querySelector('#project-picker')).not.toBeNull();
    expect(header.querySelector('.cx-status-button')).not.toBeNull();
    expect(header.querySelector('#mobile-search')!.getAttribute('aria-label')).toBe('Search and commands');
    expect(header.querySelector('#account-trigger')).not.toBeNull();
    const tabbar = harness.root.querySelector('nav.cx-tabbar')!;
    expect(tabbar.getAttribute('aria-label')).toBe('This app');
    const links = Array.from(tabbar.querySelectorAll<HTMLAnchorElement>('a'));
    expect(links.map((node) => text(node.querySelector('.ui-tab-label')))).toEqual(['inbox', 'insights', 'overview', 'settings']);
    expect(links.map((node) => node.getAttribute('aria-current'))).toEqual(['page', null, null, null]);
    expect(links[0].getAttribute('aria-label')).toBe('inbox, 2 open');
    expect(links.every((node) => node.hasAttribute('data-cx-nav'))).toBe(true);
  });

  it('moves the current tab and the title with navigation', async () => {
    const harness = await bootNarrow();
    const links = (): HTMLAnchorElement[] => Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('nav.cx-tabbar a'));
    links()[2].click();
    await settle();
    expect(params().get('view')).toBe('overview');
    expect(links().map((node) => node.getAttribute('aria-current'))).toEqual([null, null, 'page', null]);
    expect(document.title).toBe('Overview · Demo · Testosaurus');
    links()[3].click();
    await settle();
    expect(document.title).toBe('Settings · Testosaurus');
    expect(links().map((node) => node.getAttribute('aria-current'))).toEqual([null, null, null, 'page']);
  });

  it('puts no status footer on the page for a phone to scroll past', async () => {
    const harness = await bootNarrow();
    expect(harness.root.querySelector('footer[aria-label="Status"]')).not.toBeNull();
    expect(harness.root.querySelector('.cx-status-slot')).toBeNull();
  });
});

describe('console shell on a phone: status button and sheet', () => {
  it('names the status in the button', async () => {
    const used = new Date(Date.now() - 120_000).toISOString();
    const fixture = createFixture({ issues: [issue('r1')], openIssues: 1, keys: [{ id: 'k1', name: 'claude-code', prefix: 'tk_', createdAt: used, lastUsedAt: used, revokedAt: null }] });
    const harness = await bootNarrow('?ui=console', fixture);
    const label = statusButton(harness).getAttribute('aria-label')!;
    expect(label.startsWith('Status: ')).toBe(true);
    expect(label).toBe('Status: live, claude-code active 2 min ago, 2 of 100 reports');
    expect(statusButton(harness).getAttribute('data-state')).toBe('live');
    expect(statusButton(harness).getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('opens a dialog named Status with the rows of the status bar', async () => {
    const harness = await bootNarrow();
    statusButton(harness).click();
    const sheet = harness.root.getElementById('status-sheet')!;
    expect(sheet.getAttribute('role')).toBe('dialog');
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    expect(sheet.getAttribute('data-variant')).toBe('bottom');
    expect(text(sheet.querySelector('h2'))).toBe('Status');
    const rows = Array.from(sheet.querySelectorAll('.cx-status-rows > li'));
    expect(rows).toHaveLength(4);
    expect(text(rows[0])).toContain('live');
    expect(text(rows[0])).toContain('Checks for new reports every 30 seconds while this tab is open.');
    expect(text(rows[1])).toBe('○no agent · connect');
    expect(text(rows[2])).toContain('free · 2/100 reports this month');
    expect(text(rows[3])).toBe('1 of 10 apps · switch app');
    expect(harness.root.activeElement).not.toBeNull();
  });

  it('closes with escape and returns focus to the button', async () => {
    const harness = await bootNarrow();
    const button = statusButton(harness);
    button.click();
    const sheet = harness.root.getElementById('status-sheet')!;
    const escape = press(sheet, 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(harness.root.getElementById('status-sheet')).toBeNull();
    expect(harness.root.activeElement).toBe(button);
  });

  it('navigates in the app from a row and closes the sheet', async () => {
    const harness = await bootNarrow();
    statusButton(harness).click();
    const rows = Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('#status-sheet .cx-status-rows a'));
    expect(rows).toHaveLength(2);
    expect(new URL(rows[0].href).searchParams.get('section')).toBe('agent');
    expect(new URL(rows[1].href).searchParams.get('section')).toBe('billing');
    const before = window.history.length;
    rows[1].click();
    await settle();
    expect(harness.root.getElementById('status-sheet')).toBeNull();
    expect(params().get('section')).toBe('billing');
    expect(window.history.length).toBe(before + 1);
  });

  it('opens the app switcher from the apps row and returns focus to the status button on escape', async () => {
    const harness = await bootNarrow();
    statusButton(harness).click();
    const apps = harness.root.querySelector<HTMLButtonElement>('#status-sheet .cx-status-rows button')!;
    apps.click();
    expect(harness.root.getElementById('status-sheet')).toBeNull();
    const menu = harness.root.getElementById('project-picker-menu')!;
    expect(menu.hidden).toBe(false);
    expect(harness.root.getElementById('project-picker')!.getAttribute('aria-expanded')).toBe('true');
    expect(menu.contains(harness.root.activeElement)).toBe(true);
    press(harness.root.activeElement!, 'Escape');
    expect(menu.hidden).toBe(true);
    expect(harness.root.activeElement).toBe(statusButton(harness));
  });

  it('shows an offline status in the button label when the usage request fails', async () => {
    const harness = await bootNarrow('?ui=console', createFixture({ failPaths: ['/api/console/status'] }));
    const { STATUS_RETRY_PAUSE_MS } = await import('./console-status');
    await new Promise((resolve) => setTimeout(resolve, STATUS_RETRY_PAUSE_MS + 100));
    await settle();
    expect(statusButton(harness).getAttribute('aria-label')).toBe('Status: offline, retrying in 20 s');
    expect(statusButton(harness).getAttribute('data-state')).toBe('offline');
    statusButton(harness).click();
    expect(text(harness.root.querySelector('#status-sheet .cx-status-rows li'))).toContain('offline · retrying in 20 s');
  });
});

describe('console shell on a phone: search', () => {
  it('opens the palette from the search button and returns focus to it', async () => {
    const harness = await bootNarrow();
    const button = harness.root.getElementById('mobile-search')!;
    button.click();
    const dialog = harness.root.getElementById('search-palette')!;
    expect(dialog.getAttribute('aria-label')).toBe('Search and commands');
    expect(harness.root.activeElement).toBe(harness.root.getElementById('search-palette-input'));
    press(dialog, 'Escape');
    expect(harness.root.getElementById('search-palette')).toBeNull();
    expect(harness.root.activeElement).toBe(button);
  });

  it('opens the palette from the keyboard with the search button as its opener', async () => {
    const harness = await bootNarrow();
    press(window, 'k', { ctrlKey: true });
    const dialog = harness.root.getElementById('search-palette')!;
    press(dialog, 'Escape');
    expect(harness.root.activeElement).toBe(harness.root.getElementById('mobile-search'));
  });

  it('runs the keyboard shortcuts action from the palette', async () => {
    const harness = await bootNarrow('?ui=console', createFixture(), );
    harness.root.getElementById('mobile-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'keys';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    const option = Array.from(harness.root.querySelectorAll<HTMLElement>('#search-palette [role="option"]')).find((node) => text(node).includes('keyboard shortcuts'))!;
    option.click();
    expect(text(harness.root.getElementById('shortcut-sheet')!.querySelector('h2'))).toBe('Keyboard shortcuts');
  });
});
