import { pillMenu } from './console-menu';
import type { PillMenu } from './console-menu';
import { effectiveSort } from './console-inbox-query';
import type { InboxDisplay, InboxSort, InboxState, InboxStatus } from './console-inbox-query';
import { el } from './dom';
import { button, kbd, segmented, setButtonLoading } from './ui';

export const FILTER_DEBOUNCE_MS = 250;

export interface ToolbarHandlers {
  onDisplay(display: InboxDisplay): void;
  onSort(sort: InboxSort): void;
  onSeverity(value: string): void;
  onCategory(value: string): void;
  onStatus(status: InboxStatus): void;
  onQuery(text: string): void;
  onExport(): void;
  onClearFix(): void;
}

export interface ToolbarCounts {
  issues: number | null;
  reports: number | null;
}

export interface Toolbar {
  root: HTMLElement;
  input: HTMLInputElement;
  exportButton: HTMLButtonElement;
  sync(state: InboxState, counts: ToolbarCounts): void;
  setExporting(on: boolean): void;
  closeMenus(): void;
  dispose(): void;
}

const ALL = 'all';

const ISSUE_SORTS = [
  { value: 'impact', label: 'priority ↓' },
  { value: 'created', label: 'last report' },
  { value: 'first', label: 'first seen' },
  { value: 'reports', label: 'reports' }
];

const REPORT_SORTS = [{ value: 'created', label: 'received' }];

const SEVERITIES = [ALL, 'critical', 'high', 'medium', 'low'].map((value) => ({ value, label: value }));
const CATEGORIES = [ALL, 'bug', 'confusing', 'idea', 'other'].map((value) => ({ value, label: value }));

const STATUSES: ReadonlyArray<{ value: InboxStatus; label: string }> = [
  { value: 'open', label: 'open' },
  { value: 'resolved', label: 'resolved' },
  { value: 'dismissed', label: 'dismissed' },
  { value: 'raised', label: 'sent to tracker' },
  { value: 'all', label: 'all' }
];

function setCount(node: HTMLElement, count: number | null): void {
  const target = node.querySelector('.ui-tab-count');
  if (target) target.textContent = count === null ? '' : String(count);
}

function focusedIn(node: Node): Element | null {
  const root = node.getRootNode();
  return root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
}

export function createToolbar(handlers: ToolbarHandlers): Toolbar {
  const display = segmented({
    label: 'show',
    options: [
      { value: 'issues', label: 'issues', count: '' },
      { value: 'reports', label: 'reports', count: '' }
    ],
    value: 'issues',
    onChange: (value) => handlers.onDisplay(value as InboxDisplay)
  });
  const sort = pillMenu({ id: 'inbox-sort', name: 'sort', options: ISSUE_SORTS, value: 'impact', onSelect: (value) => handlers.onSort(value as InboxSort) });
  const severity = pillMenu({ id: 'inbox-severity', name: 'severity', options: SEVERITIES, value: ALL, onSelect: (value) => handlers.onSeverity(value === ALL ? '' : value) });
  const category = pillMenu({ id: 'inbox-category', name: 'category', options: CATEGORIES, value: ALL, onSelect: (value) => handlers.onCategory(value === ALL ? '' : value) });
  const status = pillMenu({ id: 'inbox-status', name: 'status', options: [...STATUSES], value: 'open', onSelect: (value) => handlers.onStatus(value as InboxStatus) });
  const pills: PillMenu[] = [sort, severity, category, status];

  const input = el('input', { id: 'inbox-search', class: 'cxi-filter-input' });
  input.setAttribute('type', 'search');
  input.setAttribute('placeholder', '› filter');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('spellcheck', 'false');
  input.setAttribute('aria-keyshortcuts', '/');
  const label = el('label', { class: 'cxi-filter-label', text: 'filter' });
  label.setAttribute('for', 'inbox-search');
  const filter = el('div', { class: 'cxi-filter' }, [label, input, el('span', { class: 'cxi-filter-key', 'aria-hidden': 'true' }, [kbd('/')])]);
  let timer = 0;
  const typing = (): boolean => focusedIn(input) === input;
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => handlers.onQuery(input.value.trim()), FILTER_DEBOUNCE_MS);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    window.clearTimeout(timer);
    handlers.onQuery(input.value.trim());
  });

  const exportButton = button({ label: 'export', variant: 'ghost', hint: 'E', id: 'inbox-export', onClick: handlers.onExport });
  exportButton.classList.add('cxi-export');

  const chip = el('button', { class: 'cxi-chip', hidden: true });
  chip.setAttribute('type', 'button');
  chip.addEventListener('click', handlers.onClearFix);

  const root = el('div', { class: 'cxi-toolbar', 'aria-label': 'Inbox filters' });
  root.setAttribute('role', 'group');
  root.append(display.root, ...pills.map((pill) => pill.root), filter, chip, exportButton);

  return {
    root,
    input,
    exportButton,
    sync: (state, counts) => {
      display.setValue(state.display);
      setCount(display.buttons[0], counts.issues);
      setCount(display.buttons[1], counts.reports);
      sort.setOptions(state.display === 'reports' ? REPORT_SORTS : ISSUE_SORTS);
      sort.setValue(effectiveSort(state.display, state.sort));
      severity.setValue(state.severity === '' ? ALL : state.severity);
      category.setValue(state.category === '' ? ALL : state.category);
      status.setValue(state.status);
      if (!typing() && input.value.trim() !== state.q) input.value = state.q;
      chip.hidden = state.fix === null;
      if (state.fix) {
        chip.replaceChildren(el('span', { text: `fix ${state.fix}` }), el('span', { 'aria-hidden': 'true', text: '×' }));
        chip.setAttribute('aria-label', `Remove filter: fix ${state.fix}`);
      }
    },
    setExporting: (on) => setButtonLoading(exportButton, on),
    closeMenus: () => {
      for (const pill of pills) pill.close();
    },
    dispose: () => {
      window.clearTimeout(timer);
      for (const pill of pills) pill.close();
    }
  };
}
