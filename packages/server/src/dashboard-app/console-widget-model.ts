import { widgetThemeSchema } from '../../../shared/src/schemas';
import {
  WIDGET_THEME_PRO_FIELDS,
  defaultWidgetTheme,
  widgetThemePatchTouchesProFields
} from '../../../shared/src/widget-theme';
import type { WidgetTheme, WidgetThemePatch } from '@testosaurus/shared';

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const HEX_ERROR = 'Use a 6-digit hex color like #4ade80';
export const MAX_TAGS = 6;
export const TAGS_FULL = 'Up to 6 tags.';
export const TAG_INVALID = 'Use letters, numbers, dashes, or underscores.';
export const TAG_DUPLICATE = 'That tag already exists.';
export const WORDING_INCOMPLETE = 'Fill in every wording field to save.';
export const DISCARDED_TEXT = 'Draft discarded. Your saved configuration is restored.';
export const RESET_TEXT = 'Defaults are ready to preview. Save to apply them.';
export const PRO_PREVIEW_TEXT = "Pro changes stay a preview and aren't applied to your site.";
export const UPGRADE_NEEDED_TEXT = 'Full widget customisation needs Pro. See plans ↗.';
export const MEMBER_UPGRADE_TEXT = 'Ask the workspace owner to upgrade.';

export const ACCENT_PRESETS: readonly string[] = [
  '#4ade80',
  '#22d3ee',
  '#38bdf8',
  '#818cf8',
  '#a78bfa',
  '#f472b6',
  '#fb7185',
  '#fb923c',
  '#facc15',
  '#34d399',
  '#94a3b8'
];

export interface LauncherOption {
  value: WidgetTheme['launcher'];
  name: string;
  description: string;
}

export const LAUNCHER_OPTIONS: readonly LauncherOption[] = [
  { value: 'dino', name: 'Testo', description: 'A little character. The original peek.' },
  { value: 'bubble', name: 'Bubble', description: 'A quiet, compact invitation.' },
  { value: 'pill', name: 'Feedback pill', description: 'A clear label. Easy to discover.' }
];

export type WordingField = 'title' | 'placeholder' | 'welcomeMessage' | 'buttonLabel';

export interface WordingSpec {
  field: WordingField;
  id: string;
  label: string;
  limit: number;
}

function limitOf(schema: { maxLength: number | null }): number {
  return schema.maxLength ?? 0;
}

export const WORDING_FIELDS: readonly WordingSpec[] = [
  { field: 'title', id: 'cxw-title', label: 'title', limit: limitOf(widgetThemeSchema.shape.title) },
  { field: 'placeholder', id: 'cxw-placeholder', label: 'placeholder', limit: limitOf(widgetThemeSchema.shape.placeholder) },
  { field: 'welcomeMessage', id: 'cxw-welcome', label: 'welcome message', limit: limitOf(widgetThemeSchema.shape.welcomeMessage) },
  { field: 'buttonLabel', id: 'cxw-button-label', label: 'button label', limit: limitOf(widgetThemeSchema.shape.buttonLabel) }
];

export const TAG_LABEL_LIMIT: number = (() => {
  const tagSchema = widgetThemeSchema.shape.tags.element.shape.label;
  return limitOf(tagSchema);
})();

export function cloneTheme(value: WidgetTheme): WidgetTheme {
  return { ...value, tags: value.tags.map((tag) => ({ ...tag })) };
}

export function defaultTheme(): WidgetTheme {
  return cloneTheme(defaultWidgetTheme);
}

export function keepProPreview(seed: WidgetTheme, draft: WidgetTheme): WidgetTheme {
  return {
    ...cloneTheme(seed),
    accentColor: draft.accentColor,
    title: draft.title,
    placeholder: draft.placeholder,
    welcomeMessage: draft.welcomeMessage,
    buttonLabel: draft.buttonLabel,
    tags: draft.tags.map((tag) => ({ ...tag }))
  };
}

export function diffThemePatch(seed: WidgetTheme, draft: WidgetTheme): WidgetThemePatch {
  const patch: WidgetThemePatch = {};
  if (draft.accentColor !== seed.accentColor) patch.accentColor = draft.accentColor;
  if (draft.position !== seed.position) patch.position = draft.position;
  if (draft.launcher !== seed.launcher) patch.launcher = draft.launcher;
  if (draft.surface !== seed.surface) patch.surface = draft.surface;
  if (draft.consentStyle !== seed.consentStyle) patch.consentStyle = draft.consentStyle;
  if (draft.title !== seed.title) patch.title = draft.title;
  if (draft.placeholder !== seed.placeholder) patch.placeholder = draft.placeholder;
  if (draft.welcomeMessage !== seed.welcomeMessage) patch.welcomeMessage = draft.welcomeMessage;
  if (draft.buttonLabel !== seed.buttonLabel) patch.buttonLabel = draft.buttonLabel;
  if (JSON.stringify(draft.tags) !== JSON.stringify(seed.tags)) patch.tags = draft.tags.map((tag) => ({ ...tag }));
  return patch;
}

