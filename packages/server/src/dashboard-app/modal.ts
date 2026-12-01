import { shadow } from './state';

export type ModalSize = 'confirm' | 'form';
export type ModalTone = 'danger' | 'neutral';
export type ModalCloseReason = 'confirm' | 'cancel' | 'dismiss';

export interface ModalLabels {
  close: string;
  cancel: string;
  confirm: string;
  actionFailed: string;
}

export interface TypeToConfirm {
  name: string;
  label?: string;
  reason?: string;
}

export interface ModalOptions {
  title: string;
  body: Node[];
  labels: ModalLabels;
  onConfirm: () => void | Promise<unknown>;
  eyebrow?: string;
  art?: Node;
  size?: ModalSize;
  tone?: ModalTone;
  typeToConfirm?: TypeToConfirm;
  host?: ShadowRoot;
  opener?: HTMLElement | null;
  overlayId?: string;
  idPrefix?: string;
  panelClass?: string;
  onClose?: (reason: ModalCloseReason) => void;
}

export interface ModalHandle {
  overlay: HTMLElement;
  panel: HTMLElement;
  confirmButton: HTMLButtonElement;
  cancelButton: HTMLButtonElement;
  setError: (message: string) => void;
  setBlocked: (reason: string | null) => void;
  close: () => void;
}

export const DEFAULT_TYPE_TO_CONFIRM_REASON = 'type the name to confirm';
export const ESC_HINT = 'esc';

const TAB_STOPS = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIELDS = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';
const KEEPS_LIVE_REGION = new Set(['cx-toasts', 'announcer', 'cx-toast-status', 'cx-toast-alert']);

let modalCount = 0;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, children: Array<Node | string> = []): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  for (const child of children) node.append(child);
  return node;
}

