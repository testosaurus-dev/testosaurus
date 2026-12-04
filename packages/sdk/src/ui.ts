import type { WidgetDeps } from './sdk-types';
export type { WidgetDeps };
import { buildWidgetMarkup } from './widget-views';
import { attachResizeBehavior, attachFabBehavior, attachWelcomeBehavior, attachPanelHeaderBehavior, attachConsentBehavior, attachReplayConsentBehavior, attachInlineConsentBehavior, attachCaptureSettingsBehavior, attachConsentScreenBehavior, attachActiveConsentBehavior, attachRawInputBehavior, attachTagBehavior, attachSubmitBehavior, attachReporterBehavior, attachClickAwayBehavior, attachKeyboardBehavior } from './widget-actions';
import { canSend, openPanel, UNAVAILABLE_MESSAGE, type WidgetElements, type WidgetUiState } from './widget-actions';
import { toTrustedHTML } from './trusted-types';

const HOST_TAG = 'testosaurus-widget';
const HOST_ID = 'testosaurus-root';
const PAGE_SWAP_EVENTS = ['turbo:load', 'astro:after-swap', 'htmx:afterSettle'] as const;
const CONTAINED_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'focusin',
  'focusout',
  'pointerdown',
  'mousedown',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'touchstart',
  'touchend'
] as const;
const FIXED_TRAP_PROPERTIES = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdrop-filter'] as const;
const FIXED_TRAP_CONTAIN = /\b(layout|paint|strict|content)\b/;
const FIXED_TRAP_WILL_CHANGE = /\b(transform|translate|rotate|scale|perspective|filter|contain)\b/;
const REATTACH_LIMIT = 10;
const REATTACH_WINDOW_MS = 1000;

interface MountedWidget {
  host: HTMLElement;
  open: () => void;
  markConfigured: () => void;
  restore: () => void;
  release: () => void;
}

interface HostPlacement {
  place: () => void;
  restore: () => void;
  release: () => void;
}

type MovableParent = Element & { moveBefore?: (node: Node, child: Node | null) => void };

let mounted: MountedWidget | null = null;

export function ensureMounted(): void {
  if (mounted && !mounted.host.isConnected) mounted.restore();
}

export function openWidget(): boolean {
  ensureMounted();
  if (!mounted?.host.isConnected) return false;
  mounted.open();
  return true;
}

export function markWidgetConfigured(): void {
  mounted?.markConfigured();
}

function registerHostElement(): void {
  try {
    const registry = globalThis.customElements;
    if (registry && !registry.get(HOST_TAG)) registry.define(HOST_TAG, class extends HTMLElement {});
  } catch {}
}

function isOpenModal(dialog: HTMLDialogElement): boolean {
  try {
    return dialog.open && dialog.matches(':modal');
  } catch {
    return false;
  }
}

function isUnset(value: string): boolean {
  return value === '' || value === 'none' || value === 'normal';
}

function trapsFixedPosition(element: Element): boolean {
  try {
    const style = getComputedStyle(element);
    const value = (property: string): string => style.getPropertyValue(property).trim();
    return (
      FIXED_TRAP_PROPERTIES.some((property) => !isUnset(value(property))) ||
      FIXED_TRAP_CONTAIN.test(value('contain')) ||
      FIXED_TRAP_WILL_CHANGE.test(value('will-change')) ||
      !isUnset(value('container-type'))
    );
  } catch {
    return false;
  }
}

function pageParent(): Element | null {
  const body = document.body;
  if (body && !trapsFixedPosition(body)) return body;
  return document.documentElement;
}

function moveInto(target: Element, host: HTMLElement): void {
  const movable = target as MovableParent;
  if (host.isConnected && typeof movable.moveBefore === 'function') {
    try {
      movable.moveBefore(host, null);
      return;
    } catch {}
  }
  target.appendChild(host);
}

function createHostPlacement(host: HTMLElement): HostPlacement {
  let modals: HTMLDialogElement[] = [];
  let reattachTimes: number[] = [];
  let gaveUp = false;
  const place = (): void => {
    const openModals = Array.from(document.querySelectorAll('dialog')).filter(isOpenModal);
    modals = [...modals.filter((dialog) => openModals.includes(dialog)), ...openModals.filter((dialog) => !modals.includes(dialog))];
    const target = modals[modals.length - 1] ?? pageParent();
    if (target && host.parentNode !== target) moveInto(target, host);
  };
  const reattach = (): void => {
    if (gaveUp) return;
    const now = Date.now();
    reattachTimes = [...reattachTimes.filter((time) => now - time < REATTACH_WINDOW_MS), now];
    if (reattachTimes.length > REATTACH_LIMIT) {
      gaveUp = true;
      console.warn('[testosaurus] widget was removed by the page; not re-attaching');
      return;
    }
    place();
  };
  const update = (): void => {
    if (host.isConnected) place();
    else reattach();
  };
  const reattachIfDetached = (): void => {
    if (!host.isConnected) reattach();
  };
  const observer = new MutationObserver((records) => {
    if (!host.isConnected) reattach();
    else if (records.some((record) => record.type === 'attributes')) place();
  });
  observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  document.addEventListener('close', update, true);
  for (const type of PAGE_SWAP_EVENTS) document.addEventListener(type, reattachIfDetached);
  return {
    place,
    restore: () => {
      gaveUp = false;
      reattachTimes = [];
      place();
    },
    release: () => {
      observer.disconnect();
      document.removeEventListener('close', update, true);
      for (const type of PAGE_SWAP_EVENTS) document.removeEventListener(type, reattachIfDetached);
    }
  };
}

