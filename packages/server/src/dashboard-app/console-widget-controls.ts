import type { WidgetTheme } from '@testosaurus/shared';
import { toggleRow } from './console-kit';
import type { ToggleRow } from './console-kit';
import {
  ACCENT_PRESETS,
  HEX_ERROR,
  LAUNCHER_OPTIONS,
  MEMBER_UPGRADE_TEXT,
  TAG_LABEL_LIMIT,
  WORDING_FIELDS,
  deriveTagId,
  isHexColor,
  sameColor,
  tagAddState,
  wordingError
} from './console-widget-model';
import { el } from './dom';
import { button, buttonLink, field, segmented, tag } from './ui';
import type { FieldControl, SegmentedControl } from './ui';
import { mountWidgetPreview } from './widget-preview';
import type { WidgetPreview, WidgetPreviewStage } from './widget-preview';

export const CAPTURE_GUIDE: readonly string[] = [
  'Wizard: choose screenshot and replay before writing feedback.',
  'Checkboxes: optional captures alongside the message.',
  'Prompts: ask about each capture in turn.',
  'A message-only path is always available.',
  'Applies to standard tokens. Test-session tokens show their own full-screen consent card on page load instead.',
  'Opening the widget never grants capture consent. The preview does not record or submit anything.'
];

export interface WidgetControlsHost {
  isFree: boolean;
  isOwner: boolean;
  plansHref: string;
  draft(): WidgetTheme;
  showBranding(): boolean;
  change(patch: Partial<WidgetTheme>, stage?: WidgetPreviewStage): void;
  setBranding(on: boolean): void;
}

export type WidgetPanelId = 'launcher' | 'appearance' | 'wording' | 'capture';

export interface WidgetControls {
  panels: Record<WidgetPanelId, HTMLElement>;
  proNote: HTMLElement | null;
  sync(): void;
  syncInputs(): void;
  destroy(): void;
}

function groupLabel(text: string, pro: boolean): HTMLElement {
  const row = el('div', { class: 'cxw-label' }, [el('span', { class: 'cxw-label-text', text })]);
  if (pro) row.append(tag('pro', ''));
  return row;
}

function panelIntro(text: string): HTMLElement {
  return el('p', { class: 'cxw-intro', text });
}

export function proNote(host: WidgetControlsHost): HTMLElement | null {
  if (!host.isFree) return null;
  const note = el('div', { class: 'cxw-pro-note' }, [
    el('p', { class: 'cxw-pro-text', text: 'Controls marked [pro] preview here and apply to your site on a paid plan.' })
  ]);
  if (host.isOwner) note.append(buttonLink({ label: 'see plans ↗', href: host.plansHref, variant: 'link' }));
  else note.append(el('p', { class: 'cxw-pro-text cxw-pro-member', text: MEMBER_UPGRADE_TEXT }));
  return note;
}

export function createWidgetControls(host: WidgetControlsHost): WidgetControls {
  const previews: WidgetPreview[] = [];
  const syncers: Array<() => void> = [];
  const inputSyncers: Array<() => void> = [];

  const launcher = buildLauncher(host, previews, syncers);
  const appearance = buildAppearance(host, syncers, inputSyncers);
  const wording = buildWording(host, syncers, inputSyncers);
  const capture = buildCapture(host, syncers);

  return {
    panels: { launcher, appearance, wording, capture },
    proNote: proNote(host),
    sync: () => syncers.forEach((run) => run()),
    syncInputs: () => inputSyncers.forEach((run) => run()),
    destroy: () => previews.forEach((preview) => preview.destroy())
  };
}

function segmentedFor<K extends keyof WidgetTheme>(
  host: WidgetControlsHost,
  label: string,
  key: K,
  options: Array<{ value: WidgetTheme[K] & string; label: string }>,
  stage: WidgetPreviewStage | undefined,
  syncers: Array<() => void>
): SegmentedControl {
  const control = segmented({
    label,
    options,
    value: host.draft()[key] as string,
    onChange: (value) => host.change({ [key]: value } as Partial<WidgetTheme>, stage)
  });
  syncers.push(() => control.setValue(host.draft()[key] as string));
  return control;
}

