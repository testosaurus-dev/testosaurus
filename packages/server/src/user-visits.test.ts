import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from './test-members';
import { getJson, seedIssue, seedProject, seedReport, send, signIn } from './data-lane-kit';
import type { Login } from './data-lane-kit';
import { parseNewSince, recordVisit } from './user-visits';

const MINUTE = 60_000;

interface Visit {
  since: string | null;
  newReports: number;
  newIssues: number;
}

interface Row {
  user_id: string;
  previous_at: string | null;
  last_at: string;
}

async function rows(db: D1Database): Promise<Row[]> {
  return (await db.prepare('SELECT user_id, previous_at, last_at FROM user_visits ORDER BY user_id').all<Row>()).results;
}

async function seedUserOnly(db: D1Database, id: string): Promise<void> {
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)')
    .bind(id, id, `${id}@x.test`, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z').run();
}

async function visit(login: Login, project?: string): Promise<Visit> {
  const { status, body } = await getJson<{ visit: Visit }>(login, `/api/console/status${project ? `?project=${project}` : ''}`);
  expect(status).toBe(200);
  return body.visit;
}

const ago = (minutes: number): string => new Date(Date.now() - minutes * MINUTE).toISOString();

describe('recordVisit', () => {
  it('inserts a first visit with no previous time', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    expect(await recordVisit(db, 'u1', t0)).toBeNull();
    expect(await rows(db)).toEqual([{ user_id: 'u1', previous_at: null, last_at: t0.toISOString() }]);
  });

  it('moves last_at only when it is older than 5 minutes and previous_at only after a gap over 30 minutes', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    const at = (minutes: number) => new Date(t0.getTime() + minutes * MINUTE);
    await recordVisit(db, 'u1', t0);
    expect(await recordVisit(db, 'u1', at(4))).toBeNull();
    expect((await rows(db))[0]).toMatchObject({ previous_at: null, last_at: t0.toISOString() });
    expect(await recordVisit(db, 'u1', at(6))).toBeNull();
    expect((await rows(db))[0]).toMatchObject({ previous_at: null, last_at: at(6).toISOString() });
    expect(await recordVisit(db, 'u1', at(36))).toBeNull();
    expect((await rows(db))[0]).toMatchObject({ previous_at: null, last_at: at(36).toISOString() });
    expect(await recordVisit(db, 'u1', at(36 + 31))).toBe(at(36).toISOString());
    expect((await rows(db))[0]).toMatchObject({ previous_at: at(36).toISOString(), last_at: at(36 + 31).toISOString() });
  });

  it('writes nothing for a poll inside the visit', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    await db.prepare('CREATE TABLE visit_writes (n INTEGER)').run();
    await db.prepare('CREATE TRIGGER visit_insert AFTER INSERT ON user_visits BEGIN INSERT INTO visit_writes VALUES (1); END').run();
    await db.prepare('CREATE TRIGGER visit_update AFTER UPDATE ON user_visits BEGIN INSERT INTO visit_writes VALUES (1); END').run();
    const writes = async () => Number((await db.prepare('SELECT COUNT(*) AS n FROM visit_writes').first<{ n: number }>())?.n ?? 0);
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    await recordVisit(db, 'u1', t0);
    expect(await writes()).toBe(1);
    for (const seconds of [30, 60, 90, 240]) {
      expect(await recordVisit(db, 'u1', new Date(t0.getTime() + seconds * 1000))).toBeNull();
    }
    expect(await writes()).toBe(1);
    await recordVisit(db, 'u1', new Date(t0.getTime() + 6 * MINUTE));
    expect(await writes()).toBe(2);
  });

  it('keeps a gap of exactly 30 minutes inside the visit', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    await recordVisit(db, 'u1', t0);
    expect(await recordVisit(db, 'u1', new Date(t0.getTime() + 30 * MINUTE))).toBeNull();
    expect((await rows(db))[0].previous_at).toBeNull();
  });

  it('does not move previous_at twice when two polls arrive in the same instant after a gap', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    const later = new Date(t0.getTime() + 45 * MINUTE);
    await recordVisit(db, 'u1', t0);
    expect(await recordVisit(db, 'u1', later)).toBe(t0.toISOString());
    expect(await recordVisit(db, 'u1', later)).toBe(t0.toISOString());
    expect((await rows(db))[0]).toEqual({ user_id: 'u1', previous_at: t0.toISOString(), last_at: later.toISOString() });
  });

  it('does not move previous_at twice for polls issued together', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    const later = new Date(t0.getTime() + 45 * MINUTE);
    await recordVisit(db, 'u1', t0);
    const answers = await Promise.all([recordVisit(db, 'u1', later), recordVisit(db, 'u1', later), recordVisit(db, 'u1', later)]);
    expect(answers).toEqual([t0.toISOString(), t0.toISOString(), t0.toISOString()]);
    expect((await rows(db))[0].previous_at).toBe(t0.toISOString());
  });

  it('keeps one row per user', async () => {
    const db = await createTestD1();
    await seedUserOnly(db, 'u1');
    await seedUserOnly(db, 'u2');
    await recordVisit(db, 'u1', new Date('2026-10-20T10:00:00.000Z'));
    await recordVisit(db, 'u2', new Date('2026-10-20T11:00:00.000Z'));
    expect((await rows(db)).map((row) => row.user_id)).toEqual(['u1', 'u2']);
  });
});

