import { describe, expect, it } from 'vitest';
import { defaultWidgetTheme } from '@testosaurus/shared';
import type { WidgetTheme } from '@testosaurus/shared';
import {
  ACCENT_PRESETS,
  LAUNCHER_OPTIONS,
  TAG_LABEL_LIMIT,
  WORDING_FIELDS,
  actionView,
  brandingAfterReset,
  cloneTheme,
  deriveTagId,
  diffThemePatch,
  draftState,
  freeOnlyPatch,
  isHexColor,
  isWordingIncomplete,
  keepProPreview,
  previewCaption,
  sameColor,
  saveBody,
  tagAddState,
  themeAfterSave,
  wordingError
} from './console-widget-model';

function theme(over: Partial<WidgetTheme> = {}): WidgetTheme {
  return cloneTheme({ ...defaultWidgetTheme, ...over, tags: over.tags ?? defaultWidgetTheme.tags });
}

function input(over: Partial<WidgetTheme>, isFree: boolean, branding = { saved: true, shown: true }) {
  return { seeded: theme(), draft: theme(over), savedBranding: branding.saved, showBranding: branding.shown, isFree };
}

describe('constants', () => {
  it('lists the 11 accent swatches, the three launchers and the schema limits', () => {
    expect(ACCENT_PRESETS).toHaveLength(11);
    expect(LAUNCHER_OPTIONS.map((option) => option.name)).toEqual(['Testo', 'Bubble', 'Feedback pill']);
    expect(LAUNCHER_OPTIONS.map((option) => option.value)).toEqual(['dino', 'bubble', 'pill']);
    expect(WORDING_FIELDS.map((spec) => [spec.field, spec.limit])).toEqual([
      ['title', 60],
      ['placeholder', 200],
      ['welcomeMessage', 120],
      ['buttonLabel', 30]
    ]);
    expect(TAG_LABEL_LIMIT).toBe(20);
  });
});

describe('theme helpers', () => {
  it('clones the tags so a draft never edits the seed', () => {
    const seed = theme();
    const copy = cloneTheme(seed);
    copy.tags[0].label = 'changed';
    expect(seed.tags[0].label).toBe('bug');
  });

  it('diffs only the changed fields and compares tags by value', () => {
    const seed = theme();
    expect(diffThemePatch(seed, theme())).toEqual({});
    expect(diffThemePatch(seed, theme({ accentColor: '#22d3ee', surface: 'light' }))).toEqual({ accentColor: '#22d3ee', surface: 'light' });
    expect(diffThemePatch(seed, theme({ tags: seed.tags.map((tag) => ({ ...tag })) }))).toEqual({});
    const withTag = theme({ tags: [...seed.tags, { id: 'ux', label: 'ux' }] });
    expect(diffThemePatch(seed, withTag).tags).toHaveLength(4);
  });

  it('keeps only the free fields in a free patch', () => {
    expect(freeOnlyPatch({ position: 'bottom-left', consentStyle: 'prompts', accentColor: '#22d3ee', title: 'x', tags: [] })).toEqual({ position: 'bottom-left', consentStyle: 'prompts' });
  });

  it('keeps the Pro preview of the draft on top of the saved free fields', () => {
    const saved = theme({ position: 'bottom-left' });
    const draft = theme({ position: 'bottom-right', accentColor: '#22d3ee', title: 'Hi', tags: [{ id: 'ux', label: 'ux' }] });
    const kept = keepProPreview(saved, draft);
    expect(kept.position).toBe('bottom-left');
    expect(kept.accentColor).toBe('#22d3ee');
    expect(kept.title).toBe('Hi');
    expect(kept.tags).toEqual([{ id: 'ux', label: 'ux' }]);
  });

  it('takes the server theme for paid and keeps the preview for free after a save', () => {
    const saved = theme({ surface: 'light' });
    const draft = theme({ accentColor: '#22d3ee' });
    expect(themeAfterSave(false, saved, draft).accentColor).toBe(defaultWidgetTheme.accentColor);
    expect(themeAfterSave(true, saved, draft).accentColor).toBe('#22d3ee');
    expect(themeAfterSave(true, saved, draft).surface).toBe('light');
  });
});

describe('tags', () => {
  it('derives a slug id', () => {
    expect(deriveTagId('  Big Idea! ')).toBe('big-idea');
    expect(deriveTagId('a_b-c')).toBe('a_b-c');
    expect(deriveTagId('!!!')).toBe('');
  });

  it('disables add for an empty label without an error', () => {
    expect(tagAddState([], '   ')).toEqual({ disabled: true, error: '' });
  });

  it('names the three errors', () => {
    const six = Array.from({ length: 6 }, (_, index) => ({ id: `t${index}`, label: `t${index}` }));
    expect(tagAddState(six, 'more')).toEqual({ disabled: true, error: 'Up to 6 tags.' });
    expect(tagAddState([], '!!!')).toEqual({ disabled: true, error: 'Use letters, numbers, dashes, or underscores.' });
    expect(tagAddState([{ id: 'bug', label: 'bug' }], 'Bug')).toEqual({ disabled: true, error: 'That tag already exists.' });
    expect(tagAddState([{ id: 'bug', label: 'bug' }], 'idea')).toEqual({ disabled: false, error: '' });
  });
});

