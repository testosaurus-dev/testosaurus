import { describe, expect, it } from 'vitest';
import { createTestD1, seedUser } from '../test-members';
import {
  acceptMemberInvite,
  createMemberInvite,
  findActiveMembership,
  findMemberByToken,
  generateInviteToken,
  listMembers,
  removeMember
} from './members';
import { countOccupiedSeats } from './metering';

const DAY_MS = 86_400_000;

async function seedAgedInvite(db: Awaited<ReturnType<typeof createTestD1>>, ownerId: string, email: string, ageDays: number, token = generateInviteToken()): Promise<string> {
  await db.prepare("INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at, invite_token) VALUES (?, ?, ?, 'member', 'invited', ?, ?)")
    .bind(crypto.randomUUID(), ownerId, email, new Date(Date.now() - ageDays * DAY_MS).toISOString(), token)
    .run();
  return token;
}

describe('0030 migration', () => {
  it('adds the invite_token column and index to workspace_members', async () => {
    const db = await createTestD1();
    const columns = (await db.prepare("SELECT name FROM pragma_table_info('workspace_members')").bind().all()) as {
      results: Array<{ name: string }>;
    };
    expect(columns.results.map((c) => c.name)).toContain('invite_token');
    const indexes = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'workspace_members_invite_token'").bind().all()) as {
      results: Array<{ name: string }>;
    };
    expect(indexes.results).toHaveLength(1);
  });
});

