import{g as F,h as O,i as j,j as K,k as Y,l as B,n as V,p as W}from"./chunk-7JJG367B.js";import{o as U}from"./chunk-RN6TYROS.js";import{B as G}from"./chunk-DN27KSXY.js";import{F as D,K as c,g as u}from"./chunk-J62NO6GR.js";var Q=`
.cxv-screen { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-4); min-width: 0; }
.cxv-screen > * { margin: 0; min-width: 0; }
.cxv-screen .cxc-heading { margin: 0; }
.cxv-body { color: var(--text); font: 15.5px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxv-address { font-family: var(--font-mono); font-size: .92em; overflow-wrap: anywhere; }
.cxv-live { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxv-testo { display: inline-flex; flex: none; align-items: center; }
.cxv-wait { min-width: 0; overflow-wrap: anywhere; }
.cxv-rate { margin-left: auto; white-space: nowrap; }
.cxv-connect { padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxv-status { color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxv-status:empty, .cxv-alert:empty { display: none; }
.cxv-alert { padding: var(--sp-3) var(--sp-4); border: 1px solid var(--danger-line); border-radius: var(--r-sm); background: var(--danger-soft); color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxv-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxv-actions .ui-btn { flex: 0 1 auto; max-width: 100%; white-space: normal; }
.cxv-actions .ui-btn-link { font: 12.5px / 1.5 var(--font-mono); }
.cxv-limit { color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxv-primary { width: 100%; }

@media (max-width: 480px) {
  .cxv-rate { margin-left: 0; }
}

@media (pointer: coarse) {
  .cxv-actions .ui-btn, .cxv-primary { min-height: var(--h-touch); }
}
`;var X=`
.cxc-canvas .cxr-body { margin: 0 0 var(--sp-5); color: var(--text-muted); font: 15px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxr-status { margin: 0 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxr-alert { margin: 0 0 var(--sp-4); color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxr-alert:empty { display: none; }
.cxc-canvas .cxr-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxc-canvas .cxr-actions .ui-btn { max-width: 100%; }
.cxc-canvas .cxc-paper .cxr-form .ui-btn-link { align-self: flex-start; font-family: var(--font-mono); font-size: 13px; }
.cxc-canvas .cxc-paper .cxr-form .ui-btn-primary { align-self: stretch; }
.cxc-canvas .cxc-paper > .ui-btn-primary.cxr-solo { align-self: stretch; width: 100%; }
.cxc-canvas .cxr-actions .ui-btn[aria-disabled="true"] { cursor: not-allowed; }
@media (pointer: coarse) {
  .cxc-canvas .cxc-paper .cxr-form .ui-btn-link { min-height: var(--h-touch); display: inline-flex; align-items: center; }
}
@media (max-width: 640px) {
  .cxc-canvas .cxr-actions { flex-direction: column; align-items: stretch; }
}
`;var Z=`
.cxl-promise { margin: 0 0 var(--sp-5); color: var(--text-muted); font: 16px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxl-promise:empty { display: none; }

.cxl-aside, .cxl-offer { box-sizing: border-box; margin: 0 0 var(--sp-4); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--field-line); border-left: 3px solid var(--text); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxl-offer p { margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxl-offer .muted { color: var(--text-muted); }
.cxl-offer .cxl-offer-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-3); margin: 0 0 var(--sp-2); }
.cxl-offer .cxl-offer-head .cxl-offer-title { margin: 0; }
.cxl-offer .cxl-offer-head .ui-btn-link { flex: none; font: 12px / 1.4 var(--font-mono); }
.cxl-offer .offer-terms p { margin: 0 0 var(--sp-2); font-size: 13px; line-height: 1.45; }
.cxl-aside .cxl-owner { display: inline-block; max-width: 100%; font-family: var(--font-mono); font-size: .92em; overflow-wrap: anywhere; }
.cxc-canvas .ui-field .ui-field-input[aria-invalid="true"]:focus-visible { outline-color: var(--danger); }
.cxl-offer-part + .cxl-offer-part { margin-top: var(--sp-4); padding-top: var(--sp-4); border-top: 1px solid var(--line); }
.cxl-offer-title { margin: 0 0 var(--sp-2); color: var(--text); font: 600 14px / 1.4 var(--font-sans); letter-spacing: 0; }
.cxl-accept { display: flex; align-items: flex-start; gap: var(--sp-2); margin: var(--sp-2) 0 0; color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxl-accept input { flex: none; margin-top: 3px; }

.cxl-checks { margin: 0 0 var(--sp-5); padding: 0; list-style: none; color: var(--text); font: 14px / 1.6 var(--font-sans); }
.cxl-checks li { display: flex; gap: var(--sp-2); margin: 0; }
.cxl-check-glyph { flex: none; color: var(--text-muted); font-family: var(--font-mono); }

.cxl-form .ui-btn-primary, .cxl-unreachable .ui-btn-primary { width: 100%; }
.cxl-form .cxl-send-link { display: inline-flex; align-items: center; align-self: flex-start; color: var(--text); font: 12.5px / 1.5 var(--font-mono); text-decoration-line: underline; text-decoration-thickness: 1px; text-decoration-color: currentColor; text-underline-offset: 4px; }
.cxl-form .cxl-send-link .ui-btn-label { text-decoration: inherit; }
.cxl-form .cxl-send-link:hover { text-decoration-thickness: 2px; }
.cxl-form .ui-field-row .ui-btn-link { flex: none; margin-left: auto; font: 12px / 1.4 var(--font-mono); }
.cxl-field-long .ui-field-row { flex-wrap: wrap; }
.cxl-field-long .ui-field-hint { flex-basis: 100%; text-align: left; }
.cxl-for { margin: calc(var(--sp-3) * -1) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }

.cxl-legal { margin: var(--sp-4) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxl-legal a { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }

.cxl-unreachable { min-width: 0; }

@media (pointer: coarse) {
  .cxl-form .ui-field-row .ui-btn-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxl-form .cxl-send-link { min-height: var(--h-touch); }
  .cxl-accept { align-items: center; min-height: var(--h-touch); }
  .cxl-offer .ui-btn-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
}
`;var q=`
.cxc-canvas .cxb-offer { min-width: 0; margin: 0 0 var(--sp-5); }
.cxc-canvas .cxb-subhead { margin: 0 0 var(--sp-2); color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxc-canvas .cxb-promise { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxc-canvas .cxb-checks { display: flex; flex-direction: column; gap: var(--sp-2); margin: 0; padding: 0; list-style: none; }
.cxc-canvas .cxb-check { display: flex; align-items: baseline; gap: var(--sp-2); margin: 0; color: var(--text); font: var(--fs-body) / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxb-tick { flex: none; color: var(--text-muted); font-family: var(--font-mono); }
.cxc-canvas .cxb-terms .offer-terms { display: flex; flex-direction: column; gap: var(--sp-2); }
.cxc-canvas .cxb-terms .offer-terms p { margin: 0; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxb-terms .offer-terms p.muted { color: var(--text-muted); }
.cxc-canvas .cxb-expiry { margin: 0 0 var(--sp-4); color: var(--text-muted); }
.cxc-canvas .cxb-form { margin: 0; }
.cxc-canvas .cxb-primary { width: 100%; }
.cxc-canvas .cxb-aside { display: flex; justify-content: center; margin-top: var(--sp-4); }
.cxc-canvas .cxb-text { margin: 0 0 var(--sp-5); color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxb-text[role="alert"] { color: var(--danger); }
.cxc-canvas .cxb-actions { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-4); }

.cxc-canvas[data-ink="moment"] { --cxc-paper-width: 480px; }
.cxc-canvas[data-ink="moment"] .cxc-main { align-items: center; text-align: center; }
.cxc-canvas[data-ink="moment"] .cxb-eyebrow { margin: 0 0 var(--sp-3); color: var(--ink-muted); font: var(--fw-eyebrow) 12px / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: lowercase; }
.cxc-canvas[data-ink="moment"] .cxb-headline { margin: 0 0 var(--sp-3); color: var(--ink-paper); font: var(--fw-h2) var(--fs-h2) / var(--lh-h2) var(--font-sans); letter-spacing: var(--ls-h2); overflow-wrap: anywhere; }
.cxc-canvas[data-ink="moment"] .cxb-headline:focus-visible { outline-color: transparent; }
.cxc-canvas[data-ink="moment"] .cxb-body { margin: 0 0 var(--sp-6); color: var(--ink-lede); font: 15px / 1.6 var(--font-sans); }
.cxc-canvas[data-ink="moment"] .cxb-actions { align-items: stretch; }
.cxc-canvas[data-ink="moment"] .cxb-more { align-self: center; color: var(--ink-muted); text-decoration-color: var(--ink-line); }
.cxc-canvas[data-ink="moment"] .cxb-more:hover { color: var(--ink-text); text-decoration-color: var(--ink-text); }

@media (pointer: coarse) {
  .cxc-canvas .cxb-aside .ui-btn-link, .cxc-canvas .cxb-more { display: inline-flex; align-items: center; min-height: var(--h-touch); }
}

@media (max-width: 640px) {
  .cxc-canvas[data-ink="moment"] .cxb-headline { font-size: 20px; }
}
`;var J=`
.cxt-state { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxt-state :is(h1, p, ol, li, header) { margin: 0; }
.cxt-announce { min-width: 0; }
.cxt-body { color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxt-announce .cxc-heading { margin-bottom: var(--sp-3); }
.cxt-state .connect-eyebrow { color: var(--signal-text); }

.cxt-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxt-note { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxt-check-result:empty { display: none; }

.cxt-checklist { min-width: 0; }
.cxt-steps { padding: 0; list-style: none; font: 13px / 1.9 var(--font-mono); }
.cxt-step { display: flex; align-items: baseline; gap: var(--sp-3); min-width: 0; color: var(--text); }
.cxt-glyph { flex: none; width: 1ch; color: var(--text-muted); text-align: center; }
.cxt-step-text { min-width: 0; overflow-wrap: anywhere; }
.cxt-time { flex: none; margin-left: auto; color: var(--text-muted); font: 12px / 1.9 var(--font-mono); }
.cxt-testo { display: inline-flex; align-self: center; flex: none; }
.cxt-state .agent-testo { color: var(--signal-text); }
.cxt-state .agent-testo[data-still] .testo-think { animation: none; }
.cxt-next { margin-top: var(--sp-2); color: var(--text-soft); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxt-next-label { color: var(--text-muted); font: 600 12px / 1.4 var(--font-mono); }

.cxt-card-slot { min-width: 0; }
.cxt-card { min-width: 0; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxt-card.connect-live { border-left: 2px solid var(--signal-line); }
.cxt-card-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-2); padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--line); font: 12px / 1.4 var(--font-mono); }
.cxt-card-eyebrow { font-size: var(--fs-eyebrow); font-weight: var(--fw-eyebrow); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxt-card .connect-live-label { color: var(--signal-text); }
.cxt-card-meta { min-width: 0; margin-left: auto; color: var(--text-muted); overflow-wrap: anywhere; }
.cxt-live-lines { padding: var(--sp-2) var(--sp-4); }
.cxt-live-lines .connect-ok { color: var(--signal-text); }
.cxt-card .cxt-next { margin: 0; padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); }
.cxt-state .connect-ok { color: var(--signal-text); }

.cxt-actions .ui-btn { flex: none; }

@media (pointer: coarse) {
  .cxt-actions .ui-btn { min-height: var(--h-touch); }
}

@media (max-width: 640px) {
  .cxt-actions { flex-direction: column; align-items: stretch; }
  .cxt-actions .ui-btn { width: 100%; }
  .cxt-card-meta { flex-basis: 100%; margin-left: 0; }
}
`;var ee=`
.cxc-canvas[data-cxn-wide] { --cxc-paper-width: 524px; }
.cxc-canvas[data-cxn-wide] .cxc-title { font: var(--fw-title) var(--fs-title) / var(--lh-title) var(--font-mono); letter-spacing: var(--ls-title); }

@media (min-width: 1024px) and (min-height: 760px) {
  .cxc-canvas.cxn-canvas .cxc-ink { position: sticky; top: 0; align-self: start; height: 100dvh; overflow-y: auto; }
}

.cxc-canvas .cxn-lede { margin: 0 0 var(--sp-5); color: var(--text-soft); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxc-canvas .cxn-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin-top: var(--sp-5); }
.cxc-canvas .cxn-loading { width: 100%; }
.cxc-canvas .cxn-code-field .ui-field-input { font: 600 20px / 1.2 var(--font-mono); letter-spacing: .08em; text-transform: uppercase; }
.cxc-canvas .cxn-code-field .ui-field-input::placeholder { letter-spacing: .08em; text-transform: none; }

.cxc-canvas .cxn-check { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fs-body) / 1.5 var(--font-sans); }
.cxc-canvas .cxn-code-box { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-4); margin: 0 0 var(--sp-6); padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxc-canvas .cxn-code { min-width: 0; margin: 0; color: var(--text); font: 700 28px / 1.1 var(--font-mono); letter-spacing: .08em; overflow-wrap: anywhere; }
.cxc-canvas .cxn-origin-part { white-space: nowrap; }
.cxc-canvas .cxn-origin-device { white-space: normal; }
.cxc-canvas .cxn-origin { flex: 1 1 160px; min-width: 0; margin: 0; color: var(--text-muted); font: 12px / 1.5 var(--font-mono); text-align: right; overflow-wrap: anywhere; }

.cxc-canvas .cxn-fieldset { min-width: 0; margin: 0 0 var(--sp-5); padding: 0; border: 0; }
.cxc-canvas .cxn-legend { display: block; width: 100%; margin: 0 0 var(--sp-2); padding: 0; }
.cxc-canvas .cxn-legend-name { margin-right: var(--sp-2); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxc-canvas .cxn-legend-text { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxc-canvas .cxn-note { margin: 0 0 var(--sp-3); color: var(--text-soft); font: var(--fs-body) / 1.5 var(--font-sans); }

.cxc-canvas .cxn-choice { display: flex; align-items: flex-start; gap: var(--sp-3); margin: 0 0 var(--sp-2); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); cursor: pointer; }
.cxc-canvas .cxn-choice:hover { border-color: var(--text-muted); }
.cxc-canvas .cxn-choice:has(input:checked) { border-color: var(--text); background: var(--sel); }
.cxc-canvas .cxn-choice input[type="radio"], .cxc-canvas .cxn-host-label input[type="checkbox"], .cxc-canvas .cxn-check-label input[type="checkbox"] { flex: none; width: 16px; height: 16px; margin: 2px 0 0; accent-color: var(--text); }
.cxc-canvas .cxn-choice-body { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.cxc-canvas .cxn-choice-name { color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); overflow-wrap: anywhere; }
.cxc-canvas .cxn-choice-sub { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxn-choice-line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
.cxc-canvas .cxn-choice .cxn-name { flex: 1 1 140px; min-width: 0; min-height: 28px; padding: 0 var(--sp-1); border: 0; border-bottom: 1px dashed var(--field-line); border-radius: 0; background: transparent; color: var(--text); font: var(--fw-ui) var(--fs-ui) / 1.4 var(--font-mono); transition: border-color var(--dur-1) var(--ease); }
.cxc-canvas .cxn-choice .cxn-name:hover, .cxc-canvas .cxn-choice .cxn-name:focus { border-color: var(--text); }
.cxc-canvas .cxn-choice-off { margin: 0 0 var(--sp-2); padding: 0; opacity: .9; }
.cxc-canvas .cxn-choice-off .cxn-choice { margin-bottom: var(--sp-1); border-style: dashed; background: transparent; cursor: not-allowed; }
.cxc-canvas .cxn-choice-off .cxn-choice-name { color: var(--text-muted); }
.cxc-canvas .cxn-plan { margin: 0 0 var(--sp-1); padding: 0 var(--sp-4); color: var(--text-soft); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxc-canvas .cxn-plan-link { display: inline-block; padding: 0 var(--sp-4); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); text-decoration: underline; text-underline-offset: 3px; }

.cxc-canvas .cxn-host-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-3) var(--sp-4); margin: 0 0 var(--sp-4); padding: 0; list-style: none; }
.cxc-canvas .cxn-host { min-width: 0; margin: 0; padding: 0; }
.cxc-canvas .cxn-host-label { display: flex; align-items: flex-start; gap: var(--sp-3); cursor: pointer; }
.cxc-canvas .cxn-host-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cxc-canvas .cxn-host-name { color: var(--text); font: var(--fw-ui) 13px / 1.3 var(--font-mono); overflow-wrap: anywhere; }
.cxc-canvas .cxn-host-sub { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxn-host-add { display: flex; align-items: flex-end; gap: var(--sp-2); margin: 0 0 var(--sp-3); }
.cxc-canvas .cxn-host-add .ui-field { flex: 1 1 auto; }
.cxc-canvas .cxn-hint { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }

.cxc-canvas .cxn-gets-text { margin: 0; color: var(--text-soft); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxc-canvas .cxn-gets-text strong { color: var(--text); font-weight: 600; }
.cxc-canvas .cxn-safety { margin: 0 0 var(--sp-5); border-color: var(--sev-high); border-left-color: var(--sev-high); background: var(--raised); }
.cxc-canvas .cxn-safety .ui-notice-icon { color: var(--sev-high); }
.cxc-canvas .cxn-safety-body { display: flex; flex: 1; flex-direction: column; gap: var(--sp-3); min-width: 0; }
.cxc-canvas .cxn-safety-text { margin: 0; font: var(--fs-body) / 1.5 var(--font-sans); }
.cxc-canvas .cxn-check-label { display: flex; align-items: flex-start; gap: var(--sp-3); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); cursor: pointer; }

.cxc-canvas .cxn-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--sp-3) var(--sp-4); box-sizing: border-box; min-height: 64px; padding: var(--sp-3) var(--sp-7); padding-bottom: calc(var(--sp-3) + env(safe-area-inset-bottom)); }
.cxc-canvas .cxn-bar-text { display: flex; flex: 1 1 200px; flex-direction: column; align-items: flex-end; gap: 2px; min-width: 0; text-align: right; }
.cxc-canvas .cxn-bar-account { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxc-canvas .cxn-bar-email { color: var(--text); font-weight: 600; }
.cxc-canvas .cxn-bar-reason { margin: 0; color: var(--text-soft); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxc-canvas .cxn-bar-alert { margin: 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxc-canvas .cxn-bar-reason:empty, .cxc-canvas .cxn-bar-alert:empty { display: none; }
.cxc-canvas .cxn-bar-actions { display: flex; flex: none; gap: var(--sp-2); }
.cxc-canvas .cxn-bar-actions .ui-btn-primary { min-width: 150px; }

.cxc-switch .cxn-switch { display: inline; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--text); font: 600 12.5px / 1.4 var(--font-mono); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.cxc-switch .cxn-switch:disabled { color: var(--text-muted); cursor: progress; }

@media (pointer: coarse) {
  .cxc-switch .cxn-switch { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxc-canvas .cxn-choice, .cxc-canvas .cxn-host-label { min-height: var(--h-touch); box-sizing: border-box; }
  .cxc-canvas .cxn-host-label { align-items: center; }
  .cxc-canvas .cxn-choice .cxn-name { min-height: var(--h-touch); }
  .cxc-canvas .cxn-check-label { min-height: var(--h-touch); align-items: center; }
  .cxc-canvas .cxn-plan-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxc-canvas .cxn-bar-actions .ui-btn { min-height: var(--h-touch); }
}

@media (max-width: 1279px) {
  .cxc-canvas .cxn-bar { padding-inline: var(--sp-6); }
}

@media (max-width: 1023px) {
  .cxc-canvas .cxn-bar { padding-inline: var(--sp-4); }
}

@media (max-width: 640px) {
  .cxc-canvas .cxn-host-list { grid-template-columns: minmax(0, 1fr); }
  .cxc-canvas .cxn-code { font-size: 24px; }
  .cxc-canvas .cxn-origin { flex-basis: 100%; text-align: left; }
  .cxc-canvas .cxn-choice .cxn-name { font-size: 16px; }
  .cxc-canvas .cxn-bar-text { flex-basis: 100%; align-items: flex-start; text-align: left; }
  .cxc-canvas .cxn-bar-actions { flex: 1 1 100%; }
  .cxc-canvas .cxn-bar-actions .ui-btn { flex: 1 1 0; }
}
`;var te=[j,O,Z,Q,X,ee,J,q].join(`
`);var ce=280,ae=K.heartbeatCapMs,ie=1e3,se={">":"cxc-g-prompt",$:"cxc-g-prompt","\u2026":"cxc-g-wait","\u25CF":"cxc-g-dot","\u2713":"cxc-g-ok","\u2717":"cxc-g-bad"},le=/^(.*: )([A-Z]{4}-[A-Z]{4})$/,xe=/^(.* · )(critical|high|medium)( · .*)$/;function p(a,e,n){let o=document.createElement(a);return o.className=e,n!==void 0&&(o.textContent=n),o}function ne(a){let e=Math.max(0,Math.floor(a/1e3)),n=String(e%60).padStart(2,"0"),o=Math.floor(e/60);return o<60?`${o}:${n}`:`${Math.floor(o/60)}:${String(o%60).padStart(2,"0")}:${n}`}function de(a,e){let n=le.exec(e);if(n){a.append(n[1],p("span","cxc-code",n[2]));return}let o=xe.exec(e);if(o){a.append(o[1],p("span",`cxc-sev cxc-sev-${o[2]}`,o[2]),o[3]);return}a.textContent=e}function re(a){let e=getComputedStyle(a).getPropertyValue("--dur-type").trim(),n=Number.parseFloat(e);return Number.isFinite(n)?e.endsWith("ms")||!e.endsWith("s")?n:n*1e3:ce}function oe(a){let e=p("figure","cxc-term"),n=p("div","cxc-term-bar"),o=p("span","cxc-term-dots");o.setAttribute("aria-hidden","true"),o.append(document.createElement("i"),document.createElement("i"),document.createElement("i"));let S=p("span","cxc-term-title"),l=p("span","cxc-term-eyebrow");n.append(o,S,l);let C=p("div","cxc-term-body");e.append(n,C),a.caption&&e.append(p("figcaption","sr-only",a.caption));let v=new Map,w=0,f=!1,T=null,b=null,m=null,y=null,A=(t,r,s="live")=>{S.textContent=t;let g=r===void 0?a.defaultEyebrow:r;l.textContent=g??"",l.hidden=!g,l.classList.toggle("live",a.live&&!!g&&s==="live"),l.classList.toggle("ended",s==="ended"&&!!g)};A(a.title);let i=()=>{y!==null&&clearInterval(y),y=null},h=(t,r)=>{r||(t.stillTimer!==null&&clearTimeout(t.stillTimer),t.stillTimer=null,t.testo?.destroy(),t.testo=null)},M=()=>{b!==null&&clearTimeout(b),b=null,m?.removeAttribute("data-blink")},x=()=>{T!==null&&clearTimeout(T),T=null,M(),i();for(let t of v.values())h(t,!1)},k=()=>{let t=Date.now();for(let r of v.values())r.since!==null&&r.elapsed&&(r.elapsed.textContent=ne(t-r.since))},d=()=>{if(!Array.from(v.values()).some(r=>r.since!==null)){i();return}y===null&&(y=setInterval(()=>{if(!a.alive()){x();return}k()},ie))},H=t=>{if(t.testo)return t.testo;let r=B({size:16,reducedMotion:a.reduced});return r.think(!0),t.testo=r,a.reduced()?(r.element.setAttribute("data-still","true"),r):(t.stillTimer=setTimeout(()=>{t.stillTimer=null,r.element.setAttribute("data-still","true")},ae),r)},L=(t,r)=>{let s=p("div","cxc-line");s.setAttribute("aria-hidden","true"),s.dataset.id=t.id,s.append(p("span",`cxc-glyph ${se[r.glyph]}`,r.glyph)),r.time&&Number.isFinite(Date.parse(r.time))&&s.append(p("span","cxc-time",U(r.time)));let g=p("span","cxc-text");if(de(g,r.text),s.append(g),r.live){let $=p("span","cxc-testo");$.append(H(t).element),s.append($)}else h(t,!1);let E=r.since?Date.parse(r.since):Number.NaN;return Number.isFinite(E)?(t.since=E,t.elapsed=p("span","cxc-elapsed",ne(Date.now()-E)),s.append(t.elapsed)):(t.since=null,t.elapsed=null),s},N=()=>(w+=1,`l${w}`),R=t=>{let r={id:N(),node:document.createElement("div"),testo:null,stillTimer:null,since:null,elapsed:null};return r.node=L(r,t),v.set(r.id,r),C.append(r.node),a.alive(),d(),r},z=()=>{x(),m?.remove(),m=null;for(let t of v.values())t.node.remove();v.clear(),C.replaceChildren()},P=()=>{let t=Array.from(v.values()).pop();!t||a.reduced()||(m=p("span","cxc-caret"),m.setAttribute("aria-hidden","true"),t.node.append(m),m.setAttribute("data-blink","true"),b=setTimeout(()=>{b=null,m?.removeAttribute("data-blink")},ae))};return{terminal:{element:e,setTitle:A,play(t){if(f||(z(),a.alive(),t.length===0))return;if(a.reduced()||re(e)<=0){for(let E of t)R(E);P();return}let r=re(e),s=0,g=()=>{if(T=null,f||!a.alive()){x();return}if(R(t[s]),s+=1,s>=t.length){P();return}T=setTimeout(g,r)};g()},append(t){return f?"":R(t).id},update(t,r){if(f)return;let s=v.get(t);if(!s)return;let g=s.node,E=L(s,r);s.node=E,g.replaceWith(E),d()},remove(t){let r=v.get(t);r&&(h(r,!1),r.node.remove(),v.delete(t),d())},clear:z},destroy(){f=!0,x()}}}var Qe=[{glyph:">",text:"add testosaurus to this app"},{glyph:"\u25CF",text:`opening ${window.location.host}/connect in your browser`},{glyph:"\u2026",text:"waiting for approval: TVMT-XRQH",live:!0},{glyph:"\u2713",text:"approved for Pocket Recipes"},{glyph:"\u2713",text:"key collected by Claude Code"},{glyph:"\u2026",text:"waiting for the first report"},{glyph:"\u2713",text:"report 041c2075 \xB7 critical \xB7 saving a recipe fails"},{glyph:">",text:"/mcp__testosaurus__fix_top_issue"}],pe=["Testers report.","Your agent fixes."],ve="Testers report problems in your alpha or beta app. Testosaurus groups their reports into ranked issues, and your coding agent picks the top one over MCP.",fe="~/pocket-recipes \u2014 claude",me="what connecting looks like",ue="Example: Claude Code asks for approval, collects its key, and picks up the first report.",he="~/your-app \u2014 claude",ge={typing:{src:"/assets/marketing/testo-typing.webp",size:800},keymaster:{src:"/assets/testo/testo-keymaster.png",size:512},celebrate:{src:"/assets/testo/testo-celebrate.png",size:512},"big-find":{src:"/assets/testo/testo-big-find.png",size:512},error:{src:"/assets/testo/testo-error.png",size:512}};function be(a){return Y(a)||u.host.getAttribute("data-motion")==="reduced"}function Xe(a){let e=a.ink,n=c("div",{class:"cxc-canvas","data-ink":e}),o=c("p",{class:"cxc-note"});o.setAttribute("role","status");let S=c("p",{class:"cxc-note"});S.setAttribute("role","alert");let l=c("div",{class:"cxc-note-slot"},[o,S]),C=c("div",{class:"cxc-paper"}),v=c("div",{class:"cxc-main"},[l,C]),w=c("div",{class:"cxc-switch"}),f=c("div",{class:"cxc-foot"}),T=c("div",{class:"cxc-side"},[v,w,f]);n.append(T);let b=!1,m=!1,y=()=>m?!1:n.isConnected?(b=!0,!0):!b,A=v,i=null;if(e!=="moment"){let x=c("a",{class:"cxc-ink-back",text:`\u2190 ${window.location.host}`});x.setAttribute("href","/");let k=c("div",{class:"cxc-ink-top"},[G(22,!0),x]),d=c("p",{class:"cxc-headline"},pe.map(N=>c("span",{text:N}))),H=c("p",{class:"cxc-lede",text:ve}),L=c("aside",{class:"cxc-ink"},[k,d,H]);i=oe({title:a.terminalTitle??(e==="auth"?fe:he),defaultEyebrow:e==="auth"?me:null,live:e==="live",caption:e==="auth"?ue:null,alive:y,reduced:()=>be(n)}),L.append(i.terminal.element),n.append(L),A=L}let h=null,M=x=>{if(h?.remove(),h=null,x===null)return;let k=ge[x],d=c("img",{class:"cxc-art",alt:"","data-art":x});d.setAttribute("src",k.src),d.setAttribute("width",String(k.size)),d.setAttribute("height",String(k.size)),d.setAttribute("decoding","async"),h=d,e==="moment"?A.prepend(d):A.append(d)};return M(a.art===void 0?e==="auth"?"typing":null:a.art),{element:n,paper:C,foot:f,terminal:i?i.terminal:null,setSwitchLink(x){w.replaceChildren(...x?[x]:[])},setNote(x,k="status"){let d=x??"";o.textContent=k==="alert"?"":d,S.textContent=k==="alert"?d:""},setArt:M,destroy(){m=!0,i?.destroy(),n.remove()}}}function Ze(a,e){let n=c("div",{class:"cxc-heading"});e&&n.append(c("p",{class:"cxc-eyebrow",text:`\u25A0 ${e}`}));let o=c("h1",{class:"cxc-title"});return o.setAttribute("tabindex","-1"),o.append(c("span",{class:"cxc-prompt","aria-hidden":"true",text:"\u203A"}),document.createTextNode(a)),n.append(o),n}function qe(a){let e=c("dl",{class:"cxc-facts"});for(let n of a)e.append(c("div",{class:"cxc-fact"},[c("dt",{class:"cxc-fact-label",text:n.label}),c("dd",{class:"cxc-fact-numeral",text:n.numeral})]));return e}function Je(a){let e=c("ol",{class:"cxc-steps"});for(let n of a){let o=c("li",{class:`cxc-step cxc-step-${n.state}`});n.state!=="todo"&&o.append(c("span",{class:"cxc-step-glyph","aria-hidden":"true",text:n.state==="done"?"\u2713":"\u203A"})," "),o.append(c("span",{class:"cxc-step-label",text:n.label})),n.state==="current"&&o.setAttribute("aria-current","step"),e.append(o)}return e}var I=null;function ye(){if(!I){let a=new CSSStyleSheet;a.replaceSync(te),I=a}return I}function _(){return new DOMException("The front door was closed before it opened.","AbortError")}async function et(a){if(a.aborted)throw _();let e=u.host,n={children:Array.from(u.childNodes),sheets:u.adoptedStyleSheets,ui:e.getAttribute("data-ui"),motion:e.getAttribute("data-motion")},o=ye(),S=()=>{u.adoptedStyleSheets=[...u.adoptedStyleSheets.filter(i=>i!==o),o]};u.replaceChildren(),e.setAttribute("data-ui","console"),W(e,V()),S();let l="opening",C=()=>{},v=new Promise((i,h)=>{C=h}),w=null,f=null,T=!1,b=()=>{u.adoptedStyleSheets=n.sheets,n.ui===null?e.removeAttribute("data-ui"):e.setAttribute("data-ui",n.ui),n.motion===null?e.removeAttribute("data-motion"):e.setAttribute("data-motion",n.motion),u.replaceChildren(...n.children)},m=()=>{l==="open"&&(l="closed",a.removeEventListener("abort",y),f?.destroy(),f=null,w?.remove(),u.adoptedStyleSheets=u.adoptedStyleSheets.filter(i=>i!==o),e.removeAttribute("data-ui"),e.removeAttribute("data-motion"))};function y(){if(l==="opening"){l="closed",b(),C(_());return}m()}a.addEventListener("abort",y,{once:!0});try{await Promise.race([D(u),v])}catch(i){throw l==="opening"&&(l="closed",a.removeEventListener("abort",y),b()),i}if(l!=="opening")throw _();S(),w=c("div",{class:"cxc-door"}),u.append(w),l="open";let A=w;return{root:A,show(i){if(l!=="open"){i.destroy();return}if(f!==i){if(!T){T=!0;let h=F();h&&i.setNote(h.message,"status")}f?.destroy(),f=i,A.replaceChildren(i.element)}},close:m}}export{Qe as a,Xe as b,Ze as c,qe as d,Je as e,et as f};
