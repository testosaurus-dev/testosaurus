import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env, SessionVars } from './types';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import { checkOwnership } from './db/projects';
import { getIssueGroup } from './db/issue-groups';
import { allowEmail, refundEmail } from './db/email-sends';
import {
  countReplyEmailsSince,
  findReporterProject,
  listActiveContactsForIssue,
  listMessagesForIssue,
  listReportersForIssue
} from './db/reporter-contacts';
import { REPLY_PER_APP_DAY, REPLY_PER_RECIPIENT_DAY, reporterMaskedEmail, sendToReporter } from './reporter-email';
import { logError } from './log';

type ReporterApp = { Bindings: Env; Variables: SessionVars };
type ReporterContext = Context<ReporterApp>;

export const REPLY_MAX_CHARS = 5000;
export const PRIVACY_URL_MAX = 500;
const PRIVACY_URL_ERROR = 'Add your privacy policy address (https://…) before turning on reporter emails.';
const DAY_MS = 86_400_000;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function utcDayStart(now: Date): string {
  return new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS).toISOString();
}

function normalizeReplyBody(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const body = value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARACTERS, '').trim();
  return body.length >= 1 && body.length <= REPLY_MAX_CHARS ? body : null;
}

async function readJson(c: ReporterContext): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

async function userNames(db: Env['DB'], ids: string[]): Promise<Map<string, string | null>> {
  const names = new Map<string, string | null>();
  if (ids.length === 0) return names;
  const rows = await db.prepare('SELECT id, name, email FROM user WHERE id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(ids))
    .all<{ id: string; name: string | null; email: string }>();
  for (const row of rows.results) {
    const name = (row.name ?? '').trim();
    names.set(row.id, name !== '' && name.toLowerCase() !== row.email.toLowerCase() ? name : null);
  }
  return names;
}

async function issueForWorkspace(c: ReporterContext) {
  return getIssueGroup(c.env.DB, c.req.param('id') ?? '', c.get('workspaceId'));
}

async function handleReportersList(c: ReporterContext): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  const issue = await issueForWorkspace(c);
  if (!issue) return c.json({ error: 'not found' }, 404);
  const [reporters, groups, sentToday] = await Promise.all([
    listReportersForIssue(c.env.DB, issue.id),
    listMessagesForIssue(c.env.DB, issue.id),
    countReplyEmailsSince(c.env.DB, issue.project_id, utcDayStart(new Date()))
  ]);
  const senders = await userNames(c.env.DB, groups.flatMap((group) => (group.sent_by_user_id ? [group.sent_by_user_id] : [])));
  return c.json({
    reporters: reporters.map((row) => ({
      id: row.id,
      maskedEmail: reporterMaskedEmail(row.email),
      reportedAt: row.reported_at,
      status: Number(row.stopped) === 1 ? 'stopped' : 'active',
      fixedNoticeSentAt: row.fixed_sent_at
    })),
    messages: groups.map((group) => ({
      batchId: group.batch_id,
      kind: group.kind,
      sentAt: group.sent_at,
      sentBy: group.sent_by_user_id ? senders.get(group.sent_by_user_id) ?? null : null,
      body: group.kind === 'reply' ? group.body : null,
      recipients: Number(group.recipients)
    })),
    replyTo: c.get('session').user.email,
    repliesLeftToday: Math.max(0, REPLY_PER_APP_DAY - sentToday)
  });
}

