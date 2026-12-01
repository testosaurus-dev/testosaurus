import { agentLabel } from './console-agent-label';
import { splitFeedbackTags } from './feedback-tags';
import type { ListItem } from './submissions-api';
import { formatAge } from './ui';
import type { AgentChipState, Severity } from './ui';

export type IssueRowFields = Pick<ListItem, 'id' | 'status' | 'raised_ref' | 'fix_state' | 'fix_agent' | 'fix_client' | 'fix_checks'> & { issue_id?: string | null };

export interface TrackerLink {
  destination: 'GitHub' | 'Linear' | 'tracker';
  label: string;
  href: string | null;
}

export const STATUS_LABELS: Readonly<Record<string, string>> = {
  new: 'open',
  resolved: 'resolved',
  dismissed: 'dismissed',
  raised: 'sent to tracker'
};

const SEVERITIES: ReadonlySet<string> = new Set(['critical', 'high', 'medium', 'low']);
const ID_LENGTH = 6;
const EMPTY_TITLE = 'Report awaiting analysis';
const GITHUB_ISSUE = /^\/[^/]+\/[^/]+\/issues\/(\d+)(?:\/|$)/;
const LINEAR_ISSUE = /\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)(?:\/|$)/;

function idStem(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, '').slice(0, ID_LENGTH).toUpperCase();
}

export function issueDisplayId(row: { id: string; issue_id?: string | null }): string {
  if (row.issue_id) return `ISS-${idStem(row.issue_id)}`;
  return `REP-${idStem(row.id)}`;
}

export function severityOf(value: string | null | undefined): Severity | null {
  return value && SEVERITIES.has(value) ? (value as Severity) : null;
}

export function issueTitle(row: Pick<ListItem, 'title' | 'raw_preview'>): string {
  const text = splitFeedbackTags(row.title || row.raw_preview || '').text.trim();
  return text === '' ? EMPTY_TITLE : text;
}

export function pathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

export function trackerOf(ref: string | null | undefined): TrackerLink | null {
  if (!ref) return null;
  let url: URL;
  try {
    url = new URL(ref);
  } catch {
    return { destination: 'tracker', label: ref, href: null };
  }
  if (url.protocol !== 'https:') return { destination: 'tracker', label: ref, href: null };
  if (url.hostname === 'github.com') {
    const issue = GITHUB_ISSUE.exec(url.pathname);
    if (issue) return { destination: 'GitHub', label: `GitHub #${issue[1]}`, href: ref };
  }
  if (url.hostname === 'linear.app') {
    const issue = LINEAR_ISSUE.exec(url.pathname);
    if (issue) return { destination: 'Linear', label: `Linear ${issue[1]}`, href: ref };
  }
  return { destination: 'tracker', label: 'tracker', href: ref };
}

export function agentStateOf(row: IssueRowFields, agentKnown: boolean): AgentChipState {
  if (row.status === 'resolved') return { kind: 'resolved' };
  if (row.status === 'dismissed') return { kind: 'dismissed' };
  if (row.status === 'raised') {
    const tracker = trackerOf(row.raised_ref);
    return { kind: 'raised', destination: tracker?.label ?? 'tracker', href: tracker?.href ?? undefined };
  }
  if (row.fix_state === 'shipped') return { kind: 'shipped', agent: agentLabel(row.fix_client, row.fix_agent) ?? 'agent' };
  if (row.fix_state === 'proposed') {
    const checks = row.fix_checks && row.fix_checks.failed > 0 ? row.fix_checks : undefined;
    return { kind: 'proposed', agent: agentLabel(row.fix_client, row.fix_agent) ?? 'agent', checks };
  }
  return agentKnown ? { kind: 'no-fix' } : { kind: 'none' };
}

export function agoText(iso: string, nowMs: number): string {
  return `${formatAge(nowMs - Date.parse(iso))} ago`;
}

const EXACT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
const CLOCK = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const SECONDS = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

export function exactTime(iso: string): string {
  return EXACT.format(new Date(iso));
}

export function shortDate(iso: string): string {
  return SHORT.format(new Date(iso));
}

const SINCE_WEEKDAY_DAYS = 6;

function dayNumber(time: Date): number {
  return Math.floor(Date.UTC(time.getFullYear(), time.getMonth(), time.getDate()) / 86_400_000);
}

export function sinceLabel(iso: string, nowMs: number): string {
  const then = new Date(iso);
  const days = dayNumber(new Date(nowMs)) - dayNumber(then);
  if (days <= 0) return 'today';
  return days <= SINCE_WEEKDAY_DAYS ? WEEKDAY.format(then) : SHORT.format(then);
}

export function clockTime(iso: string): string {
  return CLOCK.format(new Date(iso));
}

export function clockSeconds(iso: string): string {
  return SECONDS.format(new Date(iso));
}

export function utcDay(value: string | number): string {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? '' : time.toISOString().slice(0, 10);
}

export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
