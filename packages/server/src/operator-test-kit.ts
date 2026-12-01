import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { decodeBase32, totpCode, totpStep } from './totp';
import { stepUpOperatorSession } from './operator-step-up';

export const TEST_OPERATOR_TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

function testKey(): Uint8Array {
  const key = decodeBase32(TEST_OPERATOR_TOTP_SECRET);
  if (key === null) throw new Error('test operator secret did not decode');
  return key;
}

export function testOperatorCode(offsetSteps = 0, nowMs: number = Date.now()): Promise<string> {
  return totpCode(testKey(), totpStep(nowMs) + offsetSteps);
}

export async function stepUpThroughRoute<E extends object>(app: Hono<E>, env: Env, cookie: string, offsetSteps = 0): Promise<Response> {
  return app.request('/api/operator/step-up', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: new URL(env.APP_BASE_URL ?? 'http://localhost').origin, cookie },
    body: JSON.stringify({ code: await testOperatorCode(offsetSteps) })
  }, env);
}

export async function grantTestStepUp(db: D1Database, sessionId: string, userId: string, offsetSteps = 0): Promise<void> {
  const now = new Date();
  await db.prepare('INSERT OR IGNORE INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(sessionId, new Date(now.getTime() + 86_400_000).toISOString(), `test-${sessionId}`, now.toISOString(), now.toISOString(), userId)
    .run();
  const result = await stepUpOperatorSession(db, testKey(), { sessionId, userId, code: await testOperatorCode(offsetSteps, now.getTime()) }, now);
  if (result.kind !== 'granted') throw new Error(`test step-up was refused: ${result.kind}`);
}
