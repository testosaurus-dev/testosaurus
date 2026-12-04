import type { DistilledReport } from '@testosaurus/shared';
import type { DistillMessage, Env } from './types';
import { findNotifyFailedDistill, findWebhookConfig, findOwnerForAlert } from './db/submissions';
import { allowEmail } from './db/email-sends';
import { brandedEmail, escapeHtml } from './email-template';
import { deliverEmail, mailboxAddress } from './email-send';
import { platformOrigin } from './config';
import { defangVisitorText, singleLine } from './markdown-safety';
import { logError, logFailure } from './log';

const ALERT_SAFETY_FOOTER = 'Testosaurus alerts never ask for passwords, payments or downloads.';

const HIGH_SEVERITY_ALERTS_PER_PROJECT_HOUR = 3;
const WEBHOOK_TIMEOUT_MS = 10_000;
const DEAD_LETTER_LIST_LIMIT = 50;
const ALERT_TITLE_MAX = 90;
const ALERT_PROJECT_MAX = 60;
const ALERT_SUMMARY_MAX = 2000;
const ALERT_CAUSE_MAX = 1000;
const ALERT_STEP_MAX = 300;
const INVITE_NAME_MAX = 60;
const INVITE_ADDRESS_MAX = 254;

type WebhookEvent = 'submission.new' | 'submission.distill_failed';

export interface DeadLetterEntry {
  id: string;
  result: string;
}

export function dashboardUrlFor(env: Pick<Env, 'APP_BASE_URL'>): string {
  return `${platformOrigin(env)}/dashboard/`;
}

function visitorLine(value: string, max: number): string {
  return singleLine(defangVisitorText(singleLine(value)), max);
}

export function listUnsubscribeHeaders(manageUrl: string): Record<string, string> {
  return { 'List-Unsubscribe': `<${manageUrl}>` };
}

async function highSeverityAllowed(env: Env, projectId: string): Promise<boolean> {
  try {
    if (await allowEmail(env.DB, 'high_severity', projectId, HIGH_SEVERITY_ALERTS_PER_PROJECT_HOUR, 'hour')) return true;
    console.error(JSON.stringify({ event: 'email.suppressed', kind: 'high_severity', projectId }));
    return false;
  } catch {
    console.error(JSON.stringify({ event: 'email.cap_unavailable', kind: 'high_severity' }));
    return true;
  }
}

export async function signPayload(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function claimWebhookDelivery(env: Env, submissionId: string): Promise<boolean> {
  const claimed = await env.DB.prepare('UPDATE submissions SET webhook_sent_at = ? WHERE id = ? AND webhook_sent_at IS NULL')
    .bind(new Date().toISOString(), submissionId)
    .run();
  return (claimed.meta.changes ?? 0) > 0;
}

async function postSignedWebhook(url: string, secret: string, submissionId: string, payload: { event: WebhookEvent } & Record<string, unknown>): Promise<void> {
  const body = JSON.stringify(payload);
  const signature = await signPayload(secret, body);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-testosaurus-signature': signature },
    body,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
  });
  if (!res.ok) logFailure('webhook.delivery_failed', { submissionId, kind: payload.event, status: res.status });
}

export interface WebhookTestOutcome {
  delivered: boolean;
  status: number | null;
  statusText: string | null;
  ms: number | null;
  error: 'timeout' | 'network' | null;
}

export async function deliverWebhookTest(url: string, secret: string): Promise<WebhookTestOutcome> {
  const body = JSON.stringify({ event: 'webhook.test', id: crypto.randomUUID(), ts: new Date().toISOString() });
  const signature = await signPayload(secret, body);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-testosaurus-signature': signature },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
    });
    await res.body?.cancel().catch(() => undefined);
    return { delivered: res.status >= 200 && res.status < 300, status: res.status, statusText: res.statusText || null, ms: Date.now() - started, error: null };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return { delivered: false, status: null, statusText: null, ms: null, error: timedOut ? 'timeout' : 'network' };
  }
}

