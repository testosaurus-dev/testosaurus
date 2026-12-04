import type { ModelCatalogModel } from './api';
import type { BillingState, ModelUsageBreakdown, UsageDocument, UsageHistoryEntry, UsageResourceRow } from './billing-api';
import { card, dataTable } from './console-kit';
import { el, formatDate, formatMonth } from './dom';
import type { SeatsSummary } from './members-api';
import type { OwnerOffers } from './offers';
import { FREE_FULL_NOTE, PRO_AI_FULL_NOTE } from './plan-copy';
import { meter } from './ui';

const GB_BYTES = 1024 * 1024 * 1024;
const MB_BYTES = 1024 * 1024;
const PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function box<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown>, children: ReadonlyArray<Node | string>): HTMLElementTagNameMap[K] {
  const node = el(tag, props as never);
  node.append(...children);
  return node;
}

export interface BillingModel {
  usage: UsageDocument;
  state: BillingState | null;
  seats: SeatsSummary | null;
  offers: OwnerOffers | null;
  models: ModelCatalogModel[] | null;
}

export interface AppCount {
  count: number;
  limit: number | null;
}

export interface Count {
  used: number;
  limit: number | null;
}

export const RESOURCE_NAMES: Readonly<Record<string, string>> = {
  submissions: 'reports',
  ai_reports: 'AI-sorted reports',
  storage: 'storage',
  ai: 'AI analysis',
  seats: 'seats'
};

export function resourceName(row: UsageResourceRow): string {
  return RESOURCE_NAMES[row.id] ?? row.label.toLowerCase();
}

export function meteredRows(usage: UsageDocument): UsageResourceRow[] {
  return (usage.resources ?? []).filter((row) => row.kind === 'metered');
}

export function resourceRow(usage: UsageDocument, id: string): UsageResourceRow | null {
  return meteredRows(usage).find((row) => row.id === id) ?? null;
}

export function creditText(micros: number): string {
  return `EUR ${(Math.max(0, micros) / 1_000_000).toFixed(2)}`;
}

export function meterEuroText(micros: number): string {
  if (!Number.isFinite(micros) || micros <= 0) return '€0.00';
  if (micros < 10_000) return '<€0.01';
  return `€${(Math.floor(micros / 10_000) / 100).toFixed(2)}`;
}

export function countText(value: number): string {
  return value.toLocaleString('en-US');
}

function trimmed(value: number, digits: number): string {
  return String(Number(value.toFixed(digits)));
}

export function bytesText(bytes: number): string {
  if (bytes >= GB_BYTES) return `${trimmed(bytes / GB_BYTES, 2)} GB`;
  if (!(bytes > 0)) return '0 MB';
  const mb = bytes / MB_BYTES;
  if (mb < 0.1) return '<0.1 MB';
  return mb >= 10 ? `${Math.round(mb)} MB` : `${trimmed(mb, 1)} MB`;
}

export function percentText(used: number, limit: number): string {
  if (used <= 0) return '0%';
  if (limit <= 0 || used >= limit) return '100%';
  const pct = (used / limit) * 100;
  if (pct < 1) return '<1%';
  return `${Math.min(99, Math.round(pct))}%`;
}

export function resetText(period: string): string | null {
  const match = PERIOD.exec(period);
  if (!match) return null;
  const next = new Date(Date.UTC(Number(match[1]), Number(match[2]), 1));
  return formatDate(next.toISOString(), { utc: true, short: true });
}

export function monthText(period: string): string {
  return PERIOD.test(period) ? formatMonth(period) : period;
}

export function planKind(usage: UsageDocument): 'beta' | 'internal' | 'free' | 'pro' | 'enterprise' {
  const kind = usage.access?.kind;
  if (kind === 'beta' || kind === 'internal') return kind;
  if (usage.plan === 'pro') return 'pro';
  if (usage.plan === 'enterprise') return 'enterprise';
  return 'free';
}

export function statusText(usage: UsageDocument, hasCustomer = false): string {
  const kind = planKind(usage);
  const month = monthText(usage.period);
  if (kind === 'beta') {
    const until = usage.access?.expiresAt;
    const lead = until ? `Founder beta: Pro-level access free until ${formatDate(until, { utc: true })}.` : 'Founder beta: Pro-level access.';
    return hasCustomer ? lead : `${lead} No card needed.`;
  }
  if (kind === 'internal') return `Internal · ${month}`;
  if (kind === 'pro') return `Pro · ${month}`;
  if (kind === 'enterprise') return `Enterprise · ${month}`;
  return `Free plan · ${month}`;
}

