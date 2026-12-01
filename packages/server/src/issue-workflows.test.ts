import { describe, expect, it } from 'vitest';
import type { CodingRunRow } from './coding-common';
import type { IssueGroup } from './issue-group-types';
import { codingIssueEvidence } from './issue-workflows';
import type { Env } from './types';

const issue: IssueGroup = {
  id: 'issue-1',
  project_id: 'p1',
  representative_submission_id: 's1',
  distilled: JSON.stringify({ title: 'Pay button does nothing', category: 'bug', severity: 'high', summary: 'Nothing happens.', steps: ['Click Pay'] }),
  distill_state: 'done',
  distill_error: null,
  status: 'new',
  revision: 1,
  evidence_revision: 1,
  analyzed_evidence_revision: 1,
  queued_evidence_revision: 0,
  created_at: '2026-10-01T00:00:00.000Z',
  last_seen_at: '2026-10-01T00:00:00.000Z',
  merged_into_id: null,
  report_count: 1
};

function context(entries: number, textLength: number): string {
  return JSON.stringify({
    url: 'https://shop.example.com/pay',
    title: 'Pay',
    userAgent: 'Mozilla/5.0',
    viewport: { width: 1280, height: 800 },
    language: 'en',
    console: Array.from({ length: entries }, (_, index) => ({ level: 'error', text: `${index}:`.padEnd(textLength, 'x'), time: '2026-10-01T00:00:00.000Z' }))
  });
}

function envWith(raw: string, serializedContext: string): Env {
  return {
    DB: {
      prepare(sql: string) {
        return {
          bind() {
            return {
              async first() {
                if (sql.includes('FROM issue_groups')) return issue;
                if (sql.includes('SELECT raw,context,created_at FROM submissions')) return { raw, context: serializedContext, created_at: '2026-10-01T00:00:00.000Z' };
                return null;
              },
              async all() {
                return { results: [] };
              }
            };
          }
        };
      }
    }
  } as unknown as Env;
}

describe('codingIssueEvidence caps the main report like its occurrences', () => {
  const run = { issue_id: 'issue-1', owner_id: 'owner-1', project_id: 'p1', submission_id: 's1' } as CodingRunRow;

  it('keeps at most 10 console entries of 1000 characters', async () => {
    const evidence = await codingIssueEvidence(envWith('Pay button does nothing.', context(20, 1900)), run);
    expect(evidence.context.console).toHaveLength(10);
    expect(evidence.context.console.every((entry) => entry.text.length === 1000)).toBe(true);
  });

  it('keeps the newest console entries, which are the ones closest to the report', async () => {
    const evidence = await codingIssueEvidence(envWith('Pay button does nothing.', context(20, 20)), run);
    expect(evidence.context.console.map((entry) => entry.text.split(':')[0])).toEqual(['10', '11', '12', '13', '14', '15', '16', '17', '18', '19']);
  });

  it('slices the raw report text to 2000 characters', async () => {
    const evidence = await codingIssueEvidence(envWith('r'.repeat(5000), context(1, 20)), run);
    expect(evidence.raw).toHaveLength(2000);
  });
});
