export const consoleSetupStyles = `
.cxp-canvas { --cxc-paper-width: 508px; }
.cxp-canvas .cxc-paper { display: flex; flex-direction: column; gap: var(--sp-5); }
.cxp-canvas .cxc-paper > * { min-width: 0; }
.cxp-canvas .cxc-heading { margin-bottom: 0; }
.cxp-canvas .cxc-title { font-size: 28px; }

.cxp-body { margin: 0; color: var(--text); font: 15px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxp-hint { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }

.cxp-options { display: flex; flex-direction: column; gap: var(--sp-3); margin: 0; padding: 0; list-style: none; }
.cxp-option { display: block; box-sizing: border-box; width: 100%; min-height: 96px; margin: 0; padding: var(--sp-4) var(--sp-5); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--bg); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color var(--dur-1) var(--ease), background var(--dur-1) var(--ease); }
.cxp-option:hover { border-color: var(--text-muted); background: var(--surface); }
.cxp-option-primary { padding: calc(var(--sp-4) - 1px) calc(var(--sp-5) - 1px); border: 2px solid var(--text); }
.cxp-option-primary:hover { border-color: var(--text); }
.cxp-option-title { display: block; color: var(--text); font: 700 14px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxp-option-tag { margin-left: var(--sp-1); color: var(--text-muted); font-weight: 400; }
.cxp-option-body { display: block; margin-top: var(--sp-1); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxp-limit:empty { display: none; }
.cxp-limit { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxp-limit:not(:empty) { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); }
.cxp-option-off, .cxp-option-off:hover { border-color: var(--line); background: var(--bg); opacity: 0.5; cursor: not-allowed; }
.cxp-option-off.cxp-option-primary, .cxp-option-off.cxp-option-primary:hover { border-width: 1px; padding-block: var(--sp-4); padding-inline: var(--sp-5); }

.cxp-agent { display: flex; flex-direction: column; gap: var(--sp-5); min-width: 0; }
.cxp-step { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxp-code { margin: 0; }
.cxp-code .ui-code-scroll { white-space: pre-wrap; overflow-wrap: anywhere; overflow-x: auto; }

.cxp-checklist { min-width: 0; padding: var(--sp-3) var(--sp-4) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxp-checklist-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 var(--sp-3); margin: 0 0 var(--sp-2); color: var(--text-muted); font: 600 12px / 1.4 var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxp-steps { margin: 0; padding: 0; list-style: none; }
.cxp-item { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--sp-2); min-width: 0; margin: 0; padding: var(--sp-1) 0; color: var(--text-muted); font: 13px / 1.6 var(--font-mono); overflow-wrap: anywhere; }
.cxp-checklist-head > span { white-space: nowrap; }
.cxp-item:not(.cxp-next) { display: grid; grid-template-columns: 1.5ch minmax(0, 1fr) auto; align-items: baseline; column-gap: var(--sp-2); }
.cxp-item[data-state="now"], .cxp-item[data-state="done"] { color: var(--text); }
.cxp-glyph { flex: none; width: 1.5ch; text-align: center; }
.cxp-text { min-width: 0; }
.cxp-checklist .connect-done { color: var(--signal-text); }
.cxp-checklist .cxp-bad { color: var(--danger); }
.cxp-sprite { display: inline-flex; align-self: center; flex: none; }
.cxp-checklist .agent-testo { color: var(--signal-text); }
.cxp-checklist .agent-testo[data-still] .testo-think { animation: none; }
.cxp-item .ui-copy { margin-left: var(--sp-2); }

.cxp-stalled:empty { display: none; }
.cxp-stalled a { color: var(--text); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }

.cxp-links { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-5); margin: 0; font: 12.5px / 1.4 var(--font-mono); }

.cxp-moment { position: relative; min-width: 0; }
.cxp-moment .moment-card { max-width: 100%; }
.cxp-moment .moment-headline:focus-visible { outline-color: transparent; }

@media (pointer: coarse) {
  .cxp-links .ui-btn { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxp-moment .moment-dismiss { width: var(--h-touch); height: var(--h-touch); }
}

@media (max-width: 1023px) {
  .cxp-canvas .cxc-title { font-size: 24px; }
}

@media (max-width: 640px) {
  .cxp-option { padding-inline: var(--sp-4); }
  .cxp-option-off.cxp-option-primary { padding-inline: var(--sp-4); }
  .cxp-option-primary { padding-inline: calc(var(--sp-4) - 1px); }
}
`;