export function purchasesAllowed(model: BillingModel): boolean {
  return model.usage.purchasesAllowed !== false && model.state?.purchasesAllowed !== false;
}

interface MeterSpec {
  key: string;
  label: string;
  used: number;
  limit: number | null;
  usedText: string;
  limitText: string;
  monthly: boolean;
  period: string;
}

function fullFootnote(spec: MeterSpec, reset: string | null, free: boolean): string {
  const tail = spec.monthly && reset ? ` · resets ${reset}` : '';
  if (spec.key === 'reports' && free) return `${FREE_FULL_NOTE}${tail}`;
  if (spec.key === 'ai-reports' && !free) return `${PRO_AI_FULL_NOTE}${tail}`;
  return `limit reached${tail}`;
}

function usageMeter(spec: MeterSpec, free: boolean): HTMLElement {
  if (spec.limit === null) {
    return box('div', { class: 'cxu-bill-unlimited', 'data-unlimited': spec.key }, [
      el('span', { class: 'cxu-bill-unlimited-label', text: spec.label }),
      ' ',
      el('span', { class: 'cxu-bill-unlimited-value', text: `${spec.usedText} · no limit` })
    ]);
  }
  const full = spec.used >= spec.limit;
  const reset = resetText(spec.period);
  const footnote = full ? fullFootnote(spec, reset, free) : spec.monthly && reset ? `resets ${reset}` : undefined;
  const node = meter({
    label: spec.label,
    value: spec.used,
    max: spec.limit,
    valueText: `${spec.usedText} of ${spec.limitText} · ${percentText(spec.used, spec.limit)}`,
    footnote
  });
  node.classList.add('cxu-bill-meter');
  if (spec.used > 0) node.setAttribute('data-nonzero', 'true');
  return node;
}

function limitOf(value: number): number | null {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function usageMeters(usage: UsageDocument): HTMLElement[] {
  const period = usage.period;
  const free = planKind(usage) === 'free';
  const internal = planKind(usage) === 'internal';
  const nodes: HTMLElement[] = [];
  nodes.push(usageMeter({
    key: 'reports',
    label: 'Reports this month',
    used: usage.submissions,
    limit: typeof usage.allowance === 'number' ? limitOf(usage.allowance) : null,
    usedText: countText(usage.submissions),
    limitText: countText(usage.allowance),
    monthly: true,
    period
  }, free));
  const sorted = resourceRow(usage, 'ai_reports');
  if (sorted) {
    nodes.push(usageMeter({
      key: 'ai-reports',
      label: 'AI-sorted this month',
      used: sorted.usage,
      limit: limitOf(sorted.included),
      usedText: countText(sorted.usage),
      limitText: countText(sorted.included),
      monthly: true,
      period
    }, free));
  }
  const ai = resourceRow(usage, 'ai');
  if (ai && internal) {
    nodes.push(usageMeter({
      key: 'ai',
      label: 'AI analysis',
      used: ai.usage,
      limit: limitOf(ai.included),
      usedText: meterEuroText(ai.usage),
      limitText: meterEuroText(ai.included),
      monthly: true,
      period
    }, free));
  }
  const storage = usage.storage;
  if (storage) {
    nodes.push(usageMeter({
      key: 'storage',
      label: 'Storage',
      used: storage.usedBytes,
      limit: typeof storage.quotaBytes === 'number' ? limitOf(storage.quotaBytes) : null,
      usedText: bytesText(storage.usedBytes),
      limitText: bytesText(storage.quotaBytes),
      monthly: false,
      period
    }, free));
  }
  return nodes;
}

export function seatCount(model: BillingModel): Count | null {
  if (model.seats) return { used: model.seats.occupied, limit: limitOf(model.seats.included) };
  const row = resourceRow(model.usage, 'seats');
  if (!row) return null;
  return { used: row.currentUnits ?? row.usage, limit: limitOf(row.included) };
}

export function appCount(apps: AppCount | null): Count | null {
  if (!apps) return null;
  return { used: apps.count, limit: apps.limit !== null ? limitOf(apps.limit) : null };
}

function ofText(count: Count): string {
  return count.limit === null ? countText(count.used) : `${countText(count.used)} of ${countText(count.limit)}`;
}

export function limitMeters(model: BillingModel, apps: AppCount | null): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  const kind = planKind(model.usage);
  const seats = seatCount(model);
  const appsCount = appCount(apps);
  const entries: Array<[string, Count | null]> = [
    ['Teammates', kind === 'free' && seats && seats.limit !== null ? seats : null],
    ['Apps', kind !== 'free' && appsCount && appsCount.limit !== null && appsCount.limit > 1 ? appsCount : null]
  ];
  for (const [label, count] of entries) {
    if (!count) continue;
    const node = meter({ label, value: count.used, max: count.limit!, valueText: ofText(count) });
    node.classList.add('cxu-bill-meter');
    node.removeAttribute('data-full');
    if (count.used > 0) node.setAttribute('data-nonzero', 'true');
    nodes.push(node);
  }
  return nodes;
}

