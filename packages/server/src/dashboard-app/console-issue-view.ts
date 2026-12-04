import { watchMedia } from './console-dom';
import { consoleFailureText } from './console-form';
import { bindGuidance, reportFailure } from './console-issue-actions';
import { renderActionBlock } from './console-issue-action-block';
import { analysisSection, awaitingAnalysis, metaLine, summarySection } from './console-issue-body';
import { loadIssue } from './console-issue-data';
import type { IssueLoad, IssueLoadResult } from './console-issue-data';
import type { IssueActions, IssueDetailHost, IssueRef, IssueView } from './console-issue-detail';
import { footerSignature, renderFooterRow } from './console-issue-footer';
import { rewordNotesPanel } from './console-issue-notes-copy';
import { issueDisplayId, issueTitle } from './console-issue-model';
import { mountIssueReporters } from './console-issue-reporters';
import type { IssueReportersBlock } from './console-issue-reporters';
import { mountEvidence, mountReports, moreMenuItems } from './console-issue-parts';
import type { IssueEvidence, IssueReports, MoreMenuState } from './console-issue-parts';
import { httpsUrl, issueStatePlan } from './console-issue-state';
import type { StateActionId, StatePlan } from './console-issue-state';
import type { ActionItem } from './console-menu';
import { el } from './dom';
import { AuthError } from './http';
import { fetchSubmission, reDistill } from './submissions-api';
import type { Submission } from './submissions-api';
import { button, emptyBlock, flashButtonCopied, setButtonLoading } from './ui';
import { buildGuidancePanel } from './views-guidance';
import type { GuidanceController } from './views-guidance';

export type IssueLayout = 'pane' | 'page' | 'phone';

export interface ViewRegions {
  heading: HTMLElement;
  content: HTMLElement;
  side: HTMLElement | null;
  footer: HTMLElement;
}

export interface IssueViewConfig {
  layout: IssueLayout;
  submissionId: string;
  label: string;
  host: IssueDetailHost;
  actions: IssueActions;
  regions: ViewRegions;
  signal: AbortSignal;
  close(): void;
  onShown?(): void;
  onDestroy?(): void;
}

export type FetchResult = IssueLoadResult | { kind: 'auth' };

export interface IssueViewController {
  view: IssueView;
  load(): Promise<FetchResult>;
  apply(result: FetchResult): void;
  markFailed(): void;
  destroy(): void;
}

type SectionKey = 'meta' | 'action' | 'summary' | 'analysis' | 'notes' | 'reporters' | 'evidence' | 'reports';

interface NotesState {
  issueId: string | null;
  controller: GuidanceController | null;
  unbind: () => void;
}

const ORDER: ReadonlyArray<SectionKey> = ['meta', 'action', 'summary', 'analysis', 'notes', 'reporters', 'evidence', 'reports'];
const COPY_ACTIONS: ReadonlySet<StateActionId> = new Set(['copy-line', 'copy-prompt']);
const COMPACT_QUERIES: ReadonlyArray<string> = ['(max-width: 899px)', '(pointer: coarse)'];
const LIVE_START_MS = 4000;
const LIVE_MAX_MS = 15_000;
const LIVE_LIMIT_MS = 180_000;
const LIVE_GROWTH = 1.5;
const FINISHED_TEXT = 'Analysis finished.';
const ANNOUNCE_DELAY_MS = 50;
const NOTES_HINT = "Your agent reads these with the issue. Editing notes doesn't use AI analysis.";
const NOTES_PLACEHOLDER = 'e.g. keep the draft in localStorage, the API change ships separately';
const NOTES_HISTORY_LABEL = 'notes history';

const QUIET_ATTRIBUTE = 'data-quiet-focus';

function keyboardDriven(node: HTMLElement): boolean {
  const root = node.getRootNode() as Document | ShadowRoot;
  const active = root.activeElement;
  try {
    return active instanceof HTMLElement && active.matches(':focus-visible');
  } catch {
    return false;
  }
}

export function focusQuietly(node: HTMLElement, keyboard: boolean = keyboardDriven(node)): void {
  if (keyboard) {
    node.focus();
    return;
  }
  node.setAttribute(QUIET_ATTRIBUTE, '');
  node.addEventListener('blur', () => node.removeAttribute(QUIET_ATTRIBUTE), { once: true });
  node.focus({ focusVisible: false } as FocusOptions);
}

