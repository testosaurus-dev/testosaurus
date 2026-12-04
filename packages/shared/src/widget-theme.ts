import { widgetThemeSchema, type WidgetTheme, type WidgetThemePatch } from './schemas';

export const WIDGET_THEME_FREE_FIELDS = ['position', 'surface', 'launcher', 'consentStyle'] as const;
export type FreeWidgetThemeField = (typeof WIDGET_THEME_FREE_FIELDS)[number];

export const WIDGET_THEME_PRO_FIELDS = ['accentColor', 'title', 'placeholder', 'welcomeMessage', 'buttonLabel', 'tags'] as const;
export type ProWidgetThemeField = (typeof WIDGET_THEME_PRO_FIELDS)[number];

export const defaultWidgetTheme: WidgetTheme = {
  accentColor: '#4ade80',
  position: 'bottom-right',
  launcher: 'dino',
  surface: 'dark',
  consentStyle: 'wizard',
  title: 'Report a problem',
  placeholder: 'What happened? What frustrated you?',
  welcomeMessage: "Have feedback? Testo's listening.",
  buttonLabel: 'Send',
  tags: [
    { id: 'bug', label: 'bug' },
    { id: 'confusing', label: 'confusing' },
    { id: 'idea', label: 'idea' }
  ]
};

function cloneDefaultWidgetTheme(): WidgetTheme {
  return {
    ...defaultWidgetTheme,
    tags: defaultWidgetTheme.tags.map((tag) => ({ ...tag }))
  };
}

export function resolveWidgetTheme(partial: unknown): WidgetTheme {
  const theme: Record<string, unknown> = cloneDefaultWidgetTheme();
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) return theme as WidgetTheme;
  const stored = partial as Record<string, unknown>;
  for (const [field, schema] of Object.entries(widgetThemeSchema.shape)) {
    if (stored[field] === undefined) continue;
    const parsed = schema.safeParse(stored[field]);
    if (parsed.success) theme[field] = parsed.data;
  }
  return theme as WidgetTheme;
}

export function stripProWidgetThemeFields(theme: WidgetTheme): WidgetTheme {
  return {
    ...theme,
    accentColor: defaultWidgetTheme.accentColor,
    title: defaultWidgetTheme.title,
    placeholder: defaultWidgetTheme.placeholder,
    welcomeMessage: defaultWidgetTheme.welcomeMessage,
    buttonLabel: defaultWidgetTheme.buttonLabel,
    tags: defaultWidgetTheme.tags.map((tag) => ({ ...tag }))
  };
}

export function widgetThemePatchTouchesProFields(patch: WidgetThemePatch): boolean {
  return WIDGET_THEME_PRO_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(patch, field));
}

export function widgetThemePatchTouchesOnlyFreeFields(patch: WidgetThemePatch): boolean {
  return !widgetThemePatchTouchesProFields(patch);
}
