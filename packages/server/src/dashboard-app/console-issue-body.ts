import { richText } from './console-kit';
import type { IssueLoad } from './console-issue-data';
import { pathOf, plural, severityOf, shortDate, trackerOf } from './console-issue-model';
import { el } from './dom';
import type { Submission } from './submissions-api';
import { button, notice, sevMeter, tag } from './ui';

export interface TrackerStatus {
  destination: string;
  number: string | null;
  href: string | null;
}

export interface SummaryContext {
  load: IssueLoad;
  isMember: boolean;
  openBilling(): void;
  openAiSettings(): void;
  reanalyse(source: HTMLElement): void;
  live: boolean;
}

interface NoticeSpec {
  message: string;
  action?: { label: string; id: string; run: (source: HTMLElement) => void };
}

const RUNNING_TEXT = 'AI analysis is running. This report updates when it finishes.';
const OUTDATED_TEXT = 'A report was removed after this summary was written, so it may not match the remaining reports.';
const REASON_LIMIT = 160;

export function awaitingAnalysis(submission: Submission): boolean {
  const state = submission.distill_state ?? submission.issue?.distillState;
  return state === 'pending' || state === 'processing';
}

export function trackerStatus(load: IssueLoad): TrackerStatus {
  const ref = load.submission.raised_ref ?? load.detail?.links.find((link) => link.url)?.url ?? null;
  const link = trackerOf(ref);
  if (!link || link.destination === 'tracker') return { destination: 'tracker', number: null, href: link?.href ?? null };
  return { destination: link.destination, number: link.label.slice(link.destination.length).trim() || null, href: link.href };
}

export function metaLine(load: IssueLoad): HTMLElement {
  const { submission } = load;
  const issue = submission.issue;
  const distilled = submission.distilled;
  const line = el('div', { class: 'cxs-meta' });
  const level = severityOf(distilled?.severity);
  if (level) {
    const meter = sevMeter(level);
    if (level === 'critical') meter.classList.add('cxs-chip');
    line.append(meter);
  }
  if (distilled?.category) line.append(tag(distilled.category));
  if (issue) line.append(el('span', { class: 'cxs-count', text: plural(issue.reportCount, 'report') }));
  const path = pathOf(submission.context?.url);
  if (path) line.append(el('span', { class: 'cxs-path', text: path }));
  line.append(el('span', { class: 'cxs-dates', text: issue ? `first seen ${shortDate(issue.createdAt)} · last report ${shortDate(issue.lastSeenAt)}` : `received ${shortDate(submission.created_at)}` }));
  return line;
}

function failedText(error: string | null): string {
  const reason = (error ?? '').replace(/^\[[^\]]*\]\s*/, '').trim().replace(/[.!?]+$/, '');
  if (reason === '') return 'AI analysis failed.';
  return `AI analysis failed: ${reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT).trimEnd()}…` : reason}.`;
}

function skippedNotice(error: string | null, context: SummaryContext): NoticeSpec {
  if (error === 'ai_credit_exhausted' || error === 'ai_report_cap') {
    return {
      message: error === 'ai_report_cap'
        ? "This month's AI-sorted reports are used, so this report waits unsorted. It is sorted automatically from the 1st of next month (UTC)."
        : "This workspace reached this month's AI sorting limit, so this report waits unsorted. It is sorted automatically after the monthly reset.",
      action: { label: 'open billing & usage', id: 'open-billing', run: context.openBilling }
    };
  }
  if (error === 'ai_daily_cap') return { message: 'This workspace reached its daily AI analysis limit. Analysis resumes after 00:00 UTC.' };
  if (error === 'ai_disabled') {
    if (context.isMember) return { message: 'AI analysis is off for this app. The workspace owner can turn it on.' };
    return {
      message: 'AI analysis is off for this app. Turn it on in AI analysis, then re-analyse.',
      action: { label: 'open ai analysis', id: 'open-ai', run: context.openAiSettings }
    };
  }
  if (error === 'ai_gateway_missing') return { message: 'AI analysis is not available on this server right now. The report and its evidence are here.' };
  return { message: 'AI analysis was skipped for this report. Re-analyse to request it.' };
}

function noticeFor(context: SummaryContext): NoticeSpec | null {
  const { submission } = context.load;
  const issue = submission.issue;
  const state = submission.distill_state ?? issue?.distillState ?? null;
  const error = submission.distill_error ?? issue?.distillError ?? null;
  const reanalyse = { label: 're-analyse', id: 'reanalyse', run: context.reanalyse };
  if (state === 'pending' || state === 'processing') return submission.distilled ? null : { message: RUNNING_TEXT };
  if (state === 'failed') return { message: failedText(error), action: reanalyse };
  if (state === 'skipped') return skippedNotice(error, context);
  if (submission.distilled && issue?.analysisOutdated) return { message: OUTDATED_TEXT, action: reanalyse };
  return null;
}

function noticeNode(spec: NoticeSpec, live: boolean): HTMLElement {
  const action = spec.action;
  const control = action ? button({ label: action.label, variant: 'secondary', size: 'dense' }) : undefined;
  if (control && action) {
    control.dataset.action = action.id;
    control.addEventListener('click', () => action.run(control));
  }
  return notice({ message: spec.message, action: control, live });
}

export function summarySection(context: SummaryContext): HTMLElement | null {
  const { submission } = context.load;
  const distilled = submission.distilled;
  const section = el('section', { class: 'cxs-summary' });
  if (distilled) {
    const count = submission.issue?.reportCount ?? 1;
    const head = el('div', { class: 'cxs-eyebrow-row' }, [el('p', { class: 'ui-eyebrow', text: `ai summary · from ${plural(count, 'report')}` })]);
    if (awaitingAnalysis(submission)) head.append(el('span', { class: 'cxs-analysing', text: 'analysing…' }));
    const prose = el('div', { class: 'cxs-prose' });
    prose.append(richText(distilled.summary));
    section.append(head, prose);
  }
  const spec = noticeFor(context);
  if (spec) section.append(noticeNode(spec, context.live));
  return section.childElementCount > 0 ? section : null;
}

export function analysisSection(load: IssueLoad): HTMLElement | null {
  const distilled = load.submission.distilled;
  if (!distilled) return null;
  const columns: HTMLElement[] = [];
  const steps = distilled.steps ?? [];
  if (steps.length > 0) {
    const list = el('ol', { class: 'cxs-list' });
    for (const step of steps) {
      const item = el('li');
      item.append(richText(step));
      list.append(item);
    }
    columns.push(el('section', { class: 'cxs-steps' }, [el('p', { class: 'ui-eyebrow', text: 'steps to reproduce' }), list]));
  }
  const cause = distilled.suggested_cause?.trim() ?? '';
  if (cause !== '' && cause.toLowerCase() !== 'none') {
    const prose = el('div', { class: 'cxs-prose' });
    prose.append(richText(cause));
    columns.push(el('section', { class: 'cxs-cause' }, [el('p', { class: 'ui-eyebrow', text: 'suggested cause' }), prose]));
  }
  if (columns.length === 0) return null;
  return el('div', { class: 'cxs-analysis' }, columns);
}
