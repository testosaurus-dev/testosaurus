import { fetchInstallStatus } from './console-install-status';
import type { InstallStatusResponse, RecentRejection } from './console-install-status';
import { el } from './dom';
import { AuthError } from './http';
import { fetchIssues } from './submissions-api';
import { listTokens } from './keys-api';
import { fetchProjects } from './projects-api';
import type { Project } from './projects-api';
import { buttonLink } from './ui';
import type { AgentConnectionState } from './ui';

export type MilestoneState = 'done' | 'progress' | 'todo';
export type AgentMilestone = MilestoneState | 'unknown';
export type MilestoneViewer = { owner: false } | { owner: true; agent: AgentConnectionState | null };
export type AnalysisNote = 'off' | 'running' | 'not-run' | null;

export interface Milestones {
  report: MilestoneState;
  analysis: MilestoneState;
  analysisNote: AnalysisNote;
  agent: AgentMilestone | null;
  tokenReady: boolean;
  firstReportId: string | null;
  recentRejection: RecentRejection | null;
  domains: string[];
}

export interface MilestoneSigns {
  rejected?: boolean;
  recentRejection?: RecentRejection | null;
}

export interface MilestoneLinks {
  install: string;
  agent: string;
  ai: string;
  report: (id: string) => string;
}

type FirstReport = { id: string; state: string | null } | null | undefined;

const STORAGE_PREFIX = 'testosaurus.milestones.done.';
const RUNNING_STATES: ReadonlySet<string> = new Set(['pending', 'processing']);
const GLYPHS: Record<AgentMilestone, string> = { done: '✓', progress: '…', todo: '○', unknown: '·' };
const GLYPH_WORDS: Record<AgentMilestone, string> = { done: 'done', progress: 'in progress', todo: 'not started', unknown: 'checking' };

function isRunning(firstReport: FirstReport): boolean {
  return firstReport?.state != null && RUNNING_STATES.has(firstReport.state);
}

function agentStateOf(viewer: MilestoneViewer): AgentMilestone | null {
  if (!viewer.owner) return null;
  const agent = viewer.agent;
  if (agent === null) return 'unknown';
  if (agent.kind === 'active' || agent.kind === 'idle') return 'done';
  return agent.kind === 'ready' ? 'progress' : 'todo';
}

