export const consoleClaimStyles = `
.cxc-canvas .cxb-offer { min-width: 0; margin: 0 0 var(--sp-5); }
.cxc-canvas .cxb-subhead { margin: 0 0 var(--sp-2); color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxc-canvas .cxb-promise { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxc-canvas .cxb-checks { display: flex; flex-direction: column; gap: var(--sp-2); margin: 0; padding: 0; list-style: none; }
.cxc-canvas .cxb-check { display: flex; align-items: baseline; gap: var(--sp-2); margin: 0; color: var(--text); font: var(--fs-body) / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxb-tick { flex: none; color: var(--text-muted); font-family: var(--font-mono); }
.cxc-canvas .cxb-terms .offer-terms { display: flex; flex-direction: column; gap: var(--sp-2); }
.cxc-canvas .cxb-terms .offer-terms p { margin: 0; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxb-terms .offer-terms p.muted { color: var(--text-muted); }
.cxc-canvas .cxb-expiry { margin: 0 0 var(--sp-4); color: var(--text-muted); }
.cxc-canvas .cxb-form { margin: 0; }
.cxc-canvas .cxb-primary { width: 100%; }
.cxc-canvas .cxb-aside { display: flex; justify-content: center; margin-top: var(--sp-4); }
.cxc-canvas .cxb-text { margin: 0 0 var(--sp-5); color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxc-canvas .cxb-text[role="alert"] { color: var(--danger); }
.cxc-canvas .cxb-actions { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-4); }

.cxc-canvas[data-ink="moment"] { --cxc-paper-width: 480px; }
.cxc-canvas[data-ink="moment"] .cxc-main { align-items: center; text-align: center; }
.cxc-canvas[data-ink="moment"] .cxb-eyebrow { margin: 0 0 var(--sp-3); color: var(--ink-muted); font: var(--fw-eyebrow) 12px / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: lowercase; }
.cxc-canvas[data-ink="moment"] .cxb-headline { margin: 0 0 var(--sp-3); color: var(--ink-paper); font: var(--fw-h2) var(--fs-h2) / var(--lh-h2) var(--font-sans); letter-spacing: var(--ls-h2); overflow-wrap: anywhere; }
.cxc-canvas[data-ink="moment"] .cxb-headline:focus-visible { outline-color: transparent; }
.cxc-canvas[data-ink="moment"] .cxb-body { margin: 0 0 var(--sp-6); color: var(--ink-lede); font: 15px / 1.6 var(--font-sans); }
.cxc-canvas[data-ink="moment"] .cxb-actions { align-items: stretch; }
.cxc-canvas[data-ink="moment"] .cxb-more { align-self: center; color: var(--ink-muted); text-decoration-color: var(--ink-line); }
.cxc-canvas[data-ink="moment"] .cxb-more:hover { color: var(--ink-text); text-decoration-color: var(--ink-text); }

@media (pointer: coarse) {
  .cxc-canvas .cxb-aside .ui-btn-link, .cxc-canvas .cxb-more { display: inline-flex; align-items: center; min-height: var(--h-touch); }
}

@media (max-width: 640px) {
  .cxc-canvas[data-ink="moment"] .cxb-headline { font-size: 20px; }
}
`;
