export const consoleWidgetAiStyles = `
.cxa-ai { box-sizing: border-box; min-width: 0; }
.cxa-ai [hidden] { display: none; }
.cxa-ai a { color: var(--text); }

.cxa-ai-body { min-width: 0; }
.cxa-ai .ui-form > .cxk-card { margin: 0; }
.cxa-ai .ui-form > .ui-btn { align-self: flex-start; }
.cxa-ai-row { display: grid; grid-template-columns: minmax(120px, 200px) minmax(0, 1fr); gap: var(--sp-2) var(--sp-4); align-items: start; padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxa-ai-row:first-child { padding-top: 0; border-top: 0; }
.cxa-ai-label { padding-top: 10px; color: var(--text); font: 14px / 1.4 var(--font-sans); }
.cxa-ai-mono { font: 600 var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxa-ai-control { min-width: 0; }
.cxa-ai-current { margin: var(--sp-1) 0 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-ai-note { margin: var(--sp-3) 0 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxa-ai-line { margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxa-ai-line + .cxa-ai-line { margin-top: 0; }
.cxa-ai .cxa-link, .cxa-ai .coding-workflow a { color: var(--text); text-decoration: underline; text-decoration-color: var(--line-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxa-ai .cxa-link:hover, .cxa-ai .coding-workflow a:hover { text-decoration-color: var(--text); }
.cxa-ai .cxk-card-heading { font: 640 16px / 1.3 var(--font-sans); }

.cxa-select, .cxa-ai input.cxa-ai-name, .cxa-ai-instructions, .cxa-ai-fixes .coding-field input, .cxa-ai-fixes .coding-field textarea { box-sizing: border-box; width: 100%; max-width: 100%; min-height: var(--h-input); padding: 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background-color: var(--surface); color: var(--text); font-family: var(--font-sans); font-size: var(--fs-input); line-height: 1.4; transition: border-color var(--dur-1) var(--ease); }
.cxa-select { padding-right: 32px; text-overflow: ellipsis; }
.cxa-ai-instructions, .cxa-ai-fixes .coding-field textarea { padding: 10px 12px; min-height: 80px; resize: vertical; }
.cxa-select:hover, .cxa-ai input.cxa-ai-name:hover, .cxa-ai-instructions:hover, .cxa-ai-fixes .coding-field input:hover, .cxa-ai-fixes .coding-field textarea:hover { border-color: var(--text-muted); }
.cxa-select:focus, .cxa-ai input.cxa-ai-name:focus, .cxa-ai-instructions:focus, .cxa-ai-fixes .coding-field input:focus, .cxa-ai-fixes .coding-field textarea:focus { border-color: var(--text); }

.cxa-ai-advanced { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxa-ai-advanced > .cxk-disclosure { padding: var(--sp-3) 24px; }
.cxa-ai-advanced > .cxk-disclosure + .cxk-disclosure { border-top: 1px solid var(--line); }
.cxa-ai-subheading { margin: var(--sp-5) 0 var(--sp-2); color: var(--text); font: 640 14px / 1.4 var(--font-sans); letter-spacing: normal; }
.cxa-ai-list { display: flex; flex-direction: column; gap: var(--sp-3); margin-top: var(--sp-3); }
.cxa-ai-category-role, .cxa-ai-fix-role { display: grid; gap: var(--sp-3); min-width: 0; padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--bg); }
.cxa-ai-role-head { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: var(--sp-2); align-items: start; }
.cxa-ai-field { display: grid; gap: var(--sp-1); min-width: 0; }
.cxa-ai-field-label { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxa-ai-add { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin-top: var(--sp-3); }
.cxa-ai-add input.cxa-ai-name { flex: 1 1 200px; width: auto; }
.cxa-ai-routing { display: flex; flex-direction: column; }
.cxa-ai-routing .cxa-ai-row { padding: var(--sp-2) 0; }
.cxa-ai-routing .cxa-ai-label { padding-top: 10px; }

.cxa-ai-fixes .coding-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-3); }
.cxa-ai-fixes .coding-field { display: grid; gap: var(--sp-1); min-width: 0; color: var(--text); font: 12px / 1.4 var(--font-mono); }
.cxa-ai-fixes .coding-field > span { font-weight: 600; }
.cxa-ai-fixes .coding-wide { grid-column: 1 / -1; }
.cxa-ai-fixes .coding-auto { display: flex; flex-wrap: wrap; gap: var(--sp-3); margin: 0; padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); }
.cxa-ai-fixes .coding-auto legend { padding: 0 var(--sp-1); color: var(--text); font: 600 12px / 1.4 var(--font-mono); }
.cxa-ai-fixes .coding-auto label { display: flex; align-items: center; gap: var(--sp-2); color: var(--text); font: 12px / 1.4 var(--font-mono); }
.cxa-ai-fixes .coding-auto input { width: 16px; height: 16px; accent-color: var(--text); }
.cxa-ai-fixes .coding-auto .coding-auto-warning { flex-basis: 100%; margin: 0; color: var(--text); font: 13px / 1.5 var(--font-sans); }
.cxa-ai-fixes .coding-note { margin: 0; color: var(--text-muted); font: 12px / 1.6 var(--font-sans); }
.cxa-ai-fixes .coding-workflow { margin-top: var(--sp-5); padding-top: var(--sp-4); border-top: 1px solid var(--line); }
.cxa-ai-fixes .coding-workflow h4 { margin: 0 0 var(--sp-2); color: var(--text); font: 640 14px / 1.4 var(--font-sans); }
.cxa-ai-fixes .coding-workflow p { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxa-ai-fixes .coding-workflow-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); margin-block: var(--sp-3); }
.cxa-ai-fixes .coding-workflow pre { box-sizing: border-box; max-width: 100%; max-height: 260px; margin: var(--sp-3) 0 0; padding: var(--sp-3); overflow: auto; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 12px / 1.5 var(--font-mono); white-space: pre; }
.cxa-ai-fixes .btn-small { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: var(--h-control-sm); padding: 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-ui); font-weight: var(--fw-ui); line-height: var(--lh-ui); text-transform: lowercase; cursor: pointer; }
.cxa-ai-fixes .btn-small:hover { border-color: var(--text); }
.cxa-ai-fixes .btn-small:disabled { border-color: var(--line); background: var(--raised); color: var(--text-faint); cursor: not-allowed; }

@media (max-width: 640px) {
  .cxa-ai-row { grid-template-columns: minmax(0, 1fr); }
  .cxa-ai-label { padding-top: 0; }
  .cxa-ai-role-head { grid-template-columns: minmax(0, 1fr); }
  .cxa-ai-fixes .coding-fields { grid-template-columns: minmax(0, 1fr); }
  .cxa-ai-fixes .coding-wide { grid-column: auto; }
  .cxa-ai-advanced > .cxk-disclosure { padding: var(--sp-3) var(--sp-4); }
}

@media (pointer: coarse) {
  .cxa-ai-fixes .btn-small { min-height: var(--h-touch); }
  .cxa-ai-fixes .coding-auto input { width: 20px; height: 20px; }
}
`;
