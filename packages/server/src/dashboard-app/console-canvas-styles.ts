export const consoleCanvasStyles = `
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
`;
