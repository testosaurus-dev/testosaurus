import { watchMedia } from './console-dom';
import { visibleRetry } from './console-inbox-keys';
import { issuePaneProvider, mountIssuePage } from './console-issue-detail';
import type { IssueActions, IssueDetailHost, IssueNav, IssuePageLayout, IssueRef, IssueView } from './console-issue-detail';
import type { ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { PANE_MIN_WIDTH, createSplitPane } from './split-pane';
import type { SplitPane } from './split-pane';
import type { ListItem } from './submissions-api';

export type InboxOpenMode = 'pane' | 'page' | 'phone';

export interface InboxListPort {
  rows(): ReadonlyArray<ListItem>;
  labelOf(id: string): string;
  position(id: string): { index: number; total: number } | null;
  neighbour(id: string, step: 1 | -1): string | null;
  sortLabel(): string;
  setOpenRow(id: string | null): void;
  focusRow(id: string | null): void;
  setHidden(hidden: boolean): void;
  loaded(): Promise<void>;
}

export interface InboxModesOptions {
  ctx: ConsoleScreenContext;
  host: IssueDetailHost;
  actions: IssueActions;
  list: InboxListPort;
  pageContainer: HTMLElement;
}

export interface InboxModes {
  open(id: string, from: 'list' | 'link'): void;
  close(): void;
  move(step: 1 | -1): boolean;
  syncItem(id: string | null): void;
  refreshPosition(): void;
  mode(): InboxOpenMode | null;
  openId(): string | null;
  view(): IssueView | null;
  activeRef(): IssueRef | null;
  onEscape(): boolean;
  titleLeaf(): string | null;
  destroy(): void;
}

const TITLE_LIMIT = 60;
const WIDE_QUERY = `(min-width: ${PANE_MIN_WIDTH}px)`;

const isWide = (): boolean => window.innerWidth >= PANE_MIN_WIDTH;

export function createInboxModes(options: InboxModesOptions): InboxModes {
  const { ctx, host, actions, list, pageContainer } = options;
  const layout: IssuePageLayout = ctx.narrow ? 'phone' : 'page';
  const life = new AbortController();
  let destroyed = false;
  let mode: InboxOpenMode | null = null;
  let openId: string | null = null;
  let pane: SplitPane | null = null;
  let paneView: IssueView | null = null;
  let pageView: IssueView | null = null;
  let pageAbort: AbortController | null = null;
  let pushed = false;
  let fromPane = false;
  let forward: { id: string; pushed: boolean } | null = null;
  let listReady = false;
  let positionMissed = false;
  let refocusId: string | null = null;
  let listHidden = false;
  let immersive = false;

  pageContainer.classList.add('cxm-page');
  pageContainer.hidden = true;

  const changed = (): void => ctx.chromeChanged();

  let shownRef = '';
  const refKey = (): string => {
    const view = currentView()?.ref() ?? null;
    const ref = view !== null && view.submissionId === openId ? view : null;
    const retry = visibleRetry(ctx.frame) !== null;
    return ref === null ? `|${retry}` : [ref.submissionId, ref.status, ref.fixState, ref.prUrl ?? '', ref.loadFailed === true, retry].join('|');
  };
  const refWatch = new MutationObserver(() => {
    if (destroyed || mode === null) return;
    const key = refKey();
    if (key === shownRef) return;
    shownRef = key;
    changed();
  });
  refWatch.observe(pageContainer, { childList: true, subtree: true });

  const focusIsIdle = (): boolean => {
    const root = ctx.screen.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    if (!active || active === document.body || active === document.documentElement) return true;
    return active instanceof HTMLInputElement && ctx.screen.contains(active) && active.value === '';
  };

  const returnFocus = (id: string): void => {
    refocusId = listReady ? null : id;
    list.focusRow(id);
  };

  const setListHidden = (hidden: boolean): void => {
    if (listHidden === hidden) return;
    listHidden = hidden;
    list.setHidden(hidden);
  };

  const setImmersive = (on: boolean): void => {
    if (immersive === on) return;
    immersive = on;
    ctx.setImmersive(on);
  };

  const currentView = (): IssueView | null => (mode === 'pane' ? paneView : pageView);

  const ensurePane = (): SplitPane => {
    if (pane) return pane;
    const provider = issuePaneProvider(host, actions, {
      labelOf: (id) => list.labelOf(id),
      onView: (view) => {
        if (destroyed) return;
        if (view && view.ref()?.submissionId !== openId) return;
        paneView = view;
        changed();
      },
      openFullPage: (id) => openFullPage(id),
      close: () => close()
    });
    pane = createSplitPane(provider, { layout: ctx.frame, position: (id) => list.position(id), onRequestClose: () => close() });
    ctx.frame.append(pane.element);
    refWatch.observe(pane.element, { childList: true, subtree: true });
    return pane;
  };

  const navFor = (id: string, signal: AbortSignal): IssueNav => ({
    position: () => {
      if (!listReady) {
        positionMissed = true;
        return null;
      }
      return list.position(id);
    },
    sortLabel: () => list.sortLabel(),
    move: (step) => {
      if (!signal.aborted) move(step);
    },
    close: () => {
      if (!signal.aborted) close();
    }
  });

  const mountPage = (id: string): void => {
    pageAbort?.abort();
    const controller = new AbortController();
    pageAbort = controller;
    pageView = null;
    pageContainer.replaceChildren();
    pageContainer.dataset.layout = layout;
    pageContainer.hidden = false;
    setListHidden(true);
    setImmersive(layout === 'phone');
    const view = mountIssuePage(pageContainer, id, host, actions, navFor(id, controller.signal), { layout, label: list.labelOf(id), signal: controller.signal });
    pageView = view;
    view.focusHeading();
  };

  const unmountPage = (): void => {
    pageAbort?.abort();
    pageAbort = null;
    pageView = null;
    pageContainer.replaceChildren();
    pageContainer.hidden = true;
    delete pageContainer.dataset.layout;
    setListHidden(false);
    setImmersive(false);
  };

  const showPane = (id: string): void => {
    const instance = ensurePane();
    setListHidden(false);
    mode = 'pane';
    openId = id;
    paneView = null;
    list.setOpenRow(id);
    instance.open(id);
  };

  const showPage = (id: string): void => {
    mode = layout;
    openId = id;
    mountPage(id);
    list.setOpenRow(id);
  };

  const hidePane = (): void => {
    pane?.close();
    paneView = null;
  };

  const present = (id: string, kind: 'pane' | 'page'): void => {
    if (kind === 'pane') {
      if (mode === 'page' || mode === 'phone') unmountPage();
      showPane(id);
      return;
    }
    if (mode === 'pane') hidePane();
    showPage(id);
  };

  const tearDownViews = (): void => {
    if (mode === 'pane') hidePane();
    else unmountPage();
  };

  const openFullPage = (id: string): void => {
    if (destroyed) return;
    ctx.setParams({ id }, 'replace');
    fromPane = false;
    present(id, 'page');
    changed();
  };

  function close(): void {
    if (destroyed || mode === null || openId === null) return;
    const id = openId;
    tearDownViews();
    mode = null;
    openId = null;
    fromPane = false;
    forward = null;
    if (pushed) {
      pushed = false;
      forward = { id, pushed: true };
      window.history.back();
    } else {
      ctx.setParams({ id: null }, 'replace');
    }
    list.setOpenRow(null);
    returnFocus(id);
    changed();
  }

  function move(step: 1 | -1): boolean {
    if (destroyed || mode === null || openId === null) return false;
    const next = list.neighbour(openId, step);
    if (next === null) return false;
    ctx.setParams({ id: next }, 'replace');
    if (mode === 'pane') {
      openId = next;
      paneView = null;
      pane?.follow(next);
    } else {
      openId = next;
      mountPage(next);
    }
    list.setOpenRow(next);
    changed();
    return true;
  }

  const followTo = (id: string): void => {
    openId = id;
    if (mode === 'pane') {
      paneView = null;
      pane?.follow(id);
    } else {
      mountPage(id);
    }
    list.setOpenRow(id);
    changed();
  };

  const onWidth = (): void => {
    if (destroyed || mode === null || openId === null) return;
    const id = openId;
    if (mode === 'pane' && !isWide()) {
      fromPane = true;
      present(id, 'page');
      changed();
      return;
    }
    if (mode !== 'pane' && fromPane && isWide()) {
      fromPane = false;
      present(id, 'pane');
      changed();
    }
  };

  const onLoaded = (): void => {
    if (destroyed) return;
    listReady = true;
    if (mode !== null && openId !== null) list.setOpenRow(openId);
    const refocus = refocusId;
    refocusId = null;
    if (refocus !== null && mode === null && focusIsIdle()) list.focusRow(refocus);
    if (positionMissed) {
      positionMissed = false;
      pageView?.reload();
    }
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    life.abort();
    refWatch.disconnect();
    pageAbort?.abort();
    pageAbort = null;
    pageContainer.replaceChildren();
    pageContainer.hidden = true;
    delete pageContainer.dataset.layout;
    pane?.destroy();
    pane = null;
    setImmersive(false);
    mode = null;
    openId = null;
    paneView = null;
    pageView = null;
  };

  if (ctx.signal.aborted) destroyed = true;
  else {
    ctx.signal.addEventListener('abort', destroy, { once: true });
    life.signal.addEventListener('abort', () => ctx.signal.removeEventListener('abort', destroy), { once: true });
    watchMedia(WIDE_QUERY, onWidth, life.signal);
    void list.loaded().then(onLoaded, onLoaded);
  }

  return {
    open: (id, from) => {
      if (destroyed) return;
      if (from === 'link') {
        pushed = false;
        forward = null;
        fromPane = false;
        present(id, 'page');
        changed();
        return;
      }
      listReady = true;
      ctx.setParams({ id }, mode === null ? 'push' : 'replace');
      if (mode === null) pushed = true;
      forward = null;
      fromPane = false;
      present(id, mode === 'page' || mode === 'phone' || !isWide() ? 'page' : 'pane');
      changed();
    },
    close,
    move,
    syncItem: (id) => {
      if (destroyed) return;
      if (id === null) {
        if (mode === null || openId === null) return;
        const closed = openId;
        forward = { id: closed, pushed };
        tearDownViews();
        mode = null;
        openId = null;
        fromPane = false;
        list.setOpenRow(null);
        returnFocus(closed);
        changed();
        return;
      }
      if (id === openId) return;
      if (mode !== null) {
        followTo(id);
        return;
      }
      pushed = forward?.id === id ? forward.pushed : false;
      forward = null;
      present(id, isWide() ? 'pane' : 'page');
      changed();
    },
    refreshPosition: () => {
      if (destroyed || mode !== 'pane' || openId === null || !pane) return;
      const bar = pane.element.querySelector('.cx-pane-bar');
      if (!bar) return;
      const place = list.position(openId);
      const shown = bar.querySelector('.cx-pane-pos');
      if (!place) {
        shown?.remove();
        return;
      }
      const text = `${place.index + 1} of ${place.total}`;
      if (shown) {
        if (shown.textContent !== text) shown.textContent = text;
        return;
      }
      bar.querySelector('.cx-pane-id')?.after(el('span', { class: 'cx-pane-pos', text }));
    },
    mode: () => mode,
    openId: () => openId,
    view: () => currentView(),
    activeRef: () => {
      const ref = currentView()?.ref() ?? null;
      return ref !== null && ref.submissionId === openId ? ref : null;
    },
    onEscape: () => {
      if (destroyed || mode === null) return false;
      close();
      return true;
    },
    titleLeaf: () => {
      if (destroyed || mode === null || openId === null) return null;
      const view = currentView();
      const label = view ? view.displayId() : list.labelOf(openId);
      const title = view?.title();
      if (!title) return label;
      return `${label} ${title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT)}…` : title}`;
    },
    destroy
  };
}
