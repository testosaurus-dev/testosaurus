import { consoleFailureText } from './console-form';
import { shortDate } from './console-issue-model';
import { el } from './dom';
import { ApiError, AuthError } from './http';
import { fetchIssueReporters, sendReporterReply } from './reporters-api';
import type { IssueReporters, ReporterMessage } from './reporters-api';
import { button, tag } from './ui';

export interface IssueReportersOptions {
  issueId: string;
  signal: AbortSignal;
  onAuthError(): void;
  toast(message: string, tone?: 'done' | 'error'): unknown;
  onVisible?(visible: boolean): void;
}

export interface IssueReportersBlock {
  element: HTMLElement;
  destroy(): void;
}

export const REPLY_LIMIT = 5000;
const NOBODY_TITLE = 'Nobody on this issue asked to hear back.';

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

function messageLine(message: ReporterMessage): HTMLElement {
  const when = shortDate(message.sentAt);
  if (message.kind === 'reply') {
    return el('li', { class: 'cxs-rp-message', 'data-kind': 'reply' }, [
      el('p', { class: 'cxs-rp-message-head', text: `Reply from ${message.sentBy ?? 'your team'} · ${when}` }),
      el('p', { class: 'cxs-rp-message-body', text: message.body ?? '' })
    ]);
  }
  const text = message.kind === 'fixed' ? `Fixed email sent · ${when}` : `Confirmation sent · ${when}`;
  return el('li', { class: 'cxs-rp-message', 'data-kind': message.kind }, [el('p', { class: 'cxs-rp-message-head', text })]);
}

export function mountIssueReporters(options: IssueReportersOptions): IssueReportersBlock {
  const { issueId, signal } = options;
  const heading = el('h3', { class: 'ui-eyebrow cxs-rp-heading', id: `cxs-rp-heading-${issueId}`, text: 'Reporters' });
  const summary = el('p', { class: 'cxs-rp-summary' });
  const list = el('ul', { class: 'cxs-rp-list' });
  const reply = button({ label: 'Reply by email', variant: 'secondary', size: 'dense', id: 'cxs-rp-reply' });
  const actions = el('div', { class: 'cxs-rp-actions' }, [reply]);
  const composer = el('form', { class: 'cxs-rp-composer' });
  const timeline = el('ul', { class: 'cxs-rp-timeline', 'aria-label': 'Emails to reporters' });
  const element = el('section', { class: 'cxs-rp', 'aria-labelledby': heading.id }, [heading, summary, list, actions, composer, timeline]);
  element.hidden = true;
  composer.hidden = true;

  const textarea = el('textarea', { class: 'cxs-rp-input', id: `cxs-rp-body-${issueId}` });
  textarea.setAttribute('rows', '5');
  textarea.setAttribute('maxlength', String(REPLY_LIMIT));
  textarea.setAttribute('aria-describedby', `cxs-rp-help-${issueId} cxs-rp-count-${issueId}`);
  const label = el('label', { class: 'cxs-rp-label', text: 'Your reply' });
  label.setAttribute('for', textarea.id);
  const help = el('p', { class: 'cxs-rp-help', id: `cxs-rp-help-${issueId}` });
  const count = el('span', { class: 'cxs-rp-count', id: `cxs-rp-count-${issueId}` });
  const failure = el('p', { class: 'cxs-rp-error', role: 'alert' });
  failure.hidden = true;
  const send = button({ label: 'Send reply', variant: 'primary', size: 'dense', type: 'submit' });
  const cancel = button({ label: 'cancel', variant: 'ghost', size: 'dense' });
  composer.append(label, textarea, el('div', { class: 'cxs-rp-meta' }, [help, count]), failure, el('div', { class: 'cxs-rp-actions' }, [send, cancel]));

  let data: IssueReporters | null = null;
  let sending = false;
  let destroyed = false;

  const active = (): number => data?.reporters.filter((reporter) => reporter.status === 'active').length ?? 0;
  const syncCount = (): void => {
    count.textContent = `${textarea.value.length} / ${REPLY_LIMIT}`;
    send.disabled = sending || textarea.value.trim() === '';
  };
  const showFailure = (message: string | null): void => {
    failure.hidden = message === null;
    failure.textContent = message ?? '';
  };
  const closeComposer = (focusReply: boolean): void => {
    composer.hidden = true;
    reply.setAttribute('aria-expanded', 'false');
    if (focusReply) reply.focus();
  };

  const render = (next: IssueReporters): void => {
    data = next;
    const hasAny = next.reporters.length > 0 || next.messages.length > 0;
    element.hidden = !hasAny;
    options.onVisible?.(hasAny);
    if (!hasAny) return;
    const n = active();
    summary.textContent = `${n} asked to hear back`;
    list.replaceChildren(
      ...next.reporters.map((reporter) => {
        const row = el('li', { class: 'cxs-rp-row' }, [el('span', { class: 'cxs-rp-address', text: reporter.maskedEmail }), el('span', { class: 'cxs-rp-date', text: `reported ${shortDate(reporter.reportedAt)}` })]);
        if (reporter.status === 'stopped') row.append(tag('stopped', 'status'));
        if (reporter.fixedNoticeSentAt) row.append(el('span', { class: 'cxs-rp-date', text: `fixed email sent ${shortDate(reporter.fixedNoticeSentAt)}` }));
        return row;
      })
    );
    reply.disabled = n === 0;
    if (n === 0) {
      reply.title = NOBODY_TITLE;
      closeComposer(false);
    } else reply.removeAttribute('title');
    help.textContent = `Sends one email to each of the ${n} reporters. They can answer you at ${next.replyTo ?? 'your address'}.`;
    const ordered = [...next.messages].sort((a, b) => (a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0));
    timeline.replaceChildren(...ordered.map(messageLine));
    timeline.hidden = ordered.length === 0;
  };

  const load = async (): Promise<boolean> => {
    try {
      render(await fetchIssueReporters(issueId, signal));
      return true;
    } catch (error) {
      if (signal.aborted || destroyed) return false;
      if (error instanceof AuthError) options.onAuthError();
      return false;
    }
  };

  reply.setAttribute('aria-expanded', 'false');
  reply.addEventListener('click', () => {
    if (active() === 0) return;
    composer.hidden = false;
    reply.setAttribute('aria-expanded', 'true');
    showFailure(null);
    syncCount();
    textarea.focus();
  });
  cancel.addEventListener('click', () => {
    textarea.value = '';
    showFailure(null);
    closeComposer(true);
  });
  textarea.addEventListener('input', syncCount);
  composer.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || sending) return;
    event.stopPropagation();
    cancel.click();
  });
  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const body = textarea.value.trim();
    if (sending || body === '') return;
    sending = true;
    syncCount();
    showFailure(null);
    sendReporterReply(issueId, body).then(
      async (result) => {
        sending = false;
        if (destroyed) return;
        textarea.value = '';
        closeComposer(true);
        syncCount();
        options.toast(`Reply sent to ${plural(result.sent, 'reporter')}.`, 'done');
        await load();
      },
      (error: unknown) => {
        sending = false;
        if (destroyed) return;
        syncCount();
        if (error instanceof AuthError) {
          options.onAuthError();
          return;
        }
        showFailure(error instanceof ApiError && error.status < 500 ? error.message : consoleFailureText(error));
      }
    );
  });

  syncCount();
  void load();
  return {
    element,
    destroy: () => {
      destroyed = true;
    }
  };
}
