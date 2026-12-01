import { startNewData } from './console-inbox-live-data';
import { startFirstReport } from './console-inbox-live-first';
import type { ConsoleScreenContext } from './console-screen';
import { AuthError } from './http';
import type { ListItem } from './submissions-api';

export interface InboxQuery {
  display: 'issues' | 'reports';
  params: Readonly<Record<string, string>>;
}

export interface InboxLivePort {
  query(): InboxQuery;
  totals(): { total: number; reportTotal: number } | null;
  rows(): ReadonlyArray<ListItem>;
  reload(keepId: string | null): Promise<void>;
  patchRows(items: ReadonlyArray<ListItem>): void;
  cursorId(): string | null;
  momentSlot: HTMLElement;
}

export interface InboxLiveOptions {
  ctx: ConsoleScreenContext;
  list: InboxLivePort;
  appHasReports: boolean;
  open(id: string): void;
}

export interface InboxLive {
  destroy(): void;
}

export function startInboxLive(options: InboxLiveOptions): InboxLive {
  const { ctx, list } = options;
  const life = new AbortController();
  let destroyed = false;
  let stopFirst: () => void = () => undefined;
  let stopData: () => void = () => undefined;

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    life.abort();
    stopFirst();
    stopData();
  };

  const onFailure = (error: unknown): void => {
    if (!(error instanceof AuthError) || destroyed) return;
    ctx.onAuthError();
    destroy();
  };

  if (ctx.signal.aborted) {
    destroyed = true;
    return { destroy };
  }
  ctx.signal.addEventListener('abort', destroy, { once: true });
  life.signal.addEventListener('abort', () => ctx.signal.removeEventListener('abort', destroy), { once: true });

  const first = startFirstReport({ ctx, list, open: options.open, signal: life.signal, onFailure }, options.appHasReports);
  stopFirst = first.destroy;
  const data = startNewData({ ctx, list, signal: life.signal, holdOff: first.waiting, onItems: first.refresh, onFailure });
  stopData = data.destroy;

  return { destroy };
}
