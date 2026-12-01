// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type ToastModule = typeof import('./console-toast');

let toasts: ToastModule;
let host: ShadowRoot;

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('.toast { color: red }', { status: 200 })));
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  toasts = await import('./console-toast');
  host = (await import('./state')).shadow;
});

beforeEach(() => {
  vi.useFakeTimers();
  toasts.clearConsoleToasts(host);
  host.replaceChildren();
  toasts.mountConsoleToasts(host);
});

afterEach(() => {
  toasts.clearConsoleToasts(host);
  vi.useRealTimers();
});

const stack = (): HTMLElement => host.getElementById('cx-toasts')!;
const visible = (): HTMLElement[] => Array.from(stack().querySelectorAll<HTMLElement>('.toast'));
const toast = (): HTMLElement => visible()[0];
const statusRegion = (): HTMLElement => host.getElementById('cx-toast-status')!;
const alertRegion = (): HTMLElement => host.getElementById('cx-toast-alert')!;

async function frame(): Promise<void> {
  await vi.advanceTimersByTimeAsync(50);
}

describe('console toast regions', () => {
  it('creates the visual stack and the two empty announcement regions after the shell', () => {
    toasts.clearConsoleToasts(host);
    host.replaceChildren();
    const shell = document.createElement('div');
    shell.className = 'cx-shell';
    host.append(shell, document.createElement('div'));
    toasts.mountConsoleToasts(host);
    expect(Array.from(host.children).map((node) => node.id || node.className)).toEqual(['cx-shell', 'cx-toasts', 'cx-toast-status', 'cx-toast-alert', '']);
    expect(stack().hasAttribute('role')).toBe(false);
    expect(stack().hasAttribute('aria-live')).toBe(false);
    expect(stack().children).toHaveLength(0);
    expect(statusRegion().getAttribute('role')).toBe('status');
    expect(statusRegion().getAttribute('aria-live')).toBe('polite');
    expect(statusRegion().getAttribute('aria-atomic')).toBe('true');
    expect(statusRegion().classList.contains('sr-only')).toBe(true);
    expect(statusRegion().textContent).toBe('');
    expect(alertRegion().getAttribute('role')).toBe('alert');
    expect(alertRegion().classList.contains('sr-only')).toBe(true);
    expect(alertRegion().textContent).toBe('');
  });

  it('is idempotent and keeps what is on screen', () => {
    toasts.showConsoleToast('Saved.', 'done');
    toasts.mountConsoleToasts(host);
    toasts.mountConsoleToasts(host);
    expect(host.querySelectorAll('#cx-toasts')).toHaveLength(1);
    expect(host.querySelectorAll('#cx-toast-status')).toHaveLength(1);
    expect(host.querySelectorAll('#cx-toast-alert')).toHaveLength(1);
    expect(visible()).toHaveLength(1);
  });

  it('removes all three on teardown and shows nothing afterwards', () => {
    toasts.showConsoleToast('Saved.', 'done');
    toasts.clearConsoleToasts(host);
    expect(host.getElementById('cx-toasts')).toBeNull();
    expect(host.getElementById('cx-toast-status')).toBeNull();
    expect(host.getElementById('cx-toast-alert')).toBeNull();
    const late = toasts.showConsoleToast('Late.', 'done');
    expect(late.isVisible()).toBe(false);
    expect(host.getElementById('cx-toasts')).toBeNull();
  });
});

