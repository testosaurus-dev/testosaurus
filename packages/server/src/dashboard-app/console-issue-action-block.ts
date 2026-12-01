import { agentLabel } from './console-agent-label';
import { trackerStatus } from './console-issue-body';
import type { IssueLoad } from './console-issue-data';
import { clockTime, shortDate } from './console-issue-model';
import { ACTION_TEXT, fixChecks, pullRequestName } from './console-issue-state';
import type { StateActionId, StatePlan } from './console-issue-state';
import { richText } from './console-kit';
import { el } from './dom';
import { createPixelTesto } from './pixel-testo';
import { agentConnection, button, buttonLink } from './ui';
import type { AgentConnectionState, ButtonVariant } from './ui';

export type Invoke = (id: StateActionId, source: HTMLElement) => void;

export interface BlockOptions {
  load: IssueLoad;
  plan: StatePlan;
  agent: AgentConnectionState | null;
  compact: boolean;
  invoke: Invoke;
}

export function actionButton(id: StateActionId, plan: StatePlan, variant: ButtonVariant, invoke: Invoke): HTMLElement {
  const text = ACTION_TEXT[id];
  if (id === 'review-pr' && plan.prUrl) {
    const link = buttonLink({ label: text.label, href: plan.prUrl, variant, hint: text.hint, external: true });
    link.querySelector('.ui-btn-label')?.append(' ', el('span', { 'aria-hidden': 'true', text: '↗' }));
    link.dataset.action = id;
    return link;
  }
  const node = button({ label: text.label, variant, hint: text.hint });
  node.dataset.action = id;
  node.addEventListener('click', () => invoke(id, node));
  return node;
}

function plainBlock(options: BlockOptions): HTMLElement {
  const { plan, agent } = options;
  const head = el('div', { class: 'cxs-block-head' }, [el('p', { class: 'ui-eyebrow', text: plan.kind === 'B' ? 'agent' : 'fix it' })]);
  if (plan.kind === 'B' && agent) head.append(agentConnection(agent));
  const block = el('div', { class: 'cxs-block cxs-block-plain', 'data-state': plan.kind }, [head, el('p', { class: 'cxs-block-copy', text: plan.copy ?? '' })]);
  if (!options.compact && plan.primary) block.append(el('div', { class: 'cxs-block-actions' }, [actionButton(plan.primary, plan, 'primary', options.invoke)]));
  return block;
}

function logLine(className: string, parts: Array<Node | string>): HTMLElement {
  const line = el('div', { class: `loop-line ${className}`.trim() });
  line.append(...parts);
  return line;
}

function glyph(text: string, className = 'fix-glyph'): HTMLElement {
  return el('span', { class: className, 'aria-hidden': 'true', text });
}

function loopCard(options: BlockOptions): HTMLElement {
  const { plan, load } = options;
  const fix = load.fixes[0];
  const shipped = plan.kind === 'D';
  const mascot = createPixelTesto({ size: 16 }).element;
  const head = el('div', { class: 'loop-head' });
  head.append(mascot, el('span', { class: 'loop-eyebrow', text: 'agent loop' }));
  const agent = agentLabel(fix.keyClient, fix.keyName ?? fix.userName);
  if (agent) head.append(el('span', { class: 'loop-agent', text: agent }));

  const lines: HTMLElement[] = [];
  const pullRequest = pullRequestName(plan.prUrl);
  const first: Array<Node | string> = [glyph('✓'), ' ', el('span', { class: 'fix-word', text: shipped ? 'fix shipped' : 'fix proposed' })];
  if (fix.commit) first.push(` · commit ${fix.commit.slice(0, 7)}`);
  if (pullRequest) first.push(' · pull request ', el('span', { class: 'cxs-pr', text: pullRequest }));
  lines.push(logLine('', first));
  const checks = fixChecks(fix);
  if (checks && checks.failed > 0) lines.push(logLine('fix-checks fix-checks-failed', [glyph('✗', 'fix-glyph fix-glyph-failed'), ` ${checks.failed} of ${checks.total} checks failed`]));
  else if (checks) lines.push(logLine('fix-checks', [glyph('✓'), ` ${checks.passed} of ${checks.total} checks passed`]));
  const noted = fix.tests.find((test) => test.note);
  if (noted) lines.push(logLine('loop-test', ['$ ', el('span', { class: 'loop-cmd', text: noted.command }), '  ', el('span', { class: 'loop-note', text: noted.note ?? '' })]));

  const card = el('div', { class: 'cxs-block loop-card', 'data-state': plan.kind }, [head, el('div', { class: 'loop-log' }, lines)]);
  if (fix.summary.trim() !== '') {
    const summary = el('div', { class: 'loop-summary' });
    summary.append(richText(fix.summary));
    card.append(summary);
  }
  if (!options.compact) {
    const row = el('div', { class: 'loop-actions' });
    if (plan.primary) row.append(actionButton(plan.primary, plan, 'primary', options.invoke));
    if (plan.cardAction) row.append(actionButton(plan.cardAction, plan, 'secondary', options.invoke));
    row.append(el('span', { class: 'loop-recorded', text: `recorded ${shortDate(fix.createdAt)}, ${clockTime(fix.createdAt)}` }));
    card.append(row);
  }
  return card;
}

function closedBlock(options: BlockOptions): HTMLElement {
  const { plan, load } = options;
  const words = load.submission.status === 'dismissed' ? 'dismissed' : '✓ resolved';
  const block = el('div', { class: 'cxs-block cxs-block-line', 'data-state': plan.kind }, [el('p', { class: 'cxs-state-line', text: words })]);
  if (plan.blockAction) block.append(actionButton(plan.blockAction, plan, 'secondary', options.invoke));
  return block;
}

function trackerBlock(options: BlockOptions): HTMLElement {
  const tracker = trackerStatus(options.load);
  const words = `sent to ${tracker.destination}${tracker.number ? ` · ${tracker.number}` : ''}`;
  const line = el('p', { class: 'cxs-state-line' });
  if (tracker.href) {
    const link = el('a', { class: 'cxs-link', href: tracker.href, target: '_blank', rel: 'noopener noreferrer' });
    link.append(`${words} ↗`);
    line.append(link);
  } else line.append(words);
  return el('div', { class: 'cxs-block cxs-block-line', 'data-state': options.plan.kind }, [line]);
}

export function renderActionBlock(options: BlockOptions): HTMLElement {
  switch (options.plan.kind) {
    case 'A':
    case 'A-member':
    case 'B':
      return plainBlock(options);
    case 'C':
    case 'C-failed':
    case 'D':
      return loopCard(options);
    case 'E':
      return closedBlock(options);
    case 'F':
      return trackerBlock(options);
  }
}
