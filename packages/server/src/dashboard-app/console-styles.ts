export const consoleStyles = `
.cx-shell { display: flex; flex-direction: column; min-height: 100dvh; background: var(--bg); color: var(--text); font-family: var(--font-sans); }
.cx-shell.cx-fallback { display: block; box-sizing: border-box; max-width: 640px; min-height: 0; margin: 0 auto; padding: var(--sp-8) var(--gutter); }
.cx-page { display: block; max-width: 760px; }
.cx-page .ui-section > .ui-btn { align-self: flex-start; }

.cx-skip { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; color: var(--primary-ink); }
.cx-skip:focus-visible { position: fixed; top: var(--sp-2); left: var(--sp-2); z-index: var(--z-toast); display: inline-flex; align-items: center; width: auto; height: var(--h-control); margin: 0; padding: 0 var(--sp-4); overflow: visible; clip-path: none; border-radius: var(--r-sm); background: var(--primary); color: var(--primary-ink); font: 600 var(--fs-ui) / 1 var(--font-mono); text-decoration: none; }

.cx-topbar { position: sticky; top: 0; z-index: var(--z-sticky); display: flex; flex: none; align-items: center; gap: var(--sp-3); box-sizing: border-box; height: var(--h-topbar); min-width: 0; padding: 0 var(--gutter); background: var(--bg); box-shadow: inset 0 -1px 0 var(--line); }
.cx-wordmark { display: inline-flex; flex: none; align-items: center; justify-content: center; color: var(--text); text-decoration: none; }
.cx-wordmark:hover { color: var(--text); }
.cx-mark-t { display: none; font-size: 20px; }
.cx-sep { flex: none; color: var(--text-faint); font: 400 var(--fs-ui) / 1 var(--font-mono); }
.cx-switcher { position: relative; flex: 0 1 auto; min-width: 0; }
.cx-switcher-button { display: inline-flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; max-width: 100%; height: var(--h-segmented); margin: 0; padding: 0 var(--sp-2); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: 600 13px / 1 var(--font-mono); text-align: left; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cx-switcher-button:hover { border-color: var(--line-strong); }
.cx-app-initial { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: var(--r-xs); background: var(--text); color: var(--bg); font: 700 10px / 1 var(--font-mono); }
.cx-app-slug { min-width: 0; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-chev { flex: none; color: var(--text-muted); font-size: 12px; }
.cx-views { flex: none; align-self: stretch; }
.cx-topbar .cx-search-trigger { flex: 0 1 var(--w-palette); min-width: 240px; margin-inline: auto; }
.cx-topbar-right { display: flex; flex: none; align-items: center; gap: var(--sp-3); }
.cx-docs { display: inline-flex; align-items: center; color: var(--text-muted); font: 12px / 1 var(--font-mono); text-decoration: none; }
.cx-docs:hover { color: var(--text); }
.cx-account { position: relative; flex: none; }
.cx-account-button { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 28px; height: 28px; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: 600 12px / 1 var(--font-mono); cursor: pointer; }
.cx-account-button:hover { border-color: var(--line-strong); }
.cx-topbar .cx-status-button, .cx-topbar .cx-icon-button, .cx-tabbar { display: none; }
.cx-icon-button { align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); cursor: pointer; }

.cx-menu, .cx-popover { position: absolute; top: calc(100% + var(--sp-2)); left: 0; z-index: var(--z-menu); box-sizing: border-box; min-width: 240px; max-width: calc(100vw - 2 * var(--sp-4)); max-height: calc(100dvh - var(--h-topbar) - var(--sp-4)); overflow-y: auto; overscroll-behavior: contain; padding: var(--sp-1); border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); box-shadow: var(--shadow); animation: cx-menu-in var(--dur-2) var(--ease); }
.cx-popover { left: auto; right: 0; width: 340px; padding: var(--sp-3); }
@keyframes cx-menu-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.cx-menu-item { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 0 var(--sp-3); border: 0; border-left: 2px solid transparent; border-radius: 0 var(--r-sm) var(--r-sm) 0; background: transparent; color: var(--text); font: 13px / 1.3 var(--font-mono); text-align: left; text-decoration: none; cursor: pointer; transition: background var(--dur-1) var(--ease); }
.cx-menu-item:hover { background: var(--hover); }
.cx-menu-item[aria-current="true"] { border-left-color: var(--text); background: var(--sel); }
.cx-menu-item[aria-disabled="true"] { color: var(--text-faint); cursor: not-allowed; }
.cx-menu-item[aria-disabled="true"]:hover { background: transparent; }
.cx-app-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-app-count { color: var(--text-muted); white-space: nowrap; }
.cx-menu-separator { height: 1px; margin: var(--sp-1) 0; background: var(--line); }
.cx-menu-hint { margin: 0; padding: var(--sp-1) var(--sp-3) var(--sp-2) calc(var(--sp-3) + 2px); color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cx-signed-in { margin: 0 0 var(--sp-2); padding: 0 var(--sp-2); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cx-popover-link { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 0 var(--sp-2); border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 13px / 1.3 var(--font-mono); text-align: left; text-decoration: none; cursor: pointer; transition: background var(--dur-1) var(--ease); }
.cx-popover-link:hover { background: var(--hover); }
.cx-popover-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-3); min-height: var(--h-segmented); padding: var(--sp-1) var(--sp-2); }
.cx-popover-row .ui-segmented { margin-left: auto; overflow: visible; }
.cx-popover-label { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cx-popover-divider { height: 0; margin: var(--sp-2) 0; border: 0; border-top: 1px solid var(--line); }

.cx-main { flex: 1 1 auto; min-width: 0; }
.cx-main:focus-visible { outline-offset: -2px; }
.cx-balance { min-width: 0; }
.cx-frame { min-width: 0; }
.cx-screen { box-sizing: border-box; min-width: 0; max-width: 1600px; margin: 0 auto; padding: var(--sp-6) var(--gutter) var(--sp-8); }
.cx-screen > .panel { margin-bottom: 20px; }
.cx-workspace { display: block; }
.cx-status-slot { position: sticky; bottom: 0; z-index: var(--z-sticky); flex: none; box-sizing: border-box; height: var(--h-statusbar); border-top: 1px solid var(--line); background: var(--raised); }
.cx-shell > .status-bar { position: sticky; bottom: 0; z-index: var(--z-sticky); flex: none; }
.cx-shell .status-heartbeat .agent-testo-32 { margin: -5px 0 0; }
.cx-pane .cx-pane-loading .skel-pane { padding: 0; }
.cx-pane .cx-pane-scroll { position: relative; }
#cx-toasts { position: fixed; bottom: calc(var(--h-statusbar) + var(--sp-3)); left: 50%; z-index: 1300; display: flex; flex-direction: column; align-items: center; gap: var(--sp-2); width: max-content; max-width: min(640px, calc(100vw - 2 * var(--sp-4))); transform: translateX(-50%); }
#cx-toasts .toast { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; max-width: none; min-height: 36px; padding: 5px var(--sp-3); border: 1px solid var(--float-line); border-radius: var(--r-sm); background: var(--float-bg); color: var(--float-text); font: 12px / 1.4 var(--font-mono); box-shadow: var(--shadow); }
.cx-toast-glyph { flex: none; color: var(--float-muted); }
.cx-toast-agent { color: var(--float-signal); }
.cx-toast-error { color: var(--float-danger); }
.cx-toast-text { min-width: 0; overflow-wrap: anywhere; }
.cx-toast-action { display: inline-flex; flex: none; align-items: center; gap: var(--sp-2); box-sizing: border-box; height: 24px; margin: 0 0 0 auto; padding: 0 var(--sp-2); border: 1px solid var(--float-line); border-radius: var(--r-xs); background: transparent; color: var(--float-text); font: inherit; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cx-toast-action:hover { border-color: var(--float-muted); }
.cx-toast-action:focus-visible { outline: var(--ring) solid var(--ink-focus); outline-offset: 0; }
.cx-toast-key { padding: 2px 4px; border: 1px solid var(--float-line); border-radius: var(--r-xs); color: var(--float-muted); font: 11px / 1 var(--font-mono); }
.cx-toast-dismiss { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 24px; height: 24px; margin: 0 calc(var(--sp-1) * -1) 0 auto; padding: 0; border: 0; border-radius: var(--r-xs); background: transparent; color: var(--float-muted); font: inherit; font-size: 16px; line-height: 1; cursor: pointer; }
.cx-toast-action + .cx-toast-dismiss { margin-left: 0; }
.cx-toast-dismiss:hover { color: var(--float-text); }
.cx-toast-dismiss:focus-visible { outline: var(--ring) solid var(--ink-focus); outline-offset: 0; }

.cx-settings { display: grid; grid-template-columns: 220px minmax(0, 1fr); column-gap: var(--sp-7); align-items: start; padding-inline-start: var(--gutter); }
.cx-settings-body { min-width: 0; }
.cx-settings .cx-screen { padding-inline-start: 0; }
.cx-subnav { position: sticky; top: var(--h-topbar); box-sizing: border-box; min-height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); max-height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); overflow-y: auto; padding: var(--sp-6) var(--sp-2) var(--sp-8) 0; border-right: 1px solid var(--line); }
.cx-subnav-group + .cx-subnav-group { margin-top: var(--sp-6); }
.cx-subnav .cx-subnav-eyebrow { padding: 0 0 var(--sp-2) var(--sp-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-subnav ul { margin: 0; padding: 0; list-style: none; }
.cx-subnav-link { display: block; box-sizing: border-box; padding: 6px var(--sp-3); border-left: 2px solid transparent; border-radius: var(--r-sm); color: var(--text-muted); font: 13px / 1.4 var(--font-mono); text-decoration: none; transition: color var(--dur-1) var(--ease); }
.cx-subnav-link:hover { color: var(--text); }
.cx-subnav-link:focus-visible { outline-offset: -2px; }
.cx-subnav-link[aria-current="page"] { border-left-color: var(--text); background: var(--sel); color: var(--text); font-weight: 600; }
.cx-back { display: none; }

@media (min-width: 641px) and (max-width: 860px) {
  .cx-settings { grid-template-columns: 168px minmax(0, 1fr); column-gap: var(--sp-5); }
  .cx-subnav .cx-subnav-eyebrow { overflow: visible; white-space: normal; overflow-wrap: anywhere; }
}

@media (min-width: 1024px) {
  .cx-workspace[data-pane-open] { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
  .cx-workspace[data-pane-open] > .cx-pane { position: sticky; top: var(--h-topbar); height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); }
}

@media (max-width: 1279px) {
  .cx-topbar .cx-search-trigger { flex: 0 1 320px; min-width: 200px; }
  .cx-app-slug { max-width: 160px; }
}
@media (min-width: 1100px) and (max-width: 1279px) {
  .cx-topbar .cx-search-trigger { flex-shrink: 0; }
}
@media (max-width: 1023px) {
  .cx-docs { display: none; }
}
@media (max-width: 899px) {
  .cx-toast-key { display: none; }
}
@media (min-width: 641px) {
  .cx-shell:has(.cx-pane:not([hidden]) .cx-pane-footer:not(:empty), .cxs-footer:not(:empty)) ~ #cx-toasts { bottom: calc(var(--h-statusbar) + 56px + var(--sp-3)); }
  .cx-switcher .cx-menu { top: calc(100% + var(--sp-3) + 1px); }
  .cx-account .cx-popover { top: calc(100% + var(--sp-3) + 2px); }
}
@media (min-width: 1280px) {
  .cx-switcher { flex-shrink: 0; }
  .cx-views { gap: 0; }
  .cx-views .ui-tab { padding-inline: var(--sp-3); }
}
@media (max-width: 1099px) {
  .cx-topbar .cx-search-trigger.is-icon { flex: none; min-width: 0; margin-inline: auto 0; }
}
@media (max-width: 767px) {
  .cx-wordmark .wordmark-17 { display: none; }
  .cx-mark-t { display: inline-block; }
}
@media (min-width: 641px) and (max-width: 767px) {
  .cx-topbar { gap: var(--sp-2); padding: 0 var(--sp-4); }
  .cx-views { gap: var(--sp-3); }
  .cx-topbar .ui-tab { font-size: var(--fs-ui); }
}

@media (max-width: 640px) {
  .cx-topbar { gap: var(--sp-2); padding: 0 var(--sp-2) 0 var(--sp-4); }
  .cx-wordmark { justify-content: flex-start; min-width: 44px; min-height: 44px; }
  .cx-sep, .cx-views, .cx-topbar .cx-search-trigger, .cx-docs { display: none; }
  .cx-switcher { flex: 1 1 auto; max-width: 140px; }
  .cx-switcher-button { height: 44px; }
  .cx-app-slug { max-width: none; }
  .cx-topbar-right { flex: 1 0 auto; justify-content: flex-end; gap: var(--sp-1); }
  .cx-topbar .cx-status-button { display: inline-flex; }
  .cx-topbar .cx-icon-button { display: inline-flex; }
  .cx-account-button { width: 44px; height: 44px; }
  .cx-main { padding-bottom: calc(var(--h-tabbar) + env(safe-area-inset-bottom)); }
  .cx-status-slot { display: none; }
  .cx-tabbar { position: fixed; right: 0; bottom: 0; left: 0; z-index: var(--z-sticky); display: flex; gap: 0; box-sizing: border-box; height: calc(var(--h-tabbar) + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); overflow: hidden; border-top: 1px solid var(--line); border-bottom: 0; background: var(--bg); }
  .cx-tabbar .ui-tab { flex: 1 1 0; justify-content: center; min-height: var(--h-tabbar); margin: 0; padding: 0; border-top: 2px solid transparent; border-bottom: 0; font-size: var(--fs-ui); }
  .cx-tabbar .ui-tab[aria-current="page"] { border-top-color: var(--text); border-bottom-color: transparent; color: var(--text); font-weight: 600; }
  .cx-settings { display: block; padding-inline-start: 0; }
  .cx-settings .cx-screen { padding-inline-start: var(--gutter); }
  .cx-settings:not(.is-root) .cx-subnav { display: none; }
  .cx-settings.is-root .ui-page-header { margin: 0; padding: var(--sp-6) var(--gutter) var(--sp-4); }
  .cx-settings.is-root .cx-subnav { position: static; min-height: 0; max-height: none; overflow: visible; padding: 0 var(--gutter) var(--sp-6); border-right: 0; }
  .cx-settings.is-root .cx-subnav-link { color: var(--text); }
  .cx-settings.is-root .cx-subnav-link::after { content: "›" / ""; margin-left: auto; color: var(--text-faint); }
  .cx-settings.is-root .cx-subnav-link { display: flex; align-items: center; min-height: 44px; border-left: 0; border-bottom: 1px solid var(--line); border-radius: 0; font-size: 14px; }
  .cx-settings.is-root .cx-subnav .cx-subnav-eyebrow { padding-top: var(--sp-4); overflow: visible; white-space: normal; }
  .cx-back { display: inline-flex; align-items: center; box-sizing: border-box; min-height: 44px; padding: 0 var(--gutter); color: var(--text); font: 13px / 1 var(--font-mono); text-decoration: none; }
  .cx-shell[data-immersive] .cx-topbar, .cx-shell[data-immersive] .cx-tabbar { display: none; }
  .cx-shell[data-immersive] .cx-main { padding-bottom: 0; }
  #cx-toasts { bottom: calc(var(--h-tabbar) + var(--sp-3) + env(safe-area-inset-bottom)); width: calc(100vw - 2 * var(--sp-4)); max-width: none; }
  .cx-shell[data-immersive] ~ #cx-toasts { bottom: calc(56px + var(--sp-3) + env(safe-area-inset-bottom)); }
  #cx-toasts .toast { width: 100%; min-height: 44px; }
}

@media (pointer: coarse) {
  .cx-fine-only { display: none; }
  .cx-switcher-button, .cx-account-button, .cx-docs { min-height: var(--h-touch); }
  .cx-account-button { min-width: var(--h-touch); }
  .cx-topbar .cx-search-trigger { height: var(--h-touch); }
  .cx-wordmark { min-height: var(--h-touch); }
  .cx-menu-item, .cx-popover-link, .cx-subnav-link { min-height: var(--h-touch); }
  .cx-popover .ui-segmented .ui-seg { min-height: var(--h-touch); }
  .cx-toast-dismiss { width: var(--h-touch); height: var(--h-touch); margin-block: -6px; }
  .cx-toast-action { min-height: var(--h-touch); }
  .cx-toast-key { display: none; }
  .cx-back { min-height: var(--h-touch); }
}

@media (pointer: coarse) and (max-width: 1099px) {
  .cx-topbar .cx-search-trigger.is-icon { width: var(--h-touch); }
}
.cx-shell[data-takeover] .cx-topbar, .cx-shell[data-takeover] .cx-tabbar, .cx-shell[data-takeover] .cx-status-slot, .cx-shell[data-takeover] > .status-bar, .cx-shell[data-takeover] .cx-status-button, .cx-shell[data-takeover] .cx-balance { display: none; }
.cx-shell[data-takeover] .cx-main { min-height: 100dvh; padding-bottom: 0; }
.cx-takeover { min-height: 100dvh; }
.cx-takeover > .cx-screen { max-width: none; min-height: 100dvh; margin: 0; padding: 0; }
.cx-shell[data-takeover] ~ #cx-toasts { bottom: calc(var(--sp-3) + env(safe-area-inset-bottom)); }
:host([data-motion="reduced"]) *, :host([data-motion="reduced"]) *::before, :host([data-motion="reduced"]) *::after { transition: none !important; animation: none !important; }
`;
