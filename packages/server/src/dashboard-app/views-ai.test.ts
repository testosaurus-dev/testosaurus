// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MODEL_ID, modelCatalog } from '@testosaurus/shared';
import type { ModelCatalogModel } from './api';

const MODELS: ModelCatalogModel[] = [
  { id: 'acme/big', label: 'Big Model', owner: 'acme', inMicrosPerTok: 9000, outMicrosPerTok: 36000, vision: false, structuredOutput: true, free: false },
  { id: 'acme/tiny-vision', label: 'Tiny Vision', owner: 'acme', inMicrosPerTok: 100, outMicrosPerTok: 400, vision: true, structuredOutput: true, free: false },
  { id: 'zenith/cheap-vision', label: 'Cheap Vision', owner: 'zenith', inMicrosPerTok: 50, outMicrosPerTok: 200, vision: true, structuredOutput: false, free: false },
  { id: 'zenith/deep', label: 'Deep One', owner: 'zenith', inMicrosPerTok: 500, outMicrosPerTok: 2000, vision: false, structuredOutput: true, free: false },
  { id: 'zenith/text-only', label: 'Text Only', owner: 'zenith', inMicrosPerTok: 10, outMicrosPerTok: 20, vision: false, structuredOutput: false, free: false }
];

afterEach(() => {
  vi.restoreAllMocks();
  for (const el of Array.from(document.body.querySelectorAll('div:not(#root), section'))) el.remove();
});

