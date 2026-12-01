import { AuthError } from './api';
import { fetchIssueAgentPrompt, fetchIssueGuidance, saveIssueGuidance } from './guidance-api';
import { el, formatWhen } from './dom';
import type { GuidanceSnapshot, IssueGuidance } from './guidance-api';

export interface GuidanceState {
  loaded: boolean;
  dirty: boolean;
  revision: number | null;
  issueId: string | null;
  error: string | null;
}

export interface GuidanceController {
  getState: () => GuidanceState;
  subscribe: (listener: () => void) => () => void;
}

export interface GuidancePanel extends GuidanceController {
  element: HTMLElement;
}

interface GuidanceDraft {
  base: GuidanceSnapshot;
  body: string;
}

const NOTES_EMPTY_LABEL = 'Add notes for your agent (optional)';
const NOTES_SAVED_LABEL = 'Notes for your agent';
const guidanceDrafts = new Map<string, GuidanceDraft>();

export function clearGuidanceDrafts(): void {
  guidanceDrafts.clear();
}

function draftKeyOf(guidance: IssueGuidance): string {
  return JSON.stringify([guidance.viewerId, guidance.workspaceId, guidance.issueId]);
}

function rememberDraft(key: string, base: GuidanceSnapshot, body: string): void {
  if (body === base.body) {
    guidanceDrafts.delete(key);
    return;
  }
  guidanceDrafts.delete(key);
  guidanceDrafts.set(key, { base, body });
  while (guidanceDrafts.size > 50) guidanceDrafts.delete(guidanceDrafts.keys().next().value!);
}

function describeRevision(snapshot: GuidanceSnapshot): string {
  if (!snapshot.revision) return 'No saved guidance yet';
  return `Revision ${snapshot.revision}${snapshot.author ? ` · ${snapshot.author.kind === 'agent' ? 'Agent: ' : ''}${snapshot.author.label}` : ''}${snapshot.createdAt ? ` · ${formatWhen(snapshot.createdAt)}` : ''}`;
}