export async function deliverWebhook(env: Env, submissionId: string, issueId: string | null, report: DistilledReport | null): Promise<void> {
  try {
    const row = await findWebhookConfig(env.DB, submissionId);
    if (!row?.webhook_url || !row.webhook_secret) return;
    if (Number(row.notify_new ?? 1) === 0) return;
    if (!(await claimWebhookDelivery(env, submissionId))) return;
    await postSignedWebhook(row.webhook_url, row.webhook_secret, submissionId, {
      event: 'submission.new',
      id: submissionId,
      issue_id: issueId,
      distilled: report,
      ts: new Date().toISOString()
    });
  } catch (err) {
    logError('webhook.delivery_failed', err, { submissionId, kind: 'submission.new' });
  }
}

export async function deliverDistillFailedWebhook(env: Env, submissionId: string, issueId: string | null): Promise<void> {
  try {
    const row = await findWebhookConfig(env.DB, submissionId);
    if (!row?.webhook_url || !row.webhook_secret) return;
    const toggle = await findNotifyFailedDistill(env.DB, submissionId);
    if (Number(toggle?.notify_failed_distill ?? 1) === 0) return;
    await postSignedWebhook(row.webhook_url, row.webhook_secret, submissionId, {
      event: 'submission.distill_failed',
      id: submissionId,
      issue_id: issueId,
      ts: new Date().toISOString()
    });
  } catch (err) {
    logError('webhook.delivery_failed', err, { submissionId, kind: 'submission.distill_failed' });
  }
}

const NEW_REPORT_ALERTS_PER_PROJECT_HOUR = 20;
const NEW_REPORT_TITLE_MAX = 60;
const NEW_REPORT_EXCERPT_MAX = 500;

async function announcesEveryReport(db: Env['DB'], projectId: string): Promise<boolean> {
  try {
    const row = await db.prepare('SELECT notify_every_report FROM projects WHERE id = ?').bind(projectId).first<{ notify_every_report: number | null }>();
    return Number(row?.notify_every_report ?? 1) === 1;
  } catch {
    return false;
  }
}

interface NewReportRow {
  owner_email: string | null;
  project_id: string;
  project_name: string | null;
  notify_every_report: number | null;
  raw: string;
  has_contact: number;
}

async function findNewReportRow(db: Env['DB'], submissionId: string): Promise<NewReportRow | null> {
  return db.prepare(
    `SELECT u.email AS owner_email, p.id AS project_id, p.name AS project_name, p.notify_every_report, s.raw,
       EXISTS (SELECT 1 FROM reporter_contacts c WHERE c.submission_id = s.id) AS has_contact
     FROM submissions s JOIN projects p ON p.id = s.project JOIN user u ON u.id = p.owner_id
     WHERE s.id = ? AND u.emailVerified = 1`
  )
    .bind(submissionId)
    .first<NewReportRow>();
}

async function allowedNewReportEmail(env: Env, kind: string, projectId: string, limit: number): Promise<boolean> {
  try {
    return await allowEmail(env.DB, kind, projectId, limit, 'hour');
  } catch {
    console.error(JSON.stringify({ event: 'email.cap_unavailable', kind }));
    return true;
  }
}

async function claimNewReportEmail(env: Env, submissionId: string): Promise<boolean> {
  try {
    return await allowEmail(env.DB, 'new_report_once', submissionId, 1, 'day');
  } catch {
    return true;
  }
}

async function sendNewReportOverflow(env: Env, to: string, projectId: string, app: string, manageUrl: string): Promise<boolean> {
  if (!(await allowedNewReportEmail(env, 'new_report_overflow', projectId, 1))) return false;
  const message = 'More than 20 reports arrived in the last hour. Open the console to see them all.';
  const branded = brandedEmail(env, {
    heading: escapeHtml(`More reports are arriving on ${app}`),
    textHeading: `More reports are arriving on ${app}`,
    bodyHtml: `<p style="margin:0;">${escapeHtml(message)}</p>`,
    bodyText: [message, '', ALERT_SAFETY_FOOTER].join('\n'),
    button: { label: 'Open in Testosaurus', href: `${dashboardUrlFor(env)}?view=submissions&project=${encodeURIComponent(projectId)}` },
    footerNote: ALERT_SAFETY_FOOTER,
    manageAlertsUrl: manageUrl
  });
  return deliverEmail(env, { to, from: { email: mailboxAddress(env, 'reports'), name: 'Testosaurus reports' }, subject: `More reports are arriving on ${app}`, text: branded.text, html: branded.html, headers: listUnsubscribeHeaders(manageUrl) }, 'new_report_overflow');
}

