export const consoleIssuePartsStyles = `
.cxe-evidence, .cxe-reports { box-sizing: border-box; min-width: 0; margin: 0; }
.cxe-evidence [hidden], .cxe-reports [hidden] { display: none; }

.cxe-evidence-head, .cxe-reports-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-1) var(--sp-3); margin: 0 0 var(--sp-2); }
.cxe-evidence-head .ui-eyebrow, .cxe-reports-head .ui-eyebrow { margin: 0; }
.cxe-evidence-caption, .cxe-reports-sort { margin: 0; color: var(--text-muted); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); }
.cxe-evidence-caption { min-width: 0; overflow-wrap: anywhere; }
.cxe-evidence-tabs { margin: 0 0 var(--sp-3); min-width: 0; }
.cxe-evidence-tabs .ui-tabs { margin: 0; }
.cxe-evidence-status:empty { display: none; }
.cxe-evidence-status { margin: 0 0 var(--sp-3); }
.cxe-evidence-failure, .cxe-reports-failure { margin: 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxe-evidence-empty { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxe-panel { min-width: 0; }

.cxe-console { position: relative; box-sizing: border-box; max-height: 360px; overflow: auto; padding: var(--sp-3) var(--sp-4); border: 1px solid var(--ink-line); border-radius: var(--r-md); background: var(--ink-2); color: var(--ink-text); font: 12px / 1.7 var(--font-mono); }
.cxe-console:focus-visible { outline: var(--ring) solid var(--ink-focus); outline-offset: var(--ring-offset); }
.cxe-line { display: flex; align-items: baseline; gap: var(--sp-3); min-width: 0; }
.cxe-time { flex: none; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
.cxe-text { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.cxe-line-warn .cxe-text { color: var(--ink-medium); }
.cxe-line-error .cxe-text { color: var(--ink-critical); }
.cxe-mark { font-weight: 600; }

.cxe-shot-link { display: block; box-sizing: border-box; overflow: hidden; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); }
.cxe-shot { display: block; width: 100%; height: auto; max-height: 520px; object-fit: contain; object-position: top left; }

.cxe-replay { min-width: 0; max-width: 100%; overflow: hidden; container-type: inline-size; }
.cxe-replay .rr-player { border-radius: var(--r-md) !important; outline: 1px solid var(--line); outline-offset: -1px; }
.cxe-replay .rr-player__frame { border-radius: var(--r-md) var(--r-md) 0 0; }
.cxe-replay .rr-controller { border-radius: 0 0 var(--r-md) var(--r-md) !important; font-family: var(--font-mono); }
.cxe-replay .rr-timeline__time { font-size: 12px; }
.cxe-replay .rr-controller__btns button { font-family: var(--font-mono); font-size: 12px; }
.cxe-replay .rr-controller__btns button:focus-visible, .cxe-replay .rr-controller .switch input:focus-visible + label { outline: var(--ring) solid var(--focus); outline-offset: var(--ring-offset); }
.cxe-replay .rr-controller .switch .label { font-family: var(--font-mono); font-size: 12px; }
@media (pointer: coarse) {
  .cxe-replay .rr-controller__btns button { min-width: var(--h-touch); min-height: var(--h-touch); }
  .cxe-replay .rr-controller__btns .switch { min-height: var(--h-touch); }
}

.cxe-report-list { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.cxe-report { padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxe-report:last-child { border-bottom: 0; }
.cxe-report-text { margin: 0; color: var(--text); font: var(--fs-body) / 1.5 var(--font-sans); white-space: pre-line; overflow-wrap: anywhere; }
.cxe-report-text-empty { color: var(--text-muted); }
.cxe-report-tags { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-2); margin: var(--sp-1) 0 0; }
.cxe-report-meta, .cxe-report-reason { margin: var(--sp-1) 0 0; color: var(--text-muted); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); overflow-wrap: anywhere; }
.cxe-report-actions { margin: var(--sp-2) 0 0; }
.cxe-reports-more { margin: var(--sp-3) 0 0; }
.cxe-reports-more:empty { display: none; }
@media (pointer: coarse) {
  .cxe-report-actions .ui-btn-link, .cxe-evidence-failure .ui-btn-link, .cxe-reports-failure .ui-btn-link { min-height: var(--h-touch); }
}

.cxe-sheet .cx-sheet-body { min-width: 0; }
.cxe-sheet .detail-section { min-width: 0; margin: 0 0 var(--sp-5); }
.cxe-sheet .detail-section h3 { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxe-grouping { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxe-grouping-content { display: flex; flex-direction: column; gap: var(--sp-5); min-width: 0; }
.cxe-grouping-content > * { min-width: 0; margin-top: 0; margin-bottom: 0; }
.cxe-grouping-status, .cxe-grouping-loading, .cxe-grouping-note, .cxe-grouping-selection { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxe-grouping-status:empty, .cxe-grouping-alert:empty { display: none; }
.cxe-grouping-alert { box-sizing: border-box; padding: var(--sp-3) var(--sp-4); border: 1px solid var(--field-line); border-left: 3px solid var(--text); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxe-grouping-alert[data-tone="error"] { border-color: var(--danger-line); border-left-color: var(--danger); background: var(--danger-soft); color: var(--danger); }
.cxe-grouping-alert p { margin: 0 0 var(--sp-2); }
.cxe-grouping-alert > :last-child { margin-bottom: 0; }
.cxe-grouping-heading { margin: 0; color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxe-grouping-section .ui-eyebrow { margin: 0 0 var(--sp-2); }
.cxe-grouping-possible { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); }
.cxe-grouping-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: var(--sp-2) 0 0; }

.cxe-grouping-reports { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.cxe-grouping-report { display: flex; align-items: flex-start; gap: var(--sp-3); padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxe-grouping-select { display: flex; flex: none; align-items: center; justify-content: center; box-sizing: border-box; min-width: var(--sp-5); min-height: var(--sp-5); margin: 0; cursor: pointer; }
.cxe-grouping-check { width: 18px; height: 18px; margin: 0; accent-color: var(--text); cursor: pointer; }
.cxe-grouping-report-body { flex: 1 1 auto; min-width: 0; }
.cxe-grouping-reason { margin: var(--sp-1) 0 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxe-grouping-path { color: var(--text-faint); }
.cxe-grouping-report .cxe-report-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-4); }

.cxe-grouping-link { padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxe-grouping-link:last-child { border-bottom: 1px solid var(--line); }
.cxe-grouping-link-name { margin: 0 0 var(--sp-1); color: var(--text); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); overflow-wrap: anywhere; }
.cxe-grouping-link .ui-field { margin: var(--sp-2) 0 0; }

.cxe-grouping-merge { min-width: 0; }
.cxe-grouping-merge .cxk-disclosure-body > * { margin-top: 0; margin-bottom: var(--sp-3); }
.cxe-grouping-search { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-2); }
.cxe-grouping-search .ui-field { flex: 1 1 220px; }
.cxe-grouping-results { margin: 0; padding: 0; list-style: none; }
.cxe-grouping-results li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: 0; }
.cxe-grouping-result { flex: 1 1 14em; min-width: 0; justify-content: flex-start; text-align: left; white-space: normal; }
.cxe-grouping-merge-into { flex: none; }
.cxe-grouping-count:empty { display: none; }
.cxe-grouping-result[aria-pressed="true"] { border-color: var(--text); background: var(--hover); }
.cxe-grouping-preview:empty { display: none; }
.cxe-grouping-preview { box-sizing: border-box; padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxe-grouping-preview > * { margin: 0 0 var(--sp-2); }
.cxe-grouping-preview > :last-child { margin-bottom: 0; }
.cxe-grouping-preview-title { color: var(--text); font: var(--fw-h3) var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxe-grouping-preview-summary { color: var(--text); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }

.cxe-grouping-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-4); }
.cxe-grouping-selection { flex: 1 1 200px; min-width: 0; }
.cxe-grouping-footer-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--sp-2); }
.cxe-sheet .coding-panel .coding-heading { margin-bottom: var(--sp-3); }
.cxe-sheet .coding-panel .coding-heading h3 { margin: 0; font-size: 14px; }
.cxe-sheet .coding-panel .coding-intro { margin: 0 0 var(--sp-3); color: var(--text-muted); font-size: 12px; }
.cxe-sheet .coding-panel .coding-summary-preview { margin: var(--sp-3) 0 var(--sp-2); color: var(--text-soft); font-size: 12px; line-height: 1.65; }
.cxe-sheet .coding-panel .coding-disclosure p { color: var(--text-muted); font-size: 12px; line-height: 1.7; }
.cxe-sheet .coding-panel .coding-help { margin: var(--sp-2) 0; color: var(--text-muted); font-size: 12px; line-height: 1.7; }
.cxe-sheet .coding-panel .coding-model { margin-bottom: var(--sp-2); color: var(--text-faint); font: 12px / 1.6 var(--font-mono); }
.cxe-sheet .coding-panel .coding-run-error { margin: var(--sp-3) 0; padding: var(--sp-3); border: 1px solid var(--danger-line); border-radius: var(--r-md); background: var(--danger-soft); color: var(--danger); font-size: 12px; }
@media (pointer: coarse) {
  .cxe-sheet .btn-small, .cxe-sheet summary { min-height: var(--h-touch); }
  .cxe-grouping-select { min-width: var(--h-touch); min-height: var(--h-touch); }
  .cxe-grouping-sheet .ui-btn, .cxe-grouping-sheet .ui-field-input { min-height: var(--h-touch); }
  .cxe-grouping-sheet .cxs-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
}
@media (max-width: 640px) {
  .cxe-console { max-height: 280px; padding: var(--sp-3); }
  .cxe-sheet input:not([type="checkbox"]), .cxe-sheet select, .cxe-sheet textarea, .cxe-grouping-sheet .ui-field-input { font-size: 16px; }
  .cxe-grouping-footer-actions { width: 100%; }
}
`;
