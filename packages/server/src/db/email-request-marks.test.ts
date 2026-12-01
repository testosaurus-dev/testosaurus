import { describe, expect, it } from 'vitest';
import { createTestD1 } from '../test-env';
import { markRequest } from './email-request-marks';

const SPACING = 5 * 60_000;
const AT = (clock: string): Date => new Date(`2026-10-20T${clock}Z`);

describe('markRequest', () => {
  it('allows the first request and refuses one inside the spacing with the seconds left', async () => {
    const db = await createTestD1();

    expect(await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:04:59.000'))).toEqual({ allowed: true });
    expect(await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:05:01.000'))).toEqual({ allowed: false, retryAfterSeconds: 298 });
  });

  it('slides: a refusal does not move the mark and the exact end of the spacing is allowed', async () => {
    const db = await createTestD1();
    await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:04:59.000'));
    await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:08:00.000'));

    expect(await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:09:58.999'))).toMatchObject({ allowed: false, retryAfterSeconds: 1 });
    expect(await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:09:59.000'))).toEqual({ allowed: true });
    expect(await markRequest(db, 'reset_request', 'a@x.test', SPACING, AT('14:10:00.000'))).toMatchObject({ allowed: false });
  });

  it('keeps addresses and kinds apart and normalises the address', async () => {
    const db = await createTestD1();
    const now = AT('09:00:00.000');

    expect(await markRequest(db, 'reset_request', 'A@x.test', SPACING, now)).toEqual({ allowed: true });
    expect(await markRequest(db, 'reset_request', ' a@X.test ', SPACING, now)).toMatchObject({ allowed: false });
    expect(await markRequest(db, 'reset_request', 'b@x.test', SPACING, now)).toEqual({ allowed: true });
    expect(await markRequest(db, 'other', 'a@x.test', SPACING, now)).toEqual({ allowed: true });
  });

  it('stores a SHA-256 hash, never the address', async () => {
    const db = await createTestD1();

    await markRequest(db, 'reset_request', 'someone@example.test', SPACING, AT('09:00:00.000'));

    const rows = (await db.prepare('SELECT kind, recipient_hash, last_at FROM email_request_marks').all()).results as Array<{ kind: string; recipient_hash: string; last_at: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].recipient_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain('example.test');
  });

  it('lets exactly one of two simultaneous requests through', async () => {
    const db = await createTestD1();
    const now = AT('09:00:00.000');

    const results = await Promise.all([markRequest(db, 'reset_request', 'a@x.test', SPACING, now), markRequest(db, 'reset_request', 'a@x.test', SPACING, now)]);

    expect(results.filter((result) => result.allowed)).toHaveLength(1);
  });
});
