import { describe, expect, it } from 'vitest';
import type { UsageResourceRow } from './billing-api';
import { PAUSE_RULE, keepAcceptingText, pausedOverageIds } from './overage-pause';

function row(id: string, overageBlocked?: boolean): UsageResourceRow {
  return { id, overageBlocked } as UsageResourceRow;
}

describe('overage pause text', () => {
  it('names one, two or three paused things', () => {
    expect(keepAcceptingText(['submissions'])).toBe('keep accepting reports over your plan');
    expect(keepAcceptingText(['storage', 'submissions'])).toBe('keep accepting reports and uploads over your plan');
    expect(keepAcceptingText(['seats', 'storage', 'submissions'])).toBe('keep accepting reports, uploads and new members over your plan');
  });

  it('lists blocked rows in a fixed order and ignores the rest', () => {
    const rows = [row('seats', true), row('ai', true), row('storage', false), row('submissions', true), row('retention')];
    expect(pausedOverageIds(rows)).toEqual(['submissions', 'seats']);
  });

  it('states the rule without any amount owed', () => {
    expect(PAUSE_RULE).toBe("Extra usage pauses when your credit cannot cover this month's extra usage plus one more unit; adding credit resumes it.");
    expect(PAUSE_RULE).not.toMatch(/owe/i);
  });
});
