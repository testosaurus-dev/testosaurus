import type { IssueFix } from './fixes-api';
import type { AgentConnectionState } from './ui';

export type IssueStateKind = 'A' | 'A-member' | 'B' | 'C' | 'C-failed' | 'D' | 'E' | 'F';
export type StateActionId = 'connect' | 'copy-line' | 'copy-prompt' | 'resolve' | 'reopen' | 'review-pr' | 'ship';

export interface StateInput {
  status: string;
  fix: IssueFix | null;
  agent: AgentConnectionState | null;
}

export interface StatePlan {
  kind: IssueStateKind;
  primary: StateActionId | null;
  cardAction: StateActionId | null;
  blockAction: StateActionId | null;
  footer: StateActionId[];
  copy: string | null;
  prUrl: string | null;
}

export interface ActionText {
  label: string;
  hint?: string;
}

export const ACTION_TEXT: Readonly<Record<StateActionId, ActionText>> = {
  connect: { label: 'connect claude code to fix this', hint: '⏎' },
  'copy-line': { label: 'copy for claude code', hint: 'C' },
  'copy-prompt': { label: 'copy fix prompt', hint: 'C' },
  resolve: { label: 'resolve', hint: 'R' },
  reopen: { label: 'reopen', hint: 'R' },
  'review-pr': { label: 'review pull request', hint: 'P' },
  ship: { label: 'mark fix shipped', hint: 'S' }
};

const COPY_A = 'Connect once and Claude Code can read this issue, its screenshots and console, then record its fix here.';
const COPY_A_MEMBER = 'Paste the prompt into your coding agent. It has the reports, steps and console.';
const COPY_B = 'Paste it into Claude Code. It reads the reports, screenshots and console over MCP.';

export function httpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

function issueStateKind(input: StateInput): IssueStateKind {
  if (input.status === 'resolved' || input.status === 'dismissed') return 'E';
  if (input.status === 'raised') return 'F';
  const fix = input.fix;
  if (fix?.state === 'shipped') return 'D';
  if (fix?.state === 'proposed') return fix.tests.some((test) => !test.passed) ? 'C-failed' : 'C';
  if (input.agent === null) return 'A-member';
  return input.agent.kind === 'none' ? 'A' : 'B';
}

export function issueStatePlan(input: StateInput): StatePlan {
  const kind = issueStateKind(input);
  const prUrl = kind === 'C' || kind === 'C-failed' || kind === 'D' ? httpsUrl(input.fix?.prUrl) : null;
  const base: StatePlan = { kind, primary: null, cardAction: null, blockAction: null, footer: [], copy: null, prUrl };
  switch (kind) {
    case 'A':
      return { ...base, primary: 'connect', footer: ['copy-prompt', 'resolve'], copy: COPY_A };
    case 'A-member':
      return { ...base, primary: 'copy-prompt', footer: ['resolve'], copy: COPY_A_MEMBER };
    case 'B':
      return { ...base, primary: 'copy-line', footer: ['resolve'], copy: COPY_B };
    case 'C':
    case 'C-failed':
      return { ...base, primary: prUrl ? 'review-pr' : 'ship', cardAction: prUrl ? 'ship' : null, footer: ['copy-prompt', 'resolve'] };
    case 'D':
      return { ...base, primary: 'resolve' };
    case 'E':
      return { ...base, blockAction: 'reopen' };
    case 'F':
      return { ...base, footer: ['resolve'] };
  }
}

export interface FixChecks {
  passed: number;
  failed: number;
  total: number;
}

export function fixChecks(fix: IssueFix): FixChecks | null {
  const total = fix.tests.length;
  if (total === 0) return null;
  const failed = fix.tests.filter((test) => !test.passed).length;
  return { passed: total - failed, failed, total };
}

export function pullRequestName(prUrl: string | null): string | null {
  if (!prUrl) return null;
  try {
    const found = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/.exec(new URL(prUrl).pathname);
    return found ? `${found[1]}/${found[2]}#${found[3]}` : null;
  } catch {
    return null;
  }
}
