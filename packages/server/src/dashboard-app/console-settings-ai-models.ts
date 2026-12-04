import type { ModelCatalogModel, UsageDocument } from './api';
import { countText, meterEuroText, planKind, resourceRow } from './console-billing-parts';
import { el } from './dom';
import { buildAiSettingsPayload, estimateReportMicros, slugify, worstCallMicros } from './views-ai';

export type RoutingDraft = Parameters<typeof buildAiSettingsPayload>[0];
export type RoleDraft = RoutingDraft['roles'][number];

export const DEFAULT_MODEL_LABEL = 'Testosaurus default';
const CHOOSE_MODEL_LABEL = 'choose a model';

export interface ModelGroup {
  owner: string;
  models: ModelCatalogModel[];
}

export function groupByProvider(models: ModelCatalogModel[]): ModelGroup[] {
  const owners = new Map<string, ModelCatalogModel[]>();
  for (const model of models) {
    const group = owners.get(model.owner) ?? [];
    group.push(model);
    owners.set(model.owner, group);
  }
  return [...owners.keys()].sort((a, b) => a.localeCompare(b)).map((owner) => ({ owner, models: owners.get(owner) ?? [] }));
}

export interface ModelSelectOptions {
  id?: string;
  ariaLabel?: string;
  models: ModelCatalogModel[];
  knownModels?: ModelCatalogModel[];
  value: string;
  firstLabel?: string;
  onChange: (value: string) => void;
}

export function modelSelect(options: ModelSelectOptions): HTMLSelectElement {
  const select = el('select', { class: 'cxa-select' });
  if (options.id) select.id = options.id;
  if (options.ariaLabel) select.setAttribute('aria-label', options.ariaLabel);
  select.append(el('option', { value: '', text: options.firstLabel ?? CHOOSE_MODEL_LABEL }));
  for (const group of groupByProvider(options.models)) {
    const optgroup = el('optgroup', { label: group.owner });
    for (const model of group.models) optgroup.append(el('option', { value: model.id, text: model.label }));
    select.append(optgroup);
  }
  if (options.value && !options.models.some((model) => model.id === options.value)) {
    const known = options.knownModels?.find((model) => model.id === options.value);
    select.append(el('option', { value: options.value, text: known ? known.label : 'a custom model (not in the catalog)' }));
  }
  select.value = options.value;
  select.addEventListener('change', () => options.onChange(select.value));
  return select;
}

export function setSelectValue(select: HTMLSelectElement, value: string): void {
  select.value = value;
  if (select.value !== value) select.value = '';
}

export function costLine(draft: RoutingDraft, serverDefault: string, models: ModelCatalogModel[]): string | null {
  const byId = new Map(models.map((model) => [model.id, model]));
  const summary = byId.get(draft.defaultModel || serverDefault);
  if (!summary) return null;
  const present = (model: ModelCatalogModel | undefined): model is ModelCatalogModel => model !== undefined;
  const first = [summary, byId.get(draft.visionModel)].filter(present);
  const deep = draft.roles.filter((role) => role.kind !== 'coding').map((role) => byId.get(role.model)).filter(present);
  const worst = Math.max(...first.map(worstCallMicros)) + (deep.length > 0 ? Math.max(...deep.map(worstCallMicros)) : 0);
  return `About ${meterEuroText(estimateReportMicros(summary))} per report with these models · at most ${meterEuroText(worst)} for a very long report.`;
}

export function sortingLocked(document: UsageDocument | null): boolean {
  if (!document) return false;
  const kind = planKind(document);
  return kind !== 'internal' && kind !== 'enterprise';
}

export function lockedSortingLine(modelName: string | null): string {
  return `AI sorting uses ${modelName ?? 'the standard model'} and is included in your plan.`;
}

export function usageLine(document: UsageDocument | null): string | null {
  if (sortingLocked(document)) {
    const sorted = document ? resourceRow(document, 'ai_reports') : null;
    if (!sorted) return null;
    if (sorted.included < 0) return `${countText(sorted.usage)} AI-sorted reports this month`;
    return `${countText(sorted.usage)} of ${countText(sorted.included)} AI-sorted reports used this month`;
  }
  const row = document?.resources?.find((item) => item.id === 'ai');
  if (!row) return null;
  if (row.included < 0) return `${meterEuroText(row.usage)} of AI analysis used this month`;
  return `${meterEuroText(row.usage)} of ${meterEuroText(row.included)} included AI analysis used this month`;
}

export function uniqueRoleSlug(label: string, roles: RoleDraft[]): string {
  const taken = new Set(roles.map((role) => role.slug ?? slugify(role.label)));
  const base = slugify(label) || 'category';
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function memberModelText(id: string, models: ModelCatalogModel[] | null): string | null {
  if (!id) return DEFAULT_MODEL_LABEL;
  if (!models) return null;
  return models.find((model) => model.id === id)?.label ?? 'a custom model';
}

export function modelLabel(id: string, models: ModelCatalogModel[]): string | null {
  const label = models.find((model) => model.id === id)?.label;
  return typeof label === 'string' && label.trim() !== '' ? label : null;
}