async function handleReply(c: ReporterContext): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  const body = normalizeReplyBody(((await readJson(c)) as { body?: unknown } | null)?.body);
  if (body === null) return c.json({ error: `Write a message of 1 to ${REPLY_MAX_CHARS.toLocaleString('en-US')} characters.` }, 400);
  const issue = await issueForWorkspace(c);
  if (!issue) return c.json({ error: 'not found' }, 404);
  const contacts = await listActiveContactsForIssue(c.env.DB, issue.id);
  if (contacts.length === 0) return c.json({ error: 'Nobody on this issue asked to hear back.' }, 409);
  const project = await findReporterProject(c.env.DB, issue.project_id);
  if (!project) return c.json({ error: 'not found' }, 404);
  if (Number(project.reporter_contact_enabled) !== 1) return c.json({ error: 'Reporter emails are off for this app. Turn them on in settings → widget to reply.' }, 409);
  const sentToday = await countReplyEmailsSince(c.env.DB, project.id, utcDayStart(new Date()));
  if (sentToday >= REPLY_PER_APP_DAY) return c.json({ error: 'Daily reply limit reached for this app.' }, 429);
  const user = c.get('session').user;
  const senderName = (await userNames(c.env.DB, [user.id])).get(user.id) ?? null;
  const batchId = crypto.randomUUID();
  const now = new Date();
  let sent = 0;
  let skipped = 0;
  let appCapped = false;
  for (const contact of contacts) {
    try {
      if (!(await allowEmail(c.env.DB, 'reporter_reply_recipient', contact.email_hash, REPLY_PER_RECIPIENT_DAY, 'day', now))) {
        skipped += 1;
        continue;
      }
      if (!(await allowEmail(c.env.DB, 'reporter_reply_app', project.id, REPLY_PER_APP_DAY, 'day', now))) {
        await refundEmail(c.env.DB, 'reporter_reply_recipient', contact.email_hash, 'day', now);
        appCapped = true;
        skipped += 1;
        continue;
      }
      const outcome = await sendToReporter(c.env, contact, project.name, { kind: 'reply', body, senderName, senderUserId: user.id, replyTo: user.email }, batchId);
      if (outcome === 'sent') sent += 1;
      else skipped += 1;
      if (outcome === 'blocked') {
        await refundEmail(c.env.DB, 'reporter_reply_recipient', contact.email_hash, 'day', now);
        await refundEmail(c.env.DB, 'reporter_reply_app', project.id, 'day', now);
      }
    } catch (error) {
      logError('reporter.reply_failed', error, { contactId: contact.id });
      skipped += 1;
    }
  }
  if (sent === 0 && appCapped) return c.json({ error: 'Daily reply limit reached for this app.' }, 429);
  return c.json({ sent, skipped });
}

function validPrivacyUrl(value: string | null): value is string {
  if (value === null || value.length > PRIVACY_URL_MAX) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '' && url.hostname !== '';
  } catch {
    return false;
  }
}

async function handleReporterContactPut(c: ReporterContext): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!(await checkOwnership(c.env.DB, id, c.get('workspaceId')))) return c.json({ error: 'not found' }, 404);
  const body = (await readJson(c)) as { enabled?: unknown; privacyUrl?: unknown; fixedNotice?: unknown } | null;
  if (!body || typeof body.enabled !== 'boolean' || typeof body.fixedNotice !== 'boolean' || (body.privacyUrl !== null && typeof body.privacyUrl !== 'string')) {
    return c.json({ error: 'enabled, privacyUrl and fixedNotice are required' }, 400);
  }
  const written = typeof body.privacyUrl === 'string' && body.privacyUrl.trim() !== '' ? body.privacyUrl.trim() : null;
  const privacyUrl = validPrivacyUrl(written) ? written : null;
  if (body.enabled && privacyUrl === null) return c.json({ error: PRIVACY_URL_ERROR }, 422);
  const result = await c.env.DB.prepare('UPDATE projects SET reporter_contact_enabled = ?, reporter_privacy_url = ?, reporter_fixed_notice = ? WHERE id = ? AND owner_id = ?')
    .bind(body.enabled ? 1 : 0, privacyUrl, body.fixedNotice ? 1 : 0, id, c.get('workspaceId'))
    .run();
  if ((result.meta?.changes ?? 0) === 0) return c.json({ error: 'not found' }, 404);
  return c.json({ enabled: body.enabled, privacyUrl, fixedNotice: body.fixedNotice });
}

export function reporterRoutes(auth?: Auth): Hono<ReporterApp> {
  const r = new Hono<ReporterApp>();
  const guard = sessionGuard(auth);
  r.get('/issues/:id/reporters', guard, handleReportersList);
  r.post('/issues/:id/reporter-replies', guard, handleReply);
  return r;
}

export function mountReporterSettingsRoutes(r: Hono<ReporterApp>): void {
  r.put('/projects/:id/reporter-contact', requireOwner, handleReporterContactPut);
}
