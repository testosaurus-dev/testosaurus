export const consoleKitStyles = `
.cxk-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }

.cxk-card { box-sizing: border-box; min-width: 0; margin: 0 0 var(--sp-4); padding: 20px 24px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); }
.cxk-card-danger { border-color: var(--danger-line); }
.cxk-card-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-2); }
.cxk-card-heading { margin: 0; color: var(--text); font: 640 16px / 1.3 var(--font-sans); letter-spacing: -.01em; }
.cxk-card-description { margin: var(--sp-1) 0 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxk-card-body { margin-top: var(--sp-4); min-width: 0; }
.cxk-card-footer { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin-top: var(--sp-4); }
.cxk-card-footer .cxk-status { margin-left: auto; }
@media (max-width: 640px) {
  .cxk-card { padding: 16px; }
  .cxk-card-footer .cxk-status { flex-basis: 100%; margin-left: 0; }
}

.cxk-table-wrap { box-sizing: border-box; max-width: 100%; overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxk-table-wrap:not([data-cxk-wide]):has(.cxk-menu:not([hidden])) { overflow: visible; }
.cxk-table { width: 100%; border-collapse: collapse; }
.cxk-table th, .cxk-table td { padding: 10px 16px; border-bottom: 1px solid var(--line); color: var(--text); font: 14px / 1.4 var(--font-sans); text-align: left; vertical-align: middle; }
.cxk-table th { background: var(--raised); color: var(--text-muted); font: 600 11px / 1.3 var(--font-mono); letter-spacing: var(--ls-id); text-transform: uppercase; white-space: nowrap; }
.cxk-table thead th:first-child { border-top-left-radius: var(--r-xs); }
.cxk-table thead th:last-child { border-top-right-radius: var(--r-xs); }
.cxk-table tbody tr { cursor: default; }
.cxk-table tbody tr:last-child td { border-bottom: 0; }
.cxk-table .cxk-end { text-align: right; }
.cxk-table-empty { color: var(--text-muted); }
@media (max-width: 640px) {
  .cxk-table thead { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); }
  .cxk-table tr, .cxk-table td, .cxk-table tbody, .cxk-table { display: block; width: 100%; box-sizing: border-box; }
  .cxk-table tr { padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--line); }
  .cxk-table tbody tr:last-child { border-bottom: 0; }
  .cxk-table td { display: flex; align-items: baseline; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-1) 0; border-bottom: 0; text-align: right; overflow-wrap: anywhere; }
  .cxk-table td::before { content: attr(data-label); flex: none; color: var(--text-muted); font: 11px / 1.3 var(--font-mono); letter-spacing: var(--ls-id); text-align: left; text-transform: uppercase; }
  .cxk-table td:not([data-label])::before { content: none; }
  .cxk-table .cxk-table-empty { text-align: left; }
}

.cxk-disclosure { min-width: 0; }
.cxk-disclosure-summary { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; min-height: 32px; color: var(--text); font: 13px / 1.4 var(--font-mono); list-style: none; cursor: pointer; }
.cxk-disclosure-summary::-webkit-details-marker { display: none; }
.cxk-disclosure-label { min-width: 0; overflow-wrap: anywhere; }
.cxk-chevron { display: inline-block; flex: none; color: var(--text-muted); transition: transform var(--dur-1) var(--ease); }
.cxk-disclosure[open] > .cxk-disclosure-summary .cxk-chevron { transform: rotate(90deg); }
.cxk-disclosure-body { padding-top: var(--sp-3); min-width: 0; }
@media (pointer: coarse) {
  .cxk-disclosure-summary { min-height: var(--h-touch); }
}

.cxk-toggle { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: var(--sp-3); align-items: center; box-sizing: border-box; min-height: 32px; }
.cxk-toggle-input { width: 16px; height: 16px; margin: 0; accent-color: var(--text); cursor: pointer; }
.cxk-toggle-label { color: var(--text); font: 14px / 1.4 var(--font-sans); cursor: pointer; }
.cxk-toggle-hint { grid-column: 2; margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
@media (pointer: coarse) {
  .cxk-toggle { min-height: var(--h-touch); }
  .cxk-toggle-input { width: 20px; height: 20px; }
}

.cxk-status { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxk-status[data-tone="error"] { color: var(--danger); }

.cxk-kv { display: grid; grid-template-columns: minmax(120px, max-content) minmax(0, 1fr); gap: var(--sp-2) var(--sp-5); margin: 0; }
.cxk-kv-term { margin: 0; color: var(--text-muted); font: 12px / 1.5 var(--font-mono); }
.cxk-kv-value { min-width: 0; margin: 0; color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
@media (max-width: 640px) {
  .cxk-kv { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .cxk-kv-value { margin-bottom: var(--sp-3); }
}

.cxk-code { padding: 1px 5px; border-radius: var(--r-xs); background: var(--raised); color: var(--text); font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }

.cxk-brief { margin: 0; color: var(--text); font: var(--fw-brief) var(--fs-brief) / var(--lh-brief) var(--font-sans); letter-spacing: var(--ls-brief); }
.cxk-brief-num { font: 700 17px / 1 var(--font-mono); letter-spacing: 0; }
.cxk-brief-link { color: inherit; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxk-brief-link:hover { text-decoration-color: currentColor; }
.cxk-brief-critical { color: var(--sev-critical); }
.cxk-brief-high { color: var(--sev-high); }
.cxk-brief-link.agent-brief { color: var(--signal-text); }

.cxk-milestones { box-sizing: border-box; margin: 0 0 var(--sp-5); }
.cxk-milestone-cells { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxk-milestone { display: flex; align-items: center; gap: var(--sp-3); box-sizing: border-box; min-width: 0; padding: var(--sp-3) var(--sp-4); border-left: 1px solid var(--line); }
.cxk-milestone:first-child { border-left: 0; }
.cxk-milestone-step { flex: none; color: var(--text-muted); font: 11px / 1.3 var(--font-mono); letter-spacing: var(--ls-id); }
.cxk-milestone-label { min-width: 0; color: var(--text); font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxk-milestone-glyph { flex: none; margin-left: auto; color: var(--text-muted); font: 13px / 1 var(--font-mono); }
.cxk-milestone[data-state="done"] .cxk-milestone-glyph { color: var(--text); }
.cxk-milestone[data-state="done"] .agent-milestone-done { color: var(--signal-text); }
.cxk-milestone-action { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin-top: var(--sp-3); }
.cxk-milestone-note { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxk-milestone-link { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 640px) {
  .cxk-milestone-cells { grid-auto-flow: row; grid-auto-columns: auto; }
  .cxk-milestone { border-left: 0; border-top: 1px solid var(--line); }
  .cxk-milestone:first-child { border-top: 0; }
}

.cxk-pill, .cxk-action { position: relative; display: inline-block; vertical-align: middle; }
.cxk-pill-button { display: inline-flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; height: var(--h-segmented); margin: 0; padding: 0 var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); font: 12px / 1 var(--font-mono); white-space: nowrap; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cxk-pill-button:hover, .cxk-pill-button[aria-expanded="true"] { border-color: var(--line-strong); }
.cxk-pill-name { color: var(--text-muted); font-weight: 400; }
.cxk-pill-value { color: var(--text); font-weight: 600; }

.cxk-menu { position: absolute; top: calc(100% + var(--sp-1)); left: 0; z-index: var(--z-menu); box-sizing: border-box; min-width: 200px; max-width: calc(100vw - 2 * var(--gutter)); max-height: min(60dvh, var(--cxk-room, 60dvh)); overflow-y: auto; overscroll-behavior: contain; padding: var(--sp-1); border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); box-shadow: var(--shadow); }
.cxk-menu[data-placement="up"] { top: auto; bottom: calc(100% + var(--sp-1)); }
.cxk-menu[data-fixed] { position: fixed; }
.cxk-menu[data-align="end"] { left: auto; right: 0; }
.cxk-pill-menu { min-width: 180px; }
.cxk-action-menu { min-width: 240px; }
.cxk-menu[hidden], .cxk-submenu[hidden] { display: none; }
.cxk-menu-item { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-2); box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 5px var(--sp-3); border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 13px / 1.3 var(--font-mono); text-align: left; cursor: pointer; transition: background var(--dur-1) var(--ease); }
.cxk-menu-item:hover { background: var(--hover); }
.cxk-menu-item:focus-visible { background: var(--hover); outline-offset: -2px; }
.cxk-menu-item[aria-checked="true"] { background: var(--sel); }
.cxk-menu-item[aria-disabled="true"] { color: var(--text-faint); cursor: not-allowed; }
.cxk-menu-item[aria-disabled="true"]:hover { background: transparent; }
.cxk-menu-danger { color: var(--danger); }
.cxk-menu-mark { flex: none; width: 12px; color: var(--text); font-size: 10px; text-align: center; }
.cxk-menu-label { min-width: 0; overflow-wrap: anywhere; }
.cxk-menu-hint { margin-left: auto; color: var(--text-muted); font: 12px / 1.3 var(--font-mono); }
.cxk-menu-chevron { margin-left: auto; color: var(--text-muted); }
.cxk-menu-reason { flex-basis: 100%; color: var(--text-muted); font: 12px / 1.4 var(--font-sans); }
.cxk-keycap { margin-left: auto; padding: 2px 5px 1px; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: var(--r-xs); background: var(--surface); color: var(--text-muted); font: 600 11px / 1 var(--font-mono); }
.cxk-submenu { margin: 0 0 var(--sp-1) var(--sp-3); padding-left: var(--sp-2); border-left: 1px solid var(--line); }
@media (max-width: 899px) {
  .cxk-keycap { display: none; }
}
@media (pointer: coarse) {
  .cxk-keycap { display: none; }
  .cxk-menu-item { min-height: var(--h-touch); }
}

.cxk-sheet-options { display: flex; flex-direction: column; gap: var(--sp-2); }
.cxk-sheet-option { flex-wrap: wrap; justify-content: flex-start; width: 100%; min-height: 44px; white-space: normal; text-align: left; }
.cxk-sheet-option[aria-pressed="true"] { border-color: var(--text); background: var(--sel); }
.cxk-sheet-option .cxk-menu-hint { margin-left: auto; }
.cxk-sheet-option .cxk-menu-reason { flex-basis: 100%; }
.cxk-sheet-group-end { flex: none; height: 1px; margin: var(--sp-2) 0 var(--sp-1); background: var(--line); }
.cxk-sheet-group { margin: var(--sp-3) 0 0; color: var(--text-muted); font: 600 11px / 1.3 var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
@media (pointer: coarse) {
  .cxk-sheet-option { min-height: var(--h-touch); }
}

@media (prefers-reduced-motion: no-preference) {
  :host(:not([data-motion="reduced"])) .ui-dots .ui-dots-step i:nth-child(2),
  :host(:not([data-motion="reduced"])) .ui-dots .ui-dots-step i:nth-child(3) { animation-iteration-count: 8; }
}
`;