export function appsTable(usage: UsageDocument): HTMLElement {
  const sorted = [...usage.projects].sort((a, b) => b.submissions - a.submissions);
  return dataTable({
    label: 'reports by app',
    columns: [
      { key: 'app', label: 'app', cell: (row) => row.name },
      { key: 'reports', label: 'reports', align: 'end', cell: (row) => countText(row.submissions) }
    ],
    rows: sorted,
    empty: 'No reports yet this month.',
    rowKey: (row) => row.name
  });
}

export function modelTable(usage: UsageDocument, labelOf: (id: string) => string | null, showCost: boolean): HTMLElement {
  return dataTable({
    label: 'AI analysis by model',
    columns: [
      {
        key: 'model',
        label: 'model',
        cell: (row) => {
          const label = labelOf(row.model);
          return label === null ? el('span', { class: 'cxu-bill-mono', text: row.model }) : el('span', { text: label });
        }
      },
      { key: 'calls', label: 'AI calls', align: 'end', cell: (row) => countText(row.events) },
      { key: 'in', label: 'tokens in', align: 'end', cell: (row) => countText(row.promptTokens) },
      { key: 'out', label: 'tokens out', align: 'end', cell: (row) => countText(row.completionTokens) },
      ...(showCost ? [{ key: 'cost', label: 'cost', align: 'end' as const, cell: (row: ModelUsageBreakdown) => meterEuroText(row.micros) }] : [])
    ],
    rows: usage.modelBreakdown ?? [],
    empty: 'No AI analysis recorded this month.',
    rowKey: (row) => row.model
  });
}

export function historyTable(history: UsageHistoryEntry[]): HTMLElement {
  return dataTable({
    label: 'past months',
    columns: [
      { key: 'month', label: 'month', cell: (row) => monthText(row.period) },
      { key: 'reports', label: 'reports', align: 'end', cell: (row) => countText(row.submissions) }
    ],
    rows: history,
    empty: 'No past months yet. The current month closes at the start of next month.',
    rowKey: (row) => row.period
  });
}

export function betaFacts(model: BillingModel, apps: AppCount | null): string {
  const { usage } = model;
  const parts: string[] = [];
  const appLimit = appCount(apps)?.limit ?? null;
  if (appLimit !== null) parts.push(`${countText(appLimit)} ${appLimit === 1 ? 'app' : 'apps'}`);
  parts.push('unlimited teammates');
  if (typeof usage.allowance === 'number' && usage.allowance > 0) parts.push(`${countText(usage.allowance)} reports a month`);
  const sorted = resourceRow(usage, 'ai_reports');
  if (sorted && sorted.included > 0) parts.push(`${countText(sorted.included)} AI-sorted`);
  return parts.join(' · ');
}

export function betaCard(model: BillingModel, apps: AppCount | null): HTMLElement {
  const facts = betaFacts(model, apps);
  const children: Node[] = [];
  if (facts) children.push(el('p', { class: 'cxu-bill-beta-facts', text: facts }));
  const node = card({ heading: 'What you get in the beta', level: 2, id: 'cxu-bill-beta', children });
  node.classList.add('cxu-bill-beta');
  return node;
}
