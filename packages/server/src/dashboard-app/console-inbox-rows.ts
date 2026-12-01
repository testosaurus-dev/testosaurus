import { consoleAgentChip } from './console-agent-chip';
import { agentStateOf, agoText, clockTime, exactTime, issueDisplayId, issueTitle, pathOf, severityOf, shortDate } from './console-issue-model';
import { el } from './dom';
import type { ListItem } from './submissions-api';
import { railClass, rank, reportCount, sevMeter, tag } from './ui';
import type { AgentChipState } from './ui';

export type RowDisplay = 'issues' | 'reports';

export interface RowEnv {
  display: RowDisplay;
  ranked: boolean;
  offset: number;
  agentKnown: boolean;
  narrow: boolean;
  folded: boolean;
  analysisOff: boolean;
  now: number;
  href(id: string): string;
}

export interface HeadEnv {
  display: RowDisplay;
  ranked: boolean;
  agentKnown: boolean;
  narrow: boolean;
  folded: boolean;
}

const RUNNING: ReadonlySet<string> = new Set(['pending', 'processing']);
const ANALYSING = 'analysing…';
const NOT_ANALYSED = 'not analysed';
const SEPARATOR = '·';

function tagged(node: HTMLElement, className: string): HTMLElement {
  node.classList.add(className);
  return node;
}

function separator(): HTMLElement {
  return el('span', { class: 'cxi-sep', 'aria-hidden': 'true', text: SEPARATOR });
}

export function severityWord(item: ListItem, analysisOff: boolean): string {
  const level = severityOf(item.severity);
  if (level) return level;
  if (analysisOff && item.distill_state === 'pending') return NOT_ANALYSED;
  return RUNNING.has(item.distill_state ?? '') ? ANALYSING : NOT_ANALYSED;
}

function severityCell(item: ListItem, analysisOff: boolean): HTMLElement {
  const level = severityOf(item.severity);
  if (level) return tagged(sevMeter(level), 'cxi-sev');
  return el('span', { class: 'cxi-sev cxi-sev-none' }, [
    el('span', { class: 'cxi-sev-dash', 'aria-hidden': 'true', text: '—' }),
    el('span', { class: 'cxi-sev-word', text: severityWord(item, analysisOff) })
  ]);
}

export function rowTitle(item: ListItem, display: RowDisplay): string {
  return display === 'reports' ? issueTitle({ title: null, raw_preview: item.raw_preview }) : issueTitle(item);
}

function chipStateOf(item: ListItem, agentKnown: boolean): AgentChipState {
  const state = agentStateOf(item, agentKnown);
  return state.kind === 'raised' ? { kind: 'raised', destination: state.destination } : state;
}

export function agentText(state: AgentChipState): string {
  switch (state.kind) {
    case 'none':
      return '';
    case 'no-fix':
      return 'no fix yet';
    case 'proposed':
      return state.checks && state.checks.failed > 0
        ? `fix proposed by ${state.agent}, ${state.checks.failed} of ${state.checks.total} checks failed`
        : `fix proposed by ${state.agent}`;
    case 'shipped':
      return `fix shipped by ${state.agent}`;
    case 'resolved':
      return 'resolved';
    case 'dismissed':
      return 'dismissed';
    case 'raised':
      return `sent to ${state.destination}`;
  }
}

function lastReport(item: ListItem, now: number): HTMLElement {
  return el('span', { class: 'cxi-last', title: exactTime(item.created_at), text: agoText(item.created_at, now) });
}

function agentCell(item: ListItem, env: RowEnv): HTMLElement | null {
  const state = chipStateOf(item, env.agentKnown);
  if (env.agentKnown) {
    if (env.folded && state.kind === 'none') return null;
    return el('span', { class: 'cxi-agent' }, [consoleAgentChip(state)]);
  }
  if (env.folded) return null;
  return el('span', { class: 'cxi-agent cxi-agent-last' }, [lastReport(item, env.now)]);
}

