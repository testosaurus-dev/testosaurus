import type { SdkMode, SubmitResult, WidgetDeps } from './sdk-types';
import { getActiveConsent } from './activeConsent';
import { getConsentState } from './consent';
import { getReplayConsent } from './replayConsent';
import { isWelcomeDucked, markWelcomeDucked, markWelcomeSeen, shouldShowWelcome } from './welcome';
import { RESULT_ERROR_ART, RESULT_SUCCESS_ART } from './result-art';
import { isLinkOnly, LINK_ONLY_MESSAGE } from './submit-flow';
import { REPORTER_CONSENT_VERSION, type ReporterContact } from '@testosaurus/shared';

export const UNAVAILABLE_MESSAGE = "Feedback isn't available on this page yet.";
const QUEUED_MESSAGE = "Saved. It will send when you're back online.";
const RETRYING_MESSAGE = "Saved. We'll send it again shortly.";
export const REPORTER_INVALID_MESSAGE = 'Enter a valid email, or untick \u201cEmail me about this report\u201d.';
const REPORTER_SENT_MESSAGE = 'Sent. Check your inbox for a confirmation.';
// The same rule as the server's reporter schema (zod 3 .email()), so the widget never sends an address the server drops.
const EMAIL_PATTERN = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;

let typedReporterEmail = '';

export interface WidgetElements {
  host: HTMLElement;
  shadow: ShadowRoot;
  fab: HTMLButtonElement;
  panel: HTMLElement;
  raw: HTMLTextAreaElement;
  status: HTMLElement;
  submit: HTMLButtonElement;
  testoResult: HTMLElement;
  resultImg: HTMLImageElement;
  consent: HTMLElement | null;
  replayConsent: HTMLElement | null;
  consentInline: HTMLElement | null;
  consentScreen: HTMLElement | null;
  panelForm: HTMLElement | null;
  welcome: HTMLElement | null;
  pinBtn: HTMLButtonElement;
  closePanel: HTMLButtonElement;
  activeConsent: HTMLElement;
  resizeHandle: HTMLElement;
  reporterOptin: HTMLInputElement | null;
  reporterDetails: HTMLElement | null;
  reporterEmail: HTMLInputElement | null;
}

export interface WidgetUiState {
  pinned: boolean;
  selected: Set<string>;
  returnFocusTo: HTMLElement | null;
  opening: boolean;
  openAfterActiveConsent: boolean;
}

export interface WelcomeControls {
  dismiss: () => void;
}

const MIN_PANEL_HEIGHT = 180;
const MAX_PANEL_HEIGHT = 600;

export function setResultState(elements: WidgetElements, state: 'success' | 'error'): void {
  elements.testoResult.dataset.testo = state;
  elements.resultImg.src = state === 'success' ? RESULT_SUCCESS_ART : RESULT_ERROR_ART;
  elements.resultImg.alt = state === 'success' ? 'Report sent' : 'Report could not be sent';
}

function reporterContact(elements: WidgetElements): ReporterContact | null | 'invalid' {
  if (!elements.reporterOptin?.checked) return null;
  const email = (elements.reporterEmail?.value ?? '').trim();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return 'invalid';
  return { email: email.toLowerCase(), consent: true, consentVersion: REPORTER_CONSENT_VERSION };
}

export function canSend(elements: WidgetElements, deps: WidgetDeps): boolean {
  return deps.configured && elements.raw.value.trim().length > 0 && reporterContact(elements) !== 'invalid';
}

function syncReporterStatus(elements: WidgetElements): void {
  if (reporterContact(elements) === 'invalid') {
    elements.status.textContent = REPORTER_INVALID_MESSAGE;
  } else if (elements.status.textContent === REPORTER_INVALID_MESSAGE) {
    elements.status.textContent = '';
  }
}