export function freeOnlyPatch(patch: WidgetThemePatch): WidgetThemePatch {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!(WIDGET_THEME_PRO_FIELDS as readonly string[]).includes(key)) out[key] = value;
  }
  return out as WidgetThemePatch;
}

export function deriveTagId(label: string): string {
  return label.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
}

export interface TagAddState {
  disabled: boolean;
  error: string;
}

export function tagAddState(tags: ReadonlyArray<{ id: string; label: string }>, rawLabel: string): TagAddState {
  const label = rawLabel.trim();
  if (!label) return { disabled: true, error: '' };
  if (tags.length >= MAX_TAGS) return { disabled: true, error: TAGS_FULL };
  const id = deriveTagId(label);
  if (!id) return { disabled: true, error: TAG_INVALID };
  if (tags.some((tag) => tag.id === id)) return { disabled: true, error: TAG_DUPLICATE };
  return { disabled: false, error: '' };
}

export function wordingError(label: string, value: string): string | null {
  if (value) return null;
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} is required.`;
}

export function isWordingIncomplete(draft: WidgetTheme): boolean {
  return WORDING_FIELDS.some((spec) => !draft[spec.field]);
}

export function isHexColor(value: string): boolean {
  return HEX_COLOR_PATTERN.test(value);
}

export function sameColor(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

export function launcherName(launcher: WidgetTheme['launcher']): string {
  return LAUNCHER_OPTIONS.find((option) => option.value === launcher)?.name ?? 'Testo';
}

export function previewCaption(draft: WidgetTheme): string {
  const side = draft.position === 'bottom-right' ? 'bottom right' : 'bottom left';
  return `${launcherName(draft.launcher)} launcher · ${side} · ${draft.surface} surface`;
}

export interface DraftInput {
  seeded: WidgetTheme;
  draft: WidgetTheme;
  savedBranding: boolean;
  showBranding: boolean;
  isFree: boolean;
}

export interface DraftState {
  patch: WidgetThemePatch;
  brandingChanged: boolean;
  dirty: boolean;
  freeChanged: boolean;
  proChanged: boolean;
  wordingIncomplete: boolean;
}

export function draftState(input: DraftInput): DraftState {
  const patch = diffThemePatch(input.seeded, input.draft);
  const brandingChanged = input.savedBranding !== input.showBranding;
  return {
    patch,
    brandingChanged,
    dirty: Object.keys(patch).length > 0 || brandingChanged,
    freeChanged: Object.keys(freeOnlyPatch(patch)).length > 0,
    proChanged: widgetThemePatchTouchesProFields(patch) || brandingChanged,
    wordingIncomplete: isWordingIncomplete(input.draft)
  };
}

export type ActionMode = 'paid' | 'free' | 'free-pro';

export interface ActionView {
  mode: ActionMode;
  canSave: boolean;
  canSaveBasics: boolean;
  hint: string | null;
}

export function actionView(isFree: boolean, state: DraftState): ActionView {
  if (!isFree) {
    return {
      mode: 'paid',
      canSave: !state.wordingIncomplete && (state.freeChanged || state.proChanged),
      canSaveBasics: false,
      hint: state.wordingIncomplete ? WORDING_INCOMPLETE : null
    };
  }
  if (state.proChanged) {
    return { mode: 'free-pro', canSave: false, canSaveBasics: state.freeChanged, hint: PRO_PREVIEW_TEXT };
  }
  return { mode: 'free', canSave: state.freeChanged, canSaveBasics: false, hint: null };
}

export interface SaveBody {
  patch: WidgetThemePatch;
  branding: boolean | undefined;
}

export function saveBody(isFree: boolean, state: DraftState, showBranding: boolean): SaveBody {
  if (isFree) return { patch: freeOnlyPatch(state.patch), branding: undefined };
  return { patch: state.patch, branding: state.brandingChanged ? showBranding : undefined };
}

export function themeAfterSave(isFree: boolean, saved: WidgetTheme, draft: WidgetTheme): WidgetTheme {
  return isFree ? keepProPreview(saved, draft) : cloneTheme(saved);
}

export function brandingAfterReset(defaults: boolean, isOwner: boolean, savedBranding: boolean): boolean {
  return defaults && isOwner ? true : savedBranding;
}
