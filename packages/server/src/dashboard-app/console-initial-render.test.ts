// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootConsole, createFixture, press, settle, shutdown } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  await shutdown();
});

describe('console shell: the first render leaves layers the user opened while the apps loaded', () => {
  it('keeps the account menu open', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ hold: ['/api/projects'] }));
    const trigger = harness.root.getElementById('account-trigger') as HTMLButtonElement;
    trigger.click();
    const menu = harness.root.getElementById('account-menu') as HTMLElement;
    expect(menu.hidden).toBe(false);
    harness.fixture.hold = [];
    for (const held of harness.fixture.held.splice(0)) held.release();
    await settle();
    expect(harness.root.querySelector('.cx-screen')).not.toBeNull();
    expect(menu.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the keyboard shortcuts sheet open', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ hold: ['/api/projects'] }));
    press(window, '?');
    await settle(1);
    expect(harness.root.querySelector('#shortcut-sheet, [aria-label="Keyboard shortcuts"], .cx-sheet-overlay')).not.toBeNull();
    harness.fixture.hold = [];
    for (const held of harness.fixture.held.splice(0)) held.release();
    await settle();
    expect(harness.root.querySelector('.cx-screen')).not.toBeNull();
    expect(harness.root.querySelectorAll('.cx-sheet-overlay').length).toBe(1);
  });

  it('closes the app switcher, whose items come from the apps that just loaded', async () => {
    const harness = await bootConsole('?ui=console', createFixture({ hold: ['/api/projects'] }));
    const picker = harness.root.getElementById('project-picker') as HTMLButtonElement;
    picker.click();
    expect(picker.getAttribute('aria-expanded')).toBe('true');
    harness.fixture.hold = [];
    for (const held of harness.fixture.held.splice(0)) held.release();
    await settle();
    expect(picker.getAttribute('aria-expanded')).toBe('false');
    expect((harness.root.getElementById('project-picker-menu') as HTMLElement).hidden).toBe(true);
  });

  it('still closes every layer on later renders', async () => {
    const harness = await bootConsole('?ui=console', createFixture());
    (harness.root.getElementById('account-trigger') as HTMLButtonElement).click();
    expect((harness.root.getElementById('account-menu') as HTMLElement).hidden).toBe(false);
    (harness.root.querySelector('.cx-views a:nth-child(2)') as HTMLAnchorElement).click();
    await settle();
    expect((harness.root.getElementById('account-menu') as HTMLElement).hidden).toBe(true);
  });
});
