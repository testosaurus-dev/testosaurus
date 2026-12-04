import { describe, expect, it } from 'vitest';
import { defaultWidgetTheme, resolveWidgetTheme, stripProWidgetThemeFields, widgetThemePatchTouchesOnlyFreeFields, widgetThemePatchTouchesProFields, WIDGET_THEME_FREE_FIELDS, WIDGET_THEME_PRO_FIELDS, type FreeWidgetThemeField, type ProWidgetThemeField } from './widget-theme';
import { widgetThemeSchema, type WidgetTheme } from './schemas';

const validTheme: WidgetTheme = {
  accentColor: '#22d3ee',
  position: 'bottom-left',
  launcher: 'bubble',
  surface: 'light',
  consentStyle: 'wizard',
  title: 'Report an issue',
  placeholder: 'Tell us what broke',
  welcomeMessage: 'We read everything.',
  buttonLabel: 'Submit',
  tags: [
    { id: 'bug', label: 'bug' },
    { id: 'slow', label: 'slow' }
  ]
};

describe('widgetThemeSchema', () => {
  it('accepts a valid full theme', () => {
    expect(widgetThemeSchema.safeParse(validTheme).success).toBe(true);
  });

  it('rejects non-hex accent colors', () => {
    expect(widgetThemeSchema.safeParse({ ...validTheme, accentColor: 'red' }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, accentColor: '#xyz123' }).success).toBe(false);
  });

  it('rejects 7-digit hex accent colors', () => {
    expect(widgetThemeSchema.safeParse({ ...validTheme, accentColor: '#4ade800' }).success).toBe(false);
  });

  it('rejects bad tag ids', () => {
    expect(widgetThemeSchema.safeParse({ ...validTheme, tags: [{ id: 'Bug!', label: 'bug' }] }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, tags: [{ id: 'UPPER', label: 'bug' }] }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, tags: [{ id: 'a'.repeat(25), label: 'bug' }] }).success).toBe(false);
  });

  it('rejects more than 6 tags', () => {
    const tags = Array.from({ length: 7 }, (_, i) => ({ id: `tag-${i}`, label: `tag ${i}` }));
    expect(widgetThemeSchema.safeParse({ ...validTheme, tags }).success).toBe(false);
  });

  it('rejects invalid consent styles', () => {
    expect(widgetThemeSchema.safeParse({ ...validTheme, consentStyle: 'inline' }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, consentStyle: 'modal' }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, consentStyle: 1 }).success).toBe(false);
  });

  it('rejects empty and oversize wording', () => {
    expect(widgetThemeSchema.safeParse({ ...validTheme, title: '' }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, title: 'a'.repeat(61) }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, placeholder: 'a'.repeat(201) }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, welcomeMessage: 'a'.repeat(121) }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...validTheme, buttonLabel: 'a'.repeat(31) }).success).toBe(false);
  });
});

describe('defaultWidgetTheme', () => {
  it("matches today's widget copy exactly", () => {
    expect(defaultWidgetTheme).toEqual({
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
    });
  });
});

