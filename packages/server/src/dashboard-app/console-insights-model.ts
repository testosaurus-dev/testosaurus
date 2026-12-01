import { plural, shortDate } from './console-issue-model';
import type { Insights } from './submissions-api';

export const RANGES = [7, 30, 90] as const;
const DEFAULT_RANGE = 30;
const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low'] as const;
export const NOT_ANALYSED_KEY = 'undistilled';
const STANDARD_CATEGORIES = ['bug', 'confusing', 'idea', 'other'];
const SPARSE_LIMIT = 4;

export type Series = Insights['trend']['series'];

export interface AxisLabel {
  value: number;
  at: number;
}

export interface BreakdownRow {
  key: string;
  count: number;
  width: number;
}

export function rangeOf(raw: string | null): number {
  const value = Number(raw);
  return RANGES.find((range) => range === value) ?? DEFAULT_RANGE;
}

export function dayLabel(date: string): string {
  return shortDate(`${date}T12:00:00`);
}

export function totalOf(series: Series): number {
  return series.reduce((sum, day) => sum + day.count, 0);
}

export function maxOf(series: Series): number {
  return series.reduce((peak, day) => Math.max(peak, day.count), 0);
}

export function summaryOf(series: Series, days: number): string {
  const total = totalOf(series);
  if (total === 0) return `No reports in the last ${days} days.`;
  let peak = series[0];
  for (const day of series) if (day.count >= peak.count) peak = day;
  return `${plural(total, 'report')} in the last ${days} days, peak ${peak.count} on ${dayLabel(peak.date)}.`;
}

export function isSparse(total: number): boolean {
  return total >= 1 && total <= SPARSE_LIMIT;
}

export function sparseNote(total: number): string {
  return `Early days: ${plural(total, 'report')} so far.`;
}

export function axisLabels(max: number): AxisLabel[] {
  if (max <= 0) return [{ value: 0, at: 0 }];
  const middle = Math.round(max / 2);
  const labels: AxisLabel[] = [{ value: 0, at: 0 }];
  if (middle > 0 && middle < max) labels.push({ value: middle, at: middle / max });
  labels.push({ value: max, at: 1 });
  return labels;
}

export function xLabels(series: Series): string[] {
  if (series.length === 0) return [];
  const middle = series[Math.floor(series.length / 2)];
  return [dayLabel(series[0].date), dayLabel(middle.date), dayLabel(series[series.length - 1].date)];
}

function withWidths(rows: Array<{ key: string; count: number }>): BreakdownRow[] {
  const peak = rows.reduce((top, row) => Math.max(top, row.count), 0);
  return rows.map((row) => ({ ...row, width: peak > 0 ? Math.round((row.count / peak) * 1000) / 10 : 0 }));
}

export function severityRows(counts: Record<string, number>): BreakdownRow[] {
  const rows = SEVERITY_ORDER.map((key) => ({ key: key as string, count: counts[key] ?? 0 }));
  const unanalysed = counts[NOT_ANALYSED_KEY] ?? 0;
  if (unanalysed > 0) rows.push({ key: NOT_ANALYSED_KEY, count: unanalysed });
  return withWidths(rows);
}

export function categoryRows(counts: Record<string, number>): BreakdownRow[] {
  const custom = Object.keys(counts).filter((key) => key !== NOT_ANALYSED_KEY && !STANDARD_CATEGORIES.includes(key));
  const keys = [...STANDARD_CATEGORIES, ...custom];
  return withWidths(keys.map((key) => ({ key, count: counts[key] ?? 0 })).filter((row) => row.count > 0));
}
