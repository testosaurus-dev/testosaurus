import { AuthError, fetchIssue, fetchIssues } from './api';
import type { IssueListItem } from './api';
import { el } from './dom';
import { getProjectsCache, shadow } from './state';
import { adoptBaseStyles } from './styles';
import { kbd, sevMeter } from './ui';
import type { Severity } from './ui';
import { readRecent, recordRecent } from './search-palette-recent';
import type { ConsoleReveal } from './console-routes';

export interface ConsoleGoTarget {
  id: string;
  label: string;
  context: string;
  keywords: ReadonlyArray<string>;
  run: () => void;
}

export interface ConsoleAction {
  id: string;
  label: string;
  keywords: ReadonlyArray<string>;
  hint?: string;
  run: () => void;
}

export interface PaletteHost {
  goTargets: () => ConsoleGoTarget[];
  actions: () => ConsoleAction[];
  suggestedIds: () => ReadonlyArray<string>;
  openIssue: (id: string, projectId: string | null) => void;
  searchAllText: (query: string) => void;
  recentKey: string;
  onAuthError: () => void;
}

export interface SearchPalette {
  open: (opener?: HTMLElement | null) => boolean;
  canOpen: () => boolean;
  close: () => void;
  isOpen: () => boolean;
}

interface Row {
  key: string;
  primary: string;
  primaryClass: 'cx-palette-label' | 'cx-palette-title';
  secondary: string | null;
  hint: string;
  hintOnActive: boolean;
  severity: Severity | null;
  counted: boolean;
  run: () => void;
}

interface Note {
  kind: 'loading' | 'error';
  text: string;
}

interface Group {
  key: string;
  heading: string | null;
  label: string;
  note: Note | null;
  rows: Row[];
}

interface RemoteState {
  query: string;
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: IssueListItem[];
  total: number;
}

