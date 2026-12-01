export const consoleOverviewStyles = `
.cxo-page { min-width: 0; }
.cxo-page .ui-page-header { flex-direction: row; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--sp-3) var(--sp-4); }
.cxo-page .ui-page-header .ui-page-title-row { flex: 1 1 auto; }
.cxo-page .ui-page-header .ui-page-actions { flex: none; margin-top: 0; }
.cxo-body { display: flex; flex-direction: column; min-width: 0; }
.cxo-slot { min-width: 0; }
.cxo-muted { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxo-glance { margin: 0 0 var(--sp-5); }
.cxo-glance .cxk-brief { margin: 0 0 var(--sp-5); }
.cxo-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-4); }
.cxo-stat { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-1); box-sizing: border-box; min-width: 0; padding: var(--sp-5) var(--sp-6); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxo-stat-eyebrow { margin: 0; color: var(--text-muted); font: var(--fw-eyebrow) var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxo-stat-num { margin: 0; color: var(--text); font: var(--fw-numeral) var(--fs-numeral) / var(--lh-numeral) var(--font-mono); letter-spacing: var(--ls-numeral); }
.cxo-stat-zero { color: var(--text-muted); }
.cxo-stat .fix-count { color: var(--signal-text); }
.cxo-stat-critical { margin: 0; color: var(--sev-critical); font: 600 13px / 1.4 var(--font-mono); }
.cxo-stat-link { margin-top: var(--sp-2); color: var(--text); font: 13px / 1.4 var(--font-mono); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxo-stat-link:hover { text-decoration-color: var(--text-muted); }

.cxo-issues { display: flex; flex-direction: column; margin: 0 calc(-1 * var(--sp-6)); }
.cxo-issue { box-sizing: border-box; display: grid; grid-template-columns: 104px minmax(0, 1fr) 64px 200px; align-items: center; gap: var(--sp-4); padding: var(--sp-3) var(--sp-6); border-top: 1px solid var(--line); color: var(--text); text-decoration: none; transition: background var(--dur-1) var(--ease); }
.cxo-issue-member { grid-template-columns: 104px minmax(0, 1fr) 64px; }
.cxo-issue:first-child { border-top: 0; }
.cxo-issue:hover { background: var(--hover); }
.cxo-issue-sev { display: inline-flex; align-items: center; min-width: 0; }
.cxo-sev-none { color: var(--text-faint); font: 600 13px / 1 var(--font-mono); }
.cxo-issue-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cxo-issue-meta { min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxo-issue-meta .agent-chip { flex-direction: row; flex-wrap: wrap; gap: 0 var(--sp-2); }
.cxo-issue-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); font: 14px / 1.4 var(--font-sans); }
.cxo-issue .ui-count { justify-self: end; }
.cxo-issue-chip { display: inline-flex; justify-self: stretch; min-width: 0; }
.cxo-issue .agent-chip { display: inline-flex; justify-self: start; min-width: 0; max-width: 100%; }
.cxo-issue .agent-chip .agent-line { flex-wrap: wrap; min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.cxo-issue .agent-name { min-width: 0; }
.cxo-issue .agent-state { display: inline-flex; flex: none; gap: 6px; white-space: nowrap; }
.cxo-top-all { color: var(--text); font: 13px / 1.4 var(--font-mono); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }

.cxo-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-4); align-items: start; }
.cxo-columns .cxk-card { margin-bottom: 0; }
.cxo-agent-state { margin: 0 0 var(--sp-3); font: 13px / 1.4 var(--font-mono); }
.cxo-agent-state .agent-connection { text-decoration: none; }
.cxo-logs { display: flex; flex-direction: column; gap: var(--sp-2); margin: 0; padding: 0; list-style: none; }
.cxo-log { margin: 0; color: var(--text-muted); font: 12px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxo-log .fix-mark, .cxo-log .fix-word { color: var(--signal-text); }
.cxo-log-ref { color: var(--text); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxo-dests { display: flex; flex-direction: column; }
.cxo-dest { display: flex; flex-wrap: wrap; align-items: center; box-sizing: border-box; min-height: 40px; padding: var(--sp-2) 0; border-top: 1px solid var(--line); color: var(--text-muted); font: 13px / 1.4 var(--font-mono); text-decoration: none; overflow-wrap: anywhere; }
.cxo-dest:first-child { border-top: 0; }
.cxo-dest:hover .cxo-dest-name { text-decoration: underline; text-underline-offset: 3px; }
.cxo-dest-name { margin-right: .6ch; color: var(--text); font-weight: 600; }
.cxo-dest-action { margin-left: .6ch; color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
.cxo-dest-target { margin-left: .6ch; color: var(--text-muted); }

.cxo-insights { min-width: 0; }
.cxo-summary { margin: 0 0 var(--sp-4); color: var(--text); font: 16px / 1.5 var(--font-sans); }
.cxo-sparse { margin: calc(-1 * var(--sp-2)) 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxo-chart { margin: 0 0 var(--sp-4); }
.cxo-chart-plot { display: grid; grid-template-columns: 32px minmax(0, 1fr); grid-template-rows: 160px; }
.cxo-y { position: relative; height: 160px; }
.cxo-y-label { position: absolute; right: var(--sp-2); bottom: var(--at, 0%); transform: translateY(50%); color: var(--text-muted); font: 12px / 1 var(--font-mono); }
.cxo-chart-svg { display: block; width: 100%; height: 160px; overflow: visible; }
.cxo-chart-bar { fill: var(--text); fill-opacity: .85; }
.cxo-chart-base { stroke: var(--line); stroke-width: 1; }
.cxo-chart-grid { stroke: var(--line); stroke-width: 1; stroke-dasharray: 2 3; }
.cxo-x { display: flex; justify-content: space-between; gap: var(--sp-2); margin: var(--sp-2) 0 0 32px; color: var(--text-muted); font: 12px / 1.3 var(--font-mono); }
.cxo-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-4); }
.cxo-pair .cxk-card { margin-bottom: var(--sp-4); }
.cxo-rows { display: flex; flex-direction: column; }
.cxo-row { box-sizing: border-box; display: grid; grid-template-columns: 112px minmax(0, 1fr) 44px; align-items: center; gap: var(--sp-3); min-height: 36px; padding: var(--sp-1) 0; color: var(--text); font: 13px / 1.4 var(--font-mono); text-decoration: none; }
a.cxo-row:hover { background: var(--hover); }
.cxo-row-label { min-width: 0; overflow-wrap: anywhere; }
.cxo-row-name { color: var(--text-muted); }
.cxo-row-bar { display: block; height: 8px; border-radius: var(--r-xs); background: var(--raised); overflow: hidden; }
.cxo-row-fill { display: block; width: var(--w, 0%); height: 100%; border-radius: var(--r-xs); }
.cxo-fill-critical { background: var(--sev-critical); }
.cxo-fill-high { background: var(--sev-high); }
.cxo-fill-medium { background: var(--sev-medium); }
.cxo-fill-low { background: var(--text-muted); }
.cxo-fill-muted { background: var(--text-faint); }
.cxo-fill-neutral { background: var(--text); }
.cxo-row-count { color: var(--text); font: 600 13px / 1.2 var(--font-mono); text-align: right; }
.cxo-pages { display: flex; flex-direction: column; }
.cxo-page-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--sp-4); padding: 10px 0; border-top: 1px solid var(--line); }
.cxo-page-row:first-child { border-top: 0; }
.cxo-page-path { min-width: 0; color: var(--text); font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxo-page-link { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxo-page-link:hover { color: var(--text); }
.cxo-failures { margin: 0 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxo-failures-link { color: var(--text); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }

.cxo-empty { position: relative; min-height: 300px; }
.cxo-ghost { position: absolute; inset: 0; box-sizing: border-box; padding: var(--sp-4); overflow: hidden; border: 1px dashed var(--line-strong); border-radius: var(--r-sm); pointer-events: none; }
.cxo-ghost-eyebrow { margin: 0 0 var(--sp-3); color: var(--text-muted); font: var(--fw-eyebrow) var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxo-ghost .cxo-chart-svg { height: 150px; }
.cxo-ghost-bar { fill: var(--line-strong); }
.cxo-empty .ui-empty { position: relative; margin: 72px 0 0 var(--sp-6); }

@media (max-width: 899px) {
  .cxo-issue { grid-template-columns: 104px minmax(0, 1fr) auto; }
  .cxo-issue-chip { grid-column: 2 / -1; }
  .cxo-issue-chip .agent-chip { flex-direction: row; flex-wrap: wrap; gap: 0 var(--sp-2); }
}
@media (max-width: 640px) {
  .cxo-page .ui-page-header .ui-page-actions { flex-basis: 100%; }
  .cxo-glance .cxk-brief { margin-bottom: var(--sp-4); }
  .cxo-stats { grid-template-columns: minmax(0, 1fr); gap: 0; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
  .cxo-stat { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--sp-3); align-items: center; padding: var(--sp-3) var(--sp-4); border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; }
  .cxo-stat:first-child { border-top: 0; }
  .cxo-stat-eyebrow { grid-column: 1; grid-row: 1; }
  .cxo-stat-num { grid-column: 2; grid-row: 1 / span 3; font-size: 32px; }
  .cxo-stat-critical, .cxo-stat-link { grid-column: 1; margin-top: 0; }
  .cxo-issues { margin: 0 calc(-1 * var(--sp-4)); }
  .cxo-issue { grid-template-columns: minmax(0, 1fr) auto; gap: var(--sp-2) var(--sp-3); padding: var(--sp-3) var(--sp-4); }
  .cxo-issue-sev { grid-column: 1; grid-row: 1; }
  .cxo-issue .ui-count { grid-column: 2; grid-row: 1; }
  .cxo-issue-title, .cxo-issue-main { grid-column: 1 / -1; grid-row: 2; }
  .cxo-issue-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; overflow-wrap: anywhere; }
  .cxo-issue-chip { grid-column: 1 / -1; grid-row: 3; }
  .cxo-columns, .cxo-pair { grid-template-columns: minmax(0, 1fr); }
  .cxo-columns { gap: 0; }
  .cxo-columns .cxk-card { margin-bottom: var(--sp-4); }
  .cxo-row { grid-template-columns: 96px minmax(0, 1fr) 36px; }
  .cxo-page-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: var(--sp-1); }
  .cxo-page-link { grid-column: 1 / -1; }
  .cxo-empty .ui-empty { margin: 64px var(--sp-3) 0; }
}
@media (pointer: coarse) {
  .cxo-stat-link, .cxo-top-all, .cxo-page-link, .cxo-failures-link, .cxo-log-ref { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxo-issue, .cxo-dest, a.cxo-row { min-height: var(--h-touch); }
}
`;
