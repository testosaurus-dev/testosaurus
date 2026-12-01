import type { ModelCatalogModel } from './api';
import type { BillingState, UsageDocument, UsageHistoryEntry, UsageResourceRow } from './billing-api';
import { card, dataTable } from './console-kit';
import { el, formatDate, formatEuros, formatMonth } from './dom';
import type { SeatsSummary } from './members-api';
import type { OwnerOffers } from './offers';
import { supportAddress } from './site-address';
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

export function euroText(micros: number): string {
  if (Number.isFinite(micros) && micros % 10_000 === 0) return `€${(Math.max(0, micros) / 1_000_000).toFixed(2)}`;
  return formatEuros(micros);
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
    const lead = until ? `Beta: Pro until ${formatDate(until, { utc: true })}.` : 'Beta: Pro.';
    return hasCustomer ? lead : `${lead} No card, no automatic charge.`;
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
  row: UsageResourceRow | null;
  monthly: boolean;
  period: string;
}

function fullFootnote(spec: MeterSpec, reset: string | null): string {
  const tail = spec.monthly && reset ? ` · resets ${reset}` : '';
  if (spec.row?.overageAllowed && spec.row.overageBlocked === true) return `included amount used · extra usage paused until you add credit${tail}`;
  if (spec.row?.overageAllowed) return `included amount used · extra usage on${tail}`;
  if (spec.row?.id === 'ai' && spec.row.policy === 'overage') return `included amount used · credit covers the rest${tail}`;
  return `limit reached${tail}`;
}

