import { isNarrow } from './console-dom';
import { consoleFailureText } from './console-form';
import { SELECT_LIMIT, linkSection, providerName, reportRow } from './console-issue-grouping-parts';
import { STATUS_LABELS, issueTitle, plural } from './console-issue-model';
import { disclosure } from './console-kit';
import { openSheet } from './console-sheet';
import { el } from './dom';
import { splitFeedbackTags } from './feedback-tags';
import { ApiError, AuthError } from './http';
import { discardIssueLink, fetchIssue, fetchIssues, mergeIssue, reDistill, reconcileIssueLink, splitIssue } from './submissions-api';
import { button, field, setButtonLoading } from './ui';
import type { IssueDetailHost } from './console-issue-detail';
import type { SheetHandle } from './console-sheet';
import type { Issue, IssueDetail, IssueLink, IssueOccurrence, ListItem, Submission } from './submissions-api';

const CONFLICT_STATUS = 409;
const CONFLICT_PATTERN = /changed|merged|refresh/i;
const CONFLICT_TEXT = 'This issue changed. Refresh and retry.';
const SEARCH_PAGE = '20';

export interface GroupingSheetOptions {
  submission: Submission;
  host: IssueDetailHost;
  changed(): void;
}

function statusWords(target: IssueDetail): string {
  if (target.issue.status !== 'raised') return STATUS_LABELS[target.issue.status] ?? target.issue.status;
  const created = target.links.find((link) => link.state === 'created') ?? target.links[0];
  return created ? `sent to ${providerName(created.provider)}` : 'sent to tracker';
}

function failureText(error: unknown): string {
  if (error instanceof ApiError && error.status === CONFLICT_STATUS && CONFLICT_PATTERN.test(error.message)) return CONFLICT_TEXT;
  return consoleFailureText(error);
}

