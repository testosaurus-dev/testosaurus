// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { bootConsole, createFixture, press, settle, settleFake, shutdown, text } from './console-test-kit';
import type { Harness } from './console-test-kit';

afterEach(async () => {
  vi.useRealTimers();
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  await shutdown();
});

const LIVE = '[role="status"], [role="alert"], [aria-live]';

function region(harness: Harness, id: string): HTMLElement {
  return harness.root.getElementById(id)!;
}

async function runPaletteAction(harness: Harness, query: string, label: string): Promise<void> {
  harness.root.getElementById('global-search')!.click();
  const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
  input.value = query;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(2);
  (Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes(label)) as HTMLElement).click();
  await settle();
}

function allowCopy(): string[] {
  const written: string[] = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { written.push(value); } }, configurable: true });
  return written;
}

function denyCopy(): void {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } }, configurable: true });
}

function screenWith(use: (ctx: ConsoleScreenContext) => ReturnType<ConsoleScreen['mount']>): { screen: ConsoleScreen; ctxs: ConsoleScreenContext[] } {
  const ctxs: ConsoleScreenContext[] = [];
  return {
    ctxs,
    screen: {
      needsProject: false,
      mount(ctx) {
        ctxs.push(ctx);
        return use(ctx);
      }
    }
  };
}

describe('console toast regions at console start', () => {
  it('creates the visual stack and both announcement regions, empty, right after the shell', async () => {
    const harness = await bootConsole('?ui=console&view=overview&project=p1');
    const children = Array.from(harness.root.children).map((node) => node.id || node.tagName.toLowerCase());
    expect(children.slice(0, 4)).toEqual(['div', 'cx-toasts', 'cx-toast-status', 'cx-toast-alert']);
    expect(harness.root.children[0].classList.contains('cx-shell')).toBe(true);
    expect(region(harness, 'cx-toasts').children).toHaveLength(0);
    expect(region(harness, 'cx-toasts').closest(LIVE)).toBeNull();
    expect(region(harness, 'cx-toast-status').textContent).toBe('');
    expect(region(harness, 'cx-toast-status').getAttribute('role')).toBe('status');
    expect(region(harness, 'cx-toast-status').getAttribute('aria-live')).toBe('polite');
    expect(region(harness, 'cx-toast-status').getAttribute('aria-atomic')).toBe('true');
    expect(region(harness, 'cx-toast-alert').textContent).toBe('');
    expect(region(harness, 'cx-toast-alert').getAttribute('role')).toBe('alert');
    expect(harness.root.getElementById('toast-stack')).toBeNull();
  });

  it('removes all three when the console goes away', async () => {
    const harness = await bootConsole('?ui=console&view=overview&project=p1');
    await shutdown();
    expect(harness.root.getElementById('cx-toasts')).toBeNull();
    expect(harness.root.getElementById('cx-toast-status')).toBeNull();
    expect(harness.root.getElementById('cx-toast-alert')).toBeNull();
  });
});

describe('console toasts from the palette', () => {
  it('shows the copy confirmation in the visual stack and announces it through the status region, with no button inside a live region', async () => {
    const written = allowCopy();
    const harness = await bootConsole('?ui=console&view=overview&project=p1');
    await runPaletteAction(harness, 'connect', 'copy agent connect line');
    expect(written[0]).toContain('http://localhost:3000/docs/connect.md');
    const toast = harness.root.querySelector<HTMLElement>('#cx-toasts .toast')!;
    expect(toast.textContent).toContain('copied the agent connect line');
    expect(toast.closest(LIVE)).toBeNull();
    const dismiss = toast.querySelector<HTMLButtonElement>('.cx-toast-dismiss')!;
    expect(dismiss.closest(LIVE)).toBeNull();
    for (const button of Array.from(harness.root.querySelectorAll('#cx-toasts button'))) expect(button.closest(LIVE)).toBeNull();
    await vi.waitFor(() => expect(region(harness, 'cx-toast-status').textContent).toBe('copied the agent connect line'));
    expect(region(harness, 'cx-toast-alert').textContent).toBe('');
    expect(harness.root.querySelector('#toast-stack .toast')).toBeNull();
  });

  it('shows a failed copy as an error: alert region, own slot, and it stays until dismissed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    denyCopy();
    const harness = await bootConsole('?ui=console&view=overview&project=p1', createFixture(), { fake: true });
    harness.root.getElementById('global-search')!.click();
    const input = harness.root.getElementById('search-palette-input') as HTMLInputElement;
    input.value = 'connect';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settleFake();
    (Array.from(harness.root.querySelectorAll('#search-palette [role="option"]')).find((node) => text(node).includes('copy agent connect line')) as HTMLElement).click();
    await settleFake();
    const toast = harness.root.querySelector<HTMLElement>('#cx-toasts .toast')!;
    expect(toast.getAttribute('data-slot')).toBe('alert');
    expect(toast.querySelector('.cx-toast-glyph')!.textContent).toBe('✗');
    await vi.advanceTimersByTimeAsync(100);
    expect(region(harness, 'cx-toast-alert').textContent).toContain("Couldn't copy.");
    expect(region(harness, 'cx-toast-status').textContent).toBe('');
    await vi.advanceTimersByTimeAsync(300_000);
    expect(harness.root.querySelector('#cx-toasts .toast')).not.toBeNull();
    toast.querySelector<HTMLButtonElement>('.cx-toast-dismiss')!.click();
    expect(harness.root.querySelector('#cx-toasts .toast')).toBeNull();
  });

  it('shows the g-then hint as a toast with no tone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const harness = await bootConsole('?ui=console', createFixture(), { fake: true });
    press(window, 'g');
    await vi.advanceTimersByTimeAsync(1600);
    const toast = harness.root.querySelector('#cx-toasts .toast')!;
    expect(toast.textContent).toContain('g then i inbox · n insights · o overview · s settings');
    expect(toast.querySelector('.cx-toast-glyph')).toBeNull();
  });
});

