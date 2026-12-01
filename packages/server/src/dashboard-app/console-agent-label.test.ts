import { describe, expect, it } from 'vitest';
import { agentLabel } from './console-agent-label';

describe('agentLabel', () => {
  it('names a connected agent by its client slug', () => {
    expect(agentLabel('claude-code', 'Claude Code on my laptop · Pocket Recipes')).toBe('claude-code');
    expect(agentLabel('codex', null)).toBe('codex');
  });

  it('falls back to the key or person name without a known client', () => {
    expect(agentLabel('other', 'ci bot')).toBe('ci bot');
    expect(agentLabel(null, 'agent triage 2026-10-01')).toBe('agent triage 2026-10-01');
    expect(agentLabel(undefined, 'Maya')).toBe('Maya');
    expect(agentLabel(null, null)).toBeNull();
  });
});