export function openGroupingSheet(options: GroupingSheetOptions): void {
  const { submission, host } = options;
  let issue: Issue = submission.issue!;
  let open = true;
  let handle: SheetHandle | null = null;
  let pending = false;
  let locked = false;
  let generation = 0;
  let cursor: string | null = null;
  let loaded: IssueOccurrence[] = [];
  let previewGeneration = 0;
  const selected = new Set<string>();

  const content = el('div', { class: 'cxe-grouping-content' });
  const status = el('p', { class: 'cxe-grouping-status', role: 'status' });
  const alertBox = el('div', { class: 'cxe-grouping-alert', role: 'alert' });
  const body = el('div', { class: 'cxe-grouping' }, [status, alertBox, content]);
  const selection = el('span', { class: 'cxe-grouping-selection', role: 'status' });
  const split = button({ label: 'move selected to a new issue', variant: 'secondary' });
  split.setAttribute('data-split-issue', '');
  split.hidden = true;
  const close = button({ label: 'close', variant: 'secondary', hint: 'esc', onClick: () => handle?.close() });
  const footer = el('div', { class: 'cxe-grouping-footer' }, [selection, el('div', { class: 'cxe-grouping-footer-actions' }, [split, close])]);
  content.append(el('p', { class: 'cxe-grouping-loading', text: 'Loading reports…' }));

  const current = (): boolean => open && body.isConnected;
  const controls = (): Array<HTMLButtonElement | HTMLInputElement> => [...content.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button,input'), split];

  const updateSelection = (): void => {
    const count = selected.size;
    split.disabled = pending || locked || count === 0 || count > SELECT_LIMIT || count >= issue.reportCount;
    if (issue.reportCount <= 1) selection.textContent = '';
    else if (count === 0) selection.textContent = `Select up to ${SELECT_LIMIT} reports that describe a different issue.`;
    else selection.textContent = `${count} selected${count >= issue.reportCount ? ' · Leave at least one report in this issue.' : ''}`;
  };

  let held: HTMLElement | null = null;

  const setPending = (value: boolean): void => {
    if (value && !pending) {
      const root = body.getRootNode() as ShadowRoot | Document;
      const active = root.activeElement;
      held = active instanceof HTMLElement && (content.contains(active) || footer.contains(active)) ? active : null;
    }
    pending = value;
    for (const control of controls()) control.disabled = value || locked;
    if (!value) {
      updateSelection();
      const root = body.getRootNode() as ShadowRoot | Document;
      if (held && held.isConnected && !held.hasAttribute('disabled') && root.activeElement !== held) held.focus();
      held = null;
    }
  };

  const showFailure = (error: unknown): void => {
    if (!current()) return;
    if (error instanceof AuthError) {
      host.onAuthError();
      return;
    }
    alertBox.dataset.tone = 'error';
    alertBox.replaceChildren(
      el('p', { text: failureText(error) }),
      button({ label: 'refresh', variant: 'secondary', size: 'dense', onClick: () => void reload() })
    );
  };

  const keepFocus = (heading: HTMLElement): void => {
    const root = body.getRootNode() as ShadowRoot | Document;
    const active = root.activeElement;
    if (active instanceof HTMLElement && (content.contains(active) || footer.contains(active))) return;
    heading.focus();
  };

  const retryAnalysis = (waiting: Set<string>, leader: string | null, note: HTMLElement): HTMLButtonElement => {
    const retry = button({ label: 'retry analysis', size: 'dense' });
    retry.setAttribute('data-retry-analysis', '');
    retry.addEventListener('click', async () => {
      if (pending || !current()) return;
      setPending(true);
      setButtonLoading(retry, true);
      note.textContent = '';
      const errors: string[] = [];
      try {
        for (const issueId of [...waiting]) {
          if (!current()) return;
          try {
            const detail = await fetchIssue(issueId);
            if (!current()) return;
            const result = await reDistill(detail.issue.representativeSubmissionId!, detail.issue.revision);
            if (result.queued === false) errors.push('The analysis was not queued. Try again.');
            else waiting.delete(issueId);
          } catch (error) {
            if (error instanceof AuthError) {
              host.onAuthError();
              return;
            }
            errors.push(consoleFailureText(error));
          }
        }
        options.changed();
        if (!current()) return;
        if (waiting.size > 0) note.textContent = `${plural(waiting.size, 'issue')} still ${waiting.size === 1 ? 'needs' : 'need'} analysis queued. ${[...new Set(errors)].join(' ')}`.trim();
        else finish(leader);
      } finally {
        setButtonLoading(retry, false);
        setPending(false);
      }
    });
    return retry;
  };

  const finish = (leader: string | null): void => {
    handle?.close();
    if (leader) host.go({ page: 'inbox', id: leader });
  };

  const afterChange = (changedIssue: Issue, unqueued: string[], toast: string): void => {
    options.changed();
    if (!current()) return;
    setPending(false);
    const waiting = new Set(unqueued);
    const leader = changedIssue.representativeSubmissionId;
    if (waiting.size === 0) {
      host.toast(toast, 'done');
      finish(leader);
      return;
    }
    locked = true;
    for (const control of controls()) control.disabled = true;
    const note = el('p', { class: 'cxe-grouping-note' });
    const view = button({ label: 'view updated issue', size: 'dense', onClick: () => finish(leader) });
    status.textContent = '';
    alertBox.dataset.tone = 'note';
    alertBox.replaceChildren(
      el('p', { text: 'Grouping saved, but the analysis refresh was not queued. Your reports are safe.' }),
      note,
      el('div', { class: 'cxe-grouping-actions' }, [retryAnalysis(waiting, leader, note), view])
    );
  };

  const merge = async (target: Issue, source: HTMLElement): Promise<void> => {
    if (pending || locked || !current()) return;
    setPending(true);
    setButtonLoading(source, true);
    alertBox.replaceChildren();
    try {
      const result = await mergeIssue(issue.id, target.id, issue.revision, target.revision);
      issue = result.issue;
      afterChange(result.issue, result.queued ? [] : [result.issue.id], 'merged the issues');
    } catch (error) {
      showFailure(error);
    } finally {
      setButtonLoading(source, false);
      setPending(false);
    }
  };

  const chooseTarget = async (targetId: string, preview: HTMLElement): Promise<void> => {
    const mine = ++previewGeneration;
    preview.replaceChildren(el('p', { class: 'cxe-grouping-note', text: 'Loading the issue to review…' }));
    try {
      const target = await fetchIssue(targetId);
      if (!current() || mine !== previewGeneration) return;
      if (target.issue.projectId !== issue.projectId || target.issue.id === issue.id) throw new Error('Choose another issue in this app.');
      const title = target.issue.distilled?.title ?? 'Issue awaiting analysis';
      const summary = target.issue.distilled?.summary ?? splitFeedbackTags(target.occurrences[0]?.raw ?? '').text.trim();
      const confirm = button({ label: 'merge into this issue', variant: 'secondary', onClick: () => void merge(target.issue, confirm) });
      confirm.setAttribute('data-merge-issue', '');
      preview.replaceChildren(
        el('p', { class: 'cxe-grouping-preview-title', text: title }),
        el('p', { class: 'cxe-grouping-preview-summary', text: summary === '' ? 'No summary yet.' : summary }),
        el('p', { class: 'cxe-grouping-note', text: `${plural(target.issue.reportCount, 'report')} · ${statusWords(target)}. All ${plural(issue.reportCount, 'report')} from this issue will move into it.` }),
        confirm
      );
    } catch (error) {
      if (mine !== previewGeneration) return;
      preview.replaceChildren();
      showFailure(error);
    }
  };

  const mergeSection = (): { details: HTMLDetailsElement; review(id: string): void } => {
    const preview = el('div', { class: 'cxe-grouping-preview', 'aria-live': 'polite' });
    const results = el('ul', { class: 'cxe-grouping-results' });
    const count = el('p', { class: 'cxe-grouping-note cxe-grouping-count', role: 'status' });
    const search = field({ id: 'cxe-grouping-search', label: 'search issues in this app', type: 'search', placeholder: 'words from the issue' });
    const choose = (item: ListItem, row: HTMLButtonElement): void => {
      for (const other of results.querySelectorAll<HTMLButtonElement>('.cxe-grouping-result')) other.setAttribute('aria-pressed', String(other === row));
      void chooseTarget(item.issue_id!, preview).then(() => preview.scrollIntoView({ block: 'nearest' }));
    };
    const find = button({ label: 'find issues', size: 'dense' });
    find.setAttribute('data-search-issues', '');
    const run = async (): Promise<void> => {
      if (pending) return;
      setPending(true);
      setButtonLoading(find, true);
      try {
        const answer = await fetchIssues({ project: issue.projectId, status: 'open', q: search.value().trim(), perPage: SEARCH_PAGE });
        if (!current()) return;
        const candidates = answer.items.filter((item) => item.issue_id && item.issue_id !== issue.id);
        previewGeneration += 1;
        preview.replaceChildren();
        results.replaceChildren(...candidates.map((item) => {
          const row = button({ label: `${issueTitle(item)} · ${plural(item.report_count ?? 1, 'report')}`, variant: 'ghost' });
          row.classList.add('cxe-grouping-result');
          row.setAttribute('aria-pressed', 'false');
          row.addEventListener('click', () => choose(item, row));
          const act = button({ label: 'merge into this', variant: 'secondary', size: 'dense', onClick: () => choose(item, row) });
          act.classList.add('cxe-grouping-merge-into');
          act.setAttribute('aria-label', `merge into this issue: ${issueTitle(item)}`);
          return el('li', {}, [row, act]);
        }));
        count.textContent = candidates.length === 0 ? 'No matching open issues.' : `${plural(candidates.length, 'open issue')} found.`;
      } catch (error) {
        showFailure(error);
      } finally {
        setButtonLoading(find, false);
        setPending(false);
      }
    };
    find.addEventListener('click', () => void run());
    search.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      find.click();
    });
    const details = disclosure({
      summary: 'merge with another issue',
      children: [
        el('p', { class: 'cxe-grouping-note', text: 'Review the other issue first. Merge when both describe the same underlying problem.' }),
        el('div', { class: 'cxe-grouping-search' }, [search.root, find]),
        count,
        results,
        preview
      ]
    });
    details.classList.add('cxe-grouping-merge');
    return {
      details,
      review: (id) => {
        details.open = true;
        void chooseTarget(id, preview);
      }
    };
  };

  const toggle = (id: string, checked: boolean): boolean => {
    if (checked && selected.size >= SELECT_LIMIT) {
      status.textContent = `Select up to ${SELECT_LIMIT} reports at a time.`;
      return false;
    }
    if (checked) selected.add(id);
    else selected.delete(id);
    status.textContent = '';
    updateSelection();
    return true;
  };

  const rowOf = (report: IssueOccurrence): HTMLElement => reportRow({
    report,
    viewing: report.id === submission.id,
    leader: report.id === issue.representativeSubmissionId,
    checked: selected.has(report.id),
    disabled: pending || locked,
    onToggle: (checked) => toggle(report.id, checked),
    onInspect: () => {
      if (pending) return;
      finish(report.id);
    }
  }).item;

  const reportsSection = (): HTMLElement => {
    const list = el('ul', { class: 'cxe-grouping-reports' }, loaded.map(rowOf));
    const more = el('div', { class: 'cxe-reports-more' });
    const paint = (): void => {
      more.replaceChildren();
      if (cursor === null) return;
      const load = button({ label: 'load more reports', variant: 'secondary', size: 'dense' });
      load.setAttribute('data-load-reports', '');
      load.addEventListener('click', async () => {
        if (pending || cursor === null) return;
        const revision = issue.revision;
        setPending(true);
        setButtonLoading(load, true);
        try {
          const page = await fetchIssue(issue.id, cursor);
          if (!current()) return;
          if (page.issue.revision !== revision) throw new ApiError(CONFLICT_STATUS, null, CONFLICT_TEXT);
          const known = new Set(loaded.map((report) => report.id));
          const added = page.occurrences.filter((report) => !known.has(report.id));
          loaded = [...loaded, ...added];
          list.append(...added.map(rowOf));
          cursor = page.nextCursor;
          paint();
        } catch (error) {
          showFailure(error);
        } finally {
          setButtonLoading(load, false);
          setPending(false);
        }
      });
      more.append(load);
    };
    paint();
    return el('section', { class: 'cxe-grouping-section', 'aria-label': 'reports in this issue' }, [
      el('p', { class: 'ui-eyebrow', text: `reports in this issue · ${issue.reportCount}` }),
      list,
      more
    ]);
  };

  const linkActions = {
    reconcile: (link: IssueLink, url: string): void => {
      void settleLink(() => reconcileIssueLink(issue.id, link.provider, link.destination, url));
    },
    discard: (link: IssueLink): void => {
      void settleLink(() => discardIssueLink(issue.id, link.provider, link.destination));
    }
  };

  async function settleLink(task: () => Promise<unknown>): Promise<void> {
    if (pending || locked) return;
    setPending(true);
    alertBox.replaceChildren();
    try {
      await task();
      options.changed();
      await reload();
    } catch (error) {
      showFailure(error);
    } finally {
      setPending(false);
    }
  }

  const render = (detail: IssueDetail): void => {
    issue = detail.issue;
    cursor = detail.nextCursor;
    loaded = [...detail.occurrences];
    selected.clear();
    const heading = el('h3', { class: 'cxe-grouping-heading', text: `${plural(issue.reportCount, 'report')} · one issue` });
    heading.setAttribute('tabindex', '-1');
    const merging = mergeSection();
    const parts: HTMLElement[] = [
      heading,
      el('p', { class: 'cxe-grouping-note', text: 'The AI summary and workflow are shared. Every report keeps its own text, screenshot, replay and context.' })
    ];
    if (submission.possibleIssueId) {
      const possible = submission.possibleIssueId;
      parts.push(el('div', { class: 'cxe-grouping-possible' }, [
        el('p', { class: 'cxe-grouping-note', text: 'Possible match. It was kept separate because the match was uncertain.' }),
        button({ label: 'review possible match', size: 'dense', onClick: () => merging.review(possible) })
      ]));
    }
    const links = linkSection(detail.links, linkActions);
    if (links) parts.push(links);
    if (issue.reportCount > 1) parts.push(reportsSection());
    parts.push(merging.details);
    content.replaceChildren(...parts);
    split.hidden = issue.reportCount <= 1;
    split.disabled = true;
    updateSelection();
    keepFocus(heading);
  };

  async function reload(): Promise<void> {
    const mine = ++generation;
    try {
      const detail = await fetchIssue(issue.id);
      if (!current() || mine !== generation) return;
      alertBox.replaceChildren();
      locked = false;
      render(detail);
    } catch (error) {
      if (mine !== generation) return;
      content.querySelector('.cxe-grouping-loading')?.remove();
      showFailure(error);
    }
  }

  split.addEventListener('click', async () => {
    if (pending || locked || selected.size === 0 || selected.size > SELECT_LIMIT || selected.size >= issue.reportCount) return;
    const ids = [...selected];
    setPending(true);
    setButtonLoading(split, true);
    alertBox.replaceChildren();
    try {
      const result = await splitIssue(issue.id, ids, issue.revision);
      issue = result.created;
      afterChange(result.created, [...(result.sourceQueued ? [] : [result.source.id]), ...(result.createdQueued ? [] : [result.created.id])], `moved ${ids.length === 1 ? 'the report' : 'the reports'} to a new issue`);
    } catch (error) {
      showFailure(error);
    } finally {
      setButtonLoading(split, false);
      setPending(false);
    }
  });

  handle = openSheet({
    eyebrow: 'issue grouping',
    title: 'merge or split',
    body: [body],
    footer: [footer],
    size: 'wide',
    variant: isNarrow() ? 'bottom' : 'dialog',
    onClose: () => {
      open = false;
    }
  });
  handle.panel.classList.add('cxe-sheet', 'cxe-grouping-sheet');
  updateSelection();
  void reload();
}
