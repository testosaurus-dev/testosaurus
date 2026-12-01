import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from '../test-env';
import { recordActivationEvent, recordActivationOnce } from './activation';

type ActivationRow = {
  id: string;
  user_id: string | null;
  project_id: string | null;
  event: string;
  meta_json: string;
  created_at: string;
};

async function listEvents(db: D1Database, event?: string): Promise<ActivationRow[]> {
  const sql = 'SELECT id, user_id, project_id, event, meta_json, created_at FROM activation_events';
  const stmt = event
    ? db.prepare(`${sql} WHERE event = ? ORDER BY created_at`).bind(event)
    : db.prepare(`${sql} ORDER BY created_at`).bind();
  const rows = await stmt.all<ActivationRow>();
  return rows.results;
}

describe('0025 migration', () => {
  it('creates the activation_events table and its indexes', async () => {
    const db = await createTestD1();
    const rows = (await db.prepare(
      "SELECT name, type FROM sqlite_master WHERE name = 'activation_events' OR name LIKE 'idx_activation_events%' ORDER BY name"
    ).bind().all()) as { results: Array<{ name: string; type: string }> };
    expect(rows.results).toEqual([
      { name: 'activation_events', type: 'table' },
      { name: 'idx_activation_events_created', type: 'index' },
      { name: 'idx_activation_events_first', type: 'index' },
      { name: 'idx_activation_events_user', type: 'index' }
    ]);
  });
});

describe('db/activation', () => {
  it('recordActivationEvent inserts a row with the given columns', async () => {
    const db = await createTestD1();
    await recordActivationEvent(db, { userId: 'u1', projectId: 'p1', event: 'project_created', meta: { plan: 'free' } });
    const rows = await listEvents(db);
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe('u1');
    expect(rows[0].project_id).toBe('p1');
    expect(rows[0].event).toBe('project_created');
    expect(JSON.parse(rows[0].meta_json)).toEqual({ plan: 'free' });
    expect(Number.isNaN(Date.parse(rows[0].created_at))).toBe(false);
    expect(rows[0].id).toBeTruthy();
  });

  it('recordActivationEvent defaults project_id to null and meta to an empty object', async () => {
    const db = await createTestD1();
    await recordActivationEvent(db, { userId: 'u1', event: 'signup' });
    const rows = await listEvents(db);
    expect(rows[0].project_id).toBeNull();
    expect(rows[0].meta_json).toBe('{}');
  });

  it('recordActivationEvent allows repeats for the same user and event', async () => {
    const db = await createTestD1();
    await recordActivationEvent(db, { userId: 'u1', event: 'token_minted' });
    await recordActivationEvent(db, { userId: 'u1', event: 'token_minted' });
    expect((await listEvents(db, 'token_minted')).length).toBe(2);
  });

  it('recordActivationOnce inserts the first first_* row and ignores later duplicates', async () => {
    const db = await createTestD1();
    const first = await recordActivationOnce(db, { userId: 'u1', projectId: 'p1', event: 'first_resolve', meta: { projectId: 'p1' } });
    expect(first).toBe(true);
    const second = await recordActivationOnce(db, { userId: 'u1', projectId: 'p2', event: 'first_resolve', meta: { projectId: 'p2' } });
    expect(second).toBe(false);
    const rows = await listEvents(db, 'first_resolve');
    expect(rows.length).toBe(1);
    expect(rows[0].project_id).toBe('p1');
    expect(JSON.parse(rows[0].meta_json)).toEqual({ projectId: 'p1' });
  });

  it('recordActivationOnce dedupes per user, not globally', async () => {
    const db = await createTestD1();
    expect(await recordActivationOnce(db, { userId: 'u1', event: 'first_resolve' })).toBe(true);
    expect(await recordActivationOnce(db, { userId: 'u2', event: 'first_resolve' })).toBe(true);
    expect((await listEvents(db, 'first_resolve')).length).toBe(2);
  });

  it('the partial unique index only guards first_* events', async () => {
    const db = await createTestD1();
    expect(await recordActivationOnce(db, { userId: 'u1', event: 'mcp_key_created' })).toBe(true);
    expect(await recordActivationOnce(db, { userId: 'u1', event: 'mcp_key_created' })).toBe(true);
    expect((await listEvents(db, 'mcp_key_created')).length).toBe(2);
  });
});