export function attachReporterBehavior(elements: WidgetElements, deps: WidgetDeps): void {
  const { reporterOptin, reporterDetails, reporterEmail } = elements;
  if (!reporterOptin || !reporterDetails || !reporterEmail) return;
  reporterEmail.value = typedReporterEmail || deps.reporterEmail || '';
  const refresh = (): void => {
    reporterDetails.hidden = !reporterOptin.checked;
    syncReporterStatus(elements);
    if (deps.configured) elements.submit.disabled = !canSend(elements, deps);
  };
  reporterOptin.addEventListener('change', () => {
    refresh();
    if (reporterOptin.checked) reporterEmail.focus();
  });
  reporterEmail.addEventListener('input', () => {
    typedReporterEmail = reporterEmail.value;
    refresh();
  });
}

function needsConsentWizard(deps: WidgetDeps): boolean {
  return deps.captures && deps.mode !== 'active' && deps.theme.consentStyle === 'wizard' && (getConsentState() === 'pending' || getReplayConsent() === 'pending');
}

function showConsentUi(elements: WidgetElements, deps: WidgetDeps): void {
  if (!deps.captures) return;
  updateCaptureSettings(elements, deps.mode);
  if (deps.mode === 'active') return;
  if (elements.panel.hidden) return;
  if (needsConsentWizard(deps)) {
    if (elements.consentScreen) elements.consentScreen.hidden = false;
    if (elements.panelForm) elements.panelForm.hidden = true;
    return;
  }
  if (elements.consentScreen) elements.consentScreen.hidden = true;
  if (elements.panelForm) elements.panelForm.hidden = false;
  if (deps.theme.consentStyle === 'prompts') {
    if (elements.consent) elements.consent.hidden = getConsentState() !== 'pending';
    if (elements.replayConsent) elements.replayConsent.hidden = getReplayConsent() !== 'pending';
    elements.shadow.querySelector('#root')?.classList.toggle('consent-prompts', getConsentState() === 'pending' || getReplayConsent() === 'pending');
    return;
  }
  if (deps.theme.consentStyle === 'checkboxes') {
    if (!elements.consentInline) return;
    elements.consentInline.hidden = false;
    const shot = elements.consentInline.querySelector('[data-consent-toggle="screenshot"]') as HTMLInputElement | null;
    const video = elements.consentInline.querySelector('[data-consent-toggle="video"]') as HTMLInputElement | null;
    if (shot) shot.checked = getConsentState() === 'granted';
    if (video) video.checked = getReplayConsent() === 'granted';
  }
}

function updateCaptureSettings(elements: WidgetElements, mode: SdkMode = 'passive'): void {
  const summary = elements.shadow.querySelector<HTMLElement>('#capture-state');
  if (!summary) return;
  if (mode === 'active') {
    summary.textContent = `Screenshot and replay ${getActiveConsent() === 'granted' ? 'on' : 'off'}`;
    return;
  }
  summary.textContent = `Screenshot ${getConsentState() === 'granted' ? 'on' : 'off'} · Replay ${getReplayConsent() === 'granted' ? 'on' : 'off'}`;
}

export function attachCaptureSettingsBehavior(elements: WidgetElements, deps: WidgetDeps, state: WidgetUiState): void {
  elements.shadow.querySelector('#capture-settings')?.addEventListener('click', () => {
    if (deps.mode === 'active') {
      state.openAfterActiveConsent = true;
      elements.activeConsent.hidden = false;
      elements.fab.inert = true;
      elements.activeConsent.querySelector('button')?.focus();
    } else if (deps.theme.consentStyle === 'wizard') {
      if (elements.consentScreen) elements.consentScreen.hidden = false;
      if (elements.panelForm) elements.panelForm.hidden = true;
      elements.consentScreen?.querySelector('button')?.focus();
    } else if (deps.theme.consentStyle === 'prompts') {
      if (elements.consent) elements.consent.hidden = false;
      if (elements.replayConsent) elements.replayConsent.hidden = false;
      elements.shadow.querySelector('#root')?.classList.add('consent-prompts');
      elements.consent?.querySelector('button')?.focus();
    }
  });
}

