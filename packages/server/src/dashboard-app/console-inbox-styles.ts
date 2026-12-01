export const consoleInboxStyles = `
.cxi-wrap { min-width: 0; }
.cxi-wrap[hidden], .cxi-brief[hidden], .cxi-bar[hidden], .cxi-toolbar[hidden], .cxi-bulk[hidden], .cxi-chip[hidden] { display: none; }
.cxi-page { min-width: 0; }
.cxi-brief { margin: 0 0 var(--sp-5); }
.cxi-bar { margin: 0 0 var(--sp-4); }
.cxi-moment { min-width: 0; }
.cxi-moment:empty { display: none; }

.cxi-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); min-width: 0; }
.cxi-toolbar .ui-segmented { flex: none; }
.cxi-toolbar .cxi-export { margin-left: auto; }
.cxi-filter { position: relative; display: inline-flex; align-items: center; flex: 0 1 240px; min-width: 160px; }
.cxi-filter-label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.cxi-toolbar .cxi-filter-input[type="search"] { box-sizing: border-box; width: 100%; height: var(--h-control); margin: 0; padding: 0 44px 0 var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-input) / 1 var(--font-mono); appearance: none; -webkit-appearance: none; }
.cxi-toolbar .cxi-filter-input[type="search"]:hover { border-color: var(--line-strong); }
.cxi-toolbar .cxi-filter-input[type="search"]::placeholder { color: var(--text-faint); opacity: 1; }
.cxi-filter-key { position: absolute; right: var(--sp-2); display: inline-flex; pointer-events: none; }
.cxi-filter-input:focus ~ .cxi-filter-key { display: none; }
.cxi-chip { display: inline-flex; flex: none; align-items: center; gap: var(--sp-2); box-sizing: border-box; height: var(--h-segmented); margin: 0; padding: 0 var(--sp-3); border: 1px solid var(--line-strong); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 12px / 1 var(--font-mono); white-space: nowrap; cursor: pointer; }
.cxi-chip:hover { border-color: var(--text-muted); }

.cxi-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); box-sizing: border-box; min-height: var(--h-segmented); }
.cxi-bulk-count { color: var(--text); font: 600 12px / 1.4 var(--font-mono); }
.cxi-sep { color: var(--text-faint); font: 12px / 1 var(--font-mono); }

.cxi-region { --cxi-dot-gap: 3ch; --cxi-rank: 28px; --cxi-sev: 116px; --cxi-count: 60px; --cxi-agent: 200px; --cxi-cols: var(--cxi-sev) minmax(0, 1fr) var(--cxi-count) var(--cxi-agent); min-width: 0; }
.cxi-region[data-ranked] { --cxi-cols: var(--cxi-rank) var(--cxi-sev) minmax(0, 1fr) var(--cxi-count) var(--cxi-agent); }
.cxi-region[data-fold] { --cxi-cols: var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
.cxi-region[data-fold][data-ranked] { --cxi-cols: var(--cxi-rank) var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
.cxi-region[data-display="reports"] { --cxi-cols: var(--cxi-sev) minmax(0, 1fr); }
.cxi-region .skel { display: block; }

.cxi-head { display: flex; align-items: stretch; box-sizing: border-box; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--raised); }
.cxi-head-cells { display: grid; grid-template-columns: var(--cxi-cols); column-gap: var(--sp-3); align-items: center; flex: 1 1 auto; min-width: 0; padding: var(--sp-2) var(--sp-3) var(--sp-2) 0; color: var(--text-muted); font: 600 var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxi-head-phone { display: flex; }
.cxi-head-end { justify-self: end; text-align: right; }

.cxi-list { min-width: 0; }
.cxi-row { position: relative; display: flex; align-items: stretch; box-sizing: border-box; min-height: 66px; scroll-margin-block: calc(var(--h-topbar) + var(--sp-4)) calc(var(--h-statusbar) + var(--sp-4)); border-bottom: 1px solid var(--line); transition: background var(--dur-1) var(--ease); }
.cxi-row:hover { background: var(--hover); }
.cxi-row[data-selected] { background: var(--hover); }
.cxi-row:has(> .cxi-link[aria-current="true"]) { background: var(--sel); box-shadow: inset -2px 0 0 var(--text); }
.cxi-check { display: flex; flex: none; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; margin: 0; cursor: pointer; }
.cxi-check-input { width: 16px; height: 16px; margin: 0; accent-color: var(--text); cursor: pointer; }
.cxi-check-input:focus-visible { outline-offset: 2px; }

.cxi-link { display: grid; grid-template-columns: var(--cxi-cols); column-gap: var(--sp-3); align-items: center; flex: 1 1 auto; box-sizing: border-box; min-width: 0; padding: var(--sp-3) var(--sp-3) var(--sp-3) 0; color: var(--text); text-decoration: none; }
.cxi-link:hover { color: var(--text); text-decoration: none; }
.cxi-link:focus-visible { outline-offset: -2px; }
.cxi-link-phone { grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--sp-3); padding-right: var(--gutter); }

.cxi-rank { min-width: 0; }
.cxi-sev { min-width: 0; white-space: nowrap; }
.cxi-sev-none { display: inline-flex; align-items: center; gap: 7px; color: var(--text-faint); font: 12px / var(--lh-meta) var(--font-mono); }
.cxi-sev-none .cxi-sev-word { color: var(--text-muted); }
.cxi-issue { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cxi-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; min-width: 0; margin: 0; overflow: hidden; color: var(--text); font: var(--fw-row) var(--fs-row) / var(--lh-row) var(--font-sans); letter-spacing: var(--ls-row); overflow-wrap: anywhere; }
.cxi-report .cxi-title { font: 400 14px / 1.45 var(--font-sans); letter-spacing: 0; }
.cxi-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--sp-3); min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxi-id { color: var(--text-faint); font: var(--fw-id) var(--fs-id) / var(--lh-id) var(--font-mono); letter-spacing: var(--ls-id); text-transform: uppercase; white-space: nowrap; }
.cxi-path { min-width: 0; max-width: 100%; overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
.cxi-ago { color: var(--text-faint); white-space: nowrap; }
.cxi-issue .cxi-meta { overflow-x: clip; }
.cxi-issue:not(.cxi-report) .cxi-ago { position: relative; }
.cxi-issue:not(.cxi-report) .cxi-meta > :has(+ .cxi-ago) { margin-right: calc(var(--cxi-dot-gap) - var(--sp-3)); }
.cxi-issue:not(.cxi-report) .cxi-ago::before { content: "·" / ""; position: absolute; right: calc(100% + (var(--cxi-dot-gap) - 1ch) / 2); }
.cxi-issue:not(.cxi-report) .cxi-meta > :has(+ .cxi-agent-meta) { margin-right: calc(var(--cxi-dot-gap) - var(--sp-3)); }
.cxi-issue:not(.cxi-report) .cxi-agent-meta { position: relative; }
.cxi-issue:not(.cxi-report) .cxi-agent-meta::before { content: "·" / ""; position: absolute; right: calc(100% + (var(--cxi-dot-gap) - 1ch) / 2); color: var(--text-faint); }
.cxi-count { justify-self: end; }
.cxi-agent { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cxi-last { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); white-space: nowrap; }

.cxi-region .agent-chip .agent-line { flex-wrap: wrap; min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.cxi-region .agent-name { min-width: 0; }
.cxi-region .agent-state { display: inline-flex; flex: none; gap: 6px; white-space: nowrap; }
.cxi-meta .cxi-agent { display: inline-flex; flex: 0 0 100%; flex-direction: row; }
.cxi-meta .cxi-agent.cxi-agent-meta { flex: 0 1 auto; }
.cxi-meta .agent-chip, .cxi-line3 .agent-chip { flex-direction: row; flex-wrap: wrap; gap: 0 var(--sp-2); overflow-x: clip; }
.cxi-meta .agent-chip .agent-sub:not(.agent-failed), .cxi-line3 .agent-chip .agent-sub:not(.agent-failed) { position: relative; }
.cxi-meta .agent-chip > :has(+ .agent-sub:not(.agent-failed)), .cxi-line3 .agent-chip > :has(+ .agent-sub:not(.agent-failed)) { margin-right: calc(var(--cxi-dot-gap) - var(--sp-2)); }
.cxi-meta .agent-chip .agent-sub:not(.agent-failed)::before, .cxi-line3 .agent-chip .agent-sub:not(.agent-failed)::before { content: "·" / ""; position: absolute; right: calc(100% + (var(--cxi-dot-gap) - 1ch) / 2); }

.cxi-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cxi-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--sp-2); min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxi-line1 { flex-wrap: nowrap; align-items: flex-start; }
.cxi-line1 .cxi-rank { flex: none; min-width: 2ch; }
.cxi-line2 { align-items: center; }
.cxi-line3 { padding-top: 2px; }

.cxi-end { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--sp-2) var(--sp-4); padding: var(--sp-4) 0; color: var(--text-faint); font: 12px / 1.4 var(--font-mono); }
.cxi-end-sort { margin-left: auto; text-align: right; }
.cxi-end-link { color: var(--text-muted); text-decoration: underline; text-underline-offset: 3px; }
.cxi-end-link:hover { color: var(--text); }

.cxi-pager { display: flex; align-items: center; justify-content: center; gap: var(--sp-2); padding: 0 0 var(--sp-4); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxi-pager-button { box-sizing: border-box; min-height: 32px; margin: 0; padding: 0 var(--sp-3); border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.cxi-pager-button:hover { background: var(--hover); }
.cxi-pager-button[aria-disabled="true"] { color: var(--text-faint); cursor: not-allowed; }
.cxi-pager-button[aria-disabled="true"]:hover { background: transparent; }

.cxi-empty { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxi-empty .cxk-milestones { margin: 0; }
.cxi-testo-rest .agent-testo-walker { left: calc(100% - 48px); }
.cxi-blocked { min-width: 0; }
.cxi-blocked-failure { margin: var(--sp-2) 0 0; color: var(--danger); font: 14px / 1.5 var(--font-sans); }
.cxi-blocked-failure:empty { display: none; }
.cxi-blocked-added { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
@media (prefers-reduced-motion: reduce) {
  .cxi-testo-rest .agent-testo-walker { left: calc(50% - 24px); }
}
:host([data-motion="reduced"]) .cxi-testo-rest .agent-testo-walker { left: calc(50% - 24px); }

@media (min-width: 1024px) and (max-width: 1439px) {
  .cx-workspace[data-pane-open] .cxi-region { --cxi-cols: var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
  .cx-workspace[data-pane-open] .cxi-region[data-ranked] { --cxi-cols: var(--cxi-rank) var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
  .cx-workspace[data-pane-open] .cxi-region[data-display="reports"] { --cxi-cols: var(--cxi-sev) minmax(0, 1fr); }
}

@media (max-width: 640px) {
  .cxi-blocked .ui-notice { flex-wrap: wrap; }
  .cxi-blocked .ui-notice-text { flex: 1 1 calc(100% - 28px); min-width: 0; }
  .cxi-blocked .ui-notice-action { max-width: 100%; margin-left: 0; }
  .cxi-blocked .ui-notice-action .ui-btn { max-width: 100%; overflow-wrap: anywhere; }
  .cxi-toolbar { flex-wrap: nowrap; overflow-x: auto; margin-inline: calc(var(--gutter) * -1); padding-inline: var(--gutter); scrollbar-width: none; }
  .cxi-toolbar::-webkit-scrollbar { display: none; }
  .cxi-toolbar > * { flex: none; }
  .cxi-toolbar .cxi-filter { flex: 0 0 220px; }
  .cxi-toolbar .cxi-export { margin-left: 0; }
  .cxi-bulk { gap: var(--sp-2); }
  .cxi-bulk .cxi-sep { display: none; }
  .cxi-end { justify-content: flex-start; }
  .cxi-end-sort { margin-left: 0; text-align: left; }
}

@media (pointer: coarse) {
  .cxi-check-input { width: 20px; height: 20px; }
  .cxi-pager-button { min-width: var(--h-touch); min-height: var(--h-touch); }
  .cxi-end-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxi-chip { min-height: var(--h-touch); }
}
`;