describe('parseNewSince', () => {
  it('accepts ISO timestamps and normalises them, and ignores everything else', () => {
    expect(parseNewSince('2026-10-20T10:00:00.000Z')).toBe('2026-10-20T10:00:00.000Z');
    expect(parseNewSince('2026-10-20T12:00:00+02:00')).toBe('2026-10-20T10:00:00.000Z');
    expect(parseNewSince('2026-10-20T10:00Z')).toBe('2026-10-20T10:00:00.000Z');
    for (const bad of [null, undefined, '', 'yesterday', '2026-10-20', '1760000000', '2026-13-45T10:00:00Z', '2026-10-20 10:00:00', "2026-10-20T10:00:00Z' OR 1=1"]) {
      expect(parseNewSince(bad), String(bad)).toBeNull();
    }
  });
});

describe('GET /api/console/status visit', () => {
  it('starts with since null on the first visit and keeps it inside the visit', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-first@x.test');
    expect(await visit(owner)).toEqual({ since: null, newReports: 0, newIssues: 0 });
    expect(await visit(owner)).toEqual({ since: null, newReports: 0, newIssues: 0 });
    expect(await rows(db)).toHaveLength(1);
  });

  it('moves since after a gap of 31 minutes and keeps it for the polls of the new visit', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-gap@x.test');
    await visit(owner);
    const earlier = ago(31);
    await db.prepare('UPDATE user_visits SET last_at = ?').bind(earlier).run();
    expect((await visit(owner)).since).toBe(earlier);
    expect((await visit(owner)).since).toBe(earlier);
    expect((await rows(db))[0].previous_at).toBe(earlier);
  });

  it('counts the reports of the requested app created after since that sit in open issues, and those issues', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-counts@x.test');
    await seedProject(db, 'p1', owner.userId);
    await seedProject(db, 'p2', owner.userId);
    const before = ago(50);
    const during = ago(10);
    await seedReport(db, 'p1', 'old-a', 'new', 'i-old', before);
    await seedIssue(db, 'p1', 'i-old', 'old-a', 'new', before);
    await seedReport(db, 'p1', 'old-b', 'new', 'i-old', during);
    await seedReport(db, 'p1', 'new-a', 'new', 'i-new', during);
    await seedReport(db, 'p1', 'new-b', 'new', 'i-new', during);
    await seedIssue(db, 'p1', 'i-new', 'new-a', 'new', during);
    await seedReport(db, 'p1', 'raised-a', 'raised', 'i-raised', during);
    await seedIssue(db, 'p1', 'i-raised', 'raised-a', 'raised', during);
    await seedReport(db, 'p1', 'done-a', 'resolved', 'i-done', during);
    await seedIssue(db, 'p1', 'i-done', 'done-a', 'resolved', during);
    await seedReport(db, 'p1', 'loose-open', 'new', null, during);
    await seedReport(db, 'p1', 'loose-done', 'dismissed', null, during);
    await seedReport(db, 'p1', 'ancient', 'new', null, before);
    await seedReport(db, 'p2', 'other-app', 'new', null, during);

    await visit(owner, 'p1');
    await db.prepare('UPDATE user_visits SET last_at = ?').bind(ago(40)).run();
    const result = await visit(owner, 'p1');
    expect(Date.parse(result.since!)).toBeLessThan(Date.now() - 39 * MINUTE);
    expect(result).toEqual({ since: result.since, newReports: 5, newIssues: 4 });
    expect((await visit(owner, 'p2'))).toMatchObject({ newReports: 1, newIssues: 1 });
  });

  it('answers zeros when there is no app, an unknown app or an app outside the workspace, even after a gap', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-zero@x.test');
    const stranger = await signIn(db, 'visit-stranger@x.test');
    await seedProject(db, 'theirs', stranger.userId);
    await seedReport(db, 'theirs', 'r1', 'new', null, ago(10));
    await visit(owner);
    await db.prepare('UPDATE user_visits SET last_at = ?').bind(ago(40)).run();
    const noApp = await visit(owner);
    expect(noApp.since).not.toBeNull();
    expect(noApp).toMatchObject({ newReports: 0, newIssues: 0 });
    await db.prepare('UPDATE user_visits SET last_at = ?').bind(ago(80)).run();
    expect(await visit(owner, 'theirs')).toMatchObject({ newReports: 0, newIssues: 0 });
    expect(await visit(owner, 'missing')).toMatchObject({ newReports: 0, newIssues: 0 });
  });

  it('gives each member their own row, per user rather than per workspace', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-ws-owner@x.test');
    const member = await signIn(db, 'visit-ws-member@x.test');
    await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('wm', ?, ?, 'visit-ws-member@x.test', 'member', 'active', ?, ?)")
      .bind(owner.userId, member.userId, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z').run();
    await seedProject(db, 'p1', owner.userId);
    await seedReport(db, 'p1', 'r1', 'new', null, ago(10));
    await visit(member, 'p1');
    expect((await rows(db)).map((row) => row.user_id)).toEqual([member.userId]);
    await visit(owner, 'p1');
    expect((await rows(db)).map((row) => row.user_id).sort()).toEqual([owner.userId, member.userId].sort());
    await db.prepare('UPDATE user_visits SET last_at = ? WHERE user_id = ?').bind(ago(40), member.userId).run();
    expect((await visit(member, 'p1')).newReports).toBe(1);
    expect((await visit(owner, 'p1')).since).toBeNull();
  });

  it('is the only route that records a visit', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-classic@x.test');
    await seedProject(db, 'p1', owner.userId);
    for (const path of ['/api/usage', '/api/projects', '/api/issues', '/api/submissions', '/api/fixes/recent', '/api/management/keys', '/api/account/sessions']) {
      expect((await send(owner, path)).status, path).toBe(200);
    }
    expect(await rows(db)).toHaveLength(0);
  });

  it('deletes the visit with the user', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-delete@x.test');
    await visit(owner);
    expect(await rows(db)).toHaveLength(1);
    await db.prepare('DELETE FROM user WHERE id = ?').bind(owner.userId).run();
    expect(await rows(db)).toHaveLength(0);
  });
});