function hideConsentUi(elements: WidgetElements): void {
  if (elements.consent) elements.consent.hidden = true;
  if (elements.replayConsent) elements.replayConsent.hidden = true;
  if (elements.consentInline) elements.consentInline.hidden = true;
  elements.shadow.querySelector('#root')?.classList.remove('consent-prompts');
}

function restoreFocus(state: WidgetUiState): void {
  if (state.returnFocusTo?.isConnected) state.returnFocusTo.focus();
  state.returnFocusTo = null;
}

export function openPanel(elements: WidgetElements, deps: WidgetDeps, state: WidgetUiState, guardClickAway = true): void {
  if (guardClickAway) {
    state.opening = true;
    window.setTimeout(() => {
      state.opening = false;
    }, 0);
  }
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== elements.host && focused !== document.body) state.returnFocusTo = focused;
  if (!elements.activeConsent.hidden) {
    state.openAfterActiveConsent = true;
    elements.activeConsent.querySelector('button')?.focus();
    return;
  }
  elements.panel.hidden = false;
  elements.fab.classList.remove('peek');
  elements.fab.classList.add('open');
  elements.fab.setAttribute('aria-expanded', 'true');
  elements.fab.classList.remove('attention');
  if (elements.welcome) elements.welcome.hidden = true;
  showConsentUi(elements, deps);
  syncResizeValue(elements);
  const prompt = [elements.consentScreen, elements.consent, elements.replayConsent].find((el) => el && !el.hidden);
  if (prompt) prompt.querySelector('button')?.focus();
  else elements.raw.focus();
}

function closePanel(elements: WidgetElements, state: WidgetUiState, restore = true): void {
  elements.panel.hidden = true;
  elements.fab.classList.remove('open');
  elements.fab.setAttribute('aria-expanded', 'false');
  hideConsentUi(elements);
  if (restore) restoreFocus(state);
  else state.returnFocusTo = null;
}

export function attachKeyboardBehavior(elements: WidgetElements, state: WidgetUiState): void {
  elements.shadow.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (!elements.activeConsent.hidden && event.key === 'Tab') {
      const buttons = elements.activeConsent.querySelectorAll('button');
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if ((event.shiftKey && elements.shadow.activeElement === first) || (!event.shiftKey && elements.shadow.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    } else if (event.key === 'Escape' && elements.activeConsent.hidden && !elements.panel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      closePanel(elements, state);
    }
  });
}

function maxPanelHeight(): number {
  return Math.min(MAX_PANEL_HEIGHT, window.innerHeight * 0.9);
}

function syncResizeValue(elements: WidgetElements, height = elements.panel.offsetHeight): void {
  elements.resizeHandle.setAttribute('aria-valuemax', String(Math.round(maxPanelHeight())));
  elements.resizeHandle.setAttribute('aria-valuenow', String(Math.round(height)));
}

function setPanelHeight(elements: WidgetElements, height: number): void {
  const clamped = Math.min(Math.max(height, MIN_PANEL_HEIGHT), maxPanelHeight());
  elements.panel.style.height = `${clamped}px`;
  syncResizeValue(elements, clamped);
}

export function attachResizeBehavior(elements: WidgetElements): void {
  let dragging = false;
  elements.resizeHandle.addEventListener('mousedown', (e) => {
    dragging = true;
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const rect = elements.panel.getBoundingClientRect();
    const layoutHeight = elements.panel.offsetHeight;
    const zoom = rect.height > 0 && layoutHeight > 0 ? layoutHeight / rect.height : 1;
    setPanelHeight(elements, (rect.bottom - e.clientY) * zoom);
  });
  document.addEventListener('mouseup', () => {
    dragging = false;
  });
  elements.resizeHandle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    setPanelHeight(elements, elements.panel.offsetHeight + (e.key === 'ArrowUp' ? 24 : -24));
  });
}

export function attachFabBehavior(elements: WidgetElements, deps: WidgetDeps, dismissWelcome: () => void, state: WidgetUiState): void {
  elements.fab.addEventListener('click', () => {
    dismissWelcome();
    if (elements.panel.hidden) {
      openPanel(elements, deps, state, false);
      state.returnFocusTo = elements.fab;
    } else {
      closePanel(elements, state);
    }
  });
}

