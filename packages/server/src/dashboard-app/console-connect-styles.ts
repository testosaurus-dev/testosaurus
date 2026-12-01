export const consoleConnectStyles = `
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
`;