describe('db/members', () => {
  async function invite(db: Awaited<ReturnType<typeof createTestD1>>, ownerId: string, email: string, seatCap: number | null = null) {
    const created = await createMemberInvite(db, ownerId, email, seatCap);
    if (!created) throw new Error('invite rejected');
    return created;
  }

  it('createMemberInvite inserts an invited member row with a 32-hex token', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
    const { member, inviteToken } = await invite(db, ownerId, 'mate@x.test');
    expect(inviteToken).toMatch(/^[0-9a-f]{32}$/);
    expect(member).toMatchObject({
      ownerId,
      userId: null,
      email: 'mate@x.test',
      role: 'member',
      status: 'invited',
      acceptedAt: null,
      removedAt: null
    });
    const row = (await db.prepare('SELECT status, invite_token FROM workspace_members WHERE id = ?').bind(member.id).first()) as {
      status: string;
      invite_token: string;
    };
    expect(row.status).toBe('invited');
    expect(row.invite_token).toBe(inviteToken);
  });

  it('acceptMemberInvite activates only an invited row and links the user once', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner2@x.test', 'password123', 'Owner');
    const userId = await seedUser(db, 'joiner@x.test', 'password123', 'Joiner');
    const { inviteToken } = await invite(db, ownerId, 'joiner@x.test');
    expect(await acceptMemberInvite(db, ownerId, inviteToken, userId, null)).toBe('accepted');
    expect(await acceptMemberInvite(db, ownerId, inviteToken, userId, null)).toBe('invalid');
    const membership = await findActiveMembership(db, userId);
    expect(membership).toMatchObject({ ownerId, userId, status: 'active' });
    expect(membership?.acceptedAt).toBeTruthy();
  });

  it('acceptMemberInvite ignores unknown tokens and removed rows', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner3@x.test', 'password123', 'Owner');
    const userId = await seedUser(db, 'joiner3@x.test', 'password123', 'Joiner');
    expect(await acceptMemberInvite(db, ownerId, 'deadbeef'.repeat(4), userId, null)).toBe('invalid');
    const { member, inviteToken } = await invite(db, ownerId, 'gone@x.test');
    await removeMember(db, ownerId, member.id);
    expect(await acceptMemberInvite(db, ownerId, inviteToken, userId, null)).toBe('invalid');
  });

  it('createMemberInvite returns null and inserts nothing once the seat cap is reached', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-cap@x.test', 'password123', 'Owner');
    await invite(db, ownerId, 'a@x.test');
    expect(await createMemberInvite(db, ownerId, 'b@x.test', 1)).toBeNull();
    expect(await countOccupiedSeats(db, ownerId)).toBe(1);
    const second = await createMemberInvite(db, ownerId, 'b@x.test', 2);
    expect(second).toMatchObject({ member: { email: 'b@x.test', status: 'invited' } });
    expect(await countOccupiedSeats(db, ownerId)).toBe(2);
  });

  it('acceptMemberInvite reports seat-capped without activating when the cap is reached', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-cap2@x.test', 'password123', 'Owner');
    const userId = await seedUser(db, 'joiner-cap2@x.test', 'password123', 'Joiner');
    const filler = await invite(db, ownerId, 'filler@x.test');
    await acceptMemberInvite(db, ownerId, filler.inviteToken, await seedUser(db, 'filler-user@x.test', 'password123', 'F'), null);
    const stale = await invite(db, ownerId, 'late@x.test');
    expect(await acceptMemberInvite(db, ownerId, stale.inviteToken, userId, 1)).toBe('seat-capped');
    expect(await findActiveMembership(db, userId)).toBeNull();
    expect(await acceptMemberInvite(db, ownerId, stale.inviteToken, userId, null)).toBe('accepted');
    expect(await findActiveMembership(db, userId)).toMatchObject({ ownerId, status: 'active' });
  });

  it('listMembers returns invited and active rows ordered by invited_at without removed ones', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner4@x.test', 'password123', 'Owner');
    const first = await invite(db, ownerId, 'a@x.test');
    const second = await invite(db, ownerId, 'b@x.test');
    const third = await invite(db, ownerId, 'c@x.test');
    await removeMember(db, ownerId, second.member.id);
    const rows = await listMembers(db, ownerId);
    expect(rows.map((r) => r.email)).toEqual(['a@x.test', 'c@x.test']);
    expect(rows.map((r) => r.id)).toEqual([first.member.id, third.member.id]);
  });

  it('removeMember marks the row removed, frees the seat, and scopes to the owner', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner5@x.test', 'password123', 'Owner');
    const otherId = await seedUser(db, 'owner5b@x.test', 'password123', 'Other');
    const { member } = await invite(db, ownerId, 'x@x.test');
    expect(await countOccupiedSeats(db, ownerId)).toBe(1);
    expect(await removeMember(db, otherId, member.id)).toBe(false);
    expect(await removeMember(db, ownerId, member.id)).toBe(true);
    expect(await countOccupiedSeats(db, ownerId)).toBe(0);
    expect(await removeMember(db, ownerId, member.id)).toBe(false);
  });

  it('findMemberByToken resolves only invited rows by token', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner6@x.test', 'password123', 'Owner');
    const { inviteToken, member } = await invite(db, ownerId, 'tok@x.test');
    expect(await findMemberByToken(db, inviteToken)).toMatchObject({ id: member.id, status: 'invited' });
    expect(await findMemberByToken(db, generateInviteToken())).toBeNull();
    await acceptMemberInvite(db, ownerId, inviteToken, await seedUser(db, 'tok-user@x.test', 'password123', 'T'), null);
    expect(await findMemberByToken(db, inviteToken)).toBeNull();
  });

  it('createMemberInvite stores the address trimmed and lower-cased and refuses a live duplicate in any case', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-dup@x.test', 'password123', 'Owner');
    const first = await invite(db, ownerId, '  Mate@X.Test ');
    expect(first.member.email).toBe('mate@x.test');
    expect(await createMemberInvite(db, ownerId, 'MATE@x.test', null)).toBeNull();
    expect(await createMemberInvite(db, ownerId, 'mate@x.test  ', null)).toBeNull();
    expect(await countOccupiedSeats(db, ownerId)).toBe(1);
    const other = await createMemberInvite(db, await seedUser(db, 'owner-dup2@x.test', 'password123', 'Other'), 'mate@x.test', null);
    expect(other).not.toBeNull();
  });

  it('createMemberInvite allows the address again after the member was removed', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-redo@x.test', 'password123', 'Owner');
    const first = await invite(db, ownerId, 'redo@x.test');
    await removeMember(db, ownerId, first.member.id);
    const again = await invite(db, ownerId, 'redo@x.test');
    expect(again.inviteToken).not.toBe(first.inviteToken);
    expect(await countOccupiedSeats(db, ownerId)).toBe(1);
  });

  it('removeMember clears the user link so the user can join anywhere again', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-unlink@x.test', 'password123', 'Owner');
    const userId = await seedUser(db, 'unlink@x.test', 'password123', 'Unlink');
    const { member, inviteToken } = await invite(db, ownerId, 'unlink@x.test');
    await acceptMemberInvite(db, ownerId, inviteToken, userId, null);
    expect(await removeMember(db, ownerId, member.id)).toBe(true);
    const row = (await db.prepare('SELECT status, user_id FROM workspace_members WHERE id = ?').bind(member.id).first()) as { status: string; user_id: string | null };
    expect(row).toEqual({ status: 'removed', user_id: null });
    expect(await findActiveMembership(db, userId)).toBeNull();
  });

  it('acceptMemberInvite repairs a legacy removed row that still holds the user id', async () => {
    const db = await createTestD1();
    const oldOwner = await seedUser(db, 'owner-legacy@x.test', 'password123', 'Old');
    const newOwner = await seedUser(db, 'owner-legacy2@x.test', 'password123', 'New');
    const userId = await seedUser(db, 'legacy@x.test', 'password123', 'Legacy');
    await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, removed_at) VALUES (?, ?, ?, ?, 'member', 'removed', ?, ?)")
      .bind(crypto.randomUUID(), oldOwner, userId, 'legacy@x.test', new Date().toISOString(), new Date().toISOString())
      .run();
    const { inviteToken } = await invite(db, newOwner, 'legacy@x.test');
    expect(await acceptMemberInvite(db, newOwner, inviteToken, userId, null)).toBe('accepted');
    expect(await findActiveMembership(db, userId)).toMatchObject({ ownerId: newOwner, status: 'active' });
    const stale = (await db.prepare("SELECT user_id FROM workspace_members WHERE owner_id = ? AND status = 'removed'").bind(oldOwner).first()) as { user_id: string | null };
    expect(stale.user_id).toBeNull();
  });

  it('treats an invite older than 14 days as expired everywhere', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-expiry@x.test', 'password123', 'Owner');
    const userId = await seedUser(db, 'late@x.test', 'password123', 'Late');
    const staleToken = await seedAgedInvite(db, ownerId, 'stale@x.test', 15);
    const freshToken = await seedAgedInvite(db, ownerId, 'fresh@x.test', 13);
    expect(await countOccupiedSeats(db, ownerId)).toBe(1);
    expect(await findMemberByToken(db, staleToken)).toBeNull();
    expect(await findMemberByToken(db, freshToken)).toMatchObject({ email: 'fresh@x.test', status: 'invited' });
    expect(await acceptMemberInvite(db, ownerId, staleToken, userId, null)).toBe('invalid');
    const listed = await listMembers(db, ownerId);
    expect(listed.map((row) => [row.email, row.status])).toEqual([['stale@x.test', 'expired'], ['fresh@x.test', 'invited']]);
    expect(listed[0].inviteToken).toBe(staleToken);
  });

  it('an expired invite does not use a seat and is retired by a new invite for the same address', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'owner-reinvite@x.test', 'password123', 'Owner');
    await seedAgedInvite(db, ownerId, 'again@x.test', 20);
    await seedAgedInvite(db, ownerId, 'other-stale@x.test', 20);
    const created = await createMemberInvite(db, ownerId, 'again@x.test', 1);
    expect(created).not.toBeNull();
    expect(await countOccupiedSeats(db, ownerId)).toBe(1);
    const rows = await listMembers(db, ownerId);
    expect(rows.map((row) => [row.email, row.status])).toEqual([['other-stale@x.test', 'expired'], ['again@x.test', 'invited']]);
  });
});
