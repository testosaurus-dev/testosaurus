import type { AiCategory, AiRoleSetting, AiSettingsPatch, CodingRoleSetting, ModelCatalogModel } from './api';

const TYPICAL_IN_TOKENS = 1500;
const TYPICAL_OUT_TOKENS = 300;
const MAX_PROMPT_CHARS = 64_000;
const CHARS_PER_TOKEN = 4;
const WORST_IN_TOKENS = MAX_PROMPT_CHARS / CHARS_PER_TOKEN;
const WORST_OUT_TOKENS = 4_000;
const PRICE_MULTIPLIER = 1.05;
const AI_CATEGORIES: AiCategory[] = ['bug', 'confusing', 'idea', 'other'];

interface RoleDraft extends Omit<AiRoleSetting, 'slug'> {
  slug?: string;
}

interface AiRoutingDraft {
  defaultModel: string;
  visionModel: string;
  roles: RoleDraft[];
  categories: Record<AiCategory, string>;
}

export function slugify(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function uniqueSlug(base: string, taken: Set<string>): string {
  if (!base) return uniqueSlug('role', taken);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

function callMicros(model: ModelCatalogModel, inputTokens: number, outputTokens: number): number {
  return Math.round((inputTokens * model.inMicrosPerTok + outputTokens * model.outMicrosPerTok) * PRICE_MULTIPLIER);
}

export function estimateReportMicros(model: ModelCatalogModel): number {
  return callMicros(model, TYPICAL_IN_TOKENS, TYPICAL_OUT_TOKENS);
}

export function worstCallMicros(model: ModelCatalogModel): number {
  return callMicros(model, WORST_IN_TOKENS, WORST_OUT_TOKENS);
}

export function parseAiSettings(raw: string | null | undefined): { default: string; vision: string; roles: AiRoleSetting[]; categories: Partial<Record<AiCategory, string>> } {
  const empty = { default: '', vision: '', roles: [] as AiRoleSetting[], categories: {} as Partial<Record<AiCategory, string>> };
  if (!raw) return empty;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const str = (x: unknown): string => (typeof x === 'string' ? x : '');
    const roles = Array.isArray(v.roles)
      ? (v.roles as Array<Record<string, unknown>>)
        .filter((r) => r && typeof r === 'object')
        .map((r): AiRoleSetting => ({
          slug: str(r.slug),
          label: str(r.label),
          model: str(r.model),
          ...(r.kind === 'coding' || r.kind === 'analysis' ? { kind: r.kind } : {}),
          ...(typeof r.instructions === 'string' ? { instructions: r.instructions } : {}),
          ...(r.kind === 'coding' && r.coding && typeof r.coding === 'object' ? { coding: structuredClone(r.coding) as CodingRoleSetting } : {})
        }))
        .filter((r) => r.slug && r.label && r.model)
      : [];
    const categoriesRaw = (v.categories && typeof v.categories === 'object' ? v.categories : {}) as Record<string, unknown>;
    const categories: Partial<Record<AiCategory, string>> = {};
    for (const cat of AI_CATEGORIES) {
      const target = str(categoriesRaw[cat]);
      if (target && roles.some((r) => r.slug === target && r.kind !== 'coding')) categories[cat] = target;
    }
    return { default: str(v.default), vision: str(v.vision), roles, categories };
  } catch {
    return empty;
  }
}

const WELL_KNOWN_OWNERS = new Set(['openai', 'anthropic', 'google', 'mistral']);
const PRICE_TOLERANCE = 1e-9;

function priceOf(model: ModelCatalogModel): number {
  return model.inMicrosPerTok + model.outMicrosPerTok;
}

function cheapest(models: ModelCatalogModel[]): ModelCatalogModel | null {
  return [...models].sort((a, b) => priceOf(a) - priceOf(b) || a.id.localeCompare(b.id))[0] ?? null;
}

function preferred(models: ModelCatalogModel[], serverDefault: string, floor = 0): ModelCatalogModel | null {
  const wellKnown = models.filter((m) => WELL_KNOWN_OWNERS.has(m.owner));
  return models.find((m) => m.id === serverDefault) ?? cheapest(wellKnown.filter((m) => priceOf(m) >= floor - PRICE_TOLERANCE)) ?? cheapest(wellKnown) ?? cheapest(models);
}

export function autoAssignDraft(draft: AiRoutingDraft, serverDefault: string, models: ModelCatalogModel[]): void {
  draft.defaultModel = serverDefault;
  const visionPool = models.filter((m) => m.vision && m.structuredOutput);
  const visionFallback = visionPool.length > 0 ? visionPool : models.filter((m) => m.vision);
  draft.visionModel = preferred(visionFallback, serverDefault)?.id ?? '';
  const used = new Set([draft.defaultModel, draft.visionModel].filter(Boolean));
  const stageOnePrice = Math.max(0, ...models.filter((m) => used.has(m.id)).map(priceOf));
  const roleCandidate = preferred(models.filter((m) => m.structuredOutput && !used.has(m.id)), serverDefault, stageOnePrice);
  if (roleCandidate && !draft.roles.some((r) => r.model === roleCandidate.id)) {
    const slugs = new Set(draft.roles.map((r) => r.slug ?? slugify(r.label)));
    draft.roles = [...draft.roles, { slug: uniqueSlug('deep-analysis', slugs), label: 'Deep analysis', model: roleCandidate.id }];
  }
}

export function roleSlugList(draft: AiRoutingDraft): AiRoleSetting[] {
  const slugs = new Set<string>();
  const roles: AiRoleSetting[] = [];
  for (const role of draft.roles) {
    const label = role.label.trim();
    if (!label || !role.model) continue;
    const slug = uniqueSlug(role.slug ?? slugify(label), slugs);
    slugs.add(slug);
    roles.push({
      slug,
      label,
      model: role.model,
      ...(role.kind ? { kind: role.kind } : {}),
      ...(role.instructions !== undefined ? { instructions: role.instructions } : {}),
      ...(role.kind === 'coding' ? { coding: role.coding } : {})
    });
  }
  return roles;
}

export function buildAiSettingsPayload(draft: AiRoutingDraft): AiSettingsPatch {
  for (const role of draft.roles.filter((r) => r.kind === 'coding')) {
    if (!role.label.trim() || !role.model) throw new Error('Each coding role needs a name and model.');
    const coding = role.coding;
    if (!coding?.baseBranch.trim() || !coding.allowedPaths.length || !coding.testCommands.length) throw new Error('Each coding role needs a base branch, allowed paths and test commands.');
    if (!Number.isSafeInteger(coding.maxRunMicros) || coding.maxRunMicros <= 0 || !Number.isSafeInteger(coding.maxMonthlyMicros) || coding.maxMonthlyMicros < coding.maxRunMicros) {
      throw new Error('Use a positive run budget and a monthly budget that covers at least one run.');
    }
  }
  const roles = roleSlugList(draft);
  const slugs = new Set(roles.filter((r) => r.kind !== 'coding').map((r) => r.slug));
  const categories: Partial<Record<AiCategory, string>> = {};
  for (const cat of AI_CATEGORIES) {
    const target = draft.categories[cat] ?? '';
    if (target && slugs.has(target)) categories[cat] = target;
  }
  return {
    default: draft.defaultModel || null,
    vision: draft.visionModel || null,
    roles,
    ...(Object.keys(categories).length > 0 ? { categories } : {})
  };
}
