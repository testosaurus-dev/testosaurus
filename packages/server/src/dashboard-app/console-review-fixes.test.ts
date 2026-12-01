// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROJECT, bootConsole, controllableViewport, createFixture, mountDirect, narrowViewport, press, settle, shutdown, text } from './console-test-kit';
import type { Harness } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  narrowViewport(false);
  await shutdown();
});

function params(): URLSearchParams {
  return new URL(window.location.href).searchParams;
}

function byId<T extends HTMLElement = HTMLElement>(harness: Harness, id: string): T {
  return harness.root.getElementById(id) as T;
}

function recentIssue(id: string, title: string, projectId: string | null): Record<string, unknown> {
  return { kind: 'issue', id, projectId, title, severity: 'high' };
}

function openPalette(harness: Harness): HTMLElement {
  byId(harness, 'global-search').click();
  return byId(harness, 'search-palette');
}

describe('console palette: recent issues belong to one person', () => {
  it('does not show another account the issues the previous account opened in this browser, and leaves a shared key alone', async () => {
    const harness = await bootConsole('?ui=console&view=overview', createFixture({ userId: 'u2', email: 'second@example.com' }), {
      storage: {
        'testosaurus.recent:u1': JSON.stringify([recentIssue('r1', 'First account private title', 'p1')]),
        'testosaurus.recent': JSON.stringify([recentIssue('r2', 'Shared key title', 'p1')])
      }
    });
    const palette = openPalette(harness);
    expect(palette.textContent).not.toContain('First account private title');
    expect(palette.textContent).not.toContain('Shared key title');
    expect(localStorage.getItem('testosaurus.recent')).not.toBeNull();
    expect(localStorage.getItem('testosaurus.recent:u1')).not.toBeNull();
  });

  it('shows the issues the same account opened, except those of apps it no longer has', async () => {
    const harness = await bootConsole('?ui=console&view=overview', createFixture(), {
      storage: {
        'testosaurus.recent:u1': JSON.stringify([recentIssue('r1', 'Visible title', 'p1'), recentIssue('r2', 'Gone app title', 'p-deleted')])
      }
    });
    const palette = openPalette(harness);
    expect(palette.textContent).toContain('Visible title');
    expect(palette.textContent).not.toContain('Gone app title');
  });

  it('records the pages a person visits under their own key', async () => {
    await bootConsole('?ui=console&view=insights', createFixture({ userId: 'u7' }));
    const stored = JSON.parse(localStorage.getItem('testosaurus.recent:u7') ?? '[]') as Array<Record<string, string>>;
    expect(stored[0]).toMatchObject({ kind: 'page', key: 'go:insights' });
  });
});

describe('console routing: unknown views and stale apps', () => {
  it('keeps the active app when the view is unknown and the address names no app', async () => {
    const harness = await bootConsole('?ui=console&view=reportz');
    expect(params().get('view')).toBe('reportz');
    expect(params().get('project')).toBe('p1');
    expect(localStorage.getItem('testosaurus.activeProject')).toBe('p1');
    expect(text(harness.root.querySelector('.cx-app-slug'))).toBe('demo');
    const link = Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('.cx-screen a')).find((node) => text(node) === 'go to the inbox')!;
    link.click();
    await settle();
    expect(params().get('view')).toBe('inbox');
    expect(params().get('project')).toBe('p1');
    expect(harness.root.querySelector('.cx-screen')!.textContent).not.toContain('Create your first app');
  });

  it('writes the resolved app into the address when going back to an app that is gone', async () => {
    const harness = await bootConsole('?ui=console&view=inbox&project=p1');
    window.history.pushState({}, '', '/dashboard/?ui=console&view=overview&project=p-deleted');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    expect(params().get('view')).toBe('overview');
    expect(params().get('project')).toBe('p1');
    const tabs = Array.from(harness.root.querySelectorAll<HTMLAnchorElement>('header nav[aria-label="This app"] a'));
    expect(tabs).toHaveLength(4);
    for (const tab of tabs) expect(new URL(tab.href).searchParams.get('project')).toBe('p1');
  });
});

describe('console layout: the width can change while the page is open', () => {
  it('adds the back link to a settings section when the window narrows and removes it when it widens', async () => {
    let viewport = controllableViewport(1200);
    const harness = await bootConsole('?ui=console&view=settings&section=general', createFixture(), { prepare: () => { viewport = controllableViewport(1200); } });
    expect(harness.root.querySelector('.cx-back')).toBeNull();
    viewport.set(500);
    await settle();
    expect(harness.root.querySelector('.cx-back')).not.toBeNull();
    viewport.set(1200);
    await settle();
    expect(harness.root.querySelector('.cx-back')).toBeNull();
  });

  it('swaps the settings list for the general screen when a phone turns into a wide window', async () => {
    let viewport = controllableViewport(500);
    const harness = await bootConsole('?ui=console&view=settings', createFixture(), { prepare: () => { viewport = controllableViewport(500); } });
    expect(harness.root.querySelector('.cx-settings.is-root')).not.toBeNull();
    viewport.set(1200);
    await settle();
    expect(harness.root.querySelector('.cx-settings.is-root')).toBeNull();
    expect(harness.root.querySelector('.cx-settings .cx-screen')!.textContent).not.toBe('');
    viewport.set(500);
    await settle();
    expect(harness.root.querySelector('.cx-settings.is-root')).not.toBeNull();
  });

  it('leaves a page without a console screen alone when the width crosses 640px', async () => {
    let viewport = controllableViewport(1200);
    const harness = await bootConsole('?ui=console&view=referrals', createFixture(), { prepare: () => { viewport = controllableViewport(1200); } });
    const screen = harness.root.querySelector('.cx-screen');
    viewport.set(500);
    await settle();
    expect(harness.root.querySelector('.cx-screen')).toBe(screen);
  });

  it('turns the search trigger into an icon below 1100px', async () => {
    let viewport = controllableViewport(1300);
    const harness = await bootConsole('?ui=console', createFixture(), { prepare: () => { viewport = controllableViewport(1300); } });
    const trigger = byId(harness, 'global-search');
    expect(trigger.classList.contains('is-icon')).toBe(false);
    viewport.set(1000);
    expect(trigger.classList.contains('is-icon')).toBe(true);
    viewport.set(1300);
    expect(trigger.classList.contains('is-icon')).toBe(false);
  });

  it('starts as an icon in a narrow window', async () => {
    const harness = await bootConsole('?ui=console', createFixture(), { prepare: () => { controllableViewport(900); } });
    expect(byId(harness, 'global-search').classList.contains('is-icon')).toBe(true);
  });
});

