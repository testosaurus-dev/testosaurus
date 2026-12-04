import { issueReportersStyles } from './console-issue-reporters-styles';

export const consoleIssueStyles = `
.cxs-content { display: flex; flex-direction: column; gap: var(--sp-5); box-sizing: border-box; min-width: 0; }
.cxs-content[hidden] { display: none; }
.cxs-content[data-layout="pane"] { margin-top: calc(var(--sp-3) - 2 * var(--sp-4)); }
.cxs-content > * { min-width: 0; margin-top: 0; margin-bottom: 0; }

.cxs-page { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; min-height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); background: var(--bg); color: var(--text); }
.cxs-page-body { display: block; flex: 1 1 auto; min-width: 0; }
.cxs-col-main { box-sizing: border-box; min-width: 0; padding: var(--sp-6) var(--gutter) var(--sp-8); }
.cxs-col-side { display: flex; flex-direction: column; gap: var(--sp-5); box-sizing: border-box; min-width: 0; padding: 0 var(--gutter) var(--sp-8); }
.cxs-col-side:empty { display: none; }
.cxs-col-side > * { min-width: 0; }
.cxs-title { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fw-h2) var(--fs-h2) / var(--lh-h2) var(--font-sans); letter-spacing: var(--ls-h2); overflow-wrap: anywhere; }
.cxs-title:focus-visible { outline-offset: 4px; }
.cxs-title:focus:not(:focus-visible),
.cxs-title[data-quiet-focus]:focus { outline-color: transparent; }
@media (min-width: 1280px) {
  .cxs-page[data-layout="page"] .cxs-page-body { display: grid; grid-template-columns: minmax(0, 1fr) 560px; align-items: stretch; }
  .cxs-page[data-layout="page"] .cxs-col-side { padding-top: var(--sp-6); border-left: 1px solid var(--line); background: var(--surface); }
}

.cxs-bar { position: sticky; top: var(--h-topbar); z-index: var(--z-sticky); display: flex; align-items: center; gap: var(--sp-4); box-sizing: border-box; min-height: 44px; padding: 0 var(--gutter); border-bottom: 1px solid var(--line); background: var(--bg); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxs-bar-button { display: inline-flex; align-items: center; justify-content: center; gap: var(--sp-1); box-sizing: border-box; min-width: var(--h-control-sm); min-height: var(--h-control-sm); margin: 0; padding: 0 var(--sp-2); border: 1px solid transparent; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 13px / 1 var(--font-mono); cursor: pointer; transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.cxs-bar-button:hover { background: var(--hover); }
.cxs-bar-id { color: var(--text); font: var(--fw-id) var(--fs-id) / var(--lh-id) var(--font-mono); letter-spacing: var(--ls-id); text-transform: uppercase; }
.cxs-bar-pos { color: var(--text-muted); }
.cxs-bar-keys { display: flex; align-items: center; gap: var(--sp-4); margin-left: auto; }
.cxs-bar-hint { display: inline-flex; align-items: center; gap: var(--sp-1); white-space: nowrap; }
.cxs-bar-hint .ui-kbd + .ui-kbd { margin-left: 2px; }
.cxs-bar-hint .ui-kbd:last-of-type { margin-right: var(--sp-1); }
.cxs-bar[data-variant="phone"] { top: 0; min-height: 52px; gap: var(--sp-1); padding: 0 var(--sp-2) 0 var(--sp-1); }
.cxs-bar[data-variant="phone"] .cxs-bar-button { min-width: 44px; min-height: 44px; }
.cxs-bar[data-variant="phone"] .cxs-back { padding: 0 var(--sp-3); }
.cxs-bar-center { display: flex; flex: 1 1 auto; flex-direction: column; align-items: center; min-width: 0; }
.cxs-bar-center .cxs-bar-pos { font: 12px / 1.3 var(--font-mono); }
.cxs-pager { display: flex; flex: none; }
.cxs-pager-button { font-size: 16px; }
@media (max-width: 899px) {
  .cxs-bar-keys { display: none; }
}
@media (pointer: coarse) {
  .cxs-bar-keys { display: none; }
  .cxs-bar-button { min-width: var(--h-touch); min-height: var(--h-touch); }
}

.cxs-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxs-meta .ui-sev { flex: none; }
.cxs-meta .cxs-chip { padding: 2px var(--sp-2); border: 1px solid var(--sev-critical-chip-line); border-radius: var(--r-xs); background: var(--sev-critical-chip); color: var(--sev-critical-chip-ink); }
.cxs-meta .tag { color: var(--text); }
.cxs-count, .cxs-path, .cxs-dates { color: var(--text-muted); overflow-wrap: anywhere; }
.cxs-link { color: inherit; text-decoration: underline; text-decoration-thickness: 1px; text-decoration-color: var(--line-strong); text-underline-offset: 3px; }
.cxs-link:hover { text-decoration-color: currentColor; }

.cxs-block { box-sizing: border-box; min-width: 0; }
.cxs-block-plain { padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); }
.cxs-block-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-1) var(--sp-3); }
.cxs-block-copy { max-width: var(--measure); margin: var(--sp-2) 0 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-block-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin-top: var(--sp-3); }
.cxs-block-line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); }
.cxs-state-line { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }

.loop-card { container-type: inline-size; overflow: hidden; border: 1px solid var(--line); border-left: 2px solid var(--signal-line); border-radius: var(--r-sm); background: var(--bg); }
.loop-head { display: flex; align-items: center; gap: var(--sp-2); padding: 10px var(--sp-4); border-bottom: 1px solid var(--line); }
.loop-head .agent-testo { flex: none; }
.loop-eyebrow { color: var(--signal-text); font: var(--fw-eyebrow) var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.loop-agent { margin-left: auto; min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.loop-log { padding: var(--sp-3) var(--sp-4) 0; color: var(--text); font: 12.5px / 1.75 var(--font-mono); }
.loop-line { overflow-wrap: anywhere; }
.cxs-pr { white-space: nowrap; }
@container (max-width: 359px) {
  .cxs-pr { white-space: normal; }
}
.fix-glyph, .fix-word { color: var(--signal-text); }
.fix-word { font-weight: 600; }
.fix-checks-failed, .fix-checks-failed .fix-glyph { color: var(--danger); }
.loop-test { color: var(--text-muted); }
.loop-note { color: var(--text-muted); }
.loop-summary { padding: var(--sp-3) var(--sp-4) var(--sp-4); color: var(--text); font: 13.5px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.loop-summary .cxk-code { font-size: 12.5px; }
.loop-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); }
.loop-recorded { margin-left: auto; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }

.cxs-eyebrow-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-3); }
.cxs-analysing { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxs-prose { max-width: var(--measure); margin: var(--sp-2) 0 0; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxs-prose .cxk-code { font-size: 13px; }
.cxs-summary .ui-notice { margin-top: var(--sp-3); }
.cxs-summary .ui-notice:first-child { margin-top: 0; }
.cxs-analysis { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-5); }
.cxs-steps, .cxs-cause { min-width: 0; }
.cxs-list { margin: var(--sp-2) 0 0; padding-left: 1.6em; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxs-list li { margin: 0 0 var(--sp-1); padding-left: var(--sp-1); overflow-wrap: anywhere; }
.cxs-list li::marker { color: var(--text-faint); font-family: var(--font-mono); }
@media (min-width: 1280px) {
  .cxs-page[data-layout="page"] .cxs-analysis { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--sp-7); }
}

.cxs-notes { min-width: 0; }
.cxs-notes-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-3); }
.cxs-hint { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-muted { margin: var(--sp-2) 0 0; color: var(--text-muted); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxs-notes .guidance-panel { margin: var(--sp-2) 0 0; padding: 0; border: 0; background: transparent; }
.cxs-notes .guidance-panel > h3 { display: none; }
.cxs-notes .guidance-handoff { display: none; }
.cxs-notes [hidden] { display: none; }
.cxs-notes .guidance-notes { margin-top: 0; }
.cxs-notes .guidance-notes > summary { display: none; }
.cxs-notes .guidance-panel textarea { box-sizing: border-box; width: 100%; min-height: 96px; padding: var(--sp-2) var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-input) / 1.6 var(--font-sans); }
.cxs-notes .guidance-panel p, .cxs-notes .guidance-panel pre { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-notes .guidance-panel .muted { color: var(--text-muted); font-size: var(--fs-small); }
.cxs-notes .guidance-panel .error { min-height: 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-notes .guidance-comparison { border-color: var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxs-notes .guidance-history-entry { border-top-color: var(--line); }
.cxs-notes .btn-small { min-height: var(--h-control); padding: 0 var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; }
.cxs-notes .guidance-history > summary { color: var(--text-muted); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; cursor: pointer; }
.cxs-notes .btn-small:hover { border-color: var(--text); background: var(--surface); }
.cxs-notes .btn-small.primary { border-color: var(--field-line); background: var(--surface); color: var(--text); }
.cxs-notes .btn-small:disabled { border-color: var(--line); background: var(--raised); color: var(--text-faint); opacity: 1; cursor: not-allowed; }
@media (pointer: coarse) {
  .cxs-notes .btn-small { min-height: var(--h-touch); }
}

.cxs-footer { position: sticky; bottom: var(--h-statusbar); z-index: var(--z-sticky); display: flex; align-items: center; box-sizing: border-box; min-height: 56px; padding: 0 var(--gutter); border-top: 1px solid var(--line); background: var(--surface); }
.cxs-footer:empty { display: none; }
.cxs-page[data-layout="phone"] .cxs-footer { bottom: 0; padding: var(--sp-2) var(--sp-4) calc(var(--sp-2) + env(safe-area-inset-bottom)); }
.cxs-footer-row { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; width: 100%; min-width: 0; }
.cxs-footer-row .cxk-action { flex: none; }
.cxs-spacer { flex: 1 1 auto; }
.cxs-footer-row [data-action="keys"] .ui-kbd { margin-right: var(--sp-1); }
.cxs-footer-row[data-compact="true"] { gap: var(--sp-2); }
.cxs-footer-primary { flex: 1 1 0; min-width: 0; }
.cxs-footer-row .cxs-more-compact .ui-btn { width: var(--h-touch); min-width: var(--h-touch); min-height: var(--h-touch); padding: 0; font-size: 16px; }
.cxs-footer-row .cxs-more-solo { flex: 1 1 auto; }
.cxs-footer-row .cxs-more-solo .ui-btn { width: 100%; min-height: var(--h-touch); }
.cxs-footer-row[data-compact="true"] .cxs-footer-primary { min-height: var(--h-touch); }
@media (max-width: 640px) {
  .cxs-footer-row .cxk-menu { max-width: calc(100vw - 2 * var(--sp-4)); }
}
${issueReportersStyles}`;