function isCompact(layout: IssueLayout): boolean {
  if (layout === 'phone') return true;
  try {
    return COMPACT_QUERIES.some((query) => window.matchMedia(query).matches);
  } catch {
    return false;
  }
}

function signatureOf(submission: Submission): string {
  const issue = submission.issue;
  return JSON.stringify([
    submission.distill_state, submission.distill_error, submission.distilled, submission.status, submission.raised_ref, submission.groupingReason,
    issue?.id, issue?.revision, issue?.status, issue?.distillState, issue?.distillError, issue?.reportCount, issue?.analysisOutdated
  ]);
}

function displayIdOf(load: IssueLoad): string {
  return issueDisplayId({ id: load.submission.id, issue_id: load.submission.issue?.id ?? null });
}

function titleOf(load: IssueLoad): string {
  return issueTitle({ title: load.submission.distilled?.title ?? null, raw_preview: load.submission.raw });
}

function refOf(load: IssueLoad): IssueRef {
  const { submission } = load;
  return {
    submissionId: submission.id,
    issueId: submission.issue?.id ?? null,
    revision: submission.issue?.revision ?? null,
    status: submission.status,
    fixState: load.fixes[0]?.state ?? null,
    prUrl: httpsUrl(load.fixes[0]?.prUrl),
    loadFailed: false
  };
}

function failedRef(submissionId: string): IssueRef {
  return { submissionId, issueId: null, revision: null, status: '', fixState: null, prUrl: null, loadFailed: true };
}