function usageMeter(spec: MeterSpec): HTMLElement {
  if (spec.limit === null) {
    return box('div', { class: 'cxu-bill-unlimited', 'data-unlimited': spec.key }, [
      el('span', { class: 'cxu-bill-unlimited-label', text: spec.label }),
      ' ',
      el('span', { class: 'cxu-bill-unlimited-value', text: `${spec.usedText} · no limit` })
    ]);
  }
  const full = spec.used >= spec.limit;
  const reset = resetText(spec.period);
  const footnote = full ? fullFootnote(spec, reset) : spec.monthly && reset ? `resets ${reset}` : undefined;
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
  const nodes: HTMLElement[] = [];
  const reportsRow = resourceRow(usage, 'submissions');
  nodes.push(usageMeter({
    key: 'reports',
    label: 'reports',
    used: usage.submissions,
    limit: typeof usage.allowance === 'number' ? limitOf(usage.allowance) : null,
    usedText: countText(usage.submissions),
    limitText: countText(usage.allowance),
    row: reportsRow,
    monthly: true,
    period
  }));
  const ai = resourceRow(usage, 'ai');
  if (ai) {
    nodes.push(usageMeter({
      key: 'ai',
      label: 'AI analysis',
      used: ai.usage,
      limit: limitOf(ai.included),
      usedText: meterEuroText(ai.usage),
      limitText: meterEuroText(ai.included),
      row: ai,
      monthly: true,
      period
    }));
  }
  const storage = usage.storage;
  if (storage) {
    nodes.push(usageMeter({
      key: 'storage',
      label: 'storage',
      used: storage.usedBytes,
      limit: typeof storage.quotaBytes === 'number' ? limitOf(storage.quotaBytes) : null,
      usedText: bytesText(storage.usedBytes),
      limitText: bytesText(storage.quotaBytes),
      row: resourceRow(usage, 'storage'),
      monthly: false,
      period
    }));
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

function inMeter(model: BillingModel, count: Count): boolean {
  return planKind(model.usage) !== 'free' && count.limit !== null && count.limit > 1;
}

function numberWord(value: number, noun: string): string {
  return `${value === 1 ? 'one' : countText(value)} ${noun}${value === 1 ? '' : 's'}`;
}

export function limitMeters(model: BillingModel, apps: AppCount | null): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  const entries: Array<[string, Count | null]> = [['seats', seatCount(model)], ['apps', appCount(apps)]];
  for (const [label, count] of entries) {
    if (!count || !inMeter(model, count)) continue;
    const node = meter({ label, value: count.used, max: count.limit!, valueText: ofText(count) });
    node.classList.add('cxu-bill-meter');
    node.removeAttribute('data-full');
    if (count.used > 0) node.setAttribute('data-nonzero', 'true');
    nodes.push(node);
  }
  return nodes;
}

export function limitsLine(model: BillingModel, apps: AppCount | null): HTMLElement | null {
  const seats = seatCount(model);
  const appsCount = appCount(apps);
  const parts: string[] = [];
  if (seats && !inMeter(model, seats)) parts.push(`seats ${ofText(seats)}`);
  if (appsCount && !inMeter(model, appsCount)) parts.push(`apps ${ofText(appsCount)}`);
  if (planKind(model.usage) === 'free') {
    const included = [
      appsCount && appsCount.limit !== null ? numberWord(appsCount.limit, 'app') : null,
      seats && seats.limit !== null ? numberWord(seats.limit, 'seat') : null
    ].filter((part): part is string => part !== null);
    if (included.length > 0) parts.push(`Free includes ${included.join(' and ')}`);
  }
  if (parts.length === 0) return null;
  return el('p', { class: 'cxu-bill-limits', text: parts.join(' · ') });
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

export function modelTable(usage: UsageDocument, labelOf: (id: string) => string | null): HTMLElement {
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
      { key: 'cost', label: 'cost', align: 'end', cell: (row) => meterEuroText(row.micros) }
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
      { key: 'reports', label: 'reports', align: 'end', cell: (row) => countText(row.submissions) },
      { key: 'extra', label: 'extra reports', align: 'end', cell: (row) => (row.overageSubmissions > 0 ? countText(row.overageSubmissions) : '—') },
      { key: 'charged', label: 'charged', align: 'end', cell: (row) => euroText(row.chargedMicros) }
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
  const seats = seatCount(model);
  if (seats && seats.limit !== null) parts.push(`${countText(seats.limit)} ${seats.limit === 1 ? 'seat' : 'seats'}`);
  if (typeof usage.allowance === 'number' && usage.allowance > 0) parts.push(`${countText(usage.allowance)} reports a month`);
  const ai = resourceRow(usage, 'ai');
  if (ai && ai.included > 0) parts.push(`${formatEuros(ai.included)} AI analysis a month`);
  const grant = usage.access?.sponsoredGrantedMicros ?? 0;
  const lead = parts.join(' · ');
  if (grant > 0) return lead ? `${lead}, plus a ${formatEuros(grant)} AI grant` : `A ${formatEuros(grant)} AI grant`;
  return lead;
}

export function betaGrantLines(usage: UsageDocument): string[] {
  const balance = usage.access?.sponsoredBalanceMicros;
  const granted = usage.access?.sponsoredGrantedMicros;
  if (typeof balance !== 'number' || typeof granted !== 'number' || granted <= 0) return [];
  if (balance > 0) {
    return [
      `${formatEuros(balance)} AI grant remaining`,
      `${formatEuros(granted)} granted in total. Report analysis uses the monthly Pro allowance first; further analysis and coding proposals use this grant.`
    ];
  }
  return [`Your AI grant is used up. Report analysis continues within the monthly Pro allowance; email ${supportAddress()} for more credit.`];
}

export function betaCard(model: BillingModel, apps: AppCount | null): HTMLElement {
  const facts = betaFacts(model, apps);
  const children: Node[] = [];
  if (facts) children.push(el('p', { class: 'cxu-bill-beta-facts', text: facts }));
  for (const line of betaGrantLines(model.usage)) children.push(el('p', { class: 'cxu-bill-beta-grant', text: line }));
  const discount = discountLines(model.state);
  if (discount) children.push(discount);
  const node = card({ heading: 'What you get in the beta', level: 2, id: 'cxu-bill-beta', children });
  node.classList.add('cxu-bill-beta');
  return node;
}

export function discountLines(state: BillingState | null): HTMLElement | null {
  const discount = state?.communityDiscount;
  if (!discount) return null;
  const label = discount.status === 'waiting_for_billing'
    ? 'Offer saved'
    : discount.status === 'eligible'
      ? 'Ready for your first Pro subscription'
      : discount.status === 'expired'
        ? 'Offer expired'
        : 'Offer redeemed';
  const detail = discount.status === 'waiting_for_billing'
    ? discount.redeemBy
      ? `Purchases are currently unavailable. Redeem by ${formatDate(discount.redeemBy, { utc: true })}.`
      : 'Purchases are currently unavailable. Your redemption deadline will be set after beta access ends and live billing is available.'
    : discount.status === 'eligible'
      ? `Your discount is applied automatically when you start Pro.${discount.redeemBy ? ` Redeem by ${formatDate(discount.redeemBy, { utc: true })}.` : ''}`
      : discount.status === 'expired'
        ? `The redemption deadline${discount.redeemBy ? ` of ${formatDate(discount.redeemBy, { utc: true })}` : ''} has passed.`
        : `Redeemed${discount.activatedAt ? ` ${formatDate(discount.activatedAt, { utc: true })}` : ''}.${discount.endsAt ? ` The discount period ends ${formatDate(discount.endsAt, { utc: true })}.` : ''}`;
  return el('div', { class: 'cxu-bill-offers' }, [
    el('p', { class: 'cxu-bill-offer-head', text: `Community discount · ${label}` }),
    el('p', { class: 'cxu-bill-offer-line', text: `${discount.percentOff}% off the first ${discount.durationMonths === 12 ? 'year' : `${discount.durationMonths} ${discount.durationMonths === 1 ? 'month' : 'months'}`} of your first Pro subscription.` }),
    el('p', { class: 'cxu-bill-offer-line', text: detail }),
    el('p', { class: 'cxu-bill-offer-fine', text: 'The offer is used only after successful payment. An ended subscription cannot redeem it again. Applies to the monthly Pro subscription; AI credit and top-ups are excluded.' })
  ]);
}

export function promotionalOf(model: BillingModel): { micros: number; expiresAt: string | null } {
  const credit = model.offers?.workspace.promotionalCredit;
  if (credit) return { micros: credit.availableMicros, expiresAt: credit.nextExpiresAt };
  return { micros: model.usage.promotionalMicros ?? 0, expiresAt: model.usage.promotionalExpiresAt ?? null };
}