describe('console toast', () => {
  it('leads a confirmation with a muted check and ends with a dismiss button', () => {
    toasts.showConsoleToast('Copied the agent connect line.', 'done');
    expect(toast().classList.contains('cx-toast')).toBe(true);
    const glyph = toast().querySelector('.cx-toast-glyph')!;
    expect(glyph.textContent).toBe('✓');
    expect(glyph.classList.contains('cx-toast-done')).toBe(true);
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
    expect(toast().querySelector('.cx-toast-text')!.textContent).toBe('Copied the agent connect line.');
    const dismiss = toast().lastElementChild as HTMLButtonElement;
    expect(dismiss.tagName).toBe('BUTTON');
    expect(dismiss.getAttribute('type')).toBe('button');
    expect(dismiss.getAttribute('aria-label')).toBe('Dismiss');
    expect(dismiss.textContent).toBe('×');
  });

  it('marks agent events with a dot and errors with a cross', () => {
    toasts.showConsoleToast('First report received.', 'agent');
    toasts.showConsoleToast("Couldn't copy.", 'error');
    const glyphs = Array.from(host.querySelectorAll('.cx-toast-glyph'));
    expect(glyphs.map((node) => node.textContent)).toEqual(['✗', '●']);
    expect(glyphs.map((node) => node.className)).toEqual(['cx-toast-glyph cx-toast-error', 'cx-toast-glyph cx-toast-agent']);
  });

  it('leaves the glyph out when the message has no tone', () => {
    toasts.showConsoleToast('g then i inbox');
    expect(toast().querySelector('.cx-toast-glyph')).toBeNull();
    expect(toast().textContent).toContain('g then i inbox');
  });

  it('removes the toast when it is dismissed and when its time is up', () => {
    toasts.showConsoleToast('Copied.', 'done');
    toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!.click();
    expect(visible()).toHaveLength(0);
    toasts.showConsoleToast('Copied again.', 'done');
    vi.advanceTimersByTime(10_000);
    expect(visible()).toHaveLength(0);
  });

  it('returns focus to the previously focused element when Dismiss removes a focused toast', () => {
    const opener = document.createElement('button');
    host.append(opener);
    opener.focus();
    toasts.showConsoleToast('Copied.', 'done');
    const dismiss = toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!;
    dismiss.dispatchEvent(new FocusEvent('focusin', { relatedTarget: opener }));
    dismiss.focus();
    expect(host.activeElement).toBe(dismiss);
    dismiss.click();
    expect(visible()).toHaveLength(0);
    expect(host.activeElement).toBe(opener);
  });

  it('moves focus to the main region when the previous element is gone', () => {
    const main = document.createElement('main');
    main.id = 'view';
    main.tabIndex = -1;
    const opener = document.createElement('button');
    host.append(main, opener);
    toasts.showConsoleToast('Copied.', 'done');
    const dismiss = toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!;
    dismiss.dispatchEvent(new FocusEvent('focusin', { relatedTarget: opener }));
    dismiss.focus();
    opener.remove();
    dismiss.click();
    expect(host.activeElement).toBe(main);
  });

  it('leaves focus alone when the dismissed toast did not hold it', () => {
    const opener = document.createElement('button');
    host.append(opener);
    toasts.showConsoleToast('Copied.', 'done');
    opener.focus();
    toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!.click();
    expect(host.activeElement).toBe(opener);
  });
});

describe('console toast announcements', () => {
  it('keeps the buttons out of every live region and writes the text into the status region', async () => {
    const calls: string[] = [];
    toasts.showConsoleToast('Resolved the issue.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run: () => calls.push('undo') } });
    for (const button of Array.from(toast().querySelectorAll('button'))) expect(button.closest('[role="status"], [role="alert"], [aria-live]')).toBeNull();
    expect(toast().closest('[role="status"], [role="alert"], [aria-live]')).toBeNull();
    expect(statusRegion().textContent).toBe('');
    await frame();
    expect(statusRegion().textContent).toBe('Resolved the issue. · undo');
    expect(alertRegion().textContent).toBe('');
  });

  it('writes an error into the alert region and leaves the status region alone', async () => {
    toasts.showConsoleToast("Couldn't copy.", 'error');
    await frame();
    expect(alertRegion().textContent).toBe("Couldn't copy.");
    expect(statusRegion().textContent).toBe('');
  });

  it('clears the region before writing so an identical message is announced again', async () => {
    toasts.showConsoleToast('Copied.', 'done');
    await frame();
    toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!.click();
    toasts.showConsoleToast('Copied.', 'done');
    expect(statusRegion().textContent).toBe('');
    await frame();
    expect(statusRegion().textContent).toBe('Copied.');
  });

  it('empties the region when the toast leaves', async () => {
    toasts.showConsoleToast('Copied.', 'done');
    await frame();
    vi.advanceTimersByTime(10_000);
    expect(visible()).toHaveLength(0);
    expect(statusRegion().textContent).toBe('');
  });
});

describe('console toast queue', () => {
  it('shows one status toast at a time and starts the next one when the first leaves', async () => {
    const first = toasts.showConsoleToast('First.', 'done');
    const second = toasts.showConsoleToast('Second.', 'agent');
    const third = toasts.showConsoleToast('Third.');
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['First.']);
    expect([first.isVisible(), second.isVisible(), third.isVisible()]).toEqual([true, false, false]);
    first.dismiss();
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Second.']);
    expect([first.isVisible(), second.isVisible(), third.isVisible()]).toEqual([false, true, false]);
    await vi.advanceTimersByTimeAsync(consoleDuration('Second.'));
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Third.']);
  });

  it('drops a queued toast that is dismissed before its turn', () => {
    toasts.showConsoleToast('First.', 'done');
    const second = toasts.showConsoleToast('Second.', 'done');
    toasts.showConsoleToast('Third.', 'done');
    second.dismiss();
    toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!.click();
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Third.']);
    expect(second.isVisible()).toBe(false);
  });

  it('gives errors their own slot above the status slot, one at a time, and keeps them until dismissed', async () => {
    toasts.showConsoleToast('Saved.', 'done');
    const firstError = toasts.showConsoleToast('Could not save.', 'error');
    const secondError = toasts.showConsoleToast('Could not export.', 'error');
    expect(visible().map((node) => node.getAttribute('data-slot'))).toEqual(['alert', 'status']);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Could not save.']);
    expect(firstError.isVisible()).toBe(true);
    expect(secondError.isVisible()).toBe(false);
    firstError.dismiss();
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Could not export.']);
    expect(secondError.isVisible()).toBe(true);
  });

  it('keeps any toast on screen when it is persistent', async () => {
    const kept = toasts.showConsoleToast('Waiting for you.', 'agent', { persistent: true });
    await vi.advanceTimersByTimeAsync(600_000);
    expect(kept.isVisible()).toBe(true);
    kept.dismiss();
    expect(kept.isVisible()).toBe(false);
    expect(visible()).toHaveLength(0);
  });

  it('does nothing when a handle is dismissed twice', () => {
    const first = toasts.showConsoleToast('First.', 'done');
    toasts.showConsoleToast('Second.', 'done');
    first.dismiss();
    first.dismiss();
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Second.']);
  });
});

