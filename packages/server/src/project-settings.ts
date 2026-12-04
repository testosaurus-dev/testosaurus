import { findModel, widgetThemePatchSchema } from '@testosaurus/shared';
import type { WidgetThemePatch } from '@testosaurus/shared';
import { SITEKEY_RE } from './provision';
import { DOMAIN_LIMIT, InvalidDomainError, defaultModelId, normalizeDomainEntry } from './config';
import { resolveAccountAccess } from './account-access';
import type { AccountAccess } from './account-access';
import type { Env } from './types';
import type { TurnstileMode } from './provision';

export type AiCategory = 'bug' | 'confusing' | 'idea' | 'other';

export type AiRoleKind = 'analysis' | 'coding';

export interface CodingSettings {
  baseBranch: string;
  allowedPaths: string[];
  testCommands: string[];
  setupCommand?: string;
  autoCategories?: AiCategory[];
  maxRunMicros: number;
  maxMonthlyMicros: number;
}

export interface AiRoleSettings {
  slug: string;
  label: string;
  model: string;
  kind?: AiRoleKind;
  instructions?: string;
  coding?: CodingSettings;
}

export interface AiSettings {
  default?: string | null;
  vision?: string | null;
  roles?: AiRoleSettings[];
  categories?: Partial<Record<AiCategory, string>>;
}

export interface ProjectSettingsPatch {
  name?: string;
  domains?: string[];
  turnstileSiteKey?: string;
  turnstileSecret?: string;
  turnstileMode?: TurnstileMode;
  archived?: boolean;
  aiSettings?: AiSettings | null;
  distillEnabled?: boolean;
  showBranding?: boolean;
  widgetTheme?: WidgetThemePatch;
}

export class InvalidProjectSettingsError extends Error {}

export const SORTING_MODEL_LOCK_MESSAGE = 'AI sorting uses the standard model on Free and Pro.';

export function sortingModelLocked(access: AccountAccess): boolean {
  return !access.internal && (access.effectivePlan === 'free' || access.effectivePlan === 'pro');
}

function nonStandardModel(model: string | null | undefined, standard: string): boolean {
  return typeof model === 'string' && model.trim() !== '' && model !== standard;
}

export function choosesNonStandardSortingModel(env: Env, aiSettings: AiSettings | null | undefined): boolean {
  if (!aiSettings) return false;
  const standard = defaultModelId(env);
  return nonStandardModel(aiSettings.default, standard)
    || nonStandardModel(aiSettings.vision, standard)
    || (aiSettings.roles ?? []).some((role) => role.kind !== 'coding' && nonStandardModel(role.model, standard));
}

export async function sortingModelLockViolation(env: Env, ownerId: string, aiSettings: AiSettings | null | undefined): Promise<string | null> {
  if (!choosesNonStandardSortingModel(env, aiSettings)) return null;
  return sortingModelLocked(await resolveAccountAccess(env.DB, ownerId)) ? SORTING_MODEL_LOCK_MESSAGE : null;
}

export function standardSortingSettings(env: Env, aiSettings: AiSettings | null): AiSettings | null {
  if (!aiSettings) return null;
  const standard = defaultModelId(env);
  const { default: _default, vision: _vision, ...rest } = aiSettings;
  return { ...rest, ...(aiSettings.roles ? { roles: aiSettings.roles.map((role) => (role.kind === 'coding' ? role : { ...role, model: standard })) } : {}) };
}

function normalizeDomainSetting(entry: string): string {
  try {
    return normalizeDomainEntry(entry);
  } catch (error) {
    if (error instanceof InvalidDomainError) throw new InvalidProjectSettingsError(error.message);
    throw error;
  }
}

const AI_SETTING_KEYS = new Set(['default', 'vision', 'roles', 'categories']);
const AI_ROLE_KEYS = new Set(['slug', 'label', 'model', 'kind', 'instructions', 'coding']);
const AI_CATEGORIES: readonly AiCategory[] = ['bug', 'confusing', 'idea', 'other'];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateModelRef(value: unknown, field: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new InvalidProjectSettingsError(`${field} must be a catalog model id or null`);
  }
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (!findModel(trimmed)) {
    throw new InvalidProjectSettingsError(`${field} "${trimmed}" is not in the model catalog`);
  }
  return trimmed;
}

export function safeCodingPath(path: string): boolean {
  return path.length > 0
    && path.length <= 240
    && !/[\\:\x00-\x1f\x7f]/.test(path)
    && !path.startsWith('/')
    && !path.endsWith('/')
    && path.split('/').every((part) => part !== ''
      && part !== '.'
      && part !== '..'
      && !['.git', '.github', '.env'].includes(part.toLowerCase())
      && !part.toLowerCase().startsWith('.env.'));
}

