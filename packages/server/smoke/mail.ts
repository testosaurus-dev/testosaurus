import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAIL_TIMEOUT_MS } from './timeouts';

export const SMOKE_SERVER_LOG = join(dirname(fileURLToPath(import.meta.url)), '..', '.wrangler', 'smoke-server.log');

const SMOKE_ORIGIN = 'http://127.0.0.1:8787';

const CAPTURE_MARKER = 'send_email binding called with MessageBuilder:';
const RESTART_MARKER = '[smoke-server] wrangler dev exited';
const ANSI_COLOR = /\u001b\[[0-9;]*m/g;
const HEADER_LINE = /^(From|To|Cc|Bcc|Subject): ?(.*)$/;
const FILE_LINE = /^(Text|HTML): (.+)$/;
const POLL_INTERVAL_MS = 100;
const SUMMARY_LIMIT = 8;

export interface CapturedMail {
  to: string[];
  subject: string;
  text: string;
  html: string;
  links: string[];
  receivedAt: number;
}

interface MailQuery {
  to: string;
  after: number;
  subject?: string | RegExp;
  timeoutMs?: number;
}

interface LoggedMessage {
  to: string[];
  subject: string;
  textPath: string | null;
  htmlPath: string | null;
}

function addressesIn(header: string): string[] {
  return header
    .split(',')
    .map((part) => /<([^>]+)>\s*$/.exec(part)?.[1] ?? part)
    .map((address) => address.trim().toLowerCase())
    .filter((address) => address !== '');
}

function loggedMessages(log: string): LoggedMessage[] {
  const lines = log.replace(ANSI_COLOR, '').split(/\r?\n/);
  const messages: LoggedMessage[] = [];
  for (let index = 0; index < lines.length; index++) {
    if (!lines[index].includes(CAPTURE_MARKER)) continue;
    const headers = new Map<string, string>();
    const files = new Map<string, string>();
    let cursor = index + 1;
    for (; cursor < lines.length; cursor++) {
      const header = HEADER_LINE.exec(lines[cursor]);
      if (!header) break;
      headers.set(header[1], header[2]);
    }
    if (lines[cursor] === '') cursor++;
    for (; cursor < lines.length; cursor++) {
      const file = FILE_LINE.exec(lines[cursor]);
      if (!file) break;
      files.set(file[1], file[2].trim());
    }
    if (!headers.has('To') || !headers.has('Subject')) continue;
    messages.push({
      to: addressesIn(headers.get('To') ?? ''),
      subject: headers.get('Subject') ?? '',
      textPath: files.get('Text') ?? null,
      htmlPath: files.get('HTML') ?? null
    });
    index = cursor - 1;
  }
  return messages;
}

function linksIn(text: string, html: string): string[] {
  const fromText = text.match(/https?:\/\/[^\s<>"']+/g) ?? [];
  const fromHtml = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((match) => match[1].replace(/&amp;/g, '&'));
  const trimmed = [...fromText, ...fromHtml].map((link) => link.replace(/[.,;:)\]]+$/, ''));
  return [...new Set(trimmed)];
}

interface CapturedFile {
  content: string;
  modifiedAt: number;
}

function readCapturedFile(path: string | null): CapturedFile | null {
  if (!path) return null;
  try {
    const stats = statSync(path);
    return stats.isFile() ? { content: readFileSync(path, 'utf8'), modifiedAt: stats.mtimeMs } : null;
  } catch {
    return null;
  }
}

function readCaptured(message: LoggedMessage): CapturedMail | null {
  const text = readCapturedFile(message.textPath);
  const html = readCapturedFile(message.htmlPath);
  const primary = text ?? html;
  if (!primary) return null;
  return {
    to: message.to,
    subject: message.subject,
    text: text?.content ?? '',
    html: html?.content ?? '',
    links: linksIn(text?.content ?? '', html?.content ?? ''),
    receivedAt: primary.modifiedAt
  };
}

function readLog(): string {
  if (!existsSync(SMOKE_SERVER_LOG)) {
    throw new Error(
      `No smoke server log at ${SMOKE_SERVER_LOG}. The captured mails are only listed in the output of the smoke server that npm run smoke:local starts; ` +
        'stop any server already running on port 8787, or start yours with its output teed into that file.'
    );
  }
  return readFileSync(SMOKE_SERVER_LOG, 'utf8');
}

function subjectMatches(subject: string, wanted: MailQuery['subject']): boolean {
  if (wanted === undefined) return true;
  return typeof wanted === 'string' ? subject === wanted : wanted.test(subject);
}

function findNewest(query: MailQuery): { found: CapturedMail | null; seen: LoggedMessage[]; restarted: boolean } {
  const recipient = query.to.trim().toLowerCase();
  const log = readLog();
  const seen = loggedMessages(log);
  const candidates = seen
    .filter((message) => message.to.includes(recipient) && subjectMatches(message.subject, query.subject))
    .map(readCaptured)
    .filter((mail): mail is CapturedMail => mail !== null && mail.receivedAt >= query.after)
    .sort((a, b) => b.receivedAt - a.receivedAt);
  return { found: candidates[0] ?? null, seen, restarted: log.includes(RESTART_MARKER) };
}

function describeQuery(query: MailQuery): string {
  const subject = query.subject === undefined ? '' : ` with subject ${query.subject instanceof RegExp ? query.subject.toString() : JSON.stringify(query.subject)}`;
  return `an email to ${query.to}${subject} after ${new Date(query.after).toISOString()}`;
}

function timeoutMessage(query: MailQuery, timeoutMs: number, seen: LoggedMessage[], restarted: boolean): string {
  const recent = seen.slice(-SUMMARY_LIMIT).map((message) => `  to ${message.to.join(', ')}: ${message.subject}`);
  const listing = seen.length === 0
    ? 'The smoke server has not captured any email yet.'
    : `The smoke server captured ${seen.length} email(s) in total, the latest being:\n${recent.join('\n')}`;
  const restartNote = restarted ? `\nThe smoke server restarted during this run (see "${RESTART_MARKER}" in its log), so the mail may have been lost with the old process; rerun the suite.` : '';
  return `Timed out after ${timeoutMs} ms waiting for ${describeQuery(query)}. ${listing}${restartNote}\nServer log: ${SMOKE_SERVER_LOG} (it only holds the output of the server that the smoke run started itself)`;
}

export async function waitForMail(query: MailQuery): Promise<CapturedMail> {
  const timeoutMs = query.timeoutMs ?? MAIL_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { found, seen, restarted } = findNewest(query);
    if (found) return found;
    if (Date.now() >= deadline) throw new Error(timeoutMessage(query, timeoutMs, seen, restarted));
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

export function linkMatching(mail: CapturedMail, pattern: RegExp): string {
  const link = mail.links.find((candidate) => pattern.test(candidate));
  if (!link) {
    throw new Error(`The email "${mail.subject}" to ${mail.to.join(', ')} has no link matching ${pattern}. Links in it: ${mail.links.join(' | ') || 'none'}`);
  }
  if (new URL(link).origin !== SMOKE_ORIGIN) {
    throw new Error(`Refusing to follow ${link}: the smoke suite only opens links on ${SMOKE_ORIGIN}`);
  }
  return link;
}
