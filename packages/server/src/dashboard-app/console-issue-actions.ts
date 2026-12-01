import type { IssueActions, IssueDetailHost, IssueRef } from './console-issue-detail';
import { loadTrackerFlags } from './console-issue-data';
import { consoleFailureText } from './console-form';
import { issueDisplayId, trackerOf } from './console-issue-model';
import { readPromptStyle } from './console-issue-parts';
import { httpsUrl } from './console-issue-state';
import { fetchIssueFixes, markFixShipped } from './fixes-api';
import { fetchIssueAgentPrompt, fetchIssueGuidance } from './guidance-api';
import { ApiError, AuthError } from './http';
import { raiseSubmission } from './integrations-api';
import { fetchSubmission, setSubmissionStatus } from './submissions-api';
import type { GuidanceController } from './views-guidance';

const STALE_TEXT = 'This issue changed since you opened it. Reload it and try again.';
const COPY_FAILED_TEXT = "Couldn't copy. Select the text instead.";
const NEEDS_ISSUE_TEXT = 'Copying needs an issue. This report is still being grouped.';
const UNSAVED_NOTES_TEXT = 'Save or discard your notes first, then copy the prompt.';
const NO_TRACKER_TEXT = 'Connect GitHub or Linear to send issues.';

const boundGuidance = new WeakMap<IssueActions, Map<string, GuidanceController>>();

export function bindGuidance(actions: IssueActions, issueId: string, controller: GuidanceController): () => void {
  const bound = boundGuidance.get(actions) ?? new Map<string, GuidanceController>();
  boundGuidance.set(actions, bound);
  bound.set(issueId, controller);
  return () => {
    if (bound.get(issueId) === controller) bound.delete(issueId);
  };
}

export function reportFailure(host: IssueDetailHost, error: unknown, ref: Pick<IssueRef, 'submissionId' | 'issueId'>): void {
  if (error instanceof AuthError) {
    host.onAuthError();
    return;
  }
  if (error instanceof ApiError && error.status === 409) {
    host.toast(STALE_TEXT, 'error', {
      action: { label: 'reload', run: () => host.onChanged({ submissionId: ref.submissionId, issueId: ref.issueId, kind: 'status' }) }
    });
    return;
  }
  host.toast(consoleFailureText(error), 'error');
}

async function copyText(host: IssueDetailHost, text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    host.toast(COPY_FAILED_TEXT, 'error');
    return false;
  }
}

function hasAccessKey(host: IssueDetailHost): boolean {
  const agent = host.agent();
  return agent !== null && (agent.kind === 'active' || agent.kind === 'idle' || agent.kind === 'ready');
}

function openLink(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}

function trackerToast(kind: 'github' | 'linear', url: string): string {
  const link = trackerOf(url);
  const destination = kind === 'github' ? 'GitHub' : 'Linear';
  if (!link || link.destination === 'tracker') return `sent to ${destination}`;
  const number = link.label.slice(link.destination.length).trim();
  return number ? `sent to ${destination} · ${number}` : `sent to ${destination}`;
}

