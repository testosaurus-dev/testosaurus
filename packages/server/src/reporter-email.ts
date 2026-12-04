import type { Env } from './types';
import { deliverEmail, mailboxAddress } from './email-send';
import { brandedEmail, escapeHtml } from './email-template';
import { allowEmail, refundEmail } from './db/email-sends';
import { resolveAccountAccess } from './account-access';
import { singleLine } from './markdown-safety';
import { logError, logFailure } from './log';
import {
  canEmailReporter,
  findReporterContact,
  findReporterProject,
  insertReporterMessage,
  recordAckOutcome,
  type ReporterContactRow
} from './db/reporter-contacts';
import { reporterAppName, reporterStopToken, reporterStopUrl } from './reporter-contacts';

export const ACK_PER_RECIPIENT_DAY = 3;
export const ACK_PER_RECIPIENT_WEEK = 6;
export const ACK_PER_APP_DAY_FREE = 20;
export const ACK_PER_APP_DAY_PAID = 300;
export const REPLY_PER_RECIPIENT_DAY = 10;
export const REPLY_PER_APP_DAY = 100;

const WEEK_MINUTES = 7 * 24 * 60;
const SENDER_NAME_MAX = 60;
const SAFETY_SUFFIX = 'We never ask for passwords, payments or downloads. Please don’t reply to this email.';

export type ReporterSendOutcome = 'sent' | 'failed' | 'blocked';

export type ReporterMessage =
  | { kind: 'ack' }
  | { kind: 'fixed' }
  | { kind: 'reply'; body: string; senderName: string | null; senderUserId: string; replyTo: string };

interface RenderedMessage {
  subject: string;
  heading: string;
  bodyHtml: string;
  bodyText: string;
}

const PARAGRAPH = 'margin:0 0 12px 0;';

function paragraph(text: string): string {
  return `<p style="${PARAGRAPH}">${escapeHtml(text)}</p>`;
}

function utcDate(iso: string): string {
  return iso.slice(0, 10);
}