async function sendNewReportEmail(env: Env, submissionId: string, report: DistilledReport | null, severityAlertWarranted: boolean): Promise<boolean> {
  const row = await findNewReportRow(env.DB, submissionId);
  if (!row?.owner_email || Number(row.notify_every_report ?? 1) !== 1) return false;
  if (!(await claimNewReportEmail(env, submissionId))) return false;
  const app = singleLine(row.project_name ?? 'unknown', ALERT_PROJECT_MAX);
  const dashboardUrl = dashboardUrlFor(env);
  const manageUrl = `${dashboardUrl}?view=settings&project=${encodeURIComponent(row.project_id)}&section=alerts`;
  if (!(await allowedNewReportEmail(env, 'new_report', row.project_id, NEW_REPORT_ALERTS_PER_PROJECT_HOUR))) {
    console.error(JSON.stringify({ event: 'email.suppressed', kind: 'new_report', projectId: row.project_id }));
    if (report && severityAlertWarranted) await sendHighSeverityAlert(env, submissionId, report, { standalone: true });
    return sendNewReportOverflow(env, row.owner_email, row.project_id, app, manageUrl);
  }
  const title = report ? visitorLine(report.title, ALERT_TITLE_MAX) : visitorLine(row.raw, NEW_REPORT_TITLE_MAX);
  const prefix = report?.severity === 'critical' ? '[critical] ' : report?.severity === 'high' ? '[high] ' : '';
  const excerpt = visitorLine(row.raw, NEW_REPORT_EXCERPT_MAX);
  const count = await countIssueReports(env.DB, submissionId);
  const lines = [
    `${app} got a new report.`,
    ...(report ? [`Severity: ${report.severity} \u00b7 ${report.category}`] : []),
    ...(count !== null && count > 1 ? [`Reported ${count} times`] : []),
    excerpt,
    ...(Number(row.has_contact) === 1 ? ['The reporter asked to hear back. Reply from the console.'] : [])
  ];
  const ignoreLine = `You get this because \u201cEmail me about every new report\u201d is on for ${app}. Turn it off in settings \u2192 alerts.`;
  const branded = brandedEmail(env, {
    preheader: escapeHtml(lines[0]),
    heading: escapeHtml(title),
    textHeading: title,
    bodyHtml: lines.map((line) => `<p style="margin:0 0 12px 0;">${escapeHtml(line)}</p>`).join(''),
    bodyText: [...lines, '', ALERT_SAFETY_FOOTER].join('\n'),
    button: { label: 'Open in Testosaurus', href: `${dashboardUrl}?view=submissions&project=${encodeURIComponent(row.project_id)}&id=${encodeURIComponent(submissionId)}` },
    ignoreLine,
    footerNote: ALERT_SAFETY_FOOTER,
    manageAlertsUrl: manageUrl
  });
  return deliverEmail(env, { to: row.owner_email, from: { email: mailboxAddress(env, 'reports'), name: 'Testosaurus reports' }, subject: `${prefix}New report on ${app}: ${title}`, text: branded.text, html: branded.html, headers: listUnsubscribeHeaders(manageUrl) }, 'new_report');
}

export async function announceNewReport(env: Env, submissionId: string, issueId: string | null, report: DistilledReport | null, severityAlertWarranted = false): Promise<void> {
  await deliverWebhook(env, submissionId, issueId, report);
  try {
    await sendNewReportEmail(env, submissionId, report, severityAlertWarranted);
  } catch (err) {
    logError('new_report.email_failed', err, { submissionId });
  }
}

export async function deliverFailedAnalysisWebhooks(env: Env, message: Pick<DistillMessage, 'id' | 'reason'>, issueId: string | null, announceFailure: boolean): Promise<void> {
  if (announceFailure) await deliverDistillFailedWebhook(env, message.id, issueId);
  if (message.reason !== 'refresh') await announceNewReport(env, message.id, issueId, null);
}