function startWelcomeTimer(elements: WidgetElements, onElapsed: () => void, delayMs: number): () => void {
  let remaining = delayMs;
  let startedAt = 0;
  let timer = 0;
  let cancelled = false;
  const pause = (): void => {
    if (!timer) return;
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
    window.clearTimeout(timer);
    timer = 0;
  };
  const resume = (): void => {
    pause();
    if (cancelled || document.hidden || elements.welcome?.contains(elements.shadow.activeElement)) return;
    startedAt = Date.now();
    timer = window.setTimeout(() => {
      timer = 0;
      cancel();
      if (elements.host.isConnected) onElapsed();
    }, remaining);
  };
  const resumeAfterFocusMoves = (): void => {
    queueMicrotask(resume);
  };
  const cancel = (): void => {
    cancelled = true;
    pause();
    document.removeEventListener('visibilitychange', resume);
    elements.welcome?.removeEventListener('focusin', resume);
    elements.welcome?.removeEventListener('focusout', resumeAfterFocusMoves);
  };
  document.addEventListener('visibilitychange', resume);
  elements.welcome?.addEventListener('focusin', resume);
  elements.welcome?.addEventListener('focusout', resumeAfterFocusMoves);
  resume();
  return cancel;
}

export function attachWelcomeBehavior(elements: WidgetElements, openPanelFromWelcome: () => void): WelcomeControls {
  const peek = (): void => {
    elements.fab.classList.add('peek');
  };
  const unpeek = (): void => {
    elements.fab.classList.remove('peek');
  };
  if (isWelcomeDucked()) peek();
  elements.fab.addEventListener('focus', unpeek);
  elements.fab.addEventListener('click', unpeek);
  const welcome = elements.welcome;
  if (!welcome) return { dismiss: () => {} };
  let cancelHide = (): void => {};
  let cancelEntrance = (): void => {};
  const settle = (): void => {
    cancelHide();
    welcome.hidden = true;
    elements.fab.classList.remove('attention');
  };
  const reveal = (): void => {
    elements.fab.classList.add('attention');
    welcome.hidden = false;
    cancelHide = startWelcomeTimer(elements, settle, 5000);
  };
  cancelEntrance = startWelcomeTimer(elements, () => {
    if (shouldShowWelcome()) reveal();
  }, 2000);
  welcome.querySelector('[data-welcome-choice="no"]')!.addEventListener('click', (e) => {
    e.stopPropagation();
    markWelcomeSeen();
    markWelcomeDucked();
    settle();
    peek();
  });
  welcome.querySelector('[data-welcome-choice="yes"]')!.addEventListener('click', (e) => {
    e.stopPropagation();
    markWelcomeSeen();
    settle();
    openPanelFromWelcome();
  });
  return {
    dismiss: () => {
      cancelEntrance();
      markWelcomeSeen();
      settle();
    }
  };
}

export function attachPanelHeaderBehavior(elements: WidgetElements, state: WidgetUiState): void {
  elements.pinBtn.addEventListener('click', () => {
    state.pinned = !state.pinned;
    elements.pinBtn.classList.toggle('active', state.pinned);
    elements.pinBtn.setAttribute('aria-pressed', String(state.pinned));
    elements.pinBtn.setAttribute('aria-label', state.pinned ? 'Unpin feedback panel' : 'Pin open');
  });
  elements.closePanel.addEventListener('click', () => {
    closePanel(elements, state);
  });
}

export function attachConsentScreenBehavior(elements: WidgetElements, deps: WidgetDeps): void {
  if (!elements.consentScreen || !elements.panelForm) return;
  const decide = (allowShot: boolean, allowVideo: boolean): void => {
    deps.onConsentChange(allowShot);
    deps.onReplayConsentChange(allowVideo);
    elements.consentScreen!.hidden = true;
    elements.panelForm!.hidden = false;
    updateCaptureSettings(elements);
    elements.raw.focus();
  };
  elements.consentScreen.querySelector('#consent-accept')!.addEventListener('click', () => decide(true, true));
  elements.consentScreen.querySelector('#consent-shot')!.addEventListener('click', () => decide(true, false));
  elements.consentScreen.querySelector('#consent-skip')!.addEventListener('click', () => decide(false, false));
}

