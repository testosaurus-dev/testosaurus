import type { Bulk } from './console-inbox-bulk';
import { buildHead, buildRow, fillRow } from './console-inbox-rows';
import type { HeadControl, RowEnv } from './console-inbox-rows';
import { issueDisplayId } from './console-issue-model';
import { statusWord } from './console-inbox-query';
import type { InboxState } from './console-inbox-query';
import { el } from './dom';
import { PANE_MIN_WIDTH } from './split-pane';
import { rovingList } from './roving-list';
import type { ListItem } from './submissions-api';

export const FOLD_MAX_WIDTH = 1439;

export interface ListShow {
  state: InboxState;
  rows: ListItem[];
  total: number;
  agentKnown: boolean;
  switchLink: { lead: string; link: string; href: string } | null;
  onPage(page: number): void;
}

export interface ListPlacement {
  keepId?: string | null;
  index?: number | null;
  focus?: boolean;
}

export interface ListOptions {
  signal: AbortSignal;
  frame: HTMLElement;
  region: HTMLElement;
  narrow: boolean;
  bulk: Bulk;
  letterKeys(): boolean;
  analysisOff(): boolean;
  href(id: string): string;
  onOpen(id: string): void;
  onMoved(id: string): void;
  focusFilter(): void;
}

export interface ListView {
  rows(): ReadonlyArray<ListItem>;
  show(data: ListShow, placement: ListPlacement): void;
  clear(): void;
  repaint(patch?: Partial<ListShow>): void;
  patchRows(items: ReadonlyArray<ListItem>): void;
  cursorId(): string | null;
  cursorRow(): ListItem | null;
  setCursor(id: string): void;
  setOpenRow(id: string | null): void;
  focusRow(id: string | null): void;
  moveCursor(step: 1 | -1): boolean;
  syncSelection(): void;
  refold(): void;
  labelOf(id: string): string;
  position(id: string): { index: number; total: number } | null;
  neighbour(id: string, step: 1 | -1): string | null;
  hasFocus(): boolean;
  pageIds(): string[];
}

function activeOf(node: Node): Element | null {
  const root = node.getRootNode();
  return root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
}

