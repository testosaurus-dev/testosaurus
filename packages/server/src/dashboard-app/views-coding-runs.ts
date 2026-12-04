import { AuthError, apiFetch } from './api';
import { el, formatEuros, formatWhen } from './dom';
import { MANAGED_RUN_NOTE } from './plan-copy';
import { updateSettingsSection } from './navigation';
import { setActiveProject, switchView } from './state';
import type { GuidanceSnapshot } from './guidance-api';
import type { GuidanceController } from './views-guidance';

export interface CodingRunReport {
  id: string;
  projectId: string;
  distilled: boolean;
}

type CodingRunStatus = 'queued' | 'investigating' | 'editing' | 'testing' | 'publishing' | 'completed' | 'failed' | 'canceled';

interface CodingTestResult {
  command: string;
  exitCode: number;
  output: string;
}

interface CodingRun {
  id: string;
  roleSlug: string;
  repo: string;
  status: CodingRunStatus;
  maxRunMicros: number;
  spentMicros: number;
  pullRequestUrl: string | null;
  summary: string | null;
  tests: CodingTestResult[] | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  githubRunId: string | null;
  settlementPending: boolean;
  revisionOf: string | null;
  reviewFeedback: string | null;
  guidance: GuidanceSnapshot | null;
}

interface CodingRoleOption {
  slug: string;
  label: string;
  model: string;
  baseBranch?: string;
  maxRunMicros: number;
}

interface CodingRunsState {
  runs: CodingRun[];
  roles: CodingRoleOption[];
  canManage: boolean;
}

interface CodingRevisionPreview {
  runId: string;
  pullRequestUrl: string;
  headSha: string;
  roleSlug: string;
  maxRunMicros: number;
}

interface RevisionEditor {
  runId: string;
  feedback: string;
  inspection: CodingRevisionPreview | null;
  error: string;
}

interface IssueAnalysis {
  distillState: string;
  evidenceRevision: number;
  analyzedEvidenceRevision: number | null;
}

interface GuidanceExpectation {
  expectedGuidanceRevision?: number;
  expectedGuidanceIssueId?: string;
}

const ACTIVE_STATUSES: CodingRunStatus[] = ['queued', 'investigating', 'editing', 'testing', 'publishing'];
const STATUS_LABELS: Record<CodingRunStatus, string> = {
  queued: 'Waiting for GitHub runner',
  investigating: 'Investigating',
  editing: 'Proposing changes',
  testing: 'Running tests',
  publishing: 'Publishing draft PR',
  completed: 'Draft PR ready',
  failed: 'Run stopped',
  canceled: 'Canceled'
};