function buildLauncher(host: WidgetControlsHost, previews: WidgetPreview[], syncers: Array<() => void>): HTMLElement {
  const grid = el('div', { class: 'cxw-launchers', role: 'group', 'aria-label': 'launcher style' });
  LAUNCHER_OPTIONS.forEach((option) => {
    const art = el('div', { class: 'cxw-launcher-art', 'aria-hidden': 'true', inert: true });
    const preview = mountWidgetPreview(art, { theme: { ...host.draft(), launcher: option.value, position: 'bottom-right' }, showBranding: false, stage: 'launcher' });
    previews.push(preview);
    const choice = el('button', { type: 'button', class: 'cxw-launcher', id: `cxw-launcher-${option.value}`, 'aria-pressed': 'false' }, [
      art,
      el('b', { class: 'cxw-launcher-name', text: option.name }),
      el('span', { class: 'cxw-launcher-note', text: option.description })
    ]);
    const attention = (on: boolean): void => {
      art.firstElementChild?.shadowRoot?.querySelector<HTMLElement>('#fab')?.classList.toggle('attention', on);
    };
    choice.addEventListener('mouseenter', () => attention(true));
    choice.addEventListener('mouseleave', () => attention(false));
    choice.addEventListener('focus', () => attention(true));
    choice.addEventListener('blur', () => attention(false));
    choice.addEventListener('click', () => host.change({ launcher: option.value }));
    grid.append(choice);
    syncers.push(() => {
      choice.setAttribute('aria-pressed', String(host.draft().launcher === option.value));
      preview.update({ theme: { ...host.draft(), launcher: option.value, position: 'bottom-right' }, showBranding: false, stage: 'launcher' });
    });
  });
  const position = segmentedFor(host, 'position', 'position', [
    { value: 'bottom-right', label: 'right' },
    { value: 'bottom-left', label: 'left' }
  ], undefined, syncers);
  return el('div', { class: 'cxw-panel-body' }, [
    panelIntro('An invitation that feels at home in your app.'),
    groupLabel('launcher', false),
    grid,
    groupLabel('position', false),
    position.root
  ]);
}

function buildAppearance(host: WidgetControlsHost, syncers: Array<() => void>, inputSyncers: Array<() => void>): HTMLElement {
  const surface = segmentedFor(host, 'surface', 'surface', [
    { value: 'dark', label: 'dark' },
    { value: 'light', label: 'light' }
  ], undefined, syncers);

  const hex: FieldControl = field({
    id: 'cxw-hex',
    label: 'hex',
    value: host.draft().accentColor,
    placeholder: '#4ade80',
    autocomplete: 'off',
    onInput: (value) => {
      const trimmed = value.trim();
      if (isHexColor(trimmed)) {
        hex.setError(null);
        host.change({ accentColor: trimmed });
      } else {
        hex.setError(HEX_ERROR);
      }
    }
  });
  const swatches = el('div', { class: 'cxw-swatches', role: 'group', 'aria-label': 'accent color presets' });
  for (const color of ACCENT_PRESETS) {
    const swatch = el('button', { type: 'button', class: 'cxw-swatch', 'data-color': color, 'aria-label': `accent color ${color}`, 'aria-pressed': 'false' });
    swatch.style.setProperty('--swatch', color);
    swatch.addEventListener('click', () => {
      hex.input.value = color;
      hex.setError(null);
      host.change({ accentColor: color });
    });
    swatches.append(swatch);
    syncers.push(() => swatch.setAttribute('aria-pressed', String(sameColor(color, host.draft().accentColor))));
  }
  inputSyncers.push(() => {
    hex.input.value = host.draft().accentColor;
    hex.setError(null);
  });

  const children: HTMLElement[] = [
    panelIntro('Match your product, from surface to signature color.'),
    groupLabel('surface', false),
    surface.root,
    groupLabel('accent color', host.isFree),
    swatches,
    hex.root,
    groupLabel('branding', host.isFree)
  ];
  if (host.isOwner) {
    const branding: ToggleRow = toggleRow({
      id: 'cxw-branding',
      label: 'show “Powered by Testosaurus”',
      checked: host.showBranding(),
      onChange: (on) => host.setBranding(on)
    });
    syncers.push(() => branding.set(host.showBranding()));
    children.push(branding.root);
  } else {
    children.push(el('p', { class: 'cxw-member-note', id: 'cxw-branding-owner-note', text: 'The “Powered by Testosaurus” badge is managed by the workspace owner.' }));
  }
  return el('div', { class: 'cxw-panel-body' }, children);
}

