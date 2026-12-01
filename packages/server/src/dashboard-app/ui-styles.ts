export const uiStyles = `
.ui-btn { display: inline-flex; align-items: center; justify-content: center; gap: 10px; box-sizing: border-box; min-height: var(--h-control); padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-sm); background: transparent; color: var(--text); font-family: var(--font-mono); font-size: var(--fs-ui); font-weight: var(--fw-ui); line-height: var(--lh-ui); letter-spacing: var(--ls-ui); text-decoration: none; white-space: nowrap; cursor: pointer; transition: background var(--dur-1) var(--ease), border-color var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.ui-btn:active { transform: translateY(1px); }
.ui-btn-label { display: inline-block; }
.ui-btn-label[data-sizer]::after { content: attr(data-sizer); display: block; height: 0; overflow: hidden; visibility: hidden; }
.ui-btn .hint { padding-left: 10px; border-left: 1px solid var(--line); font-weight: 400; color: var(--text-muted); }
.ui-btn-dense { min-height: var(--h-control-sm); }
.ui-btn-large { min-height: var(--h-auth); font-size: 13.5px; }

.ui-btn-primary { background: var(--primary); border-color: var(--primary); color: var(--primary-ink); }
.ui-btn-primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.ui-btn-primary .hint { color: var(--primary-hint); border-left-color: color-mix(in srgb, var(--primary-hint) 40%, transparent); }

.ui-btn-secondary { background: var(--surface); border-color: var(--field-line); color: var(--text); }
.ui-btn-secondary:hover { border-color: var(--text); }

.ui-btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
.ui-btn-ghost:hover { color: var(--text); }

.ui-btn-danger { background: var(--surface); border-color: var(--danger); color: var(--danger); }
.ui-btn-danger:hover { background: var(--danger-soft); }
.ui-btn-danger .hint { color: var(--danger); border-left-color: var(--danger-line); }

.ui-btn-danger-solid { background: var(--danger); border-color: var(--danger); color: var(--danger-ink); }
.ui-btn-danger-solid:hover { filter: brightness(.92); }

.ui-btn-link { min-height: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--text); font: inherit; letter-spacing: normal; text-decoration: underline; text-decoration-thickness: 1px; text-decoration-color: var(--line-strong); text-underline-offset: 4px; }
.ui-btn-link:hover { text-decoration-color: var(--text); }

.ui-btn-ink-primary { background: var(--ink-paper); border-color: var(--ink-paper); color: var(--ink); }
.ui-btn-ink-primary:hover { background: var(--ink-text); border-color: var(--ink-text); }
.ui-btn-ink-primary .hint { color: color-mix(in srgb, var(--ink) 62%, transparent); border-left-color: color-mix(in srgb, var(--ink) 25%, transparent); }
.ui-btn-ink-secondary { background: transparent; border-color: var(--ink-line); color: var(--ink-text); }
.ui-btn-ink-secondary:hover { border-color: var(--ink-muted); }
.ui-btn-ink-secondary .hint { color: var(--ink-muted); border-left-color: var(--ink-line); }
.ui-btn-ink-primary:focus-visible, .ui-btn-ink-secondary:focus-visible { outline-color: var(--ink-focus); }

.ui-btn.ui-btn[aria-pressed="true"] { background: var(--sel); border-color: var(--text); color: var(--text); }
.ui-btn[aria-busy="true"] { cursor: progress; }
.ui-btn[aria-busy="true"] .hint { display: none; }
.ui-btn[aria-disabled="true"], .ui-btn[aria-disabled="true"]:hover, .ui-btn:disabled { background: var(--raised); border-color: var(--line); color: var(--text-faint); cursor: not-allowed; transform: none; }
.ui-btn-ghost[aria-disabled="true"], .ui-btn-ghost[aria-disabled="true"]:hover, .ui-btn-link[aria-disabled="true"], .ui-btn-link[aria-disabled="true"]:hover { background: transparent; border-color: transparent; }
.ui-btn[aria-disabled="true"] .hint { display: none; }

.ui-dots { display: inline-block; margin-left: -6px; }
.ui-dots-step { display: none; }
.ui-dots-step i { font-style: normal; }
@media (prefers-reduced-motion: no-preference) {
  :host(:not([data-motion="reduced"])) .ui-dots-static { display: none; }
  :host(:not([data-motion="reduced"])) .ui-dots-step { display: inline; }
  :host(:not([data-motion="reduced"])) .ui-dots-step i:nth-child(2) { animation: ui-dot-second calc(var(--dur-caret) * 1.2) steps(1, end) infinite; }
  :host(:not([data-motion="reduced"])) .ui-dots-step i:nth-child(3) { animation: ui-dot-third calc(var(--dur-caret) * 1.2) steps(1, end) infinite; }
}
@keyframes ui-dot-second { 0% { opacity: 0; } 33% { opacity: 1; } 100% { opacity: 1; } }
@keyframes ui-dot-third { 0% { opacity: 0; } 66% { opacity: 1; } 100% { opacity: 1; } }

.ui-copy { position: relative; display: inline-flex; }

@media (pointer: coarse) {
  .ui-btn { min-height: var(--h-touch); }
  .ui-btn-link { min-height: 0; }
  .ui-btn .hint { display: none; }
}
@media (max-width: 899px) {
  .ui-btn .hint { display: none; }
}

.ui-form { display: flex; flex-direction: column; gap: var(--sp-4); }
.ui-form .form-alert { margin: 0; font-family: var(--font-sans); font-size: var(--fs-small); line-height: var(--lh-small); color: var(--danger); }
.ui-form .form-alert:empty, .ui-form .form-status:empty { display: none; }
.ui-form .form-status { margin: 0; font-family: var(--font-sans); font-size: var(--fs-small); line-height: var(--lh-small); color: var(--text-muted); }

.ui-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ui-field .ui-field-row { display: flex; align-items: baseline; justify-content: space-between; gap: var(--sp-3); }
.ui-field .ui-field-label { font-family: var(--font-mono); font-size: var(--fs-ui); font-weight: var(--fw-ui); line-height: var(--lh-ui); color: var(--text); }
.ui-field .ui-field-hint { font-family: var(--font-mono); font-size: var(--fs-meta); font-weight: 400; line-height: var(--lh-meta); color: var(--text-muted); text-align: right; }
.ui-field .ui-field-control { position: relative; display: flex; align-items: center; }
.ui-field .ui-field-input { box-sizing: border-box; width: 100%; min-height: var(--h-input); padding: 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font-family: var(--font-sans); font-size: var(--fs-input); line-height: 1.4; transition: border-color var(--dur-1) var(--ease); }
.ui-field .ui-field-input::placeholder { font-family: var(--font-mono); color: var(--text-faint); opacity: 1; }
.ui-field .ui-field-input:hover { border-color: var(--text-muted); }
.ui-field .ui-field-input:focus { border-color: var(--text); }
.ui-field .ui-field-input[aria-invalid="true"] { border-color: var(--danger); }
.ui-field .ui-field-input:disabled { background: var(--raised); border-color: var(--line); color: var(--text-muted); }
.ui-field-auth .ui-field-input { min-height: var(--h-auth); }
.ui-field-readonly .ui-field-input { padding-right: 92px; background: var(--raised); font-family: var(--font-mono); font-size: var(--fs-meta); }
.ui-field-readonly .ui-field-input:hover, .ui-field-readonly .ui-field-input:focus { border-color: var(--field-line); }
.ui-field-readonly .ui-copy { position: absolute; top: 50%; right: 5px; transform: translateY(-50%); }
.ui-field .ui-field-toggle { position: absolute; top: 1px; right: 1px; bottom: 1px; padding: 0 12px; border: 0; border-radius: 0 var(--r-sm) var(--r-sm) 0; background: transparent; color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-ui); line-height: var(--lh-ui); cursor: pointer; }
.ui-field .ui-field-toggle:hover { color: var(--text); }
.ui-field .ui-field-toggle[aria-pressed="true"] { color: var(--text); }
.ui-field-control:has(.ui-field-toggle) .ui-field-input { padding-right: 64px; }
.ui-field .field-error { display: flex; align-items: flex-start; gap: 6px; margin: 0; font-family: var(--font-sans); font-size: var(--fs-small); line-height: var(--lh-small); color: var(--danger); }
.ui-field .field-error:empty { display: none; }
.ui-field .field-error .ui-icon { flex: none; margin-top: 2px; }
@media (pointer: coarse) {
  .ui-field .ui-field-toggle { min-width: var(--h-touch); }
}

.ui-tabs { display: flex; align-items: stretch; gap: var(--sp-5); max-width: 100%; overflow-x: auto; scrollbar-width: thin; border-bottom: 1px solid var(--line); }
.ui-tabs-bar { border-bottom: 0; }
.ui-tabs .ui-tab { display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box; min-height: var(--h-touch); margin-bottom: -1px; padding: 0 2px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-tab); font-weight: var(--fw-tab); line-height: var(--lh-tab); text-decoration: none; white-space: nowrap; cursor: pointer; transition: color var(--dur-1) var(--ease), border-color var(--dur-1) var(--ease); }
.ui-tabs-bar .ui-tab { min-height: var(--h-topbar); }
.ui-tabs .ui-tab:hover { color: var(--text-soft); }
.ui-tabs .ui-tab:focus-visible { outline-offset: -2px; }
.ui-tabs .ui-tab[aria-current="page"], .ui-tabs .ui-tab[aria-selected="true"] { border-bottom-color: var(--text); color: var(--text); font-weight: var(--fw-tab-on); }
.ui-tab-count { font-weight: 400; color: var(--text-faint); }

.ui-segmented { display: inline-flex; max-width: 100%; overflow-x: auto; align-items: stretch; gap: 2px; box-sizing: border-box; min-height: var(--h-segmented); padding: 2px; border: 1px solid var(--line); border-radius: 5px; background: var(--raised); }
.ui-segmented .ui-seg { display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-xs); background: transparent; color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-ui); font-weight: 400; line-height: var(--lh-ui); white-space: nowrap; cursor: pointer; transition: color var(--dur-1) var(--ease), background var(--dur-1) var(--ease); }
.ui-segmented .ui-seg:hover { color: var(--text); }
.ui-segmented .ui-seg[aria-pressed="true"] { border-color: var(--field-line); background: var(--surface); color: var(--text); font-weight: 600; }
.ui-segmented .ui-seg[aria-disabled="true"] { color: var(--text-faint); cursor: not-allowed; }
.ui-segmented .ui-seg[aria-disabled="true"]:hover { color: var(--text-faint); }
.ui-seg .ui-tab-count { font-weight: 400; }

.tag { font-family: var(--font-mono); font-size: var(--fs-meta); line-height: var(--lh-meta); color: var(--text); }

.ui-sev { display: inline-flex; align-items: center; gap: 7px; font-family: var(--font-mono); font-size: var(--fs-meta); font-weight: 600; line-height: var(--lh-meta); }
.ui-sev-bars { flex: none; }
.ui-sev-critical { color: var(--sev-critical); }
.ui-sev-high { color: var(--sev-high); }
.ui-sev-medium { color: var(--sev-medium); }
.ui-sev-low { color: var(--sev-low); font-weight: 400; }

.ui-rail { position: relative; --rail-color: transparent; }
.ui-rail::before { content: ""; position: absolute; left: 0; top: 0; bottom: -1px; width: var(--rail); background: var(--rail-color); }
.ui-rail-critical { --rail-color: var(--sev-critical); }
.ui-rail-high { --rail-color: var(--sev-high); }
.ui-rail-medium { --rail-color: var(--sev-medium); }

.ui-rank { display: inline-block; min-width: 3ch; font-family: var(--font-mono); font-size: var(--fs-meta); font-weight: 600; line-height: var(--lh-meta); color: var(--text-faint); }
.ui-rank-selected { color: var(--text); }

.ui-count { display: inline-flex; flex-direction: column; align-items: flex-end; text-align: right; font-family: var(--font-mono); }
.ui-count-num { font-size: 20px; font-weight: 700; line-height: 1.2; color: var(--text); }
.ui-count-word { font-size: var(--fs-meta); line-height: var(--lh-meta); color: var(--text-muted); }
.ui-count-new { font-size: var(--fs-meta); line-height: var(--lh-meta); color: var(--text); }

.agent-chip { display: inline-flex; flex-direction: column; gap: 2px; font-family: var(--font-mono); font-size: var(--fs-meta); line-height: var(--lh-meta); color: var(--text-faint); text-decoration: none; }
.agent-chip .agent-line { display: inline-flex; align-items: baseline; gap: 6px; }
.agent-chip .agent-glyph { flex: none; }
.agent-chip .agent-dot { flex: none; color: var(--signal-dot); }
.agent-chip-proposed, .agent-chip-shipped { color: var(--signal-text); }
.agent-chip-proposed .agent-line:first-child, .agent-chip-shipped .agent-line:first-child { font-weight: 600; }
.agent-chip .agent-sub { font-weight: 400; }
.agent-chip-proposed .agent-failed { color: var(--danger); }
.agent-chip-resolved, .agent-chip-dismissed, .agent-chip-raised { color: var(--text-muted); }
.agent-chip-raised { text-decoration: underline; text-decoration-thickness: 1px; text-decoration-color: var(--line-strong); text-underline-offset: 3px; }

.agent-connection { display: inline-flex; align-items: baseline; gap: 6px; font-family: var(--font-mono); font-size: var(--fs-meta); line-height: var(--lh-meta); color: var(--text-muted); text-decoration: none; }
.agent-connection .agent-dot { flex: none; }
.agent-connection-active { color: var(--signal-text); font-weight: 600; }
.agent-connection-active .agent-dot { color: var(--signal-dot); }
.agent-connection .agent-connect-link { color: var(--text); text-decoration: underline; text-decoration-thickness: 1px; text-decoration-color: var(--line-strong); text-underline-offset: 3px; }

.ui-kbd { display: inline-block; padding: 3px 5px 2px; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: var(--r-xs); background: var(--surface); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-kbd); font-weight: var(--fw-kbd); line-height: 1; }

.ui-code { display: flex; align-items: flex-start; gap: 6px; box-sizing: border-box; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.ui-code .ui-code-scroll { flex: 1 1 auto; min-width: 0; margin: 0; padding: 12px 0 12px 14px; overflow: auto; border-radius: var(--r-sm); color: var(--text); font-family: var(--font-mono); font-size: 12.5px; line-height: 1.6; white-space: pre; }
.ui-code .ui-code-scroll code { font: inherit; }
.ui-code > .ui-copy { flex: none; margin: 6px 6px 0 0; }
@media (max-width: 640px), (pointer: coarse) {
  .ui-code { flex-direction: column; align-items: stretch; gap: 0; }
  .ui-code .ui-code-scroll { padding-right: 14px; }
  .ui-code > .ui-copy { align-self: flex-end; margin: 0 6px 6px 0; }
}

.ui-notice { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border: 1px solid var(--field-line); border-left: 3px solid var(--text); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font-family: var(--font-sans); font-size: var(--fs-body); line-height: 1.5; }
.ui-notice .ui-notice-icon { display: inline-flex; flex: none; margin-top: 2px; }
.ui-notice .ui-notice-text { flex: 1; margin: 0; }
.ui-notice .ui-notice-action { flex: none; margin-left: auto; }

.ui-meter { display: flex; flex-direction: column; gap: 6px; }
.ui-meter .ui-meter-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--sp-3); font-family: var(--font-mono); font-size: var(--fs-meta); line-height: var(--lh-meta); }
.ui-meter .ui-meter-label { color: var(--text); }
.ui-meter .ui-meter-value { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.ui-meter .ui-meter-track { height: 6px; overflow: hidden; border-radius: var(--r-pill); background: var(--line); }
.ui-meter .ui-meter-fill { display: block; width: var(--meter-fill, 0%); height: 100%; border-radius: var(--r-pill); background: var(--text); }
.ui-meter .ui-meter-foot { margin: 0; font-family: var(--font-mono); font-size: var(--fs-meta); line-height: var(--lh-meta); color: var(--text-muted); }
.ui-meter[data-full="true"] .ui-meter-fill { background: var(--danger); }
.ui-meter[data-full="true"] .ui-meter-value { color: var(--danger); }
.ui-meter-compact { display: inline-flex; vertical-align: middle; }
.ui-meter-compact .ui-meter-track { width: 64px; height: 5px; }

.ui-eyebrow { margin: 0; font-family: var(--font-mono); font-size: var(--fs-eyebrow); font-weight: var(--fw-eyebrow); line-height: var(--lh-eyebrow); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; color: var(--text-muted); }

.ui-empty { box-sizing: border-box; max-width: 560px; padding: var(--sp-7); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); text-align: left; }
.ui-empty .ui-empty-art { position: relative; height: 48px; margin-bottom: var(--sp-4); overflow: hidden; }
.ui-empty .ui-empty-heading { margin: var(--sp-2) 0 0; font-family: var(--font-sans); font-size: var(--fs-h3); font-weight: var(--fw-h3); line-height: var(--lh-h3); letter-spacing: var(--ls-h3); color: var(--text); }
.ui-empty .ui-empty-body { margin: var(--sp-2) 0 0; font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); color: var(--text-muted); }
.ui-empty .ui-empty-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4); margin-top: var(--sp-5); }

.wordmark { font-family: var(--font-sans); font-feature-settings: var(--font-features-sans); font-weight: 760; line-height: 1; letter-spacing: -0.05em; white-space: nowrap; color: var(--text); }
.wordmark-17 { font-size: 17px; }
.wordmark-22 { font-size: 22px; }
.wordmark-26 { font-size: 26px; }
.wordmark .wordmark-dot { color: var(--signal-text); }
.wordmark-on-ink { color: var(--ink-paper); }
.wordmark-on-ink .wordmark-dot { color: var(--ink-signal); }

.ui-page-header { display: flex; flex-direction: column; gap: var(--sp-2); margin-bottom: var(--sp-6); }
.ui-page-header > .ui-tabs, .ui-page-header > nav { margin-bottom: var(--sp-4); }
.ui-page-title-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-2) var(--sp-4); }
.ui-page-title { margin: 0; font-family: var(--font-mono); font-size: var(--fs-title); font-weight: var(--fw-title); line-height: var(--lh-title); letter-spacing: var(--ls-title); color: var(--text); }
.ui-page-title .ui-prompt { margin-right: .5ch; font-weight: 400; color: var(--text-faint); }
.ui-page-scope { margin-left: auto; }
.ui-page-description { max-width: var(--measure); margin: 0; font-family: var(--font-sans); font-size: var(--fs-body); line-height: 1.5; color: var(--text-muted); }
.ui-page-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin-top: var(--sp-2); }

.ui-section { display: flex; flex-direction: column; gap: var(--sp-6); }
.ui-section + .ui-section { margin-top: var(--sp-7); }
.ui-section .ui-section-head { display: flex; flex-direction: column; gap: var(--sp-2); }
.ui-section .ui-section-heading { margin: 0; font-family: var(--font-sans); font-size: var(--fs-h3); font-weight: var(--fw-h3); line-height: var(--lh-h3); letter-spacing: var(--ls-h3); color: var(--text); }
`;
