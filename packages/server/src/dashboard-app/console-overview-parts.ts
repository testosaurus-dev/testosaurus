import { consoleAgentChip } from './console-agent-chip';
import { agentLabel } from './console-agent-label';
import { el } from './dom';
import { briefingSentence } from './console-briefing';
import { card } from './console-kit';
import { agentStateOf, agoText, issueDisplayId, issueTitle, plural, severityOf } from './console-issue-model';
import type { ConsoleScreenContext } from './console-screen';
import { loadErrorBlock } from './skeleton';
import { agentConnection, railClass, reportCount, sevMeter } from './ui';
import type { StatsData, TopData, TrackerRow } from './console-overview-data';
import type { RecentFix } from './fixes-api';

const AGENT_CARD_ID = 'cxo-agent';
const SEND_CARD_ID = 'cxo-send';
const FIX_EMPTY = 'No fixes recorded yet. Ask your agent to run /mcp__testosaurus__fix_top_issue.';

function navLink(className: string, href: string, label: string, exact: boolean): HTMLAnchorElement {
  const link = el('a', { class: className, href, text: label });
  link.setAttribute('data-cx-nav', exact ? 'exact' : '');
  return link;
}

export function failureCard(heading: string, id: string, failureText: string, onRetry: () => void): { element: HTMLElement; error: ReturnType<typeof loadErrorBlock> } {
  const error = loadErrorBlock({ failureText }, onRetry);
  const element = card({ heading, id, level: 2, children: [error.element] });
  return { element, error };
}

function statCard(eyebrow: string, numeral: HTMLElement, link: HTMLAnchorElement, note?: HTMLElement): HTMLElement {
  const node = el('div', { class: 'cxo-stat' }, [el('p', { class: 'cxo-stat-eyebrow', text: eyebrow }), numeral]);
  if (note) node.append(note);
  node.append(link);
  return node;
}

export function statsSection(data: StatsData, ctx: ConsoleScreenContext): HTMLElement {
  const { facts } = data;
  const sentence = briefingSentence(facts, {
    reports: ctx.inboxHref({ display: 'reports' }),
    issues: ctx.inboxHref({}),
    critical: ctx.inboxHref({ severity: 'critical' }),
    high: ctx.inboxHref({ severity: 'high' }),
    fixes: ctx.inboxHref({ fix: 'proposed' })
  });
  const critical = facts.critical > 0 ? el('p', { class: 'cxo-stat-critical', text: `${facts.critical} critical` }) : undefined;
  const fixNumeral = el('p', { class: facts.fixes > 0 ? 'cxo-stat-num fix-count' : 'cxo-stat-num cxo-stat-zero', text: String(facts.fixes) });
  const row = el('div', { class: 'cxo-stats' }, [
    statCard('open issues', el('p', { class: 'cxo-stat-num', text: String(facts.issues) }), navLink('cxo-stat-link', ctx.inboxHref({}), 'view inbox →', true), critical),
    statCard('new reports this week', el('p', { class: 'cxo-stat-num', text: String(data.week) }), navLink('cxo-stat-link', ctx.inboxHref({ display: 'reports', from: data.weekFrom }), 'view →', true)),
    statCard('fixes waiting for review', fixNumeral, navLink('cxo-stat-link', ctx.inboxHref({ fix: 'proposed' }), 'review →', true))
  ]);
  return el('div', { class: 'cxo-glance' }, [sentence, row]);
}

function issueRow(item: TopData['items'][number], ctx: ConsoleScreenContext, agentKnown: boolean): HTMLAnchorElement {
  const severity = severityOf(item.severity);
  const sev = severity
    ? el('span', { class: 'cxo-issue-sev' }, [sevMeter(severity)])
    : el('span', { class: 'cxo-issue-sev' }, [el('span', { class: 'cxo-sev-none', 'aria-hidden': 'true', text: '—' }), el('span', { class: 'cxk-sr', text: 'not analysed' })]);
  const title = el('span', { class: 'cxo-issue-title', text: issueTitle(item) });
  const member = ctx.isMember();
  const memberChip = member ? agentStateOf(item, false) : null;
  const main = memberChip !== null && memberChip.kind !== 'none'
    ? el('span', { class: 'cxo-issue-main' }, [title, el('span', { class: 'cxo-issue-meta' }, [consoleAgentChip(memberChip)])])
    : title;
  const cells: HTMLElement[] = [sev, main, reportCount(item.report_count)];
  if (!member) cells.push(el('span', { class: 'cxo-issue-chip' }, [consoleAgentChip(agentStateOf(item, agentKnown))]));
  const row = el('a', {
    class: `cxo-issue${ctx.isMember() ? ' cxo-issue-member' : ''} ${severity ? railClass(severity) : 'ui-rail'}`,
    href: ctx.href({ page: 'inbox', id: item.id })
  }, cells);
  row.setAttribute('data-cx-nav', '');
  return row;
}

