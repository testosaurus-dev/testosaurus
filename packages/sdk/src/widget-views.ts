import type { SdkMode } from './sdk-types';
import type { ActiveConsentState } from './activeConsent';
import { readableTextColor } from './readable-text';
import { BODY_ART, HANDS_ART } from './launcher-art';
import { shouldShowWelcome } from './welcome';
import { WIDGET_STYLES } from './widget-styles';
import { RESULT_SUCCESS_ART } from './result-art';
import type { WidgetTheme } from '@testosaurus/shared';

export interface WidgetViewDeps {
  position: 'bottom-right' | 'bottom-left';
  theme: WidgetTheme;
  mode: SdkMode;
  showBranding: boolean;
  activeConsentState: ActiveConsentState;
  showWelcome?: boolean;
}

const PIN_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 0 0-2 3 3 0 0 0-6 0 1 1 0 0 0 0 2z"/></svg>`;
const CLOSE_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
const SEND_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>`;
const CHAT_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`;

const STYLES = WIDGET_STYLES;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildWelcomeMarkup(mode: SdkMode, theme: WidgetTheme, showWelcome?: boolean): string {
  if (mode === 'active' || !(showWelcome ?? shouldShowWelcome())) return '';
  return `<div id="welcome" role="status" hidden><p>${escapeHtml(theme.welcomeMessage)}</p><div class="welcome-actions"><button type="button" class="ghost small" data-welcome-choice="no">Not now</button><button type="button" class="primary small" data-welcome-choice="yes">I'd love to help</button></div></div>`;
}

export function buildConsentMarkup(): string {
  return `<div id="consent" role="group" aria-label="Screenshot consent" hidden>
        <p>Include a screenshot of this page with your reports?</p>
        <div class="row">
          <button class="ghost" data-choice="no">No thanks</button>
          <button class="primary" data-choice="yes">Allow</button>
        </div>
      </div>`;
}

export function buildReplayConsentMarkup(): string {
  return `<div id="replay-consent" role="group" aria-label="Replay consent" hidden>
        <p>Include a short replay of your actions for debugging?</p>
        <div class="row">
          <button class="ghost" data-replay-choice="no">No thanks</button>
          <button class="primary" data-replay-choice="yes">Allow</button>
        </div>
      </div>`;
}

function consentInlineMarkup(): string {
  return `<div id="consent-inline" hidden>
        <label class="consent-row"><input type="checkbox" data-consent-toggle="screenshot" /><span>Include a screenshot of this page</span></label>
        <label class="consent-row"><input type="checkbox" data-consent-toggle="video" /><span>Include a short replay of my actions</span></label>
      </div>`;
}

function consentScreenMarkup(): string {
  return `<div id="consent-screen" hidden>
        <span class="consent-kicker">You're in control</span>
        <h3 class="consent-heading">A little context helps.</h3>
        <p class="consent-text">Choose what to include. You can always send your message and browser context without a screenshot or replay.</p>
        <button class="primary" id="consent-accept">Include screenshot + replay</button>
        <div class="row">
          <button class="ghost" id="consent-shot">Screenshot only</button>
          <button class="ghost" id="consent-skip">No thanks</button>
        </div>
      </div>`;
}

