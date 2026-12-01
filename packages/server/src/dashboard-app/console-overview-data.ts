import { loadBriefingFacts } from './console-briefing';
import type { BriefingFacts } from './console-briefing';
import { utcDay } from './console-issue-model';
import { fetchRecentFixes } from './fixes-api';
import type { RecentFix } from './fixes-api';
import { fetchIntegrations, fetchLinearTeams, fetchProjectGithub, fetchProjectLinear } from './integrations-api';
import { fetchIssues, fetchSubmissions } from './submissions-api';
import type { IssueListItem } from './submissions-api';
import { AuthError } from './http';

const DAY_MS = 86_400_000;
const WEEK_SPAN_DAYS = 6;
const TOP_ISSUES = 5;
const RECENT_FIXES = 5;

export interface StatsData {
  facts: BriefingFacts;
  week: number;
  weekFrom: string;
}

export interface TopData {
  items: IssueListItem[];
  total: number;
}

export interface TrackerRow {
  name: 'GitHub' | 'Linear';
  connected: boolean;
  target: string | null;
  unavailable?: boolean;
}

export function weekStart(nowMs: number): string {
  return utcDay(nowMs - WEEK_SPAN_DAYS * DAY_MS);
}

export async function loadStats(projectId: string, signal: AbortSignal): Promise<StatsData> {
  const weekFrom = weekStart(Date.now());
  const [facts, week] = await Promise.all([
    loadBriefingFacts(projectId, signal),
    fetchSubmissions({ project: projectId, status: 'open', from: weekFrom, perPage: '1' })
  ]);
  return { facts, week: week.total, weekFrom };
}

export async function loadTop(projectId: string, signal: AbortSignal): Promise<TopData> {
  const list = await fetchIssues({ project: projectId, status: 'open', sort: 'impact', dir: 'desc', perPage: String(TOP_ISSUES) }, signal);
  return { items: list.items, total: list.total };
}

export async function loadFixes(projectId: string): Promise<RecentFix[]> {
  return (await fetchRecentFixes({ project: projectId, limit: RECENT_FIXES })).items;
}

async function teamName(teamId: string): Promise<string | null> {
  try {
    return (await fetchLinearTeams()).teams.find((team) => team.id === teamId)?.name ?? null;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return null;
  }
}

async function tolerate<T>(request: Promise<T>): Promise<T | undefined> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return undefined;
  }
}

export async function loadTrackers(projectId: string): Promise<TrackerRow[]> {
  const connections = await fetchIntegrations();
  const [github, linear] = await Promise.all([
    connections.github ? tolerate(fetchProjectGithub(projectId)) : null,
    connections.linear ? tolerate(fetchProjectLinear(projectId)) : null
  ]);
  const linearName = linear && linear.teamId ? await teamName(linear.teamId) : null;
  return [
    { name: 'GitHub', connected: Boolean(connections.github), target: github && github.repo ? github.repo : null, ...(github === undefined ? { unavailable: true } : {}) },
    { name: 'Linear', connected: Boolean(connections.linear), target: linear && linear.teamId ? (linearName ?? 'Linear team') : null, ...(linear === undefined ? { unavailable: true } : {}) }
  ];
}
