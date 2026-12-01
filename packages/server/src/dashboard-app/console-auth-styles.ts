export const consoleAuthStyles = `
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
`;