function afterPromptAnswered(elements: WidgetElements): void {
  updateCaptureSettings(elements);
  const nextPrompt = [elements.consent, elements.replayConsent].find((el) => el && !el.hidden);
  elements.shadow.querySelector('#root')?.classList.toggle('consent-prompts', !!nextPrompt);
  if (nextPrompt) nextPrompt.querySelector('button')?.focus();
  else elements.raw.focus();
}

export function attachConsentBehavior(elements: WidgetElements, deps: WidgetDeps): void {
  if (!elements.consent) return;
  elements.consent.querySelector('[data-choice="no"]')!.addEventListener('click', () => {
    deps.onConsentChange(false);
    elements.consent!.hidden = true;
    afterPromptAnswered(elements);
  });
  elements.consent.querySelector('[data-choice="yes"]')!.addEventListener('click', () => {
    deps.onConsentChange(true);
    elements.consent!.hidden = true;
    afterPromptAnswered(elements);
  });
}

export function attachReplayConsentBehavior(elements: WidgetElements, deps: WidgetDeps): void {
  if (!elements.replayConsent) return;
  elements.replayConsent.querySelector('[data-replay-choice="no"]')!.addEventListener('click', () => {
    deps.onReplayConsentChange(false);
    elements.replayConsent!.hidden = true;
    afterPromptAnswered(elements);
  });
  elements.replayConsent.querySelector('[data-replay-choice="yes"]')!.addEventListener('click', () => {
    deps.onReplayConsentChange(true);
    elements.replayConsent!.hidden = true;
    afterPromptAnswered(elements);
  });
}

export function attachInlineConsentBehavior(elements: WidgetElements, deps: WidgetDeps): void {
  if (!elements.consentInline) return;
  const toggles = elements.consentInline.querySelectorAll<HTMLInputElement>('[data-consent-toggle]');
  toggles.forEach((input) => {
    input.addEventListener('change', () => {
      if (input.dataset.consentToggle === 'screenshot') deps.onConsentChange(input.checked);
      if (input.dataset.consentToggle === 'video') deps.onReplayConsentChange(input.checked);
    });
  });
}

export function attachActiveConsentBehavior(elements: WidgetElements, deps: WidgetDeps, state: WidgetUiState): void {
  const finish = (): void => {
    elements.activeConsent.hidden = true;
    elements.fab.inert = false;
    updateCaptureSettings(elements, deps.mode);
    if (state.openAfterActiveConsent) openPanel(elements, deps, state, false);
    else elements.fab.focus();
    state.openAfterActiveConsent = false;
  };
  elements.activeConsent.querySelector('[data-active-choice="no"]')!.addEventListener('click', () => {
    deps.onActiveConsentChange(false);
    finish();
  });
  elements.activeConsent.querySelector('[data-active-choice="yes"]')!.addEventListener('click', () => {
    deps.onActiveConsentChange(true);
    finish();
  });
}

export function attachRawInputBehavior(elements: WidgetElements, deps: WidgetDeps): void {
  elements.raw.addEventListener('input', () => {
    if (!deps.configured) {
      elements.submit.disabled = true;
      elements.status.textContent = UNAVAILABLE_MESSAGE;
      return;
    }
    elements.submit.disabled = !canSend(elements, deps);
    elements.status.textContent = '';
    elements.status.classList.remove('error');
    syncReporterStatus(elements);
    elements.testoResult.classList.remove('visible');
    setResultState(elements, 'success');
  });
}

