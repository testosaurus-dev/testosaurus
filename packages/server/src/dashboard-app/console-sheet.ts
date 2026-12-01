import { el } from './dom';
import { shadow } from './state';

export type SheetVariant = 'dialog' | 'bottom';

export interface SheetOptions {
  title: string;
  body: Node[];
  footer?: Node[];
  variant?: SheetVariant;
  size?: 'default' | 'wide';
  eyebrow?: string;
  opener?: HTMLElement | null;
  host?: ShadowRoot;
  id?: string;
  onClose?: () => void;
}

export interface SheetHandle {
  overlay: HTMLElement;
  panel: HTMLElement;
  close(): void;
}

const TAB_STOPS = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const KEEPS_LIVE_REGION = new Set(['cx-toasts', 'announcer', 'cx-toast-status', 'cx-toast-alert']);

let sheetCount = 0;

function tabStops(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TAB_STOPS)).filter((node) => !node.closest('[hidden]'));
}

function wrapTab(event: KeyboardEvent, overlay: HTMLElement): void {
  const stops = tabStops(overlay);
  if (stops.length === 0) {
    event.preventDefault();
    overlay.focus();
    return;
  }
  const first = stops[0];
  const last = stops[stops.length - 1];
  const active = (overlay.getRootNode() as ShadowRoot | Document).activeElement;
  const inside = active !== null && overlay.contains(active);
  if (event.shiftKey) {
    if (active === first || !inside) {
      event.preventDefault();
      last.focus();
    }
    return;
  }
  if (active === last || !inside) {
    event.preventDefault();
    first.focus();
  }
}

function silenceBackground(host: ShadowRoot, overlay: HTMLElement): () => void {
  const silenced: Element[] = [];
  for (const child of Array.from(host.children)) {
    if (child === overlay || KEEPS_LIVE_REGION.has(child.id) || child.hasAttribute('inert')) continue;
    child.setAttribute('inert', '');
    silenced.push(child);
  }
  return () => {
    for (const child of silenced) child.removeAttribute('inert');
  };
}

export function openSheet(options: SheetOptions): SheetHandle {
  const host = options.host ?? shadow;
  sheetCount += 1;
  const id = options.id ?? `sheet-${sheetCount}`;
  const titleId = `${id}-title`;
  const variant: SheetVariant = options.variant ?? 'dialog';
  const active = host.activeElement;
  const opener = options.opener !== undefined ? options.opener : active instanceof HTMLElement ? active : null;

  const closeButton = el('button', { type: 'button', class: 'cx-sheet-close', 'aria-label': 'Close' }, [el('span', { 'aria-hidden': 'true', text: '×' })]);
  const heading = el('div', { class: 'cx-sheet-heading' }, [
    ...(options.eyebrow ? [el('p', { class: 'ui-eyebrow', text: options.eyebrow })] : []),
    el('h2', { id: titleId, class: 'cx-sheet-title', text: options.title })
  ]);
  const header = el('div', { class: 'cx-sheet-header' }, [heading, closeButton]);
  const body = el('div', { class: 'cx-sheet-body' });
  body.append(...options.body);
  const panelClasses = ['cx-sheet'];
  if (options.size === 'wide') panelClasses.push('cx-sheet-wide');
  if (variant === 'bottom') panelClasses.push('cx-sheet-bottom');
  const panel = el('div', { class: panelClasses.join(' ') }, [header, body]);
  if (options.footer && options.footer.length > 0) {
    const footer = el('div', { class: 'cx-sheet-footer' });
    footer.append(...options.footer);
    panel.append(footer);
  }
  const overlay = el('div', {
    id,
    class: 'cx-sheet-overlay',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
    'data-variant': variant
  }, [panel]);
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('tabindex', '-1');

  const restoreBackground = silenceBackground(host, overlay);
  let closed = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    restoreBackground();
    overlay.remove();
    if (opener?.isConnected) opener.focus();
    options.onClose?.();
  };

  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      wrapTab(event, overlay);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });

  host.append(overlay);
  (tabStops(body)[0] ?? closeButton).focus();

  return { overlay, panel, close };
}