function stripTrailingWildcards(path: string): string {
  let stripped = path;
  for (let previous = ''; previous !== stripped;) {
    previous = stripped;
    stripped = stripped.replace(/\/\*{1,2}$/, '');
  }
  return stripped;
}

function validateCodingSettings(value: unknown, field: string): CodingSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidProjectSettingsError(`${field}.coding is required`);
  const raw = value as Record<string, unknown>;
  const keys = new Set(['baseBranch', 'allowedPaths', 'testCommands', 'setupCommand', 'autoCategories', 'maxRunMicros', 'maxMonthlyMicros']);
  for (const key of Object.keys(raw)) if (!keys.has(key)) throw new InvalidProjectSettingsError(`${field}.coding: unknown key "${key}"`);
  const baseBranch = typeof raw.baseBranch === 'string' ? raw.baseBranch.trim() : '';
  if (
    !/^[A-Za-z0-9][A-Za-z0-9_./-]{0,150}$/.test(baseBranch)
    || baseBranch.includes('..')
    || baseBranch.endsWith('.')
    || baseBranch.endsWith('/')
    || baseBranch.includes('//')
    || baseBranch.split('/').some((part) => part.startsWith('.') || part.endsWith('.lock'))
  ) {
    throw new InvalidProjectSettingsError(`${field}.coding.baseBranch must be a valid branch name`);
  }
  if (
    !Array.isArray(raw.allowedPaths)
    || raw.allowedPaths.length < 1
    || raw.allowedPaths.length > 30
    || !raw.allowedPaths.every((path: unknown) => typeof path === 'string')
  ) {
    throw new InvalidProjectSettingsError(`${field}.coding.allowedPaths must contain safe relative paths`);
  }
  const allowedPaths = raw.allowedPaths.map((path: string) => stripTrailingWildcards(path));
  if (allowedPaths.some((path: string) => /[*?[\]{}]/.test(path))) throw new InvalidProjectSettingsError('allowedPaths entries are file or directory prefixes like src/checkout; glob patterns are not supported');
  if (!allowedPaths.every(safeCodingPath)) throw new InvalidProjectSettingsError(`${field}.coding.allowedPaths must contain safe relative paths`);
  if (
    !Array.isArray(raw.testCommands)
    || raw.testCommands.length < 1
    || raw.testCommands.length > 5
    || !raw.testCommands.every((command: unknown) => typeof command === 'string' && command.trim().length > 0 && command.length <= 500 && !/[\r\n\0]/.test(command))
  ) {
    throw new InvalidProjectSettingsError(`${field}.coding.testCommands requires 1 to 5 single-line commands`);
  }
  if (new Set(raw.testCommands.map((command: string) => command.trim())).size !== raw.testCommands.length) throw new InvalidProjectSettingsError(`${field}.coding.testCommands must be unique`);
  if (raw.setupCommand !== undefined && (typeof raw.setupCommand !== 'string' || raw.setupCommand.length > 500 || /[\r\n\0]/.test(raw.setupCommand))) throw new InvalidProjectSettingsError(`${field}.coding.setupCommand must be a single-line command`);
  if (
    raw.autoCategories !== undefined
    && (!Array.isArray(raw.autoCategories) || raw.autoCategories.length > 4 || !raw.autoCategories.every((category: unknown) => AI_CATEGORIES.includes(category as AiCategory)))
  ) throw new InvalidProjectSettingsError(`${field}.coding.autoCategories must contain report categories`);
  const maxRunMicros = Number(raw.maxRunMicros);
  if (typeof raw.maxRunMicros !== 'number' || !Number.isSafeInteger(maxRunMicros) || maxRunMicros <= 0 || maxRunMicros > 100_000_000) {
    throw new InvalidProjectSettingsError(`${field}.coding.maxRunMicros must be between 1 and 100000000`);
  }
  const maxMonthlyMicros = Number(raw.maxMonthlyMicros);
  if (typeof raw.maxMonthlyMicros !== 'number' || !Number.isSafeInteger(maxMonthlyMicros) || maxMonthlyMicros < maxRunMicros || maxMonthlyMicros > 1_000_000_000) {
    throw new InvalidProjectSettingsError(`${field}.coding.maxMonthlyMicros must cover one run and be at most 1000000000`);
  }
  return {
    baseBranch,
    allowedPaths: [...new Set<string>(allowedPaths)],
    testCommands: raw.testCommands.map((command: string) => command.trim()),
    maxRunMicros,
    maxMonthlyMicros,
    ...(typeof raw.setupCommand === 'string' ? { setupCommand: raw.setupCommand.trim() } : {}),
    ...(Array.isArray(raw.autoCategories) ? { autoCategories: [...new Set<AiCategory>(raw.autoCategories)] } : {})
  };
}

