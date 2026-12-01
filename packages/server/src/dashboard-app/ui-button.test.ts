// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./styles', () => ({ adoptBaseStyles: async () => {} }));

type Ui = typeof import('./ui');
let ui: Ui;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  ui = await import('./ui');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('button()', () => {
  it('renders the label and an aria-hidden key hint, and announces the key through aria-keyshortcuts', () => {
    const node = ui.button({ label: 'copy line', hint: 'C', variant: 'primary' });
    expect(node.tagName).toBe('BUTTON');
    expect(node.getAttribute('type')).toBe('button');
    expect(node.querySelector('.ui-btn-label')!.textContent).toBe('copy line');
    const hint = node.querySelector('.hint')!;
    expect(hint.textContent).toBe('C');
    expect(hint.getAttribute('aria-hidden')).toBe('true');
    expect(node.getAttribute('aria-keyshortcuts')).toBe('c');
    expect(node.classList.contains('ui-btn-primary')).toBe(true);
  });

  it('maps symbolic hints to key names and lets the caller override the shortcut', () => {
    expect(ui.button({ label: 'open', hint: '⏎' }).getAttribute('aria-keyshortcuts')).toBe('Enter');
    expect(ui.button({ label: 'close', hint: 'esc' }).getAttribute('aria-keyshortcuts')).toBe('Escape');
    expect(ui.button({ label: 'mark shipped', hint: 'S', shortcut: 'Shift+s' }).getAttribute('aria-keyshortcuts')).toBe('Shift+s');
  });

  it.each(['primary', 'secondary', 'ghost', 'danger', 'danger-solid', 'link', 'ink-primary', 'ink-secondary'] as const)('gives the %s variant its class', (variant) => {
    expect(ui.button({ label: 'x', variant }).classList.contains(`ui-btn-${variant}`)).toBe(true);
  });

  it('shows no hint on the solid danger confirm or on a link', () => {
    for (const variant of ['danger-solid', 'link'] as const) {
      const node = ui.button({ label: 'x', variant, hint: 'D' });
      expect(node.querySelector('.hint')).toBeNull();
      expect(node.hasAttribute('aria-keyshortcuts')).toBe(false);
    }
  });

  it('defaults to a secondary button and supports the dense and large sizes', () => {
    expect(ui.button({ label: 'x' }).classList.contains('ui-btn-secondary')).toBe(true);
    expect(ui.button({ label: 'x', size: 'dense' }).classList.contains('ui-btn-dense')).toBe(true);
    expect(ui.button({ label: 'x', size: 'large' }).classList.contains('ui-btn-large')).toBe(true);
  });

  it('exposes a toggle state through aria-pressed', () => {
    expect(ui.button({ label: 'x', pressed: true }).getAttribute('aria-pressed')).toBe('true');
    expect(ui.button({ label: 'x', pressed: false }).getAttribute('aria-pressed')).toBe('false');
    expect(ui.button({ label: 'x' }).hasAttribute('aria-pressed')).toBe(false);
  });

  it('can be a submit button and carry an explicit name and id', () => {
    const node = ui.button({ label: 'save', type: 'submit', id: 'save-app', ariaLabel: 'Save the app name' });
    expect(node.getAttribute('type')).toBe('submit');
    expect(node.id).toBe('save-app');
    expect(node.getAttribute('aria-label')).toBe('Save the app name');
  });
});

