import type { UsageResourceRow } from './billing-api';

const PAUSE_ORDER = ['submissions', 'storage', 'seats'];

const ACCEPTED_NOUN: Record<string, string> = {
  submissions: 'reports',
  storage: 'uploads',
  seats: 'new members'
};

export const PAUSE_RULE = "Extra usage pauses when your credit cannot cover this month's extra usage plus one more unit; adding credit resumes it.";

export function pausedOverageIds(rows: ReadonlyArray<UsageResourceRow>): string[] {
  return PAUSE_ORDER.filter((id) => rows.some((row) => row.id === id && row.overageBlocked === true));
}

export function keepAcceptingText(ids: ReadonlyArray<string>): string {
  const nouns = PAUSE_ORDER.filter((id) => ids.includes(id)).map((id) => ACCEPTED_NOUN[id]);
  const list = nouns.length > 1 ? `${nouns.slice(0, -1).join(', ')} and ${nouns[nouns.length - 1]}` : nouns.join('');
  return `keep accepting ${list} over your plan`;
}
