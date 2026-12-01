import { el } from './dom';
import { openModal } from './modal';
import { setNavigationGuard } from './state';
import { tag } from './ui';

const SAVED_LABEL = '✓ saved';
const SAVED_CLEAR_MS = 2000;
const CODE_SPAN = /`([^`]+)`/g;

let idCounter = 0;

function uniqueId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export interface CardOptions {
  heading: string;
  description?: string;
  tag?: string;
  id?: string;
  tone?: 'default' | 'danger';
  level?: 2 | 3;
  children?: Node[];
  footer?: Node[];
}

export function card(options: CardOptions): HTMLElement {
  const base = options.id ?? uniqueId('cxk-card');
  const headingId = `${base}-heading`;
  const heading = el(options.level === 2 ? 'h2' : 'h3', { id: headingId, class: 'cxk-card-heading', text: options.heading });
  const head = el('div', { class: 'cxk-card-head' }, [heading]);
  if (options.tag) head.append(tag(options.tag, ''));
  const section = el('section', { id: base, class: options.tone === 'danger' ? 'cxk-card cxk-card-danger' : 'cxk-card', 'aria-labelledby': headingId }, [head]);
  if (options.description) section.append(el('p', { class: 'cxk-card-description', text: options.description }));
  if (options.children && options.children.length > 0) {
    const body = el('div', { class: 'cxk-card-body' });
    body.append(...options.children);
    section.append(body);
  }
  if (options.footer && options.footer.length > 0) {
    const footer = el('div', { class: 'cxk-card-footer' });
    footer.append(...options.footer);
    section.append(footer);
  }
  return section;
}

export interface TableColumn<T> {
  key: string;
  label: string;
  cell: (row: T) => Node | string;
  align?: 'start' | 'end';
}

export interface DataTableOptions<T> {
  label: string;
  columns: TableColumn<T>[];
  rows: T[];
  empty: string;
  rowKey: (row: T) => string;
}

export function dataTable<T>(options: DataTableOptions<T>): HTMLElement {
  const table = el('table', { class: 'cxk-table' });
  table.append(el('caption', { class: 'cxk-sr', text: options.label }));
  const headRow = el('tr');
  for (const column of options.columns) {
    const th = el('th', { class: column.align === 'end' ? 'cxk-end' : '', text: column.label });
    th.setAttribute('scope', 'col');
    th.dataset.col = column.key;
    headRow.append(th);
  }
  table.append(el('thead', {}, [headRow]));
  const body = el('tbody');
  if (options.rows.length === 0) {
    const cell = el('td', { class: 'cxk-table-empty', text: options.empty });
    cell.setAttribute('colspan', String(Math.max(1, options.columns.length)));
    body.append(el('tr', {}, [cell]));
  }
  for (const row of options.rows) {
    const tr = el('tr');
    tr.dataset.key = options.rowKey(row);
    for (const column of options.columns) {
      const td = el('td', { class: column.align === 'end' ? 'cxk-end' : '' });
      td.dataset.label = column.label;
      td.dataset.col = column.key;
      const content = column.cell(row);
      if (typeof content === 'string') td.textContent = content;
      else td.append(content);
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(body);
  return el('div', { class: 'cxk-table-wrap' }, [table]);
}

export interface DisclosureOptions {
  summary: string;
  tag?: string;
  open?: boolean;
  id?: string;
  children: Node[];
  onToggle?: (open: boolean) => void;
}

export function disclosure(options: DisclosureOptions): HTMLDetailsElement {
  const details = el('details', { class: 'cxk-disclosure' });
  if (options.id) details.id = options.id;
  const summary = el('summary', { class: 'cxk-disclosure-summary' }, [
    el('span', { class: 'cxk-chevron', 'aria-hidden': 'true', text: '▸' }),
    el('span', { class: 'cxk-disclosure-label', text: options.summary })
  ]);
  if (options.tag) summary.append(tag(options.tag, ''));
  const body = el('div', { class: 'cxk-disclosure-body' });
  body.append(...options.children);
  details.append(summary, body);
  if (options.open) details.open = true;
  let last = details.open;
  details.addEventListener('toggle', () => {
    if (details.open === last) return;
    last = details.open;
    options.onToggle?.(details.open);
  });
  return details;
}

export interface ToggleRowOptions {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

export interface ToggleRow {
  root: HTMLElement;
  input: HTMLInputElement;
  checked(): boolean;
  set(checked: boolean): void;
}

export function toggleRow(options: ToggleRowOptions): ToggleRow {
  const input = el('input', { id: options.id, class: 'cxk-toggle-input' });
  input.setAttribute('type', 'checkbox');
  input.checked = options.checked;
  input.disabled = options.disabled === true;
  const label = el('label', { class: 'cxk-toggle-label', text: options.label });
  label.setAttribute('for', options.id);
  const root = el('div', { class: 'cxk-toggle' }, [input, label]);
  if (options.hint) {
    const hintId = `${options.id}-hint`;
    root.append(el('p', { id: hintId, class: 'cxk-toggle-hint', text: options.hint }));
    input.setAttribute('aria-describedby', hintId);
  }
  input.addEventListener('change', () => options.onChange?.(input.checked));
  return {
    root,
    input,
    checked: () => input.checked,
    set: (checked) => {
      input.checked = checked;
    }
  };
}

export interface StatusLine {
  element: HTMLParagraphElement;
  saved(text?: string): void;
  info(text: string): void;
  error(message: string): void;
  clear(): void;
}

export function statusLine(): StatusLine {
  const element = el('p', { class: 'cxk-status' });
  let timer = 0;
  const write = (text: string, role: 'status' | 'alert', tone: string): void => {
    window.clearTimeout(timer);
    element.setAttribute('role', role);
    element.dataset.tone = tone;
    element.textContent = text;
  };
  const clear = (): void => {
    window.clearTimeout(timer);
    element.textContent = '';
    delete element.dataset.tone;
  };
  return {
    element,
    saved: (text = SAVED_LABEL) => {
      write(text, 'status', 'saved');
      timer = window.setTimeout(clear, SAVED_CLEAR_MS);
    },
    info: (text) => write(text, 'status', 'info'),
    error: (message) => write(`✗ ${message}`, 'alert', 'error'),
    clear
  };
}

export type ScopeKind = 'app' | 'account' | 'you';

export function scopeLabel(kind: ScopeKind, name: string | null): string {
  if (kind === 'app') return name ? `this app · ${name.toLowerCase()}` : 'this app';
  if (kind === 'account') return `account · ${name ?? 'all apps'}`;
  return name ? `you · ${name}` : 'you';
}

export function keyValueRows(rows: ReadonlyArray<readonly [string, Node | string]>): HTMLDListElement {
  const list = el('dl', { class: 'cxk-kv' });
  for (const [term, value] of rows) {
    const definition = el('dd', { class: 'cxk-kv-value' });
    if (typeof value === 'string') definition.textContent = value;
    else definition.append(value);
    list.append(el('dt', { class: 'cxk-kv-term', text: term }), definition);
  }
  return list;
}

export function richText(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  let last = 0;
  for (const match of text.matchAll(CODE_SPAN)) {
    if (match.index > last) fragment.append(document.createTextNode(text.slice(last, match.index)));
    fragment.append(el('code', { class: 'cxk-code', text: match[1] }));
    last = match.index + match[0].length;
  }
  if (last < text.length) fragment.append(document.createTextNode(text.slice(last)));
  return fragment;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = el('a', { href: url });
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export interface LeaveGuard {
  setDirty(key: string, dirty: boolean): void;
  isDirty(): boolean;
  dispose(): void;
}

export function createLeaveGuard(signal: AbortSignal): LeaveGuard {
  const dirty = new Set<string>();

  const guard = (proceed: () => void): void => {
    openModal({
      eyebrow: 'unsaved changes',
      title: 'Leave without saving?',
      body: [el('p', { text: 'You have changes on this page that are not saved.' })],
      labels: { close: 'Close', cancel: 'stay', confirm: 'discard changes', actionFailed: 'Could not leave this page.' },
      tone: 'neutral',
      onConfirm: () => undefined,
      onClose: (reason) => {
        if (reason === 'confirm') proceed();
      }
    });
  };

  const dispose = (): void => {
    dirty.clear();
    setNavigationGuard(null);
  };

  signal.addEventListener('abort', dispose, { once: true });

  return {
    setDirty: (key, isDirty) => {
      if (signal.aborted) return;
      if (isDirty) dirty.add(key);
      else dirty.delete(key);
      setNavigationGuard(dirty.size > 0 ? guard : null);
    },
    isDirty: () => dirty.size > 0,
    dispose
  };
}