function validateAiSettings(value: unknown): AiSettings {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidProjectSettingsError('aiSettings must be an object');
  }
  const raw = value as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!AI_SETTING_KEYS.has(key)) {
      throw new InvalidProjectSettingsError(`aiSettings: unknown key "${key}"`);
    }
  }
  const settings: AiSettings = {};
  const modelDefault = validateModelRef(raw.default, 'aiSettings.default');
  if (modelDefault !== undefined) settings.default = modelDefault;
  const vision = validateModelRef(raw.vision, 'aiSettings.vision');
  if (vision !== undefined) settings.vision = vision;

  if (raw.roles !== undefined) {
    if (!Array.isArray(raw.roles)) {
      throw new InvalidProjectSettingsError('aiSettings.roles must be an array');
    }
    const slugs = new Set<string>();
    settings.roles = raw.roles.map((entry, index) => {
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new InvalidProjectSettingsError(`aiSettings.roles[${index}] must be an object`);
      }
      const role = entry as Record<string, unknown>;
      for (const key of Object.keys(role)) {
        if (!AI_ROLE_KEYS.has(key)) {
          throw new InvalidProjectSettingsError(`aiSettings.roles[${index}]: unknown key "${key}"`);
        }
      }
      const slug = typeof role.slug === 'string' ? role.slug.trim() : '';
      if (!SLUG_PATTERN.test(slug)) {
        throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].slug must be a kebab-case slug`);
      }
      if (slugs.has(slug)) {
        throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].slug "${slug}" is duplicated`);
      }
      slugs.add(slug);
      const label = typeof role.label === 'string' ? role.label.trim() : '';
      if (label === '') {
        throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].label is required`);
      }
      const model = validateModelRef(role.model, `aiSettings.roles[${index}].model`);
      if (typeof model !== 'string' || model === '') {
        throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].model must be a catalog model id`);
      }
      if (role.kind !== undefined && role.kind !== 'analysis' && role.kind !== 'coding') throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].kind must be analysis or coding`);
      if (role.instructions !== undefined && (typeof role.instructions !== 'string' || role.instructions.length > 4000)) throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].instructions must be at most 4000 characters`);
      if (role.kind !== 'coding' && role.coding !== undefined) throw new InvalidProjectSettingsError(`aiSettings.roles[${index}].coding requires a coding role`);
      return {
        slug,
        label,
        model,
        ...(role.kind === undefined ? {} : { kind: role.kind as AiRoleKind }),
        ...(typeof role.instructions === 'string' ? { instructions: role.instructions.trim() } : {}),
        ...(role.kind === 'coding' ? { coding: validateCodingSettings(role.coding, `aiSettings.roles[${index}]`) } : {})
      };
    });
  }

  if (raw.categories !== undefined) {
    if (raw.categories === null || typeof raw.categories !== 'object' || Array.isArray(raw.categories)) {
      throw new InvalidProjectSettingsError('aiSettings.categories must be an object');
    }
    const roleSlugs = new Set((settings.roles ?? []).filter((role) => role.kind !== 'coding').map((role) => role.slug));
    const categories: NonNullable<AiSettings['categories']> = {};
    for (const [category, target] of Object.entries(raw.categories as Record<string, unknown>)) {
      if (!AI_CATEGORIES.includes(category as AiCategory)) {
        throw new InvalidProjectSettingsError(`aiSettings.categories: unknown category "${category}"`);
      }
      if (target === undefined || target === null) continue;
      const slug = typeof target === 'string' ? target.trim() : '';
      if (!roleSlugs.has(slug)) {
        throw new InvalidProjectSettingsError(`aiSettings.categories.${category} must reference an analysis role slug`);
      }
      categories[category as AiCategory] = slug;
    }
    settings.categories = categories;
  }
  return settings;
}

