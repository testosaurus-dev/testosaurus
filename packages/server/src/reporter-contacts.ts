import type { ReporterContact } from '@testosaurus/shared';
import type { Env } from './types';
import { platformOrigin } from './config';
import { defangVisitorText, singleLine } from './markdown-safety';
import { findReporterProject, insertReporterContact, isSuppressed } from './db/reporter-contacts';
import { logFailure } from './log';

export const REPORTER_APP_NAME_MAX = 60;

const encoder = new TextEncoder();

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function base64Url(bytes: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret: string, message: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, encoder.encode(message));
}

export async function sha256Hex(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

export function normalizeReporterEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function reporterEmailHash(secret: string, email: string): Promise<string> {
  return hex(await hmac(secret, `reporter-email:${normalizeReporterEmail(email)}`));
}

export async function reporterStopToken(secret: string, contactId: string): Promise<string> {
  return base64Url(await hmac(secret, `reporter-stop:${contactId}`));
}

export function reporterStopUrl(env: Pick<Env, 'APP_BASE_URL'>, token: string): string {
  return `${platformOrigin(env)}/reporter/stop?t=${token}`;
}

export function reporterAppName(name: string | null | undefined): string {
  return singleLine(defangVisitorText(singleLine(name ?? '')), REPORTER_APP_NAME_MAX);
}

export async function storeReporterContact(env: Env, input: { projectId: string; submissionId: string; reporter: ReporterContact }): Promise<string | null> {
  const project = await findReporterProject(env.DB, input.projectId);
  if (!project || Number(project.reporter_contact_enabled) !== 1) {
    logFailure('reporter.dropped_disabled', { projectId: input.projectId });
    return null;
  }
  const secret = env.AUTH_SECRET;
  if (!secret) {
    logFailure('reporter.dropped_unconfigured', { projectId: input.projectId });
    return null;
  }
  const emailHash = await reporterEmailHash(secret, input.reporter.email);
  if (await isSuppressed(env.DB, emailHash)) {
    logFailure('reporter.suppressed', { projectId: input.projectId });
    return null;
  }
  const id = crypto.randomUUID();
  const stored = await insertReporterContact(env.DB, {
    id,
    submission_id: input.submissionId,
    project_id: input.projectId,
    email: normalizeReporterEmail(input.reporter.email),
    email_hash: emailHash,
    consent_version: input.reporter.consentVersion,
    consented_at: new Date().toISOString(),
    stop_token_hash: await sha256Hex(await reporterStopToken(secret, id))
  });
  return stored ? id : null;
}