function consoleDuration(message: string): number {
  return toasts.consoleToastDuration(message);
}

describe('console toast duration and pausing', () => {
  it('lasts the larger of five seconds and two seconds plus 80 ms a word', () => {
    expect(consoleDuration('Copied.')).toBe(5000);
    expect(consoleDuration('')).toBe(5000);
    const words = (count: number): string => Array.from({ length: count }, () => 'word').join(' ');
    expect(consoleDuration(words(37))).toBe(5000);
    expect(consoleDuration(words(38))).toBe(5040);
    expect(consoleDuration(words(100))).toBe(10_000);
  });

  it('leaves after its duration and not before', async () => {
    toasts.showConsoleToast('Copied.', 'done');
    await vi.advanceTimersByTimeAsync(4999);
    expect(visible()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(visible()).toHaveLength(0);
  });

  it('pauses while the pointer is over the toast and resumes when it leaves', async () => {
    toasts.showConsoleToast('Copied.', 'done');
    await vi.advanceTimersByTimeAsync(3000);
    toast().dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(visible()).toHaveLength(1);
    toast().dispatchEvent(new MouseEvent('mouseleave'));
    await vi.advanceTimersByTimeAsync(4000);
    expect(visible()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(visible()).toHaveLength(0);
  });

  it('pauses while focus is inside the toast and resumes when it leaves', async () => {
    toasts.showConsoleToast('Copied.', 'done');
    const dismiss = toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!;
    dismiss.focus();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(visible()).toHaveLength(1);
    dismiss.blur();
    await vi.advanceTimersByTimeAsync(5100);
    expect(visible()).toHaveLength(0);
  });
});

describe('console toast keys and actions', () => {
  it('dismisses with Esc while focus is inside and keeps the event from the shell', () => {
    const reached = vi.fn();
    window.addEventListener('keydown', reached);
    toasts.showConsoleToast('Copied.', 'done');
    const dismiss = toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!;
    dismiss.focus();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    dismiss.dispatchEvent(event);
    window.removeEventListener('keydown', reached);
    expect(visible()).toHaveLength(0);
    expect(reached).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('does not react to other keys', () => {
    toasts.showConsoleToast('Copied.', 'done');
    toast().querySelector<HTMLButtonElement>('.cx-toast-dismiss')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, composed: true }));
    expect(visible()).toHaveLength(1);
  });

  it('draws the action with its hint as a key cap, runs it once and dismisses the toast', () => {
    const run = vi.fn();
    toasts.showConsoleToast('Resolved the issue.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run } });
    const action = toast().querySelector<HTMLButtonElement>('.cx-toast-action')!;
    expect(action.querySelector('.cx-toast-action-label')!.textContent).toBe('undo');
    expect(action.querySelector('.cx-toast-key')!.textContent).toBe('U');
    expect(action.getAttribute('aria-keyshortcuts')).toBe('U');
    expect(action.nextElementSibling).toBe(toast().querySelector('.cx-toast-dismiss'));
    action.click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(visible()).toHaveLength(0);
  });

  it('draws an action without a hint as a plain button', () => {
    toasts.showConsoleToast('Archived.', 'done', { action: { label: 'view', run: () => undefined } });
    const action = toast().querySelector('.cx-toast-action')!;
    expect(action.querySelector('.cx-toast-key')).toBeNull();
    expect(action.hasAttribute('aria-keyshortcuts')).toBe(false);
  });

  it('shows a toast raised by an action at once after the action dismissed its own', () => {
    toasts.showConsoleToast('Resolved.', 'done', {
      action: { label: 'undo', key: 'u', run: () => toasts.showConsoleToast('Reopened.', 'done') }
    });
    toast().querySelector<HTMLButtonElement>('.cx-toast-action')!.click();
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Reopened.']);
  });

  it('offers the undo action only while its toast is visible', async () => {
    expect(toasts.visibleToastAction('u')).toBeNull();
    const action = { label: 'undo', hint: 'U', key: 'u' as const, run: vi.fn() };
    toasts.showConsoleToast('Resolved.', 'done', { action });
    toasts.showConsoleToast('Other.', 'done');
    expect(toasts.visibleToastAction('u')).toBe(action);
    toasts.dismissToastWithAction('u');
    expect(visible().map((node) => node.querySelector('.cx-toast-text')!.textContent)).toEqual(['Other.']);
    expect(toasts.visibleToastAction('u')).toBeNull();
    expect(action.run).not.toHaveBeenCalled();
  });

  it('does not offer an action that has no key', () => {
    toasts.showConsoleToast('Archived.', 'done', { action: { label: 'view', run: () => undefined } });
    expect(toasts.visibleToastAction('u')).toBeNull();
  });

  it('offers the action of an error toast too', () => {
    const action = { label: 'undo', key: 'u' as const, run: vi.fn() };
    toasts.showConsoleToast('Could not archive.', 'error', { action });
    expect(toasts.visibleToastAction('u')).toBe(action);
  });
});

describe('console toast undo supersede', () => {
  const texts = (): Array<string | null> => visible().map((node) => node.querySelector('.cx-toast-text')!.textContent);

  it('replaces an undo toast with the next one at once and runs only the latest action on u', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const older = toasts.showConsoleToast('Closed one.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run: first } });
    const latest = toasts.showConsoleToast('Closed two.', 'done', { action: { label: 'undo', hint: 'U', key: 'u', run: second } });
    expect(texts()).toEqual(['Closed two.']);
    expect(older.isVisible()).toBe(false);
    expect(latest.isVisible()).toBe(true);
    expect(toasts.toastUndoBinding().run(new KeyboardEvent('keydown', { key: 'u' }))).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(visible()).toHaveLength(0);
  });

  it('keeps a plain toast raised while an undo toast is visible waiting for it', () => {
    const undo = toasts.showConsoleToast('Closed.', 'done', { action: { label: 'undo', key: 'u', run: vi.fn() } });
    const plain = toasts.showConsoleToast('Copied.', 'done');
    expect(texts()).toEqual(['Closed.']);
    expect(undo.isVisible()).toBe(true);
    expect(plain.isVisible()).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(texts()).toEqual(['Copied.']);
    expect(plain.isVisible()).toBe(true);
  });

  it('replaces a visible plain toast with an undo toast and clears the live region of the plain one', async () => {
    const plain = toasts.showConsoleToast('Copied.', 'done');
    await frame();
    expect(statusRegion().textContent).toBe('Copied.');
    const undo = toasts.showConsoleToast('Closed.', 'done', { action: { label: 'undo', key: 'u', run: vi.fn() } });
    expect(plain.isVisible()).toBe(false);
    expect(undo.isVisible()).toBe(true);
    expect(texts()).toEqual(['Closed.']);
    expect(statusRegion().textContent).toBe('');
    await frame();
    expect(statusRegion().textContent).toBe('Closed. · undo');
  });
});

describe('console toast lift of the classic stack', () => {
  const LIFT = '--cx-toasts-h';

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const lift = (): string => (host.host as HTMLElement).style.getPropertyValue(LIFT);

  function measure(height: number): void {
    stack().getBoundingClientRect = () => ({ height, width: 300, top: 0, left: 0, right: 300, bottom: height, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  }

  it('writes the measured height of the console toasts for the classic stack to clear', () => {
    measure(56);
    toasts.showConsoleToast('Resolved the issue, and the message is long enough to wrap on a phone.', 'done');
    expect(lift()).toBe('56px');
  });

  it('follows the stack when a toast leaves and clears the value when none is left', () => {
    measure(36);
    const first = toasts.showConsoleToast('First.', 'done');
    expect(lift()).toBe('36px');
    measure(0);
    first.dismiss();
    expect(lift()).toBe('');
  });

  it('measures again when the stack changes size without a toast coming or going', () => {
    const callbacks: Array<() => void> = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        callbacks.push(callback);
      }
      observe(): void {}
      disconnect(): void {}
    });
    toasts.clearConsoleToasts(host);
    host.replaceChildren();
    toasts.mountConsoleToasts(host);
    measure(36);
    toasts.showConsoleToast('First.', 'done');
    measure(80);
    callbacks.forEach((callback) => callback());
    expect(lift()).toBe('80px');
  });

  it('drops the value when the console toasts are cleared', () => {
    measure(36);
    toasts.showConsoleToast('First.', 'done');
    toasts.clearConsoleToasts(host);
    expect(lift()).toBe('');
  });
});
