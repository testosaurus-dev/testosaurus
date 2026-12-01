export const searchPaletteStyles = `
#view .section-card, #view .panel { scroll-margin-top: 84px; }
`;

export const consolePaletteStyles = `
.cx-search-trigger { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; height: 34px; padding: 0 10px; border: 1px solid var(--line-strong); border-radius: var(--r-sm); background: var(--surface); color: var(--text-muted); font: 12px/1 var(--font-mono); text-align: left; cursor: pointer; }
.cx-search-trigger:hover { border-color: var(--text-muted); color: var(--text); }
.cx-search-prompt { flex: none; color: var(--text); font-weight: 600; }
.cx-search-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-search-keys { display: inline-flex; flex: none; gap: 4px; }
.cx-search-icon { display: none; flex: none; }
.cx-search-trigger:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.cx-search-trigger.is-icon { width: 34px; justify-content: center; padding: 0; }
.cx-search-trigger.is-icon .cx-search-prompt, .cx-search-trigger.is-icon .cx-search-keys { display: none; }
.cx-search-trigger.is-icon .cx-search-icon { display: inline-flex; color: var(--text); }
.cx-search-trigger.is-icon .cx-search-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.cx-palette { position: fixed; inset: 0; z-index: var(--z-palette); background: none; }
.cx-palette-panel { position: fixed; top: calc(var(--h-topbar) + 8px); left: 0; right: 0; display: flex; flex-direction: column; width: min(640px, calc(100vw - 32px)); max-height: min(560px, calc(100dvh - var(--h-topbar) - var(--h-statusbar) - 24px)); margin: 0 auto; overflow: hidden; border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); box-shadow: var(--shadow); animation: cx-palette-in var(--dur-2) var(--ease); }
.cx-palette-panel[data-anchored] { right: auto; margin: 0; }
@keyframes cx-palette-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.cx-palette-header { display: flex; flex: none; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 14px; border-bottom: 1px solid var(--line-strong); }
.cx-palette-prompt { flex: none; color: var(--text); font: 600 14px/1 var(--font-mono); }
.cx-palette .cx-palette-input, .cx-palette .cx-palette-input:hover { flex: 1; min-width: 0; height: 28px; margin: 0; padding: 0 4px; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 14px/1.4 var(--font-mono); transition: none; border-color: transparent; }
.cx-palette .cx-palette-input:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.cx-palette-close { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 34px; padding: 0 4px; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text-muted); cursor: pointer; }
.cx-palette-close-touch { display: none; font: 20px/1 var(--font-mono); }
.cx-palette-close:focus-visible { outline: 2px solid var(--focus); outline-offset: 0; }
.cx-palette-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 8px; }
.cx-palette-list:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.cx-palette-eyebrow { padding: 10px 14px 4px; color: var(--text-muted); font: 600 var(--fs-eyebrow)/var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cx-palette-note, .cx-palette-empty { margin: 0; padding: 6px 14px; color: var(--text-muted); font: 13px/1.5 var(--font-sans); }
.cx-palette-option { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 14px; border-left: 2px solid transparent; color: var(--text); font: 12px/1.3 var(--font-mono); cursor: pointer; }
.cx-palette-option.is-active { border-left-color: var(--text); background: var(--sel); }
.cx-palette-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-palette-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 13px/1.4 var(--font-sans); }
.cx-palette-context { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-muted); }
.cx-palette-hint { flex: none; margin-left: auto; color: var(--text-muted); font: 12px/1.3 var(--font-mono); }
@media (min-width: 1100px) and (max-width: 1279px) {
  .cx-search-trigger { gap: 6px; padding: 0 8px; }
}
@media (max-width: 640px), (pointer: coarse) {
  .cx-palette-close .ui-kbd, .cx-palette-enter { display: none; }
  .cx-palette-close-touch { display: inline; }
}
@media (max-width: 640px) {
  .cx-palette-panel, .cx-palette-panel[data-anchored] { inset: 0; width: 100%; max-height: none; margin: 0; border: 0; border-radius: 0; }
  .cx-palette .cx-palette-input, .cx-palette .cx-palette-input:hover { height: 32px; }
  .cx-palette-option { min-height: 44px; }
  .cx-palette-close { min-width: 44px; height: 44px; }
}
@media (pointer: coarse) {
  .cx-search-keys { display: none; }
  .cx-palette-option { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .cx-palette-panel { animation: none; }
}
`;
