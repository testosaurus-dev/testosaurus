import { isNarrow } from './console-dom';
import { consoleFailureText, guardedForm } from './console-form';
import { reportFailure } from './console-issue-actions';
import { openGroupingSheet } from './console-issue-grouping';
import { utcDay } from './console-issue-model';
import { httpsUrl } from './console-issue-state';
import { readPromptStyle, writePromptStyle } from './console-issue-more-style';
import { openSheet } from './console-sheet';
import { el } from './dom';
import { ApiError, AuthError } from './http';
import { openModal } from './modal';
import type { ModalHandle } from './modal';
import { getProjectsCache, getViewGen } from './state';
import { deleteSubmission, reDistill, setSubmissionStatus } from './submissions-api';
import { button, field } from './ui';
import { seams } from './lazy-seams';
import { StaleChunkError, loadChunk, reloadThroughGuard } from './load-chunk';
import type { ActionItem } from './console-menu';
import type { IssueActions, IssueChangeKind, IssueDetailHost } from './console-issue-detail';
import type { MoreMenuState } from './console-issue-parts';
import type { SheetHandle } from './console-sheet';
import type { Submission } from './submissions-api';

const CONFLICT_STATUS = 409;
const SHEET_CLASS = 'cxe-sheet';
const LINK_URL_ERROR = 'Enter an http or https address.';
const reanalysing = new Set<string>();
let fixLoading: { signal: AbortSignal; gen: number } | null = null;

function revisionOf(state: MoreMenuState): number | undefined {
  return state.ref.revision ?? state.data.submission.issue?.revision ?? undefined;
}

