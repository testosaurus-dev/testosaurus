import type { D1Database } from '@cloudflare/workers-types';

export interface ReporterContactRow {
  id: string;
  submission_id: string;
  project_id: string;
  email: string;
  email_hash: string;
  consent_version: number;
  consented_at: string;
  stop_token_hash: string;
  ack_sent_at: string | null;
  ack_skipped: string | null;
  fixed_seen_at: string | null;
  fixed_sent_at: string | null;
  unsubscribed_at: string | null;
}

export interface ReporterProjectRow {
  id: string;
  name: string;
  owner_id: string;
  reporter_contact_enabled: number;
  reporter_privacy_url: string | null;
  reporter_fixed_notice: number;
  notify_every_report: number;
}

export type ReporterMessageKind = 'ack' | 'reply' | 'fixed';

export interface ReporterMessageInput {
  batchId: string;
  contactId: string;
  projectId: string;
  kind: ReporterMessageKind;
  body: string | null;
  sentByUserId: string | null;
  delivered: boolean;
  createdAt: string;
}

const CONTACT_COLUMNS = 'id, submission_id, project_id, email, email_hash, consent_version, consented_at, stop_token_hash, ack_sent_at, ack_skipped, fixed_seen_at, fixed_sent_at, unsubscribed_at';

const NOT_SUPPRESSED = 'NOT EXISTS (SELECT 1 FROM reporter_suppressions s WHERE s.email_hash = c.email_hash)';

const FAMILY_OF_ISSUE = 'SELECT id FROM issue_groups WHERE id = ? OR merged_into_id = ?';

export const QUALIFYING_FIXED_CONTACTS = `SELECT c.id FROM reporter_contacts c
  JOIN projects p ON p.id = c.project_id AND p.reporter_contact_enabled = 1 AND p.reporter_fixed_notice = 1
  JOIN submissions s ON s.id = c.submission_id
  LEFT JOIN issue_groups g ON g.id = s.issue_id
  LEFT JOIN issue_groups root ON root.id = COALESCE(g.merged_into_id, g.id)
  WHERE c.unsubscribed_at IS NULL AND c.fixed_sent_at IS NULL AND ${NOT_SUPPRESSED}
    AND (root.status = 'resolved'
      OR (g.id IS NULL AND s.status = 'resolved')
      OR EXISTS (SELECT 1 FROM issue_fixes f WHERE f.state = 'shipped' AND f.issue_id IN (SELECT m.id FROM issue_groups m WHERE m.id = root.id OR m.merged_into_id = root.id)))`;

export async function findReporterProject(db: D1Database, projectId: string): Promise<ReporterProjectRow | null> {
  return db.prepare('SELECT id, name, owner_id, reporter_contact_enabled, reporter_privacy_url, reporter_fixed_notice, notify_every_report FROM projects WHERE id = ?')
    .bind(projectId)
    .first<ReporterProjectRow>();
}

export async function isSuppressed(db: D1Database, emailHash: string): Promise<boolean> {
  return (await db.prepare('SELECT 1 AS hit FROM reporter_suppressions WHERE email_hash = ?').bind(emailHash).first()) !== null;
}

export async function insertReporterContact(db: D1Database, row: Omit<ReporterContactRow, 'ack_sent_at' | 'ack_skipped' | 'fixed_seen_at' | 'fixed_sent_at' | 'unsubscribed_at'>): Promise<boolean> {
  const result = await db.prepare(
    `INSERT OR IGNORE INTO reporter_contacts (id, submission_id, project_id, email, email_hash, consent_version, consented_at, stop_token_hash)
     SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM submissions WHERE id = ?)`
  )
    .bind(row.id, row.submission_id, row.project_id, row.email, row.email_hash, row.consent_version, row.consented_at, row.stop_token_hash, row.submission_id)
    .run();
  return (result.meta?.changes ?? 0) === 1;
}

export async function findReporterContact(db: D1Database, id: string): Promise<ReporterContactRow | null> {
  return db.prepare(`SELECT ${CONTACT_COLUMNS} FROM reporter_contacts WHERE id = ?`).bind(id).first<ReporterContactRow>();
}

