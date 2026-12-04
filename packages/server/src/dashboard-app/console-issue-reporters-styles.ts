export const issueReportersStyles = `
.cxs-rp { min-width: 0; padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); }
.cxs-rp[hidden], .cxs-rp [hidden] { display: none; }
.cxs-rp-heading { margin: 0; }
.cxs-rp-summary { margin: var(--sp-1) 0 0; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxs-rp-list, .cxs-rp-timeline { margin: var(--sp-2) 0 0; padding: 0; list-style: none; }
.cxs-rp-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-3); padding: var(--sp-1) 0; font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxs-rp-address { color: var(--text); overflow-wrap: anywhere; }
.cxs-rp-date, .cxs-rp-help, .cxs-rp-count, .cxs-rp-message-head { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-rp-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin-top: var(--sp-3); }
.cxs-rp-composer { margin-top: var(--sp-3); }
.cxs-rp-label { display: block; margin-bottom: var(--sp-1); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; }
.cxs-rp-input { box-sizing: border-box; width: 100%; min-height: 112px; padding: var(--sp-2) var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-input) / 1.6 var(--font-sans); resize: vertical; }
.cxs-rp-input:focus-visible { outline: 2px solid var(--text); outline-offset: 1px; }
.cxs-rp-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--sp-1) var(--sp-3); margin-top: var(--sp-1); }
.cxs-rp-help, .cxs-rp-count { margin: 0; }
.cxs-rp-error { margin: var(--sp-2) 0 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxs-rp-message { padding: var(--sp-2) 0; border-top: 1px solid var(--line); }
.cxs-rp-message:first-child { border-top: 0; }
.cxs-rp-message-head, .cxs-rp-message-body { margin: 0; }
.cxs-rp-message-body { margin-top: var(--sp-1); color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); white-space: pre-wrap; overflow-wrap: anywhere; }
`;
