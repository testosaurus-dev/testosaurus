import type { D1Database } from '@cloudflare/workers-types';

export interface WorkspaceMemberRow {
  id: string;
  ownerId: string;
  userId: string | null;
  email: string;
  role: string;
  status: string;
  invitedAt: string;
  acceptedAt: string | null;
  removedAt: string | null;
}

export interface MemberListing extends WorkspaceMemberRow {
  inviteToken: string | null;
}

interface WorkspaceMemberRecord {
  id: string;
  owner_id: string;
  user_id: string | null;
  email: string;
  role: string;
  status: string;
  invited_at: string;
  accepted_at: string | null;
  removed_at: string | null;
  invite_token?: string | null;
}

export const INVITE_TTL_DAYS = 14;

const INVITE_TTL_MS = INVITE_TTL_DAYS * 86_400_000;
const COLUMNS = 'id, owner_id, user_id, email, role, status, invited_at, accepted_at, removed_at';
const LISTING_COLUMNS = `${COLUMNS}, invite_token`;

export const LIVE_SEAT_CONDITION = "(status = 'active' OR (status = 'invited' AND invited_at > ?))";

export function inviteCutoff(now: number = Date.now()): string {
  return new Date(now - INVITE_TTL_MS).toISOString();
}

export function normalizeInviteEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toMemberRow(row: WorkspaceMemberRecord): WorkspaceMemberRow {
  return {
    id: row.id,
    ownerId: row.owner_id,
    userId: row.user_id,
    email: row.email,
    role: row.role,
    status: row.status,
    invitedAt: row.invited_at,
    acceptedAt: row.accepted_at,
    removedAt: row.removed_at
  };
}

export function generateInviteToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const OCCUPIED_SEATS = `(SELECT COUNT(*) FROM workspace_members WHERE owner_id = ? AND ${LIVE_SEAT_CONDITION})`;

export async function createMemberInvite(
  db: D1Database,
  ownerId: string,
  email: string,
  seatCap: number | null
): Promise<{ member: WorkspaceMemberRow; inviteToken: string } | null> {
  const id = crypto.randomUUID();
  const inviteToken = generateInviteToken();
  const normalized = normalizeInviteEmail(email);
  const now = new Date().toISOString();
  const cutoff = inviteCutoff();
  const [inserted] = await db.batch([
    db.prepare(
      `INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, invite_token)
       SELECT ?, ?, NULL, ?, 'member', 'invited', ?, ?
       WHERE (? IS NULL OR ${OCCUPIED_SEATS} < ?)
         AND NOT EXISTS (SELECT 1 FROM workspace_members WHERE owner_id = ? AND lower(email) = ? AND ${LIVE_SEAT_CONDITION})`
    ).bind(id, ownerId, normalized, now, inviteToken, seatCap, ownerId, cutoff, seatCap, ownerId, normalized, cutoff),
    db.prepare(
      `UPDATE workspace_members SET status = 'removed', removed_at = ?
       WHERE changes() = 1 AND owner_id = ? AND lower(email) = ? AND status = 'invited' AND invited_at <= ? AND id != ?`
    ).bind(now, ownerId, normalized, cutoff, id)
  ]);
  if ((inserted.meta?.changes ?? 0) !== 1) return null;
  return {
    member: { id, ownerId, userId: null, email: normalized, role: 'member', status: 'invited', invitedAt: now, acceptedAt: null, removedAt: null },
    inviteToken
  };
}

export type AcceptInviteResult = 'accepted' | 'invalid' | 'seat-capped';

export async function acceptMemberInvite(
  db: D1Database,
  ownerId: string,
  inviteToken: string,
  userId: string,
  seatCap: number | null
): Promise<AcceptInviteResult> {
  const cutoff = inviteCutoff();
  const [, accepted] = await db.batch([
    db.prepare("UPDATE workspace_members SET user_id = NULL WHERE user_id = ? AND status = 'removed'").bind(userId),
    db.prepare(
      `UPDATE workspace_members SET user_id = ?, status = 'active', accepted_at = ?
       WHERE owner_id = ? AND invite_token = ? AND status = 'invited' AND invited_at > ?
         AND (? IS NULL OR ${OCCUPIED_SEATS} <= ?)`
    ).bind(userId, new Date().toISOString(), ownerId, inviteToken, cutoff, seatCap, ownerId, cutoff, seatCap)
  ]);
  if ((accepted.meta?.changes ?? 0) === 1) return 'accepted';
  const member = await findMemberByToken(db, inviteToken);
  return member && member.ownerId === ownerId ? 'seat-capped' : 'invalid';
}

function toListing(row: WorkspaceMemberRecord, cutoff: string): MemberListing {
  const member = toMemberRow(row);
  return {
    ...member,
    status: member.status === 'invited' && member.invitedAt <= cutoff ? 'expired' : member.status,
    inviteToken: row.invite_token ?? null
  };
}

export async function listMembers(db: D1Database, ownerId: string): Promise<MemberListing[]> {
  const rows = (await db.prepare(
    `SELECT ${LISTING_COLUMNS} FROM workspace_members WHERE owner_id = ? AND status != 'removed' ORDER BY invited_at`
  )
    .bind(ownerId)
    .all()) as { results: WorkspaceMemberRecord[] };
  const cutoff = inviteCutoff();
  return rows.results.map((row) => toListing(row, cutoff));
}

export async function findLiveMemberByEmail(db: D1Database, ownerId: string, email: string): Promise<MemberListing | null> {
  const cutoff = inviteCutoff();
  const row = (await db.prepare(
    `SELECT ${LISTING_COLUMNS} FROM workspace_members WHERE owner_id = ? AND lower(email) = ? AND ${LIVE_SEAT_CONDITION} LIMIT 1`
  )
    .bind(ownerId, normalizeInviteEmail(email), cutoff)
    .first()) as WorkspaceMemberRecord | null;
  return row ? toListing(row, cutoff) : null;
}

export async function removeMember(db: D1Database, ownerId: string, memberId: string): Promise<boolean> {
  const res = await db.prepare(
    "UPDATE workspace_members SET status = 'removed', removed_at = ?, user_id = NULL WHERE owner_id = ? AND id = ? AND status IN ('invited', 'active')"
  )
    .bind(new Date().toISOString(), ownerId, memberId)
    .run();
  return (res.meta?.changes ?? 0) === 1;
}

export async function leaveWorkspace(db: D1Database, userId: string): Promise<boolean> {
  const res = await db.prepare(
    "UPDATE workspace_members SET status = 'removed', removed_at = ?, user_id = NULL WHERE user_id = ? AND status = 'active'"
  )
    .bind(new Date().toISOString(), userId)
    .run();
  return (res.meta?.changes ?? 0) === 1;
}

export async function findActiveMembership(db: D1Database, userId: string): Promise<WorkspaceMemberRow | null> {
  const row = (await db.prepare(
    `SELECT ${COLUMNS} FROM workspace_members WHERE user_id = ? AND status = 'active' LIMIT 1`
  )
    .bind(userId)
    .first()) as WorkspaceMemberRecord | null;
  return row ? toMemberRow(row) : null;
}

export async function findMemberByToken(db: D1Database, inviteToken: string): Promise<WorkspaceMemberRow | null> {
  const row = (await db.prepare(
    `SELECT ${COLUMNS} FROM workspace_members WHERE invite_token = ? AND status = 'invited' AND invited_at > ?`
  )
    .bind(inviteToken, inviteCutoff())
    .first()) as WorkspaceMemberRecord | null;
  return row ? toMemberRow(row) : null;
}