export function milestonesOf(
  project: Pick<Project, 'first_submission_at' | 'first_insight_at' | 'distill_enabled'> & Partial<Pick<Project, 'widget_first_seen_at' | 'domains'>>,
  viewer: MilestoneViewer,
  tokenReady: boolean,
  firstReport?: FirstReport,
  signs: MilestoneSigns = {}
): Milestones {
  const reportDone = Boolean(project.first_submission_at);
  const recentRejection = signs.recentRejection ?? null;
  const stirring = Boolean(signs.rejected) || recentRejection !== null || Boolean(project.widget_first_seen_at);
  const report: MilestoneState = reportDone ? 'done' : stirring ? 'progress' : 'todo';
  const analysisOn = project.distill_enabled !== false;
  let analysis: MilestoneState = 'todo';
  let analysisNote: AnalysisNote = null;
  if (project.first_insight_at) {
    analysis = 'done';
  } else if (reportDone) {
    if (!analysisOn) {
      analysisNote = 'off';
    } else if (isRunning(firstReport)) {
      analysisNote = 'running';
      analysis = 'progress';
    } else {
      analysisNote = 'not-run';
    }
  }
  const domains = (project.domains ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
  return { report, analysis, analysisNote, agent: agentStateOf(viewer), tokenReady, firstReportId: firstReport?.id ?? null, recentRejection, domains };
}

export function milestonesWithAgent(milestones: Milestones, agent: AgentConnectionState | null): Milestones {
  return milestones.agent === null ? milestones : { ...milestones, agent: agentStateOf({ owner: true, agent }) };
}

export function milestonesComplete(milestones: Milestones): boolean {
  return [milestones.report, milestones.analysis, milestones.agent].every((state) => state === null || state === 'done');
}

export async function loadMilestones(projectId: string, agent: AgentConnectionState | null, options: { owner: boolean; signal?: AbortSignal }): Promise<Milestones> {
  const [projects, tokens] = await Promise.all([fetchProjects(), options.owner ? listTokens(projectId) : Promise.resolve(null)]);
  const project = projects.items.find((candidate) => candidate.id === projectId);
  if (!project) throw new Error('App not found.');
  const tokenReady = tokens?.items.some((token) => !token.revoked_at) ?? false;
  let firstReport: FirstReport = null;
  if (project.first_submission_at && !project.first_insight_at) {
    options.signal?.throwIfAborted();
    const list = await fetchIssues({ project: projectId, sort: 'created', dir: 'asc', perPage: '1' }, options.signal);
    const first = list.items[0];
    firstReport = first ? { id: first.id, state: first.distill_state ?? null } : null;
  }
  let signs: MilestoneSigns = {};
  if (options.owner && !project.first_submission_at) {
    options.signal?.throwIfAborted();
    const status = await installStatusOf(projectId);
    if (status !== null) signs = { rejected: status.rejection != null, recentRejection: status.recentRejection ?? null };
  }
  return milestonesOf(project, options.owner ? { owner: true, agent } : { owner: false }, tokenReady, firstReport, signs);
}

async function installStatusOf(projectId: string): Promise<InstallStatusResponse | null> {
  try {
    return await fetchInstallStatus(projectId);
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return null;
  }
}

function cell(step: string, label: string, state: AgentMilestone, agentCell: boolean): HTMLElement {
  const glyphClass = state === 'done' && agentCell ? 'cxk-milestone-glyph agent-milestone-done' : 'cxk-milestone-glyph';
  const node = el('div', { class: 'cxk-milestone' }, [
    el('span', { class: 'cxk-milestone-step', text: step }),
    el('span', { class: 'cxk-milestone-label', text: label }),
    el('span', { class: glyphClass, 'aria-hidden': 'true', text: GLYPHS[state] }),
    el('span', { class: 'cxk-sr', text: GLYPH_WORDS[state] })
  ]);
  node.dataset.state = state;
  return node;
}

function navLink(href: string, text: string): HTMLAnchorElement {
  const link = el('a', { class: 'cxk-milestone-link', href, text });
  link.setAttribute('data-cx-nav', '');
  return link;
}

function primary(label: string, href: string): HTMLAnchorElement {
  const link = buttonLink({ label, href, variant: 'primary' });
  link.setAttribute('data-cx-nav', '');
  return link;
}

function noteFor(milestones: Milestones, links: MilestoneLinks): HTMLElement | null {
  switch (milestones.analysisNote) {
    case 'running':
      return el('p', { class: 'cxk-milestone-note', text: '… analysing your first report' });
    case 'off':
      return el('p', { class: 'cxk-milestone-note' }, [el('span', { text: 'AI analysis is off for this app · ' }), navLink(links.ai, 'turn it on')]);
    case 'not-run': {
      const note = el('p', { class: 'cxk-milestone-note' });
      if (milestones.firstReportId === null) {
        note.textContent = 'AI analysis did not run on your first report';
        return note;
      }
      note.append(document.createTextNode('AI analysis did not run on your first report · '), navLink(links.report(milestones.firstReportId), 'see why'));
      return note;
    }
    default:
      return null;
  }
}

export function milestoneStrip(milestones: Milestones, links: MilestoneLinks): HTMLElement | null {
  if (milestonesComplete(milestones)) return null;
  const strip = el('section', { class: 'cxk-milestones', 'aria-label': 'setup' });
  const cells = el('div', { class: 'cxk-milestone-cells' }, [
    cell('01', 'widget sent a report', milestones.report, false),
    cell('02', 'AI analysed it', milestones.analysis, false)
  ]);
  if (milestones.agent !== null) cells.append(cell('03', 'agent connected', milestones.agent, true));
  strip.append(cells);
  let action: HTMLElement | null = null;
  if (milestones.report !== 'done') action = primary(milestones.tokenReady ? 'send a test report' : 'install the widget', links.install);
  else if (milestones.analysis !== 'done') action = noteFor(milestones, links);
  else if (milestones.agent === 'todo' || milestones.agent === 'progress') action = primary('connect claude code', links.agent);
  if (action) strip.append(el('div', { class: 'cxk-milestone-action' }, [action]));
  return strip;
}

export function milestonesDismissed(projectId: string): boolean {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${projectId}`) === '1';
  } catch {
    return false;
  }
}

export function rememberMilestonesDone(projectId: string): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, '1');
  } catch {
    return;
  }
}
