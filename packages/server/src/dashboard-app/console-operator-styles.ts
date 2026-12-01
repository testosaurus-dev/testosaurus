export const consoleOperatorStyles = `
.cxy-operator.cx-screen { max-width: 960px; }
.cxy-operator, .cxy-operator *, .cxy-operator *::before, .cxy-operator *::after { box-sizing: border-box; }
.cxy-operator { overflow-wrap: anywhere; }
.cxy-operator h1 { margin: 0 0 var(--sp-2); color: var(--text); font: var(--fw-title) var(--fs-title) / var(--lh-title) var(--font-mono); letter-spacing: var(--ls-title); }
.cxy-operator h2 { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxy-operator p { margin: 0 0 var(--sp-3); font: var(--fs-body) / 1.5 var(--font-sans); }
.cxy-operator .muted { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxy-operator .error { min-height: 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxy-operator .status-line { display: block; min-height: 0; margin: var(--sp-2) 0 0; color: var(--text-muted); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); }
.cxy-operator .status-line:empty { display: none; }

.cxy-operator .panel.section-card { min-width: 0; margin: 0 0 var(--sp-4); padding: var(--sp-5) var(--sp-6); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxy-operator .panel.section-card:hover { border-color: var(--line); }
.cxy-operator .panel.section-card > :last-child { margin-bottom: 0; }

.cxy-operator .btn-small { display: inline-flex; align-items: center; justify-content: center; min-height: var(--h-control); padding: 0 var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; cursor: pointer; }
.cxy-operator .btn-small:hover { border-color: var(--text); }
.cxy-operator .btn-small.primary { border-color: var(--primary); background: var(--primary); color: var(--primary-ink); }
.cxy-operator .btn-small.primary:hover { border-color: var(--primary-hover); background: var(--primary-hover); }
.cxy-operator .btn-small.danger { border-color: var(--danger); background: var(--surface); color: var(--danger); }
.cxy-operator .btn-small.danger:hover { background: var(--danger-soft); }
.cxy-operator .btn-small:disabled { border-color: var(--line); background: var(--raised); color: var(--text-faint); cursor: not-allowed; }

.cxy-operator .chip { display: inline-flex; align-items: center; padding: 2px var(--sp-2); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text-muted); font: var(--fw-ui) 12px / 1.3 var(--font-mono); text-transform: lowercase; }

.cxy-operator label { display: grid; gap: var(--sp-2); min-width: 0; color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxy-operator label > span { text-transform: lowercase; }
.cxy-operator :is(input:not([type="checkbox"]):not([type="radio"]), textarea) { display: block; width: 100%; min-width: 0; min-height: var(--h-input); margin: 0; padding: 0 var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-input) / 1.4 var(--font-sans); }
.cxy-operator textarea { min-height: 88px; padding: var(--sp-2) var(--sp-3); }
.cxy-operator :is(input, textarea)::placeholder { color: var(--text-faint); opacity: 1; }
.cxy-operator :is(input, textarea):hover { border-color: var(--text-muted); }
.cxy-operator :is(input, textarea):focus { border-color: var(--text); }
.cxy-operator input:disabled { border-color: var(--line); background: var(--raised); color: var(--text-muted); }

.cxy-operator form.beta-confirm-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-4); max-width: 640px; }
.cxy-operator form.beta-confirm-form > p { margin: 0; }
.cxy-operator form.beta-confirm-form > .btn-small { justify-self: start; }

.cxy-operator .beta-invite-form, .cxy-operator .beta-inline-fields { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-3); }
.cxy-operator .beta-invite-form > label, .cxy-operator .beta-inline-fields > label { flex: 1 1 220px; }
.cxy-operator .beta-inline-fields > label:has(input[type="text"]) { flex-basis: 100%; }
.cxy-operator .beta-invite-result:empty { display: none; }
.cxy-operator .beta-invite-result { margin-top: var(--sp-4); }
.cxy-operator .beta-invite-result .form-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: var(--sp-3) 0 0; }
.cxy-operator .beta-invite-result input { margin-top: var(--sp-2); }

.cxy-operator .beta-directory { display: grid; gap: var(--sp-4); min-width: 0; margin-top: var(--sp-4); }
.cxy-operator .beta-directory-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-3) var(--sp-4); min-width: 0; padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxy-operator .beta-directory-row:last-child, .cxy-operator .beta-account:last-child { border-bottom: 0; }
.cxy-operator .beta-directory-row > * { min-width: 0; }
.cxy-operator .beta-directory-row > p, .cxy-operator .beta-directory-row > .beta-inline-fields { flex-basis: 100%; margin: 0; }
.cxy-operator .beta-directory-row p { margin: var(--sp-1) 0 0; }
.cxy-operator .beta-account { min-width: 0; padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxy-operator .resource-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); margin: 0 0 var(--sp-2); }
.cxy-operator details.beta-account-actions { margin-top: var(--sp-2); }
.cxy-operator details.beta-account-actions > summary { display: flex; align-items: center; min-height: 32px; padding: 0; color: var(--text); font: var(--fs-small) / 1.4 var(--font-mono); text-transform: lowercase; cursor: pointer; }
.cxy-operator .beta-action-fields { display: grid; gap: var(--sp-4); max-width: 540px; padding: var(--sp-3) 0; }

.cxy-operator .operator-offers { display: grid; gap: var(--sp-4); min-width: 0; margin-top: var(--sp-4); }
.cxy-operator .offers-listings { display: grid; gap: var(--sp-4); min-width: 0; }
.cxy-operator .offer-highlight { margin: 0 0 var(--sp-2); color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); }
.cxy-operator .offer-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-3); margin-top: var(--sp-4); }
.cxy-operator .offer-form label { flex: 1 1 200px; }
.cxy-operator .offer-form label:first-child { flex-grow: 2; flex-basis: 260px; }
.cxy-operator .offer-review-row { min-width: 0; padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxy-operator .offer-review-row:last-child { border-bottom: 0; }
.cxy-operator .offer-review-row label { margin: var(--sp-3) 0; }
.cxy-operator .offer-review-row .form-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: 0; }
.cxy-operator .offer-metrics dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-4); margin: var(--sp-4) 0 0; }
.cxy-operator .offer-metrics dt { margin: 0; color: var(--text-muted); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); text-transform: lowercase; }
.cxy-operator .offer-metrics dd { margin: var(--sp-1) 0 0; color: var(--text); font: var(--fw-h2) var(--fs-h2) / 1.1 var(--font-mono); letter-spacing: var(--ls-h2); }

@media (pointer: coarse) {
  .cxy-operator .btn-small { min-height: var(--h-touch); }
  .cxy-operator :is(input:not([type="checkbox"]):not([type="radio"]), textarea) { min-height: var(--h-touch); }
  .cxy-operator details.beta-account-actions > summary { min-height: var(--h-touch); }
}

@media (max-width: 640px) {
  .cxy-operator .panel.section-card { padding: var(--sp-4); }
  .cxy-operator :is(input:not([type="checkbox"]):not([type="radio"]), textarea) { padding: 0 var(--sp-2); font-size: 16px; }
  .cxy-operator :is(input, textarea)::placeholder { font-size: 13px; }
  .cxy-operator .beta-invite-form > label, .cxy-operator .beta-inline-fields > label, .cxy-operator .offer-form label, .cxy-operator .offer-form label:first-child { flex-basis: 100%; }
  .cxy-operator .beta-invite-form > .btn-small, .cxy-operator .offer-form > .btn-small { flex-basis: 100%; }
  .cxy-operator .offer-metrics dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;
