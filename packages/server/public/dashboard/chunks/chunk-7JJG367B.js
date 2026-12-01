var A="link",j="signed-out",g="testosaurus.queuedToast",f=null,k=!1;function N(t){let e=t.indexOf("=");return e<0?"":t.slice(e+1)}function E(t){let e=t.indexOf("=");return e<0?t:t.slice(0,e)}function V(){let{pathname:t,search:e,hash:r}=window.location;if(e.length<2)return;let n=e.slice(1).split("&"),o=n.filter(i=>E(i)===A);if(o.length===0)return;let c=N(o[0]);f=c==="verify"||c==="reset"?c:null;let s=n.filter(i=>E(i)!==A);window.history.replaceState(window.history.state,"",`${t}${s.length>0?`?${s.join("&")}`:""}${r}`)}function $(){let t=f;return f=null,t}function H(){k=!0}function B(){let t=k;return k=!1,t}function D(t,e){try{sessionStorage.setItem(g,JSON.stringify({message:t,tone:e}))}catch{return}}function Q(){let t;try{t=sessionStorage.getItem(g),sessionStorage.removeItem(g)}catch{return null}if(!t)return null;try{let e=JSON.parse(t);return typeof e.message!="string"||e.tone!=="done"&&e.tone!=="agent"&&e.tone!=="error"?null:{message:e.message,tone:e.tone}}catch{return null}}var h="testosaurus.motion";function q(t){try{return(t===void 0?localStorage:t)?.getItem(h)==="reduced"?"reduced":"system"}catch{return"system"}}function U(t,e){try{let r=e===void 0?localStorage:e;if(!r)return;t==="reduced"?r.setItem(h,"reduced"):r.removeItem(h)}catch{return}}function X(t,e){e==="reduced"?t.setAttribute("data-motion","reduced"):t.removeAttribute("data-motion")}var Y=`
.cxc-door { display: block; min-height: 100dvh; }

.cxc-canvas { box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 57fr) minmax(0, 43fr); grid-template-areas: "ink paper"; min-height: 100dvh; background: var(--bg); color: var(--text); font-family: var(--font-sans); font-size: 14px; line-height: 1.5; }
.cxc-canvas *, .cxc-canvas *::before, .cxc-canvas *::after { box-sizing: border-box; }
.cxc-canvas[data-ink="moment"] { grid-template-columns: minmax(0, 1fr); grid-template-areas: "paper"; background: var(--ink); color: var(--ink-text); }

.cxc-ink { grid-area: ink; position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; align-items: flex-start; min-width: 0; padding: 40px clamp(24px, 4vw, 56px) 32px; background: var(--ink); color: var(--ink-text); }
.cxc-ink::before { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none; background-image: linear-gradient(var(--ink-grid) 1px, transparent 1px), linear-gradient(90deg, var(--ink-grid) 1px, transparent 1px); background-size: 44px 44px; -webkit-mask-image: linear-gradient(160deg, transparent 20%, var(--ink) 70%); mask-image: linear-gradient(160deg, transparent 20%, var(--ink) 70%); }
.cxc-ink :focus-visible { outline-color: var(--ink-focus); }
.cxc-ink-top { align-self: stretch; display: flex; align-items: center; justify-content: space-between; gap: var(--sp-4); }
.cxc-ink-back { color: var(--ink-muted); font: 12.5px / 1.4 var(--font-mono); text-decoration: none; }
.cxc-ink-back:hover { color: var(--ink-text); text-decoration: underline; text-underline-offset: 3px; }
.cxc-headline { margin: clamp(32px, 7vh, 64px) 0 0; color: var(--ink-paper); font: var(--fw-display) var(--fs-display) / var(--lh-display) var(--font-mono); letter-spacing: var(--ls-display); }
.cxc-headline span { display: block; }
.cxc-lede { max-width: 560px; margin: var(--sp-5) 0 0; color: var(--ink-lede); font: 15.5px / 1.6 var(--font-sans); }

.cxc-term { position: relative; z-index: 2; width: 584px; max-width: 100%; margin: clamp(20px, 4vh, 36px) 0 0; border: 1px solid var(--ink-line); border-radius: var(--r-md); background: var(--ink-2); color: var(--ink-text); overflow: hidden; }
.cxc-term-bar { display: flex; align-items: center; gap: var(--sp-3); padding: 12px var(--sp-4); border-bottom: 1px solid var(--ink-line); font: 12px / 1.4 var(--font-mono); }
.cxc-term-dots { display: flex; flex: none; gap: 6px; }
.cxc-term-dots i { display: block; width: 9px; height: 9px; border-radius: var(--r-pill); background: var(--ink-line); }
.cxc-term-title { min-width: 0; overflow: hidden; color: var(--ink-text); text-overflow: ellipsis; white-space: nowrap; }
.cxc-term-eyebrow { flex: none; margin-left: auto; color: var(--ink-muted); font-size: var(--fs-eyebrow); font-weight: var(--fw-eyebrow); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; white-space: nowrap; }
.cxc-term-eyebrow.live { display: inline-flex; align-items: center; gap: var(--sp-2); color: var(--ink-signal); }
.cxc-term-eyebrow.live::before { content: ""; width: 8px; height: 8px; border-radius: var(--r-pill); background: var(--ink-signal); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ink-signal) 25%, transparent); }
.cxc-term-body { padding: var(--sp-3) var(--sp-4) var(--sp-4); font: 13.5px / 1.9 var(--font-mono); color: var(--ink-text); }
.cxc-term-body:empty { padding: 0; }
.cxc-line { display: flex; align-items: baseline; gap: var(--sp-3); min-width: 0; }
.cxc-glyph { flex: none; width: 1ch; text-align: center; }
.cxc-g-ok, .cxc-g-dot { color: var(--ink-signal); }
.cxc-g-bad { color: var(--ink-critical); }
.cxc-g-wait, .cxc-g-prompt { color: var(--ink-muted); }
.cxc-text { min-width: 0; color: var(--ink-text); overflow-wrap: anywhere; }
.cxc-time, .cxc-elapsed { order: 2; flex: none; margin-left: auto; color: var(--ink-muted); }
.cxc-time + .cxc-text { order: 1; margin-left: 0; }
.cxc-code { padding: 0 var(--sp-2); border: 1px solid var(--ink-line); border-radius: var(--r-xs); background: var(--ink); color: var(--ink-paper); font-weight: 700; letter-spacing: .06em; }
.cxc-sev-critical { color: var(--ink-critical); }
.cxc-sev-high { color: var(--ink-high); }
.cxc-sev-medium { color: var(--ink-medium); }
.cxc-testo { display: inline-flex; align-self: center; flex: none; }
.cxc-canvas .agent-testo { color: var(--ink-signal); }
.cxc-canvas .agent-testo[data-still] .testo-think { animation: none; }
.cxc-caret { display: inline-block; flex: none; width: .6em; height: 1.1em; margin-left: var(--sp-2); background: var(--ink-signal); align-self: center; }
.cxc-caret[data-blink] { animation: cxc-caret-blink var(--dur-caret) steps(1, end) 5; }
@keyframes cxc-caret-blink { 0% { opacity: 1; } 50% { opacity: 0; } 100% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .cxc-caret[data-blink] { animation: none; }
}
:host([data-motion="reduced"]) .cxc-caret[data-blink] { animation: none; }

.cxc-art { position: absolute; z-index: 1; right: -28px; bottom: -54px; width: 330px; height: auto; pointer-events: none; user-select: none; }

.cxc-side { grid-area: paper; position: relative; border-left: 1px solid var(--line); display: flex; flex-direction: column; min-width: 0; min-height: 100dvh; background: var(--bg); color: var(--text); }
.cxc-main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; padding: 72px var(--sp-7); }
.cxc-note-slot, .cxc-paper { width: var(--cxc-paper-width, 420px); max-width: 100%; min-width: 0; }
.cxc-note:empty { display: none; }
.cxc-note { margin: 0 0 var(--sp-4); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-note[role="alert"] { border-color: var(--danger-line); background: var(--danger-soft); color: var(--danger); }
.cxc-switch { position: absolute; top: 32px; right: clamp(24px, 4vw, 56px); z-index: 3; color: var(--text-muted); font: 12.5px / 1.4 var(--font-mono); }
.cxc-switch:empty { display: none; }
.cxc-switch a { color: var(--text); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
.cxc-foot { min-width: 0; }
.cxc-foot:empty { display: none; }
.cxc-foot[data-sticky] { position: sticky; bottom: 0; z-index: 4; background: var(--surface); border-top: 1px solid var(--line); }

.cxc-heading { min-width: 0; margin: 0 0 var(--sp-4); }
.cxc-eyebrow { margin: 0 0 var(--sp-2); color: var(--text-muted); font: 600 12px / 1.3 var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxc-title { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; margin: 0; color: var(--text); font: var(--fw-auth-title) var(--fs-auth-title) / var(--lh-auth-title) var(--font-mono); letter-spacing: var(--ls-auth-title); overflow-wrap: anywhere; }
.cxc-title:focus-visible { outline-color: transparent; }
.cxc-prompt { margin-right: .5ch; color: var(--text-faint); font-weight: 400; }

.cxc-facts { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); margin: 0; padding: 0; border-top: 1px solid var(--line); }
.cxc-fact { display: flex; flex-direction: column-reverse; justify-content: flex-end; gap: var(--sp-2); margin: 0; padding: var(--sp-6) var(--sp-7); border-left: 1px solid var(--line); }
.cxc-fact:first-child { border-left: 0; }
.cxc-fact-numeral { margin: 0; color: var(--text); font: var(--fw-numeral) var(--fs-numeral) / var(--lh-numeral) var(--font-mono); letter-spacing: var(--ls-numeral); }
.cxc-fact-label { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }

.cxc-steps { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); margin: 0; padding: 0; border-top: 1px solid var(--line); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); list-style: none; }
.cxc-step { margin: 0; padding: var(--sp-5) var(--sp-7); border-left: 1px solid var(--line); overflow-wrap: anywhere; }
.cxc-step:first-child { border-left: 0; }
.cxc-step-current { margin-top: -1px; border-top: 2px solid var(--text); color: var(--text); font-weight: 600; }
.cxc-step-current .cxc-step-label { text-decoration: underline; text-underline-offset: 3px; }

.cxc-canvas[data-ink="moment"] .cxc-side { align-items: stretch; border-left: 0; background: var(--ink); color: var(--ink-text); }
.cxc-canvas[data-ink="moment"] .cxc-main { padding: var(--sp-8) var(--sp-6); }
.cxc-canvas[data-ink="moment"] .cxc-art { position: static; display: block; width: 200px; height: auto; max-width: 100%; margin: 0 0 var(--sp-6); }
.cxc-canvas[data-ink="moment"] .cxc-note { border-color: var(--ink-line); background: var(--ink-2); color: var(--ink-text); }
.cxc-canvas[data-ink="moment"] .cxc-note[role="alert"] { border-color: var(--ink-critical); color: var(--ink-critical); }
.cxc-canvas[data-ink="moment"] .cxc-switch { color: var(--ink-muted); }
.cxc-canvas[data-ink="moment"] .cxc-switch a { color: var(--ink-text); }
.cxc-canvas[data-ink="moment"] .cxc-paper { color: var(--ink-text); font: 15px / 1.6 var(--font-sans); }
.cxc-canvas[data-ink="moment"] .cxc-paper :is(h1, h2, h3) { color: var(--ink-paper); }
.cxc-canvas[data-ink="moment"] .cxc-paper :is(p, li) { color: var(--ink-text); }
.cxc-canvas[data-ink="moment"] .cxc-paper :is(.cxc-eyebrow, .ui-eyebrow) { color: var(--ink-muted); font: 600 var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); }
.cxc-canvas[data-ink="moment"] .cxc-paper .cxc-title { color: var(--ink-paper); }
.cxc-canvas[data-ink="moment"] .cxc-paper .cxc-prompt { color: var(--ink-muted); }
.cxc-canvas[data-ink="moment"] :focus-visible { outline-color: var(--ink-focus); }

@media (pointer: coarse) {
  .cxc-ink-back, .cxc-switch a { display: inline-flex; align-items: center; min-height: var(--h-touch); }
}

@media (max-height: 859px) and (min-width: 1024px) {
  .cxc-art { width: 260px; }
}

@media (max-width: 1279px) and (min-width: 1024px) {
  .cxc-main { padding-inline: var(--sp-6); }
  .cxc-fact, .cxc-step { padding-inline: var(--sp-4); }
}

@media (max-width: 1023px) {
  .cxc-canvas { grid-template-columns: minmax(0, 1fr); grid-template-areas: "ink" "paper"; grid-template-rows: auto minmax(0, 1fr); }
  .cxc-canvas[data-ink="moment"] { grid-template-areas: "paper"; grid-template-rows: minmax(0, 1fr); }
  .cxc-ink { z-index: 2; border-bottom: 1px solid var(--ink-line); padding: var(--sp-4) var(--sp-4) var(--sp-5); overflow: visible; }
  .cxc-lede, .cxc-term { display: none; }
  .cxc-headline { margin-top: var(--sp-3); font-size: 32px; }
  .cxc-ink-back { display: none; }
  .cxc-art { top: var(--sp-1); right: var(--sp-2); bottom: auto; width: 96px; height: 64px; object-fit: cover; object-position: top; }
  .cxc-side { min-height: 0; border-left: 0; }
  .cxc-main { flex: none; justify-content: flex-start; padding: var(--sp-5) var(--sp-4) var(--sp-6); }
  .cxc-switch { position: static; order: -1; align-self: flex-end; padding: var(--sp-3) var(--sp-4) 0; }
  .cxc-canvas[data-ink="moment"] .cxc-side { min-height: 100dvh; }
  .cxc-canvas[data-ink="moment"] .cxc-main { flex: 1; justify-content: center; }
  .cxc-title { font-size: 26px; }
  .cxc-fact, .cxc-step { padding: var(--sp-4); }
  .cxc-fact-numeral { font-size: 32px; }
}

@media (max-width: 1023px) and (max-height: 560px) {
  .cxc-ink { padding: var(--sp-2) var(--sp-4) var(--sp-3); }
  .cxc-headline { margin-top: var(--sp-1); font-size: 20px; line-height: 1.2; }
  .cxc-headline span { display: inline; }
  .cxc-headline span + span::before { content: " "; }
  .cxc-art { top: 0; right: var(--sp-2); width: 56px; height: 40px; }
  .cxc-main { padding-top: var(--sp-3); padding-bottom: var(--sp-4); }
  .cxc-switch { padding-top: var(--sp-1); }
  .cxc-heading { margin-bottom: var(--sp-3); }
}
`;var Z=`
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
`;var b={idle:["................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......###..###..######.#........",".....####..###..########........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##....##.","......#.##############......###.","........##############.....###..","........##############...####...","........####################....","........##################......",".........############...........",".........#####..#####...........",".........#####..#####...........",".........#####..#####...........","........######..######..........","................................","................................"],"blink-1":["................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......################.#........",".....###################........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##....##.","......#.##############......###.","........##############.....###..","........##############...####...","........####################....","........##################......",".........############...........",".........#####..#####...........",".........#####..#####...........",".........#####..#####...........","........######..######..........","................................","................................"],"blink-2":["................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......################.#........",".....###.##.#.##.#######........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##....##.","......#.##############......###.","........##############.....###..","........##############...####...","........####################....","........##################......",".........############...........",".........#####..#####...........",".........#####..#####...........",".........#####..#####...........","........######..######..........","................................","................................"],"walk-1":["................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......###..###..######.#........",".....####..###..########........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.....##",".....##.##############.##....###","......#.##############.......##.","........##############......#...","........##############...####...","........####################....","........##################......",".........############...........",".........#####..#####...........","........######..#####...........","................#####...........","................######..........","................................","................................"],"walk-2":["................................","................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......###..###..######.#........",".....####..###..########........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##....##.","......#.##############......###.","........##############.....###..","........##############...####...","........####################....","........##################......",".........#####..#####...........",".........#####..#####...........","........######..######..........","................................","................................","................................"],"walk-3":["................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......###..###..######.#........",".....####..###..########........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##.......","......#.##############......##..","........##############.....###..","........##############...#######","........####################....","........##################......",".........############...........",".........#####..#####...........",".........#####..######..........",".........#####..................","........######..................","................................","................................"],"walk-4":["................................","................................","................................",".................#..............","..........#########.............","........############.#..........",".......###############..........","......###############...........","......###..###..######.#........",".....####..###..########........","...######..###..#######.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##....##.","......#.##############......###.","........##############.....###..","........##############...####...","........####################....","........##################......",".........#####..#####...........",".........#####..#####...........","........######..######..........","................................","................................","................................"],thinking:["................................","................................",".oo..............#..............",".oo.......#########.............","........############.#..........","....o..###############..........","......##..###..######...........","......##..###..#######.#........",".....###################........","...####################.........","...#.##################.#.......","...######################.......","....#####.#####.#######.........",".....#####.....########.........",".......################.#.......",".......##################.......","......#################.........",".....##.##############.##.......",".....##.##############.##.......",".....##.##############.##....##.","......#.##############......###.","........##############.....###..","........##############...####...","........####################....","........##################......",".........############...........",".........#####..#####...........",".........#####..#####...........",".........#####..#####...........","........######..######..........","................................","................................"]},P=32,w="http://www.w3.org/2000/svg",d={restingIdleMs:2600,blinkHalfShutMs:70,blinkClosedMs:110,betweenBlinksIdleMs:1800,heartbeatCapMs:5e3,walkFrameMs:150,laneCrossingMs:7e3,thinkingBubbleStepMs:1200},z=["walk-1","walk-2","walk-3","walk-4"];function I(t,e){let r=[];return t.forEach((n,o)=>{for(let c of n.matchAll(new RegExp(`${e}+`,"g"))){let s=c[0].length;r.push(`M${c.index??0} ${o}h${s}v1h-${s}z`)}}),r.join("")}var F=Object.fromEntries(Object.keys(b).map(t=>[t,I(b[t],"#")])),R=I(b.thinking,"o");function L(t){let e=t.getRootNode();return(e instanceof ShadowRoot?e.host:null)?.getAttribute("data-motion")==="reduced"?!0:typeof window.matchMedia=="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches}function G(t){let e=document.createElementNS(w,"svg");e.setAttribute("class",`agent-testo agent-testo-${t}`),e.setAttribute("width",String(t)),e.setAttribute("height",String(t)),e.setAttribute("viewBox",`0 0 ${P} ${P}`),e.setAttribute("shape-rendering","crispEdges"),e.setAttribute("fill","currentColor"),e.setAttribute("aria-hidden","true"),e.setAttribute("focusable","false"),e.setAttribute("data-frame","idle");let r=document.createElementNS(w,"path");return r.setAttribute("class","agent-testo-body"),r.setAttribute("d",F.idle),e.append(r),{svg:e,body:r}}function O(t,e,r,n,o){let c="idle",s=[],i=null,u=!1,x=a=>{c=a,r.setAttribute("d",F[a]),e.setAttribute("data-frame",a),a==="thinking"&&!i&&(i=document.createElementNS(w,"path"),i.setAttribute("class","testo-think"),i.setAttribute("d",R),e.append(i)),a!=="thinking"&&i&&(i.remove(),i=null)},y=()=>{for(let a of s)clearTimeout(a);s=[],u=!1},p=(a,m)=>{s.push(setTimeout(m,a))},l=()=>{y(),x("idle")},_=()=>[["blink-1",d.blinkHalfShutMs],["blink-2",d.blinkClosedMs],["blink-1",d.blinkHalfShutMs]],S=a=>{let m=_(),v=0;for(let[M,C]of m)v===0?x(M):p(v,()=>x(M)),v+=C;p(v,a)},T=a=>{p(a,()=>{if(o()){l();return}S(()=>{x("idle"),T(d.betweenBlinksIdleMs)})})};return{element:t,frame:()=>c,start(){u||(l(),!o()&&(u=!0,T(d.restingIdleMs),p(d.heartbeatCapMs,l)))},stop(){l()},pulse(){l(),!o()&&S(()=>x("idle"))},walk(){if(l(),n.removeAttribute("data-walk"),o())return;n.getBoundingClientRect(),n.setAttribute("data-walk","crossing");let a=0,m=()=>{if(o()){l();return}x(z[a%z.length]),a+=1,p(d.walkFrameMs,m)};m(),p(d.laneCrossingMs,()=>{l(),n.setAttribute("data-walk","done")})},think(a){l(),a&&x("thinking")},destroy(){y()}}}function te(t={}){let{svg:e,body:r}=G(t.size??32);return O(e,e,r,e,t.reducedMotion??(()=>L(e)))}function re(t={}){let{svg:e,body:r}=G(48),n=document.createElement("span");n.className="agent-testo-walker",n.append(e);let o=document.createElement("div");return o.className="agent-testo-lane",o.append(n),O(o,e,r,n,t.reducedMotion??(()=>L(o)))}export{j as a,V as b,$ as c,H as d,B as e,D as f,Q as g,Y as h,Z as i,d as j,L as k,te as l,re as m,q as n,U as o,X as p};
