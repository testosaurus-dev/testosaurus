import { browserName, receivedAt, viewportText } from './console-issue-evidence-facts';
import { pathOf } from './console-issue-model';
import { el } from './dom';
import { splitFeedbackTags } from './feedback-tags';
import { AuthError } from './http';
import { fetchIssue } from './submissions-api';
import { button, setButtonLoading, tag } from './ui';
import type { IssueReports, ReportsOptions } from './console-issue-parts';
import type { IssueDetail, IssueOccurrence } from './submissions-api';

function metaOf(report: IssueOccurrence): string {
  const parts: string[] = [];
  const when = receivedAt(report.createdAt);
  if (when) parts.push(`received ${when}`);
  const path = pathOf(report.context.url);
  if (path) parts.push(path);
  const browser = browserName(report.context.userAgent);
  if (browser) parts.push(browser);
  const viewport = viewportText(report.context);
  if (viewport) parts.push(viewport);
  return parts.join(' · ');
}

export function mountReports(options: ReportsOptions): IssueReports {
  const { signal } = options;
  let detail = options.detail;
  let loaded: IssueOccurrence[] = [...detail.occurrences];
  let cursor: string | null = detail.nextCursor;
  let generation = 0;
  let loading = false;

  const eyebrow = el('p', { class: 'ui-eyebrow' });
  const head = el('div', { class: 'cxe-reports-head' }, [eyebrow, el('span', { class: 'cxe-reports-sort', text: 'newest first' })]);
  const list = el('ul', { class: 'cxe-report-list' });
  const footer = el('div', { class: 'cxe-reports-more' });
  const element = el('section', { class: 'cxe-reports', 'aria-label': 'reports in this issue' }, [head, list, footer]);

  const focusCaption = (): void => {
    const scope = element.getRootNode() as ParentNode;
    const caption = scope.querySelector<HTMLElement>('.cxe-evidence-caption');
    caption?.focus();
  };

  const renderReport = (report: IssueOccurrence): HTMLElement => {
    const parsed = splitFeedbackTags(report.raw);
    const text = parsed.text.trim();
    const item = el('li', { class: 'cxe-report' });
    const body = el('p', { class: text === '' ? 'cxe-report-text cxe-report-text-empty' : 'cxe-report-text', text: text === '' ? 'No written feedback.' : text });
    item.append(body);
    if (parsed.tags.length > 0) item.append(el('div', { class: 'cxe-report-tags' }, parsed.tags.map((label) => tag(label, 'tag'))));
    const meta = metaOf(report);
    if (meta) item.append(el('p', { class: 'cxe-report-meta', text: meta }));
    if (report.groupingReason && report.id !== detail.issue.representativeSubmissionId) item.append(el('p', { class: 'cxe-report-reason', text: `grouped because: ${report.groupingReason}` }));
    const when = receivedAt(report.createdAt);
    const show = button({
      label: 'show its evidence',
      variant: 'link',
      size: 'dense',
      ariaLabel: when ? `show its evidence for the report received ${when}` : 'show its evidence',
      onClick: () => {
        options.onShowEvidence(report.id);
        focusCaption();
      }
    });
    item.append(el('div', { class: 'cxe-report-actions' }, [show]));
    return item;
  };

  const renderFooter = (failed: boolean): void => {
    footer.replaceChildren();
    if (failed) {
      const alert = el('p', { class: 'cxe-reports-failure', text: "Couldn't load more reports." });
      alert.setAttribute('role', 'alert');
      alert.append(' ', button({ label: 'retry', variant: 'link', size: 'dense', onClick: () => void loadMore() }));
      footer.append(alert);
      return;
    }
    if (cursor === null) return;
    footer.append(button({ label: 'load more reports', variant: 'secondary', size: 'dense', onClick: () => void loadMore() }));
  };

  const render = (): void => {
    eyebrow.textContent = `reports in this issue · ${detail.issue.reportCount}`;
    list.replaceChildren(...loaded.map(renderReport));
    renderFooter(false);
  };

  async function loadMore(): Promise<void> {
    if (loading || cursor === null || signal.aborted) return;
    loading = true;
    const mine = generation;
    const trigger = footer.querySelector<HTMLButtonElement>('button');
    if (trigger) setButtonLoading(trigger, true);
    try {
      const page = await fetchIssue(detail.issue.id, cursor);
      if (signal.aborted || mine !== generation) return;
      const known = new Set(loaded.map((report) => report.id));
      const added = page.occurrences.filter((report) => !known.has(report.id));
      loaded = [...loaded, ...added];
      cursor = page.nextCursor;
      list.append(...added.map(renderReport));
      renderFooter(false);
    } catch (error) {
      if (signal.aborted || mine !== generation) return;
      if (error instanceof AuthError) {
        if (trigger) setButtonLoading(trigger, false);
        options.onAuthError();
        return;
      }
      renderFooter(true);
    } finally {
      if (mine === generation) loading = false;
    }
  }

  render();

  return {
    element,
    update: (next: IssueDetail) => {
      if (signal.aborted) return;
      generation += 1;
      loading = false;
      detail = next;
      loaded = [...next.occurrences];
      cursor = next.nextCursor;
      render();
    }
  };
}