export function createList(options: ListOptions): ListView {
  const { region, bulk } = options;
  const listEl = el('div', { class: 'cxi-list' });
  listEl.setAttribute('role', 'list');
  let shown: ListShow | null = null;
  let rows: ReadonlyArray<ListItem> = [];
  let openId: string | null = null;
  let folded = false;
  let head: HeadControl | null = null;
  let rowNodes: HTMLElement[] = [];

  const links = (): HTMLElement[] => Array.from(listEl.querySelectorAll<HTMLElement>('a.cxi-link'));
  const linkOf = (id: string): HTMLElement | null => links().find((link) => link.dataset.id === id) ?? null;
  const indexOf = (id: string): number => rows.findIndex((row) => row.id === id);

  const syncChecks = (): void => {
    const current = roving.current()?.dataset.id ?? null;
    for (const row of rowNodes) row.querySelector('input.cxi-check-input')?.setAttribute('tabindex', row.dataset.id === current ? '0' : '-1');
  };

  const roving = rovingList({
    container: listEl,
    items: links,
    keyOf: (item) => item.dataset.id ?? '',
    letterKeys: options.letterKeys,
    onMove: (item) => {
      syncChecks();
      if (item.dataset.id) options.onMoved(item.dataset.id);
    },
    signal: options.signal
  });

  const computeFolded = (): boolean => {
    if (options.narrow || shown === null || shown.state.display === 'reports') return false;
    return options.frame.hasAttribute('data-pane-open') && window.innerWidth >= PANE_MIN_WIDTH && window.innerWidth <= FOLD_MAX_WIDTH;
  };

  const env = (): RowEnv => {
    const state = shown!.state;
    return {
      display: state.display,
      ranked: state.display === 'issues' && state.sort === 'impact',
      offset: (state.page - 1) * state.perPage,
      agentKnown: shown!.agentKnown,
      narrow: options.narrow,
      folded,
      analysisOff: options.analysisOff(),
      now: Date.now(),
      href: options.href
    };
  };

  const fillAt = (index: number): void => {
    const row = rows[index];
    fillRow(rowNodes[index], env(), row, index, row.id === openId);
  };

  const syncSelection = (): void => {
    let selected = 0;
    rows.forEach((row, index) => {
      const on = bulk.has(row.id);
      if (on) selected += 1;
      const input = rowNodes[index]?.querySelector<HTMLInputElement>('input.cxi-check-input');
      if (input) input.checked = on;
      rowNodes[index]?.toggleAttribute('data-selected', on);
    });
    if (head) {
      head.selectAll.checked = rows.length > 0 && selected === rows.length;
      head.selectAll.indeterminate = selected > 0 && selected < rows.length;
    }
  };

  const makeHead = (): HeadControl => {
    const state = shown!.state;
    const control = buildHead({ display: state.display, ranked: state.display === 'issues' && state.sort === 'impact', agentKnown: shown!.agentKnown, narrow: options.narrow, folded });
    control.selectAll.addEventListener('change', () => bulk.selectAll(rows.map((row) => row.id), control.selectAll.checked));
    return control;
  };

  const renderHead = (): void => {
    if (shown === null) return;
    const next = makeHead();
    if (head && head.root.parentNode === region) head.root.replaceWith(next.root);
    head = next;
  };

  const endLine = (data: ListShow): HTMLElement => {
    const { state, total } = data;
    const end = el('div', { class: 'cxi-end' });
    if (state.page * state.perPage >= total) end.append(el('span', { class: 'cxi-end-count', text: `— end · ${total} of ${total} ${statusWord(state)}` }));
    if (data.switchLink) {
      const link = el('a', { class: 'cxi-end-link', href: data.switchLink.href, text: data.switchLink.link });
      link.setAttribute('data-cx-nav', 'exact');
      const sort = el('span', { class: 'cxi-end-sort' });
      sort.append(document.createTextNode(`${data.switchLink.lead} · `), link);
      end.append(sort);
    }
    return end;
  };

  const pager = (data: ListShow): HTMLElement | null => {
    const { state, total } = data;
    if (total <= state.perPage) return null;
    const first = (state.page - 1) * state.perPage + 1;
    const last = Math.min(total, state.page * state.perPage);
    const lastPage = Math.ceil(total / state.perPage);
    const step = (id: string, label: string, target: number, enabled: boolean): HTMLButtonElement => {
      const node = el('button', { id, class: 'cxi-pager-button', text: label });
      node.setAttribute('type', 'button');
      if (!enabled) node.setAttribute('aria-disabled', 'true');
      node.addEventListener('click', () => {
        if (enabled) data.onPage(target);
      });
      return node;
    };
    const nav = el('nav', { class: 'cxi-pager', 'aria-label': 'Pages' }, [
      step('inbox-prev', '‹ prev', state.page - 1, state.page > 1),
      el('span', { class: 'cxi-sep', 'aria-hidden': 'true', text: '·' }),
      el('span', { class: 'cxi-pager-range', text: `${first}–${last} of ${total}` }),
      el('span', { class: 'cxi-sep', 'aria-hidden': 'true', text: '·' }),
      step('inbox-next', 'next ›', state.page + 1, state.page < lastPage)
    ]);
    return nav;
  };

  const placeCursor = (placement: ListPlacement): void => {
    if (rows.length === 0) return;
    let target = placement.keepId && indexOf(placement.keepId) >= 0 ? placement.keepId : null;
    if (target === null && placement.index !== undefined && placement.index !== null) target = rows[Math.min(Math.max(placement.index, 0), rows.length - 1)].id;
    if (target === null) target = rows[0].id;
    setCursor(target);
  };

  function setCursor(id: string): void {
    const link = linkOf(id);
    if (!link) return;
    roving.sync();
    link.dispatchEvent(new Event('focusin', { bubbles: true }));
    syncChecks();
  }

  const hasFocus = (): boolean => {
    const active = activeOf(listEl);
    return active !== null && listEl.contains(active);
  };

  const show = (data: ListShow, placement: ListPlacement): void => {
    const hadFocus = hasFocus() || (placement.focus === true);
    shown = data;
    rows = data.rows;
    folded = computeFolded();
    rowNodes = rows.map(() => buildRow());
    listEl.replaceChildren(...rowNodes);
    rows.forEach((_row, index) => fillAt(index));
    head = makeHead();
    const state = data.state;
    const parts: HTMLElement[] = [head.root, listEl, endLine(data)];
    const paging = pager(data);
    if (paging) parts.push(paging);
    region.replaceChildren(...parts);
    region.dataset.display = state.display;
    region.toggleAttribute('data-ranked', state.display === 'issues' && state.sort === 'impact');
    region.toggleAttribute('data-fold', folded);
    placeCursor(placement);
    syncSelection();
    if (hadFocus && rows.length > 0) {
      const target = roving.current();
      if (target && !(activeOf(listEl) && listEl.contains(activeOf(listEl)!))) target.focus();
    }
  };

  listEl.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.classList.contains('cxi-check-input')) return;
    const id = input.closest<HTMLElement>('.cxi-row')?.dataset.id;
    if (id) bulk.set(id, input.checked);
  });

  listEl.addEventListener('click', (event) => {
    const target = event.target;
    const link = target instanceof Element ? target.closest<HTMLElement>('a.cxi-link') : null;
    if (!link || !link.dataset.id) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setCursor(link.dataset.id);
    options.onOpen(link.dataset.id);
  });

  listEl.addEventListener('focusin', syncChecks);

  let revealPending = false;
  let revealFrame = 0;

  const reveal = (): void => {
    if (openId !== null) linkOf(openId)?.closest('.cxi-row')?.scrollIntoView({ block: 'nearest' });
  };

  const refold = (): void => {
    if (shown === null) return;
    const next = computeFolded();
    if (next !== folded) {
      folded = next;
      region.toggleAttribute('data-fold', folded);
      rows.forEach((_row, index) => fillAt(index));
      renderHead();
      syncSelection();
    }
    if (revealPending) reveal();
  };

  const revealOpenRow = (): void => {
    refold();
    revealPending = true;
    window.cancelAnimationFrame(revealFrame);
    revealFrame = window.requestAnimationFrame(() => {
      revealPending = false;
    });
    reveal();
  };

  return {
    rows: () => rows,
    show,
    clear: () => {
      shown = null;
      rows = [];
      rowNodes = [];
      head = null;
      folded = false;
      listEl.replaceChildren();
    },
    repaint: (patch) => {
      if (shown === null) return;
      show({ ...shown, ...patch }, { keepId: roving.current()?.dataset.id ?? null });
    },
    patchRows: (items) => {
      rows = items;
      if (shown) shown = { ...shown, rows: [...items] };
      rows.forEach((_row, index) => fillAt(index));
      syncSelection();
      syncChecks();
    },
    cursorId: () => (rows.length === 0 ? null : roving.current()?.dataset.id ?? null),
    cursorRow: () => {
      const id = roving.current()?.dataset.id;
      return rows.find((row) => row.id === id) ?? null;
    },
    setCursor,
    setOpenRow: (id) => {
      const before = openId;
      openId = id;
      if (shown !== null) {
        for (const touched of [before, id]) {
          const index = touched === null ? -1 : indexOf(touched);
          if (index >= 0) fillAt(index);
        }
      }
      if (id !== null) {
        setCursor(id);
        revealOpenRow();
      } else {
        refold();
      }
    },
    focusRow: (id) => {
      const target = id !== null ? linkOf(id) : null;
      if (target) {
        roving.focusItem(target);
        return;
      }
      const cursor = roving.current();
      if (cursor && rows.length > 0) {
        roving.focusItem(cursor);
        return;
      }
      options.focusFilter();
    },
    moveCursor: (by) => {
      if (rows.length === 0) return false;
      if (!hasFocus()) {
        const current = roving.current();
        current?.focus();
        return current !== null;
      }
      return roving.move(by) !== null;
    },
    syncSelection,
    refold,
    labelOf: (id) => {
      const row = rows.find((candidate) => candidate.id === id);
      return issueDisplayId(row ?? { id });
    },
    position: (id) => {
      const index = indexOf(id);
      if (index < 0 || shown === null) return null;
      return { index: (shown.state.page - 1) * shown.state.perPage + index, total: shown.total };
    },
    neighbour: (id, step) => {
      const index = indexOf(id);
      if (index < 0) return null;
      return rows[index + step]?.id ?? null;
    },
    hasFocus,
    pageIds: () => rows.map((row) => row.id)
  };
}
