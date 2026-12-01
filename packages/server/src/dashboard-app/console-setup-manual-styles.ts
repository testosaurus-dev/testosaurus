export const consoleSetupManualStyles = `
.cxq-manual { min-width: 0; }
.cxq-manual .cxq-step { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxq-manual .cxq-step > .cxc-heading { margin-bottom: 0; }
.cxq-manual .ui-form { min-width: 0; }
.cxq-manual .ui-form > .ui-btn { align-self: flex-start; }
.cxq-manual .cxq-address-tools { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2); }
.cxq-manual .cxq-saved { margin: var(--sp-1) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-saved:empty { display: none; }
.cxq-manual .cxq-note { margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-note[hidden] { display: none; }
.cxq-manual .cxq-limit:empty { display: none; }
.cxq-manual .cxq-links { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-5); margin: 0; }
.cxq-manual .cxq-install { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxq-manual .cxq-install > .ui-btn { align-self: flex-start; }
.cxq-manual .cxq-panel { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
.cxq-manual .cxq-panel[hidden] { display: none; }
.cxq-manual .cxq-panel .ui-code-scroll { white-space: pre-wrap; overflow-wrap: anywhere; }
.cxq-manual .cxq-panel-agent .ui-code-scroll { box-sizing: border-box; max-height: calc(24px + 12 * 20px); background: linear-gradient(var(--raised) 30%, transparent) 0 0 / 100% 28px no-repeat local, linear-gradient(transparent, var(--raised) 70%) 0 100% / 100% 28px no-repeat local, radial-gradient(farthest-side at 50% 0, var(--scroll-cue), transparent) 0 0 / 100% 10px no-repeat scroll, radial-gradient(farthest-side at 50% 100%, var(--scroll-cue), transparent) 0 100% / 100% 10px no-repeat scroll; --scroll-cue: color-mix(in srgb, var(--text) 28%, transparent); }
.cxq-manual .ui-field .ui-field-row { display: contents; }
.cxq-manual .ui-field .ui-field-label { order: 0; }
.cxq-manual .ui-field .ui-field-control { order: 1; }
.cxq-manual .ui-field .ui-field-hint { order: 2; text-align: left; }
.cxq-manual .ui-field .field-error { order: 3; }
.cxq-manual .ui-field .cxq-saved { order: 4; }
@media (max-width: 640px), (pointer: coarse) {
  .cxq-manual .ui-field-readonly .ui-field-control { flex-direction: column; align-items: stretch; border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--raised); }
  .cxq-manual .ui-field-readonly .ui-field-control:focus-within { border-color: var(--text); }
  .cxq-manual .ui-field-readonly .ui-field-input { padding-inline: 10px; border: 0; background: transparent; font-size: clamp(10px, 2.8vw, 12px); }
  .cxq-manual .ui-field-readonly .ui-copy { position: static; align-self: flex-end; margin: 0 6px 6px 0; transform: none; }
}
.cxq-manual .cxq-agent-line { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-failure { margin: 0; color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-failure:empty { display: none; }
.cxq-manual .cxq-body { margin: 0; color: var(--text); font: 15px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-live-line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxq-manual .cxq-live-line.live { color: var(--signal-text); }
.cxq-manual .cxq-sprite { display: inline-flex; flex: none; color: var(--text-muted); }
.cxq-manual .cxq-sprite .agent-testo { color: var(--text-muted); }
.cxq-manual .cxq-elapsed { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.cxq-manual .cxq-blocked:empty, .cxq-manual .cxq-diag:empty, .cxq-manual .cxq-analysis:empty { display: none; }
.cxq-manual .cxq-blocked { display: flex; flex-direction: column; gap: var(--sp-2); }
.cxq-manual .cxq-blocked .ui-notice { flex-wrap: wrap; }
.cxq-manual .cxq-added { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxq-manual .cxq-added:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.cxq-manual .cxq-diag { display: flex; flex-direction: column; gap: var(--sp-1); }
.cxq-manual .cxq-diag-reason { margin: 0; color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-diag-fix { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-hint { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-hint:empty { display: none; }
`;