export function attachTagBehavior(elements: WidgetElements, selected: Set<string>): void {
  elements.shadow.querySelectorAll<HTMLButtonElement>('.tag').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tag!;
      if (selected.has(id)) {
        selected.delete(id);
        btn.classList.remove('active');
      } else {
        selected.add(id);
        btn.classList.add('active');
      }
      btn.setAttribute('aria-pressed', String(selected.has(id)));
    });
  });
}

function clearNudge(elements: WidgetElements): void {
  elements.submit.classList.remove('wiggle');
  if (elements.consent) elements.consent.classList.remove('wiggle', 'flash');
  if (elements.replayConsent) elements.replayConsent.classList.remove('wiggle', 'flash');
}

export function attachSubmitBehavior(elements: WidgetElements, deps: WidgetDeps, selected: Set<string>): void {
  elements.submit.addEventListener('click', async () => {
    if (!elements.raw.value.trim() || elements.submit.disabled) return;
    if (isLinkOnly(elements.raw.value, [...selected])) {
      elements.status.textContent = LINK_ONLY_MESSAGE;
      elements.status.classList.add('error');
      return;
    }
    const promptsMode = deps.captures && deps.theme.consentStyle === 'prompts';
    const consentPending = promptsMode && deps.mode !== 'active' && getConsentState() === 'pending';
    const replayPending = promptsMode && deps.mode !== 'active' && getReplayConsent() === 'pending';
    if (consentPending || replayPending) {
      elements.submit.classList.add('wiggle');
      if (consentPending && elements.consent) elements.consent.classList.add('wiggle', 'flash');
      if (replayPending && elements.replayConsent) elements.replayConsent.classList.add('wiggle', 'flash');
      elements.status.textContent = 'Answer the prompts above to send.';
      setTimeout(() => clearNudge(elements), 700);
      return;
    }
    if (deps.captures && deps.mode !== 'active' && deps.theme.consentStyle === 'checkboxes') {
      if (getConsentState() === 'pending') deps.onConsentChange(false);
      if (getReplayConsent() === 'pending') deps.onReplayConsentChange(false);
    }
    const reporter = reporterContact(elements);
    if (reporter === 'invalid') {
      syncReporterStatus(elements);
      return;
    }
    elements.submit.disabled = true;
    elements.submit.setAttribute('aria-busy', 'true');
    elements.status.classList.remove('error');
    elements.raw.disabled = true;
    elements.status.textContent = 'Sending…';
    let result: SubmitResult;
    try {
      result = await deps.onSubmit(elements.raw.value.trim(), [...selected], reporter ?? undefined);
    } catch {
      result = { ok: false, reason: 'Could not send the report. Your message is saved here; try again.' };
    }
    if (result.ok) {
      const sent = reporter ? REPORTER_SENT_MESSAGE : 'Thanks — report sent';
      elements.status.textContent = result.queued ? (result.retrying ? RETRYING_MESSAGE : QUEUED_MESSAGE) : sent;
      if (reporter && elements.reporterOptin && elements.reporterDetails) {
        elements.reporterOptin.checked = false;
        elements.reporterDetails.hidden = true;
      }
      elements.raw.value = '';
      selected.clear();
      elements.shadow.querySelectorAll('.tag').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      setResultState(elements, 'success');
      if (result.queued) elements.resultImg.alt = 'Report saved';
      elements.testoResult.classList.add('visible');
    } else {
      elements.status.textContent = result.reason ?? 'Could not send the report.';
      elements.status.classList.add('error');
      setResultState(elements, 'error');
      elements.testoResult.classList.add('visible');
    }
    elements.raw.disabled = false;
    elements.submit.removeAttribute('aria-busy');
    elements.submit.disabled = !canSend(elements, deps);
  });
}

export function attachClickAwayBehavior(elements: WidgetElements, state: WidgetUiState): void {
  document.addEventListener('click', (ev) => {
    if (state.opening) return;
    if (state.pinned) return;
    if (elements.panel.hidden) return;
    if (elements.host.contains(ev.target as Node)) return;
    if (elements.shadow.contains(ev.target as Node)) return;
    closePanel(elements, state, false);
  });
}
