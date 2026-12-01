export const consoleWidgetStyles = `
.cxw-page { box-sizing: border-box; min-width: 0; max-width: 1040px; }
.cxw-page [hidden] { display: none; }
.cxw-body { min-width: 0; }
.cxw-layout { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxw-main { display: contents; }
.cxw-main > .cxk-card { order: 2; margin: 0; }
.cxw-aside { order: 1; min-width: 0; }
.cxw-draft { margin: 0 0 0 auto; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxw-draft:empty { display: none; }
.cxw-page .cxk-card[data-dirty="true"] { border-color: var(--line-strong); }

.cxw-pro-note { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-3); margin: 0 0 var(--sp-4); }
.cxw-pro-text { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxw-pro-note a { color: var(--text); }

.cxw-page .ui-tabs { margin-bottom: var(--sp-5); }
.cxw-page [role="tabpanel"] { min-width: 0; }
.cxw-page [role="tabpanel"]:focus-visible { outline-offset: 2px; }
.cxw-panel-body { container: cxw-panel / inline-size; display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2); min-width: 0; }
.cxw-panel-body > * { max-width: 100%; }
.cxw-intro { margin: 0 0 var(--sp-3); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxw-label { display: flex; align-items: baseline; gap: var(--sp-2); margin-top: var(--sp-4); }
.cxw-label-text { color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxw-label .tag { color: var(--text-muted); }

.cxw-launchers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-3); width: 100%; }
.cxw-launcher { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-1); box-sizing: border-box; min-width: 0; padding: var(--sp-2) var(--sp-2) var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cxw-launcher:hover { border-color: var(--text-muted); }
.cxw-launcher[aria-pressed="true"] { border-color: var(--text); background: var(--surface); box-shadow: 0 0 0 1px var(--text); }
.cxw-launcher-art { position: relative; align-self: stretch; height: 96px; overflow: hidden; isolation: isolate; contain: paint; border-radius: var(--r-sm); pointer-events: none; }
.cxw-launcher-name { font: 600 13px / 1.4 var(--font-sans); }
.cxw-launcher-note { color: var(--text-muted); font: 12px / 1.4 var(--font-sans); overflow-wrap: anywhere; }

.cxw-swatches { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.cxw-swatch { box-sizing: border-box; width: 28px; height: 28px; padding: 0; border: 1px solid var(--field-line); border-radius: 50%; background: var(--swatch); cursor: pointer; }
.cxw-swatch[aria-pressed="true"] { outline: 2px solid var(--text); outline-offset: 3px; }
.cxw-swatch:focus-visible, .cxw-swatch[aria-pressed="true"]:focus-visible { outline: 2px solid var(--focus); outline-offset: 5px; box-shadow: 0 0 0 2px var(--bg); }
.cxw-page .ui-field { width: 100%; max-width: 360px; }
.cxw-page .cxk-toggle-label { color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxw-member-note { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxw-tags { display: flex; flex-direction: column; gap: var(--sp-3); width: 100%; }
.cxw-tag-list { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin: 0; padding: 0; list-style: none; }
.cxw-tag { display: inline-flex; align-items: center; gap: var(--sp-1); padding: 2px var(--sp-1) 2px var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-xs); background: var(--raised); color: var(--text-soft); font: 12px / 1.4 var(--font-mono); }
.cxw-tag-remove { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 24px; min-height: 24px; padding: 0; border: 0; border-radius: var(--r-xs); background: transparent; color: var(--text-muted); font: 12px / 1 var(--font-mono); cursor: pointer; }
.cxw-tag-remove:hover { color: var(--text); }
.cxw-tag-add { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--sp-3); }
.cxw-tag-add .ui-field { flex: 1 1 200px; width: auto; }
.cxw-tag-add > .ui-btn { margin-top: calc(var(--fs-ui) * var(--lh-ui) + 6px + (var(--h-input) - var(--h-control-sm)) / 2); }

.cxw-guide { display: flex; flex-direction: column; gap: var(--sp-2); box-sizing: border-box; width: 100%; margin-top: var(--sp-4); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxw-guide-line { margin: 0; color: var(--text); font: 13px / 1.5 var(--font-sans); }
.cxw-guide-muted { color: var(--text-muted); }

.cxw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
.cxw-actions [hidden] { display: none; }
.cxw-hint { flex-basis: 100%; margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxw-hint:empty { display: none; }

.cxw-preview { box-sizing: border-box; display: flex; flex-direction: column; min-width: 0; padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxw-preview-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2); }
.cxw-preview-heading { margin: 0; font: 600 13px / 1.4 var(--font-mono); color: var(--text); }
.cxw-preview-title { display: none; }
.cxw-preview-toggle { display: inline-flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; min-height: 32px; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.cxw-chevron { display: inline-block; transition: transform var(--dur-1) var(--ease); }
.cxw-preview-toggle[aria-expanded="true"] .cxw-chevron { transform: rotate(90deg); }
.cxw-preview-body { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-3); min-height: 0; margin-top: var(--sp-3); }
.cxw-preview-body > .ui-segmented { align-self: center; }
.cxw-frame { --cxw-frame-max: min(640px, max(420px, calc(100dvh - var(--h-topbar) - var(--h-statusbar) - var(--sp-8)))); position: static; box-sizing: border-box; width: 100%; height: var(--cxw-frame-max); margin-inline: auto; overflow: hidden; isolation: isolate; contain: paint; border-radius: var(--r-sm); background: var(--bg); }
.cxw-frame > div { width: 125% !important; height: 125% !important; transform: scale(0.8); transform-origin: 0 0; }
.cxw-frame[data-device="mobile"] { max-width: 312px; }
.cxw-frame[data-stage="welcome"] { height: min(200px, var(--cxw-frame-max)); }
.cxw-frame[data-stage="consent"] { height: min(420px, var(--cxw-frame-max)); }
.cxw-frame[data-stage="compose"] { height: min(500px, var(--cxw-frame-max)); }
.cxw-frame[data-stage="success"] { height: min(600px, var(--cxw-frame-max)); }
.cxw-caption, .cxw-note { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); text-align: center; overflow-wrap: anywhere; }
.cxw-note { font-family: var(--font-sans); }

@media (min-width: 1100px) {
  .cxw-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(340px, 420px); align-items: start; gap: var(--sp-6); }
  .cxw-main { display: block; min-width: 0; }
  .cxw-main > .cxk-card { order: 0; }
  .cxw-aside { order: 0; position: sticky; top: calc(var(--h-topbar) + var(--sp-4)); }
  .cxw-preview { height: min(840px, max(320px, calc(100dvh - var(--h-topbar) - var(--h-statusbar) - var(--sp-8)))); }
  .cxw-preview-title { display: inline; }
  .cxw-preview-toggle { display: none; }
  .cxw-preview-body, .cxw-preview-body[hidden] { display: flex; flex: 1 1 0; gap: var(--sp-2); }
  .cxw-frame, .cxw-frame[data-stage] { flex: 1 1 0; height: auto; min-height: 0; }
}

@container cxw-panel (max-width: 527px) {
  .cxw-launchers { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 640px) {
  .cxw-launcher-note { display: none; }
  .cxw-page .ui-field-input { font-size: 16px; }
}

@media (pointer: coarse) {
  .cxw-swatch { width: 44px; height: 44px; }
  .cxw-tag-remove { min-width: 44px; min-height: 44px; }
  .cxw-launcher { min-height: 44px; }
  .cxw-preview-toggle { min-height: 44px; }
  .cxw-actions .ui-btn { min-height: 44px; }
}

@media (max-width: 400px) {
  .cxw-launcher-name { font-size: 12px; overflow-wrap: anywhere; }
}
`;
