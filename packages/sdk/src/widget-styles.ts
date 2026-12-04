export const WIDGET_STYLES = `
:host { all: initial; color-scheme: normal; }
* { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
button, input, textarea { font: inherit; }
button, a, input, textarea { -webkit-tap-highlight-color: transparent; }
button { cursor: pointer; }
button:disabled { cursor: not-allowed; opacity: .5; }
button:focus-visible, a:focus-visible, textarea:focus-visible, input:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--tsto-accent); outline-offset: 3px; }
[hidden], #panel[hidden] { display: none !important; }
#root { position: fixed; z-index: 2147483647; display: flex; flex-direction: column; align-items: flex-end; gap: 12px;
  direction: ltr; unicode-bidi: isolate; letter-spacing: normal; text-transform: none; font-style: normal; font-weight: 400; text-align: left;
  font-size: 14px; line-height: 1.5; color: var(--tsto-panel-fg); color-scheme: dark;
  --tsto-panel-bg: #151a18; --tsto-panel-fg: #f5f6f4; --tsto-panel-border: #343c37; --tsto-panel-shadow: 0 16px 48px #00000038, 0 2px 8px #00000018;
  --tsto-field-bg: #202723; --tsto-field-border: #6b7a71; --tsto-field-border-strong: #7a8980;
  --tsto-muted: #a4b0a8; --tsto-muted-strong: #c4cec7; --tsto-hover-bg: #29332d; --tsto-error: #ffafa7; --tsto-clearance: 146px; }
#root.surface-light { color-scheme: light; --tsto-panel-bg: #ffffff; --tsto-panel-fg: #19251e; --tsto-panel-border: #dbe3dd; --tsto-panel-shadow: 0 16px 48px #1837281c, 0 2px 8px #1837280d;
  --tsto-field-bg: #f5f7f5; --tsto-field-border: #6f8577; --tsto-field-border-strong: #4d6556;
  --tsto-muted: #5c7063; --tsto-muted-strong: #425d4c; --tsto-hover-bg: #edf2ee; --tsto-error: #b52d27; }
#root.br { right: 18px; bottom: env(safe-area-inset-bottom, 0px); }
#root.bl { left: 18px; bottom: env(safe-area-inset-bottom, 0px); align-items: flex-start; }
#root.launcher-dino { min-width: 140px; }
#root.launcher-dino:has(> div:not([hidden])) { padding-bottom: 121px; }
#root.launcher-bubble, #root.launcher-pill { --tsto-clearance: 104px; }
#fab { position: relative; display: block; width: 140px; height: 109px; border: none; background: none; cursor: pointer; padding: 0; overflow: hidden; flex: 0 0 auto; }
#root.launcher-dino #fab { position: fixed; bottom: env(safe-area-inset-bottom, 0px); pointer-events: none; }
#root.launcher-dino #fab-hit { position: absolute; left: 14px; bottom: 0; width: 72px; height: 60px; border-radius: 12px; pointer-events: auto; cursor: pointer; }
#root.launcher-dino #fab:focus-visible { outline: none; }
#root.launcher-dino #fab:focus-visible #fab-hit { outline: 2px solid var(--tsto-accent); outline-offset: 0; }
#fab:focus-visible { outline-offset: -3px; border-radius: 12px; }
#fab-hands, #fab-body { position: absolute; top: 0; left: 0; width: 140px; display: block; pointer-events: none; }
#fab-body { transform: translateY(40%); transition: transform .22s ease; }
#fab:hover #fab-body, #fab:focus-visible #fab-body, #fab.attention #fab-body, #fab.open #fab-body { transform: translateY(0); }
#fab.bubble, #fab.pill { display: inline-flex; align-items: center; justify-content: center; width: 54px; height: 54px; margin-bottom: 18px;
  background: var(--tsto-accent); color: var(--tsto-accent-text); border-radius: 50%; box-shadow: 0 5px 18px #00000024; transition: transform .18s ease, box-shadow .18s ease; }
#fab.pill { width: auto; min-width: 128px; gap: 9px; padding: 0 20px; border-radius: 999px; font-weight: 650; font-size: 14px; }
#fab.bubble:hover, #fab.pill:hover { transform: translateY(-3px); box-shadow: 0 9px 24px #00000030; }
#fab.bubble:focus-visible, #fab.pill:focus-visible { outline-color: var(--tsto-panel-fg); outline-offset: 3px; }
#fab.peek { opacity: .8; transform: scale(.7); transform-origin: bottom right; transition: transform .22s ease, opacity .22s ease; }
#root.bl #fab.peek { transform-origin: bottom left; }
#fab.peek:hover, #fab.peek:focus-visible { opacity: 1; transform: none; }
#panel, #welcome, #consent, #replay-consent { background: var(--tsto-panel-bg); color: var(--tsto-panel-fg); border: 1px solid var(--tsto-panel-border); box-shadow: var(--tsto-panel-shadow); }
#panel { width: 360px; max-width: calc(100vw - 36px); max-height: min(680px, calc(100dvh - var(--tsto-clearance))); overflow: auto;
  overscroll-behavior: contain; border-radius: 18px; padding: 12px 22px 18px; display: flex; flex-direction: column; gap: 16px; height: auto; scrollbar-width: thin; }
#resize-handle { height: 10px; flex: 0 0 10px; margin: -9px -8px -12px; cursor: ns-resize; touch-action: none; display: flex; align-items: center; justify-content: center; }
#resize-handle::after { content: ''; width: 28px; height: 3px; border-radius: 4px; background: var(--tsto-panel-border); }
#header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
#panel-title { font-size: 17px; font-weight: 650; letter-spacing: -.025em; overflow-wrap: anywhere; }
.header-actions { display: flex; gap: 2px; flex: 0 0 auto; }
#header .icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border: 0; background: transparent; color: var(--tsto-muted); border-radius: 9px; padding: 0; }
#header .icon-btn:hover { background: var(--tsto-hover-bg); color: var(--tsto-panel-fg); }
#header #pin.active { color: var(--tsto-accent); background: var(--tsto-hover-bg); }
#panel-form { display: flex; flex: 1; flex-direction: column; gap: 12px; }
.field-label { font-size: 13px; font-weight: 600; color: var(--tsto-muted-strong); }
#raw { width: 100%; flex: 1; min-height: 112px; border: 1px solid var(--tsto-field-border); border-radius: 11px; padding: 12px 13px; resize: none;
  font-size: 14px; line-height: 1.6; background: var(--tsto-field-bg); color: var(--tsto-panel-fg); }
#raw::placeholder { color: var(--tsto-muted); opacity: 1; }
#raw:focus-visible { outline-offset: 1px; }
#tags { display: flex; flex-wrap: wrap; gap: 7px; }
.tag { border: 1px solid var(--tsto-field-border); background: transparent; color: var(--tsto-muted-strong); border-radius: 7px; padding: 6px 10px; min-height: 32px; font-size: 12px; line-height: 18px; }
.tag:hover { background: var(--tsto-hover-bg); }
.tag.active { background: var(--tsto-accent); color: var(--tsto-accent-text); border-color: var(--tsto-accent); }
#root.surface-light :focus-visible { outline-color: var(--tsto-panel-fg); box-shadow: 0 0 0 2px var(--tsto-accent); }
#root.surface-light #raw:focus-visible, #root.surface-light #reporter-email:focus-visible { outline-offset: 3px; }
#root.surface-light.launcher-dino #fab:focus-visible { box-shadow: none; }
#root.surface-light.launcher-dino #fab:focus-visible #fab-hit { outline-color: var(--tsto-panel-fg); box-shadow: 0 0 0 2px var(--tsto-accent); }
#root.surface-light .tag.active { border-color: var(--tsto-panel-fg); }
.context-note { margin: 0; font-size: 11px; line-height: 1.55; color: var(--tsto-muted); }
#consent-screen { display: flex; flex-direction: column; gap: 10px; }
.consent-kicker { font-size: 11px; font-weight: 650; letter-spacing: .08em; text-transform: uppercase; color: var(--tsto-muted); }
.consent-heading { margin: 0; font-size: 20px; line-height: 1.25; letter-spacing: -.035em; font-weight: 650; }
.consent-text { margin: 0 0 5px; font-size: 13px; line-height: 1.65; color: var(--tsto-muted-strong); }
#consent-screen .row { display: flex; gap: 8px; }
#consent-screen .row button { flex: 1; padding-inline: 8px; }
button.primary, button.ghost { min-height: 42px; border-radius: 9px; padding: 10px 15px; font-size: 13px; font-weight: 600; line-height: 20px; transition: background .16s ease; }
button.primary { background: var(--tsto-accent); color: var(--tsto-accent-text); border: 1px solid transparent; }
button.primary:hover { background: color-mix(in srgb, var(--tsto-accent) 88%, var(--tsto-panel-fg)); }
button.ghost { background: transparent; color: var(--tsto-panel-fg); border: 1px solid var(--tsto-field-border); }
button.ghost:hover { background: var(--tsto-hover-bg); border-color: var(--tsto-field-border-strong); }
#consent-inline { display: flex; flex-direction: column; gap: 4px; border-top: 1px solid var(--tsto-panel-border); padding-top: 9px; }
#capture-settings { display: flex; justify-content: space-between; gap: 10px; align-items: center; min-height: 36px; padding: 8px 10px; border: 1px solid var(--tsto-panel-border); border-radius: 8px; background: transparent; color: var(--tsto-muted); text-align: left; font-size: 11px; }
#capture-settings:hover { background: var(--tsto-hover-bg); }
.capture-edit { color: var(--tsto-panel-fg); font-weight: 600; }
.consent-row { display: flex; align-items: flex-start; gap: 9px; padding: 7px 0; font-size: 12px; line-height: 20px; color: var(--tsto-muted-strong); cursor: pointer; }
.consent-row input { accent-color: var(--tsto-accent); width: 16px; height: 16px; margin: 2px 0; flex: 0 0 auto; }
#reporter { display: flex; flex-direction: column; gap: 4px; }
#reporter-details { display: flex; flex-direction: column; gap: 6px; }
#reporter-email { width: 100%; min-height: 36px; border: 1px solid var(--tsto-field-border); border-radius: 8px; padding: 6px 10px; font-size: 14px; background: var(--tsto-field-bg); color: var(--tsto-panel-fg); }
#reporter-email:focus-visible { outline-offset: 1px; }
#reporter-note a { color: var(--tsto-muted-strong); text-decoration: underline; }
#actions { display: flex; justify-content: flex-end; }
#submit { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-width: 104px; }
#status { font-size: 12px; line-height: 1.5; color: var(--tsto-muted-strong); overflow-wrap: anywhere; }
#status:empty { display: none; }
#status.error { color: var(--tsto-error); }
#testo-result { display: none; align-items: center; justify-content: center; }
#testo-result.visible { display: flex; }
#testo-result img { width: 80px; height: 80px; object-fit: contain; }
#branding { display: block; text-align: center; font-size: 10px; line-height: 16px; color: var(--tsto-muted); text-decoration: none; }
#branding:hover { color: var(--tsto-panel-fg); }
#welcome { width: 256px; max-width: calc(100vw - 36px); padding: 15px 16px; border-radius: 14px; font-size: 13px; line-height: 1.6; }
#welcome p { margin: 0; }
#welcome .welcome-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 12px; }
#welcome button.small { min-height: 36px; padding: 7px 10px; font-size: 12px; }
#consent, #replay-consent { width: 360px; max-width: calc(100vw - 36px); padding: 16px 18px; border-radius: 14px; }
#consent p, #replay-consent p { margin: 0 0 12px; font-size: 13px; line-height: 1.55; }
#consent .row, #replay-consent .row { display: flex; gap: 8px; justify-content: flex-end; }
#root.consent-prompts { max-height: calc(100dvh - 12px); overflow-y: auto; }
#root.consent-prompts #panel { max-height: min(480px, calc(100dvh - var(--tsto-clearance) - 210px)); flex-shrink: 0; }
#root.consent-prompts #consent, #root.consent-prompts #replay-consent { flex-shrink: 0; }
#active-consent { position: fixed; inset: 0; z-index: 2147483647; display: flex; align-items: center; justify-content: center; background: #07120ccc; padding: 24px; }
#active-consent .card { width: 420px; max-width: 100%; max-height: calc(100dvh - 48px); overflow: auto; background: var(--tsto-panel-bg); border: 1px solid var(--tsto-panel-border); border-radius: 20px; padding: 30px; box-shadow: var(--tsto-panel-shadow); }
#active-consent h3 { margin: 0 0 14px; font-size: 23px; line-height: 1.2; letter-spacing: -.04em; }
#active-consent p { margin: 0 0 22px; font-size: 14px; line-height: 1.7; color: var(--tsto-muted-strong); }
#active-consent .row { display: flex; gap: 10px; justify-content: flex-end; }
#turnstile-host { position: relative; height: 0; overflow: hidden; }
#turnstile-host.engaged { height: 65px; overflow: visible; }
#turnstile-host iframe { position: absolute; top: 0; left: 0; pointer-events: none; }
#turnstile-host.engaged iframe { pointer-events: auto; }
@keyframes wiggle { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
@keyframes flash { 50% { border-color: var(--tsto-accent); } }
#submit.wiggle, #consent.wiggle, #replay-consent.wiggle { animation: wiggle .3s ease; }
#consent.flash, #replay-consent.flash { animation: flash .6s ease 2; }
@media (max-width: 480px) {
  #root.br { right: 12px; } #root.bl { left: 12px; }
  #root.launcher-dino { min-width: 112px; }
  #root.launcher-dino:has(> div:not([hidden])) { padding-bottom: 100px; }
  #root.launcher-dino #fab { width: 112px; height: 88px; }
  #root.launcher-dino #fab-body, #root.launcher-dino #fab-hands { width: 112px; }
  #root.launcher-dino #fab-hit { left: 11px; width: 64px; height: 52px; }
  #panel, #consent, #replay-consent { width: calc(100vw - 24px); max-width: 360px; }
  #panel { padding-inline: 18px; border-radius: 16px; }
  #header .icon-btn { width: 40px; height: 40px; }
  #raw { font-size: 16px; min-height: 100px; }
  #reporter-email { font-size: 16px; min-height: 40px; }
  .tag { min-height: 36px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
`;
