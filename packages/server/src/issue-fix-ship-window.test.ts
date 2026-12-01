import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';

const removal = vi.hoisted(() => ({ run: null as null | (() => Promise<void>) }));

vi.mock('./db/issue-fixes', async (original) => {
  const actual = await original<typeof import('./db/issue-fixes')>();
  return {
    ...actual,
    userMayRecordFix: async (db: D1Database, userId: string, ownerId: string) => {
      const allowed = await actual.userMayRecordFix(db, userId, ownerId);
      if (removal.run) {
        const run = removal.run;
        removal.run = null;
        await run();
      }
      return allowed;
    }
  };
});

import { createTestD1, seedUser } from './test-env';
import { dashboardRoutes } from './dashboard';
import type { Env } from './types';

const NOW = '2026-10-17T08:00:00.000Z';

function authFor(userId: string): never {
  return { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: `${userId}@x.test`, emailVerified: true }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
}

describe('POST /issues/:id/fixes when the member is removed after the permission check', () => {
  it('resolves nothing, stores no fix and no audit entry, and answers 403', async () => {
    const db = await createTestD1();
    const env = { DB: db } as unknown as Env;
    const ownerId = await seedUser(db, 'owner@x.test', 'password-12345', 'Owner');
    const memberId = await seedUser(db, 'member@x.test', 'password-12345', 'Member');
    await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('m1', ?, ?, 'member@x.test', 'member', 'active', ?, ?)").bind(ownerId, memberId, NOW, NOW).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-1', ownerId, 'App', NOW).run();
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('issue-1', 'project-1', 'done', ?, ?)").bind(NOW, NOW).run();
    removal.run = async () => { await db.prepare("UPDATE workspace_members SET status = 'removed' WHERE id = 'm1'").run(); };

    const res = await Promise.resolve(dashboardRoutes(authFor(memberId)).request('/issues/issue-1/fixes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ resolve: true, expectedRevision: 1 }) }, env));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'You cannot record a fix in this workspace.' });
    expect(await db.prepare("SELECT status, revision FROM issue_groups WHERE id = 'issue-1'").first()).toEqual({ status: 'new', revision: 1 });
    expect(await db.prepare("SELECT status FROM submissions WHERE issue_id = 'issue-1'").all()).toMatchObject({ results: [] });
    expect((await db.prepare('SELECT COUNT(*) AS c FROM issue_fixes').first<{ c: number }>())?.c).toBe(0);
    expect((await db.prepare("SELECT COUNT(*) AS c FROM management_audit WHERE action = 'dashboard.issue.fix_shipped'").first<{ c: number }>())?.c).toBe(0);
  });
});