export interface InviteOwner {
  email: string;
  name: string | null;
}

export async function sendMemberInviteEmail(env: Env, to: string, owner: InviteOwner, inviteToken: string, appName: string | null): Promise<boolean> {
  const dashboardUrl = dashboardUrlFor(env);
  const joinUrl = `${dashboardUrl}?invite=${inviteToken}`;
  const ownerAddress = singleLine(owner.email, INVITE_ADDRESS_MAX);
  const writtenName = singleLine(owner.name ?? '');
  const inviter = writtenName !== '' && writtenName.toLowerCase() !== ownerAddress.toLowerCase() ? visitorLine(writtenName, INVITE_NAME_MAX) : ownerAddress;
  const app = appName === null ? '' : visitorLine(appName, INVITE_NAME_MAX);
  const destination = app === '' ? 'their team' : app;
  const who = inviter === ownerAddress ? ownerAddress : `${inviter} (${ownerAddress})`;
  const invitedBy = `${who} invited you to join their team.`;
  const branded = brandedEmail(env, {
    preheader: escapeHtml(`${who} invited you to ${destination} on Testosaurus`),
    mascot: { file: 'testo-bouncer.png', alt: 'Testo in sunglasses standing at a velvet rope' },
    eyebrow: { text: 'team' },
    heading: escapeHtml(`Join ${destination} on Testosaurus`),
    bodyHtml: `<p style="margin:0 0 12px 0;">${escapeHtml(invitedBy)}</p><p style="margin:0;">Accepting switches your dashboard to their apps and reports.</p>`,
    bodyText: `${invitedBy}\n\nAccepting switches your dashboard to their apps and reports.`,
    button: { label: 'Accept invitation', href: joinUrl },
    ignoreLine: "If you don't know them, ignore this email.",
    footerNote: `This invite was sent to ${escapeHtml(to)}.`
  });
  return deliverEmail(env, {
    to,
    from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
    subject: `${who} invited you to ${destination} on Testosaurus`,
    text: branded.text,
    html: branded.html
  }, 'member_invite');
}

async function countIssueReports(db: Env['DB'], submissionId: string): Promise<number | null> {
  try {
    const row = await db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE issue_id = (SELECT issue_id FROM submissions WHERE id = ?)')
      .bind(submissionId)
      .first<{ c?: unknown }>();
    const count = Number(row?.c ?? 0);
    return Number.isSafeInteger(count) && count > 0 ? count : null;
  } catch {
    return null;
  }
}

