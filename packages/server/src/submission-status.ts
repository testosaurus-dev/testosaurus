export type SubmissionStatus = 'new' | 'resolved' | 'dismissed' | 'raised';

export interface SubmissionState {
  status: SubmissionStatus;
  raisedRef: string | null;
}

export class InvalidStatusError extends Error {}
export class InvalidRaisedRefError extends Error {}

const VALID_STATUSES: readonly SubmissionStatus[] = ['new', 'resolved', 'dismissed', 'raised'];

export function applyStatusTransition(currentRaisedRef: string | null, target: string, ref?: unknown): SubmissionState {
  if (!(VALID_STATUSES as readonly string[]).includes(target)) {
    throw new InvalidStatusError('invalid status');
  }
  if (target === 'raised') {
    if (typeof ref !== 'string') throw new InvalidRaisedRefError('raised requires an http(s) issue ref');
    let parsed: URL;
    try {
      parsed = new URL(ref);
    } catch {
      throw new InvalidRaisedRefError('raised requires an http(s) issue ref');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new InvalidRaisedRefError('raised requires an http(s) issue ref');
    }
    return { status: 'raised', raisedRef: parsed.href };
  }
  if (target === 'new') {
    return { status: 'new', raisedRef: null };
  }
  return { status: target as SubmissionStatus, raisedRef: currentRaisedRef };
}