function metaChip(item: ListItem, env: RowEnv): HTMLElement | null {
  if (env.agentKnown) return null;
  const state = chipStateOf(item, false);
  return state.kind === 'none' ? null : el('span', { class: 'cxi-agent cxi-agent-meta' }, [consoleAgentChip(state)]);
}

function receivedText(item: ListItem, now: number): string {
  const sameDay = new Date(item.created_at).toDateString() === new Date(now).toDateString();
  return `received ${sameDay ? clockTime(item.created_at) : shortDate(item.created_at)}`;
}

function issueMeta(item: ListItem, env: RowEnv): HTMLElement {
  const meta = el('span', { class: 'cxi-meta' }, [el('span', { class: 'cxi-id', text: issueDisplayId(item) })]);
  if (item.category) meta.append(tag(item.category));
  const path = pathOf(item.url);
  if (path) meta.append(el('span', { class: 'cxi-path', text: path }));
  meta.append(el('span', { class: 'cxi-ago', title: exactTime(item.created_at), text: agoText(item.created_at, env.now) }));
  return meta;
}

function reportMeta(item: ListItem, env: RowEnv): HTMLElement {
  const meta = el('span', { class: 'cxi-meta' }, [el('span', { class: 'cxi-id', text: `→ ${issueDisplayId(item)}` })]);
  const path = pathOf(item.url);
  if (path) meta.append(el('span', { class: 'cxi-path', text: path }));
  meta.append(el('span', { class: 'cxi-ago', title: exactTime(item.created_at), text: receivedText(item, env.now) }));
  return meta;
}

function phoneMeta(item: ListItem, env: RowEnv): HTMLElement {
  const line = el('span', { class: 'cxi-line cxi-line2' }, [severityCell(item, env.analysisOff)]);
  if (env.display === 'reports') {
    line.append(separator(), el('span', { class: 'cxi-id', text: `→ ${issueDisplayId(item)}` }), separator(), el('span', { class: 'cxi-ago', text: receivedText(item, env.now) }));
    return line;
  }
  if (item.category) line.append(separator(), tag(item.category));
  const path = pathOf(item.url);
  if (path) line.append(separator(), el('span', { class: 'cxi-path', text: path }));
  return line;
}

function phoneContent(item: ListItem, env: RowEnv, index: number, open: boolean): HTMLElement[] {
  const first = el('span', { class: 'cxi-line cxi-line1' });
  if (env.ranked) first.append(tagged(rank(env.offset + index + 1, open), 'cxi-rank'));
  first.append(el('span', { class: 'cxi-title', text: rowTitle(item, env.display) }));
  const main = el('span', { class: 'cxi-main' }, [first, phoneMeta(item, env)]);
  const state = chipStateOf(item, env.agentKnown);
  if (env.display === 'issues' && (state.kind === 'proposed' || state.kind === 'shipped' || state.kind === 'raised')) main.append(el('span', { class: 'cxi-line cxi-line3' }, [consoleAgentChip(state)]));
  const parts: HTMLElement[] = [main];
  if (env.display === 'issues') parts.push(countOf(item));
  return parts;
}

function desktopContent(item: ListItem, env: RowEnv, index: number, open: boolean): HTMLElement[] {
  const reports = env.display === 'reports';
  const meta = reports ? reportMeta(item, env) : issueMeta(item, env);
  const parts: HTMLElement[] = [];
  if (env.ranked) parts.push(tagged(rank(env.offset + index + 1, open), 'cxi-rank'));
  parts.push(severityCell(item, env.analysisOff));
  parts.push(el('span', { class: reports ? 'cxi-issue cxi-report' : 'cxi-issue' }, [el('span', { class: 'cxi-title', text: rowTitle(item, env.display) }), meta]));
  if (reports) return parts;
  parts.push(countOf(item));
  const inline = metaChip(item, env);
  if (inline !== null) meta.append(inline);
  const agent = agentCell(item, env);
  if (agent === null) return parts;
  if (env.folded) meta.append(agent);
  else parts.push(agent);
  return parts;
}

