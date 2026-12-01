// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultWidgetTheme } from '@testosaurus/shared';
import type { WidgetTheme } from '@testosaurus/shared';
import type { WidgetControlsHost } from './console-widget-controls';
import { consoleWidgetStyles } from './console-widget-styles';

let CAPTURE_GUIDE: typeof import('./console-widget-controls').CAPTURE_GUIDE;
let createWidgetControls: typeof import('./console-widget-controls').createWidgetControls;
let createPreviewPane: typeof import('./console-widget-preview-pane').createPreviewPane;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  ({ CAPTURE_GUIDE, createWidgetControls } = await import('./console-widget-controls'));
  ({ createPreviewPane } = await import('./console-widget-preview-pane'));
});

function hostOf(over: Partial<WidgetControlsHost> = {}): WidgetControlsHost & { state: { draft: WidgetTheme; branding: boolean } } {
  const state = { draft: { ...defaultWidgetTheme, tags: defaultWidgetTheme.tags.map((item) => ({ ...item })) }, branding: true };
  return {
    isFree: false,
    isOwner: true,
    plansHref: '/dashboard/?view=settings&section=billing',
    draft: () => state.draft,
    showBranding: () => state.branding,
    change: vi.fn((patch: Partial<WidgetTheme>) => {
      state.draft = { ...state.draft, ...patch };
    }),
    setBranding: vi.fn((on: boolean) => {
      state.branding = on;
    }),
    ...over,
    state
  };
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('widget controls', () => {
  it('builds the four panels with the pro tags only on Free', () => {
    const paid = createWidgetControls(hostOf());
    expect(Object.keys(paid.panels)).toEqual(['launcher', 'appearance', 'wording', 'capture']);
    expect(paid.proNote).toBeNull();
    expect(paid.panels.appearance.querySelector('.tag')).toBeNull();
    const free = createWidgetControls(hostOf({ isFree: true }));
    expect(free.proNote).not.toBeNull();
    expect(Array.from(free.panels.appearance.querySelectorAll('.tag')).map((node) => text(node))).toEqual(['[pro]', '[pro]']);
    expect(Array.from(free.panels.wording.querySelectorAll('.tag')).map((node) => text(node))).toEqual(['[pro]', '[pro]']);
    expect(free.panels.launcher.querySelector('.tag')).toBeNull();
    expect(free.panels.capture.querySelector('.tag')).toBeNull();
    paid.destroy();
    free.destroy();
  });

  it('gives the plans link to an owner and the owner line to a member on Free', () => {
    const owner = createWidgetControls(hostOf({ isFree: true }));
    expect(owner.proNote!.querySelector('a')?.getAttribute('href')).toBe('/dashboard/?view=settings&section=billing');
    expect(text(owner.proNote!.querySelector('a'))).toBe('see plans ↗');
    const member = createWidgetControls(hostOf({ isFree: true, isOwner: false }));
    expect(member.proNote!.querySelector('a')).toBeNull();
    expect(text(member.proNote)).toContain('Ask the workspace owner to upgrade.');
  });

  it('reports launcher and swatch clicks to the host and marks the pressed state on sync', () => {
    const host = hostOf();
    const controls = createWidgetControls(host);
    controls.panels.launcher.querySelector<HTMLButtonElement>('#cxw-launcher-pill')!.click();
    expect(host.change).toHaveBeenCalledWith({ launcher: 'pill' });
    controls.sync();
    expect(controls.panels.launcher.querySelector('#cxw-launcher-pill')!.getAttribute('aria-pressed')).toBe('true');
    expect(controls.panels.launcher.querySelector('#cxw-launcher-dino')!.getAttribute('aria-pressed')).toBe('false');
    controls.panels.appearance.querySelector<HTMLButtonElement>('.cxw-swatch[data-color="#a78bfa"]')!.click();
    expect(host.change).toHaveBeenCalledWith({ accentColor: '#a78bfa' });
    controls.sync();
    expect(controls.panels.appearance.querySelector('.cxw-swatch[data-color="#a78bfa"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(controls.panels.appearance.querySelectorAll('.cxw-swatch')).toHaveLength(11);
    controls.destroy();
  });

  it('labels every swatch with its colour', () => {
    const controls = createWidgetControls(hostOf());
    const labels = Array.from(controls.panels.appearance.querySelectorAll('.cxw-swatch')).map((node) => node.getAttribute('aria-label'));
    expect(labels[0]).toBe('accent color #4ade80');
    expect(labels).toHaveLength(11);
    controls.destroy();
  });

  it('passes the consent stage for a consent style choice', () => {
    const host = hostOf();
    const controls = createWidgetControls(host);
    Array.from(controls.panels.capture.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node) === 'prompts')!.click();
    expect(host.change).toHaveBeenCalledWith({ consentStyle: 'prompts' }, 'consent');
    expect(controls.panels.capture.querySelectorAll('.cxw-guide-line')).toHaveLength(CAPTURE_GUIDE.length);
    controls.destroy();
  });

  it('writes the draft back into the inputs on syncInputs', () => {
    const host = hostOf();
    const controls = createWidgetControls(host);
    host.state.draft = { ...host.state.draft, title: 'Other', accentColor: '#22d3ee' };
    controls.syncInputs();
    expect(controls.panels.wording.querySelector<HTMLInputElement>('#cxw-title')!.value).toBe('Other');
    expect(controls.panels.appearance.querySelector<HTMLInputElement>('#cxw-hex')!.value).toBe('#22d3ee');
    controls.destroy();
  });

  it('has no branding toggle for a member', () => {
    const controls = createWidgetControls(hostOf({ isOwner: false }));
    expect(controls.panels.appearance.querySelector('#cxw-branding')).toBeNull();
    expect(controls.panels.appearance.querySelector('#cxw-branding-owner-note')).not.toBeNull();
    controls.destroy();
  });
});

describe('preview pane', () => {
  it('mounts the live preview once, re-renders on update and stops on destroy', () => {
    const pane = createPreviewPane({ theme: defaultWidgetTheme, showBranding: true, stage: 'compose' });
    document.body.append(pane.root);
    expect(pane.frame.id).toBe('widget-preview');
    expect(pane.frame.dataset.stage).toBe('compose');
    expect(pane.frame.children).toHaveLength(1);
    const html = (): string => pane.frame.firstElementChild!.shadowRoot!.innerHTML;
    const before = html();
    pane.update({ ...defaultWidgetTheme, title: 'Tell us more' }, true);
    expect(html()).not.toBe(before);
    expect(html()).toContain('Tell us more');
    expect(pane.frame.children).toHaveLength(1);
    pane.setStage('welcome');
    expect(pane.stage()).toBe('welcome');
    expect(pane.frame.dataset.stage).toBe('welcome');
    pane.destroy();
    expect(pane.frame.children).toHaveLength(0);
    pane.update({ ...defaultWidgetTheme, title: 'Gone' }, true);
    expect(pane.frame.children).toHaveLength(0);
    pane.root.remove();
  });
});

describe('widget styles', () => {
  it('uses tokens only: no colour literals and no backdrop filter', () => {
    expect(consoleWidgetStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(consoleWidgetStyles).not.toMatch(/\brgba?\(|\bhsla?\(/);
    expect(consoleWidgetStyles).not.toContain('backdrop-filter');
  });

  it('isolates the preview frame so it never paints over the console bars', () => {
    expect(consoleWidgetStyles).toMatch(/\.cxw-frame \{[^}]*isolation: isolate;[^}]*contain: paint;/);
  });

  it('clips and isolates each launcher card preview and gives it room for the whole launcher', () => {
    expect(consoleWidgetStyles).toMatch(/\.cxw-launcher-art \{[^}]*overflow: hidden;[^}]*isolation: isolate;[^}]*contain: paint;/);
    expect(consoleWidgetStyles).toMatch(/\.cxw-launcher-art \{[^}]*height: 96px/);
    expect(consoleWidgetStyles).toMatch(/@container cxw-panel \(max-width: 527px\) \{\s*\.cxw-launchers \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(consoleWidgetStyles).toMatch(/\.cxw-panel-body \{ container: cxw-panel \/ inline-size;/);
    expect(consoleWidgetStyles).not.toMatch(/\.cxw-launcher-art \{ height: 72px/);
  });

  it('draws the preview at four fifths so every stage fits its frame', () => {
    expect(consoleWidgetStyles).toMatch(/\.cxw-frame > div \{[^}]*width: 125% !important;[^}]*height: 125% !important;[^}]*transform: scale\(0\.8\);[^}]*transform-origin: 0 0/);
  });

  it('gives the one-column preview frame room for the whole compose card', () => {
    expect(consoleWidgetStyles).toMatch(/\.cxw-frame \{[^}]*--cxw-frame-max: min\(640px, max\(420px, calc\(100dvh[^}]*height: var\(--cxw-frame-max\)/);
    expect(consoleWidgetStyles).toMatch(/\.cxw-frame\[data-stage="welcome"\] \{ height: min\(\d+px, var\(--cxw-frame-max\)\); \}/);
    expect(consoleWidgetStyles).toMatch(/\.cxw-frame, \.cxw-frame\[data-stage\] \{ flex: 1 1 0; height: auto;/);
    expect(consoleWidgetStyles).toMatch(/\.cxw-frame\[data-device="mobile"\] \{ max-width: 312px; \}/);
  });

  it('fits the preview to the window beside the controls from 1100px', () => {
    expect(consoleWidgetStyles).toMatch(/@media \(min-width: 1100px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\) minmax\(340px, 420px\)/);
    expect(consoleWidgetStyles).toMatch(/position: sticky; top: calc\(var\(--h-topbar\) \+ var\(--sp-4\)\)/);
    expect(consoleWidgetStyles).toMatch(/height: min\(840px, max\(320px, calc\(100dvh - var\(--h-topbar\) - var\(--h-statusbar\) - var\(--sp-8\)\)\)\)/);
  });

  it('tightens the preview body gap beside the controls so the whole compose card fits the frame at 1440x900', () => {
    expect(consoleWidgetStyles).toMatch(/@media \(min-width: 1100px\)[\s\S]*\.cxw-preview-body, \.cxw-preview-body\[hidden\] \{ display: flex; flex: 1 1 0; gap: var\(--sp-2\); \}/);
  });

  it('starts the preview column at the top of the screen so its height needs no header offset', () => {
    expect(consoleWidgetStyles).toMatch(/\.cxw-main \{ display: contents; \}/);
    expect(consoleWidgetStyles).toMatch(/@media \(min-width: 1100px\)[\s\S]*\.cxw-main \{ display: block;/);
  });

  it('gives a focused swatch its own ring and aligns the add button from the label and control heights', () => {
    expect(consoleWidgetStyles).toMatch(/\.cxw-swatch:focus-visible[^{]*\{[^}]*var\(--focus\)/);
    expect(consoleWidgetStyles).toMatch(/\.cxw-tag-add > \.ui-btn \{ margin-top: calc\([^}]*--h-input[^}]*--h-control-sm/);
  });

  it('keeps inputs at 16px on a phone and controls at 44px on touch', () => {
    expect(consoleWidgetStyles).toMatch(/@media \(max-width: 640px\)[\s\S]*\.ui-field-input \{ font-size: 16px; \}/);
    expect(consoleWidgetStyles).toMatch(/@media \(pointer: coarse\)[\s\S]*\.cxw-swatch \{ width: 44px; height: 44px; \}/);
  });

  it('writes no text below 12px', () => {
    const sizes = Array.from(consoleWidgetStyles.matchAll(/font:\s*(?:\d+\s+)?(\d+)px/g)).map((match) => Number(match[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });
});
