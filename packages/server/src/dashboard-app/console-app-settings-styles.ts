export const consoleAppSettingsStyles = `
.cxa-page { min-width: 0; }
.cxa-body { min-width: 0; }
.cxa-desc { margin: 0 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxa-note { margin: 0 0 var(--sp-2); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxa-page .cxk-card[data-dirty="true"] { border-color: var(--line-strong); }
.cxa-install-blocked { flex-wrap: wrap; }
.cxa-install-blocked .ui-notice-text { flex: 1 1 14em; min-width: 0; overflow-wrap: anywhere; }
.cxa-install-blocked .ui-notice-action { min-width: 0; max-width: 100%; }
.cxa-install-blocked .ui-notice-action .ui-btn { max-width: 100%; height: auto; padding-block: var(--sp-2); white-space: normal; overflow-wrap: anywhere; text-align: left; }
.cxa-page .ui-form { max-width: 520px; }
.cxa-page .ui-form .ui-btn { margin-top: var(--sp-2); }
.cxa-page .cxk-toggle + .cxk-toggle { margin-top: var(--sp-2); }
.cxa-ai .cxk-disclosure-summary, .cxu-int .cxk-disclosure-summary { display: block; padding: var(--sp-2) 0; min-height: 0; }
.cxa-ai .cxk-disclosure-summary > *, .cxu-int .cxk-disclosure-summary > * { display: inline; }
.cxa-ai .cxk-chevron, .cxu-int .cxk-chevron { display: inline-block; margin-right: var(--sp-2); }
.cxa-ai .cxk-disclosure-summary .tag, .cxu-int .cxk-disclosure-summary .tag { margin: 0 0 0 var(--sp-2); }
@media (pointer: coarse) {
  .cxa-ai .cxk-disclosure-summary, .cxu-int .cxk-disclosure-summary { padding: calc((var(--h-touch) - 1.4em) / 2) 0; }
}
.cxa-webhook-line, .cxa-webhook-secret { margin: var(--sp-3) 0 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-webhook-reveal { max-width: 520px; margin-top: var(--sp-3); }
.cxa-webhook-secret-label { margin: 0 0 6px; color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxa-webhook-reveal .cxa-webhook-secret-code { flex-direction: column; align-items: stretch; gap: 0; }
.cxa-webhook-reveal .cxa-webhook-secret-code .ui-code-scroll { padding-right: 14px; white-space: pre-wrap; overflow-wrap: anywhere; user-select: all; }
.cxa-webhook-reveal .cxa-webhook-secret-code > .ui-copy { align-self: flex-end; margin: 0 6px 6px 0; }
.cxa-webhook-toggle-hint { margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxa-webhook-toggle-hint[hidden] { display: none; }
.cxa-alerts .ui-form { flex-direction: row; flex-wrap: wrap; align-items: center; }
.cxa-alerts .ui-form > :not(.ui-btn) { flex: 1 1 100%; min-width: 0; }
.cxa-alerts .ui-form > .ui-btn { flex: none; margin-top: 0; }
.cxa-alerts .cxk-toggle-input:disabled + .cxk-toggle-label { color: var(--text-faint); cursor: not-allowed; }
.cxa-webhook-reveal:empty { display: none; }
.cxa-webhook-reveal .cxa-note { margin: var(--sp-2) 0 0; }
.cxa-webhook-test-status { margin-top: var(--sp-3); }
.cxa-webhook-test-status:empty { display: none; }

.cxa-general-rows { margin-top: var(--sp-3); }
.cxa-general-row { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--sp-4); padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxa-general-row:first-child { border-top: 0; }
.cxa-general-row-text { min-width: 0; flex: 1; }
.cxa-general-row-label { margin: 0; color: var(--text); font: 600 14px / 1.4 var(--font-sans); overflow-wrap: anywhere; }
.cxa-general-row-note { margin: var(--sp-1) 0 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxa-general-row > .ui-btn { flex: none; }
@media (max-width: 640px) {
  .cxa-general-row { flex-direction: column; gap: var(--sp-3); }
}

.cxa-data-usage { margin: 0 0 var(--sp-3); color: var(--text); font: 14px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-data-meter { margin-bottom: var(--sp-3); }
.cxa-data-meter .ui-meter-compact { display: flex; max-width: 240px; }
.cxa-data-meter .ui-meter-compact .ui-meter-track { width: auto; }
.cxa-data-meter .ui-meter[data-nonzero="true"] .ui-meter-fill { min-width: 2px; }
.cxa-data-files { margin: 0; padding: 0; list-style: none; }
.cxa-data-file { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-2) 0; border-top: 1px solid var(--line); }
.cxa-data-file-text { min-width: 0; flex: 1; }
.cxa-data-file-title { margin: 0; color: var(--text); font: 14px / 1.4 var(--font-sans); overflow-wrap: anywhere; }
.cxa-data-file-name { font: inherit; }
.cxa-data-file-meta { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-data-file > .ui-btn { flex: none; }
.cxa-data-problem { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxa-data-problem[hidden] { display: none; }
.cxa-install > .cxa-body > .ui-section { margin-top: var(--sp-6); }
.cxa-install .ui-section-heading { margin: 0 0 var(--sp-1); font: 640 16px / 1.3 var(--font-sans); letter-spacing: -.01em; }
.cxa-install-snippet { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
.cxa-install-snippet .cxa-code { flex-direction: column; align-items: stretch; gap: 0; }
.cxa-install-snippet .cxa-code .ui-code-scroll { padding-right: 14px; }
.cxa-install-snippet .cxa-code > .ui-copy { align-self: flex-end; margin: 0 6px 6px 0; }
.cxa-install-snippet .cxa-code-more .ui-code-scroll { -webkit-mask-image: linear-gradient(to right, var(--text) calc(100% - 40px), transparent); mask-image: linear-gradient(to right, var(--text) calc(100% - 40px), transparent); }
.cxa-install-snippet .cxa-prose .ui-code-scroll { white-space: pre-wrap; overflow-wrap: anywhere; }
.cxa-install-links { margin: 0; }
.cxa-install-feedback { display: flex; flex-direction: column; gap: var(--sp-2); margin-top: var(--sp-3); }
.cxa-install-status, .cxa-install-bot { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-install-bot { margin-bottom: var(--sp-3); }
.cxa-install-added { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxa-install-managed { margin-top: var(--sp-5); }
.cxa-install-hosts { margin: 0 0 var(--sp-3); padding: 0; list-style: none; }
.cxa-install-host { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-2) 0; border-top: 1px solid var(--line); }
.cxa-install-host:first-child { border-top: 0; }
.cxa-install-host-name { min-width: 0; color: var(--text); font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-install-addresses .ui-form { margin-top: var(--sp-3); }
.cxa-install-token-name { overflow-wrap: normal; word-break: normal; }
.cxa-install-table .cxk-table td[data-col="name"] { min-width: 120px; }
.cxa-install-token-actions { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--sp-2); }
.cxa-install-new-token { margin-top: var(--sp-3); max-width: 520px; }
.cxa-install-new-token:empty { display: none; }
.cxa-install-token-footer { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin-top: var(--sp-3); }
.cxa-install-advanced { min-width: 0; }
.cxa-install-advanced .panel { margin: 0; }
.cxa-install-advanced .form-row { flex-wrap: wrap; }
.cxa-install-advanced input[type="text"], .cxa-install-advanced input[type="password"] { max-width: 100%; }
.cxa-install-table .cxk-table-wrap { container-type: inline-size; }
@container (max-width: 599px) {
  .cxa-install-table .cxk-table thead { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); }
  .cxa-install-table .cxk-table, .cxa-install-table .cxk-table tbody, .cxa-install-table .cxk-table tr, .cxa-install-table .cxk-table td { display: block; width: 100%; box-sizing: border-box; }
  .cxa-install-table .cxk-table tr { padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--line); }
  .cxa-install-table .cxk-table tbody tr:last-child { border-bottom: 0; }
  .cxa-install-table .cxk-table td { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-1) 0; border-bottom: 0; text-align: right; overflow-wrap: anywhere; }
  .cxa-install-table .cxk-table td::before { content: attr(data-label); flex: none; color: var(--text-muted); font: 11px / 1.3 var(--font-mono); letter-spacing: var(--ls-id); text-align: left; text-transform: uppercase; }
  .cxa-install-table .cxk-table td:not([data-label])::before, .cxa-install-table .cxk-table td[data-col="actions"]::before { content: none; }
  .cxa-install-table .cxk-table td.cxk-end { justify-content: flex-end; }
}
@media (max-width: 640px) {
  .cxa-install-token-name { overflow-wrap: anywhere; }
  .cxa-install-table .cxk-table td.cxk-end { justify-content: flex-end; }
  .cxa-install-table .cxk-table td[data-col="actions"]::before { content: none; }
  .cxa-install-advanced input[type="text"], .cxa-install-advanced input[type="password"] { font-size: 16px; width: 100%; }
}
`;