describe('console menus: focus', () => {
  it('closes the account popover when focus leaves it so the keys work again', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    const trigger = byId(harness, 'account-trigger');
    trigger.click();
    const popover = byId(harness, 'account-menu');
    expect(popover.hidden).toBe(false);
    const last = byId(harness, 'account-logout');
    last.focus();
    const view = byId(harness, 'view');
    last.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: view }));
    view.focus();
    expect(popover.hidden).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    press(view, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
  });

  it('keeps the popover open while focus moves inside it', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    byId(harness, 'account-trigger').click();
    const first = byId(harness, 'account-security');
    first.focus();
    first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: byId(harness, 'account-logout') }));
    first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: null }));
    expect(byId(harness, 'account-menu').hidden).toBe(false);
  });

  it('returns focus to the status bar segment that opened the app switcher', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    const segment = harness.root.querySelector<HTMLButtonElement>('.status-apps')!;
    segment.focus();
    segment.click();
    const menu = byId(harness, 'project-picker-menu');
    expect(menu.hidden).toBe(false);
    press(harness.root.activeElement!, 'Escape');
    expect(menu.hidden).toBe(true);
    expect(harness.root.activeElement).toBe(segment);
  });

  it('returns focus to the top bar button when the switcher was opened from it', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    byId(harness, 'project-picker').click();
    press(harness.root.activeElement!, 'Escape');
    expect(harness.root.activeElement).toBe(byId(harness, 'project-picker'));
    const segment = harness.root.querySelector<HTMLButtonElement>('.status-apps')!;
    segment.click();
    byId(harness, 'project-picker-menu').querySelector<HTMLElement>('[role="menuitem"]')!.click();
    byId(harness, 'project-picker').click();
    press(harness.root.activeElement!, 'Escape');
    expect(harness.root.activeElement).toBe(byId(harness, 'project-picker'));
  });
});

describe('console create app dialog: focus return', () => {
  const cancel = (harness: Harness): void => {
    harness.root.querySelector<HTMLButtonElement>('.mdl-btn-secondary')!.click();
  };

  it('returns focus to the search trigger when the palette action opened it', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    openPalette(harness);
    const input = byId<HTMLInputElement>(harness, 'search-palette-input');
    input.value = 'new app';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    press(input, 'Enter');
    await settle();
    expect(text(harness.root.querySelector('[role="dialog"][aria-modal="true"] h2'))).toBe('Create an app');
    cancel(harness);
    await settle();
    expect(harness.root.activeElement).toBe(byId(harness, 'global-search'));
  });

  it('still returns focus to the app switcher button when the switcher opened it', async () => {
    const harness = await bootConsole('?ui=console&view=overview');
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-new-project').click();
    cancel(harness);
    await settle();
    expect(harness.root.activeElement).toBe(byId(harness, 'project-picker'));
  });
});

describe('console lifecycle: work that finishes after the console is gone', () => {
  it('does not add an app that finished creating after the console was released', async () => {
    const harness = await mountDirect('?ui=console&view=overview');
    byId(harness, 'project-picker').click();
    byId(harness, 'picker-new-project').click();
    (byId(harness, 'new-app-name') as unknown as HTMLInputElement).value = 'Late app';
    harness.fixture.hold.push('/api/projects');
    harness.root.querySelector<HTMLButtonElement>('.mdl-btn-primary')!.click();
    await settle();
    expect(harness.fixture.held).toHaveLength(1);
    harness.live = false;
    harness.controller.abort();
    harness.fixture.held[0].release();
    await settle();
    const state = await import('./state');
    expect(state.getProjectsCache().map((item) => item.id)).toEqual(['p1']);
    expect(state.getActiveProjectId()).toBe('p1');
  });

  it('keeps the invitation and the app list alone when the join finished after the console was released', async () => {
    const fixture = createFixture({ responses: { '/api/members/invite': { ownerEmail: 'owner@example.com', email: 'dev@example.com' } } });
    const harness = await mountDirect('?ui=console', fixture, { session: { testosaurus_invite_token: 'tok' } });
    expect(params().get('view')).toBe('invite');
    fixture.projects = [{ ...PROJECT, id: 'p9', name: 'Shared App', created_at: '2026-03-01T00:00:00Z' }];
    fixture.hold.push('/api/projects');
    Array.from(harness.root.querySelectorAll<HTMLButtonElement>('.cx-screen button')).find((node) => text(node) === 'Join the workspace')!.click();
    await settle();
    expect(fixture.held.filter((entry) => entry.match === '/api/projects')).toHaveLength(1);
    harness.live = false;
    harness.controller.abort();
    fixture.held[0].release();
    await settle();
    const state = await import('./state');
    expect(state.getProjectsCache().map((item) => item.id)).toEqual(['p1']);
    expect(state.getActiveProjectId()).toBe('p1');
  });
});