export function createIssueViewController(config: IssueViewConfig): IssueViewController {
  const { host, actions, regions, layout } = config;
  regions.content.classList.add('cxs-content');
  regions.content.dataset.layout = layout;
  const life = new AbortController();
  const placed = new Map<SectionKey, HTMLElement>();
  const status = el('div', { class: 'sr-only', role: 'status', 'data-section': 'status' });
  let destroyed = false;
  let current: IssueLoad | null = null;
  let generation = 0;
  let announceTimer: number | undefined;
  const staleLoads = new WeakSet<FetchResult>();
  let busy = false;
  let compact = isCompact(layout);
  let footerKey = '';
  let partsLife: AbortController | null = null;
  let evidence: IssueEvidence | null = null;
  let reports: IssueReports | null = null;
  let notes: NotesState | null = null;
  let reporters: { issueId: string; block: IssueReportersBlock } | null = null;
  let liveTimer: number | undefined;
  let liveRunning = false;
  let liveToken = 0;
  let liveVisibility: (() => void) | null = null;
  let loadFailed = false;

  const hostOf = (key: SectionKey): HTMLElement => ((key === 'evidence' || key === 'reports') && regions.side ? regions.side : regions.content);

  const place = (key: SectionKey, node: HTMLElement | null): void => {
    const previous = placed.get(key);
    if (node === null) {
      previous?.remove();
      placed.delete(key);
      return;
    }
    node.dataset.section = key;
    if (previous === node) return;
    const container = hostOf(key);
    if (previous && previous.parentElement === container) previous.replaceWith(node);
    else {
      previous?.remove();
      let anchor: HTMLElement | null = null;
      for (const later of ORDER.slice(ORDER.indexOf(key) + 1)) {
        const other = placed.get(later);
        if (other && other.parentElement === container) {
          anchor = other;
          break;
        }
      }
      container.insertBefore(node, anchor);
    }
    placed.set(key, node);
  };

  const currentRef = (): IssueRef | null => (current ? refOf(current) : loadFailed ? failedRef(config.submissionId) : null);

  const plan = (load: IssueLoad): StatePlan => issueStatePlan({ status: load.submission.status, fix: load.fixes[0] ?? null, agent: host.agent() });

  const moreItems = (): ActionItem[] => {
    const load = current;
    if (!load) return [];
    const state: MoreMenuState = {
      ref: refOf(load),
      data: { submission: load.submission, detail: load.detail },
      trackers: load.trackers,
      codingWorkflow: load.codingWorkflow,
      roles: load.roles,
      guidance: notes?.controller ?? null,
      analysisRunning: awaitingAnalysis(load.submission),
      signal: life.signal
    };
    try {
      return moreMenuItems(state, host, actions);
    } catch (error) {
      console.error('issue more menu failed', error);
      return [];
    }
  };

  const run = async (source: HTMLElement, id: StateActionId, task: () => Promise<boolean>): Promise<void> => {
    busy = true;
    setButtonLoading(source, true);
    let done = false;
    try {
      done = await task();
    } finally {
      busy = false;
      setButtonLoading(source, false);
    }
    if (done && COPY_ACTIONS.has(id) && source.isConnected) flashButtonCopied(source);
  };

  const invoke = (id: StateActionId, source: HTMLElement): void => {
    const ref = currentRef();
    if (!ref || busy || destroyed) return;
    switch (id) {
      case 'connect':
        host.go({ page: 'settings', section: 'agent' });
        return;
      case 'copy-line':
      case 'copy-prompt':
        void run(source, id, () => actions.copyPrompt(ref));
        return;
      case 'resolve':
        void run(source, id, () => actions.resolve(ref));
        return;
      case 'reopen':
        void run(source, id, () => actions.reopen(ref));
        return;
      case 'ship':
        void run(source, id, () => actions.markShipped(ref));
    }
  };

  const reanalyse = async (source: HTMLElement): Promise<void> => {
    const load = current;
    const ref = currentRef();
    if (!load || !ref || busy || awaitingAnalysis(load.submission)) return;
    busy = true;
    setButtonLoading(source, true);
    try {
      const result = await reDistill(ref.submissionId, load.submission.issue?.revision);
      if (result.queued === false) host.toast('Analysis was not queued. Try again.', 'error');
      host.onChanged({ submissionId: ref.submissionId, issueId: ref.issueId, kind: 'analysis' });
    } catch (error) {
      reportFailure(host, error, ref);
    } finally {
      busy = false;
      setButtonLoading(source, false);
    }
  };

  const activeIn = (nodes: ReadonlyArray<HTMLElement | undefined>): HTMLElement | null => {
    const root = regions.content.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    return active instanceof HTMLElement && nodes.some((node) => node?.contains(active)) ? active : null;
  };

  const withKeptFocus = (rebuild: () => void): void => {
    const before = activeIn([placed.get('action'), regions.footer]);
    const key = before?.dataset.action ?? '';
    const keyboard = before ? keyboardDriven(before) : false;
    rebuild();
    if (!before || before.isConnected) return;
    const scopes = [placed.get('action'), regions.footer];
    const find = (action: string): HTMLElement | null => {
      for (const scope of scopes) {
        const found = scope?.querySelector<HTMLElement>(`[data-action="${action}"]`);
        if (found) return found;
      }
      return null;
    };
    const target = find(key) ?? find('more');
    if (target) target.focus();
    else focusQuietly(regions.heading, keyboard);
  };

  const renderBlock = (load: IssueLoad): void => {
    place('action', renderActionBlock({ load, plan: plan(load), agent: host.agent(), compact, invoke }));
  };

  const renderFooter = (load: IssueLoad, force: boolean): void => {
    const next = plan(load);
    const signature = footerSignature(next, compact);
    if (!force && signature === footerKey) return;
    footerKey = signature;
    regions.footer.replaceChildren(renderFooterRow({ plan: next, compact, invoke, openKeys: (opener) => host.openKeySheet(opener), moreItems }));
  };

  const ensureNotes = (load: IssueLoad): void => {
    const issueId = load.submission.issue?.id ?? null;
    if (notes && notes.issueId === issueId) return;
    notes?.unbind();
    const section = el('section', { class: 'cxs-notes' }, [
      el('div', { class: 'cxs-notes-head' }, [
        el('p', { class: 'ui-eyebrow', text: 'notes for your agent' }),
        el('span', { class: 'cxs-hint', text: NOTES_HINT })
      ])
    ]);
    let controller: GuidanceController | null = null;
    let unbind = (): void => undefined;
    if (issueId) {
      const panel = buildGuidancePanel(issueId, () => host.onAuthError());
      panel.element.removeAttribute('aria-label');
      panel.element.querySelector('details.guidance-notes')?.setAttribute('open', '');
      const field = panel.element.querySelector('textarea');
      field?.setAttribute('aria-label', 'notes for your agent');
      field?.setAttribute('placeholder', NOTES_PLACEHOLDER);
      panel.element.querySelector('details.guidance-notes > p')?.setAttribute('hidden', '');
      const historyLabel = panel.element.querySelector('details.guidance-history > summary');
      if (historyLabel) historyLabel.textContent = NOTES_HISTORY_LABEL;
      section.append(panel.element);
      controller = panel;
      const unbindGuidance = bindGuidance(actions, issueId, panel);
      const stopWording = rewordNotesPanel(panel.element);
      unbind = () => {
        stopWording();
        unbindGuidance();
      };
    } else section.append(el('p', { class: 'cxs-muted', text: 'Notes become available once this report is grouped into an issue.' }));
    place('notes', section);
    notes = { issueId, controller, unbind };
  };

  const ensureParts = (load: IssueLoad): void => {
    const data = { submission: load.submission, detail: load.detail };
    if (!partsLife) partsLife = new AbortController();
    const signal = partsLife.signal;
    if (evidence) evidence.update(data);
    else {
      evidence = mountEvidence({ data, root: regions.content.getRootNode() as ShadowRoot, signal, onAuthError: () => host.onAuthError() });
      place('evidence', evidence.element);
    }
    const reportersIssue = load.submission.issue?.id ?? null;
    if (reportersIssue === null) {
      reporters?.block.destroy();
      reporters = null;
      place('reporters', null);
    } else if (!reporters || reporters.issueId !== reportersIssue) {
      reporters?.block.destroy();
      let element: HTMLElement | null = null;
      const block = mountIssueReporters({
        issueId: reportersIssue,
        signal,
        onAuthError: () => host.onAuthError(),
        toast: (message, tone) => host.toast(message, tone),
        onVisible: (visible) => {
          if (destroyed || !element) return;
          place('reporters', visible ? element : null);
        }
      });
      element = block.element;
      reporters = { issueId: reportersIssue, block };
    }
    if (load.detail) {
      if (reports) reports.update(load.detail);
      else {
        reports = mountReports({ detail: load.detail, signal, onShowEvidence: (reportId) => evidence?.showReport(reportId), onAuthError: () => host.onAuthError() });
        place('reports', reports.element);
      }
    } else if (reports) {
      place('reports', null);
      reports = null;
    }
  };

  const teardownParts = (): void => {
    partsLife?.abort();
    partsLife = null;
    evidence = null;
    reports = null;
    reporters?.block.destroy();
    reporters = null;
    placed.get('reporters')?.remove();
    placed.delete('reporters');
    notes?.unbind();
    notes = null;
  };

  const stopLive = (): void => {
    window.clearTimeout(liveTimer);
    liveTimer = undefined;
    liveRunning = false;
    liveToken += 1;
    if (liveVisibility) document.removeEventListener('visibilitychange', liveVisibility);
    liveVisibility = null;
  };

  const ensureLive = (): void => {
    const load = current;
    if (!load || !awaitingAnalysis(load.submission)) {
      stopLive();
      return;
    }
    if (liveRunning) return;
    liveRunning = true;
    liveToken += 1;
    const token = liveToken;
    const startedAt = Date.now();
    let delay = LIVE_START_MS;
    const alive = (): boolean => !destroyed && liveRunning && token === liveToken;
    const tick = async (): Promise<void> => {
      liveTimer = undefined;
      if (!alive()) return;
      if (document.visibilityState === 'hidden') {
        liveVisibility = () => {
          if (document.visibilityState === 'hidden') return;
          document.removeEventListener('visibilitychange', liveVisibility as () => void);
          liveVisibility = null;
          void tick();
        };
        document.addEventListener('visibilitychange', liveVisibility);
        return;
      }
      let fresh: Submission | null = null;
      try {
        fresh = await fetchSubmission(config.submissionId);
      } catch (error) {
        if (error instanceof AuthError) {
          stopLive();
          if (!destroyed) host.onAuthError();
          return;
        }
      }
      if (!alive()) return;
      if (fresh && current && signatureOf(fresh) !== signatureOf(current.submission)) await reload(fresh);
      const latest = current;
      if (!alive() || !latest || !awaitingAnalysis(latest.submission)) {
        stopLive();
        return;
      }
      const next = Math.min(LIVE_MAX_MS, Math.round(delay * LIVE_GROWTH));
      if (Date.now() - startedAt + next > LIVE_LIMIT_MS) {
        stopLive();
        return;
      }
      delay = next;
      liveTimer = window.setTimeout(() => void tick(), delay);
    };
    liveTimer = window.setTimeout(() => void tick(), delay);
  };

  const missingBlock = (): HTMLElement => {
    const app = host.appName() ?? 'this app';
    const back = button({ label: 'back to the inbox', variant: 'primary', onClick: () => config.close() });
    return emptyBlock({
      heading: 'Issue not found',
      body: `No issue has the ID ${config.label} in ${app}. It may have been deleted, or it belongs to another app.`,
      action: back,
      headingLevel: 3
    });
  };

  const clearAll = (): void => {
    teardownParts();
    stopLive();
    placed.clear();
    footerKey = '';
    regions.content.replaceChildren();
    regions.side?.replaceChildren();
    regions.footer.replaceChildren();
  };

  const showMissing = (): void => {
    clearAll();
    current = null;
    regions.heading.textContent = config.label;
    regions.content.append(missingBlock());
    config.onShown?.();
  };

  const showLoaded = (load: IssueLoad): void => {
    const previous = current;
    if (previous === null) {
      clearAll();
      regions.content.prepend(status);
    }
    current = load;
    regions.heading.textContent = titleOf(load);
    place('meta', metaLine(load));
    withKeptFocus(() => {
      renderBlock(load);
      renderFooter(load, false);
    });
    place('summary', summarySection({
      load,
      isMember: host.isMember(),
      openBilling: () => host.go({ page: 'settings', section: 'billing' }),
      openAiSettings: () => host.go({ page: 'settings', section: 'ai' }),
      reanalyse: (source) => void reanalyse(source),
      live: previous !== null
    }));
    place('analysis', analysisSection(load));
    ensureNotes(load);
    try {
      ensureParts(load);
    } catch (error) {
      console.error('issue parts failed to mount', error);
    }
    window.clearTimeout(announceTimer);
    status.textContent = '';
    if (previous && awaitingAnalysis(previous.submission) && !awaitingAnalysis(load.submission) && (load.submission.distill_state ?? load.submission.issue?.distillState) === 'done') {
      announceTimer = window.setTimeout(() => {
        if (!destroyed) status.textContent = FINISHED_TEXT;
      }, ANNOUNCE_DELAY_MS);
    }
    config.onShown?.();
    ensureLive();
  };

  const markFailed = (): void => {
    if (destroyed || current) return;
    loadFailed = true;
  };

  const apply = (result: FetchResult): void => {
    if (destroyed || staleLoads.has(result)) return;
    loadFailed = false;
    if (result.kind === 'auth') {
      clearAll();
      current = null;
      return;
    }
    if (result.kind === 'missing') {
      showMissing();
      return;
    }
    showLoaded(result.load);
  };

  const loadResult = async (): Promise<FetchResult> => {
    generation += 1;
    const mine = generation;
    try {
      const result: FetchResult = await loadIssue({ id: config.submissionId, isMember: host.isMember() });
      if (mine !== generation) staleLoads.add(result);
      return result;
    } catch (error) {
      if (error instanceof AuthError) {
        if (!destroyed) host.onAuthError();
        return { kind: 'auth' };
      }
      throw error;
    }
  };

  async function reload(fresh?: Submission): Promise<void> {
    if (destroyed) return;
    generation += 1;
    const mine = generation;
    let result: IssueLoadResult;
    try {
      result = await loadIssue({ id: config.submissionId, isMember: host.isMember(), submission: fresh });
    } catch (error) {
      if (destroyed || mine !== generation) return;
      if (error instanceof AuthError) host.onAuthError();
      else host.toast(consoleFailureText(error), 'error');
      return;
    }
    if (destroyed || mine !== generation) return;
    apply(result);
  }

  const onMedia = (): void => {
    const next = isCompact(layout);
    if (next === compact) return;
    compact = next;
    const load = current;
    if (!load) return;
    withKeptFocus(() => {
      renderBlock(load);
      renderFooter(load, true);
    });
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    life.abort();
    window.clearTimeout(announceTimer);
    stopLive();
    teardownParts();
    config.onDestroy?.();
  };

  const view: IssueView = {
    ref: currentRef,
    displayId: () => (current ? displayIdOf(current) : config.label),
    title: () => (current ? titleOf(current) : null),
    reload: () => {
      void reload();
    },
    focusHeading: () => focusQuietly(regions.heading),
    destroy
  };

  if (layout !== 'phone') for (const query of COMPACT_QUERIES) watchMedia(query, onMedia, life.signal);
  if (config.signal.aborted) destroy();
  else config.signal.addEventListener('abort', destroy, { once: true });

  return { view, load: loadResult, apply, markFailed, destroy };
}
