import { shadow } from './state';
import { openModal } from './modal';
import { adoptBaseStyles } from './styles';

export type El = HTMLElement;

export function formatDate(iso: string, options: { utc?: boolean; short?: boolean } = {}): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(options.short ? {} : { year: 'numeric' }), ...(options.utc ? { timeZone: 'UTC' } : {}) });
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = sameYear
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return day + ', ' + date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function formatMonth(period: string | Date): string {
  const [year, month] = typeof period === 'string' ? period.split('-').map(Number) : [period.getUTCFullYear(), period.getUTCMonth() + 1];
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const MICROS_PER_EURO = 1_000_000;

export function formatEuros(micros: number): string {
  if (!Number.isFinite(micros) || micros <= 0) return '€0';
  if (micros % MICROS_PER_EURO === 0) return `€${micros / MICROS_PER_EURO}`;
  if (micros % 10_000 === 0) return `€${(micros / MICROS_PER_EURO).toFixed(2)}`;
  return `€${(micros / MICROS_PER_EURO).toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function formatSignedEuros(micros: number): string {
  if (!Number.isFinite(micros)) return '€0.00';
  if (micros < 0) return `−€${(Math.ceil(Math.abs(micros) / 10_000) / 100).toFixed(2)}`;
  return `€${(micros / MICROS_PER_EURO).toFixed(2)}`;
}

function applyProp(node: HTMLElement, k: string, v: unknown): void {
  if (k === 'text') { node.textContent = String(v); return; }
  if (k === 'class') { node.className = String(v); return; }
  if (k === 'style') { node.setAttribute('style', String(v)); return; }
  if (k.startsWith('data-') || k.startsWith('aria-')) { node.setAttribute(k, String(v)); return; }
  (node as unknown as Record<string, unknown>)[k] = v;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { text?: string; class?: string; style?: string; [k: string]: unknown } = {},
  children: El[] = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) applyProp(node, k, v);
  for (const child of children) node.appendChild(child);
  return node;
}


export type StatusTone = 'error' | 'success' | 'pending';

export function setStatus(status: HTMLElement | null, message: string, tone: StatusTone): void {
  if (!status) return;
  status.textContent = message;
  status.className = `${tone === 'pending' ? 'muted' : tone} status-line`;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<unknown>;
  details?: string[];
  note?: string;
  typedName?: string;
}

const COPIED_MS = 2000;

export function announcer(): HTMLElement {
  let node = shadow.getElementById('announcer');
  if (!node) {
    node = el('div', { id: 'announcer', class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    shadow.append(node);
  }
  return node;
}

export function announce(message: string): void {
  const node = announcer();
  node.textContent = message;
  window.setTimeout(() => { if (node.textContent === message) node.textContent = ''; }, COPIED_MS * 2);
}

const copiedTimers = new WeakMap<HTMLElement, number>();

export function flashCopied(target: HTMLElement): void {
  window.clearTimeout(copiedTimers.get(target));
  const original = target.dataset.copyLabel ?? target.textContent ?? '';
  target.dataset.copyLabel = original;
  if (!target.style.minWidth) {
    const width = target.offsetWidth;
    if (width > 0) target.style.minWidth = `${width}px`;
  }
  target.textContent = 'Copied';
  if (target.getAttribute('role') !== 'status') announce('Copied to clipboard');
  copiedTimers.set(target, window.setTimeout(() => {
    if (target.textContent === 'Copied') target.textContent = original;
    delete target.dataset.copyLabel;
    target.style.minWidth = '';
    copiedTimers.delete(target);
  }, COPIED_MS));
}

export function showConfirmModal(opts: ConfirmOptions): void {
  void adoptBaseStyles(shadow);
  const expected = opts.typedName?.trim() ?? null;
  openModal({
    overlayId: 'detail',
    idPrefix: 'confirm',
    panelClass: 'card',
    title: opts.title,
    body: [
      el('p', { text: opts.message }),
      ...(opts.details ? [el('ul', { class: 'confirm-details' }, opts.details.map((item) => el('li', { text: item })))] : []),
      ...(opts.note ? [el('p', { class: 'muted', text: opts.note })] : [])
    ],
    labels: { close: 'Close', cancel: 'Cancel', confirm: opts.confirmLabel, actionFailed: 'Action failed.' },
    tone: 'danger',
    typeToConfirm: expected === null ? undefined : { name: expected, label: `Type "${expected}" to confirm.` },
    onConfirm: opts.onConfirm
  });
}
