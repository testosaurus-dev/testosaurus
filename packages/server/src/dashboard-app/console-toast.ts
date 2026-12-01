import type { ConsoleToastAction, ConsoleToastHandle, ConsoleToastOptions, ConsoleToastTone } from './console-screen';
import { el } from './dom';
import type { KeyBinding } from './keyboard';

type SlotName = 'status' | 'alert';

interface Entry {
  message: string;
  tone: ConsoleToastTone | undefined;
  options: ConsoleToastOptions;
  slot: SlotName;
  element: HTMLElement | null;
  shown: boolean;
  done: boolean;
  stop: (() => void) | null;
  returnTo: Element | null;
}

interface Slot {
  queue: Entry[];
  current: Entry | null;
  frame: number | null;
}

const GLYPHS: Record<ConsoleToastTone, string> = { done: '✓', agent: '●', error: '✗' };
const STACK_ID = 'cx-toasts';
const LIFT_VAR = '--cx-toasts-h';
const REGION_IDS: Record<SlotName, string> = { status: 'cx-toast-status', alert: 'cx-toast-alert' };
const MIN_MS = 5000;
const BASE_MS = 2000;
const PER_WORD_MS = 80;

let mountedRoot: ShadowRoot | null = null;
let sizeWatch: ResizeObserver | null = null;
const slots: Record<SlotName, Slot> = {
  status: { queue: [], current: null, frame: null },
  alert: { queue: [], current: null, frame: null }
};

export function consoleToastDuration(message: string): number {
  const words = message.split(/\s+/).filter(Boolean).length;
  return Math.max(MIN_MS, BASE_MS + words * PER_WORD_MS);
}

function syncLift(): void {
  const root = mountedRoot;
  const stack = root?.getElementById(STACK_ID);
  const host = root?.host;
  if (!stack || !(host instanceof HTMLElement)) return;
  const height = Math.ceil(stack.getBoundingClientRect().height);
  if (height > 0) host.style.setProperty(LIFT_VAR, `${height}px`);
  else host.style.removeProperty(LIFT_VAR);
}

function resetSlots(): void {
  for (const slot of Object.values(slots)) {
    for (const entry of [...slot.queue, ...(slot.current ? [slot.current] : [])]) {
      entry.done = true;
      entry.shown = false;
      entry.stop?.();
    }
    if (slot.frame !== null) window.cancelAnimationFrame(slot.frame);
    slot.queue = [];
    slot.current = null;
    slot.frame = null;
  }
}

export function mountConsoleToasts(root: ShadowRoot): void {
  if (mountedRoot !== root || root.getElementById(STACK_ID) === null) resetSlots();
  mountedRoot = root;
  let anchor: Element | null = root.querySelector('.cx-shell');
  const ensure = (id: string, make: () => HTMLElement): void => {
    const found = root.getElementById(id);
    if (found) {
      anchor = found;
      return;
    }
    const node = make();
    if (anchor) anchor.after(node);
    else root.append(node);
    anchor = node;
  };
  ensure(STACK_ID, () => el('div', { id: STACK_ID }));
  sizeWatch?.disconnect();
  sizeWatch = null;
  const visual = root.getElementById(STACK_ID);
  if (visual && typeof ResizeObserver !== 'undefined') {
    sizeWatch = new ResizeObserver(syncLift);
    sizeWatch.observe(visual);
  }
  ensure(REGION_IDS.status, () => el('div', { id: REGION_IDS.status, class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }));
  ensure(REGION_IDS.alert, () => el('div', { id: REGION_IDS.alert, class: 'sr-only', role: 'alert' }));
}

export function clearConsoleToasts(root: ShadowRoot): void {
  if (mountedRoot === root) {
    resetSlots();
    sizeWatch?.disconnect();
    sizeWatch = null;
    if (root.host instanceof HTMLElement) root.host.style.removeProperty(LIFT_VAR);
    mountedRoot = null;
  }
  root.getElementById(STACK_ID)?.remove();
  root.getElementById(REGION_IDS.status)?.remove();
  root.getElementById(REGION_IDS.alert)?.remove();
}

function announce(slot: Slot, region: HTMLElement | null, text: string): void {
  if (!region) return;
  if (slot.frame !== null) window.cancelAnimationFrame(slot.frame);
  region.textContent = '';
  slot.frame = window.requestAnimationFrame(() => {
    slot.frame = null;
    if (region.isConnected) region.textContent = text;
  });
}

function release(slot: Slot, region: HTMLElement | null, text: string): void {
  if (!region) return;
  if (slot.frame !== null) {
    window.cancelAnimationFrame(slot.frame);
    slot.frame = null;
  }
  if (region.textContent === text) region.textContent = '';
}

function announcement(entry: Entry): string {
  return entry.options.action ? `${entry.message} · ${entry.options.action.label}` : entry.message;
}

