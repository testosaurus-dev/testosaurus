import { analysisSwitchedOff } from './console-inbox-analysis';
import type { InboxLivePort } from './console-inbox-live';
import { issueDisplayId, issueTitle } from './console-issue-model';
import type { ConsoleScreenContext, ConsoleToastHandle } from './console-screen';
import { el } from './dom';
import { momentCard } from './moment';
import type { MomentCard } from './moment';
import { fetchIssues } from './submissions-api';
import type { ListItem } from './submissions-api';
import { button } from './ui';

export interface FirstReportDeps {
  ctx: ConsoleScreenContext;
  list: InboxLivePort;
  open(id: string): void;
  signal: AbortSignal;
  onFailure(error: unknown): void;
}

export interface FirstReport {
  waiting(): boolean;
  refresh(items: ReadonlyArray<ListItem>): void;
  destroy(): void;
}

type Remembered = 'pending' | 'seen';

const POLL_MS = 5000;
const PREVIEW_LIMIT = 80;
const RUNNING: ReadonlySet<string> = new Set(['pending', 'processing']);
const ORDER = { sort: 'created', dir: 'asc', perPage: '1' } as const;

const storageKey = (projectId: string): string => `testosaurus.firstReportSeen.${projectId}`;

function readRemembered(projectId: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(projectId));
  } catch {
    return null;
  }
}

function remember(projectId: string, value: Remembered): void {
  try {
    window.localStorage.setItem(storageKey(projectId), value);
  } catch {
    return;
  }
}

function previewOf(row: ListItem): string {
  const text = issueTitle({ title: null, raw_preview: row.raw_preview });
  return text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}…` : text;
}

function firstReportBody(row: ListItem, analysisOff: boolean): string {
  if (row.distill_state === 'done') {
    const sorted = [row.severity, row.category ? `[${row.category}]` : null].filter((part): part is string => Boolean(part)).join(' ');
    return `Testo sorted it: ${sorted ? `${sorted}, ` : ''}“${issueTitle(row)}”.`;
  }
  if (row.distill_state && RUNNING.has(row.distill_state) && !(analysisOff && row.distill_state === 'pending')) return `Testo is reading it now: “${previewOf(row)}”.`;
  return `A tester wrote: “${previewOf(row)}”.`;
}

export function startFirstReport(deps: FirstReportDeps, appHasReports: boolean): FirstReport {
  const { ctx, list, signal } = deps;
  const projectId = ctx.projectId;
  let destroyed = false;
  let waiting = false;
  let timer: number | undefined;
  let toast: ConsoleToastHandle | null = null;
  let shown: { row: ListItem; card: MomentCard; wrapper: HTMLElement } | null = null;

  const copyLine = async (line: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(line);
      if (!destroyed) ctx.toast('copied the line for claude code', 'done');
    } catch {
      if (!destroyed) ctx.toast("Couldn't copy the line.", 'error');
    }
  };

  const secondaryAction = (row: ListItem): HTMLElement | null => {
    if (ctx.isMember()) return null;
    return button({
      label: 'Let Claude Code fix it',
      variant: 'ink-secondary',
      onClick: () => {
        const agent = ctx.status.snapshot().agent;
        if (agent === null || agent.kind === 'none') {
          ctx.go({ page: 'settings', section: 'agent' });
          return;
        }
        void copyLine(`Fix Testosaurus issue ${shown?.row.issue_id ?? row.issue_id ?? row.id} and record the fix with record_fix.`);
      }
    });
  };

  const showCard = (row: ListItem): void => {
    if (projectId === null) return;
    const wrapper = el('div', { class: 'cxm-moment' });
    const actions: HTMLElement[] = [
      button({
        label: 'Open it',
        hint: '⏎',
        variant: 'ink-primary',
        onClick: () => {
          deps.open(row.id);
          card.dismiss();
        }
      })
    ];
    const secondary = secondaryAction(row);
    if (secondary) actions.push(secondary);
    const card: MomentCard = momentCard({
      pose: 'big-find',
      eyebrow: 'first report',
      headline: 'First report in.',
      body: firstReportBody(row, analysisSwitchedOff(projectId)),
      actions,
      signal: true,
      onDismiss: () => {
        remember(projectId, 'seen');
        wrapper.remove();
        if (shown?.wrapper === wrapper) shown = null;
      }
    });
    wrapper.append(card.element);
    list.momentSlot.replaceChildren(wrapper);
    shown = { row, card, wrapper };
  };

  const arrived = async (row: ListItem): Promise<void> => {
    if (projectId === null) return;
    remember(projectId, 'pending');
    try {
      await list.reload(null);
    } catch (error) {
      deps.onFailure(error);
    }
    if (destroyed) return;
    waiting = false;
    void ctx.status.refresh();
    showCard(row);
    toast = ctx.toast(`first report received · ${issueDisplayId(row)}`, 'agent', {
      action: {
        label: 'open',
        run: () => {
          deps.open(row.id);
          shown?.card.dismiss();
        }
      }
    });
  };

  const poll = async (): Promise<void> => {
    timer = undefined;
    if (destroyed || projectId === null) return;
    if (!document.hidden) {
      try {
        const response = await fetchIssues({ project: projectId, ...ORDER }, signal);
        if (destroyed) return;
        const row = response.items[0];
        if (response.total > 0 && row) {
          await arrived(row);
          return;
        }
      } catch (error) {
        deps.onFailure(error);
        if (destroyed) return;
      }
    }
    timer = window.setTimeout(() => void poll(), POLL_MS);
  };

  const showRemembered = async (): Promise<void> => {
    if (projectId === null || readRemembered(projectId) !== 'pending') return;
    try {
      const response = await fetchIssues({ project: projectId, ...ORDER }, signal);
      const row = response.items[0];
      if (!destroyed && row) showCard(row);
    } catch (error) {
      deps.onFailure(error);
    }
  };

  if (projectId !== null && !signal.aborted) {
    if (appHasReports) {
      void showRemembered();
    } else {
      waiting = true;
      timer = window.setTimeout(() => void poll(), POLL_MS);
    }
  }

  return {
    waiting: () => waiting,
    refresh: (items) => {
      if (!shown) return;
      const current = shown;
      const row = items.find((candidate) => candidate.id === current.row.id);
      if (!row) return;
      const body = current.card.element.querySelector('.moment-body');
      const text = firstReportBody(row, analysisSwitchedOff(projectId));
      if (body && body.textContent !== text) body.textContent = text;
      current.row = row;
    },
    destroy: () => {
      destroyed = true;
      window.clearTimeout(timer);
      timer = undefined;
      toast?.dismiss();
    }
  };
}
