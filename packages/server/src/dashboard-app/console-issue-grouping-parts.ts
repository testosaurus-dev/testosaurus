import { receivedAt } from './console-issue-evidence-facts';
import { pathOf } from './console-issue-model';
import { el } from './dom';
import { splitFeedbackTags } from './feedback-tags';
import { button, field, tag } from './ui';
import type { IssueLink, IssueLinkProvider, IssueOccurrence } from './submissions-api';

export const SELECT_LIMIT = 100;

const PROVIDER_NAMES: Readonly<Record<IssueLinkProvider, string>> = { github: 'GitHub', linear: 'Linear' };
const UNCONFIRMED = new Set(['creating', 'uncertain']);
const STARTED_REASONS = new Set(['no confident match to an open issue', 'closed by the owner before it was grouped']);
const DISCARDED_ERROR = 'Marked as not created by the owner';
const URL_PROBLEM = 'Enter the full HTTPS URL of the existing issue.';

export interface ReportRowOptions {
  report: IssueOccurrence;
  viewing: boolean;
  leader: boolean;
  checked: boolean;
  disabled: boolean;
  onToggle(checked: boolean): boolean;
  onInspect(): void;
}

export interface ReportRow {
  item: HTMLElement;
  checkbox: HTMLInputElement;
}

export interface LinkActions {
  reconcile(link: IssueLink, url: string): void;
  discard(link: IssueLink): void;
}

export function providerName(provider: IssueLinkProvider): string {
  return PROVIDER_NAMES[provider];
}

function webLink(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function metaOf(options: ReportRowOptions): string {
  const { report } = options;
  const when = receivedAt(report.createdAt);
  return [
    when ? `received ${when}` : '',
    options.viewing ? 'viewing this report' : '',
    report.context.screenshotRef ? 'screenshot' : '',
    report.context.replayRef ? 'replay' : '',
    report.groupingLocked ? 'grouping locked by you' : ''
  ].filter(Boolean).join(' · ');
}

export function reportRow(options: ReportRowOptions): ReportRow {
  const { report } = options;
  const parsed = splitFeedbackTags(report.raw);
  const text = parsed.text.trim();
  const checkbox = el('input', { type: 'checkbox', class: 'cxe-grouping-check', 'data-select-report': report.id });
  checkbox.setAttribute('aria-label', `select report: ${text === '' ? 'no written feedback' : text.slice(0, 80)}`);
  checkbox.checked = options.checked;
  checkbox.disabled = options.disabled;
  checkbox.addEventListener('change', () => {
    if (!options.onToggle(checkbox.checked)) checkbox.checked = false;
  });
  const content = el('div', { class: 'cxe-grouping-report-body' }, [
    el('p', { class: text === '' ? 'cxe-report-text cxe-report-text-empty' : 'cxe-report-text', text: text === '' ? 'No written feedback.' : text })
  ]);
  if (parsed.tags.length > 0) content.append(el('div', { class: 'cxe-report-tags' }, parsed.tags.map((label) => tag(label, 'tag'))));
  const meta = metaOf(options);
  if (meta) content.append(el('p', { class: 'cxe-report-meta', text: meta }));
  content.append(el('p', { class: 'cxe-report-meta cxe-grouping-path', text: pathOf(report.context.url) ?? 'no page captured' }));
  if (!options.leader && report.groupingReason && !STARTED_REASONS.has(report.groupingReason.trim().toLowerCase())) content.append(el('p', { class: 'cxe-grouping-reason', text: `Grouped because: ${report.groupingReason}` }));
  const actions = el('div', { class: 'cxe-report-actions' }, [button({ label: 'inspect report', variant: 'link', size: 'dense', onClick: () => options.onInspect() })]);
  const tracker = webLink(report.raisedRef);
  if (tracker) {
    const link = el('a', { class: 'cxs-link', href: tracker, target: '_blank', rel: 'noopener noreferrer' });
    link.append('original tracker link ↗');
    actions.append(link);
  }
  content.append(actions);
  const select = el('label', { class: 'cxe-grouping-select' }, [checkbox]);
  return { item: el('li', { class: 'cxe-grouping-report', 'data-report': report.id }, [select, content]), checkbox };
}

function createdRow(link: IssueLink): HTMLElement {
  const row = el('div', { class: 'cxe-grouping-link', 'data-state': link.state }, [
    el('p', { class: 'cxe-grouping-link-name', text: `${providerName(link.provider)} · ${link.destination}` })
  ]);
  const url = webLink(link.url);
  const line = el('p', { class: 'cxe-grouping-note' });
  line.append(`Sent to ${providerName(link.provider)}. `);
  if (url) {
    const open = el('a', { class: 'cxs-link', href: url, target: '_blank', rel: 'noopener noreferrer' });
    open.append('open issue ↗');
    line.append(open);
  }
  row.append(line);
  return row;
}

function failedRow(link: IssueLink): HTMLElement {
  const discarded = link.error === DISCARDED_ERROR;
  const row = el('div', { class: 'cxe-grouping-link', 'data-state': link.state }, [
    el('p', { class: 'cxe-grouping-link-name', text: `${providerName(link.provider)} · ${link.destination}` }),
    el('p', { class: 'cxe-grouping-note', text: discarded ? `Not sent to ${providerName(link.provider)}. You can send it again.` : `Sending to ${providerName(link.provider)} failed. You can send it again.` })
  ]);
  if (link.error && !discarded) row.append(el('p', { class: 'cxe-grouping-note', text: link.error }));
  return row;
}

function unconfirmedRow(link: IssueLink, index: number, actions: LinkActions): HTMLElement {
  const name = providerName(link.provider);
  const row = el('div', { class: 'cxe-grouping-link', 'data-state': link.state }, [
    el('p', { class: 'cxe-grouping-link-name', text: `${name} · ${link.destination}` }),
    el('p', { class: 'cxe-grouping-note', text: `Not confirmed. Check ${name} and link the existing issue to avoid a duplicate, or mark it as not created if nothing was made.` })
  ]);
  if (link.error) row.append(el('p', { class: 'cxe-grouping-note', text: link.error }));
  const existing = field({ id: `cxe-link-url-${index}`, label: `existing ${name} issue URL`, type: 'url', placeholder: 'https://…' });
  existing.input.setAttribute('data-reconcile-url', '');
  const verify = button({
    label: 'verify and link',
    size: 'dense',
    onClick: () => {
      const value = existing.value().trim();
      try {
        if (new URL(value).protocol !== 'https:') throw new Error();
      } catch {
        existing.setError(URL_PROBLEM);
        existing.input.focus();
        return;
      }
      existing.setError(null);
      actions.reconcile(link, value);
    }
  });
  verify.setAttribute('data-reconcile-link', '');
  const discard = button({ label: 'mark as not created', size: 'dense', onClick: () => actions.discard(link) });
  discard.setAttribute('data-discard-link', '');
  row.append(existing.root, el('div', { class: 'cxe-grouping-actions' }, [verify, discard]));
  return row;
}

export function linkSection(links: IssueLink[], actions: LinkActions): HTMLElement | null {
  if (links.length === 0) return null;
  const rows = links.map((link, index) => {
    if (link.state === 'created') return createdRow(link);
    if (UNCONFIRMED.has(link.state)) return unconfirmedRow(link, index, actions);
    return failedRow(link);
  });
  return el('section', { class: 'cxe-grouping-section cxe-grouping-links', 'aria-label': 'linked trackers' }, [
    el('p', { class: 'ui-eyebrow', text: 'linked trackers' }),
    ...rows
  ]);
}