export async function findReporterContactByToken(db: D1Database, stopTokenHash: string): Promise<ReporterContactRow | null> {
  return db.prepare(`SELECT ${CONTACT_COLUMNS} FROM reporter_contacts WHERE stop_token_hash = ?`).bind(stopTokenHash).first<ReporterContactRow>();
}

export async function canEmailReporter(db: D1Database, contactId: string): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS ok FROM reporter_contacts c WHERE c.id = ? AND c.unsubscribed_at IS NULL AND ${NOT_SUPPRESSED}`).bind(contactId).first();
  return row !== null;
}

export async function recordAckOutcome(db: D1Database, contactId: string, outcome: { sentAt: string } | { skipped: string }): Promise<void> {
  if ('sentAt' in outcome) {
    await db.prepare('UPDATE reporter_contacts SET ack_sent_at = ? WHERE id = ?').bind(outcome.sentAt, contactId).run();
    return;
  }
  await db.prepare('UPDATE reporter_contacts SET ack_skipped = ? WHERE id = ?').bind(outcome.skipped, contactId).run();
}

export async function insertReporterMessage(db: D1Database, message: ReporterMessageInput): Promise<void> {
  await db.prepare('INSERT INTO reporter_messages (id, batch_id, contact_id, project_id, kind, body, sent_by_user_id, delivered, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), message.batchId, message.contactId, message.projectId, message.kind, message.body, message.sentByUserId, message.delivered ? 1 : 0, message.createdAt)
    .run();
}

export async function listActiveContactsForIssue(db: D1Database, issueId: string): Promise<ReporterContactRow[]> {
  const prefixed = CONTACT_COLUMNS.split(', ').map((column) => `c.${column}`).join(', ');
  const result = await db.prepare(
    `SELECT ${prefixed} FROM reporter_contacts c JOIN submissions s ON s.id = c.submission_id
     WHERE s.issue_id IN (${FAMILY_OF_ISSUE}) AND c.unsubscribed_at IS NULL AND ${NOT_SUPPRESSED}
     ORDER BY c.consented_at, c.id`
  )
    .bind(issueId, issueId)
    .all<ReporterContactRow>();
  return result.results;
}

export interface IssueReporterRow {
  id: string;
  email: string;
  reported_at: string;
  stopped: number;
  fixed_sent_at: string | null;
}

export async function listReportersForIssue(db: D1Database, issueId: string): Promise<IssueReporterRow[]> {
  const result = await db.prepare(
    `SELECT c.id, c.email, s.created_at AS reported_at, fixed_sent_at,
       CASE WHEN c.unsubscribed_at IS NOT NULL OR NOT (${NOT_SUPPRESSED}) THEN 1 ELSE 0 END AS stopped
     FROM reporter_contacts c JOIN submissions s ON s.id = c.submission_id
     WHERE s.issue_id IN (${FAMILY_OF_ISSUE})
     ORDER BY s.created_at, c.id`
  )
    .bind(issueId, issueId)
    .all<IssueReporterRow>();
  return result.results;
}

export interface IssueMessageGroup {
  batch_id: string;
  kind: ReporterMessageKind;
  sent_at: string;
  sent_by_user_id: string | null;
  body: string | null;
  recipients: number;
}

export async function listMessagesForIssue(db: D1Database, issueId: string): Promise<IssueMessageGroup[]> {
  const result = await db.prepare(
    `SELECT m.batch_id, m.kind, MIN(m.created_at) AS sent_at, MAX(m.sent_by_user_id) AS sent_by_user_id, MAX(m.body) AS body, COUNT(*) AS recipients
     FROM reporter_messages m JOIN reporter_contacts c ON c.id = m.contact_id JOIN submissions s ON s.id = c.submission_id
     WHERE s.issue_id IN (${FAMILY_OF_ISSUE})
     GROUP BY m.batch_id, m.kind
     ORDER BY sent_at, m.batch_id`
  )
    .bind(issueId, issueId)
    .all<IssueMessageGroup>();
  return result.results;
}

export async function countReplyEmailsSince(db: D1Database, projectId: string, since: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS c FROM reporter_messages WHERE project_id = ? AND kind = 'reply' AND created_at >= ?").bind(projectId, since).first<{ c: number }>();
  return Number(row?.c ?? 0);
}

export async function stopReporterContact(db: D1Database, contactId: string, now: string): Promise<void> {
  await db.prepare('UPDATE reporter_contacts SET unsubscribed_at = COALESCE(unsubscribed_at, ?) WHERE id = ?').bind(now, contactId).run();
}

export async function suppressReporterAddress(db: D1Database, emailHash: string, now: string): Promise<void> {
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO reporter_suppressions (email_hash, created_at) VALUES (?, ?)').bind(emailHash, now),
    db.prepare('UPDATE reporter_contacts SET unsubscribed_at = COALESCE(unsubscribed_at, ?) WHERE email_hash = ?').bind(now, emailHash)
  ]);
}

export async function clearUnqualifiedFixedSightings(db: D1Database): Promise<void> {
  await db.prepare(`UPDATE reporter_contacts SET fixed_seen_at = NULL WHERE fixed_seen_at IS NOT NULL AND fixed_sent_at IS NULL AND id NOT IN (${QUALIFYING_FIXED_CONTACTS})`).run();
}

export async function markFixedSightings(db: D1Database, now: string): Promise<void> {
  await db.prepare(`UPDATE reporter_contacts SET fixed_seen_at = ? WHERE fixed_seen_at IS NULL AND id IN (${QUALIFYING_FIXED_CONTACTS})`).bind(now).run();
}

export async function listDueFixedContacts(db: D1Database, seenBefore: string, limit: number): Promise<ReporterContactRow[]> {
  const prefixed = CONTACT_COLUMNS.split(', ').map((column) => `c.${column}`).join(', ');
  const result = await db.prepare(
    `SELECT ${prefixed} FROM reporter_contacts c WHERE c.fixed_seen_at IS NOT NULL AND c.fixed_seen_at <= ? AND c.id IN (${QUALIFYING_FIXED_CONTACTS})
     ORDER BY c.fixed_seen_at, c.id LIMIT ?`
  )
    .bind(seenBefore, limit)
    .all<ReporterContactRow>();
  return result.results;
}

export async function claimFixedNotice(db: D1Database, contactId: string, now: string): Promise<boolean> {
  const result = await db.prepare('UPDATE reporter_contacts SET fixed_sent_at = ? WHERE id = ? AND fixed_sent_at IS NULL').bind(now, contactId).run();
  return (result.meta?.changes ?? 0) === 1;
}

export async function eraseReporterContactRows(db: D1Database, now: Date): Promise<number> {
  const fixedBefore = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const consentedBefore = new Date(now.getTime() - 180 * 86_400_000).toISOString();
  const result = await db.prepare('DELETE FROM reporter_contacts WHERE unsubscribed_at IS NOT NULL OR (fixed_sent_at IS NOT NULL AND fixed_sent_at < ?) OR consented_at < ? RETURNING id')
    .bind(fixedBefore, consentedBefore)
    .all<{ id: string }>();
  return result.results.length;
}

export interface ReporterExportContact {
  submission_id: string;
  email: string;
  consent_version: number;
  consented_at: string;
  ack_sent_at: string | null;
  fixed_sent_at: string | null;
  unsubscribed_at: string | null;
}

export interface ReporterExportMessage {
  submission_id: string;
  kind: ReporterMessageKind;
  body: string | null;
  sent_at: string;
}

export async function listReporterContactsForExport(db: D1Database, projectId: string): Promise<ReporterExportContact[]> {
  const result = await db.prepare(
    'SELECT submission_id, email, consent_version, consented_at, ack_sent_at, fixed_sent_at, unsubscribed_at FROM reporter_contacts WHERE project_id = ? ORDER BY consented_at, id'
  )
    .bind(projectId)
    .all<ReporterExportContact>();
  return result.results;
}

export async function listReporterMessagesForExport(db: D1Database, projectId: string): Promise<ReporterExportMessage[]> {
  const result = await db.prepare(
    'SELECT c.submission_id, m.kind, m.body, m.created_at AS sent_at FROM reporter_messages m JOIN reporter_contacts c ON c.id = m.contact_id WHERE m.project_id = ? ORDER BY m.created_at, m.id'
  )
    .bind(projectId)
    .all<ReporterExportMessage>();
  return result.results;
}
