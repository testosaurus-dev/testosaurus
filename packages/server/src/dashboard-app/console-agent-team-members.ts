import { ApiError } from './http';
import { consoleFailureText } from './console-form';
import { InviteBlockedError } from './members-api';
import type { InviteCreated, SeatsSummary, WorkspaceMember } from './members-api';

export const INVITE_EMAIL_ERROR = 'Enter a valid email address, like you@example.com.';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALIDATOR_PREFIX = /^\[[^\]]*\]\s*/;
const GENERIC_INVITE = 'Something went wrong while sending the invite. Try again.';

export function inviteEmailError(value: string): string | null {
  return EMAIL_SHAPE.test(value.trim()) ? null : INVITE_EMAIL_ERROR;
}

export function sentenceOf(message: string): string {
  const text = message.replace(VALIDATOR_PREFIX, '').trim();
  if (text === '') return '';
  const cased = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(cased) ? cased : `${cased}.`;
}

export function inviteFailureText(error: unknown): string {
  if (error instanceof InviteBlockedError) return sentenceOf(error.message) || GENERIC_INVITE;
  if (error instanceof Error && !(error instanceof ApiError) && !(error instanceof TypeError)) {
    if (/^invite failed$/i.test(error.message)) return GENERIC_INVITE;
    return sentenceOf(error.message) || GENERIC_INVITE;
  }
  return consoleFailureText(error);
}

export function freeSeatsFull(seats: SeatsSummary): boolean {
  return seats.plan === 'free' && seats.included >= 0 && seats.occupied >= seats.included;
}

export function showsSeatMeter(seats: SeatsSummary): boolean {
  return seats.included >= 0 && seats.plan !== 'pro';
}

export function inviteToast(created: InviteCreated, email: string): string {
  return created.emailSent ? `invite sent to ${email}` : `invite link ready for ${email}`;
}

export function withInvite(items: WorkspaceMember[], created: InviteCreated): { items: WorkspaceMember[]; added: boolean } {
  const known = items.some((item) => item.id === created.member.id);
  const member: WorkspaceMember = { ...created.member, status: 'invited', inviteUrl: created.inviteUrl };
  return { items: known ? items.map((item) => (item.id === member.id ? member : item)) : [...items, member], added: !known };
}
