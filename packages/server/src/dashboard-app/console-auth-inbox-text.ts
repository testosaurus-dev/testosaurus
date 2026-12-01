import { EMAIL_LINK_TTL_SECONDS, VERIFICATION_MAILS_PER_ADDRESS_PER_DAY } from '../auth-limits';
import { SESSION_POLL_MS } from './console-auth-inbox-poll';
import { el } from './dom';
import { supportAddress } from './site-address';

export const LIVE_LINE = '… waiting for you to confirm';
const MS_PER_SECOND = 1000;
export const POLL_NOTE = `checks every ${SESSION_POLL_MS / MS_PER_SECOND} s`;
export const EXISTING_ACCOUNT = 'If you already have an account, sign in or reset your password.';
export const OPEN_HERE = 'Open it in this browser and this page continues by itself.';
export const OPEN_NEWEST = 'Open the newest link in your inbox in this browser and this page continues by itself.';
export const CONFIRMED_BODY = 'Your email is confirmed.';
export const CONFIRMED_LABEL_SETUP = 'Continue setup';
export const CONFIRMED_LABEL_NEXT = 'Continue';
export const RESEND_LABEL = 'resend email';
export const DIFFERENT_LABEL = 'use a different email';
export const SWITCH_LEAD = 'already confirmed in another tab? ';
export const SWITCH_LABEL = 'sign in →';

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

export function linkLife(): string {
  const minutes = Math.round(EMAIL_LINK_TTL_SECONDS / SECONDS_PER_MINUTE);
  if (minutes % MINUTES_PER_HOUR !== 0) return `${minutes} minutes`;
  const hours = minutes / MINUTES_PER_HOUR;
  return hours === 1 ? 'one hour' : `${hours} hours`;
}

export function address(email: string): HTMLElement {
  return el('span', { class: 'cxv-address', text: email });
}

export function sentBody(email: string): Array<Node | string> {
  return ['We sent a link to ', address(email), `. It works for ${linkLife()}. ${OPEN_HERE} ${EXISTING_ACCOUNT}`];
}

export function requestedBody(email: string): Array<Node | string> {
  return ['If ', address(email), ` still needs confirming, a new link is on its way. It works for ${linkLife()}. ${OPEN_HERE}`];
}

export function resentStatus(email: string, clock: string): string {
  return `✓ If ${email} still needs confirming, a new link is on its way (${clock}). Check spam too.`;
}

export function acceptedLimitStatus(email: string, clock: string): string {
  return `✓ If ${email} still needs confirming, a new link is on its way (${clock}). ${limitStatus(email)}`;
}

export function limitStatus(email: string): string {
  return `You've reached today's limit of ${VERIFICATION_MAILS_PER_ADDRESS_PER_DAY} confirmation emails for ${email}. Check spam, try again tomorrow, or write to ${supportAddress()}.`;
}

export function limitNote(): string {
  return `We send up to ${VERIFICATION_MAILS_PER_ADDRESS_PER_DAY} confirmation emails to one address a day.`;
}

export function countdownLabel(seconds: number): string {
  return `resend in ${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`;
}

export function connectNote(agent: string): string {
  return `Open the link in this browser, then come back to this tab to approve. ${agent} keeps waiting in your terminal.`;
}