export function topIssuesCard(data: TopData, ctx: ConsoleScreenContext, hasReports: boolean): HTMLElement | null {
  if (data.items.length === 0 && !hasReports) return null;
  const agent = ctx.status.snapshot().agent;
  const agentKnown = agent !== null && agent.kind !== 'none';
  const children: Node[] = data.items.length === 0
    ? [el('p', { class: 'cxo-muted', text: 'No open issues.' })]
    : [el('div', { class: 'cxo-issues' }, data.items.map((item) => issueRow(item, ctx, agentKnown)))];
  const footer = data.items.length > 0 ? [navLink('cxo-top-all', ctx.inboxHref({}), `all ${plural(data.total, 'open issue')} →`, true)] : undefined;
  const node = card({ heading: 'Top issues', id: 'cxo-top', level: 2, children, footer });
  node.classList.add('cxo-top');
  return node;
}

function logLine(fix: RecentFix, ctx: ConsoleScreenContext, nowMs: number): HTMLElement {
  const label = issueDisplayId({ id: fix.submissionId ?? fix.issueId, issue_id: fix.issueId });
  const reference = fix.submissionId
    ? navLink('cxo-log-ref', ctx.href({ page: 'inbox', id: fix.submissionId }), label, false)
    : el('span', { class: 'cxo-log-ref', text: label });
  const line = el('li', { class: 'cxo-log' }, [el('span', { class: 'fix-mark', 'aria-hidden': 'true', text: '✓' })]);
  line.append(
    document.createTextNode(` ${agentLabel(fix.client, fix.agent) ?? 'your agent'} `),
    el('span', { class: 'fix-word', text: fix.state === 'shipped' ? 'shipped a fix' : 'proposed a fix' }),
    document.createTextNode(' for '),
    reference,
    document.createTextNode(` · ${agoText(fix.createdAt, nowMs)}`)
  );
  return line;
}

export function agentCard(fixes: RecentFix[], ctx: ConsoleScreenContext): HTMLElement {
  const children: Node[] = [];
  const agent = ctx.status.snapshot().agent;
  if (!ctx.isMember() && agent !== null) children.push(el('p', { class: 'cxo-agent-state' }, [agentConnection(agent, ctx.href({ page: 'settings', section: 'agent' }))]));
  if (fixes.length === 0) children.push(el('p', { class: 'cxo-muted', text: FIX_EMPTY }));
  else {
    const nowMs = Date.now();
    children.push(el('ul', { class: 'cxo-logs' }, fixes.map((fix) => logLine(fix, ctx, nowMs))));
  }
  return card({ heading: 'Agent', id: AGENT_CARD_ID, level: 2, children });
}

function destinationRow(row: TrackerRow, href: string, member: boolean): HTMLAnchorElement {
  const link = el('a', { class: 'cxo-dest', href }, [el('span', { class: 'cxo-dest-name', text: row.name })]);
  if (row.unavailable) link.append(document.createTextNode(' · '), el('span', { class: 'cxo-dest-target', text: 'unavailable' }));
  else if (!row.connected) {
    if (member) link.append(document.createTextNode(' · not connected'));
    else link.append(document.createTextNode(' · not connected · '), el('span', { class: 'cxo-dest-action', text: 'connect' }));
  }
  else link.append(document.createTextNode(' · connected · '), el('span', { class: 'cxo-dest-target', text: row.target ?? (row.name === 'GitHub' ? 'choose a repository' : 'choose a team') }));
  link.setAttribute('data-cx-nav', '');
  return link;
}

export function sendCard(rows: TrackerRow[], ctx: ConsoleScreenContext): HTMLElement {
  const href = ctx.href({ page: 'settings', section: 'integrations' });
  return card({ heading: 'Send issues to', id: SEND_CARD_ID, level: 2, children: [el('div', { class: 'cxo-dests' }, rows.map((row) => destinationRow(row, href, ctx.isMember())))] });
}