function countOf(item: ListItem): HTMLElement {
  return tagged(reportCount(item.report_count ?? 1, { newCount: item.new_reports ?? 0 }), 'cxi-count');
}

function accessibleName(item: ListItem, env: RowEnv): string {
  const parts = [rowTitle(item, env.display), severityWord(item, env.analysisOff)];
  if (env.display === 'issues') {
    const count = item.report_count ?? 1;
    parts.push(`${count} ${count === 1 ? 'report' : 'reports'}`);
    if (item.new_reports) parts.push(`${item.new_reports} new`);
    if (!env.agentKnown) parts.push(`last report ${agoText(item.created_at, env.now)}`);
    const agent = agentText(chipStateOf(item, env.agentKnown));
    if (agent) parts.push(agent);
  } else {
    parts.push(receivedText(item, env.now));
  }
  return parts.join(', ');
}

export function buildRow(): HTMLElement {
  const input = el('input', { class: 'cxi-check-input' });
  input.setAttribute('type', 'checkbox');
  const label = el('label', { class: 'cxi-check' }, [input]);
  const link = el('a', { class: 'cxi-link' });
  const row = el('div', { class: 'cxi-row' }, [label, link]);
  row.setAttribute('role', 'listitem');
  return row;
}

export function fillRow(row: HTMLElement, env: RowEnv, item: ListItem, index: number, open: boolean): void {
  const link = row.querySelector<HTMLAnchorElement>('a.cxi-link')!;
  const input = row.querySelector<HTMLInputElement>('input.cxi-check-input')!;
  const level = severityOf(item.severity);
  row.className = level !== null && level !== 'low' ? `cxi-row ${railClass(level)}` : 'cxi-row';
  row.dataset.id = item.id;
  if (open) link.setAttribute('aria-current', 'true');
  else link.removeAttribute('aria-current');
  link.dataset.id = item.id;
  link.setAttribute('href', env.href(item.id));
  link.setAttribute('aria-label', accessibleName(item, env));
  link.classList.toggle('cxi-link-phone', env.narrow);
  link.replaceChildren(...(env.narrow ? phoneContent(item, env, index, open) : desktopContent(item, env, index, open)));
  input.setAttribute('aria-label', `Select ${rowTitle(item, env.display)}`);
}

export interface HeadControl {
  root: HTMLElement;
  selectAll: HTMLInputElement;
}

export function buildHead(env: HeadEnv): HeadControl {
  const input = el('input', { class: 'cxi-check-input', id: 'inbox-select-all' });
  input.setAttribute('type', 'checkbox');
  input.setAttribute('aria-label', 'Select all on this page');
  const check = el('label', { class: 'cxi-check' }, [input]);
  const cells = el('div', { class: env.narrow ? 'cxi-head-cells cxi-head-phone' : 'cxi-head-cells', 'aria-hidden': 'true' });
  if (env.narrow) {
    cells.append(el('span', { class: 'cxi-head-cell', text: 'select all' }));
  } else if (env.display === 'reports') {
    cells.append(el('span', { class: 'cxi-head-cell', text: 'severity' }), el('span', { class: 'cxi-head-cell', text: 'report' }));
  } else {
    if (env.ranked) cells.append(el('span', { class: 'cxi-head-cell', text: '#' }));
    cells.append(el('span', { class: 'cxi-head-cell', text: 'severity' }), el('span', { class: 'cxi-head-cell', text: 'issue' }), el('span', { class: 'cxi-head-cell cxi-head-end', text: 'reports' }));
    if (!env.folded) cells.append(el('span', { class: 'cxi-head-cell', text: env.agentKnown ? 'agent' : 'last report' }));
  }
  return { root: el('div', { class: 'cxi-head' }, [check, cells]), selectAll: input };
}