export function parseProjectSettings(body: unknown): ProjectSettingsPatch {
  const raw = (body ?? {}) as Record<string, unknown>;
  const allowedKeys = new Set([
    'name',
    'domains',
    'turnstileSiteKey',
    'turnstileSecret',
    'turnstileMode',
    'archived',
    'aiSettings',
    'distillEnabled',
    'showBranding',
    'widgetTheme'
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) {
      throw new InvalidProjectSettingsError(`unknown setting "${key}"`);
    }
  }
  const name = raw.name;
  const domains = raw.domains;
  const turnstileSiteKey = raw.turnstileSiteKey;
  const turnstileSecret = raw.turnstileSecret;
  const turnstileMode = raw.turnstileMode;
  const archived = raw.archived;
  const aiSettings = raw.aiSettings;
  const distillEnabled = raw.distillEnabled;
  const showBranding = raw.showBranding;
  const widgetTheme = raw.widgetTheme;
  const byokSiteKey = turnstileSiteKey !== undefined;
  const byokSecret = turnstileSecret !== undefined;
  if (byokSiteKey !== byokSecret) {
    throw new InvalidProjectSettingsError('turnstileSiteKey and turnstileSecret required together');
  }
  let siteKey: string | undefined;
  let secret: string | undefined;
  if (byokSiteKey) {
    if (
      typeof turnstileSiteKey !== 'string' ||
      turnstileSiteKey.trim() === '' ||
      typeof turnstileSecret !== 'string' ||
      turnstileSecret.trim() === ''
    ) {
      throw new InvalidProjectSettingsError('turnstileSiteKey and turnstileSecret must be non-empty strings');
    }
    if (!SITEKEY_RE.test(turnstileSiteKey)) {
      throw new InvalidProjectSettingsError('turnstileSiteKey is not a valid Turnstile sitekey');
    }
    siteKey = turnstileSiteKey;
    secret = turnstileSecret;
  }
  if (byokSiteKey && turnstileMode !== undefined) {
    throw new InvalidProjectSettingsError('turnstileMode cannot be combined with BYOK turnstile keys');
  }
  if (name !== undefined && (typeof name !== 'string' || name.trim() === '')) {
    throw new InvalidProjectSettingsError('name required');
  }
  if (archived !== undefined && typeof archived !== 'boolean') {
    throw new InvalidProjectSettingsError('archived must be a boolean');
  }
  if (turnstileMode !== undefined && turnstileMode !== 'invisible' && turnstileMode !== 'managed') {
    throw new InvalidProjectSettingsError('turnstileMode must be invisible or managed');
  }
  if (distillEnabled !== undefined && typeof distillEnabled !== 'boolean') {
    throw new InvalidProjectSettingsError('distillEnabled must be a boolean');
  }
  if (showBranding !== undefined && typeof showBranding !== 'boolean') {
    throw new InvalidProjectSettingsError('showBranding must be a boolean');
  }
  let aiSettingsPatch: AiSettings | null | undefined;
  if (aiSettings !== undefined) {
    aiSettingsPatch = aiSettings === null ? null : validateAiSettings(aiSettings);
  }
  let widgetThemePatch: WidgetThemePatch | undefined;
  if (widgetTheme !== undefined) {
    const parsed = widgetThemePatchSchema.safeParse(widgetTheme);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue && issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue?.message ?? 'invalid widget theme';
      throw new InvalidProjectSettingsError(`widgetTheme: ${where}`);
    }
    widgetThemePatch = parsed.data;
  }
  let domainsArr: string[] | undefined;
  if (domains !== undefined) {
    if (typeof domains !== 'string') throw new InvalidProjectSettingsError('domains must be a string');
    domainsArr = [...new Set(domains.split(',').map((d) => d.trim()).filter(Boolean).map(normalizeDomainSetting))];
    if (domainsArr.length === 0) throw new InvalidProjectSettingsError('domains required');
    if (domainsArr.length > DOMAIN_LIMIT) throw new InvalidProjectSettingsError(`An app can list up to ${DOMAIN_LIMIT} domains`);
  }
  return {
    ...(name === undefined ? {} : { name: (name as string).trim() }),
    ...(domainsArr === undefined ? {} : { domains: domainsArr }),
    ...(siteKey !== undefined && secret !== undefined ? { turnstileSiteKey: siteKey, turnstileSecret: secret } : {}),
    ...(turnstileMode === undefined ? {} : { turnstileMode: turnstileMode as TurnstileMode }),
    ...(archived === undefined ? {} : { archived }),
    ...(aiSettingsPatch === undefined ? {} : { aiSettings: aiSettingsPatch }),
    ...(distillEnabled === undefined ? {} : { distillEnabled }),
    ...(showBranding === undefined ? {} : { showBranding }),
    ...(widgetThemePatch === undefined ? {} : { widgetTheme: widgetThemePatch })
  };
}
