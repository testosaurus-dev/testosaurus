export const consoleAuthInboxStyles = `
.cxv-screen { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-4); min-width: 0; }
.cxv-screen > * { margin: 0; min-width: 0; }
.cxv-screen .cxc-heading { margin: 0; }
.cxv-body { color: var(--text); font: 15.5px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxv-address { font-family: var(--font-mono); font-size: .92em; overflow-wrap: anywhere; }
.cxv-live { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxv-testo { display: inline-flex; flex: none; align-items: center; }
.cxv-wait { min-width: 0; overflow-wrap: anywhere; }
.cxv-rate { margin-left: auto; white-space: nowrap; }
.cxv-connect { padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxv-status { color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxv-status:empty, .cxv-alert:empty { display: none; }
.cxv-alert { padding: var(--sp-3) var(--sp-4); border: 1px solid var(--danger-line); border-radius: var(--r-sm); background: var(--danger-soft); color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxv-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxv-actions .ui-btn { flex: 0 1 auto; max-width: 100%; white-space: normal; }
.cxv-actions .ui-btn-link { font: 12.5px / 1.5 var(--font-mono); }
.cxv-limit { color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxv-primary { width: 100%; }

@media (max-width: 480px) {
  .cxv-rate { margin-left: 0; }
}

@media (pointer: coarse) {
  .cxv-actions .ui-btn, .cxv-primary { min-height: var(--h-touch); }
}
`;
