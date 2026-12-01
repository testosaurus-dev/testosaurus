export const codingStyles = `
.coding-panel { min-width: 0; max-width: 100%; }
.coding-panel .coding-heading, .coding-panel .coding-run-heading, .coding-panel .coding-editor-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 0; }
.coding-panel .coding-heading > .btn-small { flex-shrink: 0; font-size: 11px; }
.coding-panel .coding-featured { display: grid; gap: 12px; min-width: 0; }
.coding-panel .coding-run { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; padding: 16px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); overflow-wrap: anywhere; }
.coding-panel .coding-featured > .coding-run[data-coding-state="completed"], .coding-panel .coding-featured > .coding-run[data-coding-state="active"] { border-color: var(--line-strong); }
.coding-panel .coding-run-heading { align-items: flex-start; }
.coding-panel .coding-run-heading strong { color: var(--text); font-size: 14px; line-height: 1.5; }
.coding-panel .coding-kind { flex-shrink: 0; padding: 2px 6px; border-radius: 4px; background: var(--raised); color: var(--text-muted); font-size: 10px; }
.coding-panel .coding-run-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 5px; color: var(--text-muted); font-size: 11px; line-height: 1.6; font-variant-numeric: tabular-nums; }
.coding-panel .coding-run-meta > span { min-width: 0; }
.coding-panel .coding-run-meta .coding-role-label { color: var(--text-soft); }
.coding-panel .coding-run-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
.coding-panel .btn-small { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; max-width: 100%; margin: 0; white-space: normal; text-decoration: none; line-height: 1.4; overflow-wrap: anywhere; }
.coding-panel .coding-quiet { background: transparent; color: var(--text-muted); border-color: transparent; padding-left: 4px; padding-right: 4px; }
.coding-panel .coding-quiet:hover { color: var(--text); background: var(--raised); border-color: transparent; }
.coding-panel .coding-summary-full { padding: 8px 0 4px; max-width: 100%; color: var(--text-soft); font-size: 12px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }
.coding-panel .coding-disclosure { min-width: 0; max-width: 100%; margin-top: 7px; }
.coding-panel .coding-disclosure > summary { padding: 6px 0; cursor: pointer; color: var(--text-muted); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
.coding-panel .coding-disclosure > summary:hover { color: var(--text); }
.coding-panel .coding-disclosure > summary::marker { color: var(--text-faint); }
.coding-panel .coding-disclosure pre { box-sizing: border-box; max-width: 100%; max-height: 280px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; margin: 7px 0; padding: 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--raised); color: var(--text-soft); font: 11px/1.7 var(--font-mono); }
.coding-panel .coding-test-result { min-width: 0; margin: 8px 0 12px; }
.coding-panel .coding-test-result > code { display: block; margin-bottom: 6px; color: var(--text-soft); font: 11px/1.7 var(--font-mono); overflow-wrap: anywhere; }
.coding-panel .coding-history, .coding-panel .coding-composer { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 8px; }
.coding-panel .coding-history > summary, .coding-panel .coding-composer > summary { font-size: 12px; font-weight: 550; min-height: 36px; box-sizing: border-box; }
.coding-panel .coding-history > .coding-run { margin-top: 10px; background: var(--raised); }
.coding-panel .coding-history .coding-run-heading strong { font-size: 12px; }
.coding-panel .coding-proposal-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 10px 0 7px; }
.coding-panel .coding-proposal-controls select { box-sizing: border-box; flex: 1 1 160px; width: 0; min-width: 0; max-width: 100%; min-height: 38px; margin: 0; padding: 8px 28px 8px 10px; font-size: 12px; background-color: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: 6px; }
.coding-panel .coding-proposal-controls > button { flex-shrink: 0; }
.coding-panel .coding-revision-editor { box-sizing: border-box; width: 100%; min-width: 0; margin: 14px 0; padding: 14px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--raised); }
.coding-panel .coding-editor-heading { flex-wrap: wrap; margin-bottom: 10px; }
.coding-panel .coding-editor-heading strong { color: var(--text); font-size: 12px; }
.coding-panel .coding-revision-editor label { display: block; margin: 0 0 6px; font-size: 11px; color: var(--text-muted); }
.coding-panel .coding-revision-editor textarea { display: block; box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 144px; margin: 0; padding: 10px 12px; resize: vertical; border: 1px solid var(--line-strong); border-radius: 6px; background: var(--surface); color: var(--text); font-size: 13px; line-height: 1.65; }
.coding-panel .coding-revision-editor > .btn-small { margin: 5px 8px 0 0; }
@media (max-width: 600px) {
  .coding-panel .coding-run { padding: 12px; }
  .coding-panel .btn-small, .coding-panel .coding-disclosure > summary { min-height: 44px; }
  .coding-panel .coding-disclosure > summary { box-sizing: border-box; padding-top: 12px; padding-bottom: 10px; }
  .coding-panel .coding-run-actions { gap: 6px; }
  .coding-panel .coding-run-actions > .btn-small { flex: 1 1 auto; }
  .coding-panel .coding-revision-editor { padding: 12px; }
}
`;