describe('GET /api/issues newSince', () => {
  interface Item {
    id: string;
    issue_id: string | null;
    new_reports?: number;
  }

  async function seedWork(): Promise<Login> {
    const db = await createTestD1();
    const owner = await signIn(db, 'visit-issues@x.test');
    await seedProject(db, 'p1', owner.userId);
    await seedReport(db, 'p1', 'a1', 'new', 'i-a', ago(90));
    await seedReport(db, 'p1', 'a2', 'new', 'i-a', ago(20));
    await seedReport(db, 'p1', 'a3', 'new', 'i-a', ago(5));
    await seedIssue(db, 'p1', 'i-a', 'a1', 'new', ago(90));
    await seedReport(db, 'p1', 'b1', 'new', 'i-b', ago(90));
    await seedIssue(db, 'p1', 'i-b', 'b1', 'new', ago(90));
    await seedReport(db, 'p1', 'loose-new', 'new', null, ago(5));
    await seedReport(db, 'p1', 'loose-old', 'new', null, ago(90));
    return owner;
  }

  it('adds the number of reports created after newSince to every item', async () => {
    const owner = await seedWork();
    const { body } = await getJson<{ items: Item[] }>(owner, `/api/issues?project=p1&perPage=50&newSince=${encodeURIComponent(ago(30))}`);
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(body.items).toHaveLength(4);
    expect(byId.get('a1')?.new_reports).toBe(2);
    expect(byId.get('b1')?.new_reports).toBe(0);
    expect(byId.get('loose-new')?.new_reports).toBe(1);
    expect(byId.get('loose-old')?.new_reports).toBe(0);
  });

  it('ignores a newSince that is not an ISO timestamp, and adds nothing without it', async () => {
    const owner = await seedWork();
    for (const query of ['', '&newSince=yesterday', '&newSince=12345', '&newSince=', `&newSince=${encodeURIComponent("2026-10-20T10:00:00Z' OR 1=1 --")}`]) {
      const { status, body } = await getJson<{ items: Item[] }>(owner, `/api/issues?project=p1&perPage=50${query}`);
      expect(status, query).toBe(200);
      expect(body.items, query).toHaveLength(4);
      expect(body.items.every((item) => !('new_reports' in item)), query).toBe(true);
    }
  });

  it('keeps every other field and the pagination as they were', async () => {
    const owner = await seedWork();
    const plain = await getJson<{ items: Array<Record<string, unknown>>; total: number; ids: string[] }>(owner, '/api/issues?project=p1&perPage=50');
    const withNews = await getJson<{ items: Array<Record<string, unknown>>; total: number; ids: string[] }>(owner, `/api/issues?project=p1&perPage=50&newSince=${encodeURIComponent(ago(30))}`);
    expect(withNews.body.total).toBe(plain.body.total);
    expect(withNews.body.ids).toEqual(plain.body.ids);
    expect(withNews.body.items.map(({ new_reports: _ignored, ...rest }) => rest)).toEqual(plain.body.items);
  });
});