const ICON_SEARCH = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>`;

const DEBOUNCE_MS = 200;
const MIN_REMOTE_QUERY = 2;
const GROUP_LIMIT = 5;
const SUGGESTED_LIMIT = 4;
const RECENT_PAGE_PREFIX = 'recent:page:';
const ANCHOR_GAP = 8;
const VIEWPORT_MARGIN = 16;
const PANEL_MAX_WIDTH = 640;
const PHONE_MAX_WIDTH = 640;
const ENTER_HINT = '⏎';
const REVEAL_TIMEOUT_MS = 10_000;
const MODAL_OPEN = '[aria-modal="true"]:not(#sidebar)';
const OTHER_MODAL = '[aria-modal="true"]:not(#sidebar):not(#search-palette)';
const SEVERITIES: ReadonlyArray<string> = ['critical', 'high', 'medium', 'low'];
const IDLE: RemoteState = { query: '', status: 'idle', items: [], total: 0 };

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function findRevealTarget(view: HTMLElement, reveal: ConsoleReveal): HTMLElement | null {
  if ('selector' in reveal) {
    const found = view.querySelector<HTMLElement>(reveal.selector);
    return found && !found.closest('[hidden]') ? found : null;
  }
  const wanted = typeof reveal.heading === 'string' ? [reveal.heading] : reveal.heading;
  const headings = Array.from(view.querySelectorAll<HTMLElement>('h2, h3'));
  for (const text of wanted) {
    const found = headings.find((heading) => heading.textContent === text && !heading.closest('[hidden]'));
    if (found) return found;
  }
  return null;
}

function bringIntoView(target: HTMLElement): void {
  const card = target.closest<HTMLElement>('.section-card, .panel');
  (card ?? target).scrollIntoView?.({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  if (!target.matches('input, select, textarea, button, a[href]')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

let cancelPendingReveal: (() => void) | null = null;

export function revealWhenRendered(reveal: ConsoleReveal | null): void {
  cancelPendingReveal?.();
  const view = shadow.getElementById('view');
  if (!reveal || !view) return;
  const focusAtStart = shadow.activeElement;
  const userMovedOn = (): boolean => {
    if (shadow.querySelector(MODAL_OPEN)) return true;
    const focus = shadow.activeElement;
    return focus !== null && focus !== focusAtStart && focus !== view && focus.isConnected;
  };
  const attempt = (): boolean => {
    if (userMovedOn()) return true;
    const target = findRevealTarget(view, reveal);
    if (!target) return false;
    bringIntoView(target);
    return true;
  };
  if (attempt()) return;
  const observer = new MutationObserver(() => { if (attempt()) stop(); });
  const timer = setTimeout(() => stop(), REVEAL_TIMEOUT_MS);
  function stop(): void {
    observer.disconnect();
    clearTimeout(timer);
    if (cancelPendingReveal === stop) cancelPendingReveal = null;
  }
  cancelPendingReveal = stop;
  observer.observe(view, { childList: true, subtree: true });
}

function isApplePlatform(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

function severityOf(value: string | null): Severity | null {
  return value !== null && SEVERITIES.includes(value) ? (value as Severity) : null;
}

export function buildConsoleSearchTrigger(): HTMLButtonElement {
  const apple = isApplePlatform();
  return el('button', {
    id: 'global-search',
    type: 'button',
    class: 'cx-search-trigger',
    title: apple ? '⌘ K' : 'ctrl K',
    'aria-haspopup': 'dialog',
    'aria-keyshortcuts': apple ? 'Meta+K' : 'Control+K'
  }, [
    el('span', { class: 'cx-search-prompt', 'aria-hidden': 'true', text: '›' }),
    el('span', { class: 'cx-search-text', text: 'search issues or run a command' }),
    el('span', { class: 'cx-search-keys', 'aria-hidden': 'true' }, apple ? [kbd('⌘'), kbd('K')] : [kbd('ctrl'), kbd('K')]),
    el('span', { class: 'cx-search-icon', innerHTML: ICON_SEARCH })
  ]);
}

function queryWords(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function wordScore(word: string, label: string, context: string, keywords: ReadonlyArray<string>): number {
  if (label.startsWith(word)) return 8;
  if (queryWords(label).some((part) => part.startsWith(word))) return 6;
  if (label.includes(word)) return 4;
  if (keywords.some((keyword) => keyword.toLowerCase().startsWith(word))) return 3;
  if (context.includes(word)) return 1;
  return 0;
}

function matchConsoleTargets<T extends { label: string; context?: string; keywords: ReadonlyArray<string> }>(targets: ReadonlyArray<T>, query: string): T[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const scored: Array<{ target: T; score: number; order: number }> = [];
  targets.forEach((target, order) => {
    const label = target.label.toLowerCase();
    const context = (target.context ?? '').toLowerCase();
    let score = 0;
    for (const word of words) {
      const part = wordScore(word, label, context, target.keywords);
      if (part === 0) return;
      score += part;
    }
    scored.push({ target, score, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((entry) => entry.target);
}

export function createSearchPalette(host: PaletteHost): SearchPalette {
  let dialog: HTMLElement | null = null;
  let panel: HTMLElement;
  let field: HTMLInputElement;
  let list: HTMLElement;
  let status: HTMLElement;
  let closeButton: HTMLButtonElement;
  let opener: HTMLElement | null = null;
  let remote: RemoteState = IDLE;
  let rows: Row[] = [];
  let optionElements: HTMLElement[] = [];
  let active = 0;
  let userMoved = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function close(restore: 'cancel' | 'activate' = 'cancel'): void {
    if (!dialog) return;
    controller?.abort();
    clearTimeout(timer);
    window.removeEventListener('resize', reposition);
    dialog.remove();
    dialog = null;
    remote = IDLE;
    const target = opener;
    opener = null;
    if (target?.isConnected) target.focus();
    else if (restore === 'activate') shadow.getElementById('view')?.focus();
  }

  function reposition(): void {
    if (!dialog) return;
    const rect = opener?.isConnected ? opener.getBoundingClientRect() : null;
    const width = window.innerWidth;
    if (!rect || rect.width <= 0 || width <= PHONE_MAX_WIDTH) {
      panel.style.removeProperty('top');
      panel.style.removeProperty('left');
      panel.removeAttribute('data-anchored');
      return;
    }
    const panelWidth = Math.min(PANEL_MAX_WIDTH, width - 2 * VIEWPORT_MARGIN);
    const centred = rect.left + rect.width / 2 - panelWidth / 2;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(centred, width - VIEWPORT_MARGIN - panelWidth));
    panel.style.top = `${rect.bottom + ANCHOR_GAP}px`;
    panel.style.left = `${left}px`;
    panel.setAttribute('data-anchored', '');
  }

  function goRow(target: ConsoleGoTarget): Row {
    return {
      key: `go:${target.id}`,
      primary: target.label,
      primaryClass: 'cx-palette-label',
      secondary: target.context,
      hint: ENTER_HINT,
      hintOnActive: true,
      severity: null,
      counted: true,
      run: () => {
        recordRecent({ kind: 'page', key: target.id, label: target.label, context: target.context }, undefined, host.recentKey);
        target.run();
      }
    };
  }

  function actionRow(action: ConsoleAction): Row {
    return { key: `action:${action.id}`, primary: action.label, primaryClass: 'cx-palette-label', secondary: null, hint: action.hint ?? '', hintOnActive: false, severity: null, counted: true, run: action.run };
  }

  function projectName(projectId: string | null): string {
    return getProjectsCache().find((project) => project.id === projectId)?.name ?? '';
  }

  function recordAndOpen(id: string, projectId: string | null, title: string, severity: string | null): void {
    recordRecent({ kind: 'issue', id, projectId, title, severity }, undefined, host.recentKey);
    host.openIssue(id, projectId);
  }

  function openIssueItem(item: IssueListItem, title: string): void {
    const matches = getProjectsCache().filter((project) => project.name === item.project);
    if (matches.length === 1 || !item.issue_id) {
      recordAndOpen(item.id, matches.length === 1 ? matches[0].id : null, title, item.severity);
      return;
    }
    void fetchIssue(item.issue_id).then(
      (detail) => recordAndOpen(item.id, detail.issue.projectId, title, item.severity),
      (err: unknown) => {
        if (err instanceof AuthError) host.onAuthError();
        else recordAndOpen(item.id, null, title, item.severity);
      }
    );
  }

  function issueRow(item: IssueListItem): Row {
    const title = item.title ?? (item.raw_preview || 'Feedback awaiting analysis');
    return {
      key: `issue:${item.id}`,
      primary: title,
      primaryClass: 'cx-palette-title',
      secondary: null,
      hint: item.project,
      hintOnActive: false,
      severity: severityOf(item.severity),
      counted: true,
      run: () => openIssueItem(item, title)
    };
  }

  function recentRows(goTargets: ConsoleGoTarget[]): Row[] {
    const result: Row[] = [];
    for (const entry of readRecent(undefined, host.recentKey)) {
      if (entry.kind === 'page') {
        const target = goTargets.find((candidate) => candidate.id === entry.key);
        if (target) result.push({ ...goRow(target), key: `${RECENT_PAGE_PREFIX}${entry.key}` });
      } else if (entry.projectId === null || getProjectsCache().some((project) => project.id === entry.projectId)) {
        result.push({
          key: `recent:issue:${entry.id}`,
          primary: entry.title,
          primaryClass: 'cx-palette-title',
          secondary: null,
          hint: projectName(entry.projectId),
          hintOnActive: false,
          severity: severityOf(entry.severity),
          counted: true,
          run: () => recordAndOpen(entry.id, entry.projectId, entry.title, entry.severity)
        });
      }
    }
    return result.slice(0, GROUP_LIMIT);
  }

  function suggestedRows(goTargets: ConsoleGoTarget[], actions: ConsoleAction[], shownPages: ReadonlySet<string>): Row[] {
    const result: Row[] = [];
    for (const id of host.suggestedIds()) {
      if (result.length === SUGGESTED_LIMIT) break;
      const target = goTargets.find((candidate) => candidate.id === id);
      if (target) {
        if (!shownPages.has(target.id)) result.push(goRow(target));
        continue;
      }
      const action = actions.find((candidate) => candidate.id === id);
      if (action) result.push(actionRow(action));
    }
    return result;
  }

  function showAllRow(key: string, primary: string, query: string, counted: boolean): Row {
    return { key, primary, primaryClass: 'cx-palette-label', secondary: null, hint: ENTER_HINT, hintOnActive: counted, severity: null, counted, run: () => host.searchAllText(query) };
  }

  function issuesGroup(text: string): Group | null {
    const base = { key: 'issues', heading: 'issues', label: 'issues' };
    if (text.length < MIN_REMOTE_QUERY) return null;
    if (remote.query !== text || remote.status === 'idle' || remote.status === 'loading') return { ...base, note: { kind: 'loading', text: 'searching…' }, rows: [] };
    if (remote.status === 'error') return { ...base, note: { kind: 'error', text: 'Couldn\'t search reports. Try again in a moment.' }, rows: [] };
    if (remote.items.length === 0) return null;
    const issues = remote.items.slice(0, GROUP_LIMIT).map(issueRow);
    if (remote.total > GROUP_LIMIT) issues.push(showAllRow('issues:all', `show all ${remote.total} matches in the inbox`, text, true));
    return { ...base, note: null, rows: issues };
  }

  function remoteSettled(text: string): boolean {
    return text.length < MIN_REMOTE_QUERY || (remote.query === text && (remote.status === 'ready' || remote.status === 'error'));
  }

  function buildGroups(text: string): { groups: Group[]; empty: boolean } {
    const goTargets = host.goTargets();
    const actions = host.actions();
    const groups: Group[] = [];
    const add = (key: string, heading: string, groupRows: Row[]): void => {
      if (groupRows.length) groups.push({ key, heading, label: heading, note: null, rows: groupRows });
    };
    if (!text) {
      const recent = recentRows(goTargets);
      const shownPages = new Set(recent.filter((row) => row.key.startsWith(RECENT_PAGE_PREFIX)).map((row) => row.key.slice(RECENT_PAGE_PREFIX.length)));
      add('recent', 'recent', recent);
      add('suggested', 'suggested', suggestedRows(goTargets, actions, shownPages));
      return { groups, empty: false };
    }
    const issues = issuesGroup(text);
    if (issues) groups.push(issues);
    add('go-to', 'go to', matchConsoleTargets(goTargets, text).slice(0, GROUP_LIMIT).map(goRow));
    add('actions', 'actions', matchConsoleTargets(actions, text).slice(0, GROUP_LIMIT).map(actionRow));
    const empty = !groups.some((group) => group.rows.length > 0) && remoteSettled(text);
    return { groups, empty };
  }

  function buildOption(row: Row, index: number): HTMLElement {
    const children: HTMLElement[] = [];
    if (row.severity) children.push(sevMeter(row.severity));
    children.push(el('span', { class: row.primaryClass, text: row.primary }));
    if (row.secondary) children.push(el('span', { class: 'cx-palette-context', text: row.secondary }));
    children.push(el('span', { class: row.hint === ENTER_HINT ? 'cx-palette-hint cx-palette-enter' : 'cx-palette-hint', text: row.hintOnActive ? '' : row.hint }));
    const option = el('div', { id: `search-option-${index}`, class: 'cx-palette-option', role: 'option', 'aria-selected': 'false' }, children);
    option.addEventListener('mousemove', () => {
      if (active === index) return;
      userMoved = true;
      setActive(index, false);
    });
    option.addEventListener('click', (event) => {
      event.stopPropagation();
      activate(index);
    });
    return option;
  }

  function buildGroup(group: Group, start: number): HTMLElement {
    const headingId = `search-heading-${group.key}`;
    const children: HTMLElement[] = [];
    if (group.heading) children.push(el('div', { id: headingId, class: 'cx-palette-eyebrow', 'aria-hidden': 'true', text: group.heading }));
    if (group.note) children.push(el('p', { class: `cx-palette-note ${group.note.kind}`, text: group.note.text }));
    if (group.rows.length) {
      const items = group.rows.map((row, offset) => {
        const option = buildOption(row, start + offset);
        optionElements.push(option);
        return option;
      });
      children.push(el('div', { role: 'group', ...(group.heading ? { 'aria-labelledby': headingId } : { 'aria-label': group.label }) }, items));
    }
    return el('div', { class: 'cx-palette-group', role: 'presentation' }, children);
  }

  function matchCount(): number {
    return rows.filter((row) => row.counted).length;
  }

  function statusText(loading: boolean): string {
    if (loading) return 'searching…';
    const count = matchCount();
    return count === 1 ? '1 match' : `${count} matches`;
  }

  function render(retain: boolean): void {
    const text = field.value.trim();
    const pinned = retain && userMoved ? rows[active]?.key : undefined;
    const { groups, empty } = buildGroups(text);
    if (empty) groups.push({ key: 'fallback', heading: null, label: 'Search all report text', note: null, rows: [showAllRow('fallback:all', `› search all report text for “${text}”`, text, false)] });
    rows = groups.flatMap((group) => group.rows);
    optionElements = [];
    let start = 0;
    const built = groups.map((group) => {
      const element = buildGroup(group, start);
      start += group.rows.length;
      return element;
    });
    if (empty) built.splice(built.length - 1, 0, el('p', { class: 'cx-palette-empty', text: `No issues, pages or actions match “${text}”.` }));
    list.replaceChildren(...built);
    const kept = pinned ? rows.findIndex((row) => row.key === pinned) : -1;
    if (kept < 0) userMoved = false;
    field.setAttribute('aria-expanded', String(rows.length > 0));
    status.textContent = statusText(text.length >= MIN_REMOTE_QUERY && remote.status === 'loading' && remote.query === text);
    setActive(kept >= 0 ? kept : 0, kept >= 0);
  }

  function syncDescendant(): void {
    const current = optionElements[active];
    if (!current) {
      field.removeAttribute('aria-activedescendant');
      list.removeAttribute('aria-activedescendant');
      return;
    }
    field.setAttribute('aria-activedescendant', current.id);
    if (shadow.activeElement === list) list.setAttribute('aria-activedescendant', current.id);
    else list.removeAttribute('aria-activedescendant');
  }

  function setActive(index: number, scroll: boolean): void {
    active = index;
    optionElements.forEach((option, position) => {
      const selected = position === index;
      option.setAttribute('aria-selected', String(selected));
      option.classList.toggle('is-active', selected);
      const hint = option.querySelector('.cx-palette-hint');
      if (hint && rows[position]?.hintOnActive) hint.textContent = selected ? rows[position].hint : '';
    });
    syncDescendant();
    if (scroll) optionElements[index]?.scrollIntoView?.({ block: 'nearest' });
  }

  function move(step: number): void {
    if (rows.length === 0) return;
    userMoved = true;
    setActive((active + step + rows.length) % rows.length, true);
  }

  function jump(index: number): void {
    if (rows.length === 0) return;
    userMoved = true;
    setActive(index, true);
  }

  function activate(index: number): void {
    const row = rows[index];
    if (!row) return;
    close('activate');
    row.run();
  }

  async function runSearch(text: string): Promise<void> {
    const own = new AbortController();
    controller = own;
    try {
      const response = await fetchIssues({ q: text, perPage: String(GROUP_LIMIT) }, own.signal);
      if (own.signal.aborted) return;
      remote = { query: text, status: 'ready', items: response.items, total: response.total };
    } catch (err) {
      if (own.signal.aborted) return;
      if (err instanceof AuthError) {
        close();
        host.onAuthError();
        return;
      }
      remote = { query: text, status: 'error', items: [], total: 0 };
    }
    render(true);
  }

  function onInput(): void {
    const text = field.value.trim();
    const changed = text !== remote.query;
    if (changed) {
      controller?.abort();
      clearTimeout(timer);
      if (text.length >= MIN_REMOTE_QUERY) {
        remote = { query: text, status: 'loading', items: [], total: 0 };
        timer = setTimeout(() => void runSearch(text), DEBOUNCE_MS);
      } else {
        remote = IDLE;
      }
    }
    render(!changed);
  }

  function onFieldKey(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activate(active);
    }
  }

  function onListKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      jump(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      jump(rows.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activate(active);
    }
  }

  function cycleFocus(event: KeyboardEvent): void {
    const stops: HTMLElement[] = [field, list, closeButton];
    const at = stops.findIndex((stop) => stop === shadow.activeElement);
    const next = at < 0 ? 0 : (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
    event.preventDefault();
    stops[next].focus();
  }

  function canOpen(): boolean {
    return dialog === null && shadow.querySelector(OTHER_MODAL) === null;
  }

  function open(openerOverride?: HTMLElement | null): boolean {
    if (!canOpen()) return false;
    opener = openerOverride ?? (shadow.activeElement instanceof HTMLElement ? shadow.activeElement : null);
    remote = IDLE;
    rows = [];
    active = 0;
    userMoved = false;
    field = el('input', {
      id: 'search-palette-input', class: 'cx-palette-input', type: 'text', role: 'combobox', autocomplete: 'off', spellcheck: false,
      placeholder: 'search issues, pages and actions', 'aria-label': 'search issues, pages and actions',
      'aria-autocomplete': 'list', 'aria-expanded': 'true', 'aria-controls': 'search-palette-list'
    });
    list = el('div', { id: 'search-palette-list', class: 'cx-palette-list', role: 'listbox', 'aria-label': 'Results' });
    list.setAttribute('tabindex', '0');
    status = el('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    closeButton = el('button', { type: 'button', class: 'cx-palette-close', 'aria-label': 'Close search' }, [kbd('esc'), el('span', { class: 'cx-palette-close-touch', 'aria-hidden': 'true', text: '×' })]);
    panel = el('div', { class: 'cx-palette-panel' }, [
      el('div', { class: 'cx-palette-header' }, [el('span', { class: 'cx-palette-prompt', 'aria-hidden': 'true', text: '›' }), field, closeButton]),
      list,
      status
    ]);
    const root = el('div', { id: 'search-palette', class: 'cx-palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search and commands' }, [panel]);
    dialog = root;
    root.addEventListener('click', (event) => { if (event.target === root) close(); });
    root.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') cycleFocus(event);
      else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    });
    closeButton.addEventListener('click', () => close());
    list.addEventListener('mousedown', (event) => event.preventDefault());
    list.addEventListener('keydown', onListKey);
    list.addEventListener('focus', syncDescendant);
    list.addEventListener('blur', syncDescendant);
    field.addEventListener('input', onInput);
    field.addEventListener('keydown', onFieldKey);
    window.addEventListener('resize', reposition);
    void adoptBaseStyles(shadow);
    shadow.append(root);
    reposition();
    render(false);
    field.focus();
    return true;
  }

  return { open, canOpen, close: () => close(), isOpen: () => dialog !== null };
}