function buildWording(host: WidgetControlsHost, syncers: Array<() => void>, inputSyncers: Array<() => void>): HTMLElement {
  const children: HTMLElement[] = [panelIntro('Make the invitation and feedback form sound like you.'), groupLabel('wording', host.isFree)];
  for (const spec of WORDING_FIELDS) {
    const control: FieldControl = field({
      id: spec.id,
      label: spec.label,
      value: host.draft()[spec.field],
      hint: `max ${spec.limit}`,
      autocomplete: 'off',
      onInput: (value) => host.change({ [spec.field]: value.trim() } as Partial<WidgetTheme>)
    });
    control.input.maxLength = spec.limit;
    children.push(control.root);
    syncers.push(() => control.setError(wordingError(spec.label, host.draft()[spec.field])));
    inputSyncers.push(() => {
      control.input.value = host.draft()[spec.field];
    });
  }
  children.push(groupLabel('feedback tags', host.isFree), buildTags(host, syncers, inputSyncers));
  return el('div', { class: 'cxw-panel-body' }, children);
}

function buildTags(host: WidgetControlsHost, syncers: Array<() => void>, inputSyncers: Array<() => void>): HTMLElement {
  const list = el('ul', { class: 'cxw-tag-list', id: 'cxw-tag-list', 'aria-label': 'feedback tags' });
  const label: FieldControl = field({
    id: 'cxw-tag-label',
    label: 'tag label',
    placeholder: 'bug',
    autocomplete: 'off',
    onInput: () => syncAdd()
  });
  label.input.maxLength = TAG_LABEL_LIMIT;
  const add = button({ label: 'add tag', variant: 'secondary', size: 'dense', id: 'cxw-tag-add' });
  add.disabled = true;
  function syncAdd(): void {
    const state = tagAddState(host.draft().tags, label.input.value);
    add.disabled = state.disabled;
    label.setError(state.error || null);
  }
  const commit = (): void => {
    const state = tagAddState(host.draft().tags, label.input.value);
    label.setError(state.error || null);
    if (state.disabled) return;
    const text = label.input.value.trim();
    label.input.value = '';
    add.disabled = true;
    host.change({ tags: [...host.draft().tags, { id: deriveTagId(text), label: text }] });
  };
  add.addEventListener('click', commit);
  label.input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    commit();
  });
  syncers.push(() => {
    list.replaceChildren(...host.draft().tags.map((item) => {
      const remove = el('button', { type: 'button', class: 'cxw-tag-remove', 'data-id': item.id, 'aria-label': `remove tag ${item.label}`, text: '✕' });
      remove.addEventListener('click', () => host.change({ tags: host.draft().tags.filter((other) => other.id !== item.id) }));
      return el('li', { class: 'cxw-tag' }, [el('span', { class: 'cxw-tag-text', text: item.label }), remove]);
    }));
    if (label.input.value) syncAdd();
  });
  inputSyncers.push(() => {
    label.input.value = '';
    label.setError(null);
    add.disabled = true;
  });
  return el('div', { class: 'cxw-tags' }, [list, el('div', { class: 'cxw-tag-add' }, [label.root, add])]);
}

function buildCapture(host: WidgetControlsHost, syncers: Array<() => void>): HTMLElement {
  const style = segmentedFor(host, 'consent style', 'consentStyle', [
    { value: 'wizard', label: 'wizard' },
    { value: 'checkboxes', label: 'checkboxes' },
    { value: 'prompts', label: 'prompts' }
  ], 'consent', syncers);
  const guide = el('div', { class: 'cxw-guide' }, CAPTURE_GUIDE.map((sentence, index) => el('p', { class: index < 4 ? 'cxw-guide-line' : 'cxw-guide-line cxw-guide-muted', text: sentence })));
  return el('div', { class: 'cxw-panel-body' }, [panelIntro('Let people decide what they share.'), groupLabel('consent style', false), style.root, guide]);
}
