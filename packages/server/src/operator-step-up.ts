import type { Context, Next } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env, SessionVars } from './types';
import { decodeBase32, matchTotpStep, TOTP_MIN_KEY_BYTES } from './totp';
import { logFailure } from './log';

export const OPERATOR_STEP_UP_TTL_MS = 12 * 3_600_000;
export const OPERATOR_STEP_UP_MAX_ATTEMPTS = 5;
export const OPERATOR_STEP_UP_WINDOW_MS = 60_000;
export const OPERATOR_STEP_UP_DAILY_MAX = 20;
export const OPERATOR_STEP_UP_DAY_MS = 86_400_000;

export const STEP_UP_REQUIRED_CODE = 'operator_step_up_required';
export const STEP_UP_REQUIRED_MESSAGE = 'Enter your authenticator code to use operator tools';
export const STEP_UP_UNAVAILABLE_CODE = 'operator_step_up_unavailable';
export const STEP_UP_UNAVAILABLE_MESSAGE = 'Operator codes are not set up on this server';
export const STEP_UP_INVALID_CODE = 'operator_step_up_invalid';
export const STEP_UP_INVALID_MESSAGE = 'That code is not valid';
export const STEP_UP_LIMITED_CODE = 'rate_limited';
export const STEP_UP_MINUTE_LIMIT_MESSAGE = 'Too many codes; wait a minute and try again';
export const STEP_UP_DAY_LIMIT_MESSAGE = 'Too many codes today; operator tools stay locked for up to 24 hours';

export type StepUpResult =
  | { kind: 'granted'; expiresAt: string }
  | { kind: 'invalid' }
  | { kind: 'limited'; scope: 'minute' | 'day'; retryAfterSeconds: number };

interface AttemptCount {
  attempts: number;
  day_attempts: number;
  day_started_at: string;
}

type OperatorContext = Context<{ Bindings: Env; Variables: SessionVars }>;

export function operatorTotpKey(env: Pick<Env, 'OPERATOR_TOTP_SECRET'>): Uint8Array | null {
  const key = decodeBase32(env.OPERATOR_TOTP_SECRET ?? '');
  return key !== null && key.length >= TOTP_MIN_KEY_BYTES ? key : null;
}

export async function hasOperatorStepUp(db: D1Database, sessionId: string, userId: string, now: Date = new Date()): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS found FROM operator_step_ups WHERE session_id = ? AND user_id = ? AND expires_at > ?')
    .bind(sessionId, userId, now.toISOString())
    .first<{ found: number }>();
  return row?.found === 1;
}

async function countAttempt(db: D1Database, userId: string, now: Date): Promise<AttemptCount> {
  const row = await db.prepare(
    'INSERT INTO operator_step_up_attempts (user_id, window_started_at, attempts, day_started_at, day_attempts) VALUES (?1, ?2, 1, ?2, 1) '
      + 'ON CONFLICT(user_id) DO UPDATE SET '
      + 'attempts = CASE WHEN window_started_at <= ?3 THEN 1 ELSE attempts + 1 END, '
      + 'window_started_at = CASE WHEN window_started_at <= ?3 THEN ?2 ELSE window_started_at END, '
      + 'day_attempts = CASE WHEN day_started_at <= ?4 THEN 1 ELSE day_attempts + 1 END, '
      + 'day_started_at = CASE WHEN day_started_at <= ?4 THEN ?2 ELSE day_started_at END '
      + 'RETURNING attempts, day_attempts, day_started_at'
  )
    .bind(userId, now.toISOString(), new Date(now.getTime() - OPERATOR_STEP_UP_WINDOW_MS).toISOString(), new Date(now.getTime() - OPERATOR_STEP_UP_DAY_MS).toISOString())
    .first<AttemptCount>();
  if (row === null) throw new Error('operator step-up attempt was not counted');
  return row;
}

function refuse(reason: 'invalid_code' | 'replayed_code' | 'minute_limit' | 'day_limit'): void {
  logFailure('operator_step_up.refused', { reason });
}

export async function stepUpOperatorSession(
  db: D1Database,
  key: Uint8Array,
  request: { sessionId: string; userId: string; code: string },
  now: Date = new Date()
): Promise<StepUpResult> {
  const count = await countAttempt(db, request.userId, now);
  if (count.day_attempts > OPERATOR_STEP_UP_DAILY_MAX) {
    refuse('day_limit');
    const dayEndsMs = Date.parse(count.day_started_at) + OPERATOR_STEP_UP_DAY_MS;
    return { kind: 'limited', scope: 'day', retryAfterSeconds: Math.max(1, Math.ceil((dayEndsMs - now.getTime()) / 1000)) };
  }
  if (count.attempts > OPERATOR_STEP_UP_MAX_ATTEMPTS) {
    refuse('minute_limit');
    return { kind: 'limited', scope: 'minute', retryAfterSeconds: OPERATOR_STEP_UP_WINDOW_MS / 1000 };
  }
  const step = await matchTotpStep(key, request.code, now.getTime());
  if (step === null) {
    refuse('invalid_code');
    return { kind: 'invalid' };
  }
  const claim = await db.prepare(
    'INSERT INTO operator_totp_state (id, last_step, updated_at) VALUES (1, ?, ?) '
      + 'ON CONFLICT(id) DO UPDATE SET last_step = excluded.last_step, updated_at = excluded.updated_at '
      + 'WHERE excluded.last_step > operator_totp_state.last_step'
  )
    .bind(step, now.toISOString())
    .run();
  if (claim.meta.changes !== 1) {
    refuse('replayed_code');
    return { kind: 'invalid' };
  }
  const expiresAt = new Date(now.getTime() + OPERATOR_STEP_UP_TTL_MS).toISOString();
  await db.batch([
    db.prepare(
      'INSERT INTO operator_step_ups (session_id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?) '
        + 'ON CONFLICT(session_id) DO UPDATE SET user_id = excluded.user_id, expires_at = excluded.expires_at, created_at = excluded.created_at'
    ).bind(request.sessionId, request.userId, expiresAt, now.toISOString()),
    db.prepare('DELETE FROM operator_step_up_attempts WHERE user_id = ?').bind(request.userId)
  ]);
  return { kind: 'granted', expiresAt };
}

export async function requireOperatorStepUp(c: OperatorContext, next: Next): Promise<Response | void> {
  c.header('Cache-Control', 'no-store');
  if (operatorTotpKey(c.env) === null) return c.json({ error: STEP_UP_UNAVAILABLE_MESSAGE, code: STEP_UP_UNAVAILABLE_CODE }, 403);
  const session = c.get('session');
  if (!(await hasOperatorStepUp(c.env.DB, session.session.id, session.user.id))) {
    return c.json({ error: STEP_UP_REQUIRED_MESSAGE, code: STEP_UP_REQUIRED_CODE }, 403);
  }
  await next();
}
