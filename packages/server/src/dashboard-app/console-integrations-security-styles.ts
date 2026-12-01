export const consoleIntegrationsSecurityStyles = `
.cxu-int, .cxu-sec { min-width: 0; }
.cxu-int .ui-form, .cxu-sec .ui-form { flex-direction: row; flex-wrap: wrap; align-items: center; gap: var(--sp-3); }
.cxu-int .ui-form > .ui-field, .cxu-sec .ui-form > .ui-field { flex: 1 1 100%; box-sizing: border-box; min-width: 0; max-width: 420px; }
.cxu-int .ui-form > .form-alert, .cxu-int .ui-form > .form-status, .cxu-sec .ui-form > .form-alert, .cxu-sec .ui-form > .form-status { flex: 1 1 100%; overflow-wrap: anywhere; }
.cxu-int .ui-form > .ui-btn, .cxu-sec .ui-form > .ui-btn { flex: none; }

.cxu-int-intro, .cxu-int-managed { margin: 0 0 var(--sp-4); color: var(--text-soft); font: 14px / 1.5 var(--font-sans); }
.cxu-int-managed { color: var(--text-muted); }
.cxu-int > .ui-notice { margin: 0 0 var(--sp-4); }
.cxu-int-body { min-width: 0; }
.cxu-int-connect { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); margin: 0 0 var(--sp-4); }
.cxu-int-hint { flex: 1 1 240px; min-width: 0; margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); }
.cxu-int-connected { margin: 0 0 var(--sp-3); color: var(--text-muted); font: 13px / 1.4 var(--font-mono); }
.cxu-int-tracker { margin: 0; color: var(--text); font: 13px / 1.6 var(--font-mono); }
.cxu-int-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); margin: 0 0 var(--sp-4); }
.cxu-int-muted, .cxu-sec-muted { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxu-int .cxk-disclosure { margin-bottom: var(--sp-3); }
.cxu-int .cxk-disclosure-body > .cxu-int-hint { margin-bottom: var(--sp-3); }
.cxu-int-granted { margin: 0 0 var(--sp-3); color: var(--text-muted); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-int-scopes { display: grid; gap: var(--sp-3); margin: 0; padding: 0; list-style: none; }
.cxu-int-scope { color: var(--text-soft); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }

.cxu-int-route { min-width: 0; padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxu-int-route:first-child { padding-top: 0; border-top: 0; }
.cxu-int-route:last-child { padding-bottom: 0; }
.cxu-int-route-line { margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-int-app { font-weight: 600; }
.cxu-int-destination { color: var(--text-soft); }
.cxu-int-archived { color: var(--text-muted); }
.cxu-int-editor { display: grid; gap: var(--sp-3); min-width: 0; margin: 0 0 var(--sp-4); }
.cxu-int-public { min-width: 0; }
.cxu-int-public:empty { display: none; }
.cxu-int-public .ui-notice { flex-wrap: wrap; }
.cxu-int-public-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.cxu-int .cxu-int-select { box-sizing: border-box; width: 100%; min-height: var(--h-input); margin: 0; padding: 0 30px 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background-color: var(--surface); color: var(--text); font-family: var(--font-sans); font-size: var(--fs-input); line-height: 1.4; }
.cxu-int .cxu-int-select:hover { border-color: var(--text-muted); }
.cxu-int .cxu-int-select:focus { border-color: var(--text); }
@media (pointer: coarse) {
  .cxu-int .cxu-int-select { min-height: var(--h-touch); }
}
@media (max-width: 640px) {
  .cxu-int .cxu-int-select { font-size: 16px; }
  .cxu-int-public .ui-notice-action { margin-left: 0; }
}

.cxu-sec .cxu-sec-scope-address { display: inline-block; max-width: 32ch; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; white-space: nowrap; text-transform: none; }
.cxu-sec-address { margin: 0 0 var(--sp-4); color: var(--text); font: 14px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxu-sec-devices { min-width: 0; }
.cxu-sec-device-list { margin: 0; padding: 0; list-style: none; }
.cxu-sec-device { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-3); min-width: 0; padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxu-sec-device:first-child { padding-top: 0; border-top: 0; }
.cxu-sec-device:last-child { padding-bottom: 0; }
.cxu-sec-device-name { min-width: 0; color: var(--text); font: 14px / 1.4 var(--font-sans); overflow-wrap: anywhere; }
.cxu-sec-device-note { color: var(--text-muted); font: 13px / 1.4 var(--font-mono); }
.cxu-sec-device .ui-btn { margin-left: auto; }
@media (max-width: 640px) {
  .cxu-sec-device .ui-btn { margin-left: 0; }
}

.cxu-del .mdl-art { border-radius: var(--r-md); }
.cxu-del-tile { display: grid; place-items: center; box-sizing: border-box; width: 96px; height: 96px; overflow: hidden; border-radius: var(--r-md); background: var(--ink); }
.cxu-del-pose { position: relative; max-width: 100%; height: 100%; overflow: hidden; }
.cxu-del-pose img { position: absolute; display: block; max-width: none; height: auto; margin: 0; border: 0; border-radius: 0; }
.cxu-del .mdl-body .cxu-del-note { color: var(--text-soft); }
.cxu-del .mdl-body .cxu-del-blocker { margin: 0 0 var(--sp-3); color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxu-del .cxu-del-forfeit-slot { margin-top: var(--sp-4); }
.cxu-del .ui-field { margin-top: var(--sp-4); }
`;