function isWebUrl(value: string): boolean {
  try {
    const protocol = new URL(value.trim()).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function reanalyseHidden(submission: Submission): boolean {
  if (submission.distill_state !== 'skipped') return false;
  if (submission.distill_error === 'ai_daily_cap') return utcDay(Date.now()) === utcDay(submission.issue?.lastSeenAt ?? submission.created_at);
  if (submission.distill_error === 'ai_report_cap') return utcDay(Date.now()).slice(0, 7) === utcDay(submission.issue?.lastSeenAt ?? submission.created_at).slice(0, 7);
  if (submission.distill_error === 'ai_disabled') return getProjectsCache().find((project) => project.id === submission.projectId)?.distill_enabled === false;
  return false;
}

function changed(state: MoreMenuState, host: IssueDetailHost, kind: IssueChangeKind): void {
  host.onChanged({ submissionId: state.ref.submissionId, issueId: state.ref.issueId, kind });
}

async function reanalyse(state: MoreMenuState, host: IssueDetailHost): Promise<void> {
  const id = state.ref.submissionId;
  if (reanalysing.has(id)) return;
  reanalysing.add(id);
  try {
    const result = await reDistill(id, revisionOf(state));
    if (result.queued === false) host.toast("The analysis wasn't queued. Try again in a moment.", 'error');
    else host.toast('analysis requested', 'done');
    changed(state, host, 'analysis');
  } catch (error) {
    if (error instanceof AuthError) {
      host.onAuthError();
      return;
    }
    host.toast(consoleFailureText(error), 'error');
    if (error instanceof ApiError && error.status === CONFLICT_STATUS) changed(state, host, 'analysis');
  } finally {
    reanalysing.delete(id);
  }
}

function openToolSheet(title: string, build: (close: () => void) => HTMLElement, eyebrow?: string): void {
  let handle: SheetHandle | null = null;
  const body = build(() => handle?.close());
  handle = openSheet({ title, eyebrow, body: [body], size: 'wide', variant: isNarrow() ? 'bottom' : 'dialog' });
  handle.panel.classList.add(SHEET_CLASS);
}

function openMergeSheet(state: MoreMenuState, host: IssueDetailHost): void {
  openGroupingSheet({ submission: state.data.submission, host, changed: () => changed(state, host, 'grouping') });
}

function openFixSheet(state: MoreMenuState, host: IssueDetailHost): void {
  const gen = getViewGen();
  const { signal } = state;
  if (fixLoading?.signal === signal && fixLoading.gen === gen) return;
  const mine = { signal, gen };
  fixLoading = mine;
  const ended = (): boolean => signal.aborted || gen !== getViewGen();
  const submission = state.data.submission;
  const report = { id: submission.id, projectId: submission.projectId, distilled: Boolean(submission.distilled) };
  loadChunk(seams.codingRuns)
    .then(
      ({ buildCodingPanel }) => {
        if (ended()) return;
        openToolSheet('Run a fix in GitHub', (close) => buildCodingPanel(report, () => host.onAuthError(), close, state.guidance ?? undefined), 'beta');
      },
      (error: unknown) => {
        if (ended()) return;
        if (error instanceof StaleChunkError) host.toast(error.message, 'error', { action: { label: 'reload', run: reloadThroughGuard } });
        else host.toast("Couldn't open the fix panel. Try again.", 'error');
      }
    )
    .finally(() => {
      if (fixLoading === mine) fixLoading = null;
    });
}

function confirmDelete(state: MoreMenuState, host: IssueDetailHost): void {
  openModal({
    eyebrow: 'delete report',
    title: 'Delete this report?',
    body: [el('p', { text: "The report, its screenshot and replay are removed. This can't be undone." })],
    tone: 'danger',
    labels: { close: 'Close', cancel: 'cancel', confirm: 'delete report', actionFailed: 'Could not delete the report.' },
    onConfirm: async () => {
      try {
        await deleteSubmission(state.ref.submissionId);
      } catch (error) {
        if (error instanceof AuthError) {
          host.onAuthError();
          return;
        }
        throw new Error(consoleFailureText(error));
      }
      host.toast('deleted the report', 'done');
      changed(state, host, 'deleted');
    }
  });
}

function openLinkIssue(state: MoreMenuState, host: IssueDetailHost): void {
  let handle: ModalHandle | null = null;
  const url = field({
    id: 'cxe-link-url',
    name: 'url',
    type: 'url',
    label: 'issue URL',
    placeholder: 'https://github.com/you/app/issues/1',
    autocomplete: 'off',
    validate: (value) => (isWebUrl(value) ? null : LINK_URL_ERROR)
  });
  const submit = button({ label: 'link issue', variant: 'primary', type: 'submit' });
  const form = guardedForm({
    fields: [url],
    submit,
    ariaLabel: 'link an existing issue',
    successText: null,
    onAuthError: () => {
      host.onAuthError();
      handle?.close();
    },
    onSubmit: async (values) => {
      const link = values.url.trim();
      try {
        await setSubmissionStatus(state.ref.submissionId, 'raised', link, revisionOf(state));
      } catch (error) {
        if (error instanceof ApiError && error.status === CONFLICT_STATUS) {
          handle?.close();
          reportFailure(host, error, state.ref);
          return;
        }
        throw error;
      }
      handle?.close();
      const opened = httpsUrl(link);
      host.toast('linked the issue', 'done', opened ? { action: { label: 'open', run: () => window.open(opened, '_blank', 'noopener,noreferrer') } } : undefined);
      changed(state, host, 'raised');
    }
  });
  handle = openModal({
    eyebrow: 'link an issue',
    title: 'Link an existing issue',
    size: 'form',
    body: [el('p', { text: 'Paste the address of an issue you already filed in GitHub, Linear or another tracker. This report is then marked as sent and links to that issue.' }), form.root],
    labels: { close: 'Close', cancel: 'cancel', confirm: 'link issue', actionFailed: 'Could not link the issue.' },
    onConfirm: () => undefined
  });
  handle.confirmButton.remove();
}

function promptStyleItem(state: MoreMenuState, host: IssueDetailHost): ActionItem | null {
  if (state.roles.length === 0) return null;
  const stored = readPromptStyle();
  const current = state.roles.find((role) => role.slug === stored) ?? null;
  const choose = (slug: string | null, label: string): (() => void) => () => {
    writePromptStyle(slug);
    host.toast(`prompt style: ${label}`, 'done');
  };
  const choice = (id: string, label: string, slug: string | null): ActionItem => ({ id, label, ...(slug === (current?.slug ?? null) ? { tag: 'current' } : {}), run: choose(slug, label) });
  return {
    id: 'prompt-style',
    label: `prompt style: ${current?.label ?? 'default'}`,
    items: [choice('prompt-style-default', 'default', null), ...state.roles.map((role) => choice(`prompt-style-${role.slug}`, role.label, role.slug))]
  };
}

export function moreMenuItems(state: MoreMenuState, host: IssueDetailHost, actions: IssueActions): ActionItem[] {
  const { ref } = state;
  const items: ActionItem[] = [];
  const canSend = !(ref.status === 'raised' && !ref.issueId);
  if (canSend && state.trackers.github) items.push({ id: 'send-github', label: 'send to GitHub', hint: 'T', run: () => void actions.sendToTracker(ref, 'github') });
  if (canSend && state.trackers.linear) items.push({ id: 'send-linear', label: 'send to Linear', ...(state.trackers.github ? {} : { hint: 'T' }), run: () => void actions.sendToTracker(ref, 'linear') });
  if (ref.status !== 'raised') items.push({ id: 'link-issue', label: 'link an existing issue…', run: () => openLinkIssue(state, host) });
  if (ref.status === 'new' || ref.status === 'raised') items.push({ id: 'dismiss', label: 'dismiss', run: () => void actions.dismiss(ref) });
  if (ref.status === 'resolved' || ref.status === 'dismissed' || ref.status === 'raised') items.push({ id: 'reopen', label: 'reopen', run: () => void actions.reopen(ref) });
  items.push({ id: 'copy-link', label: 'copy link', run: () => void actions.copyLink(ref) });
  const style = promptStyleItem(state, host);
  if (style) items.push(style);
  if (!state.analysisRunning && !reanalyseHidden(state.data.submission)) items.push({ id: 're-analyse', label: 're-analyse', run: () => void reanalyse(state, host) });
  if (state.data.submission.issue) items.push({ id: 'merge-split', label: 'merge or split…', run: () => openMergeSheet(state, host) });
  if (state.codingWorkflow) items.push({ id: 'run-fix', label: 'run a fix in GitHub', tag: 'beta', run: () => openFixSheet(state, host) });
  items.push({ id: 'delete', label: 'delete this report…', danger: true, run: () => confirmDelete(state, host) });
  return items;
}
