import { el } from './dom';
import { agentChip } from './ui';
import type { AgentChipState } from './ui';

function glyph(text: string, className = 'agent-glyph'): HTMLSpanElement {
  return el('span', { class: className, 'aria-hidden': 'true', text });
}

function stateLine(lead: HTMLSpanElement, agent: string, word: string): HTMLSpanElement {
  const line = el('span', { class: 'agent-line' });
  line.append(lead, el('span', { class: 'agent-name', text: agent }), el('span', { class: 'agent-state' }, [glyph('→'), el('span', { text: word })]));
  return line;
}

export function consoleAgentChip(state: AgentChipState): HTMLElement {
  if (state.kind === 'raised') return agentChip({ kind: 'raised', destination: state.destination });
  if (state.kind !== 'proposed' && state.kind !== 'shipped') return agentChip(state);
  const proposed = state.kind === 'proposed';
  const chip = el('span', { class: `agent-chip agent-chip-${state.kind}` });
  chip.append(stateLine(proposed ? glyph('●', 'agent-dot') : glyph('✓'), state.agent, proposed ? 'fix proposed' : 'fix shipped'));
  if (proposed && state.checks && state.checks.failed > 0) {
    chip.append(el('span', { class: 'agent-line agent-sub agent-failed' }, [glyph('✗'), el('span', { text: `${state.checks.failed} of ${state.checks.total} checks failed` })]));
  }
  return chip;
}
