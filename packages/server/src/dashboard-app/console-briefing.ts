import { agentLabel } from './console-agent-label';
import { el } from './dom';
import { sinceLabel } from './console-issue-model';
import type { ConsoleVisit } from './console-status';
import { fetchIssues } from './submissions-api';

export interface BriefingFacts {
  issues: number;
  reports: number;
  critical: number;
  high: number;
  fixes: number;
  fixAgents: string[];
}

export interface BriefingLinks {
  issues: string;
  reports: string;
  critical: string;
  high: string;
  fixes: string;
}

export interface BriefingSince {
  label: string;
  reports: number;
  issues: number;
}

const FIX_PAGE_SIZE = '100';

function numberLink(href: string, count: number, word: string, className = 'cxk-brief-link'): HTMLAnchorElement {
  const link = el('a', { class: className, href });
  link.setAttribute('data-cx-nav', 'exact');
  link.append(el('span', { class: 'cxk-brief-num', text: String(count) }), document.createTextNode(` ${word}`));
  return link;
}

function fixLink(href: string, facts: BriefingFacts): HTMLAnchorElement {
  const link = el('a', { class: 'cxk-brief-link agent-brief', href });
  link.setAttribute('data-cx-nav', 'exact');
  const fixWord = facts.fixes === 1 ? 'fix' : 'fixes';
  const count = el('span', { class: 'cxk-brief-num', text: String(facts.fixes) });
  if (facts.fixAgents.length === 0) {
    link.append(count, document.createTextNode(` ${fixWord} proposed`));
    return link;
  }
  link.append(document.createTextNode(facts.fixAgents.length === 1 ? `${facts.fixAgents[0]} proposed ` : 'Agents proposed '), count, document.createTextNode(` ${fixWord}`));
  return link;
}

export function briefingSince(visit: ConsoleVisit | null | undefined, nowMs: number): BriefingSince | null {
  if (!visit || !visit.since || visit.newReports <= 0) return null;
  if (Number.isNaN(Date.parse(visit.since))) return null;
  return { label: sinceLabel(visit.since, nowMs), reports: visit.newReports, issues: visit.newIssues };
}

function sinceClause(node: HTMLElement, since: BriefingSince, links: BriefingLinks): void {
  node.append(document.createTextNode(`Since ${since.label}: `), numberLink(links.reports, since.reports, since.reports === 1 ? 'new report' : 'new reports'), document.createTextNode('. '));
  if (since.issues > 0) node.append(document.createTextNode(since.reports === 1 ? 'It is in ' : 'They are in '), numberLink(links.issues, since.issues, since.issues === 1 ? 'issue' : 'issues'), document.createTextNode('. '));
}

export function briefingSentence(facts: BriefingFacts, links: BriefingLinks, since?: BriefingSince | null): HTMLParagraphElement {
  const node = el('p', { class: 'cxk-brief' });
  if (facts.issues === 0) {
    node.textContent = 'No open issues.';
    return node;
  }
  const reportWord = facts.reports === 1 ? 'report' : 'reports';
  const issueWord = facts.issues === 1 ? 'issue' : 'issues';
  if (since && since.reports === facts.reports && since.issues === facts.issues) {
    node.append(document.createTextNode(`Since ${since.label}: `), numberLink(links.reports, since.reports, since.reports === 1 ? 'new report' : 'new reports'), document.createTextNode(' in '), numberLink(links.issues, since.issues, issueWord), document.createTextNode('.'));
  } else {
    if (since) sinceClause(node, since, links);
    node.append(numberLink(links.reports, facts.reports, reportWord), document.createTextNode(', grouped into '), numberLink(links.issues, facts.issues, issueWord), document.createTextNode('.'));
  }

  if (facts.critical === 0 && facts.high === 0) {
    node.append(document.createTextNode(' Nothing critical or high.'));
  } else {
    node.append(document.createTextNode(' '));
    if (facts.critical > 0) node.append(numberLink(links.critical, facts.critical, 'critical', 'cxk-brief-link cxk-brief-critical'));
    if (facts.critical > 0 && facts.high > 0) node.append(document.createTextNode(', '));
    if (facts.high > 0) node.append(numberLink(links.high, facts.high, 'high', 'cxk-brief-link cxk-brief-high'));
    node.append(document.createTextNode('.'));
  }

  if (facts.fixes > 0) node.append(document.createTextNode(' '), fixLink(links.fixes, facts), document.createTextNode('.'));
  return node;
}

export async function loadBriefingFacts(projectId: string, signal?: AbortSignal): Promise<BriefingFacts> {
  const [open, proposed] = await Promise.all([
    fetchIssues({ project: projectId, status: 'open', perPage: '1' }, signal),
    fetchIssues({ project: projectId, status: 'open', fix: 'proposed', perPage: FIX_PAGE_SIZE }, signal)
  ]);
  const agents = new Set<string>();
  for (const item of proposed.items) {
    const label = agentLabel(item.fix_client, item.fix_agent);
    if (label) agents.add(label);
  }
  return {
    issues: open.total,
    reports: open.reportTotal,
    critical: open.stats.bySeverity.critical ?? 0,
    high: open.stats.bySeverity.high ?? 0,
    fixes: proposed.total,
    fixAgents: Array.from(agents).sort()
  };
}
