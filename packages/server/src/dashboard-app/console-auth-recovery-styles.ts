export const consoleAuthRecoveryStyles = `
.cxc-canvas .cxr-body { margin: 0 0 var(--sp-5); color: var(--text-muted); font: 15px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxr-status { margin: 0 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxr-alert { margin: 0 0 var(--sp-4); color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxr-alert:empty { display: none; }
.cxc-canvas .cxr-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxc-canvas .cxr-actions .ui-btn { max-width: 100%; }
.cxc-canvas .cxc-paper .cxr-form .ui-btn-link { align-self: flex-start; font-family: var(--font-mono); font-size: 13px; }
.cxc-canvas .cxc-paper .cxr-form .ui-btn-primary { align-self: stretch; }
.cxc-canvas .cxc-paper > .ui-btn-primary.cxr-solo { align-self: stretch; width: 100%; }
.cxc-canvas .cxr-actions .ui-btn[aria-disabled="true"] { cursor: not-allowed; }
@media (pointer: coarse) {
  .cxc-canvas .cxc-paper .cxr-form .ui-btn-link { min-height: var(--h-touch); display: inline-flex; align-items: center; }
}
@media (max-width: 640px) {
  .cxc-canvas .cxr-actions { flex-direction: column; align-items: stretch; }
}
`;