export async function sendHighSeverityAlert(env: Env, submissionId: string, report: DistilledReport, options: { standalone?: boolean } = {}): Promise<boolean> {
  if (report.severity !== 'high' && report.severity !== 'critical') return false;
  const row = await findOwnerForAlert(env.DB, submissionId);
  const to = row?.owner_email;
  if (!row || !to) return false;
  if (Number(row.notify_high_severity ?? 1) === 0) return false;
  if (!options.standalone && (await announcesEveryReport(env.DB, row.project_id))) return false;
  if (!(await highSeverityAllowed(env, row.project_id))) return false;
  const project = singleLine(row.project_name ?? 'unknown', ALERT_PROJECT_MAX);
  const title = visitorLine(report.title, ALERT_TITLE_MAX);
  const summary = visitorLine(report.summary, ALERT_SUMMARY_MAX);
  const suggestedCause = visitorLine(report.suggested_cause ?? 'unknown', ALERT_CAUSE_MAX);
  const steps = report.steps.map((step) => visitorLine(step, ALERT_STEP_MAX));
  const critical = report.severity === 'critical';
  const label = critical ? 'Critical' : 'High';
  const visitorHeading = `A visitor to ${project} reported (unverified):`;
  const subject = `[${label}] ${project}: ${title}`;
  const reportCount = await countIssueReports(env.DB, submissionId);
  const reportsLine = reportCount === null ? '' : `${reportCount} ${reportCount === 1 ? 'report' : 'reports'} in this issue.`;
  const stepItems = steps.map((s) => `<li style="margin:0 0 6px 0;">${escapeHtml(s)}</li>`).join('');
  const stepsHtml = steps.length
    ? `<p style="margin:16px 0 8px 0;font-weight:600;">Steps to reproduce</p><ol style="margin:0;padding-left:20px;">${stepItems}</ol>`
    : '';
  const reportsHtml = reportsLine === '' ? '' : `<p style="margin:16px 0 0 0;">${reportsLine}</p>`;
  const dashboardUrl = dashboardUrlFor(env);
  const manageUrl = `${dashboardUrl}?view=settings&project=${encodeURIComponent(row.project_id)}&section=alerts`;
  const reportUrl = `${dashboardUrl}?view=submissions&project=${encodeURIComponent(row.project_id)}&id=${encodeURIComponent(submissionId)}`;
  const branded = brandedEmail(env, {
    preheader: escapeHtml(`New ${report.severity} issue in ${project}`),
    mascot: critical ? { file: 'testo-error-outlined.png', alt: 'Testo looking worried' } : { file: 'testo-loading.png', alt: 'Testo walking calmly' },
    eyebrow: { text: label.toUpperCase(), color: critical ? '#c8102e' : '#a84d08' },
    heading: escapeHtml(title),
    textHeading: title,
    bodyHtml: `<p style="margin:0 0 12px 0;font-weight:600;">${escapeHtml(visitorHeading)}</p><p style="margin:0 0 12px 0;">${escapeHtml(summary)}</p><p style="margin:0 0 12px 0;"><b>Suggested cause:</b> ${escapeHtml(suggestedCause)}</p>${stepsHtml}${reportsHtml}`,
    bodyText: [
      `Severity: ${report.severity}`,
      `Category: ${report.category}`,
      `App: ${project}`,
      '',
      visitorHeading,
      '',
      summary,
      '',
      `Suggested cause: ${suggestedCause}`,
      ...(steps.length ? ['', 'Steps:', ...steps.map((s, i) => `${i + 1}. ${s}`)] : []),
      ...(reportsLine === '' ? [] : ['', reportsLine]),
      '',
      ALERT_SAFETY_FOOTER
    ].join('\n'),
    button: { label: 'Open this issue', href: reportUrl },
    ignoreLine: `You get this because email alerts are on for ${project}.`,
    footerNote: `Category: ${escapeHtml(report.category)} \u00b7 App: ${escapeHtml(project)}<br>${ALERT_SAFETY_FOOTER}`,
    manageAlertsUrl: manageUrl
  });
  return deliverEmail(env, { to, from: { email: mailboxAddress(env, 'reports'), name: 'Testosaurus reports' }, subject, text: branded.text, html: branded.html, headers: listUnsubscribeHeaders(manageUrl) }, 'high_severity');
}

export async function sendDeadLetterAlert(env: Env, entries: DeadLetterEntry[]): Promise<boolean> {
  const to = env.OPERATOR_EMAIL;
  if (!to || entries.length === 0) return false;
  const listed = entries.slice(0, DEAD_LETTER_LIST_LIMIT);
  const lines = listed.map((entry) => `${entry.id}: ${entry.result}`);
  if (entries.length > listed.length) lines.push(`and ${entries.length - listed.length} more`);
  const heading = entries.length === 1 ? '1 analysis ended in the dead-letter queue' : `${entries.length} analyses ended in the dead-letter queue`;
  const explanation = 'These analyses ran out of retries. Reports and issues that were still waiting are marked failed; open one in the inbox and choose re-analyze.';
  const branded = brandedEmail(env, {
    heading,
    bodyHtml: `<p style="margin:0 0 12px 0;">${escapeHtml(explanation)}</p>${lines.map((line) => `<p style="margin:0 0 6px 0;">${escapeHtml(line)}</p>`).join('')}`,
    bodyText: [explanation, '', ...lines].join('\n'),
    button: { label: 'Open in dashboard', href: dashboardUrlFor(env) }
  });
  return deliverEmail(env, { to, from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' }, subject: `Testosaurus: ${heading}`, text: branded.text, html: branded.html }, 'dead_letter');
}