describe('console toast keys', () => {
  it('lets Esc inside a toast dismiss it without reaching the screen, and the next Esc reaches the screen', async () => {
    const onEscape = vi.fn(() => true);
    const { screen } = screenWith((ctx) => {
      ctx.toast('Saved.', 'done');
      return { onEscape };
    });
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture(), { screens: { inbox: screen } });
    const dismiss = harness.root.querySelector<HTMLButtonElement>('#cx-toasts .cx-toast-dismiss')!;
    dismiss.focus();
    expect(harness.root.activeElement).toBe(dismiss);
    const first = press(dismiss, 'Escape');
    expect(first.defaultPrevented).toBe(true);
    expect(harness.root.querySelector('#cx-toasts .toast')).toBeNull();
    expect(onEscape).not.toHaveBeenCalled();
    press(window, 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('moves focus back to the main region when the toast that held it is dismissed with Esc', async () => {
    const { screen } = screenWith((ctx) => {
      ctx.toast('Saved.', 'done');
    });
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture(), { screens: { inbox: screen } });
    const dismiss = harness.root.querySelector<HTMLButtonElement>('#cx-toasts .cx-toast-dismiss')!;
    dismiss.focus();
    press(dismiss, 'Escape');
    expect(harness.root.activeElement).toBe(harness.root.getElementById('view'));
  });

  it('runs u only while the toast with the action is visible', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const run = vi.fn();
    const { screen, ctxs } = screenWith(() => undefined);
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture(), { screens: { inbox: screen }, fake: true });
    press(window, 'u');
    expect(run).not.toHaveBeenCalled();
    ctxs[0].toast('Resolved the issue.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run } });
    expect(harness.root.querySelector('#cx-toasts .cx-toast-action')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(harness.root.querySelector('#cx-toasts .toast')).toBeNull();
    press(window, 'u');
    expect(run).not.toHaveBeenCalled();
    ctxs[0].toast('Resolved again.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run } });
    const event = press(window, 'u');
    expect(event.defaultPrevented).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(harness.root.querySelector('#cx-toasts .toast')).toBeNull();
  });

  it('does not run u from a text field', async () => {
    const run = vi.fn();
    const { screen } = screenWith((ctx) => {
      ctx.toast('Resolved the issue.', 'done', { action: { label: 'undo', key: 'u', run } });
      const field = document.createElement('input');
      field.id = 'filter';
      ctx.screen.append(field);
    });
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture(), { screens: { inbox: screen } });
    const field = harness.root.getElementById('filter') as HTMLInputElement;
    field.focus();
    press(field, 'u');
    expect(run).not.toHaveBeenCalled();
    expect(harness.root.querySelector('#cx-toasts .toast')).not.toBeNull();
  });
});

describe('console toasts beside modals and sheets', () => {
  it('leaves both announcement regions without inert while a modal is open, so a toast raised behind it is still announced', async () => {
    const harness = await bootConsole('?ui=console&view=overview&project=p1');
    await runPaletteAction(harness, 'new app', 'new app');
    const dialog = harness.root.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('inert')).toBe(true);
    expect(region(harness, 'cx-toast-status').hasAttribute('inert')).toBe(false);
    expect(region(harness, 'cx-toast-alert').hasAttribute('inert')).toBe(false);
    expect(region(harness, 'cx-toasts').hasAttribute('inert')).toBe(false);
    expect(harness.root.getElementById('toast-stack')).toBeNull();
  });

  it('leaves both announcement regions without inert while the shortcut sheet is open', async () => {
    const harness = await bootConsole('?ui=console&view=overview&project=p1');
    press(window, '?', { shiftKey: true });
    expect(harness.root.getElementById('shortcut-sheet')).not.toBeNull();
    expect(harness.root.querySelector('.cx-shell')!.hasAttribute('inert')).toBe(true);
    expect(region(harness, 'cx-toast-status').hasAttribute('inert')).toBe(false);
    expect(region(harness, 'cx-toast-alert').hasAttribute('inert')).toBe(false);
    expect(region(harness, 'cx-toasts').hasAttribute('inert')).toBe(false);
  });

  it('keeps an error toast raised behind a modal interactive so it can be dismissed', async () => {
    const { screen, ctxs } = screenWith(() => undefined);
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture(), { screens: { inbox: screen } });
    await runPaletteAction(harness, 'new app', 'new app');
    expect(harness.root.querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull();
    const handle = ctxs[0].toast('Could not save.', 'error');
    const dismiss = harness.root.querySelector<HTMLButtonElement>('#cx-toasts .cx-toast-dismiss')!;
    expect(dismiss.closest('[inert]')).toBeNull();
    dismiss.click();
    expect(handle.isVisible()).toBe(false);
  });

  it('announces a toast raised while the shortcut sheet is open', async () => {
    const written = allowCopy();
    void written;
    const { screen, ctxs } = screenWith(() => undefined);
    const harness = await bootConsole('?ui=console&view=inbox&project=p1', createFixture(), { screens: { inbox: screen } });
    press(window, '?', { shiftKey: true });
    ctxs[0].toast('Saved behind the sheet.', 'done');
    await vi.waitFor(() => expect(region(harness, 'cx-toast-status').textContent).toBe('Saved behind the sheet.'));
    expect(region(harness, 'cx-toast-status').closest('[inert]')).toBeNull();
  });
});
