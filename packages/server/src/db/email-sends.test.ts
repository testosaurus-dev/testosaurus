import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from '../test-env';
import { allowEmail, countEmail, refundEmail, windowEndsAt } from './email-sends';

async function storedRows(db: D1Database): Promise<Array<{ kind: string; recipient_hash: string; bucket: string; count: number }>> {
  const res = await db.prepare('SELECT kind, recipient_hash, bucket, count FROM email_sends ORDER BY kind, bucket').all();
  return res.results as Array<{ kind: string; recipient_hash: string; bucket: string; count: number }>;
}

describe('allowEmail', () => {
  it('allows sends up to the limit and refuses the next one in the same window', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');

    const results: boolean[] = [];
    for (let i = 0; i < 4; i += 1) results.push(await allowEmail(db, 'reset', 'Someone@Example.test', 3, 'day', now));

    expect(results).toEqual([true, true, true, false]);
  });

  it('stores a SHA-256 hash of the normalised recipient, never the address', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');

    await allowEmail(db, 'reset', ' Someone@Example.test ', 3, 'day', now);
    await allowEmail(db, 'reset', 'someone@example.test', 3, 'day', now);

    const rows = await storedRows(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'reset', bucket: '2026-10-10', count: 2 });
    expect(rows[0].recipient_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain('example.test');
  });

  it('keeps day and hour buckets independent across windows', async () => {
    const db = await createTestD1();

    expect(await allowEmail(db, 'high_severity', 'project-1', 1, 'hour', new Date('2026-10-10T13:05:00.000Z'))).toBe(true);
    expect(await allowEmail(db, 'high_severity', 'project-1', 1, 'hour', new Date('2026-10-10T13:55:00.000Z'))).toBe(false);
    expect(await allowEmail(db, 'high_severity', 'project-1', 1, 'hour', new Date('2026-10-10T14:00:00.000Z'))).toBe(true);
    expect(await allowEmail(db, 'reset', 'a@x.test', 1, 'day', new Date('2026-10-10T23:59:00.000Z'))).toBe(true);
    expect(await allowEmail(db, 'reset', 'a@x.test', 1, 'day', new Date('2026-10-11T00:00:00.000Z'))).toBe(true);
    expect((await storedRows(db)).map((row) => row.bucket)).toEqual(['2026-10-10T13', '2026-10-10T14', '2026-10-10', '2026-10-11']);
  });

  it('counts kinds and recipients independently', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');

    expect(await allowEmail(db, 'reset', 'a@x.test', 1, 'day', now)).toBe(true);
    expect(await allowEmail(db, 'reset', 'a@x.test', 1, 'day', now)).toBe(false);
    expect(await allowEmail(db, 'verification', 'a@x.test', 1, 'day', now)).toBe(true);
    expect(await allowEmail(db, 'reset', 'b@x.test', 1, 'day', now)).toBe(true);
  });

  it('never exceeds the limit under concurrent calls', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');

    const results = await Promise.all(Array.from({ length: 12 }, () => allowEmail(db, 'invite', 'c@x.test', 5, 'day', now)));

    expect(results.filter(Boolean)).toHaveLength(5);
    expect((await storedRows(db))[0].count).toBe(5);
  });

  it('refuses everything when the limit is zero or negative', async () => {
    const db = await createTestD1();

    expect(await allowEmail(db, 'invite', 'd@x.test', 0, 'day')).toBe(false);
    expect(await allowEmail(db, 'invite', 'd@x.test', -1, 'day')).toBe(false);
    expect(await storedRows(db)).toEqual([]);
  });
});