function containWidgetEvents(host: HTMLElement): void {
  const stopAtHost = (event: Event): void => {
    if (event.composedPath()[0] !== host) event.stopPropagation();
  };
  for (const type of CONTAINED_EVENTS) host.addEventListener(type, stopAtHost, { passive: true });
}

export function mountWidget(deps: WidgetDeps): HTMLElement {
  registerHostElement();
  const host = document.createElement(HOST_TAG);
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = toTrustedHTML(buildWidgetMarkup(deps));

  const fab = shadow.querySelector('#fab') as HTMLButtonElement;
  const panel = shadow.querySelector('#panel') as HTMLElement;
  const raw = shadow.querySelector('#raw') as HTMLTextAreaElement;
  const status = shadow.querySelector('#status') as HTMLElement;
  const submit = shadow.querySelector('#submit') as HTMLButtonElement;
  const testoResult = shadow.querySelector('#testo-result') as HTMLElement;
  const resultImg = shadow.querySelector('#testo-result img') as HTMLImageElement;
  const consent = shadow.querySelector('#consent') as HTMLElement | null;
  const replayConsent = shadow.querySelector('#replay-consent') as HTMLElement | null;
  const consentInline = shadow.querySelector('#consent-inline') as HTMLElement | null;
  const consentScreen = shadow.querySelector('#consent-screen') as HTMLElement | null;
  const panelForm = shadow.querySelector('#panel-form') as HTMLElement | null;
  const welcome = shadow.querySelector('#welcome') as HTMLElement | null;
  const pinBtn = shadow.querySelector('#pin') as HTMLButtonElement;
  const closePanel = shadow.querySelector('#close-panel') as HTMLButtonElement;
  const activeConsent = shadow.querySelector('#active-consent') as HTMLElement;
  const resizeHandle = shadow.querySelector('#resize-handle') as HTMLElement;
  const reporterOptin = shadow.querySelector('#reporter-optin') as HTMLInputElement | null;
  const reporterDetails = shadow.querySelector('#reporter-details') as HTMLElement | null;
  const reporterEmail = shadow.querySelector('#reporter-email') as HTMLInputElement | null;

  if (!deps.configured) {
    submit.disabled = true;
    status.textContent = UNAVAILABLE_MESSAGE;
  }

  const elements: WidgetElements = {
    host,
    shadow,
    fab,
    panel,
    raw,
    status,
    submit,
    testoResult,
    resultImg,
    consent,
    replayConsent,
    consentInline,
    consentScreen,
    panelForm,
    welcome,
    pinBtn,
    closePanel,
    activeConsent,
    resizeHandle,
    reporterOptin,
    reporterDetails,
    reporterEmail
  };
  const state: WidgetUiState = { pinned: false, selected: new Set<string>(), returnFocusTo: null, opening: false, openAfterActiveConsent: false };

  attachResizeBehavior(elements);
  const welcomeControls = attachWelcomeBehavior(elements, () => {
    openPanel(elements, deps, state, false);
    state.returnFocusTo = elements.fab;
  });
  attachFabBehavior(elements, deps, welcomeControls.dismiss, state);
  attachPanelHeaderBehavior(elements, state);
  attachConsentBehavior(elements, deps);
  attachReplayConsentBehavior(elements, deps);
  attachInlineConsentBehavior(elements, deps);
  attachCaptureSettingsBehavior(elements, deps, state);
  attachConsentScreenBehavior(elements, deps);
  attachActiveConsentBehavior(elements, deps, state);
  attachRawInputBehavior(elements, deps);
  attachTagBehavior(elements, state.selected);
  attachReporterBehavior(elements, deps);
  attachSubmitBehavior(elements, deps, state.selected);
  attachClickAwayBehavior(elements, state);
  attachKeyboardBehavior(elements, state);
  containWidgetEvents(host);

  const placement = createHostPlacement(host);
  try {
    placement.place();
  } catch (err) {
    placement.release();
    throw err;
  }
  if (!activeConsent.hidden) {
    fab.inert = true;
    activeConsent.querySelector('button')?.focus();
  }
  mounted = {
    host,
    open: () => {
      welcomeControls.dismiss();
      openPanel(elements, deps, state);
    },
    markConfigured: () => {
      deps.configured = true;
      if (status.textContent === UNAVAILABLE_MESSAGE) status.textContent = '';
      submit.disabled = !canSend(elements, deps);
    },
    restore: placement.restore,
    release: placement.release
  };
  return host;
}

export function unmountWidget(): void {
  if (!mounted) return;
  mounted.release();
  mounted.host.remove();
  mounted = null;
}