function formatElapsed(run: CodingRun): string | null {
  const end = ACTIVE_STATUSES.includes(run.status) || run.settlementPending ? Date.now() : Date.parse(run.updatedAt);
  const elapsed = end - Date.parse(run.createdAt);
  if (!Number.isFinite(elapsed)) return null;
  const seconds = Math.max(0, Math.floor(elapsed / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}h ` : ''}${hours || minutes ? `${minutes}m ` : ''}${seconds % 60}s`;
}

function actionsUrl(run: CodingRun): string | null {
  if (typeof run.githubRunId !== 'string' || !/^[1-9]\d*$/.test(run.githubRunId) || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(run.repo) || run.repo.split('/').some((part) => part === '.' || part === '..')) return null;
  return `https://github.com/${run.repo}/actions/runs/${run.githubRunId}`;
}

function plainSummary(summary: string): string {
  return summary
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*`{3,}[^\n]*$/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^\n]+?)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .trim();
}

function formatApproxCost(micros: number): string {
  if (!Number.isFinite(micros) || micros <= 0) return '€0';
  if (micros < 10_000) return '<€0.01';
  return `€${(micros / 1_000_000).toFixed(2)}`;
}

export function buildCodingPanel(report: CodingRunReport, onAuthError: () => void, close: () => void, guidance?: GuidanceController): HTMLElement {
  const panel = el('section', { class: 'detail-section coding-panel', 'aria-label': 'Proposed fixes' });
  let state: CodingRunsState = { runs: [], roles: [], canManage: false };
  let busy = false;
  let pollTimer = 0;
  let selectedRole = '';
  let roleChosen = false;
  let error = '';
  let analysis: IssueAnalysis | null = null;
  const analysisCurrent = (): boolean => !analysis || (analysis.distillState === 'done' && (analysis.analyzedEvidenceRevision ?? 0) >= analysis.evidenceRevision);
  const analysisFailed = (): boolean => analysis?.distillState === 'failed' || analysis?.distillState === 'skipped';
  const guidanceBlocked = (): boolean => Boolean(guidance && (!guidance.getState().loaded || guidance.getState().dirty));
  const guidanceExpectation = (): GuidanceExpectation => {
    const current = guidance?.getState();
    return current?.revision == null ? {} : { expectedGuidanceRevision: current.revision, ...(current.issueId ? { expectedGuidanceIssueId: current.issueId } : {}) };
  };
  const disclosures = new Map<string, boolean>();
  let revision: RevisionEditor | null = null;
  const roleBusy = (slug: string): boolean => state.runs.some((run) => run.roleSlug === slug && (ACTIVE_STATUSES.includes(run.status) || run.settlementPending));
  const canCancel = (run: CodingRun): boolean => state.canManage && ACTIVE_STATUSES.includes(run.status) && (run.status !== 'publishing' || (Date.now() - Date.parse(run.updatedAt) > 180_000 && Date.now() > Date.parse(run.expiresAt)));
  const canRevise = (run: CodingRun): boolean => state.canManage && run.status === 'completed' && Boolean(run.pullRequestUrl && /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(run.pullRequestUrl)) && state.roles.some((role) => role.slug === run.roleSlug);
  const load = async (): Promise<void> => {
    window.clearTimeout(pollTimer);
    try {
      const response = await apiFetch<Partial<CodingRunsState> & { analysis?: IssueAnalysis | null }>(`/api/submissions/${encodeURIComponent(report.id)}/coding-runs`);
      if (!panel.isConnected) return;
      state = { runs: Array.isArray(response.runs) ? response.runs : [], roles: Array.isArray(response.roles) ? response.roles : [], canManage: response.canManage === true };
      analysis = response.analysis ?? null;
      error = '';
      render();
      if (state.runs.some((run) => ACTIVE_STATUSES.includes(run.status) || run.settlementPending) || (!analysisCurrent() && !analysisFailed())) {
        pollTimer = window.setTimeout(() => {
          if (panel.isConnected) void load();
        }, 5000);
      }
    } catch (err) {
      if (!panel.isConnected) return;
      if (err instanceof AuthError) {
        onAuthError();
        return;
      }
      error = err instanceof Error ? err.message : 'Could not load proposed fixes';
      render();
    }
  };
  const post = async (path: string, body?: unknown): Promise<void> => {
    if (busy) return;
    busy = true;
    render();
    try {
      await apiFetch(path, undefined, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      await load();
    } catch (err) {
      if (err instanceof AuthError) {
        onAuthError();
        return;
      }
      error = err instanceof Error ? err.message : 'Could not update this run';
    } finally {
      busy = false;
      if (panel.isConnected) render();
    }
  };
  const openRevision = async (run: CodingRun): Promise<void> => {
    if (busy || guidanceBlocked() || !analysisCurrent() || !canRevise(run) || roleBusy(run.roleSlug)) return;
    const fresh = revision?.runId !== run.id;
    if (fresh) revision = { runId: run.id, feedback: '', inspection: null, error: '' };
    const history = Array.from(panel.querySelectorAll<HTMLElement>('[data-coding-run]')).find((node) => node.dataset.codingRun === run.id)?.closest<HTMLDetailsElement>('[data-coding-history]');
    if (history) history.open = true;
    const editor = revision;
    if (!editor) return;
    busy = true;
    editor.error = '';
    render();
    try {
      editor.inspection = await apiFetch<CodingRevisionPreview>(`/api/coding-runs/${encodeURIComponent(run.id)}/revision`);
    } catch (err) {
      if (err instanceof AuthError) {
        onAuthError();
        return;
      }
      editor.error = err instanceof Error ? err.message : 'Could not inspect this draft PR';
      editor.inspection = null;
    } finally {
      busy = false;
      if (panel.isConnected) {
        render();
        if (fresh && editor.inspection) {
          const textarea = panel.querySelector<HTMLTextAreaElement>('textarea');
          textarea?.focus({ preventScroll: true });
          textarea?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
    }
  };
  const submitRevision = async (run: CodingRun): Promise<void> => {
    const editor = revision;
    const feedback = editor?.feedback.trim() ?? '';
    if (busy || guidanceBlocked() || !analysisCurrent() || !canRevise(run) || roleBusy(run.roleSlug) || editor?.runId !== run.id || !editor.inspection || !feedback || feedback.length > 4000) return;
    busy = true;
    editor.error = '';
    render();
    try {
      const created = await apiFetch<{ run: CodingRun }>(`/api/coding-runs/${encodeURIComponent(run.id)}/revision`, undefined, { method: 'POST', body: JSON.stringify({ expectedHeadSha: editor.inspection.headSha, feedback, ...guidanceExpectation() }) });
      state.runs = [created.run, ...state.runs.filter((item) => item.id !== created.run.id)];
      revision = null;
      await load();
    } catch (err) {
      if (err instanceof AuthError) {
        onAuthError();
        return;
      }
      editor.error = err instanceof Error ? err.message : 'Could not revise this draft PR';
    } finally {
      busy = false;
      if (panel.isConnected) render();
    }
  };
  const openSettings = (): void => {
    setActiveProject(report.projectId);
    close();
    updateSettingsSection('ai');
    switchView('settings');
  };
  const render = (): void => {
    const focused = (panel.getRootNode() as Document | ShadowRoot).activeElement;
    const focusKey = focused instanceof HTMLElement && panel.contains(focused) ? focused.dataset.codingFocus : undefined;
    const selection = focused instanceof HTMLTextAreaElement && panel.contains(focused) ? { start: focused.selectionStart, end: focused.selectionEnd, direction: focused.selectionDirection, scroll: focused.scrollTop } : null;
    for (const details of panel.querySelectorAll<HTMLDetailsElement>('details[data-coding-disclosure]')) disclosures.set(details.dataset.codingDisclosure!, details.open);
    const disclosure = (key: string, label: string, children: HTMLElement[], open = false): HTMLDetailsElement => el('details', { class: 'coding-disclosure', 'data-coding-disclosure': key, open: disclosures.get(key) ?? open }, [el('summary', { text: label, 'data-coding-focus': `disclosure:${key}` }), ...children]);
    const roleLabel = (slug: string): string => state.roles.find((role) => role.slug === slug)?.label ?? slug.replace(/[-_]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
    const runs = [...state.runs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const inFlight = runs.filter((run) => ACTIVE_STATUSES.includes(run.status) || run.settlementPending);
    const featured = inFlight.length ? inFlight : runs.slice(0, 1);
    const previous = runs.filter((run) => !featured.includes(run));
    panel.replaceChildren(el('div', { class: 'coding-heading' }, [
      el('h3', { text: 'AI proposed fixes' }),
      el('button', { class: 'btn-small coding-quiet', 'data-coding-focus': 'refresh', text: 'Refresh fixes', disabled: busy, onclick: () => void load() })
    ]));
    if (!runs.length) panel.append(el('p', { class: 'coding-intro', text: 'Investigate this report, run your configured tests, and prepare a draft PR for review.' }));
    if (error) panel.append(el('p', { class: 'error', role: 'alert', text: error }));
    if (!analysisCurrent()) panel.append(el('p', { class: 'coding-help', role: 'status', 'data-coding-analysis': '', text: analysisFailed() ? 'The updated analysis failed. Choose Re-analyze.' : 'Waiting for the updated analysis' }));
    if (guidanceBlocked()) panel.append(el('p', { class: 'coding-help', text: guidance?.getState().loaded ? 'Save or discard developer guidance before proposing or revising a fix.' : guidance?.getState().error ? 'Developer guidance failed to load. Retry it above.' : 'Loading developer guidance…' }));
    const renderRun = (run: CodingRun): HTMLElement => {
      const active = ACTIVE_STATUSES.includes(run.status) || run.settlementPending;
      const article = el('article', { class: 'coding-run', 'data-coding-run': run.id, 'data-coding-state': active ? 'active' : run.status });
      article.append(el('div', { class: 'coding-run-heading' }, [
        el('strong', { text: run.settlementPending ? 'Returning unused credit' : STATUS_LABELS[run.status] ?? run.status }),
        ...(run.revisionOf ? [el('span', { class: 'coding-kind', text: 'Revision' })] : [])
      ]));
      const elapsed = formatElapsed(run);
      article.append(el('div', { class: 'coding-run-meta', 'data-coding-run-meta': '' }, [
        el('span', { class: 'coding-role-label', text: roleLabel(run.roleSlug) }),
        el('span', { text: `${formatApproxCost(run.spentMicros)} AI cost`, title: `${formatEuros(run.spentMicros)} exact AI cost` }),
        ...(elapsed ? [el('span', { text: elapsed, title: 'Includes queue time and credit finalization' })] : [])
      ]));
      const actions = el('div', { class: 'coding-run-actions' });
      if (run.pullRequestUrl && /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(run.pullRequestUrl)) actions.append(el('a', { class: 'btn-small accent', 'data-coding-focus': `pr:${run.id}`, href: run.pullRequestUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Review draft PR' }));
      if (canRevise(run)) actions.append(el('button', { class: 'btn-small', 'data-coding-focus': `revise:${run.id}`, 'data-coding-revise': '', text: 'Revise draft PR', disabled: busy || guidanceBlocked() || !analysisCurrent() || roleBusy(run.roleSlug), onclick: () => void openRevision(run) }));
      const actionsLink = actionsUrl(run);
      if (actionsLink) actions.append(el('a', { class: 'btn-small coding-quiet', 'data-coding-focus': `actions:${run.id}`, href: actionsLink, target: '_blank', rel: 'noopener noreferrer', text: 'View GitHub Actions' }));
      if (canCancel(run)) actions.append(el('button', { class: 'btn-small coding-quiet', 'data-coding-focus': `cancel:${run.id}`, disabled: busy, text: 'Cancel run', onclick: () => void post(`/api/coding-runs/${encodeURIComponent(run.id)}/cancel`) }));
      if (actions.childElementCount) article.append(actions);
      if (run.error) article.append(el('p', { class: 'error coding-run-error', text: run.error }));
      if (run.settlementPending) article.append(el('p', { class: 'coding-help', text: 'Finalizing the current model request before returning unused credit. You can retry once unused credit has been returned.' }));
      if (run.summary) {
        const summary = plainSummary(run.summary);
        const preview = summary.replace(/\s+/g, ' ');
        article.append(el('p', { class: 'coding-summary-preview', 'data-coding-summary-preview': '', text: preview.length > 280 ? `${preview.slice(0, 280).trimEnd()}…` : preview }));
        const full = disclosure(`summary:${run.id}`, 'Full change summary', [el('div', { class: 'coding-summary-full', text: summary })]);
        full.dataset.codingSummaryFull = '';
        article.append(full);
      }
      if (canRevise(run) && revision?.runId === run.id) {
        const editor = revision;
        const form = el('div', { class: 'coding-revision-editor', 'data-coding-revision-form': '' });
        const dismiss = el('button', {
          class: 'btn-small coding-quiet', 'data-coding-focus': `dismiss:${run.id}`, 'data-coding-revision-dismiss': '', text: 'Dismiss editor', disabled: busy,
          onclick: () => {
            revision = null;
            render();
            const revise = Array.from(panel.querySelectorAll<HTMLElement>('[data-coding-focus]')).find((node) => node.dataset.codingFocus === `revise:${run.id}`);
            revise?.focus({ preventScroll: true });
            revise?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        });
        form.append(el('div', { class: 'coding-editor-heading' }, [el('strong', { text: 'Revise this draft PR' }), dismiss]));
        if (editor.error) form.append(el('p', { class: 'error', role: 'alert', text: editor.error }));
        if (editor.inspection || editor.feedback) {
          const textarea = el('textarea', { 'aria-label': 'Review feedback', 'data-coding-focus': `feedback:${run.id}`, id: `coding-review-${run.id}`, value: editor.feedback, maxLength: 4000, rows: 6, readOnly: busy, placeholder: 'Describe the changes you want the agent to make to this proposal.' });
          const submit = el('button', {
            class: 'btn-small accent', 'data-coding-focus': `submit:${run.id}`, 'data-coding-revision-submit': '', text: busy ? 'Working…' : 'Apply feedback to this PR',
            disabled: busy || guidanceBlocked() || !analysisCurrent() || roleBusy(run.roleSlug) || !editor.inspection || !editor.feedback.trim() || editor.feedback.trim().length > 4000,
            onclick: () => void submitRevision(run)
          });
          textarea.addEventListener('input', () => {
            editor.feedback = textarea.value;
            submit.disabled = busy || guidanceBlocked() || !analysisCurrent() || roleBusy(run.roleSlug) || !editor.inspection || !editor.feedback.trim() || editor.feedback.trim().length > 4000;
          });
          form.append(el('label', { htmlFor: textarea.id, text: 'Review feedback' }), textarea);
          if (editor.inspection) form.append(el('p', { class: 'coding-help', text: `${formatEuros(editor.inspection.maxRunMicros)} maximum for this revision using ${roleLabel(editor.inspection.roleSlug)}, reserved from your run credit. Unused credit is returned. This updates the same draft PR after its configured tests pass.` }));
          form.append(submit);
        }
        form.append(el('button', { class: 'btn-small coding-quiet', 'data-coding-focus': `inspect:${run.id}`, 'data-coding-revision-inspect': '', text: 'Refresh PR details', disabled: busy || guidanceBlocked() || roleBusy(run.roleSlug), onclick: () => void openRevision(run) }));
        article.append(form);
      }
      if (run.reviewFeedback) article.append(disclosure(`feedback:${run.id}`, 'Submitted review feedback', [el('div', { class: 'coding-summary-full', text: run.reviewFeedback })]));
      if (run.guidance) {
        article.append(disclosure(`guidance:${run.id}`, `Guidance used · revision ${run.guidance.revision}`, [
          el('p', { class: 'muted', text: `${run.guidance.author?.label ?? 'No editor'}${run.guidance.createdAt ? ` · ${formatWhen(run.guidance.createdAt)}` : ''}` }),
          el('div', { class: 'coding-summary-full', text: run.guidance.body || 'No guidance text was saved for this attempt.' })
        ]));
      }
      const tests = run.tests ?? [];
      if (tests.length) {
        article.append(disclosure(`validation:${run.id}`, `Validation ${tests.every((test) => test.exitCode === 0) ? 'passed' : 'failed'} · ${tests.length} command${tests.length === 1 ? '' : 's'}`, tests.map((test) => el('div', { class: 'coding-test-result' }, [
          el('code', { text: test.command }), el('p', { text: `Exit code: ${test.exitCode}` }), el('pre', { text: test.output })
        ]))));
      }
      const details: HTMLElement[] = [el('p', { text: `${run.repo} · ${formatWhen(run.createdAt)}` }), el('p', { text: `AI cost: ${formatEuros(run.spentMicros)} of ${formatEuros(run.maxRunMicros)} maximum` })];
      if (elapsed) details.push(el('p', { text: `Elapsed: ${elapsed} · includes queue time and credit finalization` }));
      if (Number.isFinite(Date.parse(run.updatedAt))) details.push(el('p', { text: `Last activity: ${formatWhen(run.updatedAt)}` }));
      if (run.revisionOf) details.push(el('p', { text: 'Revision of an earlier proposal' }));
      const runDetails = disclosure(`run:${run.id}`, 'Run details & exact cost', details);
      runDetails.dataset.codingRunDetails = '';
      article.append(runDetails);
      return article;
    };
    if (featured.length) panel.append(el('div', { class: 'coding-featured' }, featured.map(renderRun)));
    if (previous.length) {
      const history = disclosure('history', `Previous attempts (${previous.length})`, previous.map(renderRun));
      history.classList.add('coding-history');
      history.dataset.codingHistory = '';
      panel.append(history);
    }
    if (state.canManage) {
      const composer = disclosure('composer', runs.length ? 'Propose another fix' : 'Start a proposal', [], !runs.length);
      composer.classList.add('coding-composer');
      composer.dataset.codingComposer = '';
      if (state.roles.length) {
        if (!roleChosen || !state.roles.some((role) => role.slug === selectedRole)) selectedRole = runs.find((run) => state.roles.some((role) => role.slug === run.roleSlug))?.roleSlug ?? state.roles[0].slug;
        const select = el('select', { 'aria-label': 'Coding role', 'data-coding-focus': 'role', disabled: busy }, state.roles.map((role) => el('option', { value: role.slug, text: role.label })));
        select.value = selectedRole;
        select.addEventListener('change', () => {
          selectedRole = select.value;
          roleChosen = true;
          render();
        });
        const role = state.roles.find((item) => item.slug === selectedRole)!;
        const start = el('button', {
          class: 'btn-small accent', 'data-coding-focus': 'start', 'data-coding-start': '', text: busy ? 'Working…' : 'Propose fix',
          disabled: busy || guidanceBlocked() || !analysisCurrent() || !report.distilled || roleBusy(selectedRole),
          onclick: () => {
            if (!guidanceBlocked()) void post(`/api/submissions/${encodeURIComponent(report.id)}/coding-runs`, { roleSlug: selectedRole, ...guidanceExpectation() });
          }
        });
        composer.append(
          el('div', { class: 'coding-proposal-controls' }, [select, start]),
          el('p', { class: 'coding-model', text: role.model }),
          el('p', { class: 'coding-help', text: `${formatEuros(role.maxRunMicros)} maximum per run, reserved from your run credit. Unused credit is returned. Inference uses your selected model through Vercel AI Gateway plus 5%. ${MANAGED_RUN_NOTE}` })
        );
        composer.append(el('p', { class: 'coding-help', text: `The coding workflow must be installed on ${role.baseBranch ?? 'the configured base branch'}. Manage installation in Coding role & workflow settings.` }));
        if (!report.distilled) composer.append(el('p', { class: 'coding-help', text: 'Analyze this report before requesting a fix.' }));
      } else composer.append(el('p', { class: 'coding-help', text: 'Add a coding role and install its GitHub workflow in settings to get started.' }));
      composer.append(el('button', { class: 'btn-small coding-quiet', 'data-coding-focus': 'configure', 'data-coding-configure': '', text: 'Coding role & workflow settings', onclick: openSettings }));
      panel.append(composer);
    } else panel.append(el('p', { class: 'coding-help', text: 'The workspace owner can configure coding roles and request fixes.' }));
    if (focusKey) {
      const target = Array.from(panel.querySelectorAll<HTMLElement>('[data-coding-focus]')).find((node) => node.dataset.codingFocus === focusKey);
      let parent = target?.parentElement;
      while (parent && parent !== panel) {
        if (parent instanceof HTMLDetailsElement && target !== parent.firstElementChild) parent.open = true;
        parent = parent.parentElement;
      }
      target?.focus({ preventScroll: true });
      if (selection && target instanceof HTMLTextAreaElement) {
        target.setSelectionRange(selection.start, selection.end, selection.direction);
        target.scrollTop = selection.scroll;
      }
    }
  };
  panel.append(el('h3', { text: 'AI proposed fixes' }), el('p', { class: 'muted', text: 'Loading coding roles and runs…' }));
  guidance?.subscribe(() => {
    if (panel.isConnected) render();
  });
  void load();
  return panel;
}
