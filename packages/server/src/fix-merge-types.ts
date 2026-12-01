export const FIX_MERGE_OUTCOMES = ['open', 'merged', 'closed', 'gone', 'unlinked', 'merged_before_record', 'wrong_base', 'stopped'] as const;

export type FixMergeOutcome = (typeof FIX_MERGE_OUTCOMES)[number];

export const ISSUE_FIX_SOURCES = ['coding_run', 'merge'] as const;

export type IssueFixSource = (typeof ISSUE_FIX_SOURCES)[number];

export interface FixMergeState {
  state: FixMergeOutcome;
  mergedAt: string | null;
  base: string | null;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface FixMergeBackoffStep {
  untilAgeMs: number;
  everyMs: number;
}

export const FIX_MERGE_BACKOFF: readonly FixMergeBackoffStep[] = [
  { untilAgeMs: 2 * HOUR_MS, everyMs: 5 * MINUTE_MS },
  { untilAgeMs: DAY_MS, everyMs: 30 * MINUTE_MS },
  { untilAgeMs: 14 * DAY_MS, everyMs: 6 * HOUR_MS },
  { untilAgeMs: 30 * DAY_MS, everyMs: DAY_MS }
];

export const FIX_MERGE_STOP_AGE_MS = 30 * DAY_MS;

export const FIX_MERGE_TICK_BUDGET = {
  githubCalls: 20,
  githubConcurrency: 4,
  enrolRows: 100,
  d1Statements: 100
} as const;

export const FIX_MERGE_NOT_FOUND_LIMIT = 3;

export const FIX_MERGE_RECONNECT_NOTICE_MS = DAY_MS;

export const FIX_MERGE_RATE_LIMIT_FALLBACK_MS = MINUTE_MS;

export const FIX_MERGE_PR_URL = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)$/;

export const FIX_MERGE_AUDIT_ACTION = 'system.issue.fix_shipped_on_merge';

export const FIX_MERGE_NOTES = {
  renamed: 'the repository was renamed or moved; mark it by hand',
  stopped: 'no merge seen in 30 days; mark it by hand if it merged'
} as const;

export function fixMergeShippedSummary(base: string): string {
  return `Merged into ${base}, seen by Testosaurus on GitHub. This records the merge, not a deploy.`;
}

export const FIX_BRIDGE_SUMMARY = 'Testosaurus opened a draft pull request for this issue.';

export const FIX_BRIDGE_TESTS_MAX = 5;

export const FIX_BRIDGE_COMMAND_MAX = 200;
