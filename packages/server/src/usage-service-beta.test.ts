import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { buildResourceRow } from './usage-service';
import type { WorkspaceContext } from './usage-service';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { resolveAccountAccess } from './account-access';

async function betaContext(db: D1Database, email: string, sponsoredMicros: number): Promise<WorkspaceContext> {
  const ownerId = await seedUser(db, email, 'password123', 'Beta');
  const now = new Date();
  await db
    .prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, sponsored_balance_micros, sponsored_granted_micros, created_by, updated_at) VALUES (?, 'beta', ?, ?, ?, 10000000, 'test', ?)")
    .bind(ownerId, now.toISOString(), new Date(now.getTime() + 30 * 86_400_000).toISOString(), sponsoredMicros, now.toISOString())
    .run();
  return { db, env: { ...SANDBOX_BILLING_ENV }, ownerId, plan: 'pro', access: await resolveAccountAccess(db, ownerId) };
}

describe('beta AI usage behavior copy', () => {
  it('promises the sponsored grant only while some of it remains', async () => {
    const db = await createTestD1();
    const funded = await buildResourceRow(await betaContext(db, 'funded@x.test', 4_000_000), '2026-10', 'ai');
    expect(funded.behavior).toContain('separate sponsored AI grant');
    expect(funded.policy).toBe('overage');
  });

  it('names the beta in the non-AI behavior text', async () => {
    const db = await createTestD1();
    const row = await buildResourceRow(await betaContext(db, 'alpha@x.test', 4_000_000), '2026-10', 'submissions');
    expect(row.behavior).toContain('during your beta');
  });

  it('says the grant is used up once the balance reaches zero', async () => {
    const db = await createTestD1();
    const spent = await buildResourceRow(await betaContext(db, 'spent@x.test', 0), '2026-10', 'ai');
    expect(spent.behavior).not.toContain('separate sponsored AI grant');
    expect(spent.behavior).toContain('used up');
    expect(spent.behavior).toContain('operator adds credit');
    expect(spent.policy).toBe('stop');
  });
});