describe('minute windows', () => {
  it('counts in fixed windows of the given minutes that start on the UTC clock', async () => {
    const db = await createTestD1();

    expect(await allowEmail(db, 'webhook_test', 'p1', 2, { minutes: 10 }, new Date('2026-10-10T13:20:00.000Z'))).toBe(true);
    expect(await allowEmail(db, 'webhook_test', 'p1', 2, { minutes: 10 }, new Date('2026-10-10T13:29:59.000Z'))).toBe(true);
    expect(await allowEmail(db, 'webhook_test', 'p1', 2, { minutes: 10 }, new Date('2026-10-10T13:29:59.999Z'))).toBe(false);
    expect(await allowEmail(db, 'webhook_test', 'p1', 2, { minutes: 10 }, new Date('2026-10-10T13:30:00.000Z'))).toBe(true);
    expect((await storedRows(db)).map((row) => row.bucket)).toEqual(['2026-10-10T13:20', '2026-10-10T13:30']);
  });

  it('keeps minute buckets older than a retention day cutoff deletable by date', async () => {
    const db = await createTestD1();
    await allowEmail(db, 'webhook_test', 'p1', 5, { minutes: 10 }, new Date('2026-10-10T23:55:00.000Z'));
    await db.prepare('DELETE FROM email_sends WHERE bucket < ?').bind('2026-10-11').run();
    expect(await storedRows(db)).toEqual([]);
  });

  it('refuses a window that does not divide a day', async () => {
    const db = await createTestD1();
    await expect(allowEmail(db, 'webhook_test', 'p1', 5, { minutes: 7 })).rejects.toThrow(RangeError);
    await expect(allowEmail(db, 'webhook_test', 'p1', 5, { minutes: 0 })).rejects.toThrow(RangeError);
  });
});

describe('whole-day windows', () => {
  it('counts a week as one window and refuses the seventh send', async () => {
    const db = await createTestD1();
    const monday = new Date('2026-10-12T09:00:00.000Z');
    const results: boolean[] = [];
    for (let i = 0; i < 7; i += 1) results.push(await allowEmail(db, 'week', 'someone@example.test', 6, { minutes: 10080 }, new Date(monday.getTime() + i * 3_600_000)));
    expect(results).toEqual([true, true, true, true, true, true, false]);
    expect(windowEndsAt({ minutes: 10080 }, monday).getTime() - monday.getTime()).toBeLessThanOrEqual(7 * 86_400_000);
  });
});

describe('windowEndsAt', () => {
  it('gives the end of the current day, hour or minute window in UTC', () => {
    const now = new Date('2026-10-10T13:24:30.000Z');
    expect(windowEndsAt('day', now).toISOString()).toBe('2026-10-11T00:00:00.000Z');
    expect(windowEndsAt('hour', now).toISOString()).toBe('2026-10-10T14:00:00.000Z');
    expect(windowEndsAt({ minutes: 10 }, now).toISOString()).toBe('2026-10-10T13:30:00.000Z');
    expect(windowEndsAt('day', new Date('2026-10-10T00:00:00.000Z')).toISOString()).toBe('2026-10-11T00:00:00.000Z');
  });
});

describe('countEmail', () => {
  it('counts without a limit, returns the new count and shares the bucket with allowEmail', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');

    expect(await countEmail(db, 'verification_request', 'A@x.test', 'day', now)).toBe(1);
    expect(await allowEmail(db, 'verification_request', 'a@x.test', 3, 'day', now)).toBe(true);
    expect(await allowEmail(db, 'verification_request', 'a@x.test', 3, 'day', now)).toBe(true);
    expect(await allowEmail(db, 'verification_request', 'a@x.test', 3, 'day', now)).toBe(false);
    expect(await countEmail(db, 'verification_request', 'a@x.test', 'day', now)).toBe(4);
    expect(await allowEmail(db, 'verification_request', 'a@x.test', 3, 'day', now)).toBe(false);
  });
});

describe('refundEmail', () => {
  it('gives one send back in the same bucket so the next attempt is allowed', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');

    expect(await allowEmail(db, 'verification', 'a@x.test', 1, 'day', now)).toBe(true);
    expect(await allowEmail(db, 'verification', 'a@x.test', 1, 'day', now)).toBe(false);
    await refundEmail(db, 'verification', ' A@x.test ', 'day', now);

    expect(await allowEmail(db, 'verification', 'a@x.test', 1, 'day', now)).toBe(true);
  });

  it('never goes below zero and leaves other kinds, recipients and buckets alone', async () => {
    const db = await createTestD1();
    const now = new Date('2026-10-10T13:20:00.000Z');
    await allowEmail(db, 'reset', 'a@x.test', 5, 'day', now);
    await allowEmail(db, 'reset', 'b@x.test', 5, 'day', now);

    await refundEmail(db, 'verification', 'a@x.test', 'day', now);
    await refundEmail(db, 'reset', 'a@x.test', 'day', now);
    await refundEmail(db, 'reset', 'a@x.test', 'day', now);

    const counts = (await storedRows(db)).map((row) => row.count).sort();
    expect(counts).toEqual([0, 1]);
  });
});
