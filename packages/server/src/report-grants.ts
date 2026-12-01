import { constantTimeEqual } from 'better-auth/crypto';
import type { AttachmentKind } from '@testosaurus/shared';
import { hmacHex } from './asset-tokens';

export type UploadKind = 'shots' | 'replays';

export const UPLOAD_KIND_FOR: Record<AttachmentKind, UploadKind> = { screenshot: 'shots', replay: 'replays' };
export const REPORT_GRANT_TTL_SECONDS = 900;

const GRANT_PATTERN = /^\d{10}\.[0-9a-f]{64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXPIRY_PATTERN = /^\d{10}$/;
const MAC_PATTERN = /^[0-9a-f]{64}$/;

interface UploadTicket {
  ref: string;
  clientSubmissionId: string;
  projectBackstop: boolean;
}

export function reportGrantExpiry(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000) + REPORT_GRANT_TTL_SECONDS;
}

export function uploadRef(kind: UploadKind, project: string, id: string): string {
  return `${kind}/${project}/${id}${kind === 'shots' ? '.png' : '.json'}`;
}

function grantMessage(project: string, clientSubmissionId: string, exp: number): string {
  return `report-grant:${project}:${clientSubmissionId}:${exp}`;
}

function ticketMessage(ref: string, clientSubmissionId: string, exp: number | string, backstop: string): string {
  return `upload-ticket:${ref}:${clientSubmissionId}:${exp}:${backstop}`;
}

export async function signReportGrant(secret: string, project: string, clientSubmissionId: string, exp: number): Promise<string> {
  return `${exp}.${await hmacHex(secret, grantMessage(project, clientSubmissionId, exp))}`;
}

export async function reportGrantMatches(
  secret: string | undefined,
  project: string,
  clientSubmissionId: string,
  grant: string,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!secret || !GRANT_PATTERN.test(grant)) return false;
  const [expText, mac] = grant.split('.');
  const exp = Number(expText);
  if (exp * 1000 <= nowMs) return false;
  return constantTimeEqual(mac, await hmacHex(secret, grantMessage(project, clientSubmissionId, exp)));
}

export async function issueUploadTicket(
  secret: string,
  kind: UploadKind,
  project: string,
  clientSubmissionId: string,
  exp: number,
  backstop: boolean
): Promise<{ ref: string; ticket: string }> {
  const id = crypto.randomUUID();
  const flag = backstop ? '1' : '0';
  const ref = uploadRef(kind, project, id);
  const mac = await hmacHex(secret, ticketMessage(ref, clientSubmissionId, exp, flag));
  return { ref, ticket: `${id}.${clientSubmissionId}.${exp}.${flag}.${mac}` };
}

export async function readUploadTicket(
  secret: string | undefined,
  kind: UploadKind,
  project: string,
  ticket: string,
  nowMs: number = Date.now()
): Promise<UploadTicket | null> {
  if (!secret) return null;
  const parts = ticket.split('.');
  if (parts.length !== 5) return null;
  const [id, clientSubmissionId, expText, flag, mac] = parts;
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(clientSubmissionId) || !EXPIRY_PATTERN.test(expText) || (flag !== '0' && flag !== '1') || !MAC_PATTERN.test(mac)) return null;
  if (Number(expText) * 1000 <= nowMs) return null;
  const ref = uploadRef(kind, project, id);
  if (!constantTimeEqual(mac, await hmacHex(secret, ticketMessage(ref, clientSubmissionId, expText, flag)))) return null;
  return { ref, clientSubmissionId, projectBackstop: flag === '1' };
}