function tabStops(overlay: HTMLElement): HTMLElement[] {
  return Array.from(overlay.querySelectorAll<HTMLElement>(TAB_STOPS)).filter((node) => !node.closest('[hidden]'));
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

function makeBackgroundInert(host: ShadowRoot, overlay: HTMLElement): () => void {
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

export function openModal(options: ModalOptions): ModalHandle {
  const host = options.host ?? shadow;
  modalCount += 1;
  const prefix = options.idPrefix ?? `modal-${modalCount}`;
  const ids = {
    title: `${prefix}-title`,
    body: `${prefix}-body`,
    confirm: `${prefix}-ok`,
    cancel: `${prefix}-cancel`,
    input: `${prefix}-name`,
    error: `${prefix}-error`,
    reason: `${prefix}-reason`
  };
  const active = host.activeElement;
  const opener = options.opener !== undefined ? options.opener : active instanceof HTMLElement ? active : null;
  const tone = options.tone ?? 'neutral';
  const typed = options.typeToConfirm;
  const expected = typed ? typed.name.trim() : null;

  const closeButton = make('button', { type: 'button', class: 'mdl-close', 'aria-label': options.labels.close }, [make('span', { 'aria-hidden': 'true' }, ['×'])]);
  const heading = make('div', { class: 'mdl-heading' }, [
    ...(options.eyebrow ? [make('div', { class: 'mdl-eyebrow' }, [options.eyebrow])] : []),
    make('h2', { id: ids.title, class: 'mdl-title' }, [options.title])
  ]);
  const header = make('div', { class: 'mdl-header' }, [heading, closeButton]);

  const input = expected === null ? null : make('input', { type: 'text', id: ids.input, class: 'mdl-input', placeholder: expected, autocomplete: 'off', spellcheck: 'false' });
  const typedField = input && expected !== null
    ? make('div', { class: 'mdl-field' }, [make('label', { for: ids.input, class: 'mdl-field-label' }, [typed?.label ?? `Type ${expected} to confirm`]), input])
    : null;
  const bodyNodes: Node[] = [];
  if (options.art) bodyNodes.push(make('div', { class: 'mdl-art' }, [options.art]));
  bodyNodes.push(...options.body);
  if (typedField) bodyNodes.push(typedField);
  const body = make('div', { id: ids.body, class: 'mdl-body' }, bodyNodes);

  const error = make('div', { id: ids.error, class: 'error mdl-error', role: 'alert' });
  const reasonText = make('span', { id: ids.reason, class: 'mdl-reason', hidden: '' });
  const cancelButton = make('button', { type: 'button', id: ids.cancel, class: 'mdl-btn mdl-btn-secondary', 'aria-keyshortcuts': 'Escape' }, [
    options.labels.cancel,
    make('span', { class: 'mdl-hint', 'aria-hidden': 'true' }, [ESC_HINT])
  ]);
  const confirmButton = make('button', { type: 'button', id: ids.confirm, class: `mdl-btn ${tone === 'danger' ? 'mdl-btn-danger' : 'mdl-btn-primary'}` }, [options.labels.confirm]);
  const footer = make('div', { class: 'mdl-footer modal-actions' }, [reasonText, cancelButton, confirmButton]);

  const panel = make('div', { class: `mdl ${options.size === 'form' ? 'mdl-form' : 'mdl-confirm'}${options.panelClass ? ` ${options.panelClass}` : ''}` }, [header, body, error, footer]);
  const overlay = make('div', {
    ...(options.overlayId ? { id: options.overlayId } : {}),
    class: 'mdl-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': ids.title,
    'aria-describedby': ids.body,
    tabindex: '-1'
  }, [panel]);

  let blockedReason: string | null = null;
  let working = false;
  let closed = false;

  const refresh = (): void => {
    const blocked = blockedReason !== null;
    const inert = blocked || working;
    if (inert) confirmButton.setAttribute('aria-disabled', 'true');
    else confirmButton.removeAttribute('aria-disabled');
    if (working) confirmButton.setAttribute('aria-busy', 'true');
    else confirmButton.removeAttribute('aria-busy');
    if (blocked && !working) {
      confirmButton.setAttribute('aria-describedby', ids.reason);
      reasonText.textContent = blockedReason;
      reasonText.hidden = false;
    } else {
      confirmButton.removeAttribute('aria-describedby');
      reasonText.textContent = '';
      reasonText.hidden = true;
    }
  };

  const syncTyped = (): void => {
    if (input === null || expected === null) return;
    blockedReason = input.value.trim() === expected ? null : typed?.reason ?? DEFAULT_TYPE_TO_CONFIRM_REASON;
    refresh();
  };

  const restoreBackground = makeBackgroundInert(host, overlay);

  const close = (reason: ModalCloseReason = 'dismiss'): void => {
    if (closed) return;
    closed = true;
    restoreBackground();
    overlay.remove();
    if (opener?.isConnected) opener.focus();
    options.onClose?.(reason);
  };

  const confirm = async (): Promise<void> => {
    if (blockedReason !== null || working || closed) return;
    working = true;
    error.textContent = '';
    refresh();
    try {
      await options.onConfirm();
      close('confirm');
    } catch (failure) {
      error.textContent = failure instanceof Error ? failure.message : options.labels.actionFailed;
    } finally {
      working = false;
      refresh();
    }
  };

  input?.addEventListener('input', syncTyped);
  input?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void confirm();
    }
  });
  closeButton.addEventListener('click', () => close('dismiss'));
  cancelButton.addEventListener('click', () => close('cancel'));
  confirmButton.addEventListener('click', () => void confirm());
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close('dismiss');
  });
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      wrapTab(event, overlay);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close('dismiss');
    }
  });

  syncTyped();
  host.append(overlay);
  (body.querySelector<HTMLElement>(FIELDS) ?? cancelButton).focus();

  return {
    overlay,
    panel,
    confirmButton,
    cancelButton,
    setError: (message) => { error.textContent = message; },
    setBlocked: (reason) => {
      blockedReason = reason;
      refresh();
    },
    close: () => close('dismiss')
  };
}