describe('button loading and disabled states', () => {
  it('sets aria-busy, hides nothing the user reads, shows the stepping dots and ignores repeat clicks', () => {
    const onClick = vi.fn();
    const node = ui.button({ label: 'save', hint: 'S', onClick });
    document.body.append(node);
    node.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    ui.setButtonLoading(node, true);
    expect(node.getAttribute('aria-busy')).toBe('true');
    expect(node.querySelector('.ui-btn-label')!.textContent).toBe('save');
    const dots = node.querySelector('.ui-dots')!;
    expect(dots.getAttribute('aria-hidden')).toBe('true');
    expect(dots.querySelector('.ui-dots-static')!.textContent).toBe('…');
    expect(dots.querySelectorAll('.ui-dots-step i')).toHaveLength(3);
    node.click();
    node.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    ui.setButtonLoading(node, false);
    expect(node.hasAttribute('aria-busy')).toBe(false);
    expect(node.querySelector('.ui-dots')).toBeNull();
    node.click();
    expect(onClick).toHaveBeenCalledTimes(2);
    node.remove();
  });

  it('locks the minimum width at its measured size while loading and releases it after', () => {
    const node = ui.button({ label: 'save' });
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({ width: 96 } as DOMRect);
    ui.setButtonLoading(node, true);
    expect(node.style.minWidth).toBe('96px');
    ui.setButtonLoading(node, false);
    expect(node.style.minWidth).toBe('');
  });

  it('stops a submit button from submitting a form while it is busy', () => {
    const formNode = document.createElement('form');
    const submit = vi.fn((event: Event) => event.preventDefault());
    formNode.addEventListener('submit', submit);
    const node = ui.button({ label: 'go', type: 'submit' });
    formNode.append(node);
    document.body.append(formNode);
    ui.setButtonLoading(node, true);
    node.click();
    expect(submit).not.toHaveBeenCalled();
    ui.setButtonLoading(node, false);
    node.click();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('uses aria-disabled, which keeps the button focusable, and blocks clicks', () => {
    const onClick = vi.fn();
    const node = ui.button({ label: 'save', onClick });
    ui.setButtonDisabled(node, true);
    expect(node.getAttribute('aria-disabled')).toBe('true');
    expect(node.hasAttribute('disabled')).toBe(false);
    node.click();
    expect(onClick).not.toHaveBeenCalled();
    ui.setButtonDisabled(node, false);
    node.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('buttonLink()', () => {
  it('renders an anchor with the link variant and opens external links safely', () => {
    const node = ui.buttonLink({ label: 'docs', href: 'https://example.com/docs', external: true });
    expect(node.tagName).toBe('A');
    expect(node.getAttribute('href')).toBe('https://example.com/docs');
    expect(node.getAttribute('target')).toBe('_blank');
    expect(node.getAttribute('rel')).toBe('noopener noreferrer');
    expect(node.classList.contains('ui-btn-link')).toBe(true);
  });

  it('keeps same-tab links free of target and rel', () => {
    const node = ui.buttonLink({ label: 'settings', href: '/settings' });
    expect(node.hasAttribute('target')).toBe(false);
    expect(node.hasAttribute('rel')).toBe(false);
  });
});

describe('copyButton()', () => {
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
  });

  it('copies, shows "copied ✓" for 2 seconds, then restores the label', async () => {
    const control = ui.copyButton({ label: 'copy line', text: 'npm test' });
    control.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith('npm test');
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('copied ✓');
    await vi.advanceTimersByTimeAsync(1999);
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('copied ✓');
    await vi.advanceTimersByTimeAsync(2);
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('copy line');
  });

  it('announces "Copied to clipboard" in a visually hidden polite status that is cleared afterwards', async () => {
    const control = ui.copyButton({ label: 'copy line', text: 'x' });
    expect(control.status.getAttribute('role')).toBe('status');
    expect(control.status.getAttribute('aria-live')).toBe('polite');
    expect(control.status.classList.contains('sr-only')).toBe(true);
    expect(control.status.textContent).toBe('');
    control.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(control.status.textContent).toBe('Copied to clipboard');
    await vi.advanceTimersByTimeAsync(2001);
    expect(control.status.textContent).toBe('');
  });

  it('reserves the width of the longer label with a sizer, so the button does not jump', async () => {
    const control = ui.copyButton({ label: 'copy line', text: 'x' });
    const label = control.button.querySelector<HTMLElement>('.ui-btn-label')!;
    expect(label.dataset.sizer).toBe('copied ✓');
    control.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(label.dataset.sizer).toBe('copy line');
    await vi.advanceTimersByTimeAsync(2001);
    expect(label.dataset.sizer).toBe('copied ✓');
  });

  it('restarts the two seconds when copied again, and reads the text lazily', async () => {
    let text = 'one';
    const control = ui.copyButton({ label: 'copy', text: () => text });
    control.button.click();
    await vi.advanceTimersByTimeAsync(1500);
    text = 'two';
    control.button.click();
    await vi.advanceTimersByTimeAsync(1500);
    expect(writeText).toHaveBeenLastCalledWith('two');
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('copied ✓');
    await vi.advanceTimersByTimeAsync(600);
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('copy');
  });

  it('keeps the label and reports a failed copy instead of claiming success', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const onFailed = vi.fn();
    const control = ui.copyButton({ label: 'copy', text: 'x', onFailed });
    control.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(onFailed).toHaveBeenCalled();
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('copy');
    expect(control.status.textContent).toBe('');
  });

  it('takes caller copy for the copied label and the status', async () => {
    const control = ui.copyButton({ label: 'kopieren', text: 'x', copiedLabel: 'kopiert ✓', statusText: 'In die Zwischenablage kopiert' });
    control.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(control.button.querySelector('.ui-btn-label')!.textContent).toBe('kopiert ✓');
    expect(control.status.textContent).toBe('In die Zwischenablage kopiert');
  });
});