describe('resolveWidgetTheme', () => {
  it('returns the default theme for an empty patch', () => {
    expect(resolveWidgetTheme({})).toEqual(defaultWidgetTheme);
  });

  it('merges a valid partial over the defaults', () => {
    const resolved = resolveWidgetTheme({ accentColor: '#22d3ee', position: 'bottom-left' });
    expect(resolved.accentColor).toBe('#22d3ee');
    expect(resolved.position).toBe('bottom-left');
    expect(resolved.launcher).toBe(defaultWidgetTheme.launcher);
    expect(resolved.surface).toBe(defaultWidgetTheme.surface);
    expect(resolved.title).toBe(defaultWidgetTheme.title);
    expect(resolved.tags).toEqual(defaultWidgetTheme.tags);
  });

  it('returns the default theme for garbage input without throwing', () => {
    expect(resolveWidgetTheme('nonsense')).toEqual(defaultWidgetTheme);
    expect(resolveWidgetTheme(null)).toEqual(defaultWidgetTheme);
    expect(resolveWidgetTheme({ accentColor: 42 })).toEqual(defaultWidgetTheme);
  });

  it('drops unknown keys', () => {
    const resolved = resolveWidgetTheme({ title: 'Hi there', unknownKey: 'value' }) as Record<string, unknown>;
    expect(resolved.title).toBe('Hi there');
    expect(resolved.unknownKey).toBeUndefined();
    expect('unknownKey' in resolved).toBe(false);
  });

  it('ignores explicitly undefined values', () => {
    const resolved = resolveWidgetTheme({ title: undefined });
    expect(resolved.title).toBe(defaultWidgetTheme.title);
  });

  it('replaces only the invalid fields of a stored theme with defaults', () => {
    const resolved = resolveWidgetTheme({ ...validTheme, title: '   ', buttonLabel: '', accentColor: 'teal' });
    expect(resolved).toEqual({ ...validTheme, title: defaultWidgetTheme.title, buttonLabel: defaultWidgetTheme.buttonLabel, accentColor: defaultWidgetTheme.accentColor });
  });

  it('trims stored wording', () => {
    expect(resolveWidgetTheme({ title: '  Report a bug  ' }).title).toBe('Report a bug');
  });
});

describe('stripProWidgetThemeFields', () => {
  it('keeps free fields and resets pro fields to defaults', () => {
    const stripped = stripProWidgetThemeFields(validTheme);
    expect(stripped.position).toBe('bottom-left');
    expect(stripped.surface).toBe('light');
    expect(stripped.launcher).toBe('bubble');
    expect(stripped.consentStyle).toBe('wizard');
    expect(stripped.accentColor).toBe(defaultWidgetTheme.accentColor);
    expect(stripped.title).toBe(defaultWidgetTheme.title);
    expect(stripped.placeholder).toBe(defaultWidgetTheme.placeholder);
    expect(stripped.welcomeMessage).toBe(defaultWidgetTheme.welcomeMessage);
    expect(stripped.buttonLabel).toBe(defaultWidgetTheme.buttonLabel);
    expect(stripped.tags).toEqual(defaultWidgetTheme.tags);
  });

  it('does not mutate the input theme', () => {
    const input = { ...validTheme, tags: [{ id: 'slow', label: 'slow' }] };
    stripProWidgetThemeFields(input);
    expect(input.title).toBe('Report an issue');
    expect(input.tags).toEqual([{ id: 'slow', label: 'slow' }]);
  });
});

describe('tier field helpers', () => {
  it('exposes the free and pro field lists', () => {
    expect(WIDGET_THEME_FREE_FIELDS).toEqual(['position', 'surface', 'launcher', 'consentStyle']);
    expect(WIDGET_THEME_PRO_FIELDS).toEqual(['accentColor', 'title', 'placeholder', 'welcomeMessage', 'buttonLabel', 'tags']);
    const free: FreeWidgetThemeField = 'position';
    const pro: ProWidgetThemeField = 'tags';
    expect(free).toBe('position');
    expect(pro).toBe('tags');
  });

  it('detects pro field touches', () => {
    expect(widgetThemePatchTouchesProFields({ position: 'bottom-left' })).toBe(false);
    expect(widgetThemePatchTouchesProFields({ accentColor: '#22d3ee' })).toBe(true);
    expect(widgetThemePatchTouchesProFields({ title: 'Hi' })).toBe(true);
    expect(widgetThemePatchTouchesProFields({})).toBe(false);
  });

  it('detects free-only patches', () => {
    expect(widgetThemePatchTouchesOnlyFreeFields({ position: 'bottom-left' })).toBe(true);
    expect(widgetThemePatchTouchesOnlyFreeFields({ accentColor: '#22d3ee' })).toBe(false);
    expect(widgetThemePatchTouchesOnlyFreeFields({})).toBe(true);
  });
});
