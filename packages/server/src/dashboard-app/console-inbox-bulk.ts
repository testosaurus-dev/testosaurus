import { consoleFailureText } from './console-form';
import { refOfRow } from './console-issue-detail';
import type { IssueRef } from './console-issue-detail';
import { plural } from './console-issue-model';
import type { ConsoleToastOptions, ConsoleToastTone } from './console-screen';
import { el } from './dom';
import { AuthError } from './http';
import type { ListItem, SubmissionUpdateResult } from './submissions-api';
import { button, setButtonDisabled } from './ui';

export type BulkKind = 'resolved' | 'dismissed' | 'tracker';
export type TrackerLabel = 'GitHub' | 'Linear';

export interface BulkDeps {
  rows(): ReadonlyArray<ListItem>;
  setStatus(id: string, status: 'resolved' | 'dismissed', revision: number | undefined): Promise<SubmissionUpdateResult>;
  restoreStatus(id: string, status: string, raisedRef: string | undefined, revision: number | undefined): Promise<unknown>;
  sendToTracker(ref: IssueRef): Promise<boolean>;
  loadTracker(): Promise<TrackerLabel | null>;
  onAuthError(): void;
  toast(message: string, tone?: ConsoleToastTone, options?: ConsoleToastOptions): unknown;
  reload(): Promise<void>;
  onChange(): void;
  returnFocus(): void;
}

export interface Bulk {
  root: HTMLElement;
  has(id: string): boolean;
  count(): number;
  ids(): string[];
  set(id: string, on: boolean): void;
  toggle(id: string): void;
  clear(): void;
  selectAll(ids: ReadonlyArray<string>, on: boolean): void;
  prune(keep: ReadonlySet<string>): void;
  busy(): boolean;
  canSend(): boolean;
  run(kind: BulkKind): Promise<void>;
}

const PROGRESS_VERBS: Readonly<Record<BulkKind, string>> = { resolved: 'resolving', dismissed: 'dismissing', tracker: 'sending' };
const FAILED_VERBS: Readonly<Record<BulkKind, string>> = { resolved: 'resolve', dismissed: 'dismiss', tracker: 'send' };

interface Applied {
  id: string;
  status: string;
  raisedRef: string | undefined;
  revision: number | undefined;
}

function separator(): HTMLElement {
  return el('span', { class: 'cxi-sep', 'aria-hidden': 'true', text: '·' });
}

function holdsFocus(root: HTMLElement): boolean {
  const scope = root.getRootNode();
  const active = scope instanceof ShadowRoot || scope instanceof Document ? scope.activeElement : null;
  return active !== null && root.contains(active);
}

