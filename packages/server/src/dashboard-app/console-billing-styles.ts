export const consoleBillingStyles = `
.cxu-bill { min-width: 0; }
.cxu-bill-body { min-width: 0; }
.cxu-bill-status { margin: 0 0 var(--sp-5); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-return { margin: 0 0 var(--sp-4); padding: var(--sp-2) var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 13px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxu-bill .cxu-bill-h2 { margin: 0 0 var(--sp-3); color: var(--text); font: 640 16px / 1.3 var(--font-sans); letter-spacing: -.01em; }

.cxu-bill-usage, .cxu-bill-plan, .cxu-bill-credit, .cxu-bill-beta { margin: 0 0 var(--sp-6); }
.cxu-bill-meters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: var(--sp-3); margin: 0 0 var(--sp-3); }
.cxu-bill-meters > .ui-meter, .cxu-bill-meters > .cxu-bill-unlimited { box-sizing: border-box; min-width: 0; padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxu-bill .ui-meter .ui-meter-head { flex-wrap: wrap; gap: var(--sp-1) var(--sp-3); }
.cxu-bill .ui-meter .ui-meter-value { overflow-wrap: anywhere; }
.cxu-bill-meters > .ui-meter .ui-meter-head { flex-direction: column; align-items: flex-start; }
.cxu-bill .ui-meter[data-nonzero="true"] .ui-meter-fill { min-width: 2px; }
.cxu-bill .ui-meter[data-full="true"] .ui-meter-foot { color: var(--danger); }
.cxu-bill-unlimited { color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-unlimited-label { color: var(--text); font: 12px / 1.4 var(--font-mono); }
.cxu-bill-usage .cxk-disclosure { margin-top: var(--sp-2); }

.cxu-bill-limits { margin: 0 0 var(--sp-6); color: var(--text-muted); font: 12px / 1.6 var(--font-mono); overflow-wrap: anywhere; }
.cxu-bill-purchases-off, .cxu-bill-owner-note { margin: 0 0 var(--sp-6); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxu-bill-plan-text { margin: 0 0 var(--sp-3); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-plan-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3) var(--sp-4); }
.cxu-bill .cxu-bill-compare, .cxu-bill .cxu-bill-storage-note a { color: var(--text); text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px; }
.cxu-bill .cxu-bill-compare { display: inline-flex; align-items: center; min-height: var(--h-control); font: 13px / 1.4 var(--font-mono); }
.cxu-bill-extra { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--sp-1); margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-plan .cxk-status { margin-top: var(--sp-2); }

.cxu-bill-credit { box-sizing: border-box; padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxu-bill-credit-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-3); }
.cxu-bill-credit-line { min-width: 0; margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-bill-credit-amount { color: var(--text); font: 700 20px / 1.2 var(--font-mono); }
.cxu-bill-credit .cxk-toggle { margin-top: var(--sp-3); }
.cxu-bill-credit .cxk-status { margin-top: var(--sp-2); }
.cxu-bill-offers { margin-top: var(--sp-3); padding-top: var(--sp-3); border-top: 1px solid var(--line); }
.cxu-bill-offers p { margin: 0 0 var(--sp-1); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-offers .cxu-bill-offer-head { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxu-bill-offers .cxu-bill-offer-fine { color: var(--text-muted); font-size: 13px; }

.cxu-bill-presets { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin: var(--sp-3) 0; }
.cxu-bill-modal-text { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxu-bill-beta-facts { margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-beta-grant { margin: 0 0 var(--sp-2); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-bill-beta-note { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxu-bill-body > .cxk-disclosure { padding: var(--sp-1) 0; border-top: 1px solid var(--line); }
.cxu-bill-body > .cxk-disclosure:last-of-type { border-bottom: 1px solid var(--line); }
.cxu-bill-mono { color: var(--text); font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxu-bill-storage-note { margin: var(--sp-4) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }

.cxu-bill-alert-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); margin: 0 0 var(--sp-2); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-alert-name { min-width: 96px; color: var(--text); font: 13px / 1.4 var(--font-mono); }
.cxu-bill-alert-hint { color: var(--text-muted); }
.cxu-bill select.cxu-bill-select { width: auto; min-height: var(--h-control); margin: 0; padding: 4px 28px 4px 10px; border: 1px solid var(--field-line); border-radius: var(--r-md); background-color: var(--surface); color: var(--text); font: 13px / 1.3 var(--font-mono); }
.cxu-bill select.cxu-bill-select:hover { border-color: var(--line-strong); }

.cxu-bill-details { min-width: 0; color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-bill-details h3, .cxu-bill-details h4, .cxu-bill-details h5 { margin: var(--sp-5) 0 var(--sp-2); color: var(--text); font: 600 12px / 1.4 var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; }
.cxu-bill-details > :first-child h3, .cxu-bill-details > :first-child h4, .cxu-bill-details > h3:first-child, .cxu-bill-details > h4:first-child { margin-top: 0; }
.cxu-bill-details [hidden] { display: none; }
.cxu-bill-details .muted { margin: 0 0 var(--sp-2); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-details .error { color: var(--danger); }
.cxu-bill-details .status-line { margin: var(--sp-2) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxu-bill-details .status-line.error { color: var(--danger); }
.cxu-bill-details .status-line:empty { display: none; }
.cxu-bill-details .billing-block { margin: 0; padding: var(--sp-5) 0; border-bottom: 1px solid var(--line); }
.cxu-bill-details .billing-block:last-child { padding-bottom: 0; border-bottom: 0; }
.cxu-bill-details .billing-block > :first-child, .cxu-bill-details .funding-option > :first-child { margin-top: 0; }
.cxu-bill-details .billing-block > :last-child { margin-bottom: 0; }
.cxu-bill-details .billing-block:first-child { padding-top: 0; }
.cxu-bill-details .billing-block article.billing-block { padding: var(--sp-3) 0; }
.cxu-bill-details .btn-small, .cxu-bill-details .btn-small.primary, .cxu-bill-details .btn-small.accent { box-sizing: border-box; min-height: var(--h-control); margin: 0; padding: 0 var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fw-ui) var(--fs-ui) / 1 var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; cursor: pointer; }
.cxu-bill-details .accounting-adopt-review .btn-small { font-family: var(--font-sans); text-transform: none; }
.cxu-bill-details .btn-small:hover { border-color: var(--text-muted); background: var(--hover); }
.cxu-bill-details .btn-small:disabled { opacity: .55; cursor: not-allowed; }
.cxu-bill-details input, .cxu-bill-details select, .cxu-bill-details textarea, .cxu-bill-details .accounting-profile-fields input, .cxu-bill-details .accounting-profile-fields select { box-sizing: border-box; width: 100%; max-width: 100%; min-height: var(--h-input); padding: 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background-color: var(--surface); color: var(--text); font: var(--fs-input) / 1.4 var(--font-sans); transition: border-color var(--dur-1) var(--ease); }
.cxu-bill-details input:hover, .cxu-bill-details select:hover, .cxu-bill-details textarea:hover { border-color: var(--text-muted); }
.cxu-bill-details input:focus, .cxu-bill-details select:focus, .cxu-bill-details textarea:focus { border-color: var(--text); }
.cxu-bill-details input[type="checkbox"] { width: auto; min-height: 0; padding: 0; accent-color: var(--text); }
.cxu-bill-details label { display: grid; gap: var(--sp-1); min-width: 0; margin: 0 0 var(--sp-3); }
.cxu-bill-details label > span { color: var(--text); font: var(--fw-ui) var(--fs-ui) / 1.4 var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; }
.cxu-bill-details .toggle-row { display: flex; align-items: flex-start; gap: var(--sp-2); margin: 0 0 var(--sp-3); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-details .toggle-row > span { color: var(--text); font: 14px / 1.5 var(--font-sans); letter-spacing: 0; text-transform: none; }
.cxu-bill-details a { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
.cxu-bill-details details { margin: var(--sp-2) 0; }
.cxu-bill-details summary { color: var(--text); font: var(--fw-ui) var(--fs-ui) / 1.4 var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; cursor: pointer; }
.cxu-bill-details .funding-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: var(--sp-5); }
.cxu-bill-details .funding-option { min-width: 0; }
.cxu-bill-details .funding-fields { display: grid; gap: var(--sp-1); }
.cxu-bill-details .funding-field { display: grid; gap: var(--sp-1); margin: 0 0 var(--sp-3); }
.cxu-bill-details .form-row { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin: 0 0 var(--sp-2); }
.cxu-bill-details .accounting-history article { padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxu-bill-portal { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin: 0 0 var(--sp-4); }
.cxu-bill-promo { margin: var(--sp-4) 0; }
.cxu-bill-promo .panel { box-sizing: border-box; margin: 0; padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxu-bill-promo h2 { margin: 0; color: var(--text); font: 600 14px / 1.4 var(--font-sans); letter-spacing: 0; }
.cxu-bill-promo .resource-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2); }
.cxu-bill-promo .chip { background: var(--raised); color: var(--text-muted); }
.cxu-bill-promo .stat-big { margin: var(--sp-2) 0; color: var(--text); font: 700 20px / 1.2 var(--font-mono); }
.cxu-bill-promo p { margin: 0 0 var(--sp-1); }

@media (max-width: 640px) {
  .cxu-bill-meters { grid-template-columns: minmax(0, 1fr); }
  .cxu-bill-meters > .ui-meter .ui-meter-head { flex-direction: row; align-items: baseline; justify-content: space-between; }
  .cxu-bill-credit-head { align-items: flex-start; }
  .cxu-bill-details input, .cxu-bill-details select, .cxu-bill-details textarea, .cxu-bill-details .accounting-profile-fields input, .cxu-bill-details .accounting-profile-fields select, .cxu-bill select.cxu-bill-select { font-size: 16px; }
  .cxu-bill-details .form-row .btn-small { flex: 1 1 100%; }
  .cxu-bill-alert-row { align-items: flex-start; flex-direction: column; }
}

@media (pointer: coarse) {
  .cxu-bill .cxu-bill-compare, .cxu-bill-details .btn-small, .cxu-bill select.cxu-bill-select { min-height: var(--h-touch); }
  .cxu-bill-details input:not([type="checkbox"]), .cxu-bill-details select { min-height: var(--h-touch); }
}
`;
