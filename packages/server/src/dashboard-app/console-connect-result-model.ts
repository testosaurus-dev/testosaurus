import { agentName } from './connect-state';
import type { ConnectClient } from './connect-state';
import type { ConnectApp } from './console-connect-flow';
import { severityOf } from './console-issue-model';
import type { IssueListItem } from './submissions-api';

export const POLL_FAST_MS = 3000;
export const POLL_SLOW_MS = 10_000;
export const STALL_AFTER_MS = 120_000;
export const REPORT_ID_LENGTH = 8;

export function appLabel(app: ConnectApp | null): string {
  return app ? app.name : 'your app';
}

export function sentenceAgent(client: ConnectClient | null): string {
  const name = agentName(client);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function elapsedText(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const seconds = String(total % 60).padStart(2, '0');
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
}

export function isoTime(value: string | null | undefined): string | null {
  return value && Number.isFinite(Date.parse(value)) ? value : null;
}

export interface FirstReport {
  id: string | null;
  facts: string[];
  at: string | null;
}

export function firstReportOf(item: IssueListItem | null, fallbackAt: string | null): FirstReport {
  if (!item) return { id: null, facts: [], at: isoTime(fallbackAt) };
  const severity = severityOf(item.severity);
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  return {
    id: item.id.slice(0, REPORT_ID_LENGTH),
    facts: [...(severity ? [severity] : []), ...(title ? [title] : [])],
    at: isoTime(item.created_at) ?? isoTime(fallbackAt)
  };
}

export function reportInkText(report: FirstReport): string {
  return [report.id ? `report ${report.id}` : 'first report in', ...report.facts].join(' · ');
}

export function reportPaperText(report: FirstReport): string {
  return ['first report in', ...report.facts].join(' · ');
}