export function createBulk(deps: BulkDeps): Bulk {
  const selected = new Set<string>();
  let running = false;
  let progress: string | null = null;
  let tracker: TrackerLabel | null = null;
  let trackerAsked = false;
  const root = el('div', { class: 'cxi-bulk', 'aria-label': 'Bulk actions' });
  root.setAttribute('role', 'group');
  root.hidden = true;

  let countNode: HTMLElement | null = null;
  let buttonNodes: HTMLElement[] = [];

  const render = (): void => {
    root.hidden = selected.size === 0;
    if (selected.size === 0) {
      root.replaceChildren();
      countNode = null;
      buttonNodes = [];
      return;
    }
    if (running && countNode !== null && root.contains(countNode)) {
      countNode.textContent = progress ?? `${selected.size} selected`;
      for (const node of buttonNodes) setButtonDisabled(node, true);
      root.setAttribute('aria-busy', 'true');
      return;
    }
    const count = el('span', { class: 'cxi-bulk-count', text: progress ?? `${selected.size} selected` });
    count.setAttribute('role', 'status');
    const resolve = button({ label: 'resolve', variant: 'secondary', size: 'dense', hint: 'R', id: 'inbox-bulk-resolve', onClick: () => void run('resolved') });
    const dismiss = button({ label: 'dismiss', variant: 'secondary', size: 'dense', id: 'inbox-bulk-dismiss', onClick: () => void run('dismissed') });
    const clear = button({ label: 'clear', variant: 'ghost', size: 'dense', hint: 'esc', id: 'inbox-bulk-clear', onClick: () => clearAll() });
    const buttons = [resolve, dismiss];
    const parts: Node[] = [count, separator(), resolve, separator(), dismiss];
    if (tracker !== null) {
      const send = button({ label: `send to ${tracker}`, variant: 'secondary', size: 'dense', hint: 'T', id: 'inbox-bulk-send', onClick: () => void run('tracker') });
      buttons.push(send);
      parts.push(separator(), send);
    }
    buttons.push(clear);
    parts.push(separator(), clear);
    if (running) for (const node of buttons) setButtonDisabled(node, true);
    root.setAttribute('aria-busy', String(running));
    root.replaceChildren(...parts);
    countNode = count;
    buttonNodes = buttons;
  };

  const ensureTracker = (): void => {
    if (trackerAsked) return;
    trackerAsked = true;
    void deps.loadTracker().then((label) => {
      tracker = label;
      render();
    }, () => undefined);
  };

  const changed = (): void => {
    if (selected.size > 0) ensureTracker();
    render();
    deps.onChange();
  };

  const clearAll = (): void => {
    if (running || selected.size === 0) return;
    const focused = holdsFocus(root);
    selected.clear();
    changed();
    if (focused) deps.returnFocus();
  };

  const run = async (kind: BulkKind): Promise<void> => {
    if (running || selected.size === 0) return;
    if (kind === 'tracker' && tracker === null) return;
    running = true;
    const focused = holdsFocus(root);
    const rows = deps.rows();
    const groups = new Map<string, { row: ListItem; ids: string[] }>();
    for (const id of selected) {
      const row = rows.find((candidate) => candidate.id === id);
      if (!row) continue;
      const key = row.issue_id ?? row.id;
      const group = groups.get(key);
      if (group) group.ids.push(id);
      else groups.set(key, { row, ids: [id] });
    }
    let done = 0;
    let failed = 0;
    let firstError: unknown = null;
    let step = 0;
    const applied: Applied[] = [];
    for (const group of groups.values()) {
      step += 1;
      progress = `${PROGRESS_VERBS[kind]} ${step} of ${groups.size}…`;
      render();
      let ok = false;
      try {
        if (kind === 'tracker') ok = await deps.sendToTracker(refOfRow(group.row));
        else {
          const result = await deps.setStatus(group.row.id, kind, group.row.issue_revision ?? undefined);
          applied.push({ id: group.row.id, status: group.row.status, raisedRef: group.row.raised_ref ?? undefined, revision: result.issue?.revision });
          ok = true;
        }
      } catch (error) {
        if (error instanceof AuthError) {
          running = false;
          progress = null;
          render();
          if (focused) deps.returnFocus();
          deps.onAuthError();
          return;
        }
        firstError ??= error;
      }
      if (ok) {
        done += 1;
        for (const id of group.ids) selected.delete(id);
      } else failed += 1;
    }
    progress = null;
    running = false;
    render();
    deps.onChange();
    await deps.reload();
    if (focused) deps.returnFocus();
    if (done === 0 && failed === 0) return;
    if (done === 0) {
      const reason = firstError === null ? '' : ` ${consoleFailureText(firstError)}`;
      deps.toast(`Couldn't ${FAILED_VERBS[kind]} ${plural(failed, 'issue')}.${reason}`, 'error');
      return;
    }
    const verb = kind === 'tracker' ? `sent ${done} to ${tracker}` : `${kind} ${done}`;
    const summary = failed > 0 ? `${verb} · ${failed} failed` : verb;
    if (kind === 'tracker') deps.toast(summary, 'done');
    else deps.toast(summary, 'done', { action: { label: 'undo', hint: 'U', key: 'u', run: () => void undo(applied) } });
  };

  const undo = async (applied: ReadonlyArray<Applied>): Promise<void> => {
    let restored = 0;
    let failed = 0;
    for (const entry of applied) {
      try {
        await deps.restoreStatus(entry.id, entry.status, entry.status === 'raised' ? entry.raisedRef : undefined, entry.revision);
        restored += 1;
      } catch (error) {
        if (error instanceof AuthError) {
          if (restored > 0) await deps.reload();
          deps.onAuthError();
          return;
        }
        failed += 1;
      }
    }
    await deps.reload();
    if (restored > 0) deps.toast(`restored ${restored}`, 'done');
    if (failed > 0) deps.toast(`Couldn't undo ${plural(failed, 'issue')}.`, 'error');
  };

  return {
    root,
    has: (id) => selected.has(id),
    count: () => selected.size,
    ids: () => Array.from(selected),
    set: (id, on) => {
      if (running) return;
      if (on === selected.has(id)) return;
      if (on) selected.add(id);
      else selected.delete(id);
      changed();
    },
    toggle: (id) => {
      if (running) return;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      changed();
    },
    clear: clearAll,
    selectAll: (ids, on) => {
      if (running) return;
      for (const id of ids) {
        if (on) selected.add(id);
        else selected.delete(id);
      }
      changed();
    },
    prune: (keep) => {
      let removed = false;
      for (const id of Array.from(selected)) {
        if (keep.has(id)) continue;
        selected.delete(id);
        removed = true;
      }
      if (removed) changed();
      else render();
    },
    busy: () => running,
    canSend: () => tracker !== null,
    run
  };
}