export function buildPanelMarkup(showBranding: boolean, theme: WidgetTheme, mode: SdkMode = 'passive'): string {
  const inlineConsent = theme.consentStyle === 'checkboxes' && mode !== 'active';
  const tags = theme.tags
    .map((t) => `<button type="button" class="tag" data-tag="${escapeHtml(t.id)}" aria-pressed="false" title="${escapeHtml(t.label)}">${escapeHtml(t.label)}</button>`)
    .join('');
  return `<div id="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" hidden>
        <div id="resize-handle" role="separator" aria-label="Resize feedback panel" aria-orientation="horizontal" aria-valuemin="180" aria-valuemax="600" aria-valuenow="180" tabindex="0"></div>
        <div id="header">
          <span id="panel-title">${escapeHtml(theme.title)}</span>
          <div class="header-actions">
            <button type="button" id="pin" class="icon-btn" title="Pin open" aria-label="Pin open" aria-pressed="false">${PIN_SVG}</button>
            <button type="button" id="close-panel" class="icon-btn" title="Close" aria-label="Close feedback">${CLOSE_SVG}</button>
          </div>
        </div>
        ${consentScreenMarkup()}
        <div id="panel-form">
        <label class="field-label" for="raw">Your feedback</label>
        <textarea id="raw" maxlength="5000" aria-describedby="context-note" placeholder="${escapeHtml(theme.placeholder)}"></textarea>
        <div id="tags" role="group" aria-label="Feedback tags">
          ${tags}
        </div>
        ${inlineConsent ? consentInlineMarkup() : ''}
        ${!inlineConsent ? '<button type="button" id="capture-settings" aria-label="Change capture options"><span id="capture-state">Choose capture options</span><span class="capture-edit">Change</span></button>' : ''}
        <p id="context-note" class="context-note">Your report includes the page URL, browser details and recent console warnings or errors. Screenshot and replay are optional.</p>
        <div id="turnstile-host"></div>
        <div id="status" role="status" aria-live="polite" aria-atomic="true"></div>
        <div id="testo-result" data-testo="success"><img class="testo" src="${RESULT_SUCCESS_ART}" alt="Report sent" width="80" height="80" /></div>
        <div id="actions">
          <button class="primary" id="submit" disabled>${SEND_SVG}<span>${escapeHtml(theme.buttonLabel)}</span></button>
        </div>
        </div>
        ${showBranding ? '<a id="branding" href="https://testosaurus.dev" target="_blank" rel="noopener">Powered by Testosaurus</a>' : ''}
      </div>`;
}

export function buildFabMarkup(theme: WidgetTheme): string {
  const attributes = 'id="fab" type="button" title="Report feedback" aria-label="Report feedback" aria-expanded="false" aria-controls="panel"';
  if (theme.launcher !== 'dino') {
    return `<button ${attributes} class="${theme.launcher}">${CHAT_SVG}${theme.launcher === 'pill' ? '<span>Feedback</span>' : ''}</button>`;
  }
  return `<button ${attributes}><img id="fab-body" src="${BODY_ART}" alt="" /><img id="fab-hands" src="${HANDS_ART}" alt="" /><span id="fab-hit"></span></button>`;
}

export function buildActiveConsentMarkup(mode: SdkMode, activeConsentState: ActiveConsentState): string {
  return `<div id="active-consent" role="dialog" aria-modal="true" aria-labelledby="active-consent-title" ${mode === 'active' && activeConsentState === 'pending' ? '' : 'hidden'}>
      <div class="card">
        <h3 id="active-consent-title">Help us test this app</h3>
        <p>This is a testing session. Every report includes the page URL, browser details and recent console messages. If you agree, reports also include a screenshot and a replay of recent page activity (typed text is masked). Everything is stored privately and used only for debugging.</p>
        <div class="row">
          <button class="ghost" data-active-choice="no">Decline</button>
          <button class="primary" data-active-choice="yes">Accept</button>
        </div>
      </div>
    </div>`;
}

function accentVars(theme: WidgetTheme): string {
  return `--tsto-accent:${theme.accentColor};--tsto-accent-text:${readableTextColor(theme.accentColor)}`;
}

export function buildWidgetMarkup(deps: WidgetViewDeps): string {
  const surfaceClass = deps.theme.surface === 'light' ? ' surface-light' : '';
  const promptsMode = deps.theme.consentStyle === 'prompts' && deps.mode !== 'active';
  return `
    <style>${STYLES}</style>
    <div id="root" class="${deps.position === 'bottom-left' ? 'bl' : 'br'}${surfaceClass} launcher-${deps.theme.launcher}" style="${accentVars(deps.theme)}">
      ${buildWelcomeMarkup(deps.mode, deps.theme, deps.showWelcome)}
      ${promptsMode ? buildConsentMarkup() : ''}
      ${promptsMode ? buildReplayConsentMarkup() : ''}
      ${buildPanelMarkup(deps.showBranding, deps.theme, deps.mode)}
      ${buildFabMarkup(deps.theme)}
      ${buildActiveConsentMarkup(deps.mode, deps.activeConsentState)}
    </div>
  `;
}
