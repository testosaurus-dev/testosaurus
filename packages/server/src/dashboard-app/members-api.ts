import { apiFetch, AuthError } from './http';

export interface WorkspaceMember {
  id: string;
  ownerId: string;
  userId: string | null;
  email: string;
  role: string;
  status: string;
  invitedAt: string;
  acceptedAt: string | null;
  removedAt: string | null;
  inviteUrl?: string;
}

export interface SeatsSummary {
  included: number;
  occupied: number;
  rateMicros: number | null;
  overageAllowed: boolean;
  overagePaused?: boolean;
  plan: string;
}

export interface MembersResponse {
  items: WorkspaceMember[];
  seats: SeatsSummary;
}

export function fetchMembers(): Promise<MembersResponse> {
  return apiFetch('/api/members');
}

export class InviteBlockedError extends Error {
  readonly rateMicros: number | null;
  readonly rate: string;
  readonly included: number;
  readonly occupied: number;

  constructor(body: { error?: string; rateMicros?: number | null; rate?: string; included?: number; occupied?: number } | null) {
    super(body?.error ?? 'invite blocked');
    this.rateMicros = body?.rateMicros ?? null;
    this.rate = body?.rate ?? '';
    this.included = body?.included ?? 0;
    this.occupied = body?.occupied ?? 0;
  }
}

export interface InviteCreated {
  member: WorkspaceMember;
  inviteToken: string;
  inviteUrl: string;
  emailSent: boolean;
  resent: boolean;
  costWarning?: string;
}

export async function inviteMember(email: string): Promise<InviteCreated> {
  const res = await fetch('/api/members', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
    credentials: 'same-origin'
  });
  let body: (InviteCreated & { error?: string; rate?: string; rateMicros?: number | null; included?: number; occupied?: number }) | null = null;
  try { body = (await res.json()) as InviteCreated & { error?: string; rate?: string; rateMicros?: number | null; included?: number; occupied?: number }; } catch { body = null; }
  if (res.status === 401) throw new AuthError();
  if (res.status === 402) throw new InviteBlockedError(body);
  if (!res.ok) throw new Error(body?.error ?? 'invite failed');
  if (!body || !body.member) throw new Error('invite failed');
  return {
    member: body.member,
    inviteToken: body.inviteToken,
    inviteUrl: body.inviteUrl,
    emailSent: body.emailSent === true,
    resent: body.resent === true,
    ...(body.costWarning ? { costWarning: body.costWarning } : {})
  };
}

export function removeWorkspaceMember(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/members/${encodeURIComponent(id)}`, undefined, { method: 'DELETE' });
}

export function leaveWorkspace(): Promise<{ ok: boolean }> {
  return apiFetch('/api/members/leave', undefined, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
}

export interface InvitePreview {
  ownerEmail: string;
  email: string;
  joinBlocked?: string;
}

export function fetchInvitePreview(token: string): Promise<InvitePreview> {
  return apiFetch('/api/members/invite', { token });
}

export async function acceptInvite(token: string): Promise<void> {
  const res = await fetch('/api/members/accept', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteToken: token }),
    credentials: 'same-origin'
  });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) {
    let body: { error?: string } | null = null;
    try { body = (await res.json()) as { error?: string } | null; } catch { body = null; }
    throw new Error(body?.error ?? 'accept failed');
  }
}
