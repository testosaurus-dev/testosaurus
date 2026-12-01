import type { InboxLivePort } from './console-inbox-live';
import { plural } from './console-issue-model';
import type { ConsoleScreenContext, ConsoleToastHandle } from './console-screen';
import { fetchIssues, fetchSubmissions } from './submissions-api';
import type { ListItem } from './submissions-api';

export interface NewDataDeps {
  ctx: ConsoleScreenContext;
  list: InboxLivePort;
  signal: AbortSignal;
  holdOff(): boolean;
  onItems(items: ReadonlyArray<ListItem>): void;
  onFailure(error: unknown): void;
}

export interface NewData {
  destroy(): void;
}

const STEP_MS = 4000;
const GROWTH = 1.5;
const MAX_STEP_MS = 15000;
const BUDGET_MS = 180000;
const RUNNING: ReadonlySet<string> = new Set(['pending', 'processing']);

const isRunning = (row: ListItem): boolean => row.distill_state !== undefined && RUNNING.has(row.distill_state);

function sameRows(items: ReadonlyArray<ListItem>, rows: ReadonlyArray<ListItem>): boolean {
  return items.length === rows.length && items.every((entry, index) => entry.id === rows[index].id);
}

export function startNewData(deps: NewDataDeps): NewData {
  const { ctx, list, signal } = deps;
  let destroyed = false;
  let checking = false;
  let toast: ConsoleToastHandle | null = null;
  let notified: { base: string; found: string } | null = null;
  let timer: number | undefined;
  let step = STEP_MS;
  let started: number | null = null;
  let exhausted: string | null = null;

  const pendingKey = (): string =>
    list
      .rows()
      .filter(isRunning)
      .map((row) => row.id)
      .sort()
      .join(',');

  const announce = (message: string, replace: boolean): void => {
    if (toast?.isVisible()) {
      if (!replace) return;
      toast.dismiss();
    }
    toast = ctx.toast(message, 'agent', {
      action: {
        label: 'show',
        run: () => {
          exhausted = null;
          started = null;
          notified = null;
          list.reload(list.cursorId()).catch((error: unknown) => deps.onFailure(error));
        }
      }
    });
  };

  const check = async (): Promise<void> => {
    if (destroyed || checking || document.hidden || deps.holdOff() || list.totals() === null) return;
    checking = true;
    const signature = JSON.stringify(list.query());
    try {
      const response = await fetchIssues({ ...list.query().params, page: '1', perPage: '1' }, signal);
      const base = list.totals();
      if (destroyed || base === null || JSON.stringify(list.query()) !== signature) return;
      const reports = response.reportTotal - base.reportTotal;
      const issues = response.total - base.total;
      if (reports <= 0 && issues <= 0) return;
      const found = `${response.total}:${response.reportTotal}`;
      const baseKey = `${base.total}:${base.reportTotal}`;
      if (notified?.base === baseKey && notified.found === found) return;
      notified = { base: baseKey, found };
      const parts = [reports > 0 ? plural(reports, 'new report') : null, issues > 0 ? plural(issues, 'new issue') : null];
      announce(parts.filter((part): part is string => part !== null).join(' · '), true);
    } catch (error) {
      deps.onFailure(error);
    } finally {
      checking = false;
    }
  };

  const poll = async (): Promise<void> => {
    const query = list.query();
    const signature = JSON.stringify(query);
    try {
      const response = query.display === 'reports' ? await fetchSubmissions({ ...query.params }) : await fetchIssues({ ...query.params }, signal);
      if (destroyed || JSON.stringify(list.query()) !== signature) return;
      const rows = list.rows();
      deps.onItems(response.items);
      if (sameRows(response.items, rows)) {
        if (JSON.stringify(response.items) !== JSON.stringify(rows)) list.patchRows(response.items);
        return;
      }
      announce('list updated', false);
      exhausted = pendingKey();
      started = null;
    } catch (error) {
      deps.onFailure(error);
    }
  };

  const tick = async (): Promise<void> => {
    timer = undefined;
    if (destroyed) return;
    let next = STEP_MS;
    if (document.hidden) {
      if (started !== null) started += STEP_MS;
    } else {
      const key = pendingKey();
      if (key === '') {
        started = null;
        step = STEP_MS;
        exhausted = null;
      } else if (key === exhausted) {
        started = null;
      } else {
        if (exhausted !== null) {
          exhausted = null;
          started = null;
        }
        if (started === null) {
          started = Date.now();
          step = STEP_MS;
        }
        if (Date.now() - started > BUDGET_MS) {
          exhausted = key;
          started = null;
          step = STEP_MS;
        } else {
          await poll();
          if (destroyed) return;
          step = started === null ? STEP_MS : Math.min(MAX_STEP_MS, step * GROWTH);
          next = step;
        }
      }
    }
    timer = window.setTimeout(() => void tick(), next);
  };

  const off = ctx.status.subscribe(() => void check());
  timer = window.setTimeout(() => void tick(), STEP_MS);

  return {
    destroy: () => {
      destroyed = true;
      window.clearTimeout(timer);
      timer = undefined;
      off();
      toast?.dismiss();
    }
  };
}