export function buildIssueActions(host: IssueDetailHost): IssueActions {
  const labelOf = (ref: IssueRef): string => issueDisplayId({ id: ref.submissionId, issue_id: ref.issueId });
  const changed = (ref: IssueRef, kind: 'status' | 'fix' | 'raised'): void => host.onChanged({ submissionId: ref.submissionId, issueId: ref.issueId, kind });

  const attempt = async (ref: IssueRef, task: () => Promise<boolean>): Promise<boolean> => {
    try {
      return await task();
    } catch (error) {
      reportFailure(host, error, ref);
      return false;
    }
  };

  const reopen = (ref: IssueRef): Promise<boolean> => attempt(ref, async () => {
    let revision = ref.revision;
    if (revision === null && ref.issueId) revision = (await fetchSubmission(ref.submissionId)).issue?.revision ?? null;
    await setSubmissionStatus(ref.submissionId, 'new', undefined, revision ?? undefined);
    host.toast(`reopened ${labelOf(ref)}`, 'done');
    changed(ref, 'status');
    return true;
  });

  const close = (ref: IssueRef, status: 'resolved' | 'dismissed'): Promise<boolean> => attempt(ref, async () => {
    const result = await setSubmissionStatus(ref.submissionId, status, undefined, ref.revision ?? undefined);
    const undo = ref.status === 'new'
      ? { action: { label: 'undo', hint: 'U', key: 'u' as const, run: () => void reopen({ ...ref, status, revision: result.issue?.revision ?? null }) } }
      : undefined;
    host.toast(`${status} ${labelOf(ref)}`, 'done', undo);
    changed(ref, 'status');
    return true;
  });

  const copyPrompt = (ref: IssueRef): Promise<boolean> => attempt(ref, async () => {
    if (!ref.issueId) {
      host.toast(NEEDS_ISSUE_TEXT);
      return false;
    }
    if (hasAccessKey(host)) {
      if (!(await copyText(host, `Fix Testosaurus issue ${ref.issueId} and record the fix with record_fix.`))) return false;
      host.toast('copied the line for claude code', 'done');
      return true;
    }
    if (boundGuidance.get(actions)?.get(ref.issueId)?.getState().dirty) {
      host.toast(UNSAVED_NOTES_TEXT);
      return false;
    }
    const guidance = await fetchIssueGuidance(ref.issueId);
    const style = readPromptStyle();
    const roleSlug = style && guidance.roles.some((role) => role.slug === style) ? style : undefined;
    const built = await fetchIssueAgentPrompt(ref.issueId, guidance.guidance.revision, roleSlug);
    if (!(await copyText(host, built.prompt))) return false;
    host.toast('copied the fix prompt', 'done');
    return true;
  });

  const markShipped = (ref: IssueRef): Promise<boolean> => attempt(ref, async () => {
    if (!ref.issueId || ref.fixState !== 'proposed') return false;
    await markFixShipped(ref.issueId, { expectedRevision: ref.revision ?? undefined });
    host.toast(`fix shipped · ${labelOf(ref)}`, 'done');
    changed(ref, 'fix');
    return true;
  });

  const openPullRequest = (ref: IssueRef): Promise<boolean> => attempt(ref, async () => {
    if (!ref.issueId) return false;
    const url = httpsUrl((await fetchIssueFixes(ref.issueId)).fixes[0]?.prUrl);
    if (!url) return false;
    openLink(url);
    return true;
  });

  const sendToTracker = (ref: IssueRef, kind?: 'github' | 'linear'): Promise<boolean> => attempt(ref, async () => {
    const projectId = host.projectId() ?? (await fetchSubmission(ref.submissionId)).projectId;
    const flags = await loadTrackerFlags(projectId);
    if (!flags.github && !flags.linear) {
      host.toast(NO_TRACKER_TEXT, undefined, { action: { label: 'open integrations', run: () => host.go({ page: 'settings', section: 'integrations' }) } });
      return false;
    }
    const target = kind ?? (flags.github ? 'github' : 'linear');
    if (!flags[target]) return false;
    const result = await raiseSubmission(ref.submissionId, target);
    const link = httpsUrl(result.url);
    host.toast(trackerToast(target, result.url), 'done', link ? { action: { label: 'open', run: () => openLink(link) } } : undefined);
    changed(ref, 'raised');
    return true;
  });

  const copyLink = (ref: IssueRef): Promise<boolean> => attempt(ref, async () => {
    if (!(await copyText(host, host.issueHref(ref.submissionId)))) return false;
    host.toast('copied the link', 'done');
    return true;
  });

  const actions: IssueActions = {
    resolve: (ref) => close(ref, 'resolved'),
    reopen,
    dismiss: (ref) => close(ref, 'dismissed'),
    copyPrompt,
    markShipped,
    openPullRequest,
    sendToTracker,
    copyLink
  };
  return actions;
}