describe('settings AI section helpers', () => {
  let ai: typeof import('./views-ai');

  beforeAll(async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    ai = await import('./views-ai');
  });

  it('slugifies labels to kebab-case and dedupes', () => {
    expect(ai.slugify('Bug Investigator!')).toBe('bug-investigator');
    expect(ai.slugify('  Multi  Space -- name ')).toBe('multi-space-name');
  });

  it('round-trips stored ai_settings and drops category rules pointing at unknown roles', () => {
    const parsed = ai.parseAiSettings(JSON.stringify({
      default: 'zenith/text-only',
      vision: 'acme/tiny-vision',
      roles: [{ slug: 'bug-investigator', label: 'Bug investigator', model: 'acme/big' }],
      categories: { bug: 'bug-investigator', idea: 'ghost-role' }
    }));
    expect(parsed.default).toBe('zenith/text-only');
    expect(parsed.vision).toBe('acme/tiny-vision');
    expect(parsed.roles).toEqual([{ slug: 'bug-investigator', label: 'Bug investigator', model: 'acme/big' }]);
    expect(parsed.categories).toEqual({ bug: 'bug-investigator' });
  });

  it('falls back to an empty draft for missing or corrupt ai_settings', () => {
    expect(ai.parseAiSettings(null).roles).toEqual([]);
    expect(ai.parseAiSettings('not-json{').default).toBe('');
  });

  it('auto-assigns default, cheapest vision-capable structured-output model, and a deep-analysis role', () => {
    const draft = { defaultModel: '', visionModel: '', roles: [] as Array<{ label: string; model: string }>, categories: { bug: '', confusing: '', idea: '', other: '' } };
    ai.autoAssignDraft(draft, 'acme/big', MODELS);
    expect(draft.defaultModel).toBe('acme/big');
    expect(draft.visionModel).toBe('acme/tiny-vision');
    expect(draft.roles).toHaveLength(1);
    expect(draft.roles[0].label).toBe('Deep analysis');
    expect(draft.roles[0].model).toBe('zenith/deep');
  });

  describe('auto-assign with a large catalog', () => {
    function model(id: string, price: number, over: Partial<ModelCatalogModel> = {}): ModelCatalogModel {
      return { id, label: id, owner: id.split('/')[0], inMicrosPerTok: price, outMicrosPerTok: price * 4, vision: false, structuredOutput: true, free: false, ...over };
    }

    function emptyDraft() {
      return { defaultModel: '', visionModel: '', roles: [] as Array<{ label: string; model: string }>, categories: { bug: '', confusing: '', idea: '', other: '' } };
    }

    const catalog = [
      model('openai/gpt-4o-mini', 138, { vision: true }),
      model('obscure/tiny', 1),
      model('obscure/tiny-vision', 2, { vision: true }),
      model('sakana/fugu', 3),
      model('google/gemini-flash', 300, { vision: true }),
      model('anthropic/haiku', 800, { vision: true }),
      model('openai/unstructured', 5, { structuredOutput: false })
    ];

    it('picks the cheapest well-known structured-output model for the role, not the cheapest obscure one', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'openai/gpt-4o-mini', catalog);
      expect(draft.roles).toHaveLength(1);
      expect(draft.roles[0].model).toBe('google/gemini-flash');
    });

    it('does not give the role a well-known model that costs less than the server default', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'openai/gpt-4o-mini', [...catalog, model('mistral/nemo', 5), model('google/gemini-lite', 20)]);
      expect(draft.roles[0].model).toBe('google/gemini-flash');
    });

    it('accepts a well-known model that costs exactly what the server default costs', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'openai/gpt-4o-mini', [...catalog, model('mistral/same-price', 138)]);
      expect(draft.roles[0].model).toBe('mistral/same-price');
    });

    it('falls back to the cheapest well-known model when none costs as much as the server default', () => {
      const draft = emptyDraft();
      const expensiveDefault = [model('openai/flagship', 5000, { vision: true }), model('mistral/nemo', 5), model('google/gemini-flash', 300), model('obscure/tiny', 1)];
      ai.autoAssignDraft(draft, 'openai/flagship', expensiveDefault);
      expect(draft.roles[0].model).toBe('mistral/nemo');
    });

    it('uses the server default as the vision model when it can see images', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'openai/gpt-4o-mini', catalog);
      expect(draft.defaultModel).toBe('openai/gpt-4o-mini');
      expect(draft.visionModel).toBe('openai/gpt-4o-mini');
    });

    it('prefers a well-known vision model over a cheaper obscure one when the default cannot see images', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'obscure/tiny', catalog);
      expect(draft.visionModel).toBe('openai/gpt-4o-mini');
      expect(draft.roles[0].model).toBe('google/gemini-flash');
    });

    it('never picks an unstructured model while a structured one remains', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'openai/gpt-4o-mini', catalog.filter((entry) => entry.id !== 'google/gemini-flash' && entry.id !== 'anthropic/haiku'));
      expect(draft.roles[0].model).toBe('obscure/tiny');
    });

    it('works when the server default is not in the catalog', () => {
      const draft = emptyDraft();
      ai.autoAssignDraft(draft, 'ghost/model', catalog);
      expect(draft.defaultModel).toBe('ghost/model');
      expect(draft.visionModel).toBe('openai/gpt-4o-mini');
      expect(draft.roles[0].model).toBe('google/gemini-flash');
    });
  });

  describe('auto-assign with the real catalog', () => {
    const catalog = modelCatalog();

    function assigned() {
      const draft = { defaultModel: '', visionModel: '', roles: [] as Array<{ label: string; model: string }>, categories: { bug: '', confusing: '', idea: '', other: '' } };
      ai.autoAssignDraft(draft, DEFAULT_MODEL_ID, catalog);
      return draft;
    }

    function priceOf(id: string): number {
      const entry = catalog.find((model) => model.id === id)!;
      return entry.inMicrosPerTok + entry.outMicrosPerTok;
    }

    it('keeps the server default as the default and vision model', () => {
      const draft = assigned();
      expect(draft.defaultModel).toBe(DEFAULT_MODEL_ID);
      expect(draft.visionModel).toBe(DEFAULT_MODEL_ID);
    });

    it('gives the deep analysis role a well-known structured-output model that is no cheaper than the server default', () => {
      const draft = assigned();
      expect(draft.roles).toHaveLength(1);
      expect(draft.roles[0].label).toBe('Deep analysis');
      const role = catalog.find((model) => model.id === draft.roles[0].model)!;
      expect(role).toBeDefined();
      expect(['openai', 'anthropic', 'google', 'mistral']).toContain(role.owner);
      expect(role.structuredOutput).toBe(true);
      expect(role.id).not.toBe(DEFAULT_MODEL_ID);
      expect(priceOf(role.id)).toBeGreaterThanOrEqual(priceOf(DEFAULT_MODEL_ID) - 1e-9);
    });
  });

  it('builds a payload with unique slugs and category rules that reference saved roles', () => {
    const draft = {
      defaultModel: 'zenith/text-only',
      visionModel: '',
      roles: [
        { label: 'Bug Investigator', model: 'acme/big' },
        { label: 'bug investigator!!', model: 'zenith/cheap-vision' },
        { label: 'No model yet', model: '' }
      ],
      categories: { bug: 'bug-investigator', confusing: 'ghost', idea: '', other: 'bug-investigator' }
    };
    const payload = ai.buildAiSettingsPayload(draft);
    expect(payload.default).toBe('zenith/text-only');
    expect(payload.vision).toBeNull();
    expect(payload.roles).toEqual([
      { slug: 'bug-investigator', label: 'Bug Investigator', model: 'acme/big' },
      { slug: 'bug-investigator-2', label: 'bug investigator!!', model: 'zenith/cheap-vision' }
    ]);
    expect(payload.categories).toEqual({ bug: 'bug-investigator', other: 'bug-investigator' });
  });

  it('prices a typical report at 1500 tokens in and 300 out, with the 5 percent margin', () => {
    const tiny = MODELS.find((entry) => entry.id === 'acme/tiny-vision')!;
    expect(ai.estimateReportMicros(tiny)).toBe(Math.round((1500 * 100 + 300 * 400) * 1.05));
    expect(ai.estimateReportMicros(tiny)).toBe(283_500);
  });

  it('prices the worst call at 16000 tokens in and 4000 out, with the 5 percent margin', () => {
    const tiny = MODELS.find((entry) => entry.id === 'acme/tiny-vision')!;
    expect(ai.worstCallMicros(tiny)).toBe(Math.round((16_000 * 100 + 4_000 * 400) * 1.05));
    expect(ai.worstCallMicros(tiny)).toBe(3_360_000);
  });
});