function buildToast(entry: Entry): { element: HTMLElement; dismiss: HTMLButtonElement; action: HTMLButtonElement | null } {
  const parts: HTMLElement[] = [];
  if (entry.tone) parts.push(el('span', { class: `cx-toast-glyph cx-toast-${entry.tone}`, 'aria-hidden': 'true', text: GLYPHS[entry.tone] }));
  parts.push(el('span', { class: 'cx-toast-text', text: entry.message }));
  let action: HTMLButtonElement | null = null;
  const given = entry.options.action;
  if (given) {
    const labelled: HTMLElement[] = [el('span', { class: 'cx-toast-action-label', text: given.label })];
    if (given.hint) labelled.push(el('span', { class: 'cx-toast-key', 'aria-hidden': 'true', text: given.hint }));
    action = el('button', { class: 'cx-toast-action', type: 'button' }, labelled);
    if (given.key) action.setAttribute('aria-keyshortcuts', given.key.toUpperCase());
    parts.push(action);
  }
  const dismiss = el('button', { class: 'cx-toast-dismiss', type: 'button', 'aria-label': 'Dismiss', text: '×' });
  parts.push(dismiss);
  const element = el('div', { class: 'toast cx-toast', 'data-slot': entry.slot }, parts);
  return { element, dismiss, action };
}

function takeNext(slotName: SlotName): void {
  const slot = slots[slotName];
  if (slot.current || slot.queue.length === 0) return;
  present(slot.queue.shift()!);
}

function leave(entry: Entry): void {
  if (entry.done) return;
  entry.done = true;
  const slot = slots[entry.slot];
  const queued = slot.queue.indexOf(entry);
  if (queued >= 0) slot.queue.splice(queued, 1);
  if (!entry.shown) return;
  entry.shown = false;
  entry.stop?.();
  const element = entry.element;
  const root = mountedRoot;
  const heldFocus = element !== null && root !== null && element.contains(root.activeElement);
  element?.remove();
  if (slot.current === entry) slot.current = null;
  syncLift();
  if (root) {
    release(slot, root.getElementById(REGION_IDS[entry.slot]), announcement(entry));
    if (heldFocus) (entry.returnTo?.isConnected ? (entry.returnTo as HTMLElement) : root.getElementById('view'))?.focus();
  }
  takeNext(entry.slot);
}

function present(entry: Entry): void {
  const root = mountedRoot;
  const stack = root?.getElementById(STACK_ID);
  if (!root || !stack) {
    entry.done = true;
    return;
  }
  const slot = slots[entry.slot];
  const { element, dismiss, action } = buildToast(entry);
  const persistent = entry.options.persistent === true || entry.tone === 'error';
  const total = consoleToastDuration(entry.message);
  const resumeMs = Math.max(MIN_MS, total / 2);
  let timer: number | undefined;
  const arm = (ms: number): void => {
    window.clearTimeout(timer);
    if (!persistent) timer = window.setTimeout(() => leave(entry), ms);
  };
  entry.stop = () => window.clearTimeout(timer);
  entry.element = element;
  entry.shown = true;
  slot.current = entry;

  element.addEventListener('mouseenter', () => window.clearTimeout(timer));
  element.addEventListener('mouseleave', () => {
    if (!element.matches(':focus-within')) arm(resumeMs);
  });
  element.addEventListener('focusin', (event) => {
    window.clearTimeout(timer);
    const from = (event as FocusEvent).relatedTarget;
    if (from instanceof Element && !element.contains(from)) entry.returnTo = from;
  }, true);
  element.addEventListener('focusout', () => {
    if (!element.matches(':hover')) arm(resumeMs);
  });
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    leave(entry);
  });
  dismiss.addEventListener('click', () => leave(entry));
  action?.addEventListener('click', () => {
    const run = entry.options.action!.run;
    leave(entry);
    run();
  });

  if (entry.slot === 'alert') stack.prepend(element);
  else stack.append(element);
  syncLift();
  arm(total);
  announce(slot, root.getElementById(REGION_IDS[entry.slot]), announcement(entry));
}

export function showConsoleToast(message: string, tone?: ConsoleToastTone, options: ConsoleToastOptions = {}): ConsoleToastHandle {
  const slotName: SlotName = tone === 'error' ? 'alert' : 'status';
  const entry: Entry = { message, tone, options, slot: slotName, element: null, shown: false, done: false, stop: null, returnTo: null };
  const handle: ConsoleToastHandle = { dismiss: () => leave(entry), isVisible: () => entry.shown && !entry.done };
  if (!mountedRoot || !mountedRoot.getElementById(STACK_ID)) {
    entry.done = true;
    return handle;
  }
  const slot = slots[slotName];
  if (slotName === 'status' && options.action?.key === 'u') {
    slot.queue.unshift(entry);
    if (slot.current) leave(slot.current);
    takeNext(slotName);
    return handle;
  }
  slot.queue.push(entry);
  takeNext(slotName);
  return handle;
}

export function visibleToastAction(key: 'u'): ConsoleToastAction | null {
  for (const slot of [slots.status, slots.alert]) {
    const action = slot.current?.options.action;
    if (action && action.key === key) return action;
  }
  return null;
}

export function dismissToastWithAction(key: 'u'): void {
  for (const slot of [slots.status, slots.alert]) {
    if (slot.current?.options.action?.key === key) leave(slot.current);
  }
}

export function toastUndoBinding(): KeyBinding {
  return {
    id: 'toast-undo',
    keys: ['u'],
    group: 'everywhere',
    label: 'undo',
    when: () => visibleToastAction('u') !== null,
    run: () => {
      const action = visibleToastAction('u');
      if (!action) return false;
      dismissToastWithAction('u');
      action.run();
      return true;
    }
  };
}