function displayName(app: string): string {
  return `${app} via Testosaurus`.replace(/["<>\r\n\\]/g, '');
}

function renderAck(app: string, contact: ReporterContactRow, stopUrl: string): RenderedMessage {
  const lines = [
    `Thanks for reporting a problem with ${app}. The team has it now.`,
    'You’ll hear from them here if they write back, and once more when it’s fixed.',
    `You asked for these emails when you sent the report on ${utcDate(contact.consented_at)}.`
  ];
  return {
    subject: `We got your report for ${app}`,
    heading: 'We got your report',
    bodyHtml: lines.map(paragraph).join(''),
    bodyText: [...lines, '', `Stop emails about this report: ${stopUrl}`, '', `Testosaurus delivers reports for ${app}. ${SAFETY_SUFFIX}`].join('\n')
  };
}

function renderFixed(app: string, contact: ReporterContactRow, stopUrl: string): RenderedMessage {
  const lines = [
    `${app} marked the problem you reported on ${utcDate(contact.consented_at)} as fixed.`,
    'If it still happens, report it again from the same button.',
    'This is the last email about this report.'
  ];
  return {
    subject: `Fixed: the problem you reported to ${app}`,
    heading: 'Your report is fixed',
    bodyHtml: lines.map(paragraph).join(''),
    bodyText: [...lines, '', `Stop emails about this report: ${stopUrl}`, '', `Testosaurus delivers reports for ${app}. ${SAFETY_SUFFIX}`].join('\n')
  };
}

function renderReply(app: string, message: Extract<ReporterMessage, { kind: 'reply' }>, stopUrl: string): RenderedMessage {
  const sender = message.senderName === null ? `The ${app} team` : singleLine(message.senderName, SENDER_NAME_MAX);
  const answer = `You can answer this email; your answer goes to ${message.replyTo}.`;
  const bodyHtml = `<p style="${PARAGRAPH}">${escapeHtml(message.body).replace(/\n/g, '<br>')}</p>${paragraph(`— ${sender}`)}${paragraph(answer)}`;
  return {
    subject: `${app} replied to your report`,
    heading: `${app} replied to your report`,
    bodyHtml,
    bodyText: [message.body, '', `— ${sender}`, '', answer, '', `Stop emails about this report: ${stopUrl}`, '', `Testosaurus delivers reports for ${app}. ${SAFETY_SUFFIX}`].join('\n')
  };
}

function render(app: string, contact: ReporterContactRow, message: ReporterMessage, stopUrl: string): RenderedMessage {
  if (message.kind === 'ack') return renderAck(app, contact, stopUrl);
  if (message.kind === 'fixed') return renderFixed(app, contact, stopUrl);
  return renderReply(app, message, stopUrl);
}

export async function sendToReporter(env: Env, contact: ReporterContactRow, appName: string, message: ReporterMessage, batchId: string): Promise<ReporterSendOutcome> {
  const secret = env.AUTH_SECRET;
  if (!secret) return 'blocked';
  if (!(await canEmailReporter(env.DB, contact.id))) return 'blocked';
  const app = reporterAppName(appName);
  const stopUrl = reporterStopUrl(env, await reporterStopToken(secret, contact.id));
  const rendered = render(app, contact, message, stopUrl);
  const branded = brandedEmail(env, {
    eyebrow: { text: 'report' },
    heading: escapeHtml(rendered.heading),
    textHeading: rendered.heading,
    bodyHtml: `${rendered.bodyHtml}<p style="${PARAGRAPH}"><a href="${stopUrl}" style="color:#586155;">Stop emails about this report</a></p>`,
    bodyText: rendered.bodyText,
    footerNote: escapeHtml(`Testosaurus delivers reports for ${app}. ${SAFETY_SUFFIX}`)
  });
  const delivered = await deliverEmail(env, {
    to: contact.email,
    from: { email: mailboxAddress(env, 'reports'), name: displayName(app) },
    subject: rendered.subject,
    text: branded.text,
    html: branded.html,
    ...(message.kind === 'reply' ? { replyTo: message.replyTo } : {}),
    headers: { 'List-Unsubscribe': `<${stopUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
  }, `reporter_${message.kind}`);
  await insertReporterMessage(env.DB, {
    batchId,
    contactId: contact.id,
    projectId: contact.project_id,
    kind: message.kind,
    body: message.kind === 'reply' ? message.body : null,
    sentByUserId: message.kind === 'reply' ? message.senderUserId : null,
    delivered,
    createdAt: new Date().toISOString()
  });
  return delivered ? 'sent' : 'failed';
}

type AckCapReason = 'recipient_cap' | 'app_cap';

async function takeAckAllowance(env: Env, contact: ReporterContactRow, appDailyLimit: number): Promise<AckCapReason | null> {
  const taken: Array<() => Promise<void>> = [];
  const release = async (): Promise<void> => {
    for (const refund of taken) await refund();
  };
  const now = new Date();
  if (!(await allowEmail(env.DB, 'reporter_ack_day', contact.email_hash, ACK_PER_RECIPIENT_DAY, 'day', now))) return 'recipient_cap';
  taken.push(() => refundEmail(env.DB, 'reporter_ack_day', contact.email_hash, 'day', now));
  if (!(await allowEmail(env.DB, 'reporter_ack_week', contact.email_hash, ACK_PER_RECIPIENT_WEEK, { minutes: WEEK_MINUTES }, now))) {
    await release();
    return 'recipient_cap';
  }
  taken.push(() => refundEmail(env.DB, 'reporter_ack_week', contact.email_hash, { minutes: WEEK_MINUTES }, now));
  if (!(await allowEmail(env.DB, 'reporter_ack_app', contact.project_id, appDailyLimit, 'day', now))) {
    await release();
    return 'app_cap';
  }
  return null;
}

async function acknowledgementDailyLimit(env: Env, ownerId: string): Promise<number> {
  const access = await resolveAccountAccess(env.DB, ownerId);
  return access.effectivePlan === 'free' ? ACK_PER_APP_DAY_FREE : ACK_PER_APP_DAY_PAID;
}

export async function sendAcknowledgement(env: Env, contactId: string): Promise<void> {
  const contact = await findReporterContact(env.DB, contactId);
  if (!contact || contact.ack_sent_at !== null || contact.ack_skipped !== null) return;
  const project = await findReporterProject(env.DB, contact.project_id);
  if (!project) return;
  if (!env.AUTH_SECRET || !(await canEmailReporter(env.DB, contact.id))) {
    await recordAckOutcome(env.DB, contact.id, { skipped: 'suppressed' });
    return;
  }
  let reason: AckCapReason | null;
  try {
    reason = await takeAckAllowance(env, contact, await acknowledgementDailyLimit(env, project.owner_id));
  } catch (error) {
    logError('reporter.ack_cap_unavailable', error, { contactId });
    await recordAckOutcome(env.DB, contact.id, { skipped: 'cap_unavailable' });
    return;
  }
  if (reason !== null) {
    logFailure('reporter.ack_skipped', { projectId: contact.project_id, reason });
    await recordAckOutcome(env.DB, contact.id, { skipped: reason });
    return;
  }
  const outcome = await sendToReporter(env, contact, project.name, { kind: 'ack' }, crypto.randomUUID());
  if (outcome === 'sent') await recordAckOutcome(env.DB, contact.id, { sentAt: new Date().toISOString() });
}

export function reporterMaskedEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return at < 1 ? '***' : `${email.slice(0, 1)}***@${email.slice(at + 1)}`;
}
