export const consoleConnectResultStyles = `
.cxt-state { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxt-state :is(h1, p, ol, li, header) { margin: 0; }
.cxt-announce { min-width: 0; }
.cxt-body { color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxt-announce .cxc-heading { margin-bottom: var(--sp-3); }
.cxt-state .connect-eyebrow { color: var(--signal-text); }

.cxt-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxt-note { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxt-check-result:empty { display: none; }

.cxt-checklist { min-width: 0; }
.cxt-steps { padding: 0; list-style: none; font: 13px / 1.9 var(--font-mono); }
.cxt-step { display: flex; align-items: baseline; gap: var(--sp-3); min-width: 0; color: var(--text); }
.cxt-glyph { flex: none; width: 1ch; color: var(--text-muted); text-align: center; }
.cxt-step-text { min-width: 0; overflow-wrap: anywhere; }
.cxt-time { flex: none; margin-left: auto; color: var(--text-muted); font: 12px / 1.9 var(--font-mono); }
.cxt-testo { display: inline-flex; align-self: center; flex: none; }
.cxt-state .agent-testo { color: var(--signal-text); }
.cxt-state .agent-testo[data-still] .testo-think { animation: none; }
.cxt-next { margin-top: var(--sp-2); color: var(--text-soft); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxt-next-label { color: var(--text-muted); font: 600 12px / 1.4 var(--font-mono); }

.cxt-card-slot { min-width: 0; }
.cxt-card { min-width: 0; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxt-card.connect-live { border-left: 2px solid var(--signal-line); }
.cxt-card-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-2); padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--line); font: 12px / 1.4 var(--font-mono); }
.cxt-card-eyebrow { font-size: var(--fs-eyebrow); font-weight: var(--fw-eyebrow); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxt-card .connect-live-label { color: var(--signal-text); }
.cxt-card-meta { min-width: 0; margin-left: auto; color: var(--text-muted); overflow-wrap: anywhere; }
.cxt-live-lines { padding: var(--sp-2) var(--sp-4); }
.cxt-live-lines .connect-ok { color: var(--signal-text); }
.cxt-card .cxt-next { margin: 0; padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); }
.cxt-state .connect-ok { color: var(--signal-text); }

.cxt-actions .ui-btn { flex: none; }

@media (pointer: coarse) {
  .cxt-actions .ui-btn { min-height: var(--h-touch); }
}

@media (max-width: 640px) {
  .cxt-actions { flex-direction: column; align-items: stretch; }
  .cxt-actions .ui-btn { width: 100%; }
  .cxt-card-meta { flex-basis: 100%; margin-left: 0; }
}
`;
