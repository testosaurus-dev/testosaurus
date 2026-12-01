import{b as C}from"./chunk-MR2SPORM.js";var R=class extends Error{},z=class extends Error{constructor(r,o,i,l){super(i);C(this,"status",r);C(this,"code",o);C(this,"body",l)}},se="Only the workspace owner can change this.",de="owner_only",ce="owner role required";function ue(e,t){let r=new URL(e,location.origin);if(t)for(let[o,i]of Object.entries(t))i&&r.searchParams.set(o,i);return r.toString()}async function pe(e){let t=null;try{t=await e.json()}catch{t=null}let r=typeof t?.error=="string"?t.error:typeof t?.message=="string"?t.message:`http ${e.status}`;return e.status===403&&r===ce?new z(403,de,se,t):new z(e.status,typeof t?.code=="string"?t.code:null,r,t)}async function Le(e,t,r){let o=await fetch(ue(e,t),{credentials:"same-origin",...r});if(o.status===401)throw new R;if(!o.ok)throw await pe(o);return await o.json()}var m=document.getElementById("root").attachShadow({mode:"open"}),N=0;function Pe(){return N+=1,N}function Re(){return N}var U=()=>{};function Ne(e){U(e)}function Oe(e){U=e}var I=null;function Ie(){return I}function _e(e){if(I=e,e)try{localStorage.setItem("testosaurus.activeProject",e)}catch{console.error("Failed to read localStorage")}else try{localStorage.removeItem("testosaurus.activeProject")}catch{console.error("Failed to read localStorage")}}function He(e){let t=I;if(t&&e.some(o=>o.id===t))return t;let r=[...e].sort((o,i)=>o.created_at<i.created_at?1:-1)[0];return r?r.id:null}var L=[];function je(){return L}function $e(e){L=e}function Be(e){L=[...L,e]}var O=null;function De(e){O=e}function Fe(e){O?O(e):e()}var M=null;function Ve(){return M}function Ye(e){M=e}function Ke(){let e=M;return M=null,e}var A=null;function We(){return A}function Ge(e){A=e}function Ue(){let e=A;return A=null,e}var _="testosaurus_invite_token";function qe(){try{return sessionStorage.getItem(_)}catch{return null}}function Ze(e){try{sessionStorage.setItem(_,e)}catch{}}function Xe(){try{sessionStorage.removeItem(_)}catch{}}var fe="type the name to confirm",me="esc",ge='button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',ve='input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])',he=new Set(["cx-toasts","announcer","cx-toast-status","cx-toast-alert"]),q=0;function a(e,t={},r=[]){let o=document.createElement(e);for(let[i,l]of Object.entries(t))o.setAttribute(i,l);for(let i of r)o.append(i);return o}function xe(e){return Array.from(e.querySelectorAll(ge)).filter(t=>!t.closest("[hidden]"))}function be(e,t){let r=xe(t);if(r.length===0){e.preventDefault(),t.focus();return}let o=r[0],i=r[r.length-1],l=t.getRootNode().activeElement,y=l!==null&&t.contains(l);if(e.shiftKey){(l===o||!y)&&(e.preventDefault(),i.focus());return}(l===i||!y)&&(e.preventDefault(),o.focus())}function ye(e,t){let r=[];for(let o of Array.from(e.children))o===t||he.has(o.id)||o.hasAttribute("inert")||(o.setAttribute("inert",""),r.push(o));return()=>{for(let o of r)o.removeAttribute("inert")}}function Z(e){let t=e.host??m;q+=1;let r=e.idPrefix??`modal-${q}`,o={title:`${r}-title`,body:`${r}-body`,confirm:`${r}-ok`,cancel:`${r}-cancel`,input:`${r}-name`,error:`${r}-error`,reason:`${r}-reason`},i=t.activeElement,l=e.opener!==void 0?e.opener:i instanceof HTMLElement?i:null,y=e.tone??"neutral",w=e.typeToConfirm,c=w?w.name.trim():null,F=a("button",{type:"button",class:"mdl-close","aria-label":e.labels.close},[a("span",{"aria-hidden":"true"},["\xD7"])]),ie=a("div",{class:"mdl-heading"},[...e.eyebrow?[a("div",{class:"mdl-eyebrow"},[e.eyebrow])]:[],a("h2",{id:o.title,class:"mdl-title"},[e.title])]),ne=a("div",{class:"mdl-header"},[ie,F]),u=c===null?null:a("input",{type:"text",id:o.input,class:"mdl-input",placeholder:c,autocomplete:"off",spellcheck:"false"}),V=u&&c!==null?a("div",{class:"mdl-field"},[a("label",{for:o.input,class:"mdl-field-label"},[w?.label??`Type ${c} to confirm`]),u]):null,k=[];e.art&&k.push(a("div",{class:"mdl-art"},[e.art])),k.push(...e.body),V&&k.push(V);let Y=a("div",{id:o.body,class:"mdl-body"},k),E=a("div",{id:o.error,class:"error mdl-error",role:"alert"}),g=a("span",{id:o.reason,class:"mdl-reason",hidden:""}),S=a("button",{type:"button",id:o.cancel,class:"mdl-btn mdl-btn-secondary","aria-keyshortcuts":"Escape"},[e.labels.cancel,a("span",{class:"mdl-hint","aria-hidden":"true"},[me])]),s=a("button",{type:"button",id:o.confirm,class:`mdl-btn ${y==="danger"?"mdl-btn-danger":"mdl-btn-primary"}`},[e.labels.confirm]),ae=a("div",{class:"mdl-footer modal-actions"},[g,S,s]),K=a("div",{class:`mdl ${e.size==="form"?"mdl-form":"mdl-confirm"}${e.panelClass?` ${e.panelClass}`:""}`},[ne,Y,E,ae]),d=a("div",{...e.overlayId?{id:e.overlayId}:{},class:"mdl-overlay",role:"dialog","aria-modal":"true","aria-labelledby":o.title,"aria-describedby":o.body,tabindex:"-1"},[K]),v=null,p=!1,P=!1,T=()=>{let n=v!==null;n||p?s.setAttribute("aria-disabled","true"):s.removeAttribute("aria-disabled"),p?s.setAttribute("aria-busy","true"):s.removeAttribute("aria-busy"),n&&!p?(s.setAttribute("aria-describedby",o.reason),g.textContent=v,g.hidden=!1):(s.removeAttribute("aria-describedby"),g.textContent="",g.hidden=!0)},W=()=>{u===null||c===null||(v=u.value.trim()===c?null:w?.reason??fe,T())},le=ye(t,d),f=(n="dismiss")=>{P||(P=!0,le(),d.remove(),l?.isConnected&&l.focus(),e.onClose?.(n))},G=async()=>{if(!(v!==null||p||P)){p=!0,E.textContent="",T();try{await e.onConfirm(),f("confirm")}catch(n){E.textContent=n instanceof Error?n.message:e.labels.actionFailed}finally{p=!1,T()}}};return u?.addEventListener("input",W),u?.addEventListener("keydown",n=>{n.key==="Enter"&&(n.preventDefault(),G())}),F.addEventListener("click",()=>f("dismiss")),S.addEventListener("click",()=>f("cancel")),s.addEventListener("click",()=>{G()}),d.addEventListener("click",n=>{n.target===d&&f("dismiss")}),d.addEventListener("keydown",n=>{if(n.key==="Tab"){be(n,d);return}n.key==="Escape"&&(n.preventDefault(),n.stopPropagation(),f("dismiss"))}),W(),t.append(d),(Y.querySelector(ve)??S).focus(),{overlay:d,panel:K,confirmButton:s,cancelButton:S,setError:n=>{E.textContent=n},setBlocked:n=>{v=n,T()},close:()=>f("dismiss")}}var j="testosaurus.appearance";function X(e){try{let t=(e??localStorage).getItem(j);return t==="light"||t==="dark"?t:"system"}catch{return"system"}}function we(e,t){try{(t??localStorage).setItem(j,e)}catch{}}function J(e,t){return e==="system"?t?"dark":"light":e}var H=new WeakMap;function $(e){if(H.has(e))return;let t=window.matchMedia("(prefers-color-scheme: dark)"),r=X(),o=()=>{e.setAttribute("data-theme",J(r,t.matches)),e.setAttribute("data-appearance",r),e.id==="root"&&document.documentElement.setAttribute("data-theme",J(r,t.matches))};H.set(e,i=>{r=i,we(i),o()}),t.addEventListener("change",o),window.addEventListener("storage",i=>{i.key===j&&(r=X(),o())}),o()}function tt(e,t){$(e),H.get(e)(t)}var Q=`
:host { min-height: 100dvh; font-size: 13px; line-height: 1.5; }
button, input, select, textarea { font: inherit; }
button { -webkit-tap-highlight-color: transparent; }
button, a, input, select, textarea, summary { touch-action: manipulation; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
input::placeholder, textarea::placeholder { color: var(--text-faint); opacity: 1; }
h1 { margin: 0 0 20px; font-size: 25px; line-height: 1.25; font-weight: 650; letter-spacing: -.035em; color: var(--text); }
h2 { font-size: 18px; margin: 0 0 16px; line-height: 1.3; font-weight: 630; letter-spacing: -.02em; }
h3 { letter-spacing: -.01em; }
a { color: var(--primary); }
code, pre, kbd, samp { font-family: var(--font-mono); }
@media (max-width: 640px) {
  h1 { font-size: 23px; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; } }
.agent-testo { display: block; flex: none; color: var(--signal-dot); --testo-think-step-ms: 1200ms; }
.agent-testo-lane { position: relative; box-sizing: border-box; width: 100%; height: 48px; --testo-cross-ms: 7000ms; }
.agent-testo-walker { position: absolute; top: 0; left: 0; display: block; width: 48px; height: 48px; }
.agent-testo-walker[data-walk] { animation: agent-testo-cross var(--testo-cross-ms) linear forwards; }
@keyframes agent-testo-cross { from { left: 0; } to { left: calc(100% - 48px); } }
.agent-testo .testo-think { animation: agent-testo-think var(--testo-think-step-ms) steps(1, end) 4; }
@keyframes agent-testo-think { 0% { opacity: 1; } 50% { opacity: 0; } 100% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .agent-testo-walker { left: calc(50% - 24px); }
  .agent-testo-walker[data-walk] { animation: none; }
  .agent-testo .testo-think { animation: none; }
}
:host([data-motion="reduced"]) .agent-testo-walker { left: calc(50% - 24px); }
:host([data-motion="reduced"]) .agent-testo-walker[data-walk] { animation: none; }
:host([data-motion="reduced"]) .agent-testo .testo-think { animation: none; }
`;var ee=`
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
`;var te=`
.skel { display: flex; flex-direction: column; width: 100%; }
.skel-block {
  display: block;
  flex: none;
  background: var(--raised);
  border-radius: var(--r-xs);
  animation: skel-pulse calc(var(--dur-caret) * 1.2) var(--ease) infinite alternate;
}
.skel.skel-still .skel-block { animation: none; opacity: 1; }
@keyframes skel-pulse {
  from { opacity: .6; }
  to { opacity: 1; }
}
.skel-row {
  display: grid;
  grid-template-columns: 36px 28px minmax(0, 1fr) 32px;
  align-items: center;
  gap: var(--sp-4);
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--line);
}
.skel-rank { width: 36px; height: 12px; }
.skel-meter { width: 24px; height: 12px; }
.skel-lines { display: flex; flex-direction: column; gap: var(--sp-2); min-width: 0; }
.skel-line { height: 14px; }
.skel-count { width: 28px; height: 12px; justify-self: end; }
.skel-pane { display: flex; flex-direction: column; gap: var(--sp-3); padding: var(--sp-6); }
.skel-heading { height: 28px; }
.skel-meta { height: 12px; margin-bottom: var(--sp-3); }
.skel-settings { gap: var(--sp-5); max-width: 760px; }
.skel-pair { display: flex; flex-direction: column; gap: var(--sp-2); }
.skel-label { width: 120px; height: 12px; }
.skel-field { width: 100%; height: var(--h-input); border-radius: var(--r-sm); }
@media (max-width: 640px) {
  .skel-row { grid-template-columns: 28px minmax(0, 1fr) 28px; gap: var(--sp-3); padding: var(--sp-3) var(--gutter); }
  .skel-meter { display: none; }
  .skel-rank { width: 28px; }
  .skel-pane { padding: var(--gutter); }
}
@media (prefers-reduced-motion: reduce) {
  .skel-block { animation: none; opacity: 1; }
}
:host([data-motion="reduced"]) .skel-block { animation: none; opacity: 1; }
.load-error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sp-2);
  max-width: 560px;
  padding: var(--sp-6);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
}
.load-error p { margin: 0; }
.load-error-title {
  font-family: var(--font-sans);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--text);
}
.load-error-mark { font-family: var(--font-mono); color: var(--danger); }
.load-error-detail {
  font-family: var(--font-sans);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--text-muted);
}
.load-error-retry {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: var(--h-control);
  margin-top: var(--sp-2);
  padding: 0 var(--sp-3);
  border: 1px solid var(--field-line);
  border-radius: var(--r-sm);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--fs-ui);
  line-height: var(--lh-ui);
  font-weight: var(--fw-ui);
  letter-spacing: var(--ls-ui);
  cursor: pointer;
  transition: border-color var(--dur-1) var(--ease);
}
.load-error-retry:hover { border-color: var(--text); }
.load-error-retry:active { transform: translateY(1px); }
.load-error-retry[aria-disabled="true"] { border-color: var(--line); color: var(--text-faint); cursor: progress; }
.load-error-hint {
  padding-left: var(--sp-2);
  border-left: 1px solid var(--line);
  font-size: var(--fs-kbd);
  line-height: 1;
  font-weight: 400;
  color: var(--text-muted);
}
@media (max-width: 899px) {
  .load-error-hint { display: none; }
}
@media (pointer: coarse) {
  .load-error-hint { display: none; }
}
@media (max-width: 640px) {
  .load-error { max-width: none; padding: var(--sp-4) var(--gutter); }
}
`;var ke="/dashboard/base.css",h=null,B=null;async function Ee(){try{let e=await fetch(ke);if(!e.ok)throw new Error(`HTTP ${e.status}`);let t=new CSSStyleSheet;return t.replaceSync([await e.text(),Q,ee,te].join(`
`)),t}catch(e){return console.error("Failed to load base styles:",e),null}}async function re(e){$(e.host),h||(B??(B=Ee()),h=await B,B=null),h&&(e.adoptedStyleSheets.includes(h)||(e.adoptedStyleSheets=[...e.adoptedStyleSheets,h]))}function mt(e,t={}){return new Date(e).toLocaleDateString(void 0,{month:"short",day:"numeric",...t.short?{}:{year:"numeric"},...t.utc?{timeZone:"UTC"}:{}})}function gt(e){let t=new Date(e);return(t.getFullYear()===new Date().getFullYear()?t.toLocaleDateString(void 0,{month:"short",day:"numeric"}):t.toLocaleDateString(void 0,{month:"short",day:"numeric",year:"numeric"}))+", "+t.toLocaleTimeString(void 0,{hour:"numeric",minute:"2-digit"})}function vt(e){let[t,r]=typeof e=="string"?e.split("-").map(Number):[e.getUTCFullYear(),e.getUTCMonth()+1];return new Date(Date.UTC(t,r-1,1)).toLocaleDateString(void 0,{month:"long",year:"numeric",timeZone:"UTC"})}var x=1e6;function ht(e){return!Number.isFinite(e)||e<=0?"\u20AC0":e%x===0?`\u20AC${e/x}`:e%1e4===0?`\u20AC${(e/x).toFixed(2)}`:`\u20AC${(e/x).toFixed(6).replace(/0+$/,"").replace(/\.$/,"")}`}function xt(e){return Number.isFinite(e)?e<0?`\u2212\u20AC${(Math.ceil(Math.abs(e)/1e4)/100).toFixed(2)}`:`\u20AC${(e/x).toFixed(2)}`:"\u20AC0.00"}function Se(e,t,r){if(t==="text"){e.textContent=String(r);return}if(t==="class"){e.className=String(r);return}if(t==="style"){e.setAttribute("style",String(r));return}if(t.startsWith("data-")||t.startsWith("aria-")){e.setAttribute(t,String(r));return}e[t]=r}function b(e,t={},r=[]){let o=document.createElement(e);for(let[i,l]of Object.entries(t))Se(o,i,l);for(let i of r)o.appendChild(i);return o}function bt(e,t,r){e&&(e.textContent=t,e.className=`${r==="pending"?"muted":r} status-line`)}var oe=2e3;function Te(){let e=m.getElementById("announcer");return e||(e=b("div",{id:"announcer",class:"sr-only",role:"status","aria-live":"polite"}),m.append(e)),e}function Ce(e){let t=Te();t.textContent=e,window.setTimeout(()=>{t.textContent===e&&(t.textContent="")},oe*2)}var D=new WeakMap;function yt(e){window.clearTimeout(D.get(e));let t=e.dataset.copyLabel??e.textContent??"";if(e.dataset.copyLabel=t,!e.style.minWidth){let r=e.offsetWidth;r>0&&(e.style.minWidth=`${r}px`)}e.textContent="Copied",e.getAttribute("role")!=="status"&&Ce("Copied to clipboard"),D.set(e,window.setTimeout(()=>{e.textContent==="Copied"&&(e.textContent=t),delete e.dataset.copyLabel,e.style.minWidth="",D.delete(e)},oe))}function wt(e){re(m);let t=e.typedName?.trim()??null;Z({overlayId:"detail",idPrefix:"confirm",panelClass:"card",title:e.title,body:[b("p",{text:e.message}),...e.details?[b("ul",{class:"confirm-details"},e.details.map(r=>b("li",{text:r})))]:[],...e.note?[b("p",{class:"muted",text:e.note})]:[]],labels:{close:"Close",cancel:"Cancel",confirm:e.confirmLabel,actionFailed:"Action failed."},tone:"danger",typeToConfirm:t===null?void 0:{name:t,label:`Type "${t}" to confirm.`},onConfirm:e.onConfirm})}export{R as a,z as b,ue as c,pe as d,Le as e,m as f,Pe as g,Re as h,Ne as i,Oe as j,Ie as k,_e as l,He as m,je as n,$e as o,Be as p,De as q,Fe as r,Ve as s,Ye as t,Ke as u,We as v,Ge as w,Ue as x,qe as y,Ze as z,Xe as A,Z as B,X as C,tt as D,re as E,mt as F,gt as G,vt as H,ht as I,xt as J,b as K,bt as L,Te as M,yt as N,wt as O};