describe('wording and hex', () => {
  it('words a required error in sentence case', () => {
    expect(wordingError('welcome message', '')).toBe('Welcome message is required.');
    expect(wordingError('title', 'x')).toBeNull();
  });

  it('flags any empty wording field', () => {
    expect(isWordingIncomplete(theme())).toBe(false);
    expect(isWordingIncomplete(theme({ buttonLabel: '' }))).toBe(true);
  });

  it('accepts only 6-digit hex and compares colours case-insensitively', () => {
    expect(isHexColor('#4ADE80')).toBe(true);
    expect(isHexColor('#4ade8')).toBe(false);
    expect(isHexColor('4ade80')).toBe(false);
    expect(sameColor('#4ADE80', '#4ade80')).toBe(true);
    expect(sameColor('#4ade80', '#22d3ee')).toBe(false);
  });
});

describe('caption', () => {
  it('names the launcher, side and surface', () => {
    expect(previewCaption(theme())).toBe('Testo launcher · bottom right · dark surface');
    expect(previewCaption(theme({ launcher: 'pill', position: 'bottom-left', surface: 'light' }))).toBe('Feedback pill launcher · bottom left · light surface');
  });
});

describe('save state', () => {
  it('is clean with no change', () => {
    const state = draftState(input({}, false));
    expect(state).toMatchObject({ dirty: false, freeChanged: false, proChanged: false, wordingIncomplete: false });
  });

  it('separates free from pro changes and counts branding as pro', () => {
    expect(draftState(input({ position: 'bottom-left' }, true))).toMatchObject({ dirty: true, freeChanged: true, proChanged: false });
    expect(draftState(input({ accentColor: '#22d3ee' }, true))).toMatchObject({ dirty: true, freeChanged: false, proChanged: true });
    expect(draftState(input({}, false, { saved: true, shown: false }))).toMatchObject({ dirty: true, brandingChanged: true, proChanged: true, freeChanged: false });
  });

  it('paid: save is off with nothing changed or a wording field empty, with the hint', () => {
    expect(actionView(false, draftState(input({}, false)))).toMatchObject({ mode: 'paid', canSave: false, hint: null });
    expect(actionView(false, draftState(input({ accentColor: '#22d3ee' }, false)))).toMatchObject({ canSave: true, hint: null });
    expect(actionView(false, draftState(input({ title: '' }, false)))).toMatchObject({ canSave: false, hint: 'Fill in every wording field to save.' });
  });

  it('free: a Pro change turns the actions into see plans plus save basics', () => {
    const proOnly = actionView(true, draftState(input({ accentColor: '#22d3ee' }, true)));
    expect(proOnly).toMatchObject({ mode: 'free-pro', canSave: false, canSaveBasics: false, hint: "Pro changes stay a preview and aren't applied to your site." });
    const both = actionView(true, draftState(input({ accentColor: '#22d3ee', surface: 'light' }, true)));
    expect(both).toMatchObject({ mode: 'free-pro', canSaveBasics: true });
    expect(actionView(true, draftState(input({ surface: 'light' }, true)))).toMatchObject({ mode: 'free', canSave: true, hint: null });
    expect(actionView(true, draftState(input({}, true)))).toMatchObject({ mode: 'free', canSave: false });
  });

  it('free: an empty wording field is a Pro preview and never blocks the basics', () => {
    expect(actionView(true, draftState(input({ title: '', surface: 'light' }, true))).canSaveBasics).toBe(true);
  });

  it('paid sends the full patch and branding only when it changed', () => {
    const changed = draftState(input({ accentColor: '#22d3ee', position: 'bottom-left' }, false, { saved: true, shown: false }));
    expect(saveBody(false, changed, false)).toEqual({ patch: { accentColor: '#22d3ee', position: 'bottom-left' }, branding: false });
    const same = draftState(input({ accentColor: '#22d3ee' }, false));
    expect(saveBody(false, same, true)).toEqual({ patch: { accentColor: '#22d3ee' }, branding: undefined });
  });

  it('free sends the free-only patch and never branding', () => {
    const state = draftState(input({ accentColor: '#22d3ee', position: 'bottom-left' }, true, { saved: true, shown: false }));
    expect(saveBody(true, state, false)).toEqual({ patch: { position: 'bottom-left' }, branding: undefined });
  });

  it('reset restores owner branding to shown and leaves a member on the saved choice', () => {
    expect(brandingAfterReset(true, true, false)).toBe(true);
    expect(brandingAfterReset(true, false, false)).toBe(false);
    expect(brandingAfterReset(false, true, false)).toBe(false);
  });
});
