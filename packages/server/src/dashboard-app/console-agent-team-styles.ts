export const consoleAgentTeamStyles = `
.cx-page.cxu-page { min-width: 0; }
.cxu-page .ui-form > .ui-btn { align-self: flex-start; }
.cxu-page .ui-field .ui-field-row { flex-direction: column; align-items: flex-start; gap: var(--sp-1); }
.cxu-page .ui-field .ui-field-hint { text-align: left; }
.cxu-page .cxu-muted { margin: 0 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-page .cxu-muted:last-child { margin-bottom: 0; }
.cxu-page .cxu-agent-intro, .cxu-page .cxu-team-intro { margin: calc(-1 * var(--sp-3)) 0 var(--sp-5); max-width: var(--measure); }
.cxu-page a.cxu-link { color: var(--text); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxu-page a.cxu-link:hover { text-decoration-color: var(--text-muted); }
.cxu-page .cxu-mono { font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxu-page .cxk-table-wrap { container-type: inline-size; }
.cxu-page .cxu-key-cell { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-2); min-width: 0; }
.cxu-page .cxk-table .cxu-mono, .cxu-page .cxu-key-name { min-width: 0; overflow-wrap: break-word; }
.cxu-page .cxu-key-client { flex: none; padding: 1px var(--sp-2); border: 1px solid var(--line); border-radius: var(--r-xs); background: var(--raised); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); white-space: nowrap; }
.cxu-page .cxu-nowrap { white-space: nowrap; }
.cxu-page .cxu-key-origin { flex: 1 1 100%; min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-sans); overflow-wrap: anywhere; }

.cxu-agent-code { margin: 0 0 var(--sp-3); }
.cxu-agent-code .ui-code-scroll.cxu-agent-line { overflow-x: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.cxu-agent-setup-title { margin: 0 0 var(--sp-1); color: var(--text); font: 600 13px / 1.4 var(--font-mono); }
.cxu-page .cxu-agent-new-title { margin: 0 0 var(--sp-3); color: var(--text); font: 640 16px / 1.3 var(--font-sans); letter-spacing: -.01em; }
.cxu-agent-setup .ui-form, .cxu-agent-new .ui-form { max-width: 520px; margin-bottom: var(--sp-4); }
.cxu-agent-setup .ui-form { margin-top: var(--sp-3); }
.cxu-agent-prompt { min-width: 0; }
.cxu-agent-prompt .ui-code { margin-bottom: var(--sp-2); }
.cxu-agent-prompt .ui-code-scroll { max-height: 320px; }
.cxu-agent-prompt .cxu-prose .ui-code-scroll { white-space: pre-wrap; overflow-wrap: anywhere; }
.cxu-agent-keys { min-width: 0; }
.cxu-agent-keys .load-error, .cxu-agent-keys .skel { margin: 0; }
.cxu-agent-new { margin-top: var(--sp-5); padding-top: var(--sp-4); border-top: 1px solid var(--line); }
.cxu-agent-new + .cxk-disclosure { margin-top: var(--sp-3); }
.cxu-agent-once-slot:not(:empty) { margin-top: var(--sp-4); }
.cxu-agent-once { box-sizing: border-box; min-width: 0; padding: var(--sp-3) var(--sp-4); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--raised); }
.cxu-agent-once-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-3); }
.cxu-agent-once-key { min-width: 0; color: var(--text); font: 12.5px / 1.6 var(--font-mono); overflow-wrap: anywhere; }
.cxu-agent-once-note { margin: var(--sp-2) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxu-kind { display: flex; flex-direction: column; gap: var(--sp-1); }
.cxu-kind-label { color: var(--text); font: 600 12px / 1.4 var(--font-mono); letter-spacing: var(--ls-ui); }
.cxu-kind .cxu-key-kind-hint { margin: 0; font-size: 13px; }
.cxu-select { box-sizing: border-box; width: 100%; max-width: 320px; min-height: var(--h-input); padding: 0 30px 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background-color: var(--surface); color: var(--text); font: var(--fs-input) / 1.4 var(--font-sans); cursor: pointer; }
.cxu-select:hover { border-color: var(--text-muted); }
.cxu-select:focus { border-color: var(--text); }

.cxu-agent-operator { min-width: 0; }
.cxu-agent-operator .cxu-muted { margin-bottom: var(--sp-3); }
.cxu-origins-add { margin-top: var(--sp-4); }
.cxu-origins-add .ui-form { max-width: 520px; }

.cxu-team-body { min-width: 0; }
.cxu-team .ui-meter { margin-bottom: var(--sp-3); }
.cxu-team .cxu-muted + .cxk-table-wrap, .cxu-team .ui-meter + .cxk-table-wrap { margin-top: var(--sp-3); }
.cxu-team-invites { display: block; margin: var(--sp-4) 0 0; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxu-team-invite { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-3); padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--line); color: var(--text); font: 14px / 1.4 var(--font-sans); }
.cxu-team-invite:last-child { border-bottom: 0; }
.cxu-team-invite-text { min-width: 0; overflow-wrap: anywhere; }
.cxu-team-invite-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
.cxu-team-plans, .cxu-team-leave-action { margin-top: var(--sp-3); }
.cxu-team .ui-form { max-width: 520px; }

@container (min-width: 600px) {
  .cxu-agent-keys .cxk-table td:not([data-col="name"]), .cxu-team .cxk-table td[data-col="action"] { white-space: nowrap; }
}
@container (max-width: 599px) {
  .cxu-page .cxk-table thead { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); }
  .cxu-page .cxk-table tr, .cxu-page .cxk-table td, .cxu-page .cxk-table tbody, .cxu-page .cxk-table { display: block; width: 100%; box-sizing: border-box; }
  .cxu-page .cxk-table tr { padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--line); }
  .cxu-page .cxk-table tbody tr:last-child { border-bottom: 0; }
  .cxu-page .cxk-table td { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-1) 0; border-bottom: 0; text-align: right; overflow-wrap: break-word; white-space: normal; }
  .cxu-page .cxk-table td::before { content: attr(data-label); flex: none; color: var(--text-muted); font: 12px / 1.3 var(--font-mono); letter-spacing: var(--ls-ui); text-align: left; text-transform: lowercase; }
  .cxu-page .cxk-table td:empty { display: none; }
  .cxu-page .cxk-table td:not([data-label])::before, .cxu-page .cxk-table td[data-label=""]::before { content: none; }
  .cxu-page .cxk-table .cxk-table-empty { text-align: left; }
  .cxu-page .cxk-table td[data-col="name"], .cxu-page .cxk-table td[data-col="email"] { min-width: 0; }
  .cxu-page .cxk-table .cxu-key-cell { justify-content: flex-end; }
}
@media (max-width: 640px) {
  .cxu-select { font-size: 16px; }
  .cxu-select { max-width: none; }
  .cxu-team-invite { padding: var(--sp-3); }
  .cxu-page .ui-form > .ui-btn { align-self: stretch; }
}
@media (pointer: coarse) {
  .cxu-select { min-height: var(--h-touch); }
}
`;