export function buildGuidancePanel(issueId: string | null, onAuthError: () => void): GuidancePanel {
  const panel = el('section', { class: 'detail-section guidance-panel', 'aria-label': 'Developer guidance' });
  const listeners = new Set<() => void>();
  let loaded = !issueId;
  let current: IssueGuidance | null = null;
  let base: GuidanceSnapshot | null = null;
  let draftKey: string | null = null;
  let latest: IssueGuidance | null = null;
  let busy = false;
  let status = '';
  let lastState = '';
  let loadError: string | null = null;
  const textarea = el('textarea', { rows: 6, maxLength: 4000, 'aria-label': 'Developer guidance', placeholder: 'Add pointers, constraints and acceptance criteria for this issue.', disabled: true });
  const statusLine = el('p', { role: 'status', class: 'guidance-status' });
  const counter = el('span', { class: 'muted' });
  const author = el('p', { class: 'muted guidance-author' });
  const alert = el('p', { role: 'alert', class: 'error' });
  const comparison = el('div', { class: 'guidance-comparison', hidden: true });
  const notesSummary = el('summary', { text: NOTES_EMPTY_LABEL });
  const notes = el('details', { class: 'guidance-notes' }, [notesSummary]);
  const history = el('details', { class: 'guidance-history' }, [el('summary', { text: 'Guidance history' })]);
  const historyList = el('div');
  const loadOlder = el('button', { class: 'btn-small', type: 'button', text: 'Load older guidance', hidden: true });
  history.append(historyList, loadOlder);
  const roleSelect = el('select', { 'aria-label': 'Role for external agent prompt', disabled: true }, [el('option', { value: '', text: 'No managed role · inspect repository instructions' })]);
  const prompt = el('div', { class: 'guidance-prompt' });
  const save = el('button', { class: 'btn-small primary', type: 'button', text: 'Save guidance', disabled: true });
  const discard = el('button', { class: 'btn-small', type: 'button', text: 'Discard changes', disabled: true });
  const compare = el('button', { class: 'btn-small', type: 'button', text: 'Load latest for comparison', hidden: true });
  const retry = el('button', { class: 'btn-small', type: 'button', text: 'Retry loading guidance', hidden: true });
  const loadFailure = el('div', { class: 'guidance-load-failure', role: 'alert', hidden: true }, [el('p', { class: 'error', text: 'Developer guidance could not be loaded' }), retry]);
  const copy = el('button', { class: 'btn-small primary', type: 'button', text: 'Copy fix prompt for my agent', 'data-guidance-copy': '', disabled: true });
  const controller: GuidanceController = {
    getState: () => ({ loaded, dirty: Boolean(base && textarea.value !== base.body), revision: base?.revision ?? null, issueId: base?.issueId ?? null, error: loadError }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
  const update = (): void => {
    const state = controller.getState();
    counter.textContent = `${textarea.value.length} / 4000`;
    statusLine.textContent = status || (state.loaded ? state.dirty ? 'Unsaved · save or discard before copying or starting a fix.' : state.revision ? 'Saved · ready for a proposal or external agent prompt.' : 'No notes yet.' : state.error ? 'Not loaded · retry to continue.' : 'Loading guidance…');
    textarea.disabled = !loaded;
    textarea.readOnly = busy;
    save.disabled = busy || !loaded || !state.dirty || textarea.value.length > 4000;
    discard.disabled = busy || !loaded || !state.dirty;
    copy.disabled = busy || !loaded || state.dirty;
    roleSelect.disabled = busy || !loaded || state.dirty;
    compare.disabled = busy;
    compare.hidden = !loaded;
    retry.disabled = busy;
    loadFailure.hidden = loaded || !loadError;
    retry.hidden = loadFailure.hidden;
    author.textContent = base?.revision ? describeRevision(base) : '';
    notesSummary.textContent = base?.revision ? NOTES_SAVED_LABEL : NOTES_EMPTY_LABEL;
    if (state.dirty) notes.open = true;
    if (draftKey && base) rememberDraft(draftKey, base, textarea.value);
    const serialized = JSON.stringify(state);
    if (serialized !== lastState) {
      lastState = serialized;
      for (const listener of listeners) listener();
    }
  };
  const showError = (err: unknown): void => {
    if (err instanceof AuthError) {
      onAuthError();
      return;
    }
    alert.textContent = err instanceof Error ? err.message : 'Could not load guidance. Please retry.';
  };
  const renderHistory = (guidance: IssueGuidance, replace: boolean): void => {
    if (replace) historyList.replaceChildren();
    for (const entry of guidance.history) {
      historyList.append(el('article', { class: 'guidance-history-entry' }, [
        el('p', { class: 'muted', text: `${describeRevision(entry)}${entry.merged ? ` · Merged issue ${entry.issueId.slice(0, 8)} · not applied to new runs` : ''}` }),
        el('pre', { text: entry.body || 'Guidance cleared' })
      ]));
    }
    if (!historyList.childElementCount) historyList.append(el('p', { class: 'muted', text: 'No guidance revisions yet.' }));
    loadOlder.hidden = !guidance.nextCursor;
    loadOlder.dataset.cursor = guidance.nextCursor ?? '';
  };
  const renderRoles = (guidance: IssueGuidance): void => {
    const selected = roleSelect.value;
    roleSelect.replaceChildren(el('option', { value: '', text: 'No managed role · inspect repository instructions' }), ...guidance.roles.map((role) => el('option', { value: role.slug, text: role.label })));
    roleSelect.value = guidance.roles.some((role) => role.slug === selected) ? selected : '';
  };
  const apply = (guidance: IssueGuidance, keepDraft: boolean): void => {
    const previousKey = draftKey;
    current = guidance;
    base = guidance.guidance;
    draftKey = draftKeyOf(guidance);
    loaded = true;
    loadError = null;
    if (!keepDraft) textarea.value = base.body;
    if (base.body) notes.open = true;
    if (previousKey && previousKey !== draftKey) guidanceDrafts.delete(previousKey);
    latest = null;
    comparison.replaceChildren();
    comparison.hidden = true;
    status = '';
    alert.textContent = '';
    prompt.replaceChildren();
    renderHistory(guidance, true);
    renderRoles(guidance);
    update();
  };
  const showComparison = (guidance: IssueGuidance): void => {
    latest = guidance;
    notes.open = true;
    comparison.hidden = false;
    comparison.replaceChildren(
      el('h4', { text: guidance.issueId === base?.issueId ? 'Latest saved guidance' : 'This issue was merged. Guidance on the current issue' }),
      el('p', { class: 'muted', text: describeRevision(guidance.guidance) }),
      el('pre', { text: guidance.guidance.body || 'No guidance text' }),
      el('div', { class: 'form-row' }, [
        el('button', { type: 'button', class: 'btn-small', text: 'Use latest guidance', onclick: () => { if (latest) apply(latest, false); } }),
        el('button', { type: 'button', class: 'btn-small', text: 'Keep my draft and use latest revision', onclick: () => { if (latest) apply(latest, true); } })
      ])
    );
  };
  const load = async (): Promise<void> => {
    if (busy || !issueId) return;
    busy = true;
    update();
    alert.textContent = '';
    try {
      const guidance = await fetchIssueGuidance(current?.issueId ?? issueId);
      if (!panel.isConnected) return;
      if (current && (guidance.viewerId !== current.viewerId || guidance.workspaceId !== current.workspaceId)) {
        clearGuidanceDrafts();
        apply(guidance, false);
        prompt.replaceChildren();
      } else if (current) {
        showComparison(guidance);
        status = 'Compare the saved version before choosing how to continue. Your draft is unchanged.';
      } else {
        const draft = guidanceDrafts.get(draftKeyOf(guidance));
        apply(guidance, false);
        if (draft) {
          base = draft.base;
          textarea.value = draft.body;
          status = 'Draft restored · your changes have not been saved.';
          if (draft.base.revision !== guidance.guidance.revision || draft.base.issueId !== guidance.issueId) showComparison(guidance);
        }
      }
    } catch (err) {
      if (!loaded && !(err instanceof AuthError)) loadError = 'Developer guidance could not be loaded';
      showError(err);
    } finally {
      busy = false;
      update();
    }
  };
  textarea.addEventListener('input', () => {
    notes.open = true;
    status = '';
    prompt.replaceChildren();
    update();
  });
  roleSelect.addEventListener('change', () => {
    status = '';
    prompt.replaceChildren();
    update();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' && event.key !== 'Escape') event.stopPropagation();
  });
  save.addEventListener('click', async () => {
    if (save.disabled || !current || !base) return;
    busy = true;
    status = 'Saving guidance…';
    alert.textContent = '';
    update();
    try {
      const saved = await saveIssueGuidance(current.issueId, textarea.value.trim(), base.revision);
      if (draftKey) guidanceDrafts.delete(draftKey);
      apply(saved, false);
    } catch (err) {
      showError(err);
    } finally {
      busy = false;
      status = '';
      update();
    }
  });
  discard.addEventListener('click', () => {
    if (!base || busy) return;
    if (latest) apply(latest, false);
    else textarea.value = base.body;
    status = '';
    prompt.replaceChildren();
    update();
  });
  compare.addEventListener('click', () => void load());
  retry.addEventListener('click', () => void load());
  loadOlder.addEventListener('click', async () => {
    if (loadOlder.disabled || !current || !loadOlder.dataset.cursor) return;
    loadOlder.disabled = true;
    try {
      const older = await fetchIssueGuidance(current.issueId, loadOlder.dataset.cursor);
      if (panel.isConnected) renderHistory(older, false);
    } catch (err) {
      showError(err);
    } finally {
      loadOlder.disabled = false;
    }
  });
  copy.addEventListener('click', async () => {
    if (copy.disabled || !current || !base) return;
    busy = true;
    status = 'Building a prompt from saved guidance…';
    alert.textContent = '';
    update();
    try {
      const agentPrompt = await fetchIssueAgentPrompt(current.issueId, base.revision, roleSelect.value || undefined);
      if (!panel.isConnected) return;
      const promptText = el('textarea', { 'aria-label': 'Agent prompt', readOnly: true, rows: 12, value: agentPrompt.prompt });
      const preview = el('details', {}, [el('summary', { text: 'Prompt preview' }), promptText]);
      prompt.replaceChildren(el('p', { class: 'muted', text: `Saved guidance revision ${agentPrompt.guidanceRevision} · evidence revision ${agentPrompt.evidenceRevision}${agentPrompt.abbreviated ? ' · Evidence is abbreviated; the prompt explains how to retrieve more.' : ''}` }), preview);
      try {
        await navigator.clipboard.writeText(agentPrompt.prompt);
        status = 'Prompt copied. Paste it into your coding agent to continue.';
      } catch {
        preview.open = true;
        promptText.focus();
        promptText.select();
        status = 'Clipboard unavailable. Select and copy the prompt below.';
      }
    } catch (err) {
      showError(err);
      status = '';
    } finally {
      busy = false;
      update();
    }
  });
  panel.append(el('h3', { text: 'Developer guidance' }));
  if (issueId) {
    notes.append(
      el('p', { class: 'muted', text: 'Pointers, constraints and acceptance criteria for this issue. Saved guidance is used by new fix proposals and PR revisions. Editing costs no AI credit.' }),
      textarea,
      el('div', { class: 'guidance-state-row' }, [statusLine, counter]),
      author,
      el('div', { class: 'form-row' }, [save, discard, compare]),
      comparison,
      history
    );
    panel.append(
      el('div', { class: 'guidance-handoff' }, [
        copy,
        el('label', {}, [el('span', { text: 'Optional role for the copied prompt' }), roleSelect]),
        el('p', { class: 'muted', text: 'Paste the prompt into your coding agent. It includes saved guidance, issue evidence and the selected role’s instructions.' }),
        prompt
      ]),
      loadFailure,
      alert,
      notes
    );
    void load();
  } else panel.append(el('p', { class: 'muted', text: 'Guidance and agent prompts become available when this report belongs to a shared issue.' }));
  return { element: panel, ...controller };
}
