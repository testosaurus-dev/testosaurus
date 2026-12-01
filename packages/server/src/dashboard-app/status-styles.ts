export const statusStyles = `
.status-bar { display: flex; align-items: stretch; box-sizing: border-box; height: var(--h-statusbar); min-width: 0; border-top: 1px solid var(--line); background: var(--raised); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-meta); font-weight: 400; line-height: var(--lh-meta); }
.status-segment { position: relative; display: inline-flex; flex: 0 1 auto; align-items: center; gap: var(--sp-2); box-sizing: border-box; min-width: 0; height: 100%; margin: 0; padding: 0 var(--sp-3); border: 0; border-left: 1px solid var(--line); border-radius: 0; background: transparent; color: inherit; font: inherit; text-align: left; text-decoration: none; white-space: nowrap; cursor: pointer; transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.status-segment[hidden] { display: none; }
.status-segment:hover { background: var(--sel); color: var(--text); }
.status-segment:focus-visible { outline: var(--ring) solid var(--focus); outline-offset: calc(var(--ring) * -1); }
.status-agent { overflow: hidden; }
.status-agent > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.status-agent > .agent-connection { display: block; }
.status-agent > .agent-connection .agent-dot { margin-right: 6px; }
.status-plan, .status-apps, .status-keys { flex: none; }
.status-heartbeat-wrap { position: relative; display: flex; flex: none; }
.status-heartbeat-wrap > .status-segment { border-left: 0; }
.status-heartbeat .agent-testo-32 { margin: -2px 0; }
.status-heartbeat:not([data-state="live"]) .agent-testo { color: var(--text-faint); }
.status-text { min-width: 0; }
.live { color: var(--signal-text); font-weight: 600; }
.status-danger { color: var(--danger); }
.status-popover { position: absolute; left: 0; bottom: calc(100% + var(--sp-2)); z-index: var(--z-menu); box-sizing: border-box; width: max-content; max-width: min(320px, calc(100vw - 2 * var(--sp-4))); padding: var(--sp-3); border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); color: var(--text); box-shadow: var(--shadow); font-family: var(--font-sans); font-size: var(--fs-small); line-height: var(--lh-small); white-space: normal; }
.status-popover[hidden] { display: none; }
.status-meter { display: inline-block; flex: none; width: 64px; height: 5px; overflow: hidden; border-radius: var(--r-pill); background: var(--line); }
.status-meter-fill { display: block; height: 100%; background: var(--text); }
.status-plan[data-state="limit"] .status-meter-fill { background: var(--danger); }
.status-plan[data-state="limit"] .status-text { color: var(--danger); }
.status-keys { margin-left: auto; }
.status-key { color: var(--text); font-weight: 600; }
@media (max-width: 1099px) { .status-keys { display: none; } }
@media (max-width: 899px) { .status-meter { display: none; } }
@media (pointer: coarse) {
  .status-keys { display: none; }
  .status-segment::before { content: ""; position: absolute; top: -8px; right: 0; bottom: -8px; left: 0; }
}
@media (max-width: 640px) { .status-bar { display: none; } }

.moment-card { position: relative; display: grid; grid-template-columns: 160px minmax(0, 1fr); gap: var(--sp-6); align-items: center; box-sizing: border-box; padding: var(--sp-6); border: 1px solid var(--ink-line); border-radius: var(--r-md); background: var(--ink); color: var(--ink-text); animation: moment-in var(--dur-3) var(--ease); }
@keyframes moment-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.moment-card :focus-visible { outline-color: var(--ink-focus); }
.moment-pose { position: relative; width: 160px; overflow: hidden; }
.moment-pose img { position: absolute; display: block; max-width: none; height: auto; }
.moment-copy { min-width: 0; padding-right: var(--sp-5); }
.moment-eyebrow { margin: 0; color: var(--ink-muted); font-family: var(--font-mono); font-size: var(--fs-eyebrow); font-weight: var(--fw-eyebrow); line-height: var(--lh-eyebrow); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.agent-moment .moment-eyebrow { color: var(--ink-signal); }
.moment-headline { margin: var(--sp-2) 0 0; color: var(--ink-paper); font-family: var(--font-sans); font-feature-settings: var(--font-features-sans); font-size: 26px; font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; }
.moment-body { margin: var(--sp-2) 0 0; color: var(--ink-text); font-family: var(--font-sans); font-size: 15px; line-height: 1.5; }
.moment-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin-top: var(--sp-4); }
.moment-dismiss { position: absolute; top: var(--sp-2); right: var(--sp-2); display: inline-flex; align-items: center; justify-content: center; width: var(--h-control-sm); height: var(--h-control-sm); margin: 0; padding: 0; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--ink-muted); font-family: var(--font-mono); font-size: 20px; line-height: 1; cursor: pointer; transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.moment-dismiss:hover { background: var(--ink-3); color: var(--ink-text); }
@media (max-width: 640px) {
  .moment-card { grid-template-columns: minmax(0, 1fr); gap: var(--sp-4); padding: var(--sp-5); }
  .moment-pose { width: 96px; }
}
`;

export const consoleStatusStyles = `
.status-popover { left: var(--sp-4); }
.cx-status-button { position: relative; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); cursor: pointer; }
.cx-status-button:focus-visible { outline: var(--ring) solid var(--focus); outline-offset: 2px; }
.cx-status-button .agent-testo-32 { margin: -2px 0; }
.cx-status-button .agent-status-dot { position: absolute; right: 7px; bottom: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--signal-dot); }
.cx-status-button:not([data-state="live"]) .agent-status-dot { background: var(--text-faint); }
.cx-status-button:not([data-state="live"]) .agent-testo { color: var(--text-faint); }
.cx-status-rows { margin: 0; padding: 0; list-style: none; }
.cx-status-rows > li { display: flex; flex-direction: column; justify-content: center; box-sizing: border-box; min-height: 44px; padding: var(--sp-2) 0; border-top: 1px solid var(--line); font-family: var(--font-mono); font-size: 12px; line-height: 1.5; color: var(--text); }
.cx-status-rows > li:first-child { border-top: 0; }
.cx-status-rows a { display: flex; align-items: center; gap: var(--sp-2); color: var(--text); text-decoration: none; }
.cx-status-rows a::after, .cx-status-rows button::after { content: "›" / ""; margin-left: auto; color: var(--text-muted); }
.cx-status-rows .status-meter { display: inline-block; }
.cx-status-rows .status-danger { color: var(--danger); }
.cx-status-rows .cx-status-note { margin: 0; font-family: var(--font-sans); font-size: 13px; color: var(--text-muted); }
.cx-status-rows button { display: flex; align-items: center; box-sizing: border-box; width: 100%; min-height: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.cx-status-rows button:focus-visible, .cx-status-rows a:focus-visible { outline: var(--ring) solid var(--focus); outline-offset: 2px; }
`;
