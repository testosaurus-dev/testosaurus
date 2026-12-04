import{a as Tt,b as ot,c as ha,d as go,e as Bt,f as pn,g as It,h as wr,i as vo}from"./chunk-AI4SFVWZ.js";import{a as dn,b as ba}from"./chunk-5LRNFRLP.js";import{a as mn,b as xn,c as xt,d as Ia,e as gn}from"./chunk-US6O5YUI.js";import{a as La,b as Aa,c as ho}from"./chunk-JC25C3N6.js";import{a as Wr,b as Xi,d as Ji,e as jt,f as ka,g as yr,h as $e,i as ze}from"./chunk-6F2SRANM.js";import{a as ta,b as Vr,c as Yr,d as Oe,e as po,f as qe,g as ra,h as Xr,i as na,j as oa,k as ia,l as aa,m as Jr,n as sa,p as la}from"./chunk-QYA5TKEY.js";import{a as ea,c as so,d as lo,e as co}from"./chunk-7KNUOF3W.js";import{a as kr,b as Ca,c as Ra,e as Ma}from"./chunk-6DFQZYLS.js";import{e as Sa,h as Ea}from"./chunk-ZXWCNZWU.js";import{c as Ta}from"./chunk-IQW23OG7.js";import{a as Qi,g as Zi,h as ca,i as da,l as or,m as sn,n as ln,o as ga,p as cn}from"./chunk-7JJG367B.js";import{a as ct,b as tr,c as fa,d as Ve,e as St,f as Je,g as tt,h as on,i as hr,j as rr,k as an,l as De,m as ma,n as nr,o as xa,p as zt,q as ke}from"./chunk-RN6TYROS.js";import{a as vn,b as Sr,c as hn,d as bn,f as yn,g as Er}from"./chunk-AXSGM7D6.js";import{e as Vi,f as Yi}from"./chunk-SVZNRZ4S.js";import{a as Re,b as lr,c as Ft,d as br,e as ya,f as un,g as fn,h as cr,i as wa}from"./chunk-XBITA7UK.js";import"./chunk-XKARBFKA.js";import{a as ir,b as ar,c as sr,d as nt,e as va,f as Et}from"./chunk-BXVPY2SS.js";import"./chunk-RLE64BWB.js";import{A as We,C as pt,G as Pe,H as rt,c as F,d as Xe,f as Le,g as uo,h as pa,i as fo,j as Be,l as ua,m as mt,n as Ke,o as dt,p as Qr,q as mo,r as Zr,s as xo,t as en,u as tn,v as $t,w as Ce,x as rn,y as nn}from"./chunk-DN27KSXY.js";import{D as Oi,F as Ni,G as _i,H as Di,I as $i,J as zi,K as Bi,L as Fi,f as gi,l as Yt,m as Ie,n as at,o as hi,p as bi,q as yi,r as wi,s as ft,t as to,u as ki,v as Xt,w as kt,x as Si,y as Ei,z as Ti}from"./chunk-ITG6YRMZ.js";import{d as vi}from"./chunk-25OUPMFF.js";import{a as Jt,d as Pi,f as Hi,g as Qt,j as Zt}from"./chunk-WLSP7P46.js";import{a as st,c as Ii,e as Li,f as Ai,g as Ci,l as Ri,n as Mi}from"./chunk-QEJPL4PG.js";import"./chunk-D2VXKN7Z.js";import"./chunk-6RQXDY2N.js";import{B as Gi,C as lt,D as Wi,E as Kr,F as Ur,G as Gr,K as i,M as ao,a as W,b as Fe,d as mi,e as xi,f as Ze,g as ie,h as ro,i as vr,k as ji,l as Ne,m as er,n as no,o as _e,p as qr,q as qi,r as oo,s as et,t as Ki,w as Ui,z as io}from"./chunk-J62NO6GR.js";import"./chunk-MR2SPORM.js";var Fd=3e4,jd="a[href], button:not([disabled])";function wn(e,t="button"){let r=i(t,{id:e,class:"cx-menu-item"});return t==="button"&&r.setAttribute("type","button"),r.setAttribute("role","menuitem"),r}function qd(e){return e===1?"Free includes one app":`Your plan includes ${e} apps`}function Pa(e,t,r,n){Tt(e,"click",o=>{let a=o.composedPath();r.some(s=>a.includes(s))||n()},t,!0)}function Ha(e){let{button:t,menu:r}=e,n=new Map,o=()=>Array.from(r.querySelectorAll('[role="menuitem"]')),a=pn({container:r,items:o,letterKeys:()=>!1,keyOf:x=>x.id,signal:e.signal}),s=null,l=()=>!r.hidden,c=(x={})=>{if(!l())return;r.hidden=!0,t.setAttribute("aria-expanded","false");let S=s?.isConnected?s:t;s=null,x.restoreFocus&&S.focus()},d=(x,S)=>{let f=Array.from(r.querySelectorAll(".cx-app-count")).find(I=>I.dataset.app===x);f&&(f.textContent=`\xB7 ${S} open`)},p=()=>{for(let x of e.apps()){let S=n.get(x.id);if(S&&Date.now()-S.at<Fd){d(x.id,S.value);continue}e.openCount(x.id).then(f=>{n.set(x.id,{value:f,at:Date.now()}),d(x.id,f)},()=>{})}},m=()=>{let x=[];for(let I of e.apps()){let g=wn(`picker-app-${I.id}`);g.setAttribute("title",I.name),g.append(i("span",{class:"cx-app-name",text:dn(I.name)}),i("span",{class:"cx-app-count","data-app":I.id})),I.id===e.activeId()&&g.setAttribute("aria-current","true"),g.addEventListener("click",()=>{c(),e.onSwitch(I.id)}),x.push(g)}let S=i("div",{class:"cx-menu-separator"});if(S.setAttribute("role","separator"),x.push(S),!e.isMember()){let I=wn("picker-new-project");I.textContent="+ new app";let g=e.appLimit(),v=g!==null&&e.apps().length>=g;if(v&&(I.setAttribute("aria-disabled","true"),I.setAttribute("aria-describedby","picker-limit-hint")),I.addEventListener("click",()=>{I.getAttribute("aria-disabled")!=="true"&&e.onCreate()}),x.push(I),v){let E=i("p",{id:"picker-limit-hint",class:"cx-menu-hint",text:qd(g)});E.setAttribute("role","none"),x.push(E);let w=wn("picker-see-plans","a");w.textContent="see plans",w.setAttribute("href",e.plansHref()),w.setAttribute("data-cx-nav",""),x.push(w)}}let f=wn("picker-manage");f.textContent="manage apps\u2026",f.addEventListener("click",()=>{c(),e.onManage()}),x.push(f),r.replaceChildren(...x),a.sync()},u=x=>{e.beforeOpen(),m(),s=x??null,r.hidden=!1,t.setAttribute("aria-expanded","true");let S=o(),f=S.find(I=>I.getAttribute("aria-current")==="true")??S[0];f&&a.focusItem(f),p()};return t.addEventListener("click",()=>l()?c():u()),t.addEventListener("keydown",x=>{if(x.key==="ArrowDown")if(x.preventDefault(),l()){let S=o(),f=S.find(I=>I.getAttribute("aria-current")==="true")??S[0];f&&a.focusItem(f)}else u()}),e.wrap.addEventListener("keydown",x=>{x.key==="Escape"&&l()?(x.preventDefault(),x.stopPropagation(),c({restoreFocus:!0})):x.key==="Tab"&&l()&&r.contains(e.root.activeElement)&&c()}),Pa(e.root,e.signal,[r,t],()=>c()),{open:u,close:c,isOpen:l}}function Oa(e){let{trigger:t,popover:r,root:n}=e,o=()=>!r.hidden,a=(m={})=>{o()&&(r.hidden=!0,t.setAttribute("aria-expanded","false"),m.restoreFocus&&t.focus())},s=(m,u)=>i("div",{class:"cx-popover-row"},[i("span",{class:"cx-popover-label",text:m}),u]),l=(m,u,x)=>{let S=i("button",{class:"cx-popover-link",type:"button",text:u});return m&&(S.id=m),S.addEventListener("click",()=>{a(),x()}),S},c=()=>{let m=i("a",{id:"account-security",class:"cx-popover-link","data-cx-nav":"",href:e.securityHref(),text:"account & security"}),u=mt({label:"appearance",options:[{value:"system",label:"system"},{value:"light",label:"light"},{value:"dark",label:"dark"}],value:Wi(),onChange:v=>Kr(n.host,v)}),x=mt({label:"motion",options:[{value:"system",label:"system"},{value:"reduced",label:"reduced"}],value:ln(),onChange:v=>{ga(v),cn(n.host,v)}}),S=l("account-shortcuts","keyboard shortcuts",e.onShortcuts);S.classList.add("cx-fine-only"),S.append(Ce("?"));let f=i("a",{class:"cx-popover-link",href:"/docs/"});f.setAttribute("target","_blank"),f.setAttribute("rel","noopener noreferrer");let I=i("span",{text:"docs"});I.append(i("span",{"aria-hidden":"true",text:"\xA0\u2197"})),f.append(I,i("span",{class:"sr-only",text:" (opens in a new tab)"}));let g=[i("p",{class:"cx-signed-in",text:`signed in as ${e.email}`}),m,s("appearance",u.root),s("motion",x.root),S,f];e.reportProblem?.available()&&g.push(l("account-report-problem","report a problem",()=>e.reportProblem?.open())),e.isOperator()&&g.push(l(null,"operator: beta invitations",e.onBeta),l(null,"operator: offers",e.onOffers)),e.referralsEnabled()&&g.push(l(null,"invite friends",e.onReferrals)),g.push(i("hr",{class:"cx-popover-divider"}),l("account-logout","log out",e.onLogout)),r.replaceChildren(...g)},d=()=>{let m=window.matchMedia("(pointer: coarse)").matches;return Array.from(r.querySelectorAll(jd)).filter(u=>!(m&&u.classList.contains("cx-fine-only")))},p=()=>{e.beforeOpen(),c(),r.hidden=!1,t.setAttribute("aria-expanded","true"),r.querySelector("a[href]")?.focus()};return t.addEventListener("click",()=>o()?a():p()),t.addEventListener("keydown",m=>{m.key==="ArrowDown"&&(m.preventDefault(),o()?r.querySelector("a[href]")?.focus():p())}),r.addEventListener("keydown",m=>{if(m.key!=="ArrowDown"&&m.key!=="ArrowUp")return;let u=d(),x=u.indexOf(n.activeElement);if(x<0||u.length===0)return;m.preventDefault();let S=m.key==="ArrowDown"?(x+1)%u.length:(x+u.length-1)%u.length;u[S].focus()}),e.wrap.addEventListener("keydown",m=>{m.key!=="Escape"||!o()||(m.preventDefault(),m.stopPropagation(),a({restoreFocus:!0}))}),Tt(e.wrap,"focusout",m=>{let u=m.relatedTarget;u&&!e.wrap.contains(u)&&a()},e.signal),Pa(n,e.signal,[r,t],()=>a()),{open:p,close:a,isOpen:o}}var Na="testosaurus-sdk",Kd="/testosaurus.latest.js",Ud="testosaurus-root";function _a(){let e=window.Testosaurus;return e&&typeof e.init=="function"&&typeof e.open=="function"?e:null}function Gd(){let e=_a();return e?Promise.resolve(e):new Promise((t,r)=>{let n=document.getElementById(Na),o=n??document.createElement("script");o.addEventListener("load",()=>{let a=_a();if(a){t(a);return}o.remove(),r(new Error("the widget script did not define Testosaurus"))},{once:!0}),o.addEventListener("error",()=>{o.remove(),r(new Error("the widget script could not be loaded"))},{once:!0}),!n&&(o.id=Na,o.setAttribute("src",Kd),o.setAttribute("async",""),document.head.append(o))})}function Da(e){let{signal:t}=e,r=!1,n=!1,o=!1,a=null,s=()=>{let f=e.widget()?.apiKey;return typeof f=="string"&&f!==""?f:null},l=()=>s()!==null,c=()=>document.getElementById(Ud),d=()=>{c()?.style.setProperty("display","none")},p=()=>{c()?.style.removeProperty("display")},m=()=>{o=!0,d(),!(!r||n)&&(n=!0,(e.reload??(()=>window.location.reload()))())},u=m;t.aborted?u():t.addEventListener("abort",u,{once:!0});let x=async f=>{try{let I=await(e.loadSdk??Gd)();if(t.aborted||o||!l())return;r=!0;let g=e.email?.();if(await I.init({apiKey:f,endpoint:window.location.origin,showWelcome:!1,...g?{reporterEmail:g}:{}}),t.aborted||o||!l()){d();return}p(),I.open()||e.onFailure()}catch{t.aborted||e.onFailure()}};return{available:l,open:()=>{let f=s();if(f===null)return Promise.resolve();if(a)return a;let I=x(f).finally(()=>{a===I&&(a=null)});return a=I,I},retire:m}}function $a(e){if(e.member)return We({eyebrow:"waiting for an app",heading:"No app to show yet.",body:`${e.ownerEmail??"The workspace owner"} has not created an app in this workspace. It appears here as soon as they do.`,action:Xe({label:"read the quickstart",href:"/docs/quickstart",external:!0})});let t=Xe({label:"set up your app",href:e.setupHref,variant:"primary"});return t.setAttribute("data-cx-nav",""),We({eyebrow:"your first app",heading:"Create your first app",body:"Create an app, install the widget, and capture reports with the context you need to fix them.",action:t})}function za(e,t){let r=Xe({label:"go to the inbox",href:t,variant:"secondary"});r.setAttribute("data-cx-nav","");let n=sn();return queueMicrotask(()=>{if(!n.element.isConnected)return;n.walk();let o=new MutationObserver(()=>{n.element.isConnected||(n.destroy(),o.disconnect())});o.observe(n.element.getRootNode(),{childList:!0,subtree:!0})}),We({art:n.element,eyebrow:"404",heading:"Page not found",body:`There's no ${e??"such"} page.`,action:r})}function Ba(e){return nt({failureText:"Couldn't load your apps."},e).element}function Fa(e){return i("div",{class:"cx-shell cx-fallback"},[nt({failureText:"Couldn't load the console."},e).element])}var ja=`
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
`;var qa=`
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
`;var Ka=`
.cxu-bill { min-width: 0; }
.cxu-bill-body { min-width: 0; }
.cxu-bill-status { margin: 0 0 var(--sp-5); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-return { margin: 0 0 var(--sp-4); padding: var(--sp-2) var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 13px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxu-bill .cxu-bill-h2 { margin: 0 0 var(--sp-3); color: var(--text); font: 640 16px / 1.3 var(--font-sans); letter-spacing: -.01em; }

.cxu-bill-usage, .cxu-bill-plan, .cxu-bill-beta { margin: 0 0 var(--sp-6); }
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

.cxu-bill-purchases-off, .cxu-bill-owner-note { margin: 0 0 var(--sp-6); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxu-bill-plan-text { margin: 0 0 var(--sp-3); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxu-bill-plan-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3) var(--sp-4); }
.cxu-bill .cxu-bill-storage-note a { color: var(--text); text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px; }
.cxu-bill .cxu-bill-manage { display: inline-flex; align-items: center; min-height: var(--h-control); }
.cxu-bill-credit-line { margin: 0 0 var(--sp-6); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxu-bill-plan .cxk-status { margin-top: var(--sp-2); }



.cxu-bill-beta-facts { margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); }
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
  .cxu-bill-details input, .cxu-bill-details select, .cxu-bill-details textarea, .cxu-bill-details .accounting-profile-fields input, .cxu-bill-details .accounting-profile-fields select, .cxu-bill select.cxu-bill-select { font-size: 16px; }
  .cxu-bill-details .form-row .btn-small { flex: 1 1 100%; }
  .cxu-bill-alert-row { align-items: flex-start; flex-direction: column; }
}

@media (pointer: coarse) {
  .cxu-bill .cxu-bill-manage, .cxu-bill-details .btn-small, .cxu-bill select.cxu-bill-select { min-height: var(--h-touch); }
  .cxu-bill-details input:not([type="checkbox"]), .cxu-bill-details select { min-height: var(--h-touch); }
}
`;var Ua=`
.cxm-page { box-sizing: border-box; min-width: 0; max-width: none; margin: calc(var(--sp-6) * -1) calc(var(--gutter) * -1) calc(var(--sp-8) * -1); padding: 0; }
.cxm-page[hidden] { display: none; }
.cxm-page[data-layout="phone"] { min-height: 100dvh; }
.cxm-moment { min-width: 0; margin: 0 0 var(--sp-5); }
.cxm-moment .moment-card { max-width: 100%; }
@media (max-width: 640px) {
  .cxm-moment { margin-bottom: var(--sp-4); }
}
@media (pointer: coarse) {
  .cxm-moment .moment-dismiss { width: var(--h-touch); height: var(--h-touch); }
}
`;var Ga=`
.cxi-wrap { min-width: 0; }
.cxi-wrap[hidden], .cxi-brief[hidden], .cxi-bar[hidden], .cxi-toolbar[hidden], .cxi-bulk[hidden], .cxi-chip[hidden] { display: none; }
.cxi-page { min-width: 0; }
.cxi-brief { margin: 0 0 var(--sp-5); }
.cxi-bar { margin: 0 0 var(--sp-4); }
.cxi-moment { min-width: 0; }
.cxi-moment:empty { display: none; }

.cxi-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); min-width: 0; }
.cxi-toolbar .ui-segmented { flex: none; }
.cxi-toolbar .cxi-export { margin-left: auto; }
.cxi-filter { position: relative; display: inline-flex; align-items: center; flex: 0 1 240px; min-width: 160px; }
.cxi-filter-label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.cxi-toolbar .cxi-filter-input[type="search"] { box-sizing: border-box; width: 100%; height: var(--h-control); margin: 0; padding: 0 44px 0 var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-input) / 1 var(--font-mono); appearance: none; -webkit-appearance: none; }
.cxi-toolbar .cxi-filter-input[type="search"]:hover { border-color: var(--line-strong); }
.cxi-toolbar .cxi-filter-input[type="search"]::placeholder { color: var(--text-faint); opacity: 1; }
.cxi-filter-key { position: absolute; right: var(--sp-2); display: inline-flex; pointer-events: none; }
.cxi-filter-input:focus ~ .cxi-filter-key { display: none; }
.cxi-chip { display: inline-flex; flex: none; align-items: center; gap: var(--sp-2); box-sizing: border-box; height: var(--h-segmented); margin: 0; padding: 0 var(--sp-3); border: 1px solid var(--line-strong); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 12px / 1 var(--font-mono); white-space: nowrap; cursor: pointer; }
.cxi-chip:hover { border-color: var(--text-muted); }

.cxi-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); box-sizing: border-box; min-height: var(--h-segmented); }
.cxi-bulk-count { color: var(--text); font: 600 12px / 1.4 var(--font-mono); }
.cxi-sep { color: var(--text-faint); font: 12px / 1 var(--font-mono); }

.cxi-region { --cxi-dot-gap: 3ch; --cxi-rank: 28px; --cxi-sev: 116px; --cxi-count: 60px; --cxi-agent: 200px; --cxi-cols: var(--cxi-sev) minmax(0, 1fr) var(--cxi-count) var(--cxi-agent); min-width: 0; }
.cxi-region[data-ranked] { --cxi-cols: var(--cxi-rank) var(--cxi-sev) minmax(0, 1fr) var(--cxi-count) var(--cxi-agent); }
.cxi-region[data-fold] { --cxi-cols: var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
.cxi-region[data-fold][data-ranked] { --cxi-cols: var(--cxi-rank) var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
.cxi-region[data-display="reports"] { --cxi-cols: var(--cxi-sev) minmax(0, 1fr); }
.cxi-region .skel { display: block; }

.cxi-head { display: flex; align-items: stretch; box-sizing: border-box; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--raised); }
.cxi-head-cells { display: grid; grid-template-columns: var(--cxi-cols); column-gap: var(--sp-3); align-items: center; flex: 1 1 auto; min-width: 0; padding: var(--sp-2) var(--sp-3) var(--sp-2) 0; color: var(--text-muted); font: 600 var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxi-head-phone { display: flex; }
.cxi-head-end { justify-self: end; text-align: right; }

.cxi-list { min-width: 0; }
.cxi-row { position: relative; display: flex; align-items: stretch; box-sizing: border-box; min-height: 66px; scroll-margin-block: calc(var(--h-topbar) + var(--sp-4)) calc(var(--h-statusbar) + var(--sp-4)); border-bottom: 1px solid var(--line); transition: background var(--dur-1) var(--ease); }
.cxi-row:hover { background: var(--hover); }
.cxi-row[data-selected] { background: var(--hover); }
.cxi-row:has(> .cxi-link[aria-current="true"]) { background: var(--sel); box-shadow: inset -2px 0 0 var(--text); }
.cxi-check { display: flex; flex: none; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; margin: 0; cursor: pointer; }
.cxi-check-input { width: 16px; height: 16px; margin: 0; accent-color: var(--text); cursor: pointer; }
.cxi-check-input:focus-visible { outline-offset: 2px; }

.cxi-link { display: grid; grid-template-columns: var(--cxi-cols); column-gap: var(--sp-3); align-items: center; flex: 1 1 auto; box-sizing: border-box; min-width: 0; padding: var(--sp-3) var(--sp-3) var(--sp-3) 0; color: var(--text); text-decoration: none; }
.cxi-link:hover { color: var(--text); text-decoration: none; }
.cxi-link:focus-visible { outline-offset: -2px; }
.cxi-link-phone { grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--sp-3); padding-right: var(--gutter); }

.cxi-rank { min-width: 0; }
.cxi-sev { min-width: 0; white-space: nowrap; }
.cxi-sev-none { display: inline-flex; align-items: center; gap: 7px; color: var(--text-faint); font: 12px / var(--lh-meta) var(--font-mono); }
.cxi-sev-none .cxi-sev-word { color: var(--text-muted); }
.cxi-issue { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cxi-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; min-width: 0; margin: 0; overflow: hidden; color: var(--text); font: var(--fw-row) var(--fs-row) / var(--lh-row) var(--font-sans); letter-spacing: var(--ls-row); overflow-wrap: anywhere; }
.cxi-report .cxi-title { font: 400 14px / 1.45 var(--font-sans); letter-spacing: 0; }
.cxi-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--sp-3); min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxi-id { color: var(--text-faint); font: var(--fw-id) var(--fs-id) / var(--lh-id) var(--font-mono); letter-spacing: var(--ls-id); text-transform: uppercase; white-space: nowrap; }
.cxi-path { min-width: 0; max-width: 100%; overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
.cxi-ago { color: var(--text-faint); white-space: nowrap; }
.cxi-issue .cxi-meta { overflow-x: clip; }
.cxi-issue:not(.cxi-report) .cxi-ago { position: relative; }
.cxi-issue:not(.cxi-report) .cxi-meta > :has(+ .cxi-ago) { margin-right: calc(var(--cxi-dot-gap) - var(--sp-3)); }
.cxi-issue:not(.cxi-report) .cxi-ago::before { content: "\xB7" / ""; position: absolute; right: calc(100% + (var(--cxi-dot-gap) - 1ch) / 2); }
.cxi-issue:not(.cxi-report) .cxi-meta > :has(+ .cxi-agent-meta) { margin-right: calc(var(--cxi-dot-gap) - var(--sp-3)); }
.cxi-issue:not(.cxi-report) .cxi-agent-meta { position: relative; }
.cxi-issue:not(.cxi-report) .cxi-agent-meta::before { content: "\xB7" / ""; position: absolute; right: calc(100% + (var(--cxi-dot-gap) - 1ch) / 2); color: var(--text-faint); }
.cxi-count { justify-self: end; }
.cxi-agent { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cxi-last { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); white-space: nowrap; }

.cxi-region .agent-chip .agent-line { flex-wrap: wrap; min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.cxi-region .agent-name { min-width: 0; }
.cxi-region .agent-state { display: inline-flex; flex: none; gap: 6px; white-space: nowrap; }
.cxi-meta .cxi-agent { display: inline-flex; flex: 0 0 100%; flex-direction: row; }
.cxi-meta .cxi-agent.cxi-agent-meta { flex: 0 1 auto; }
.cxi-meta .agent-chip, .cxi-line3 .agent-chip { flex-direction: row; flex-wrap: wrap; gap: 0 var(--sp-2); overflow-x: clip; }
.cxi-meta .agent-chip .agent-sub:not(.agent-failed), .cxi-line3 .agent-chip .agent-sub:not(.agent-failed) { position: relative; }
.cxi-meta .agent-chip > :has(+ .agent-sub:not(.agent-failed)), .cxi-line3 .agent-chip > :has(+ .agent-sub:not(.agent-failed)) { margin-right: calc(var(--cxi-dot-gap) - var(--sp-2)); }
.cxi-meta .agent-chip .agent-sub:not(.agent-failed)::before, .cxi-line3 .agent-chip .agent-sub:not(.agent-failed)::before { content: "\xB7" / ""; position: absolute; right: calc(100% + (var(--cxi-dot-gap) - 1ch) / 2); }

.cxi-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cxi-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--sp-2); min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxi-line1 { flex-wrap: nowrap; align-items: flex-start; }
.cxi-line1 .cxi-rank { flex: none; min-width: 2ch; }
.cxi-line2 { align-items: center; }
.cxi-line3 { padding-top: 2px; }

.cxi-end { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--sp-2) var(--sp-4); padding: var(--sp-4) 0; color: var(--text-faint); font: 12px / 1.4 var(--font-mono); }
.cxi-end-sort { margin-left: auto; text-align: right; }
.cxi-end-link { color: var(--text-muted); text-decoration: underline; text-underline-offset: 3px; }
.cxi-end-link:hover { color: var(--text); }

.cxi-pager { display: flex; align-items: center; justify-content: center; gap: var(--sp-2); padding: 0 0 var(--sp-4); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxi-pager-button { box-sizing: border-box; min-height: 32px; margin: 0; padding: 0 var(--sp-3); border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.cxi-pager-button:hover { background: var(--hover); }
.cxi-pager-button[aria-disabled="true"] { color: var(--text-faint); cursor: not-allowed; }
.cxi-pager-button[aria-disabled="true"]:hover { background: transparent; }

.cxi-empty { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxi-empty .cxk-milestones { margin: 0; }
.cxi-testo-rest .agent-testo-walker { left: calc(100% - 48px); }
.cxi-blocked { min-width: 0; }
.cxi-blocked-failure { margin: var(--sp-2) 0 0; color: var(--danger); font: 14px / 1.5 var(--font-sans); }
.cxi-blocked-failure:empty { display: none; }
.cxi-blocked-added { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
@media (prefers-reduced-motion: reduce) {
  .cxi-testo-rest .agent-testo-walker { left: calc(50% - 24px); }
}
:host([data-motion="reduced"]) .cxi-testo-rest .agent-testo-walker { left: calc(50% - 24px); }

@media (min-width: 1024px) and (max-width: 1439px) {
  .cx-workspace[data-pane-open] .cxi-region { --cxi-cols: var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
  .cx-workspace[data-pane-open] .cxi-region[data-ranked] { --cxi-cols: var(--cxi-rank) var(--cxi-sev) minmax(0, 1fr) var(--cxi-count); }
  .cx-workspace[data-pane-open] .cxi-region[data-display="reports"] { --cxi-cols: var(--cxi-sev) minmax(0, 1fr); }
}

@media (max-width: 640px) {
  .cxi-blocked .ui-notice { flex-wrap: wrap; }
  .cxi-blocked .ui-notice-text { flex: 1 1 calc(100% - 28px); min-width: 0; }
  .cxi-blocked .ui-notice-action { max-width: 100%; margin-left: 0; }
  .cxi-blocked .ui-notice-action .ui-btn { max-width: 100%; overflow-wrap: anywhere; }
  .cxi-toolbar { flex-wrap: nowrap; overflow-x: auto; margin-inline: calc(var(--gutter) * -1); padding-inline: var(--gutter); scrollbar-width: none; }
  .cxi-toolbar::-webkit-scrollbar { display: none; }
  .cxi-toolbar > * { flex: none; }
  .cxi-toolbar .cxi-filter { flex: 0 0 220px; }
  .cxi-toolbar .cxi-export { margin-left: 0; }
  .cxi-bulk { gap: var(--sp-2); }
  .cxi-bulk .cxi-sep { display: none; }
  .cxi-end { justify-content: flex-start; }
  .cxi-end-sort { margin-left: 0; text-align: left; }
}

@media (pointer: coarse) {
  .cxi-check-input { width: 20px; height: 20px; }
  .cxi-pager-button { min-width: var(--h-touch); min-height: var(--h-touch); }
  .cxi-end-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxi-chip { min-height: var(--h-touch); }
}
`;var Wa=`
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
`;var Va=`
.cxe-evidence, .cxe-reports { box-sizing: border-box; min-width: 0; margin: 0; }
.cxe-evidence [hidden], .cxe-reports [hidden] { display: none; }

.cxe-evidence-head, .cxe-reports-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-1) var(--sp-3); margin: 0 0 var(--sp-2); }
.cxe-evidence-head .ui-eyebrow, .cxe-reports-head .ui-eyebrow { margin: 0; }
.cxe-evidence-caption, .cxe-reports-sort { margin: 0; color: var(--text-muted); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); }
.cxe-evidence-caption { min-width: 0; overflow-wrap: anywhere; }
.cxe-evidence-tabs { margin: 0 0 var(--sp-3); min-width: 0; }
.cxe-evidence-tabs .ui-tabs { margin: 0; }
.cxe-evidence-status:empty { display: none; }
.cxe-evidence-status { margin: 0 0 var(--sp-3); }
.cxe-evidence-failure, .cxe-reports-failure { margin: 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxe-evidence-empty { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxe-panel { min-width: 0; }

.cxe-console { position: relative; box-sizing: border-box; max-height: 360px; overflow: auto; padding: var(--sp-3) var(--sp-4); border: 1px solid var(--ink-line); border-radius: var(--r-md); background: var(--ink-2); color: var(--ink-text); font: 12px / 1.7 var(--font-mono); }
.cxe-console:focus-visible { outline: var(--ring) solid var(--ink-focus); outline-offset: var(--ring-offset); }
.cxe-line { display: flex; align-items: baseline; gap: var(--sp-3); min-width: 0; }
.cxe-time { flex: none; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
.cxe-text { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.cxe-line-warn .cxe-text { color: var(--ink-medium); }
.cxe-line-error .cxe-text { color: var(--ink-critical); }
.cxe-mark { font-weight: 600; }

.cxe-shot-link { display: block; box-sizing: border-box; overflow: hidden; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); }
.cxe-shot { display: block; width: 100%; height: auto; max-height: 520px; object-fit: contain; object-position: top left; }

.cxe-replay { min-width: 0; max-width: 100%; overflow: hidden; container-type: inline-size; }
.cxe-replay .rr-player { border-radius: var(--r-md) !important; outline: 1px solid var(--line); outline-offset: -1px; }
.cxe-replay .rr-player__frame { border-radius: var(--r-md) var(--r-md) 0 0; }
.cxe-replay .rr-controller { border-radius: 0 0 var(--r-md) var(--r-md) !important; font-family: var(--font-mono); }
.cxe-replay .rr-timeline__time { font-size: 12px; }
.cxe-replay .rr-controller__btns button { font-family: var(--font-mono); font-size: 12px; }
.cxe-replay .rr-controller__btns button:focus-visible, .cxe-replay .rr-controller .switch input:focus-visible + label { outline: var(--ring) solid var(--focus); outline-offset: var(--ring-offset); }
.cxe-replay .rr-controller .switch .label { font-family: var(--font-mono); font-size: 12px; }
@media (pointer: coarse) {
  .cxe-replay .rr-controller__btns button { min-width: var(--h-touch); min-height: var(--h-touch); }
  .cxe-replay .rr-controller__btns .switch { min-height: var(--h-touch); }
}

.cxe-report-list { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.cxe-report { padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxe-report:last-child { border-bottom: 0; }
.cxe-report-text { margin: 0; color: var(--text); font: var(--fs-body) / 1.5 var(--font-sans); white-space: pre-line; overflow-wrap: anywhere; }
.cxe-report-text-empty { color: var(--text-muted); }
.cxe-report-tags { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-2); margin: var(--sp-1) 0 0; }
.cxe-report-meta, .cxe-report-reason { margin: var(--sp-1) 0 0; color: var(--text-muted); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); overflow-wrap: anywhere; }
.cxe-report-actions { margin: var(--sp-2) 0 0; }
.cxe-reports-more { margin: var(--sp-3) 0 0; }
.cxe-reports-more:empty { display: none; }
@media (pointer: coarse) {
  .cxe-report-actions .ui-btn-link, .cxe-evidence-failure .ui-btn-link, .cxe-reports-failure .ui-btn-link { min-height: var(--h-touch); }
}

.cxe-sheet .cx-sheet-body { min-width: 0; }
.cxe-sheet .detail-section { min-width: 0; margin: 0 0 var(--sp-5); }
.cxe-sheet .detail-section h3 { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxe-grouping { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxe-grouping-content { display: flex; flex-direction: column; gap: var(--sp-5); min-width: 0; }
.cxe-grouping-content > * { min-width: 0; margin-top: 0; margin-bottom: 0; }
.cxe-grouping-status, .cxe-grouping-loading, .cxe-grouping-note, .cxe-grouping-selection { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxe-grouping-status:empty, .cxe-grouping-alert:empty { display: none; }
.cxe-grouping-alert { box-sizing: border-box; padding: var(--sp-3) var(--sp-4); border: 1px solid var(--field-line); border-left: 3px solid var(--text); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxe-grouping-alert[data-tone="error"] { border-color: var(--danger-line); border-left-color: var(--danger); background: var(--danger-soft); color: var(--danger); }
.cxe-grouping-alert p { margin: 0 0 var(--sp-2); }
.cxe-grouping-alert > :last-child { margin-bottom: 0; }
.cxe-grouping-heading { margin: 0; color: var(--text); font: var(--fw-h3) var(--fs-h3) / var(--lh-h3) var(--font-sans); letter-spacing: var(--ls-h3); }
.cxe-grouping-section .ui-eyebrow { margin: 0 0 var(--sp-2); }
.cxe-grouping-possible { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); }
.cxe-grouping-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: var(--sp-2) 0 0; }

.cxe-grouping-reports { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.cxe-grouping-report { display: flex; align-items: flex-start; gap: var(--sp-3); padding: var(--sp-4) 0; border-bottom: 1px solid var(--line); }
.cxe-grouping-select { display: flex; flex: none; align-items: center; justify-content: center; box-sizing: border-box; min-width: var(--sp-5); min-height: var(--sp-5); margin: 0; cursor: pointer; }
.cxe-grouping-check { width: 18px; height: 18px; margin: 0; accent-color: var(--text); cursor: pointer; }
.cxe-grouping-report-body { flex: 1 1 auto; min-width: 0; }
.cxe-grouping-reason { margin: var(--sp-1) 0 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }
.cxe-grouping-path { color: var(--text-faint); }
.cxe-grouping-report .cxe-report-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-4); }

.cxe-grouping-link { padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxe-grouping-link:last-child { border-bottom: 1px solid var(--line); }
.cxe-grouping-link-name { margin: 0 0 var(--sp-1); color: var(--text); font: var(--fs-meta) / var(--lh-meta) var(--font-mono); overflow-wrap: anywhere; }
.cxe-grouping-link .ui-field { margin: var(--sp-2) 0 0; }

.cxe-grouping-merge { min-width: 0; }
.cxe-grouping-merge .cxk-disclosure-body > * { margin-top: 0; margin-bottom: var(--sp-3); }
.cxe-grouping-search { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-2); }
.cxe-grouping-search .ui-field { flex: 1 1 220px; }
.cxe-grouping-results { margin: 0; padding: 0; list-style: none; }
.cxe-grouping-results li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: 0; }
.cxe-grouping-result { flex: 1 1 14em; min-width: 0; justify-content: flex-start; text-align: left; white-space: normal; }
.cxe-grouping-merge-into { flex: none; }
.cxe-grouping-count:empty { display: none; }
.cxe-grouping-result[aria-pressed="true"] { border-color: var(--text); background: var(--hover); }
.cxe-grouping-preview:empty { display: none; }
.cxe-grouping-preview { box-sizing: border-box; padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxe-grouping-preview > * { margin: 0 0 var(--sp-2); }
.cxe-grouping-preview > :last-child { margin-bottom: 0; }
.cxe-grouping-preview-title { color: var(--text); font: var(--fw-h3) var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxe-grouping-preview-summary { color: var(--text); font: var(--fs-small) / var(--lh-small) var(--font-sans); overflow-wrap: anywhere; }

.cxe-grouping-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-4); }
.cxe-grouping-selection { flex: 1 1 200px; min-width: 0; }
.cxe-grouping-footer-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--sp-2); }
.cxe-sheet .coding-panel .coding-heading { margin-bottom: var(--sp-3); }
.cxe-sheet .coding-panel .coding-heading h3 { margin: 0; font-size: 14px; }
.cxe-sheet .coding-panel .coding-intro { margin: 0 0 var(--sp-3); color: var(--text-muted); font-size: 12px; }
.cxe-sheet .coding-panel .coding-summary-preview { margin: var(--sp-3) 0 var(--sp-2); color: var(--text-soft); font-size: 12px; line-height: 1.65; }
.cxe-sheet .coding-panel .coding-disclosure p { color: var(--text-muted); font-size: 12px; line-height: 1.7; }
.cxe-sheet .coding-panel .coding-help { margin: var(--sp-2) 0; color: var(--text-muted); font-size: 12px; line-height: 1.7; }
.cxe-sheet .coding-panel .coding-model { margin-bottom: var(--sp-2); color: var(--text-faint); font: 12px / 1.6 var(--font-mono); }
.cxe-sheet .coding-panel .coding-run-error { margin: var(--sp-3) 0; padding: var(--sp-3); border: 1px solid var(--danger-line); border-radius: var(--r-md); background: var(--danger-soft); color: var(--danger); font-size: 12px; }
@media (pointer: coarse) {
  .cxe-sheet .btn-small, .cxe-sheet summary { min-height: var(--h-touch); }
  .cxe-grouping-select { min-width: var(--h-touch); min-height: var(--h-touch); }
  .cxe-grouping-sheet .ui-btn, .cxe-grouping-sheet .ui-field-input { min-height: var(--h-touch); }
  .cxe-grouping-sheet .cxs-link { display: inline-flex; align-items: center; min-height: var(--h-touch); }
}
@media (max-width: 640px) {
  .cxe-console { max-height: 280px; padding: var(--sp-3); }
  .cxe-sheet input:not([type="checkbox"]), .cxe-sheet select, .cxe-sheet textarea, .cxe-grouping-sheet .ui-field-input { font-size: 16px; }
  .cxe-grouping-footer-actions { width: 100%; }
}
`;var Ya=`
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
`;var Xa=`
.cxs-content { display: flex; flex-direction: column; gap: var(--sp-5); box-sizing: border-box; min-width: 0; }
.cxs-content[hidden] { display: none; }
.cxs-content[data-layout="pane"] { margin-top: calc(var(--sp-3) - 2 * var(--sp-4)); }
.cxs-content > * { min-width: 0; margin-top: 0; margin-bottom: 0; }

.cxs-page { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; min-height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); background: var(--bg); color: var(--text); }
.cxs-page-body { display: block; flex: 1 1 auto; min-width: 0; }
.cxs-col-main { box-sizing: border-box; min-width: 0; padding: var(--sp-6) var(--gutter) var(--sp-8); }
.cxs-col-side { display: flex; flex-direction: column; gap: var(--sp-5); box-sizing: border-box; min-width: 0; padding: 0 var(--gutter) var(--sp-8); }
.cxs-col-side:empty { display: none; }
.cxs-col-side > * { min-width: 0; }
.cxs-title { margin: 0 0 var(--sp-3); color: var(--text); font: var(--fw-h2) var(--fs-h2) / var(--lh-h2) var(--font-sans); letter-spacing: var(--ls-h2); overflow-wrap: anywhere; }
.cxs-title:focus-visible { outline-offset: 4px; }
.cxs-title:focus:not(:focus-visible),
.cxs-title[data-quiet-focus]:focus { outline-color: transparent; }
@media (min-width: 1280px) {
  .cxs-page[data-layout="page"] .cxs-page-body { display: grid; grid-template-columns: minmax(0, 1fr) 560px; align-items: stretch; }
  .cxs-page[data-layout="page"] .cxs-col-side { padding-top: var(--sp-6); border-left: 1px solid var(--line); background: var(--surface); }
}

.cxs-bar { position: sticky; top: var(--h-topbar); z-index: var(--z-sticky); display: flex; align-items: center; gap: var(--sp-4); box-sizing: border-box; min-height: 44px; padding: 0 var(--gutter); border-bottom: 1px solid var(--line); background: var(--bg); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxs-bar-button { display: inline-flex; align-items: center; justify-content: center; gap: var(--sp-1); box-sizing: border-box; min-width: var(--h-control-sm); min-height: var(--h-control-sm); margin: 0; padding: 0 var(--sp-2); border: 1px solid transparent; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 13px / 1 var(--font-mono); cursor: pointer; transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.cxs-bar-button:hover { background: var(--hover); }
.cxs-bar-id { color: var(--text); font: var(--fw-id) var(--fs-id) / var(--lh-id) var(--font-mono); letter-spacing: var(--ls-id); text-transform: uppercase; }
.cxs-bar-pos { color: var(--text-muted); }
.cxs-bar-keys { display: flex; align-items: center; gap: var(--sp-4); margin-left: auto; }
.cxs-bar-hint { display: inline-flex; align-items: center; gap: var(--sp-1); white-space: nowrap; }
.cxs-bar-hint .ui-kbd + .ui-kbd { margin-left: 2px; }
.cxs-bar-hint .ui-kbd:last-of-type { margin-right: var(--sp-1); }
.cxs-bar[data-variant="phone"] { top: 0; min-height: 52px; gap: var(--sp-1); padding: 0 var(--sp-2) 0 var(--sp-1); }
.cxs-bar[data-variant="phone"] .cxs-bar-button { min-width: 44px; min-height: 44px; }
.cxs-bar[data-variant="phone"] .cxs-back { padding: 0 var(--sp-3); }
.cxs-bar-center { display: flex; flex: 1 1 auto; flex-direction: column; align-items: center; min-width: 0; }
.cxs-bar-center .cxs-bar-pos { font: 12px / 1.3 var(--font-mono); }
.cxs-pager { display: flex; flex: none; }
.cxs-pager-button { font-size: 16px; }
@media (max-width: 899px) {
  .cxs-bar-keys { display: none; }
}
@media (pointer: coarse) {
  .cxs-bar-keys { display: none; }
  .cxs-bar-button { min-width: var(--h-touch); min-height: var(--h-touch); }
}

.cxs-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxs-meta .ui-sev { flex: none; }
.cxs-meta .cxs-chip { padding: 2px var(--sp-2); border: 1px solid var(--sev-critical-chip-line); border-radius: var(--r-xs); background: var(--sev-critical-chip); color: var(--sev-critical-chip-ink); }
.cxs-meta .tag { color: var(--text); }
.cxs-count, .cxs-path, .cxs-dates { color: var(--text-muted); overflow-wrap: anywhere; }
.cxs-link { color: inherit; text-decoration: underline; text-decoration-thickness: 1px; text-decoration-color: var(--line-strong); text-underline-offset: 3px; }
.cxs-link:hover { text-decoration-color: currentColor; }

.cxs-block { box-sizing: border-box; min-width: 0; }
.cxs-block-plain { padding: var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); }
.cxs-block-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-1) var(--sp-3); }
.cxs-block-copy { max-width: var(--measure); margin: var(--sp-2) 0 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-block-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin-top: var(--sp-3); }
.cxs-block-line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); }
.cxs-state-line { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }

.loop-card { container-type: inline-size; overflow: hidden; border: 1px solid var(--line); border-left: 2px solid var(--signal-line); border-radius: var(--r-sm); background: var(--bg); }
.loop-head { display: flex; align-items: center; gap: var(--sp-2); padding: 10px var(--sp-4); border-bottom: 1px solid var(--line); }
.loop-head .agent-testo { flex: none; }
.loop-eyebrow { color: var(--signal-text); font: var(--fw-eyebrow) var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.loop-agent { margin-left: auto; min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.loop-log { padding: var(--sp-3) var(--sp-4) 0; color: var(--text); font: 12.5px / 1.75 var(--font-mono); }
.loop-line { overflow-wrap: anywhere; }
.cxs-pr { white-space: nowrap; }
@container (max-width: 359px) {
  .cxs-pr { white-space: normal; }
}
.fix-glyph, .fix-word { color: var(--signal-text); }
.fix-word { font-weight: 600; }
.fix-checks-failed, .fix-checks-failed .fix-glyph { color: var(--danger); }
.loop-test { color: var(--text-muted); }
.loop-note { color: var(--text-muted); }
.loop-summary { padding: var(--sp-3) var(--sp-4) var(--sp-4); color: var(--text); font: 13.5px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.loop-summary .cxk-code { font-size: 12.5px; }
.loop-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--line); }
.loop-recorded { margin-left: auto; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }

.cxs-eyebrow-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-3); }
.cxs-analysing { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxs-prose { max-width: var(--measure); margin: var(--sp-2) 0 0; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); overflow-wrap: anywhere; }
.cxs-prose .cxk-code { font-size: 13px; }
.cxs-summary .ui-notice { margin-top: var(--sp-3); }
.cxs-summary .ui-notice:first-child { margin-top: 0; }
.cxs-analysis { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-5); }
.cxs-steps, .cxs-cause { min-width: 0; }
.cxs-list { margin: var(--sp-2) 0 0; padding-left: 1.6em; color: var(--text); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxs-list li { margin: 0 0 var(--sp-1); padding-left: var(--sp-1); overflow-wrap: anywhere; }
.cxs-list li::marker { color: var(--text-faint); font-family: var(--font-mono); }
@media (min-width: 1280px) {
  .cxs-page[data-layout="page"] .cxs-analysis { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--sp-7); }
}

.cxs-notes { min-width: 0; }
.cxs-notes-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-1) var(--sp-3); }
.cxs-hint { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-muted { margin: var(--sp-2) 0 0; color: var(--text-muted); font: var(--fs-body) / var(--lh-body) var(--font-sans); }
.cxs-notes .guidance-panel { margin: var(--sp-2) 0 0; padding: 0; border: 0; background: transparent; }
.cxs-notes .guidance-panel > h3 { display: none; }
.cxs-notes .guidance-handoff { display: none; }
.cxs-notes [hidden] { display: none; }
.cxs-notes .guidance-notes { margin-top: 0; }
.cxs-notes .guidance-notes > summary { display: none; }
.cxs-notes .guidance-panel textarea { box-sizing: border-box; width: 100%; min-height: 96px; padding: var(--sp-2) var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fs-input) / 1.6 var(--font-sans); }
.cxs-notes .guidance-panel p, .cxs-notes .guidance-panel pre { color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-notes .guidance-panel .muted { color: var(--text-muted); font-size: var(--fs-small); }
.cxs-notes .guidance-panel .error { min-height: 0; color: var(--danger); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxs-notes .guidance-comparison { border-color: var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxs-notes .guidance-history-entry { border-top-color: var(--line); }
.cxs-notes .btn-small { min-height: var(--h-control); padding: 0 var(--sp-3); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; }
.cxs-notes .guidance-history > summary { color: var(--text-muted); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); letter-spacing: var(--ls-ui); text-transform: lowercase; cursor: pointer; }
.cxs-notes .btn-small:hover { border-color: var(--text); background: var(--surface); }
.cxs-notes .btn-small.primary { border-color: var(--field-line); background: var(--surface); color: var(--text); }
.cxs-notes .btn-small:disabled { border-color: var(--line); background: var(--raised); color: var(--text-faint); opacity: 1; cursor: not-allowed; }
@media (pointer: coarse) {
  .cxs-notes .btn-small { min-height: var(--h-touch); }
}

.cxs-footer { position: sticky; bottom: var(--h-statusbar); z-index: var(--z-sticky); display: flex; align-items: center; box-sizing: border-box; min-height: 56px; padding: 0 var(--gutter); border-top: 1px solid var(--line); background: var(--surface); }
.cxs-footer:empty { display: none; }
.cxs-page[data-layout="phone"] .cxs-footer { bottom: 0; padding: var(--sp-2) var(--sp-4) calc(var(--sp-2) + env(safe-area-inset-bottom)); }
.cxs-footer-row { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; width: 100%; min-width: 0; }
.cxs-footer-row .cxk-action { flex: none; }
.cxs-spacer { flex: 1 1 auto; }
.cxs-footer-row [data-action="keys"] .ui-kbd { margin-right: var(--sp-1); }
.cxs-footer-row[data-compact="true"] { gap: var(--sp-2); }
.cxs-footer-primary { flex: 1 1 0; min-width: 0; }
.cxs-footer-row .cxs-more-compact .ui-btn { width: var(--h-touch); min-width: var(--h-touch); min-height: var(--h-touch); padding: 0; font-size: 16px; }
.cxs-footer-row .cxs-more-solo { flex: 1 1 auto; }
.cxs-footer-row .cxs-more-solo .ui-btn { width: 100%; min-height: var(--h-touch); }
.cxs-footer-row[data-compact="true"] .cxs-footer-primary { min-height: var(--h-touch); }
@media (max-width: 640px) {
  .cxs-footer-row .cxk-menu { max-width: calc(100vw - 2 * var(--sp-4)); }
}
${Ya}`;var Ja=`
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
`;var Qa=`
.cxo-page { min-width: 0; }
.cxo-page .ui-page-header { flex-direction: row; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--sp-3) var(--sp-4); }
.cxo-page .ui-page-header .ui-page-title-row { flex: 1 1 auto; }
.cxo-page .ui-page-header .ui-page-actions { flex: none; margin-top: 0; }
.cxo-body { display: flex; flex-direction: column; min-width: 0; }
.cxo-slot { min-width: 0; }
.cxo-muted { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxo-glance { margin: 0 0 var(--sp-5); }
.cxo-glance .cxk-brief { margin: 0 0 var(--sp-5); }
.cxo-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-4); }
.cxo-stat { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-1); box-sizing: border-box; min-width: 0; padding: var(--sp-5) var(--sp-6); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxo-stat-eyebrow { margin: 0; color: var(--text-muted); font: var(--fw-eyebrow) var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxo-stat-num { margin: 0; color: var(--text); font: var(--fw-numeral) var(--fs-numeral) / var(--lh-numeral) var(--font-mono); letter-spacing: var(--ls-numeral); }
.cxo-stat-zero { color: var(--text-muted); }
.cxo-stat .fix-count { color: var(--signal-text); }
.cxo-stat-critical { margin: 0; color: var(--sev-critical); font: 600 13px / 1.4 var(--font-mono); }
.cxo-stat-link { margin-top: var(--sp-2); color: var(--text); font: 13px / 1.4 var(--font-mono); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxo-stat-link:hover { text-decoration-color: var(--text-muted); }

.cxo-issues { display: flex; flex-direction: column; margin: 0 calc(-1 * var(--sp-6)); }
.cxo-issue { box-sizing: border-box; display: grid; grid-template-columns: 104px minmax(0, 1fr) 64px 200px; align-items: center; gap: var(--sp-4); padding: var(--sp-3) var(--sp-6); border-top: 1px solid var(--line); color: var(--text); text-decoration: none; transition: background var(--dur-1) var(--ease); }
.cxo-issue-member { grid-template-columns: 104px minmax(0, 1fr) 64px; }
.cxo-issue:first-child { border-top: 0; }
.cxo-issue:hover { background: var(--hover); }
.cxo-issue-sev { display: inline-flex; align-items: center; min-width: 0; }
.cxo-sev-none { color: var(--text-faint); font: 600 13px / 1 var(--font-mono); }
.cxo-issue-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cxo-issue-meta { min-width: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxo-issue-meta .agent-chip { flex-direction: row; flex-wrap: wrap; gap: 0 var(--sp-2); }
.cxo-issue-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); font: 14px / 1.4 var(--font-sans); }
.cxo-issue .ui-count { justify-self: end; }
.cxo-issue-chip { display: inline-flex; justify-self: stretch; min-width: 0; }
.cxo-issue .agent-chip { display: inline-flex; justify-self: start; min-width: 0; max-width: 100%; }
.cxo-issue .agent-chip .agent-line { flex-wrap: wrap; min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.cxo-issue .agent-name { min-width: 0; }
.cxo-issue .agent-state { display: inline-flex; flex: none; gap: 6px; white-space: nowrap; }
.cxo-top-all { color: var(--text); font: 13px / 1.4 var(--font-mono); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }

.cxo-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-4); align-items: start; }
.cxo-columns .cxk-card { margin-bottom: 0; }
.cxo-agent-state { margin: 0 0 var(--sp-3); font: 13px / 1.4 var(--font-mono); }
.cxo-agent-state .agent-connection { text-decoration: none; }
.cxo-logs { display: flex; flex-direction: column; gap: var(--sp-2); margin: 0; padding: 0; list-style: none; }
.cxo-log { margin: 0; color: var(--text-muted); font: 12px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxo-log .fix-mark, .cxo-log .fix-word { color: var(--signal-text); }
.cxo-log-ref { color: var(--text); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxo-dests { display: flex; flex-direction: column; }
.cxo-dest { display: flex; flex-wrap: wrap; align-items: center; box-sizing: border-box; min-height: 40px; padding: var(--sp-2) 0; border-top: 1px solid var(--line); color: var(--text-muted); font: 13px / 1.4 var(--font-mono); text-decoration: none; overflow-wrap: anywhere; }
.cxo-dest:first-child { border-top: 0; }
.cxo-dest:hover .cxo-dest-name { text-decoration: underline; text-underline-offset: 3px; }
.cxo-dest-name { margin-right: .6ch; color: var(--text); font-weight: 600; }
.cxo-dest-action { margin-left: .6ch; color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
.cxo-dest-target { margin-left: .6ch; color: var(--text-muted); }

.cxo-insights { min-width: 0; }
.cxo-summary { margin: 0 0 var(--sp-4); color: var(--text); font: 16px / 1.5 var(--font-sans); }
.cxo-sparse { margin: calc(-1 * var(--sp-2)) 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxo-chart { margin: 0 0 var(--sp-4); }
.cxo-chart-plot { display: grid; grid-template-columns: 32px minmax(0, 1fr); grid-template-rows: 160px; }
.cxo-y { position: relative; height: 160px; }
.cxo-y-label { position: absolute; right: var(--sp-2); bottom: var(--at, 0%); transform: translateY(50%); color: var(--text-muted); font: 12px / 1 var(--font-mono); }
.cxo-chart-svg { display: block; width: 100%; height: 160px; overflow: visible; }
.cxo-chart-bar { fill: var(--text); fill-opacity: .85; }
.cxo-chart-base { stroke: var(--line); stroke-width: 1; }
.cxo-chart-grid { stroke: var(--line); stroke-width: 1; stroke-dasharray: 2 3; }
.cxo-x { display: flex; justify-content: space-between; gap: var(--sp-2); margin: var(--sp-2) 0 0 32px; color: var(--text-muted); font: 12px / 1.3 var(--font-mono); }
.cxo-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-4); }
.cxo-pair .cxk-card { margin-bottom: var(--sp-4); }
.cxo-rows { display: flex; flex-direction: column; }
.cxo-row { box-sizing: border-box; display: grid; grid-template-columns: 112px minmax(0, 1fr) 44px; align-items: center; gap: var(--sp-3); min-height: 36px; padding: var(--sp-1) 0; color: var(--text); font: 13px / 1.4 var(--font-mono); text-decoration: none; }
a.cxo-row:hover { background: var(--hover); }
.cxo-row-label { min-width: 0; overflow-wrap: anywhere; }
.cxo-row-name { color: var(--text-muted); }
.cxo-row-bar { display: block; height: 8px; border-radius: var(--r-xs); background: var(--raised); overflow: hidden; }
.cxo-row-fill { display: block; width: var(--w, 0%); height: 100%; border-radius: var(--r-xs); }
.cxo-fill-critical { background: var(--sev-critical); }
.cxo-fill-high { background: var(--sev-high); }
.cxo-fill-medium { background: var(--sev-medium); }
.cxo-fill-low { background: var(--text-muted); }
.cxo-fill-muted { background: var(--text-faint); }
.cxo-fill-neutral { background: var(--text); }
.cxo-row-count { color: var(--text); font: 600 13px / 1.2 var(--font-mono); text-align: right; }
.cxo-pages { display: flex; flex-direction: column; }
.cxo-page-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--sp-4); padding: 10px 0; border-top: 1px solid var(--line); }
.cxo-page-row:first-child { border-top: 0; }
.cxo-page-path { min-width: 0; color: var(--text); font: 13px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxo-page-link { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxo-page-link:hover { color: var(--text); }
.cxo-failures { margin: 0 0 var(--sp-4); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxo-failures-link { color: var(--text); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }

.cxo-empty { position: relative; min-height: 300px; }
.cxo-ghost { position: absolute; inset: 0; box-sizing: border-box; padding: var(--sp-4); overflow: hidden; border: 1px dashed var(--line-strong); border-radius: var(--r-sm); pointer-events: none; }
.cxo-ghost-eyebrow { margin: 0 0 var(--sp-3); color: var(--text-muted); font: var(--fw-eyebrow) var(--fs-eyebrow) / var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxo-ghost .cxo-chart-svg { height: 150px; }
.cxo-ghost-bar { fill: var(--line-strong); }
.cxo-empty .ui-empty { position: relative; margin: 72px 0 0 var(--sp-6); }

@media (max-width: 899px) {
  .cxo-issue { grid-template-columns: 104px minmax(0, 1fr) auto; }
  .cxo-issue-chip { grid-column: 2 / -1; }
  .cxo-issue-chip .agent-chip { flex-direction: row; flex-wrap: wrap; gap: 0 var(--sp-2); }
}
@media (max-width: 640px) {
  .cxo-page .ui-page-header .ui-page-actions { flex-basis: 100%; }
  .cxo-glance .cxk-brief { margin-bottom: var(--sp-4); }
  .cxo-stats { grid-template-columns: minmax(0, 1fr); gap: 0; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
  .cxo-stat { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--sp-3); align-items: center; padding: var(--sp-3) var(--sp-4); border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; }
  .cxo-stat:first-child { border-top: 0; }
  .cxo-stat-eyebrow { grid-column: 1; grid-row: 1; }
  .cxo-stat-num { grid-column: 2; grid-row: 1 / span 3; font-size: 32px; }
  .cxo-stat-critical, .cxo-stat-link { grid-column: 1; margin-top: 0; }
  .cxo-issues { margin: 0 calc(-1 * var(--sp-4)); }
  .cxo-issue { grid-template-columns: minmax(0, 1fr) auto; gap: var(--sp-2) var(--sp-3); padding: var(--sp-3) var(--sp-4); }
  .cxo-issue-sev { grid-column: 1; grid-row: 1; }
  .cxo-issue .ui-count { grid-column: 2; grid-row: 1; }
  .cxo-issue-title, .cxo-issue-main { grid-column: 1 / -1; grid-row: 2; }
  .cxo-issue-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; overflow-wrap: anywhere; }
  .cxo-issue-chip { grid-column: 1 / -1; grid-row: 3; }
  .cxo-columns, .cxo-pair { grid-template-columns: minmax(0, 1fr); }
  .cxo-columns { gap: 0; }
  .cxo-columns .cxk-card { margin-bottom: var(--sp-4); }
  .cxo-row { grid-template-columns: 96px minmax(0, 1fr) 36px; }
  .cxo-page-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: var(--sp-1); }
  .cxo-page-link { grid-column: 1 / -1; }
  .cxo-empty .ui-empty { margin: 64px var(--sp-3) 0; }
}
@media (pointer: coarse) {
  .cxo-stat-link, .cxo-top-all, .cxo-page-link, .cxo-failures-link, .cxo-log-ref { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxo-issue, .cxo-dest, a.cxo-row { min-height: var(--h-touch); }
}
`;var Za=`
.cxq-manual { min-width: 0; }
.cxq-manual .cxq-step { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxq-manual .cxq-step > .cxc-heading { margin-bottom: 0; }
.cxq-manual .ui-form { min-width: 0; }
.cxq-manual .ui-form > .ui-btn { align-self: flex-start; }
.cxq-manual .cxq-address-tools { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2); }
.cxq-manual .cxq-saved { margin: var(--sp-1) 0 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-saved:empty { display: none; }
.cxq-manual .cxq-note { margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-note[hidden] { display: none; }
.cxq-manual .cxq-limit:empty { display: none; }
.cxq-manual .cxq-links { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-5); margin: 0; }
.cxq-manual .cxq-install { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxq-manual .cxq-install > .ui-btn { align-self: flex-start; }
.cxq-manual .cxq-panel { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
.cxq-manual .cxq-panel[hidden] { display: none; }
.cxq-manual .cxq-panel .ui-code-scroll { white-space: pre-wrap; overflow-wrap: anywhere; }
.cxq-manual .cxq-panel-agent .ui-code-scroll { box-sizing: border-box; max-height: calc(24px + 12 * 20px); background: linear-gradient(var(--raised) 30%, transparent) 0 0 / 100% 28px no-repeat local, linear-gradient(transparent, var(--raised) 70%) 0 100% / 100% 28px no-repeat local, radial-gradient(farthest-side at 50% 0, var(--scroll-cue), transparent) 0 0 / 100% 10px no-repeat scroll, radial-gradient(farthest-side at 50% 100%, var(--scroll-cue), transparent) 0 100% / 100% 10px no-repeat scroll; --scroll-cue: color-mix(in srgb, var(--text) 28%, transparent); }
.cxq-manual .ui-field .ui-field-row { display: contents; }
.cxq-manual .ui-field .ui-field-label { order: 0; }
.cxq-manual .ui-field .ui-field-control { order: 1; }
.cxq-manual .ui-field .ui-field-hint { order: 2; text-align: left; }
.cxq-manual .ui-field .field-error { order: 3; }
.cxq-manual .ui-field .cxq-saved { order: 4; }
@media (max-width: 640px), (pointer: coarse) {
  .cxq-manual .ui-field-readonly .ui-field-control { flex-direction: column; align-items: stretch; border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--raised); }
  .cxq-manual .ui-field-readonly .ui-field-control:focus-within { border-color: var(--text); }
  .cxq-manual .ui-field-readonly .ui-field-input { padding-inline: 10px; border: 0; background: transparent; font-size: clamp(10px, 2.8vw, 12px); }
  .cxq-manual .ui-field-readonly .ui-copy { position: static; align-self: flex-end; margin: 0 6px 6px 0; transform: none; }
}
.cxq-manual .cxq-agent-line { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-failure { margin: 0; color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-failure:empty { display: none; }
.cxq-manual .cxq-body { margin: 0; color: var(--text); font: 15px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-live-line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin: 0; color: var(--text-muted); font: 13px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxq-manual .cxq-live-line.live { color: var(--signal-text); }
.cxq-manual .cxq-sprite { display: inline-flex; flex: none; color: var(--text-muted); }
.cxq-manual .cxq-sprite .agent-testo { color: var(--text-muted); }
.cxq-manual .cxq-elapsed { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.cxq-manual .cxq-blocked:empty, .cxq-manual .cxq-diag:empty, .cxq-manual .cxq-analysis:empty { display: none; }
.cxq-manual .cxq-blocked { display: flex; flex-direction: column; gap: var(--sp-2); }
.cxq-manual .cxq-blocked .ui-notice { flex-wrap: wrap; }
.cxq-manual .cxq-added { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxq-manual .cxq-added:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.cxq-manual .cxq-diag { display: flex; flex-direction: column; gap: var(--sp-1); }
.cxq-manual .cxq-diag-reason { margin: 0; color: var(--danger); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-diag-fix { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-hint { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxq-manual .cxq-hint:empty { display: none; }
`;var es=`
.cxp-canvas { --cxc-paper-width: 508px; }
.cxp-canvas .cxc-paper { display: flex; flex-direction: column; gap: var(--sp-5); }
.cxp-canvas .cxc-paper > * { min-width: 0; }
.cxp-canvas .cxc-heading { margin-bottom: 0; }
.cxp-canvas .cxc-title { font-size: 28px; }

.cxp-body { margin: 0; color: var(--text); font: 15px / 1.6 var(--font-sans); overflow-wrap: anywhere; }
.cxp-hint { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }

.cxp-options { display: flex; flex-direction: column; gap: var(--sp-3); margin: 0; padding: 0; list-style: none; }
.cxp-option { display: block; box-sizing: border-box; width: 100%; min-height: 96px; margin: 0; padding: var(--sp-4) var(--sp-5); border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--bg); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color var(--dur-1) var(--ease), background var(--dur-1) var(--ease); }
.cxp-option:hover { border-color: var(--text-muted); background: var(--surface); }
.cxp-option-primary { padding: calc(var(--sp-4) - 1px) calc(var(--sp-5) - 1px); border: 2px solid var(--text); }
.cxp-option-primary:hover { border-color: var(--text); }
.cxp-option-title { display: block; color: var(--text); font: 700 14px / 1.5 var(--font-mono); overflow-wrap: anywhere; }
.cxp-option-tag { margin-left: var(--sp-1); color: var(--text-muted); font-weight: 400; }
.cxp-option-body { display: block; margin-top: var(--sp-1); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxp-limit:empty { display: none; }
.cxp-limit { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); overflow-wrap: anywhere; }
.cxp-limit:not(:empty) { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-4); }
.cxp-option-off, .cxp-option-off:hover { border-color: var(--line); background: var(--bg); opacity: 0.5; cursor: not-allowed; }
.cxp-option-off.cxp-option-primary, .cxp-option-off.cxp-option-primary:hover { border-width: 1px; padding-block: var(--sp-4); padding-inline: var(--sp-5); }

.cxp-agent { display: flex; flex-direction: column; gap: var(--sp-5); min-width: 0; }
.cxp-step { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxp-code { margin: 0; }
.cxp-code .ui-code-scroll { white-space: pre-wrap; overflow-wrap: anywhere; overflow-x: auto; }

.cxp-checklist { min-width: 0; padding: var(--sp-3) var(--sp-4) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxp-checklist-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 var(--sp-3); margin: 0 0 var(--sp-2); color: var(--text-muted); font: 600 12px / 1.4 var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cxp-steps { margin: 0; padding: 0; list-style: none; }
.cxp-item { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--sp-2); min-width: 0; margin: 0; padding: var(--sp-1) 0; color: var(--text-muted); font: 13px / 1.6 var(--font-mono); overflow-wrap: anywhere; }
.cxp-checklist-head > span { white-space: nowrap; }
.cxp-item:not(.cxp-next) { display: grid; grid-template-columns: 1.5ch minmax(0, 1fr) auto; align-items: baseline; column-gap: var(--sp-2); }
.cxp-item[data-state="now"], .cxp-item[data-state="done"] { color: var(--text); }
.cxp-glyph { flex: none; width: 1.5ch; text-align: center; }
.cxp-text { min-width: 0; }
.cxp-checklist .connect-done { color: var(--signal-text); }
.cxp-checklist .cxp-bad { color: var(--danger); }
.cxp-sprite { display: inline-flex; align-self: center; flex: none; }
.cxp-checklist .agent-testo { color: var(--signal-text); }
.cxp-checklist .agent-testo[data-still] .testo-think { animation: none; }
.cxp-item .ui-copy { margin-left: var(--sp-2); }

.cxp-stalled:empty { display: none; }
.cxp-stalled a { color: var(--text); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }

.cxp-links { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-5); margin: 0; font: 12.5px / 1.4 var(--font-mono); }

.cxp-moment { position: relative; min-width: 0; }
.cxp-moment .moment-card { max-width: 100%; }
.cxp-moment .moment-headline:focus-visible { outline-color: transparent; }

@media (pointer: coarse) {
  .cxp-links .ui-btn { display: inline-flex; align-items: center; min-height: var(--h-touch); }
  .cxp-moment .moment-dismiss { width: var(--h-touch); height: var(--h-touch); }
}

@media (max-width: 1023px) {
  .cxp-canvas .cxc-title { font-size: 24px; }
}

@media (max-width: 640px) {
  .cxp-option { padding-inline: var(--sp-4); }
  .cxp-option-off.cxp-option-primary { padding-inline: var(--sp-4); }
  .cxp-option-primary { padding-inline: calc(var(--sp-4) - 1px); }
}
`;var ts=`
.cxa-ai { box-sizing: border-box; min-width: 0; }
.cxa-ai [hidden] { display: none; }
.cxa-ai a { color: var(--text); }

.cxa-ai-body { min-width: 0; }
.cxa-ai .ui-form > .cxk-card { margin: 0; }
.cxa-ai .ui-form > .ui-btn { align-self: flex-start; }
.cxa-ai-row { display: grid; grid-template-columns: minmax(120px, 200px) minmax(0, 1fr); gap: var(--sp-2) var(--sp-4); align-items: start; padding: var(--sp-3) 0; border-top: 1px solid var(--line); }
.cxa-ai-row:first-child { padding-top: 0; border-top: 0; }
.cxa-ai-label { padding-top: 10px; color: var(--text); font: 14px / 1.4 var(--font-sans); }
.cxa-ai-mono { font: 600 var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxa-ai-control { min-width: 0; }
.cxa-ai-current { margin: var(--sp-1) 0 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cxa-ai-note { margin: var(--sp-3) 0 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxa-ai-line { margin: 0 0 var(--sp-2); color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxa-ai-line + .cxa-ai-line { margin-top: 0; }
.cxa-ai .cxa-link, .cxa-ai .coding-workflow a { color: var(--text); text-decoration: underline; text-decoration-color: var(--line-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.cxa-ai .cxa-link:hover, .cxa-ai .coding-workflow a:hover { text-decoration-color: var(--text); }
.cxa-ai .cxk-card-heading { font: 640 16px / 1.3 var(--font-sans); }

.cxa-select, .cxa-ai input.cxa-ai-name, .cxa-ai-instructions, .cxa-ai-fixes .coding-field input, .cxa-ai-fixes .coding-field textarea { box-sizing: border-box; width: 100%; max-width: 100%; min-height: var(--h-input); padding: 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background-color: var(--surface); color: var(--text); font-family: var(--font-sans); font-size: var(--fs-input); line-height: 1.4; transition: border-color var(--dur-1) var(--ease); }
.cxa-select { padding-right: 32px; text-overflow: ellipsis; }
.cxa-ai-instructions, .cxa-ai-fixes .coding-field textarea { padding: 10px 12px; min-height: 80px; resize: vertical; }
.cxa-select:hover, .cxa-ai input.cxa-ai-name:hover, .cxa-ai-instructions:hover, .cxa-ai-fixes .coding-field input:hover, .cxa-ai-fixes .coding-field textarea:hover { border-color: var(--text-muted); }
.cxa-select:focus, .cxa-ai input.cxa-ai-name:focus, .cxa-ai-instructions:focus, .cxa-ai-fixes .coding-field input:focus, .cxa-ai-fixes .coding-field textarea:focus { border-color: var(--text); }

.cxa-ai-advanced { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.cxa-ai-advanced > .cxk-disclosure { padding: var(--sp-3) 24px; }
.cxa-ai-advanced > .cxk-disclosure + .cxk-disclosure { border-top: 1px solid var(--line); }
.cxa-ai-subheading { margin: var(--sp-5) 0 var(--sp-2); color: var(--text); font: 640 14px / 1.4 var(--font-sans); letter-spacing: normal; }
.cxa-ai-list { display: flex; flex-direction: column; gap: var(--sp-3); margin-top: var(--sp-3); }
.cxa-ai-category-role, .cxa-ai-fix-role { display: grid; gap: var(--sp-3); min-width: 0; padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--bg); }
.cxa-ai-role-head { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: var(--sp-2); align-items: start; }
.cxa-ai-field { display: grid; gap: var(--sp-1); min-width: 0; }
.cxa-ai-field-label { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxa-ai-add { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); margin-top: var(--sp-3); }
.cxa-ai-add input.cxa-ai-name { flex: 1 1 200px; width: auto; }
.cxa-ai-routing { display: flex; flex-direction: column; }
.cxa-ai-routing .cxa-ai-row { padding: var(--sp-2) 0; }
.cxa-ai-routing .cxa-ai-label { padding-top: 10px; }

.cxa-ai-fixes .coding-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-3); }
.cxa-ai-fixes .coding-field { display: grid; gap: var(--sp-1); min-width: 0; color: var(--text); font: 12px / 1.4 var(--font-mono); }
.cxa-ai-fixes .coding-field > span { font-weight: 600; }
.cxa-ai-fixes .coding-wide { grid-column: 1 / -1; }
.cxa-ai-fixes .coding-auto { display: flex; flex-wrap: wrap; gap: var(--sp-3); margin: 0; padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); }
.cxa-ai-fixes .coding-auto legend { padding: 0 var(--sp-1); color: var(--text); font: 600 12px / 1.4 var(--font-mono); }
.cxa-ai-fixes .coding-auto label { display: flex; align-items: center; gap: var(--sp-2); color: var(--text); font: 12px / 1.4 var(--font-mono); }
.cxa-ai-fixes .coding-auto input { width: 16px; height: 16px; accent-color: var(--text); }
.cxa-ai-fixes .coding-auto .coding-auto-warning { flex-basis: 100%; margin: 0; color: var(--text); font: 13px / 1.5 var(--font-sans); }
.cxa-ai-fixes .coding-note { margin: 0; color: var(--text-muted); font: 12px / 1.6 var(--font-sans); }
.cxa-ai-fixes .coding-workflow { margin-top: var(--sp-5); padding-top: var(--sp-4); border-top: 1px solid var(--line); }
.cxa-ai-fixes .coding-workflow h4 { margin: 0 0 var(--sp-2); color: var(--text); font: 640 14px / 1.4 var(--font-sans); }
.cxa-ai-fixes .coding-workflow p { margin: 0; color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cxa-ai-fixes .coding-workflow-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); margin-block: var(--sp-3); }
.cxa-ai-fixes .coding-workflow pre { box-sizing: border-box; max-width: 100%; max-height: 260px; margin: var(--sp-3) 0 0; padding: var(--sp-3); overflow: auto; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); color: var(--text); font: 12px / 1.5 var(--font-mono); white-space: pre; }
.cxa-ai-fixes .btn-small { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: var(--h-control-sm); padding: 0 12px; border: 1px solid var(--field-line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-ui); font-weight: var(--fw-ui); line-height: var(--lh-ui); text-transform: lowercase; cursor: pointer; }
.cxa-ai-fixes .btn-small:hover { border-color: var(--text); }
.cxa-ai-fixes .btn-small:disabled { border-color: var(--line); background: var(--raised); color: var(--text-faint); cursor: not-allowed; }

@media (max-width: 640px) {
  .cxa-ai-row { grid-template-columns: minmax(0, 1fr); }
  .cxa-ai-label { padding-top: 0; }
  .cxa-ai-role-head { grid-template-columns: minmax(0, 1fr); }
  .cxa-ai-fixes .coding-fields { grid-template-columns: minmax(0, 1fr); }
  .cxa-ai-fixes .coding-wide { grid-column: auto; }
  .cxa-ai-advanced > .cxk-disclosure { padding: var(--sp-3) var(--sp-4); }
}

@media (pointer: coarse) {
  .cxa-ai-fixes .btn-small { min-height: var(--h-touch); }
  .cxa-ai-fixes .coding-auto input { width: 20px; height: 20px; }
}
`;var rs=`
.cxw-page { box-sizing: border-box; min-width: 0; max-width: 1040px; }
.cxw-page [hidden] { display: none; }
.cxw-body { min-width: 0; }
.cxw-layout { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.cxw-main { display: contents; }
.cxw-main > .cxk-card { order: 2; margin: 0; }
.cxw-aside { order: 1; min-width: 0; }
.cxw-draft { margin: 0 0 0 auto; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cxw-draft:empty { display: none; }
.cxw-page .cxk-card[data-dirty="true"] { border-color: var(--line-strong); }

.cxw-pro-note { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-3); margin: 0 0 var(--sp-4); }
.cxw-pro-text { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxw-pro-note a { color: var(--text); }

.cxw-page .ui-tabs { margin-bottom: var(--sp-5); }
.cxw-page [role="tabpanel"] { min-width: 0; }
.cxw-page [role="tabpanel"]:focus-visible { outline-offset: 2px; }
.cxw-panel-body { container: cxw-panel / inline-size; display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2); min-width: 0; }
.cxw-panel-body > * { max-width: 100%; }
.cxw-intro { margin: 0 0 var(--sp-3); color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxw-label { display: flex; align-items: baseline; gap: var(--sp-2); margin-top: var(--sp-4); }
.cxw-label-text { color: var(--text); font: var(--fw-ui) var(--fs-ui) / var(--lh-ui) var(--font-mono); }
.cxw-label .tag { color: var(--text-muted); }

.cxw-launchers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-3); width: 100%; }
.cxw-launcher { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-1); box-sizing: border-box; min-width: 0; padding: var(--sp-2) var(--sp-2) var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cxw-launcher:hover { border-color: var(--text-muted); }
.cxw-launcher[aria-pressed="true"] { border-color: var(--text); background: var(--surface); box-shadow: 0 0 0 1px var(--text); }
.cxw-launcher-art { position: relative; align-self: stretch; height: 96px; overflow: hidden; isolation: isolate; contain: paint; border-radius: var(--r-sm); pointer-events: none; }
.cxw-launcher-name { font: 600 13px / 1.4 var(--font-sans); }
.cxw-launcher-note { color: var(--text-muted); font: 12px / 1.4 var(--font-sans); overflow-wrap: anywhere; }

.cxw-swatches { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.cxw-swatch { box-sizing: border-box; width: 28px; height: 28px; padding: 0; border: 1px solid var(--field-line); border-radius: 50%; background: var(--swatch); cursor: pointer; }
.cxw-swatch[aria-pressed="true"] { outline: 2px solid var(--text); outline-offset: 3px; }
.cxw-swatch:focus-visible, .cxw-swatch[aria-pressed="true"]:focus-visible { outline: 2px solid var(--focus); outline-offset: 5px; box-shadow: 0 0 0 2px var(--bg); }
.cxw-page .ui-field { width: 100%; max-width: 360px; }
.cxw-page .cxk-toggle-label { color: var(--text); font: 14px / 1.5 var(--font-sans); }
.cxw-member-note { margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }

.cxw-tags { display: flex; flex-direction: column; gap: var(--sp-3); width: 100%; }
.cxw-tag-list { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin: 0; padding: 0; list-style: none; }
.cxw-tag { display: inline-flex; align-items: center; gap: var(--sp-1); padding: 2px var(--sp-1) 2px var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-xs); background: var(--raised); color: var(--text-soft); font: 12px / 1.4 var(--font-mono); }
.cxw-tag-remove { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 24px; min-height: 24px; padding: 0; border: 0; border-radius: var(--r-xs); background: transparent; color: var(--text-muted); font: 12px / 1 var(--font-mono); cursor: pointer; }
.cxw-tag-remove:hover { color: var(--text); }
.cxw-tag-add { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--sp-3); }
.cxw-tag-add .ui-field { flex: 1 1 200px; width: auto; }
.cxw-tag-add > .ui-btn { margin-top: calc(var(--fs-ui) * var(--lh-ui) + 6px + (var(--h-input) - var(--h-control-sm)) / 2); }

.cxw-guide { display: flex; flex-direction: column; gap: var(--sp-2); box-sizing: border-box; width: 100%; margin-top: var(--sp-4); padding: var(--sp-3) var(--sp-4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxw-guide-line { margin: 0; color: var(--text); font: 13px / 1.5 var(--font-sans); }
.cxw-guide-muted { color: var(--text-muted); }

.cxw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
.cxw-actions [hidden] { display: none; }
.cxw-hint { flex-basis: 100%; margin: 0; color: var(--text-muted); font: 14px / 1.5 var(--font-sans); }
.cxw-hint:empty { display: none; }

.cxw-preview { box-sizing: border-box; display: flex; flex-direction: column; min-width: 0; padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--raised); }
.cxw-preview-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2); }
.cxw-preview-heading { margin: 0; font: 600 13px / 1.4 var(--font-mono); color: var(--text); }
.cxw-preview-title { display: none; }
.cxw-preview-toggle { display: inline-flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; min-height: 32px; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.cxw-chevron { display: inline-block; transition: transform var(--dur-1) var(--ease); }
.cxw-preview-toggle[aria-expanded="true"] .cxw-chevron { transform: rotate(90deg); }
.cxw-preview-body { display: flex; flex-direction: column; align-items: stretch; gap: var(--sp-3); min-height: 0; margin-top: var(--sp-3); }
.cxw-preview-body > .ui-segmented { align-self: center; }
.cxw-frame { --cxw-frame-max: min(640px, max(420px, calc(100dvh - var(--h-topbar) - var(--h-statusbar) - var(--sp-8)))); position: static; box-sizing: border-box; width: 100%; height: var(--cxw-frame-max); margin-inline: auto; overflow: hidden; isolation: isolate; contain: paint; border-radius: var(--r-sm); background: var(--bg); }
.cxw-frame > div { width: 125% !important; height: 125% !important; transform: scale(0.8); transform-origin: 0 0; }
.cxw-frame[data-device="mobile"] { max-width: 312px; }
.cxw-frame[data-stage="welcome"] { height: min(200px, var(--cxw-frame-max)); }
.cxw-frame[data-stage="consent"] { height: min(420px, var(--cxw-frame-max)); }
.cxw-frame[data-stage="compose"] { height: min(500px, var(--cxw-frame-max)); }
.cxw-frame[data-stage="success"] { height: min(600px, var(--cxw-frame-max)); }
.cxw-caption, .cxw-note { margin: 0; color: var(--text-muted); font: 12px / 1.4 var(--font-mono); text-align: center; overflow-wrap: anywhere; }
.cxw-note { font-family: var(--font-sans); }

@media (min-width: 1100px) {
  .cxw-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(340px, 420px); align-items: start; gap: var(--sp-6); }
  .cxw-main { display: block; min-width: 0; }
  .cxw-main > .cxk-card { order: 0; }
  .cxw-aside { order: 0; position: sticky; top: calc(var(--h-topbar) + var(--sp-4)); }
  .cxw-preview { height: min(840px, max(320px, calc(100dvh - var(--h-topbar) - var(--h-statusbar) - var(--sp-8)))); }
  .cxw-preview-title { display: inline; }
  .cxw-preview-toggle { display: none; }
  .cxw-preview-body, .cxw-preview-body[hidden] { display: flex; flex: 1 1 0; gap: var(--sp-2); }
  .cxw-frame, .cxw-frame[data-stage] { flex: 1 1 0; height: auto; min-height: 0; }
}

@container cxw-panel (max-width: 527px) {
  .cxw-launchers { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 640px) {
  .cxw-launcher-note { display: none; }
  .cxw-page .ui-field-input { font-size: 16px; }
}

@media (pointer: coarse) {
  .cxw-swatch { width: 44px; height: 44px; }
  .cxw-tag-remove { min-width: 44px; min-height: 44px; }
  .cxw-launcher { min-height: 44px; }
  .cxw-preview-toggle { min-height: 44px; }
  .cxw-actions .ui-btn { min-height: 44px; }
}

@media (max-width: 400px) {
  .cxw-launcher-name { font-size: 12px; overflow-wrap: anywhere; }
}
`;var ns=[da,ca,Ga,Ua,Xa,Va,Qa,qa,ts,rs,ja,Wa,Ka,Ja,es,Za].join(`
`);var Wd="100";function Lt(e,t,r,n="cxk-brief-link"){let o=i("a",{class:n,href:e});return o.setAttribute("data-cx-nav","exact"),o.append(i("span",{class:"cxk-brief-num",text:String(t)}),document.createTextNode(` ${r}`)),o}function Vd(e,t){let r=i("a",{class:"cxk-brief-link agent-brief",href:e});r.setAttribute("data-cx-nav","exact");let n=t.fixes===1?"fix":"fixes",o=i("span",{class:"cxk-brief-num",text:String(t.fixes)});return t.fixAgents.length===0?(r.append(o,document.createTextNode(` ${n} proposed`)),r):(r.append(document.createTextNode(t.fixAgents.length===1?`${t.fixAgents[0]} proposed `:"Agents proposed "),o,document.createTextNode(` ${n}`)),r)}function os(e,t){return!e||!e.since||e.newReports<=0||Number.isNaN(Date.parse(e.since))?null:{label:ma(e.since,t),reports:e.newReports,issues:e.newIssues}}function Yd(e,t,r){e.append(document.createTextNode(`Since ${t.label}: `),Lt(r.reports,t.reports,t.reports===1?"new report":"new reports"),document.createTextNode(". ")),t.issues>0&&e.append(document.createTextNode(t.reports===1?"It is in ":"They are in "),Lt(r.issues,t.issues,t.issues===1?"issue":"issues"),document.createTextNode(". "))}function kn(e,t,r){let n=i("p",{class:"cxk-brief"});if(e.issues===0)return n.textContent="No open issues.",n;let o=e.reports===1?"report":"reports",a=e.issues===1?"issue":"issues";return r&&r.reports===e.reports&&r.issues===e.issues?n.append(document.createTextNode(`Since ${r.label}: `),Lt(t.reports,r.reports,r.reports===1?"new report":"new reports"),document.createTextNode(" in "),Lt(t.issues,r.issues,a),document.createTextNode(".")):(r&&Yd(n,r,t),n.append(Lt(t.reports,e.reports,o),document.createTextNode(", grouped into "),Lt(t.issues,e.issues,a),document.createTextNode("."))),e.critical===0&&e.high===0?n.append(document.createTextNode(" Nothing critical or high.")):(n.append(document.createTextNode(" ")),e.critical>0&&n.append(Lt(t.critical,e.critical,"critical","cxk-brief-link cxk-brief-critical")),e.critical>0&&e.high>0&&n.append(document.createTextNode(", ")),e.high>0&&n.append(Lt(t.high,e.high,"high","cxk-brief-link cxk-brief-high")),n.append(document.createTextNode("."))),e.fixes>0&&n.append(document.createTextNode(" "),Vd(t.fixes,e),document.createTextNode(".")),n}async function Sn(e,t){let[r,n]=await Promise.all([Ie({project:e,status:"open",perPage:"1"},t),Ie({project:e,status:"open",fix:"proposed",perPage:Wd},t)]),o=new Set;for(let a of n.items){let s=ct(a.fix_client,a.fix_agent);s&&o.add(s)}return{issues:r.total,reports:r.reportTotal,critical:r.stats.bySeverity.critical??0,high:r.stats.bySeverity.high??0,fixes:n.total,fixAgents:Array.from(o).sort()}}function En(e){return Ze(`/api/issues/${encodeURIComponent(e)}/fixes`)}function is(e){return Ze("/api/fixes/recent",{...e.project?{project:e.project}:{},...e.limit?{limit:String(e.limit)}:{}})}function as(e,t){return Ze(`/api/issues/${encodeURIComponent(e)}/fixes`,void 0,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(t)})}var Xd={github:!1,linear:!1};async function bo(e,t){try{return await e}catch(r){if(r instanceof W)throw r;return t}}function yo(e){return bo(Promise.all([Jt(),Qt(e),Zt(e)]).then(([t,r,n])=>({github:!!(t.github&&r.repo),linear:!!(t.linear&&(n.teamId||t.linear.teamId))})),Xd)}async function Jd(e){return(await Mi(e)).status==="installed"}async function wo(e){let t;if(e.submission)t=e.submission;else try{t=await ft(e.id)}catch(c){if(c instanceof Fe&&c.status===404)return{kind:"missing"};throw c}let r=t.issue,[n,o,a,s,l]=await Promise.all([r?at(r.id):Promise.resolve(null),r?En(r.id).then(c=>c.fixes):Promise.resolve([]),yo(t.projectId),e.isMember?Promise.resolve(!1):bo(Jd(t.projectId),!1),r?bo(Wr(r.id).then(c=>c.roles),[]):Promise.resolve([])]);return{kind:"loaded",load:{submission:t,detail:n,fixes:o,trackers:a,codingWorkflow:s,roles:l}}}var Qd=[[/\bEdg(?:e|A|iOS)?\/(\d+)/,"Edge"],[/\bOPR\/(\d+)/,"Opera"],[/\bSamsungBrowser\/(\d+)/,"Samsung Internet"],[/\b(?:Firefox|FxiOS)\/(\d+)/,"Firefox"],[/\b(?:Chrome|CriOS)\/(\d+)/,"Chrome"],[/\bVersion\/(\d+)[^]*\bSafari\//,"Safari"]],Zd=[[/iPhone|iPad|iPod/,"iOS"],[/Android/,"Android"],[/Windows/,"Windows"],[/CrOS/,"ChromeOS"],[/Macintosh|Mac OS X/,"macOS"],[/Linux|X11/,"Linux"]];function Tn(e){let t=e??"";for(let[r,n]of Qd){let o=r.exec(t);if(o)return`${n} ${o[1]}`}return null}function ss(e){let t=e??"";for(let[r,n]of Zd)if(r.test(t))return n;return null}function In(e){let t=Number(e.viewport?.width),r=Number(e.viewport?.height);return t>0&&r>0?`${t}\xD7${r}`:null}function gt(e){return Number.isNaN(Date.parse(e))?null:`${De(e)}, ${nr(e)}`}function ls(e){return Number.isNaN(Date.parse(e))?null:xa(e)}var ep=2,tp=2,rp="M682.",cs=/^(\d+(?:\.\d+)?)x$/,np="Session replay of the page when the report was sent",Ln=new WeakMap;function op(e){let t=e;return typeof t=="object"&&t!==null&&t.type===ep&&typeof t.tagName=="string"&&t.tagName.toLowerCase()==="base"}function ps(e){if(typeof e!="object"||e===null)return e;let t=e;if(!Array.isArray(t.childNodes))return e;let r=t.childNodes.filter(o=>!op(o)).map(ps);return r.length===t.childNodes.length&&r.every((o,a)=>o===t.childNodes[a])?e:{...t,childNodes:r}}function ip(e){if(typeof e!="object"||e===null)return e;let t=e;if(t.type!==tp||typeof t.data!="object"||t.data===null)return e;let r=t.data,n=ps(r.node);return n===r.node?e:{...t,data:{...r,node:n}}}function us(e){return e.querySelector(".rr-controller__btns")}function ap(e){let t=us(e)?.firstElementChild;return t instanceof HTMLButtonElement?t:null}function fs(e){return(e.querySelector("path")?.getAttribute("d")??"").startsWith(rp)}function ds(e){let t=us(e);if(t){let r=Array.from(t.children).filter(a=>a instanceof HTMLButtonElement),n=r[0];n&&n.setAttribute("aria-label",fs(n)?"Pause":"Play");for(let a of r){let s=cs.exec((a.textContent??"").trim());s&&(a.setAttribute("aria-label",`Speed ${s[1]}x`),a.setAttribute("aria-pressed",String(a.classList.contains("active"))))}let o=r[r.length-1];o&&o!==n&&!cs.test((o.textContent??"").trim())&&o.setAttribute("aria-label","Full screen"),t.querySelector('.switch input[type="checkbox"]')?.setAttribute("aria-label","Skip inactive periods")}e.querySelector("iframe")?.setAttribute("title",np)}async function ms(e,t,r){Ln.get(e)?.disconnect();let n=t.map(ip),{mountReplay:o}=await $e(ze.replay);if(!e.isConnected)return!1;e.replaceChildren(),o(e,n,r),ds(e);let a=new MutationObserver(()=>{if(!e.isConnected){a.disconnect();return}ds(e)});return a.observe(e,{childList:!0,subtree:!0,attributes:!0,attributeFilter:["class","d"]}),Ln.set(e,a),!0}function ko(e){let t=ap(e);t&&fs(t)&&t.click()}function So(e){Ln.get(e)?.disconnect(),Ln.delete(e),ko(e),e.replaceChildren()}var Eo=["console","screenshot","replay","context"],sp=2;function To(e){return Array.isArray(e.context.console)?e.context.console:[]}function An(e,t){let r=[],n=new Set,o=a=>{n.has(a.id)||(n.add(a.id),r.push(a))};for(let a of e.detail?.occurrences??[])o({id:a.id,createdAt:a.createdAt,context:a.context});o({id:e.submission.id,createdAt:e.submission.created_at,context:e.submission.context});for(let a of t.values())o(a);return r}function lp(e,t){let r=e.detail?.issue.representativeSubmissionId??null;return r&&t.some(n=>n.id===r)?r:e.submission.id}function Cn(e){return i("p",{class:"cxe-evidence-empty",text:e})}function cp(e){let t=e.level==="warning"?"warn":e.level,r=t==="error"||t==="warn"?t:"log",n=ls(e.time),o=i("div",{class:`cxe-line cxe-line-${r}`});if(n){let s=i("time",{class:"cxe-time",text:n});s.setAttribute("datetime",e.time),o.append(s)}let a=i("span",{class:"cxe-text"});return r!=="log"&&(a.append(i("span",{class:"sr-only",text:r==="error"?"error ":"warning "})),r==="error"&&a.append(i("span",{class:"cxe-mark","aria-hidden":"true",text:"\u2717 "}))),a.append(document.createTextNode(e.text)),o.append(a),o}function dp(e){let t=[];e.url&&t.push(["page",e.url]);let r=Tn(e.userAgent),n=ss(e.userAgent),o=[r,n].filter(Boolean).join(" \xB7 ")||e.userAgent;o&&t.push(["browser",o]);let a=In(e);return a&&t.push(["viewport",a]),e.language&&t.push(["language",e.language]),t}function Io(e){let{root:t,signal:r}=e,n=e.data,o=new Map,a=new Map,s=lp(n,An(n,o)),l=null,c=null,d="",p="",m=0,u=i("p",{class:"cxe-evidence-caption"});u.setAttribute("tabindex","-1"),u.setAttribute("role","status"),u.setAttribute("aria-live","polite"),u.setAttribute("aria-atomic","true");let x=i("div",{class:"cxe-evidence-head"},[i("p",{class:"ui-eyebrow",text:"evidence"}),u]),S=i("div",{class:"cxe-evidence-tabs"}),f=i("div",{class:"cxe-evidence-status"}),I={console:i("div",{class:"cxe-panel cxe-console"}),screenshot:i("div",{class:"cxe-panel cxe-shot-panel"}),replay:i("div",{class:"cxe-panel cxe-replay-panel"}),context:i("div",{class:"cxe-panel cxe-context"})},g=Cn("This report has no session replay.");I.replay.append(g);let v=i("section",{class:"cxe-evidence","aria-label":"evidence"},[x,S,f,...Eo.map(A=>I[A])]),E=()=>{f.replaceChildren(),f.removeAttribute("role")},w=(A,q)=>{let T=i("p",{class:"cxe-evidence-failure",text:A});return T.append(" ",F({label:"retry",variant:"link",size:"dense",onClick:q})),T},R=async A=>{A.state="loading";let q=Cn("Loading session replay\u2026");q.setAttribute("role","status"),A.node.replaceChildren(q);let T=()=>{A.state="error";let $=w("Couldn't load the session replay.",()=>{R(A)});$.setAttribute("role","alert"),A.node.replaceChildren($)},H;try{H=await ki(A.id)}catch($){if(r.aborted)return;if($ instanceof W){A.state="idle",A.node.replaceChildren(),e.onAuthError();return}T();return}if(!r.aborted){if(!Array.isArray(H)||H.length<sp){A.state="ready",A.node.replaceChildren(Cn("This session replay has no recorded activity."));return}try{let $=await ms(A.node,H,t);if(r.aborted)return;A.state=$?"ready":"idle"}catch($){if(r.aborted)return;if($ instanceof jt){A.state="error",A.node.replaceChildren(yr());return}So(A.node),T()}}},j=()=>{let A=An(n,o);return A.find(q=>q.id===s)??A[0]},B=()=>{if(r.aborted)return;let A=j();if(!A.context.replayRef)return;let q=a.get(A.id);q||(q={id:A.id,node:i("div",{class:"cxe-replay"}),state:"idle"},a.set(A.id,q),I.replay.append(q.node)),q.state==="idle"&&R(q)},U=A=>{l=A,A==="replay"&&B()},V=A=>{let{context:q}=A;return JSON.stringify([A.id,A.createdAt,To(A).length,q.screenshotRef??null,q.replayRef??null,q.userAgent??null,q.url??null,q.viewport??null,q.language??null])},re=A=>{let q=V(A);q!==p&&(p=q,K(A)),g.hidden=!!A.context.replayRef;for(let T of a.values()){let H=T.id!==A.id;H&&!T.node.hidden&&ko(T.node),T.node.hidden=H}},K=A=>{let q=To(A);if(I.console.replaceChildren(...q.map(cp)),A.context.screenshotRef){let T=gt(A.createdAt),H=i("img",{class:"cxe-shot",alt:T?`Screenshot from the report sent ${T}`:"Screenshot from the report"});H.setAttribute("src",to(A.id)),H.setAttribute("loading","lazy");let $=i("a",{class:"cxe-shot-link"},[H]);$.setAttribute("href",to(A.id)),$.setAttribute("target","_blank"),$.setAttribute("rel","noopener"),I.screenshot.replaceChildren($)}else I.screenshot.replaceChildren(Cn("This report has no screenshot."));I.context.replaceChildren(fn(dp(A.context)))},ee=()=>{let A=An(n,o),q=A.find(J=>J.id===s)??A[0];s=q.id;let T={console:To(q).length,screenshot:A.filter(J=>J.context.screenshotRef).length,replay:A.filter(J=>J.context.replayRef).length,context:0},H=Eo.filter(J=>J==="context"||T[J]>0),$=l&&H.includes(l)?l:H[0];l=$;let se=H.map(J=>J==="context"?{id:J,label:J}:{id:J,label:J,count:T[J]}),pe=se.map(J=>`${J.id}:${J.count??""}`).join("|"),ue=c?.tabs.findIndex(J=>J===t.activeElement)??-1,be=ue>=0?d.split("|")[ue]?.split(":")[0]:null;if(u.textContent=gt(q.createdAt)?`from report ${gt(q.createdAt)}`:"",re(q),c&&pe===d)c.select($);else{for(let he of Eo)H.includes(he)||(I[he].hidden=!0);c=ua({kind:"panels",label:"evidence",idPrefix:"cxe-evidence",items:se,selected:$,panels:I,onSelect:he=>U(he)}),d=pe,S.replaceChildren(c.root);let J=be?c.tabs[H.indexOf(be)]??null:null;J&&J.focus()}$==="replay"&&B()},oe=A=>{let q=++m;E(),ft(A).then(T=>{r.aborted||q!==m||(o.set(A,{id:A,createdAt:T.created_at,context:T.context}),s=A,ee())},T=>{if(!(r.aborted||q!==m)){if(T instanceof W){e.onAuthError();return}f.setAttribute("role","alert"),f.replaceChildren(w("Couldn't load that report's evidence.",()=>oe(A)))}})};return r.addEventListener("abort",()=>{for(let A of a.values())So(A.node)},{once:!0}),ee(),{element:v,showReport:A=>{if(!r.aborted){if(m+=1,E(),An(n,o).some(q=>q.id===A)){s=A,ee();return}oe(A)}},update:A=>{r.aborted||(n=A,ee())}}}var dr=100,pp={github:"GitHub",linear:"Linear"},up=new Set(["creating","uncertain"]),fp=new Set(["no confident match to an open issue","closed by the owner before it was grouped"]),mp="Marked as not created by the owner",xp="Enter the full HTTPS URL of the existing issue.";function At(e){return pp[e]}function xs(e){if(!e)return null;try{let t=new URL(e);return t.protocol==="https:"||t.protocol==="http:"?t.toString():null}catch{return null}}function gp(e){let{report:t}=e,r=gt(t.createdAt);return[r?`received ${r}`:"",e.viewing?"viewing this report":"",t.context.screenshotRef?"screenshot":"",t.context.replayRef?"replay":"",t.groupingLocked?"grouping locked by you":""].filter(Boolean).join(" \xB7 ")}function gs(e){let{report:t}=e,r=tr(t.raw),n=r.text.trim(),o=i("input",{type:"checkbox",class:"cxe-grouping-check","data-select-report":t.id});o.setAttribute("aria-label",`select report: ${n===""?"no written feedback":n.slice(0,80)}`),o.checked=e.checked,o.disabled=e.disabled,o.addEventListener("change",()=>{e.onToggle(o.checked)||(o.checked=!1)});let a=i("div",{class:"cxe-grouping-report-body"},[i("p",{class:n===""?"cxe-report-text cxe-report-text-empty":"cxe-report-text",text:n===""?"No written feedback.":n})]);r.tags.length>0&&a.append(i("div",{class:"cxe-report-tags"},r.tags.map(p=>Ke(p,"tag"))));let s=gp(e);s&&a.append(i("p",{class:"cxe-report-meta",text:s})),a.append(i("p",{class:"cxe-report-meta cxe-grouping-path",text:tt(t.context.url)??"no page captured"})),!e.leader&&t.groupingReason&&!fp.has(t.groupingReason.trim().toLowerCase())&&a.append(i("p",{class:"cxe-grouping-reason",text:`Grouped because: ${t.groupingReason}`}));let l=i("div",{class:"cxe-report-actions"},[F({label:"inspect report",variant:"link",size:"dense",onClick:()=>e.onInspect()})]),c=xs(t.raisedRef);if(c){let p=i("a",{class:"cxs-link",href:c,target:"_blank",rel:"noopener noreferrer"});p.append("original tracker link \u2197"),l.append(p)}a.append(l);let d=i("label",{class:"cxe-grouping-select"},[o]);return{item:i("li",{class:"cxe-grouping-report","data-report":t.id},[d,a]),checkbox:o}}function vp(e){let t=i("div",{class:"cxe-grouping-link","data-state":e.state},[i("p",{class:"cxe-grouping-link-name",text:`${At(e.provider)} \xB7 ${e.destination}`})]),r=xs(e.url),n=i("p",{class:"cxe-grouping-note"});if(n.append(`Sent to ${At(e.provider)}. `),r){let o=i("a",{class:"cxs-link",href:r,target:"_blank",rel:"noopener noreferrer"});o.append("open issue \u2197"),n.append(o)}return t.append(n),t}function hp(e){let t=e.error===mp,r=i("div",{class:"cxe-grouping-link","data-state":e.state},[i("p",{class:"cxe-grouping-link-name",text:`${At(e.provider)} \xB7 ${e.destination}`}),i("p",{class:"cxe-grouping-note",text:t?`Not sent to ${At(e.provider)}. You can send it again.`:`Sending to ${At(e.provider)} failed. You can send it again.`})]);return e.error&&!t&&r.append(i("p",{class:"cxe-grouping-note",text:e.error})),r}function bp(e,t,r){let n=At(e.provider),o=i("div",{class:"cxe-grouping-link","data-state":e.state},[i("p",{class:"cxe-grouping-link-name",text:`${n} \xB7 ${e.destination}`}),i("p",{class:"cxe-grouping-note",text:`Not confirmed. Check ${n} and link the existing issue to avoid a duplicate, or mark it as not created if nothing was made.`})]);e.error&&o.append(i("p",{class:"cxe-grouping-note",text:e.error}));let a=Be({id:`cxe-link-url-${t}`,label:`existing ${n} issue URL`,type:"url",placeholder:"https://\u2026"});a.input.setAttribute("data-reconcile-url","");let s=F({label:"verify and link",size:"dense",onClick:()=>{let c=a.value().trim();try{if(new URL(c).protocol!=="https:")throw new Error}catch{a.setError(xp),a.input.focus();return}a.setError(null),r.reconcile(e,c)}});s.setAttribute("data-reconcile-link","");let l=F({label:"mark as not created",size:"dense",onClick:()=>r.discard(e)});return l.setAttribute("data-discard-link",""),o.append(a.root,i("div",{class:"cxe-grouping-actions"},[s,l])),o}function vs(e,t){if(e.length===0)return null;let r=e.map((n,o)=>n.state==="created"?vp(n):up.has(n.state)?bp(n,o,t):hp(n));return i("section",{class:"cxe-grouping-section cxe-grouping-links","aria-label":"linked trackers"},[i("p",{class:"ui-eyebrow",text:"linked trackers"}),...r])}var hs=409,yp=/changed|merged|refresh/i,bs="This issue changed. Refresh and retry.",wp="20";function kp(e){if(e.issue.status!=="raised")return fa[e.issue.status]??e.issue.status;let t=e.links.find(r=>r.state==="created")??e.links[0];return t?`sent to ${At(t.provider)}`:"sent to tracker"}function Sp(e){return e instanceof Fe&&e.status===hs&&yp.test(e.message)?bs:Pe(e)}function ys(e){let{submission:t,host:r}=e,n=t.issue,o=!0,a=null,s=!1,l=!1,c=0,d=null,p=[],m=0,u=new Set,x=i("div",{class:"cxe-grouping-content"}),S=i("p",{class:"cxe-grouping-status",role:"status"}),f=i("div",{class:"cxe-grouping-alert",role:"alert"}),I=i("div",{class:"cxe-grouping"},[S,f,x]),g=i("span",{class:"cxe-grouping-selection",role:"status"}),v=F({label:"move selected to a new issue",variant:"secondary"});v.setAttribute("data-split-issue",""),v.hidden=!0;let E=F({label:"close",variant:"secondary",hint:"esc",onClick:()=>a?.close()}),w=i("div",{class:"cxe-grouping-footer"},[g,i("div",{class:"cxe-grouping-footer-actions"},[v,E])]);x.append(i("p",{class:"cxe-grouping-loading",text:"Loading reports\u2026"}));let R=()=>o&&I.isConnected,j=()=>[...x.querySelectorAll("button,input"),v],B=()=>{let N=u.size;v.disabled=s||l||N===0||N>dr||N>=n.reportCount,n.reportCount<=1?g.textContent="":N===0?g.textContent=`Select up to ${dr} reports that describe a different issue.`:g.textContent=`${N} selected${N>=n.reportCount?" \xB7 Leave at least one report in this issue.":""}`},U=null,V=N=>{if(N&&!s){let te=I.getRootNode().activeElement;U=te instanceof HTMLElement&&(x.contains(te)||w.contains(te))?te:null}s=N;for(let G of j())G.disabled=N||l;if(!N){B();let G=I.getRootNode();U&&U.isConnected&&!U.hasAttribute("disabled")&&G.activeElement!==U&&U.focus(),U=null}},re=N=>{if(R()){if(N instanceof W){r.onAuthError();return}f.dataset.tone="error",f.replaceChildren(i("p",{text:Sp(N)}),F({label:"refresh",variant:"secondary",size:"dense",onClick:()=>{he()}}))}},K=N=>{let te=I.getRootNode().activeElement;te instanceof HTMLElement&&(x.contains(te)||w.contains(te))||N.focus()},ee=(N,G,te)=>{let D=F({label:"retry analysis",size:"dense"});return D.setAttribute("data-retry-analysis",""),D.addEventListener("click",async()=>{if(s||!R())return;V(!0),Le(D,!0),te.textContent="";let ae=[];try{for(let h of[...N]){if(!R())return;try{let M=await at(h);if(!R())return;(await Xt(M.issue.representativeSubmissionId,M.issue.revision)).queued===!1?ae.push("The analysis was not queued. Try again."):N.delete(h)}catch(M){if(M instanceof W){r.onAuthError();return}ae.push(Pe(M))}}if(e.changed(),!R())return;N.size>0?te.textContent=`${ke(N.size,"issue")} still ${N.size===1?"needs":"need"} analysis queued. ${[...new Set(ae)].join(" ")}`.trim():oe(G)}finally{Le(D,!1),V(!1)}}),D},oe=N=>{a?.close(),N&&r.go({page:"inbox",id:N})},A=(N,G,te)=>{if(e.changed(),!R())return;V(!1);let D=new Set(G),ae=N.representativeSubmissionId;if(D.size===0){r.toast(te,"done"),oe(ae);return}l=!0;for(let k of j())k.disabled=!0;let h=i("p",{class:"cxe-grouping-note"}),M=F({label:"view updated issue",size:"dense",onClick:()=>oe(ae)});S.textContent="",f.dataset.tone="note",f.replaceChildren(i("p",{text:"Grouping saved, but the analysis refresh was not queued. Your reports are safe."}),h,i("div",{class:"cxe-grouping-actions"},[ee(D,ae,h),M]))},q=async(N,G)=>{if(!(s||l||!R())){V(!0),Le(G,!0),f.replaceChildren();try{let te=await hi(n.id,N.id,n.revision,N.revision);n=te.issue,A(te.issue,te.queued?[]:[te.issue.id],"merged the issues")}catch(te){re(te)}finally{Le(G,!1),V(!1)}}},T=async(N,G)=>{let te=++m;G.replaceChildren(i("p",{class:"cxe-grouping-note",text:"Loading the issue to review\u2026"}));try{let D=await at(N);if(!R()||te!==m)return;if(D.issue.projectId!==n.projectId||D.issue.id===n.id)throw new Error("Choose another issue in this app.");let ae=D.issue.distilled?.title??"Issue awaiting analysis",h=D.issue.distilled?.summary??tr(D.occurrences[0]?.raw??"").text.trim(),M=F({label:"merge into this issue",variant:"secondary",onClick:()=>{q(D.issue,M)}});M.setAttribute("data-merge-issue",""),G.replaceChildren(i("p",{class:"cxe-grouping-preview-title",text:ae}),i("p",{class:"cxe-grouping-preview-summary",text:h===""?"No summary yet.":h}),i("p",{class:"cxe-grouping-note",text:`${ke(D.issue.reportCount,"report")} \xB7 ${kp(D)}. All ${ke(n.reportCount,"report")} from this issue will move into it.`}),M)}catch(D){if(te!==m)return;G.replaceChildren(),re(D)}},H=()=>{let N=i("div",{class:"cxe-grouping-preview","aria-live":"polite"}),G=i("ul",{class:"cxe-grouping-results"}),te=i("p",{class:"cxe-grouping-note cxe-grouping-count",role:"status"}),D=Be({id:"cxe-grouping-search",label:"search issues in this app",type:"search",placeholder:"words from the issue"}),ae=(L,X)=>{for(let le of G.querySelectorAll(".cxe-grouping-result"))le.setAttribute("aria-pressed",String(le===X));T(L.issue_id,N).then(()=>N.scrollIntoView({block:"nearest"}))},h=F({label:"find issues",size:"dense"});h.setAttribute("data-search-issues","");let M=async()=>{if(!s){V(!0),Le(h,!0);try{let L=await Ie({project:n.projectId,status:"open",q:D.value().trim(),perPage:wp});if(!R())return;let X=L.items.filter(le=>le.issue_id&&le.issue_id!==n.id);m+=1,N.replaceChildren(),G.replaceChildren(...X.map(le=>{let ge=F({label:`${Je(le)} \xB7 ${ke(le.report_count??1,"report")}`,variant:"ghost"});ge.classList.add("cxe-grouping-result"),ge.setAttribute("aria-pressed","false"),ge.addEventListener("click",()=>ae(le,ge));let xe=F({label:"merge into this",variant:"secondary",size:"dense",onClick:()=>ae(le,ge)});return xe.classList.add("cxe-grouping-merge-into"),xe.setAttribute("aria-label",`merge into this issue: ${Je(le)}`),i("li",{},[ge,xe])})),te.textContent=X.length===0?"No matching open issues.":`${ke(X.length,"open issue")} found.`}catch(L){re(L)}finally{Le(h,!1),V(!1)}}};h.addEventListener("click",()=>{M()}),D.input.addEventListener("keydown",L=>{L.key==="Enter"&&(L.preventDefault(),h.click())});let k=Ft({summary:"merge with another issue",children:[i("p",{class:"cxe-grouping-note",text:"Review the other issue first. Merge when both describe the same underlying problem."}),i("div",{class:"cxe-grouping-search"},[D.root,h]),te,G,N]});return k.classList.add("cxe-grouping-merge"),{details:k,review:L=>{k.open=!0,T(L,N)}}},$=(N,G)=>G&&u.size>=dr?(S.textContent=`Select up to ${dr} reports at a time.`,!1):(G?u.add(N):u.delete(N),S.textContent="",B(),!0),se=N=>gs({report:N,viewing:N.id===t.id,leader:N.id===n.representativeSubmissionId,checked:u.has(N.id),disabled:s||l,onToggle:G=>$(N.id,G),onInspect:()=>{s||oe(N.id)}}).item,pe=()=>{let N=i("ul",{class:"cxe-grouping-reports"},p.map(se)),G=i("div",{class:"cxe-reports-more"}),te=()=>{if(G.replaceChildren(),d===null)return;let D=F({label:"load more reports",variant:"secondary",size:"dense"});D.setAttribute("data-load-reports",""),D.addEventListener("click",async()=>{if(s||d===null)return;let ae=n.revision;V(!0),Le(D,!0);try{let h=await at(n.id,d);if(!R())return;if(h.issue.revision!==ae)throw new Fe(hs,null,bs);let M=new Set(p.map(L=>L.id)),k=h.occurrences.filter(L=>!M.has(L.id));p=[...p,...k],N.append(...k.map(se)),d=h.nextCursor,te()}catch(h){re(h)}finally{Le(D,!1),V(!1)}}),G.append(D)};return te(),i("section",{class:"cxe-grouping-section","aria-label":"reports in this issue"},[i("p",{class:"ui-eyebrow",text:`reports in this issue \xB7 ${n.reportCount}`}),N,G])},ue={reconcile:(N,G)=>{be(()=>yi(n.id,N.provider,N.destination,G))},discard:N=>{be(()=>wi(n.id,N.provider,N.destination))}};async function be(N){if(!(s||l)){V(!0),f.replaceChildren();try{await N(),e.changed(),await he()}catch(G){re(G)}finally{V(!1)}}}let J=N=>{n=N.issue,d=N.nextCursor,p=[...N.occurrences],u.clear();let G=i("h3",{class:"cxe-grouping-heading",text:`${ke(n.reportCount,"report")} \xB7 one issue`});G.setAttribute("tabindex","-1");let te=H(),D=[G,i("p",{class:"cxe-grouping-note",text:"The AI summary and workflow are shared. Every report keeps its own text, screenshot, replay and context."})];if(t.possibleIssueId){let h=t.possibleIssueId;D.push(i("div",{class:"cxe-grouping-possible"},[i("p",{class:"cxe-grouping-note",text:"Possible match. It was kept separate because the match was uncertain."}),F({label:"review possible match",size:"dense",onClick:()=>te.review(h)})]))}let ae=vs(N.links,ue);ae&&D.push(ae),n.reportCount>1&&D.push(pe()),D.push(te.details),x.replaceChildren(...D),v.hidden=n.reportCount<=1,v.disabled=!0,B(),K(G)};async function he(){let N=++c;try{let G=await at(n.id);if(!R()||N!==c)return;f.replaceChildren(),l=!1,J(G)}catch(G){if(N!==c)return;x.querySelector(".cxe-grouping-loading")?.remove(),re(G)}}v.addEventListener("click",async()=>{if(s||l||u.size===0||u.size>dr||u.size>=n.reportCount)return;let N=[...u];V(!0),Le(v,!0),f.replaceChildren();try{let G=await bi(n.id,N,n.revision);n=G.created,A(G.created,[...G.sourceQueued?[]:[G.source.id],...G.createdQueued?[]:[G.created.id]],`moved ${N.length===1?"the report":"the reports"} to a new issue`)}catch(G){re(G)}finally{Le(v,!1),V(!1)}}),a=It({eyebrow:"issue grouping",title:"merge or split",body:[I],footer:[w],size:"wide",variant:ot()?"bottom":"dialog",onClose:()=>{o=!1}}),a.panel.classList.add("cxe-sheet","cxe-grouping-sheet"),B(),he()}var Tr={connect:{label:"connect claude code to fix this",hint:"\u23CE"},"copy-line":{label:"copy for claude code",hint:"C"},"copy-prompt":{label:"copy fix prompt",hint:"C"},resolve:{label:"resolve",hint:"R"},reopen:{label:"reopen",hint:"R"},"review-pr":{label:"review pull request",hint:"P"},ship:{label:"mark fix shipped",hint:"S"}},Ep="Connect once and Claude Code can read this issue, its screenshots and console, then record its fix here.",Tp="Paste the prompt into your coding agent. It has the reports, steps and console.",Ip="Paste it into Claude Code. It reads the reports, screenshots and console over MCP.";function Ct(e){if(!e)return null;try{return new URL(e).protocol==="https:"?e:null}catch{return null}}function Lp(e){if(e.status==="resolved"||e.status==="dismissed")return"E";if(e.status==="raised")return"F";let t=e.fix;return t?.state==="shipped"?"D":t?.state==="proposed"?t.tests.some(r=>!r.passed)?"C-failed":"C":e.agent===null?"A-member":e.agent.kind==="none"?"A":"B"}function ws(e){let t=Lp(e),r=t==="C"||t==="C-failed"||t==="D"?Ct(e.fix?.prUrl):null,n={kind:t,primary:null,cardAction:null,blockAction:null,footer:[],copy:null,prUrl:r};switch(t){case"A":return{...n,primary:"connect",footer:["copy-prompt","resolve"],copy:Ep};case"A-member":return{...n,primary:"copy-prompt",footer:["resolve"],copy:Tp};case"B":return{...n,primary:"copy-line",footer:["resolve"],copy:Ip};case"C":case"C-failed":return{...n,primary:r?"review-pr":"ship",cardAction:r?"ship":null,footer:["copy-prompt","resolve"]};case"D":return{...n,primary:"resolve"};case"E":return{...n,blockAction:"reopen"};case"F":return{...n,footer:["resolve"]}}}function ks(e){let t=e.tests.length;if(t===0)return null;let r=e.tests.filter(n=>!n.passed).length;return{passed:t-r,failed:r,total:t}}function Ss(e){if(!e)return null;try{let t=/^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/.exec(new URL(e).pathname);return t?`${t[1]}/${t[2]}#${t[3]}`:null}catch{return null}}var Lo="testosaurus.promptStyle";function Ir(){try{let e=window.localStorage.getItem(Lo);return e||null}catch{return null}}function Es(e){try{e===null?window.localStorage.removeItem(Lo):window.localStorage.setItem(Lo,e)}catch{return}}var Ts=409,Ap="cxe-sheet",Cp="Enter an http or https address.",Ao=new Set,Lr=null;function Is(e){return e.ref.revision??e.data.submission.issue?.revision??void 0}function Rp(e){try{let t=new URL(e.trim()).protocol;return t==="http:"||t==="https:"}catch{return!1}}function Mp(e){return e.distill_state!=="skipped"?!1:e.distill_error==="ai_daily_cap"?zt(Date.now())===zt(e.issue?.lastSeenAt??e.created_at):e.distill_error==="ai_report_cap"?zt(Date.now()).slice(0,7)===zt(e.issue?.lastSeenAt??e.created_at).slice(0,7):e.distill_error==="ai_disabled"?_e().find(t=>t.id===e.projectId)?.distill_enabled===!1:!1}function Ar(e,t,r){t.onChanged({submissionId:e.ref.submissionId,issueId:e.ref.issueId,kind:r})}async function Pp(e,t){let r=e.ref.submissionId;if(!Ao.has(r)){Ao.add(r);try{(await Xt(r,Is(e))).queued===!1?t.toast("The analysis wasn't queued. Try again in a moment.","error"):t.toast("analysis requested","done"),Ar(e,t,"analysis")}catch(n){if(n instanceof W){t.onAuthError();return}t.toast(Pe(n),"error"),n instanceof Fe&&n.status===Ts&&Ar(e,t,"analysis")}finally{Ao.delete(r)}}}function Hp(e,t,r){let n=null,o=t(()=>n?.close());n=It({title:e,eyebrow:r,body:[o],size:"wide",variant:ot()?"bottom":"dialog"}),n.panel.classList.add(Ap)}function Op(e,t){ys({submission:e.data.submission,host:t,changed:()=>Ar(e,t,"grouping")})}function Np(e,t){let r=vr(),{signal:n}=e;if(Lr?.signal===n&&Lr.gen===r)return;let o={signal:n,gen:r};Lr=o;let a=()=>n.aborted||r!==vr(),s=e.data.submission,l={id:s.id,projectId:s.projectId,distilled:!!s.distilled};$e(ze.codingRuns).then(({buildCodingPanel:c})=>{a()||Hp("Run a fix in GitHub",d=>c(l,()=>t.onAuthError(),d,e.guidance??void 0),"beta")},c=>{a()||(c instanceof jt?t.toast(c.message,"error",{action:{label:"reload",run:ka}}):t.toast("Couldn't open the fix panel. Try again.","error"))}).finally(()=>{Lr===o&&(Lr=null)})}function _p(e,t){lt({eyebrow:"delete report",title:"Delete this report?",body:[i("p",{text:"The report, its screenshot and replay are removed. This can't be undone."})],tone:"danger",labels:{close:"Close",cancel:"cancel",confirm:"delete report",actionFailed:"Could not delete the report."},onConfirm:async()=>{try{await Si(e.ref.submissionId)}catch(r){if(r instanceof W){t.onAuthError();return}throw new Error(Pe(r))}t.toast("deleted the report","done"),Ar(e,t,"deleted")}})}function Dp(e,t){let r=null,n=Be({id:"cxe-link-url",name:"url",type:"url",label:"issue URL",placeholder:"https://github.com/you/app/issues/1",autocomplete:"off",validate:s=>Rp(s)?null:Cp}),o=F({label:"link issue",variant:"primary",type:"submit"}),a=rt({fields:[n],submit:o,ariaLabel:"link an existing issue",successText:null,onAuthError:()=>{t.onAuthError(),r?.close()},onSubmit:async s=>{let l=s.url.trim();try{await kt(e.ref.submissionId,"raised",l,Is(e))}catch(d){if(d instanceof Fe&&d.status===Ts){r?.close(),Cr(t,d,e.ref);return}throw d}r?.close();let c=Ct(l);t.toast("linked the issue","done",c?{action:{label:"open",run:()=>window.open(c,"_blank","noopener,noreferrer")}}:void 0),Ar(e,t,"raised")}});r=lt({eyebrow:"link an issue",title:"Link an existing issue",size:"form",body:[i("p",{text:"Paste the address of an issue you already filed in GitHub, Linear or another tracker. This report is then marked as sent and links to that issue."}),a.root],labels:{close:"Close",cancel:"cancel",confirm:"link issue",actionFailed:"Could not link the issue."},onConfirm:()=>{}}),r.confirmButton.remove()}function $p(e,t){if(e.roles.length===0)return null;let r=Ir(),n=e.roles.find(s=>s.slug===r)??null,o=(s,l)=>()=>{Es(s),t.toast(`prompt style: ${l}`,"done")},a=(s,l,c)=>({id:s,label:l,...c===(n?.slug??null)?{tag:"current"}:{},run:o(c,l)});return{id:"prompt-style",label:`prompt style: ${n?.label??"default"}`,items:[a("prompt-style-default","default",null),...e.roles.map(s=>a(`prompt-style-${s.slug}`,s.label,s.slug))]}}function Co(e,t,r){let{ref:n}=e,o=[],a=!(n.status==="raised"&&!n.issueId);a&&e.trackers.github&&o.push({id:"send-github",label:"send to GitHub",hint:"T",run:()=>{r.sendToTracker(n,"github")}}),a&&e.trackers.linear&&o.push({id:"send-linear",label:"send to Linear",...e.trackers.github?{}:{hint:"T"},run:()=>{r.sendToTracker(n,"linear")}}),n.status!=="raised"&&o.push({id:"link-issue",label:"link an existing issue\u2026",run:()=>Dp(e,t)}),(n.status==="new"||n.status==="raised")&&o.push({id:"dismiss",label:"dismiss",run:()=>{r.dismiss(n)}}),(n.status==="resolved"||n.status==="dismissed"||n.status==="raised")&&o.push({id:"reopen",label:"reopen",run:()=>{r.reopen(n)}}),o.push({id:"copy-link",label:"copy link",run:()=>{r.copyLink(n)}});let s=$p(e,t);return s&&o.push(s),!e.analysisRunning&&!Mp(e.data.submission)&&o.push({id:"re-analyse",label:"re-analyse",run:()=>{Pp(e,t)}}),e.data.submission.issue&&o.push({id:"merge-split",label:"merge or split\u2026",run:()=>Op(e,t)}),e.codingWorkflow&&o.push({id:"run-fix",label:"run a fix in GitHub",tag:"beta",run:()=>Np(e,t)}),o.push({id:"delete",label:"delete this report\u2026",danger:!0,run:()=>_p(e,t)}),o}function zp(e){let t=[],r=gt(e.createdAt);r&&t.push(`received ${r}`);let n=tt(e.context.url);n&&t.push(n);let o=Tn(e.context.userAgent);o&&t.push(o);let a=In(e.context);return a&&t.push(a),t.join(" \xB7 ")}function Ro(e){let{signal:t}=e,r=e.detail,n=[...r.occurrences],o=r.nextCursor,a=0,s=!1,l=i("p",{class:"ui-eyebrow"}),c=i("div",{class:"cxe-reports-head"},[l,i("span",{class:"cxe-reports-sort",text:"newest first"})]),d=i("ul",{class:"cxe-report-list"}),p=i("div",{class:"cxe-reports-more"}),m=i("section",{class:"cxe-reports","aria-label":"reports in this issue"},[c,d,p]),u=()=>{m.getRootNode().querySelector(".cxe-evidence-caption")?.focus()},x=g=>{let v=tr(g.raw),E=v.text.trim(),w=i("li",{class:"cxe-report"}),R=i("p",{class:E===""?"cxe-report-text cxe-report-text-empty":"cxe-report-text",text:E===""?"No written feedback.":E});w.append(R),v.tags.length>0&&w.append(i("div",{class:"cxe-report-tags"},v.tags.map(V=>Ke(V,"tag"))));let j=zp(g);j&&w.append(i("p",{class:"cxe-report-meta",text:j})),g.groupingReason&&g.id!==r.issue.representativeSubmissionId&&w.append(i("p",{class:"cxe-report-reason",text:`grouped because: ${g.groupingReason}`}));let B=gt(g.createdAt),U=F({label:"show its evidence",variant:"link",size:"dense",ariaLabel:B?`show its evidence for the report received ${B}`:"show its evidence",onClick:()=>{e.onShowEvidence(g.id),u()}});return w.append(i("div",{class:"cxe-report-actions"},[U])),w},S=g=>{if(p.replaceChildren(),g){let v=i("p",{class:"cxe-reports-failure",text:"Couldn't load more reports."});v.setAttribute("role","alert"),v.append(" ",F({label:"retry",variant:"link",size:"dense",onClick:()=>{I()}})),p.append(v);return}o!==null&&p.append(F({label:"load more reports",variant:"secondary",size:"dense",onClick:()=>{I()}}))},f=()=>{l.textContent=`reports in this issue \xB7 ${r.issue.reportCount}`,d.replaceChildren(...n.map(x)),S(!1)};async function I(){if(s||o===null||t.aborted)return;s=!0;let g=a,v=p.querySelector("button");v&&Le(v,!0);try{let E=await at(r.issue.id,o);if(t.aborted||g!==a)return;let w=new Set(n.map(j=>j.id)),R=E.occurrences.filter(j=>!w.has(j.id));n=[...n,...R],o=E.nextCursor,d.append(...R.map(x)),S(!1)}catch(E){if(t.aborted||g!==a)return;if(E instanceof W){v&&Le(v,!1),e.onAuthError();return}S(!0)}finally{g===a&&(s=!1)}}return f(),{element:m,update:g=>{t.aborted||(a+=1,s=!1,r=g,n=[...g.occurrences],o=g.nextCursor,f())}}}var Bp="This issue changed since you opened it. Reload it and try again.",Fp="Couldn't copy. Select the text instead.",jp="Copying needs an issue. This report is still being grouped.",qp="Save or discard your notes first, then copy the prompt.",Kp="Connect GitHub or Linear to send issues.",Po=new WeakMap;function As(e,t,r){let n=Po.get(e)??new Map;return Po.set(e,n),n.set(t,r),()=>{n.get(t)===r&&n.delete(t)}}function Cr(e,t,r){if(t instanceof W){e.onAuthError();return}if(t instanceof Fe&&t.status===409){e.toast(Bp,"error",{action:{label:"reload",run:()=>e.onChanged({submissionId:r.submissionId,issueId:r.issueId,kind:"status"})}});return}e.toast(Pe(t),"error")}async function Mo(e,t){try{return await navigator.clipboard.writeText(t),!0}catch{return e.toast(Fp,"error"),!1}}function Up(e){let t=e.agent();return t!==null&&(t.kind==="active"||t.kind==="idle"||t.kind==="ready")}function Ls(e){window.open(e,"_blank","noopener,noreferrer")}function Gp(e,t){let r=on(t),n=e==="github"?"GitHub":"Linear";if(!r||r.destination==="tracker")return`sent to ${n}`;let o=r.label.slice(r.destination.length).trim();return o?`sent to ${n} \xB7 ${o}`:`sent to ${n}`}function Cs(e){let t=u=>Ve({id:u.submissionId,issue_id:u.issueId}),r=(u,x)=>e.onChanged({submissionId:u.submissionId,issueId:u.issueId,kind:x}),n=async(u,x)=>{try{return await x()}catch(S){return Cr(e,S,u),!1}},o=u=>n(u,async()=>{let x=u.revision;return x===null&&u.issueId&&(x=(await ft(u.submissionId)).issue?.revision??null),await kt(u.submissionId,"new",void 0,x??void 0),e.toast(`reopened ${t(u)}`,"done"),r(u,"status"),!0}),a=(u,x)=>n(u,async()=>{let S=await kt(u.submissionId,x,void 0,u.revision??void 0),f=u.status==="new"?{action:{label:"undo",hint:"U",key:"u",run:()=>{o({...u,status:x,revision:S.issue?.revision??null})}}}:void 0;return e.toast(`${x} ${t(u)}`,"done",f),r(u,"status"),!0}),m={resolve:u=>a(u,"resolved"),reopen:o,dismiss:u=>a(u,"dismissed"),copyPrompt:u=>n(u,async()=>{if(!u.issueId)return e.toast(jp),!1;if(Up(e))return await Mo(e,`Fix Testosaurus issue ${u.issueId} and record the fix with record_fix.`)?(e.toast("copied the line for claude code","done"),!0):!1;if(Po.get(m)?.get(u.issueId)?.getState().dirty)return e.toast(qp),!1;let x=await Wr(u.issueId),S=Ir(),f=S&&x.roles.some(g=>g.slug===S)?S:void 0,I=await Xi(u.issueId,x.guidance.revision,f);return await Mo(e,I.prompt)?(e.toast("copied the fix prompt","done"),!0):!1}),markShipped:u=>n(u,async()=>!u.issueId||u.fixState!=="proposed"?!1:(await as(u.issueId,{expectedRevision:u.revision??void 0}),e.toast(`fix shipped \xB7 ${t(u)}`,"done"),r(u,"fix"),!0)),openPullRequest:u=>n(u,async()=>{if(!u.issueId)return!1;let x=Ct((await En(u.issueId)).fixes[0]?.prUrl);return x?(Ls(x),!0):!1}),sendToTracker:(u,x)=>n(u,async()=>{let S=e.projectId()??(await ft(u.submissionId)).projectId,f=await yo(S);if(!f.github&&!f.linear)return e.toast(Kp,void 0,{action:{label:"open integrations",run:()=>e.go({page:"settings",section:"integrations"})}}),!1;let I=x??(f.github?"github":"linear");if(!f[I])return!1;let g=await Hi(u.submissionId,I),v=Ct(g.url);return e.toast(Gp(I,g.url),"done",v?{action:{label:"open",run:()=>Ls(v)}}:void 0),r(u,"raised"),!0}),copyLink:u=>n(u,async()=>await Mo(e,e.issueHref(u.submissionId))?(e.toast("copied the link","done"),!0):!1)};return m}var Wp="AI analysis is running. This report updates when it finishes.",Vp="A report was removed after this summary was written, so it may not match the remaining reports.",Rs=160;function Rt(e){let t=e.distill_state??e.issue?.distillState;return t==="pending"||t==="processing"}function Ms(e){let t=e.submission.raised_ref??e.detail?.links.find(n=>n.url)?.url??null,r=on(t);return!r||r.destination==="tracker"?{destination:"tracker",number:null,href:r?.href??null}:{destination:r.destination,number:r.label.slice(r.destination.length).trim()||null,href:r.href}}function Ps(e){let{submission:t}=e,r=t.issue,n=t.distilled,o=i("div",{class:"cxs-meta"}),a=St(n?.severity);if(a){let l=dt(a);a==="critical"&&l.classList.add("cxs-chip"),o.append(l)}n?.category&&o.append(Ke(n.category)),r&&o.append(i("span",{class:"cxs-count",text:ke(r.reportCount,"report")}));let s=tt(t.context?.url);return s&&o.append(i("span",{class:"cxs-path",text:s})),o.append(i("span",{class:"cxs-dates",text:r?`first seen ${De(r.createdAt)} \xB7 last report ${De(r.lastSeenAt)}`:`received ${De(t.created_at)}`})),o}function Yp(e){let t=(e??"").replace(/^\[[^\]]*\]\s*/,"").trim().replace(/[.!?]+$/,"");return t===""?"AI analysis failed.":`AI analysis failed: ${t.length>Rs?`${t.slice(0,Rs).trimEnd()}\u2026`:t}.`}function Xp(e,t){return e==="ai_credit_exhausted"||e==="ai_report_cap"?{message:e==="ai_report_cap"?"This month's AI-sorted reports are used, so this report waits unsorted. It is sorted automatically from the 1st of next month (UTC).":"This workspace reached this month's AI sorting limit, so this report waits unsorted. It is sorted automatically after the monthly reset.",action:{label:"open billing & usage",id:"open-billing",run:t.openBilling}}:e==="ai_daily_cap"?{message:"This workspace reached its daily AI analysis limit. Analysis resumes after 00:00 UTC."}:e==="ai_disabled"?t.isMember?{message:"AI analysis is off for this app. The workspace owner can turn it on."}:{message:"AI analysis is off for this app. Turn it on in AI analysis, then re-analyse.",action:{label:"open ai analysis",id:"open-ai",run:t.openAiSettings}}:e==="ai_gateway_missing"?{message:"AI analysis is not available on this server right now. The report and its evidence are here."}:{message:"AI analysis was skipped for this report. Re-analyse to request it."}}function Jp(e){let{submission:t}=e.load,r=t.issue,n=t.distill_state??r?.distillState??null,o=t.distill_error??r?.distillError??null,a={label:"re-analyse",id:"reanalyse",run:e.reanalyse};return n==="pending"||n==="processing"?t.distilled?null:{message:Wp}:n==="failed"?{message:Yp(o),action:a}:n==="skipped"?Xp(o,e):t.distilled&&r?.analysisOutdated?{message:Vp,action:a}:null}function Qp(e,t){let r=e.action,n=r?F({label:r.label,variant:"secondary",size:"dense"}):void 0;return n&&r&&(n.dataset.action=r.id,n.addEventListener("click",()=>r.run(n))),nn({message:e.message,action:n,live:t})}function Hs(e){let{submission:t}=e.load,r=t.distilled,n=i("section",{class:"cxs-summary"});if(r){let a=t.issue?.reportCount??1,s=i("div",{class:"cxs-eyebrow-row"},[i("p",{class:"ui-eyebrow",text:`ai summary \xB7 from ${ke(a,"report")}`})]);Rt(t)&&s.append(i("span",{class:"cxs-analysing",text:"analysing\u2026"}));let l=i("div",{class:"cxs-prose"});l.append(cr(r.summary)),n.append(s,l)}let o=Jp(e);return o&&n.append(Qp(o,e.live)),n.childElementCount>0?n:null}function Os(e){let t=e.submission.distilled;if(!t)return null;let r=[],n=t.steps??[];if(n.length>0){let a=i("ol",{class:"cxs-list"});for(let s of n){let l=i("li");l.append(cr(s)),a.append(l)}r.push(i("section",{class:"cxs-steps"},[i("p",{class:"ui-eyebrow",text:"steps to reproduce"}),a]))}let o=t.suggested_cause?.trim()??"";if(o!==""&&o.toLowerCase()!=="none"){let a=i("div",{class:"cxs-prose"});a.append(cr(o)),r.push(i("section",{class:"cxs-cause"},[i("p",{class:"ui-eyebrow",text:"suggested cause"}),a]))}return r.length===0?null:i("div",{class:"cxs-analysis"},r)}function qt(e,t,r,n){let o=Tr[e];if(e==="review-pr"&&t.prUrl){let s=Xe({label:o.label,href:t.prUrl,variant:r,hint:o.hint,external:!0});return s.querySelector(".ui-btn-label")?.append(" ",i("span",{"aria-hidden":"true",text:"\u2197"})),s.dataset.action=e,s}let a=F({label:o.label,variant:r,hint:o.hint});return a.dataset.action=e,a.addEventListener("click",()=>n(e,a)),a}function Zp(e){let{plan:t,agent:r}=e,n=i("div",{class:"cxs-block-head"},[i("p",{class:"ui-eyebrow",text:t.kind==="B"?"agent":"fix it"})]);t.kind==="B"&&r&&n.append($t(r));let o=i("div",{class:"cxs-block cxs-block-plain","data-state":t.kind},[n,i("p",{class:"cxs-block-copy",text:t.copy??""})]);return!e.compact&&t.primary&&o.append(i("div",{class:"cxs-block-actions"},[qt(t.primary,t,"primary",e.invoke)])),o}function Rn(e,t){let r=i("div",{class:`loop-line ${e}`.trim()});return r.append(...t),r}function Ho(e,t="fix-glyph"){return i("span",{class:t,"aria-hidden":"true",text:e})}function eu(e){let{plan:t,load:r}=e,n=r.fixes[0],o=t.kind==="D",a=or({size:16}).element,s=i("div",{class:"loop-head"});s.append(a,i("span",{class:"loop-eyebrow",text:"agent loop"}));let l=ct(n.keyClient,n.keyName??n.userName);l&&s.append(i("span",{class:"loop-agent",text:l}));let c=[],d=Ss(t.prUrl),p=[Ho("\u2713")," ",i("span",{class:"fix-word",text:o?"fix shipped":"fix proposed"})];n.commit&&p.push(` \xB7 commit ${n.commit.slice(0,7)}`),d&&p.push(" \xB7 pull request ",i("span",{class:"cxs-pr",text:d})),c.push(Rn("",p));let m=ks(n);m&&m.failed>0?c.push(Rn("fix-checks fix-checks-failed",[Ho("\u2717","fix-glyph fix-glyph-failed"),` ${m.failed} of ${m.total} checks failed`])):m&&c.push(Rn("fix-checks",[Ho("\u2713"),` ${m.passed} of ${m.total} checks passed`]));let u=n.tests.find(S=>S.note);u&&c.push(Rn("loop-test",["$ ",i("span",{class:"loop-cmd",text:u.command}),"  ",i("span",{class:"loop-note",text:u.note??""})]));let x=i("div",{class:"cxs-block loop-card","data-state":t.kind},[s,i("div",{class:"loop-log"},c)]);if(n.summary.trim()!==""){let S=i("div",{class:"loop-summary"});S.append(cr(n.summary)),x.append(S)}if(!e.compact){let S=i("div",{class:"loop-actions"});t.primary&&S.append(qt(t.primary,t,"primary",e.invoke)),t.cardAction&&S.append(qt(t.cardAction,t,"secondary",e.invoke)),S.append(i("span",{class:"loop-recorded",text:`recorded ${De(n.createdAt)}, ${nr(n.createdAt)}`})),x.append(S)}return x}function tu(e){let{plan:t,load:r}=e,n=r.submission.status==="dismissed"?"dismissed":"\u2713 resolved",o=i("div",{class:"cxs-block cxs-block-line","data-state":t.kind},[i("p",{class:"cxs-state-line",text:n})]);return t.blockAction&&o.append(qt(t.blockAction,t,"secondary",e.invoke)),o}function ru(e){let t=Ms(e.load),r=`sent to ${t.destination}${t.number?` \xB7 ${t.number}`:""}`,n=i("p",{class:"cxs-state-line"});if(t.href){let o=i("a",{class:"cxs-link",href:t.href,target:"_blank",rel:"noopener noreferrer"});o.append(`${r} \u2197`),n.append(o)}else n.append(r);return i("div",{class:"cxs-block cxs-block-line","data-state":e.plan.kind},[n])}function Ns(e){switch(e.plan.kind){case"A":case"A-member":case"B":return Zp(e);case"C":case"C-failed":case"D":return eu(e);case"E":return tu(e);case"F":return ru(e)}}var _s="cxs-more";function Ds(e,t){return[e.kind,e.primary,e.cardAction,e.footer.join(","),e.prUrl??"",t?"compact":"wide"].join("|")}function nu(e,t){return[...e.plan.cardAction?[e.plan.cardAction]:[],...e.plan.footer].map(n=>({id:n,label:Tr[n].label,hint:Tr[n].hint,run:()=>e.invoke(n,t())}))}function ou(e){let t=F({label:"keys",variant:"ghost",ariaLabel:"keyboard shortcuts"});return t.dataset.action="keys",t.prepend(Ce("?")," "),t.addEventListener("click",()=>e.openKeys(t)),t}function $s(e){let{plan:t,compact:r}=e,n=i("div",{class:"cxs-footer-row","data-compact":String(r),role:"group","aria-label":"issue actions"});if(r){let a=t.primary?qt(t.primary,t,"primary",e.invoke):null;a&&(a.classList.add("cxs-footer-primary"),n.append(a));let s=vo({id:_s,label:a?"\u22EF":"more \u22EF",ariaLabel:"more",variant:"secondary",items:()=>[...nu(e,()=>s.button),...e.moreItems()]});return s.button.dataset.action="more",s.root.classList.add(a?"cxs-more-compact":"cxs-more-solo"),n.append(s.root),n}for(let a of t.footer)n.append(qt(a,t,"secondary",e.invoke));let o=vo({id:_s,label:"more \u22EF",ariaLabel:"more",items:e.moreItems});return o.button.dataset.action="more",n.append(o.root,i("span",{class:"cxs-spacer"}),ou(e)),n}var iu=[["Saved \xB7 ready for a proposal or external agent prompt.","Saved \xB7 your agent reads these notes."],["Unsaved \xB7 save or discard before copying or starting a fix.","Unsaved \xB7 save or discard these notes."],["Not loaded \xB7 retry to continue.","Notes not loaded \xB7 retry to continue."],["Developer guidance could not be loaded","Couldn't load the notes."],["Could not load guidance. Please retry.","Couldn't load the notes. Try again."],["This issue was merged. Guidance on the current issue","This issue was merged. Notes on the current issue"],["not applied to new runs","not used by new runs"]],au=/guidance/gi,su="textarea, pre, script, style";function Oo(e){let t=e;for(let[r,n]of iu)t.includes(r)&&(t=t.replace(r,n));return t.replace(au,r=>r[0]==="G"?"Notes":"notes")}function zs(e,t){for(let r of Array.from(e.childNodes))r.nodeType===3?t.push(r):r.nodeType===1&&zs(r,t)}function lu(e){let t=[];zs(e,t);for(let r of t){if(r.parentElement?.closest(su))continue;let n=r.nodeValue??"",o=Oo(n);o!==n&&(r.nodeValue=o)}}function cu(e){for(let t of[e,...e.querySelectorAll("[aria-label], [placeholder]")])if(!t.matches("textarea"))for(let r of["aria-label"]){let n=t.getAttribute(r);n!==null&&Oo(n)!==n&&t.setAttribute(r,Oo(n))}}function Bs(e){let t=()=>{lu(e),cu(e)};if(t(),typeof MutationObserver>"u")return()=>{};let r=new MutationObserver(t);return r.observe(e,{childList:!0,subtree:!0,characterData:!0}),()=>r.disconnect()}async function Fs(e,t){let r=await Ze(`/api/issues/${encodeURIComponent(e)}/reporters`,void 0,{signal:t});return{reporters:Array.isArray(r.reporters)?r.reporters:[],messages:Array.isArray(r.messages)?r.messages:[],replyTo:typeof r.replyTo=="string"?r.replyTo:null,repliesLeftToday:typeof r.repliesLeftToday=="number"?r.repliesLeftToday:null}}function js(e,t){return Ze(`/api/issues/${encodeURIComponent(e)}/reporter-replies`,void 0,{method:"POST",body:JSON.stringify({body:t})})}var qs=5e3,du="Nobody on this issue asked to hear back.",pu=(e,t)=>`${e} ${t}${e===1?"":"s"}`;function uu(e){let t=De(e.sentAt);if(e.kind==="reply")return i("li",{class:"cxs-rp-message","data-kind":"reply"},[i("p",{class:"cxs-rp-message-head",text:`Reply from ${e.sentBy??"your team"} \xB7 ${t}`}),i("p",{class:"cxs-rp-message-body",text:e.body??""})]);let r=e.kind==="fixed"?`Fixed email sent \xB7 ${t}`:`Confirmation sent \xB7 ${t}`;return i("li",{class:"cxs-rp-message","data-kind":e.kind},[i("p",{class:"cxs-rp-message-head",text:r})])}function Ks(e){let{issueId:t,signal:r}=e,n=i("h3",{class:"ui-eyebrow cxs-rp-heading",id:`cxs-rp-heading-${t}`,text:"Reporters"}),o=i("p",{class:"cxs-rp-summary"}),a=i("ul",{class:"cxs-rp-list"}),s=F({label:"Reply by email",variant:"secondary",size:"dense",id:"cxs-rp-reply"}),l=i("div",{class:"cxs-rp-actions"},[s]),c=i("form",{class:"cxs-rp-composer"}),d=i("ul",{class:"cxs-rp-timeline","aria-label":"Emails to reporters"}),p=i("section",{class:"cxs-rp","aria-labelledby":n.id},[n,o,a,l,c,d]);p.hidden=!0,c.hidden=!0;let m=i("textarea",{class:"cxs-rp-input",id:`cxs-rp-body-${t}`});m.setAttribute("rows","5"),m.setAttribute("maxlength",String(qs)),m.setAttribute("aria-describedby",`cxs-rp-help-${t} cxs-rp-count-${t}`);let u=i("label",{class:"cxs-rp-label",text:"Your reply"});u.setAttribute("for",m.id);let x=i("p",{class:"cxs-rp-help",id:`cxs-rp-help-${t}`}),S=i("span",{class:"cxs-rp-count",id:`cxs-rp-count-${t}`}),f=i("p",{class:"cxs-rp-error",role:"alert"});f.hidden=!0;let I=F({label:"Send reply",variant:"primary",size:"dense",type:"submit"}),g=F({label:"cancel",variant:"ghost",size:"dense"});c.append(u,m,i("div",{class:"cxs-rp-meta"},[x,S]),f,i("div",{class:"cxs-rp-actions"},[I,g]));let v=null,E=!1,w=!1,R=()=>v?.reporters.filter(K=>K.status==="active").length??0,j=()=>{S.textContent=`${m.value.length} / ${qs}`,I.disabled=E||m.value.trim()===""},B=K=>{f.hidden=K===null,f.textContent=K??""},U=K=>{c.hidden=!0,s.setAttribute("aria-expanded","false"),K&&s.focus()},V=K=>{v=K;let ee=K.reporters.length>0||K.messages.length>0;if(p.hidden=!ee,e.onVisible?.(ee),!ee)return;let oe=R();o.textContent=`${oe} asked to hear back`,a.replaceChildren(...K.reporters.map(q=>{let T=i("li",{class:"cxs-rp-row"},[i("span",{class:"cxs-rp-address",text:q.maskedEmail}),i("span",{class:"cxs-rp-date",text:`reported ${De(q.reportedAt)}`})]);return q.status==="stopped"&&T.append(Ke("stopped","status")),q.fixedNoticeSentAt&&T.append(i("span",{class:"cxs-rp-date",text:`fixed email sent ${De(q.fixedNoticeSentAt)}`})),T})),s.disabled=oe===0,oe===0?(s.title=du,U(!1)):s.removeAttribute("title"),x.textContent=`Sends one email to each of the ${oe} reporters. They can answer you at ${K.replyTo??"your address"}.`;let A=[...K.messages].sort((q,T)=>q.sentAt<T.sentAt?1:q.sentAt>T.sentAt?-1:0);d.replaceChildren(...A.map(uu)),d.hidden=A.length===0},re=async()=>{try{return V(await Fs(t,r)),!0}catch(K){return r.aborted||w||K instanceof W&&e.onAuthError(),!1}};return s.setAttribute("aria-expanded","false"),s.addEventListener("click",()=>{R()!==0&&(c.hidden=!1,s.setAttribute("aria-expanded","true"),B(null),j(),m.focus())}),g.addEventListener("click",()=>{m.value="",B(null),U(!0)}),m.addEventListener("input",j),c.addEventListener("keydown",K=>{K.key!=="Escape"||E||(K.stopPropagation(),g.click())}),c.addEventListener("submit",K=>{K.preventDefault();let ee=m.value.trim();E||ee===""||(E=!0,j(),B(null),js(t,ee).then(async oe=>{E=!1,!w&&(m.value="",U(!0),j(),e.toast(`Reply sent to ${pu(oe.sent,"reporter")}.`,"done"),await re())},oe=>{if(E=!1,!w){if(j(),oe instanceof W){e.onAuthError();return}B(oe instanceof Fe&&oe.status<500?oe.message:Pe(oe))}}))}),j(),re(),{element:p,destroy:()=>{w=!0}}}var Us=["meta","action","summary","analysis","notes","reporters","evidence","reports"],fu=new Set(["copy-line","copy-prompt"]),Js=["(max-width: 899px)","(pointer: coarse)"],mu=4e3,xu=15e3,gu=18e4,vu=1.5,hu="Analysis finished.",bu=50,yu="Your agent reads these with the issue. Editing notes doesn't use AI analysis.",wu="e.g. keep the draft in localStorage, the API change ships separately",ku="notes history",Gs="data-quiet-focus";function Qs(e){let r=e.getRootNode().activeElement;try{return r instanceof HTMLElement&&r.matches(":focus-visible")}catch{return!1}}function Mn(e,t=Qs(e)){if(t){e.focus();return}e.setAttribute(Gs,""),e.addEventListener("blur",()=>e.removeAttribute(Gs),{once:!0}),e.focus({focusVisible:!1})}function Ws(e){if(e==="phone")return!0;try{return Js.some(t=>window.matchMedia(t).matches)}catch{return!1}}function Vs(e){let t=e.issue;return JSON.stringify([e.distill_state,e.distill_error,e.distilled,e.status,e.raised_ref,e.groupingReason,t?.id,t?.revision,t?.status,t?.distillState,t?.distillError,t?.reportCount,t?.analysisOutdated])}function Su(e){return Ve({id:e.submission.id,issue_id:e.submission.issue?.id??null})}function Ys(e){return Je({title:e.submission.distilled?.title??null,raw_preview:e.submission.raw})}function Xs(e){let{submission:t}=e;return{submissionId:t.id,issueId:t.issue?.id??null,revision:t.issue?.revision??null,status:t.status,fixState:e.fixes[0]?.state??null,prUrl:Ct(e.fixes[0]?.prUrl),loadFailed:!1}}function Eu(e){return{submissionId:e,issueId:null,revision:null,status:"",fixState:null,prUrl:null,loadFailed:!0}}function Pn(e){let{host:t,actions:r,regions:n,layout:o}=e;n.content.classList.add("cxs-content"),n.content.dataset.layout=o;let a=new AbortController,s=new Map,l=i("div",{class:"sr-only",role:"status","data-section":"status"}),c=!1,d=null,p=0,m,u=new WeakSet,x=!1,S=Ws(o),f="",I=null,g=null,v=null,E=null,w=null,R,j=!1,B=0,U=null,V=!1,re=C=>(C==="evidence"||C==="reports")&&n.side?n.side:n.content,K=(C,_)=>{let Z=s.get(C);if(_===null){Z?.remove(),s.delete(C);return}if(_.dataset.section=C,Z===_)return;let de=re(C);if(Z&&Z.parentElement===de)Z.replaceWith(_);else{Z?.remove();let Se=null;for(let ye of Us.slice(Us.indexOf(C)+1)){let ve=s.get(ye);if(ve&&ve.parentElement===de){Se=ve;break}}de.insertBefore(_,Se)}s.set(C,_)},ee=()=>d?Xs(d):V?Eu(e.submissionId):null,oe=C=>ws({status:C.submission.status,fix:C.fixes[0]??null,agent:t.agent()}),A=()=>{let C=d;if(!C)return[];let _={ref:Xs(C),data:{submission:C.submission,detail:C.detail},trackers:C.trackers,codingWorkflow:C.codingWorkflow,roles:C.roles,guidance:E?.controller??null,analysisRunning:Rt(C.submission),signal:a.signal};try{return Co(_,t,r)}catch(Z){return console.error("issue more menu failed",Z),[]}},q=async(C,_,Z)=>{x=!0,Le(C,!0);let de=!1;try{de=await Z()}finally{x=!1,Le(C,!1)}de&&fu.has(_)&&C.isConnected&&pa(C)},T=(C,_)=>{let Z=ee();if(!(!Z||x||c))switch(C){case"connect":t.go({page:"settings",section:"agent"});return;case"copy-line":case"copy-prompt":q(_,C,()=>r.copyPrompt(Z));return;case"resolve":q(_,C,()=>r.resolve(Z));return;case"reopen":q(_,C,()=>r.reopen(Z));return;case"ship":q(_,C,()=>r.markShipped(Z))}},H=async C=>{let _=d,Z=ee();if(!(!_||!Z||x||Rt(_.submission))){x=!0,Le(C,!0);try{(await Xt(Z.submissionId,_.submission.issue?.revision)).queued===!1&&t.toast("Analysis was not queued. Try again.","error"),t.onChanged({submissionId:Z.submissionId,issueId:Z.issueId,kind:"analysis"})}catch(de){Cr(t,de,Z)}finally{x=!1,Le(C,!1)}}},$=C=>{let Z=n.content.getRootNode().activeElement;return Z instanceof HTMLElement&&C.some(de=>de?.contains(Z))?Z:null},se=C=>{let _=$([s.get("action"),n.footer]),Z=_?.dataset.action??"",de=_?Qs(_):!1;if(C(),!_||_.isConnected)return;let Se=[s.get("action"),n.footer],ye=Ee=>{for(let Ue of Se){let Ye=Ue?.querySelector(`[data-action="${Ee}"]`);if(Ye)return Ye}return null},ve=ye(Z)??ye("more");ve?ve.focus():Mn(n.heading,de)},pe=C=>{K("action",Ns({load:C,plan:oe(C),agent:t.agent(),compact:S,invoke:T}))},ue=(C,_)=>{let Z=oe(C),de=Ds(Z,S);!_&&de===f||(f=de,n.footer.replaceChildren($s({plan:Z,compact:S,invoke:T,openKeys:Se=>t.openKeySheet(Se),moreItems:A})))},be=C=>{let _=C.submission.issue?.id??null;if(E&&E.issueId===_)return;E?.unbind();let Z=i("section",{class:"cxs-notes"},[i("div",{class:"cxs-notes-head"},[i("p",{class:"ui-eyebrow",text:"notes for your agent"}),i("span",{class:"cxs-hint",text:yu})])]),de=null,Se=()=>{};if(_){let ye=Ji(_,()=>t.onAuthError());ye.element.removeAttribute("aria-label"),ye.element.querySelector("details.guidance-notes")?.setAttribute("open","");let ve=ye.element.querySelector("textarea");ve?.setAttribute("aria-label","notes for your agent"),ve?.setAttribute("placeholder",wu),ye.element.querySelector("details.guidance-notes > p")?.setAttribute("hidden","");let Ee=ye.element.querySelector("details.guidance-history > summary");Ee&&(Ee.textContent=ku),Z.append(ye.element),de=ye;let Ue=As(r,_,ye),Ye=Bs(ye.element);Se=()=>{Ye(),Ue()}}else Z.append(i("p",{class:"cxs-muted",text:"Notes become available once this report is grouped into an issue."}));K("notes",Z),E={issueId:_,controller:de,unbind:Se}},J=C=>{let _={submission:C.submission,detail:C.detail};I||(I=new AbortController);let Z=I.signal;g?g.update(_):(g=Io({data:_,root:n.content.getRootNode(),signal:Z,onAuthError:()=>t.onAuthError()}),K("evidence",g.element));let de=C.submission.issue?.id??null;if(de===null)w?.block.destroy(),w=null,K("reporters",null);else if(!w||w.issueId!==de){w?.block.destroy();let Se=null,ye=Ks({issueId:de,signal:Z,onAuthError:()=>t.onAuthError(),toast:(ve,Ee)=>t.toast(ve,Ee),onVisible:ve=>{c||!Se||K("reporters",ve?Se:null)}});Se=ye.element,w={issueId:de,block:ye}}C.detail?v?v.update(C.detail):(v=Ro({detail:C.detail,signal:Z,onShowEvidence:Se=>g?.showReport(Se),onAuthError:()=>t.onAuthError()}),K("reports",v.element)):v&&(K("reports",null),v=null)},he=()=>{I?.abort(),I=null,g=null,v=null,w?.block.destroy(),w=null,s.get("reporters")?.remove(),s.delete("reporters"),E?.unbind(),E=null},N=()=>{window.clearTimeout(R),R=void 0,j=!1,B+=1,U&&document.removeEventListener("visibilitychange",U),U=null},G=()=>{let C=d;if(!C||!Rt(C.submission)){N();return}if(j)return;j=!0,B+=1;let _=B,Z=Date.now(),de=mu,Se=()=>!c&&j&&_===B,ye=async()=>{if(R=void 0,!Se())return;if(document.visibilityState==="hidden"){U=()=>{document.visibilityState!=="hidden"&&(document.removeEventListener("visibilitychange",U),U=null,ye())},document.addEventListener("visibilitychange",U);return}let ve=null;try{ve=await ft(e.submissionId)}catch(Ye){if(Ye instanceof W){N(),c||t.onAuthError();return}}if(!Se())return;ve&&d&&Vs(ve)!==Vs(d.submission)&&await X(ve);let Ee=d;if(!Se()||!Ee||!Rt(Ee.submission)){N();return}let Ue=Math.min(xu,Math.round(de*vu));if(Date.now()-Z+Ue>gu){N();return}de=Ue,R=window.setTimeout(()=>{ye()},de)};R=window.setTimeout(()=>{ye()},de)},te=()=>{let C=t.appName()??"this app",_=F({label:"back to the inbox",variant:"primary",onClick:()=>e.close()});return We({heading:"Issue not found",body:`No issue has the ID ${e.label} in ${C}. It may have been deleted, or it belongs to another app.`,action:_,headingLevel:3})},D=()=>{he(),N(),s.clear(),f="",n.content.replaceChildren(),n.side?.replaceChildren(),n.footer.replaceChildren()},ae=()=>{D(),d=null,n.heading.textContent=e.label,n.content.append(te()),e.onShown?.()},h=C=>{let _=d;_===null&&(D(),n.content.prepend(l)),d=C,n.heading.textContent=Ys(C),K("meta",Ps(C)),se(()=>{pe(C),ue(C,!1)}),K("summary",Hs({load:C,isMember:t.isMember(),openBilling:()=>t.go({page:"settings",section:"billing"}),openAiSettings:()=>t.go({page:"settings",section:"ai"}),reanalyse:Z=>{H(Z)},live:_!==null})),K("analysis",Os(C)),be(C);try{J(C)}catch(Z){console.error("issue parts failed to mount",Z)}window.clearTimeout(m),l.textContent="",_&&Rt(_.submission)&&!Rt(C.submission)&&(C.submission.distill_state??C.submission.issue?.distillState)==="done"&&(m=window.setTimeout(()=>{c||(l.textContent=hu)},bu)),e.onShown?.(),G()},M=()=>{c||d||(V=!0)},k=C=>{if(!(c||u.has(C))){if(V=!1,C.kind==="auth"){D(),d=null;return}if(C.kind==="missing"){ae();return}h(C.load)}},L=async()=>{p+=1;let C=p;try{let _=await wo({id:e.submissionId,isMember:t.isMember()});return C!==p&&u.add(_),_}catch(_){if(_ instanceof W)return c||t.onAuthError(),{kind:"auth"};throw _}};async function X(C){if(c)return;p+=1;let _=p,Z;try{Z=await wo({id:e.submissionId,isMember:t.isMember(),submission:C})}catch(de){if(c||_!==p)return;de instanceof W?t.onAuthError():t.toast(Pe(de),"error");return}c||_!==p||k(Z)}let le=()=>{let C=Ws(o);if(C===S)return;S=C;let _=d;_&&se(()=>{pe(_),ue(_,!0)})},ge=()=>{c||(c=!0,a.abort(),window.clearTimeout(m),N(),he(),e.onDestroy?.())},xe={ref:ee,displayId:()=>d?Su(d):e.label,title:()=>d?Ys(d):null,reload:()=>{X()},focusHeading:()=>Mn(n.heading),destroy:ge};if(o!=="phone")for(let C of Js)Bt(C,le,a.signal);return e.signal.aborted?ge():e.signal.addEventListener("abort",ge,{once:!0}),{view:xe,load:L,apply:k,markFailed:M,destroy:ge}}var Tu="This is on Testosaurus's side, not your connection.",Iu=500;function pr(e){return e instanceof Fe&&e.status>=Iu?Tu:null}function Zs(e,t,r){return{label:n=>r.labelOf(n),render:async(n,o,a)=>{o.header.append(F({label:"open full page",variant:"ghost",size:"dense",onClick:()=>r.openFullPage(n)})),a.addEventListener("abort",()=>r.onView(null),{once:!0});let s=null,l=()=>{let m=s?.view.displayId();if(!m)return;let u=o.header.querySelector(".cx-pane-id");u&&u.textContent!==m&&(u.textContent=m),o.header.closest("aside")?.setAttribute("aria-label",`Issue ${m}`)};s=Pn({layout:"pane",submissionId:n,label:r.labelOf(n),host:e,actions:t,regions:{heading:o.heading,content:o.body,side:null,footer:o.footer},signal:a,close:()=>r.close(),onShown:l});let c=!1,d=null,p=async()=>{if(c)return;c=!0,d?.setRetrying(!0),o.body.setAttribute("aria-busy","true");let m;try{m=await s.load()}catch(u){if(c=!1,o.body.removeAttribute("aria-busy"),a.aborted)return;let x=d!==null;s.markFailed(),x||r.onView(s.view),d=nt({failureText:`Couldn't load ${r.labelOf(n)}.`,hintText:pr(u)??sr},()=>{p()}),o.body.replaceChildren(d.element);return}c=!1,o.body.removeAttribute("aria-busy"),!a.aborted&&(d=null,o.body.replaceChildren(),s.apply(m),r.onView(s.view))};await p()}}}function el(e){let t=i("button",{type:"button",class:"cxs-back cxs-bar-button"});return t.append(i("span",{"aria-hidden":"true",text:"\u2190"})," inbox"),t.addEventListener("click",()=>e.close()),t}function tl(e,t){let r=i("span",{class:"cxs-bar-hint"});return r.append(...e,` ${t}`),r}function rl(e,t,r,n){let o=i("button",{type:"button",class:"cxs-bar-button cxs-pager-button","aria-label":e});return o.append(i("span",{"aria-hidden":"true",text:t})),o.addEventListener("click",()=>r.move(n)),o}function Lu(e,t){let r=e.layout==="phone",n=i("span",{class:"cxs-bar-id",text:e.label}),o=i("span",{class:"cxs-bar-pos"}),a=i("header",{class:"cxs-bar","data-variant":r?"phone":"page"});if(r){let l=i("div",{class:"cxs-bar-center"},[n]),c=i("div",{class:"cxs-pager"},[rl("previous issue","\u2191",t,-1),rl("next issue","\u2193",t,1)]);a.append(el(t),l,c)}else a.append(el(t),n,i("span",{class:"cxs-bar-keys"},[tl([Ce("K"),Ce("J")],"prev / next issue"),tl([Ce("esc")],"back to inbox")]));let s=l=>{n.textContent=l;let c=t.position();if(!c){o.remove();return}let d=r?"":t.sortLabel();o.textContent=`${c.index+1} of ${c.total}${d?` \xB7 ${d}`:""}`,o.isConnected||n.after(o)};return s(e.label),{element:a,sync:s}}function nl(e,t,r,n,o,a){let s=i("h2",{class:"cxs-title",text:a.label});s.setAttribute("tabindex","-1");let l=i("div",{class:"cxs-content"}),c=i("div",{class:"cxs-col-main"},[s,l]),d=a.layout==="page"?i("div",{class:"cxs-col-side"}):null,p=i("footer",{class:"cxs-footer"}),m=Lu(a,o),u=i("div",{class:"cxs-page-body"},d?[c,d]:[c]),x=i("div",{class:"cxs-page","data-layout":a.layout},[m.element,u,p]);e.replaceChildren(x);let S=null,f=null,I=Pn({layout:a.layout,submissionId:t,label:a.label,host:r,actions:n,regions:{heading:s,content:l,side:d,footer:p},signal:a.signal,close:()=>o.close(),onShown:()=>m.sync(I.view.displayId()),onDestroy:()=>{S?.dispose(),x.remove()}});return a.signal.aborted||(S=Et({container:l,shape:"pane",loadingLabel:`Loading ${a.label}\u2026`,failureText:`Couldn't load ${a.label}.`,get hintText(){return pr(f)??sr},onFailure:g=>{f=g,I.markFailed()},load:()=>I.load(),render:g=>I.apply(g)}),S.run(),Mn(s)),I.view}function Hn(e){return{submissionId:e.id,issueId:e.issue_id??null,revision:e.issue_revision??null,status:e.status,fixState:e.fix_state??null}}function ol(e){return Cs(e)}function il(e,t,r){return Zs(e,t,r)}function al(e,t,r,n,o,a){return nl(e,t,r,n,o,a)}var Au={resolved:"resolving",dismissed:"dismissing",tracker:"sending"},Cu={resolved:"resolve",dismissed:"dismiss",tracker:"send"};function On(){return i("span",{class:"cxi-sep","aria-hidden":"true",text:"\xB7"})}function sl(e){let t=e.getRootNode(),r=t instanceof ShadowRoot||t instanceof Document?t.activeElement:null;return r!==null&&e.contains(r)}function ll(e){let t=new Set,r=!1,n=null,o=null,a=!1,s=i("div",{class:"cxi-bulk","aria-label":"Bulk actions"});s.setAttribute("role","group"),s.hidden=!0;let l=null,c=[],d=()=>{if(s.hidden=t.size===0,t.size===0){s.replaceChildren(),l=null,c=[];return}if(r&&l!==null&&s.contains(l)){l.textContent=n??`${t.size} selected`;for(let R of c)uo(R,!0);s.setAttribute("aria-busy","true");return}let f=i("span",{class:"cxi-bulk-count",text:n??`${t.size} selected`});f.setAttribute("role","status");let I=F({label:"resolve",variant:"secondary",size:"dense",hint:"R",id:"inbox-bulk-resolve",onClick:()=>{x("resolved")}}),g=F({label:"dismiss",variant:"secondary",size:"dense",id:"inbox-bulk-dismiss",onClick:()=>{x("dismissed")}}),v=F({label:"clear",variant:"ghost",size:"dense",hint:"esc",id:"inbox-bulk-clear",onClick:()=>u()}),E=[I,g],w=[f,On(),I,On(),g];if(o!==null){let R=F({label:`send to ${o}`,variant:"secondary",size:"dense",hint:"T",id:"inbox-bulk-send",onClick:()=>{x("tracker")}});E.push(R),w.push(On(),R)}if(E.push(v),w.push(On(),v),r)for(let R of E)uo(R,!0);s.setAttribute("aria-busy",String(r)),s.replaceChildren(...w),l=f,c=E},p=()=>{a||(a=!0,e.loadTracker().then(f=>{o=f,d()},()=>{}))},m=()=>{t.size>0&&p(),d(),e.onChange()},u=()=>{if(r||t.size===0)return;let f=sl(s);t.clear(),m(),f&&e.returnFocus()},x=async f=>{if(r||t.size===0||f==="tracker"&&o===null)return;r=!0;let I=sl(s),g=e.rows(),v=new Map;for(let re of t){let K=g.find(A=>A.id===re);if(!K)continue;let ee=K.issue_id??K.id,oe=v.get(ee);oe?oe.ids.push(re):v.set(ee,{row:K,ids:[re]})}let E=0,w=0,R=null,j=0,B=[];for(let re of v.values()){j+=1,n=`${Au[f]} ${j} of ${v.size}\u2026`,d();let K=!1;try{if(f==="tracker")K=await e.sendToTracker(Hn(re.row));else{let ee=await e.setStatus(re.row.id,f,re.row.issue_revision??void 0);B.push({id:re.row.id,status:re.row.status,raisedRef:re.row.raised_ref??void 0,revision:ee.issue?.revision}),K=!0}}catch(ee){if(ee instanceof W){r=!1,n=null,d(),I&&e.returnFocus(),e.onAuthError();return}R??(R=ee)}if(K){E+=1;for(let ee of re.ids)t.delete(ee)}else w+=1}if(n=null,r=!1,d(),e.onChange(),await e.reload(),I&&e.returnFocus(),E===0&&w===0)return;if(E===0){let re=R===null?"":` ${Pe(R)}`;e.toast(`Couldn't ${Cu[f]} ${ke(w,"issue")}.${re}`,"error");return}let U=f==="tracker"?`sent ${E} to ${o}`:`${f} ${E}`,V=w>0?`${U} \xB7 ${w} failed`:U;f==="tracker"?e.toast(V,"done"):e.toast(V,"done",{action:{label:"undo",hint:"U",key:"u",run:()=>{S(B)}}})},S=async f=>{let I=0,g=0;for(let v of f)try{await e.restoreStatus(v.id,v.status,v.status==="raised"?v.raisedRef:void 0,v.revision),I+=1}catch(E){if(E instanceof W){I>0&&await e.reload(),e.onAuthError();return}g+=1}await e.reload(),I>0&&e.toast(`restored ${I}`,"done"),g>0&&e.toast(`Couldn't undo ${ke(g,"issue")}.`,"error")};return{root:s,has:f=>t.has(f),count:()=>t.size,ids:()=>Array.from(t),set:(f,I)=>{r||I!==t.has(f)&&(I?t.add(f):t.delete(f),m())},toggle:f=>{r||(t.has(f)?t.delete(f):t.add(f),m())},clear:u,selectAll:(f,I)=>{if(!r){for(let g of f)I?t.add(g):t.delete(g);m()}},prune:f=>{let I=!1;for(let g of Array.from(t))f.has(g)||(t.delete(g),I=!0);I?m():d()},busy:()=>r,canSend:()=>o!==null,run:x}}function Ru(e,t){return`We saw reports from ${e} in the last 24 hours. ${t??"This app"} doesn't allow it yet.`}function cl(){let e=i("p",{class:"cxi-blocked-added",role:"status",text:"Added. Send the report again."});return e.setAttribute("tabindex","-1"),e}async function Mu(e){let{items:t}=await st(),r=t.find(n=>n.id===e.projectId);return r?(r.domains??"").split(",").map(n=>n.trim()).filter(Boolean):e.hosts}function dl(e){let t=e.rejection.host,r=i("div",{class:"cxi-blocked"}),n=i("p",{class:"cxi-blocked-failure",role:"alert"}),o=F({label:`allow ${t}`,variant:"secondary",size:"dense"});return o.addEventListener("click",()=>{o.getAttribute("aria-disabled")!=="true"&&(o.setAttribute("aria-disabled","true"),n.textContent="",Mu(e).then(a=>Sa(e.projectId,[...a.filter(s=>s!==t),t].join(", "))).then(a=>{e.signal.aborted||e.onAllowed(a)}).catch(a=>{if(!e.signal.aborted){if(a instanceof W){e.onAuthError();return}n.textContent=`\u2717 ${Pe(a)}`}}).finally(()=>o.removeAttribute("aria-disabled")))}),r.append(nn({message:Ru(t,e.appName),action:o,live:!0}),n),r}var Pu=[10,25,50,100],No=25,Hu=["impact","created","first","reports"],Ou=["resolved","dismissed","raised","all"],Nu=["critical","high","medium","low"],_u=["proposed","shipped"],Du=/^[A-Za-z0-9_-]{1,40}$/,pl=/^\d{4}-\d{2}-\d{2}$/,$u=200,Rr=2e3,ul={impact:"ranked by priority",created:"sorted by last report",first:"sorted by first seen",reports:"sorted by reports"},zu={created:"last report",first:"first seen",reports:"reports"},Bu={open:"open",resolved:"resolved",dismissed:"dismissed",raised:"sent to tracker",all:"all"},Fu={open:"open issues",resolved:"resolved issues",dismissed:"dismissed issues",raised:"issues sent to a tracker",all:"issues"},ju={q:"",status:"open",category:"",severity:"",url:"",from:"",to:"",display:"issues",sort:"impact",order:"desc",page:1,perPage:No,fix:null};function ur(e,t){return(e??"").trim().slice(0,t)}function Mr(e,t){return e==="reports"?"created":t}function fl(e){let t=typeof e=="string"?new URLSearchParams(e):e,r=t.get("display")==="reports"?"reports":"issues",n=t.get("sort"),o=n!==null&&Hu.includes(n)?n:"impact",a=t.get("status"),s=Number(t.get("page")),l=Number(t.get("perPage")),c=ur(t.get("category"),Rr),d=ur(t.get("severity"),Rr),p=ur(t.get("from"),Rr),m=ur(t.get("to"),Rr),u=t.get("fix");return{q:ur(t.get("q"),$u),status:a!==null&&Ou.includes(a)?a:"open",category:Du.test(c)?c:"",severity:Nu.includes(d)?d:"",url:ur(t.get("url"),Rr),from:pl.test(p)?p:"",to:pl.test(m)?m:"",display:r,sort:o,order:t.get("order")==="asc"&&Mr(r,o)!=="impact"?"asc":"desc",page:Number.isSafeInteger(s)&&s>0?s:1,perPage:Pu.includes(l)?l:No,fix:r==="issues"&&u!==null&&_u.includes(u)?u:null}}function _o(e){let t=e.display==="reports";return{...e,order:e.order==="asc"&&Mr(e.display,e.sort)!=="impact"?"asc":"desc",fix:t?null:e.fix}}function qu(e){return e==="open"?"open":e==="all"?"":e}function Do(e,t){let r={};t&&(r.project=t),e.q&&(r.q=e.q);let n=qu(e.status);return n&&(r.status=n),e.category&&(r.category=e.category),e.severity&&(r.severity=e.severity),e.url&&(r.url=e.url),e.from&&(r.from=e.from),e.to&&(r.to=e.to),r}function Nn(e,t){let r=e.display==="reports",n={...Do(e,t),sort:Mr(e.display,e.sort),dir:e.order,page:String(e.page),perPage:String(e.perPage)};return!r&&e.fix&&(n.fix=e.fix),n}function ml(e,t){return{...Do(e,t),page:"1",perPage:"1"}}function xl(e,t){return Do(e,t)}function gl(e,t){switch(e){case"status":return t==="open"?null:String(t);case"display":return t==="reports"?"reports":null;case"sort":return t==="impact"?null:String(t);case"order":return t==="asc"?"asc":null;case"page":return t===1?null:String(t);case"perPage":return t===No?null:String(t);default:return t===""||t===null?null:String(t)}}function $o(e){let t={};for(let r of Object.keys(e))t[r]=gl(r,e[r]);return t}function vl(e,t={}){let r=_o({...e,...t}),n={};for(let o of Object.keys(ju)){let a=gl(o,r[o]);a!==null&&(n[o]=a)}return r.display==="reports"&&delete n.sort,n}function zo(e){return e.display==="reports"?"sorted by received":ul[e.sort]}function hl(e){return e.display==="reports"?null:e.sort==="impact"?{lead:"priority = severity, then report count",link:`switch to ${zu.created}`,sort:"created"}:{lead:ul[e.sort],link:"switch to priority",sort:"impact"}}function bl(e){return e.display==="reports"?"reports":Fu[e.status]}function yl(e){return!!(e.q||e.category||e.severity||e.url||e.from||e.to||e.fix)}function Bo(e){let t=[];return e.status!=="open"&&t.push(`Status: ${Bu[e.status]}`),e.severity&&t.push(`Severity: ${e.severity}`),e.category&&t.push(`Category: ${e.category}`),e.fix&&t.push(`Fix: ${e.fix}`),e.url&&t.push(`Page: ${e.url}`),e.from&&t.push(`From: ${e.from}`),e.to&&t.push(`To: ${e.to}`),e.q&&t.push(`Filter: \u201C${e.q}\u201D`),t}var Sl="testosaurus.milestones.done.",Ku=new Set(["pending","processing"]),Uu={done:"\u2713",progress:"\u2026",todo:"\u25CB",unknown:"\xB7"},Gu={done:"done",progress:"in progress",todo:"not started",unknown:"checking"};function Wu(e){return e?.state!=null&&Ku.has(e.state)}function El(e){if(!e.owner)return null;let t=e.agent;return t===null?"unknown":t.kind==="active"||t.kind==="idle"?"done":t.kind==="ready"?"progress":"todo"}function Vu(e,t,r,n,o={}){let a=!!e.first_submission_at,s=o.recentRejection??null,l=!!o.rejected||s!==null||!!e.widget_first_seen_at,c=a?"done":l?"progress":"todo",d=e.distill_enabled!==!1,p="todo",m=null;e.first_insight_at?p="done":a&&(d?Wu(n)?(m="running",p="progress"):m="not-run":m="off");let u=(e.domains??"").split(",").map(x=>x.trim()).filter(Boolean);return{report:c,analysis:p,analysisNote:m,agent:El(t),tokenReady:r,firstReportId:n?.id??null,recentRejection:s,domains:u}}function Tl(e,t){return e.agent===null?e:{...e,agent:El({owner:!0,agent:t})}}function Yu(e){return[e.report,e.analysis,e.agent].every(t=>t===null||t==="done")}async function _n(e,t,r){let[n,o]=await Promise.all([st(),r.owner?Oi(e):Promise.resolve(null)]),a=n.items.find(d=>d.id===e);if(!a)throw new Error("App not found.");let s=o?.items.some(d=>!d.revoked_at)??!1,l=null;if(a.first_submission_at&&!a.first_insight_at){r.signal?.throwIfAborted();let p=(await Ie({project:e,sort:"created",dir:"asc",perPage:"1"},r.signal)).items[0];l=p?{id:p.id,state:p.distill_state??null}:null}let c={};if(r.owner&&!a.first_submission_at){r.signal?.throwIfAborted();let d=await Xu(e);d!==null&&(c={rejected:d.rejection!=null,recentRejection:d.recentRejection??null})}return Vu(a,r.owner?{owner:!0,agent:t}:{owner:!1},s,l,c)}async function Xu(e){try{return await Ea(e)}catch(t){if(t instanceof W)throw t;return null}}function Fo(e,t,r,n){let o=r==="done"&&n?"cxk-milestone-glyph agent-milestone-done":"cxk-milestone-glyph",a=i("div",{class:"cxk-milestone"},[i("span",{class:"cxk-milestone-step",text:e}),i("span",{class:"cxk-milestone-label",text:t}),i("span",{class:o,"aria-hidden":"true",text:Uu[r]}),i("span",{class:"cxk-sr",text:Gu[r]})]);return a.dataset.state=r,a}function wl(e,t){let r=i("a",{class:"cxk-milestone-link",href:e,text:t});return r.setAttribute("data-cx-nav",""),r}function kl(e,t){let r=Xe({label:e,href:t,variant:"primary"});return r.setAttribute("data-cx-nav",""),r}function Ju(e,t){switch(e.analysisNote){case"running":return i("p",{class:"cxk-milestone-note",text:"\u2026 analysing your first report"});case"off":return i("p",{class:"cxk-milestone-note"},[i("span",{text:"AI analysis is off for this app \xB7 "}),wl(t.ai,"turn it on")]);case"not-run":{let r=i("p",{class:"cxk-milestone-note"});return e.firstReportId===null?(r.textContent="AI analysis did not run on your first report",r):(r.append(document.createTextNode("AI analysis did not run on your first report \xB7 "),wl(t.report(e.firstReportId),"see why")),r)}default:return null}}function Dn(e,t){if(Yu(e))return null;let r=i("section",{class:"cxk-milestones","aria-label":"setup"}),n=i("div",{class:"cxk-milestone-cells"},[Fo("01","widget sent a report",e.report,!1),Fo("02","AI analysed it",e.analysis,!1)]);e.agent!==null&&n.append(Fo("03","agent connected",e.agent,!0)),r.append(n);let o=null;return e.report!=="done"?o=kl(e.tokenReady?"send a test report":"install the widget",t.install):e.analysis!=="done"?o=Ju(e,t):(e.agent==="todo"||e.agent==="progress")&&(o=kl("connect claude code",t.agent)),o&&r.append(i("div",{class:"cxk-milestone-action"},[o])),r}function Il(e){try{return localStorage.getItem(`${Sl}${e}`)==="1"}catch{return!1}}function Ll(e){try{localStorage.setItem(`${Sl}${e}`,"1")}catch{return}}function Cl(e,t){return t?e.q&&!Bo({...e,q:""}).length?"text":"filters":e.status==="open"?null:e.status==="resolved"?"resolved":e.status==="all"?"no-reports":"filters"}function Pr(e,t){let r=sn();e==="blink"&&r.element.classList.add("cxi-testo-rest");let n=()=>{let o=new MutationObserver(()=>{r.element.isConnected||(r.destroy(),o.disconnect())});o.observe(r.element.getRootNode(),{childList:!0,subtree:!0}),t.addEventListener("abort",()=>{r.destroy(),o.disconnect()},{once:!0})};return queueMicrotask(()=>{!r.element.isConnected||t.aborted||(e==="walk"?r.walk():r.pulse(),n())}),r.element}function Qu(e,t){let r=Xe({label:e,href:t,variant:"secondary"});return r.setAttribute("data-cx-nav",""),r}function Zu(e){return e.member?Xe({label:"read the quickstart",href:"/docs/quickstart",external:!0,variant:"secondary"}):Qu("install the widget",e.links.install)}function ef(e){let t=e.milestones,r=e.member||e.projectId===null||t===null?null:t.recentRejection;if(r===null)return null;let n=e.allowedHosts??t.domains;return e.allowedHosts!==null&&e.allowedHosts.includes(r.host)?i("div",{class:"cxi-blocked"},[cl()]):n.includes(r.host)?null:dl({projectId:e.projectId,appName:e.appName,rejection:r,hosts:n,signal:e.signal,onAllowed:e.onAllowed,onAuthError:e.onAuthError})}function Al(e){return e.querySelector(".ui-empty-actions")?.remove(),e}function Rl(e){let t=e.state.display==="reports"?"reports":"issues",r=document.createElement("div");switch(r.className="cxi-empty",e.kind){case"no-reports":{let n=!e.member&&e.milestones?Dn(e.milestones,e.links):null;n&&r.append(n);let o=ef(e);o&&r.append(o);let a=We({art:Pr("walk",e.signal),eyebrow:"inbox",heading:"No reports yet",body:"Reports land here a few seconds after a tester sends one. Send a test report from your app to see the whole loop.",action:Zu(e)});r.append(n?.querySelector(".cxk-milestone-action")?Al(a):a);break}case"filters":r.append(We({art:Pr("walk",e.signal),heading:`No ${t} match these filters`,body:Bo(e.state).join(" \xB7 "),action:F({label:"clear filters",variant:"secondary",onClick:e.actions.clearFilters})}));break;case"text":r.append(We({art:Pr("walk",e.signal),heading:`No ${t} match \u201C${e.state.q}\u201D`,body:"The filter searches titles, paths and report text.",action:F({label:"clear filter",variant:"secondary",onClick:e.actions.clearText})}));break;case"resolved":r.append(Al(We({art:Pr("walk",e.signal),heading:"Nothing resolved yet",body:"Resolve an issue with R, or once its fix ships.",action:document.createElement("span")})));break;case"no-open":r.append(We({art:Pr("blink",e.signal),heading:`No open ${t}`,body:e.resolved>0?`${e.resolved} resolved so far.`:"Everything else is dismissed.",action:F({label:e.resolved>0?"view resolved":"view all",variant:"secondary",onClick:e.resolved>0?e.actions.viewResolved:e.actions.viewAll})}));break}return r}function Or(e){for(let t of Array.from(e.querySelectorAll(".load-error-retry")))if(!(t.closest("[hidden]")||t.disabled||t.getAttribute("aria-disabled")==="true"))return t;return null}function Ml(e,t){let r=[{keys:"j k",label:"next issue"}];return e!==null&&e.prUrl&&r.push({keys:"p",label:"pull request"}),e!==null&&e.fixState==="proposed"&&r.push({keys:"s",label:"fix shipped"}),t||e?.loadFailed===!0?r.push({keys:"r",label:"retry"}):e!==null&&(e.status==="resolved"||e.status==="dismissed")?r.push({keys:"r",label:"reopen"}):r.push({keys:"r",label:"resolve"}),r.push({keys:"esc",label:"inbox"}),r}function Hr(e){let t=e.mode();return t!=="page"&&t!=="phone"}function Pl(e){let{modes:t,actions:r,bulk:n}=e,o=()=>t.mode()!==null?t.activeRef():e.cursorRef(),a=l=>{let c=o();return c===null?!1:(l(c),!0)},s=l=>t.mode()!==null?t.move(l):e.moveCursor(l);return[{id:"inbox-next",keys:["j"],group:"inbox",label:"next row",caps:["j","\u2193"],run:()=>s(1)},{id:"inbox-previous",keys:["k"],group:"inbox",label:"previous row",caps:["k","\u2191"],run:()=>s(-1)},{id:"inbox-open",keys:["o"],group:"inbox",label:"open the issue",caps:["\u23CE","o"],run:()=>{if(!Hr(t))return!1;let l=e.cursorId();return l===null?!1:(t.open(l,"list"),!0)}},{id:"inbox-select",keys:["x"],group:"inbox",label:"select the row",run:()=>{if(!Hr(t))return!1;let l=e.cursorId();return l===null?!1:(n.toggle(l),!0)}},{id:"inbox-display",keys:["v"],group:"inbox",label:"switch issues and reports",run:()=>Hr(t)?(e.toggleDisplay(),!0):!1},{id:"inbox-export",keys:["e"],group:"inbox",label:"export the list",run:()=>(e.exportList(),!0)},{id:"inbox-copy",keys:["c"],group:"inbox",get label(){return e.copyLabel()},run:()=>a(l=>{r.copyPrompt(l)})},{id:"inbox-resolve",keys:["r"],group:"inbox",label:"resolve or reopen",run:()=>{let l=Or(e.frame);if(l!==null)return l.click(),!0;if(Hr(t)&&n.count()>0){let c=e.cursorRef();return n.busy()||c!==null&&(c.status==="resolved"||c.status==="dismissed")?!1:(n.run("resolved"),!0)}return a(c=>{c.status==="resolved"||c.status==="dismissed"?r.reopen(c):r.resolve(c)})}},{id:"inbox-ship",keys:["s"],group:"inbox",label:"mark fix shipped",run:()=>{let l=o();return l===null||l.fixState!=="proposed"?!1:(r.markShipped(l),!0)}},{id:"inbox-pull-request",keys:["p"],group:"inbox",label:"open the pull request",run:()=>{let l=o();return l===null||l.fixState===null||l.prUrl===null?!1:(r.openPullRequest(l),!0)}},{id:"inbox-tracker",keys:["t"],group:"inbox",label:"send to GitHub or Linear",run:()=>Hr(t)&&n.count()>0?n.busy()||!n.canSend()?!1:(n.run("tracker"),!0):a(l=>{r.sendToTracker(l)})}]}function Nr(e){return e===null?!1:_e().find(t=>t.id===e)?.distill_enabled===!1}function $n(e,t="agent-glyph"){return i("span",{class:t,"aria-hidden":"true",text:e})}function tf(e,t,r){let n=i("span",{class:"agent-line"});return n.append(e,i("span",{class:"agent-name",text:t}),i("span",{class:"agent-state"},[$n("\u2192"),i("span",{text:r})])),n}function Kt(e){if(e.kind==="raised")return xo({kind:"raised",destination:e.destination});if(e.kind!=="proposed"&&e.kind!=="shipped")return xo(e);let t=e.kind==="proposed",r=i("span",{class:`agent-chip agent-chip-${e.kind}`});return r.append(tf(t?$n("\u25CF","agent-dot"):$n("\u2713"),e.agent,t?"fix proposed":"fix shipped")),t&&e.checks&&e.checks.failed>0&&r.append(i("span",{class:"agent-line agent-sub agent-failed"},[$n("\u2717"),i("span",{text:`${e.checks.failed} of ${e.checks.total} checks failed`})])),r}var rf=new Set(["pending","processing"]),nf="analysing\u2026",Hl="not analysed",of="\xB7";function Bn(e,t){return e.classList.add(t),e}function zn(){return i("span",{class:"cxi-sep","aria-hidden":"true",text:of})}function Ol(e,t){let r=St(e.severity);return r||(t&&e.distill_state==="pending"?Hl:rf.has(e.distill_state??"")?nf:Hl)}function Nl(e,t){let r=St(e.severity);return r?Bn(dt(r),"cxi-sev"):i("span",{class:"cxi-sev cxi-sev-none"},[i("span",{class:"cxi-sev-dash","aria-hidden":"true",text:"\u2014"}),i("span",{class:"cxi-sev-word",text:Ol(e,t)})])}function Fn(e,t){return t==="reports"?Je({title:null,raw_preview:e.raw_preview}):Je(e)}function jn(e,t){let r=hr(e,t);return r.kind==="raised"?{kind:"raised",destination:r.destination}:r}function af(e){switch(e.kind){case"none":return"";case"no-fix":return"no fix yet";case"proposed":return e.checks&&e.checks.failed>0?`fix proposed by ${e.agent}, ${e.checks.failed} of ${e.checks.total} checks failed`:`fix proposed by ${e.agent}`;case"shipped":return`fix shipped by ${e.agent}`;case"resolved":return"resolved";case"dismissed":return"dismissed";case"raised":return`sent to ${e.destination}`}}function sf(e,t){return i("span",{class:"cxi-last",title:an(e.created_at),text:rr(e.created_at,t)})}function lf(e,t){let r=jn(e,t.agentKnown);return t.agentKnown?t.folded&&r.kind==="none"?null:i("span",{class:"cxi-agent"},[Kt(r)]):t.folded?null:i("span",{class:"cxi-agent cxi-agent-last"},[sf(e,t.now)])}function cf(e,t){if(t.agentKnown)return null;let r=jn(e,!1);return r.kind==="none"?null:i("span",{class:"cxi-agent cxi-agent-meta"},[Kt(r)])}function jo(e,t){return`received ${new Date(e.created_at).toDateString()===new Date(t).toDateString()?nr(e.created_at):De(e.created_at)}`}function df(e,t){let r=i("span",{class:"cxi-meta"},[i("span",{class:"cxi-id",text:Ve(e)})]);e.category&&r.append(Ke(e.category));let n=tt(e.url);return n&&r.append(i("span",{class:"cxi-path",text:n})),r.append(i("span",{class:"cxi-ago",title:an(e.created_at),text:rr(e.created_at,t.now)})),r}function pf(e,t){let r=i("span",{class:"cxi-meta"},[i("span",{class:"cxi-id",text:`\u2192 ${Ve(e)}`})]),n=tt(e.url);return n&&r.append(i("span",{class:"cxi-path",text:n})),r.append(i("span",{class:"cxi-ago",title:an(e.created_at),text:jo(e,t.now)})),r}function uf(e,t){let r=i("span",{class:"cxi-line cxi-line2"},[Nl(e,t.analysisOff)]);if(t.display==="reports")return r.append(zn(),i("span",{class:"cxi-id",text:`\u2192 ${Ve(e)}`}),zn(),i("span",{class:"cxi-ago",text:jo(e,t.now)})),r;e.category&&r.append(zn(),Ke(e.category));let n=tt(e.url);return n&&r.append(zn(),i("span",{class:"cxi-path",text:n})),r}function ff(e,t,r,n){let o=i("span",{class:"cxi-line cxi-line1"});t.ranked&&o.append(Bn(mo(t.offset+r+1,n),"cxi-rank")),o.append(i("span",{class:"cxi-title",text:Fn(e,t.display)}));let a=i("span",{class:"cxi-main"},[o,uf(e,t)]),s=jn(e,t.agentKnown);t.display==="issues"&&(s.kind==="proposed"||s.kind==="shipped"||s.kind==="raised")&&a.append(i("span",{class:"cxi-line cxi-line3"},[Kt(s)]));let l=[a];return t.display==="issues"&&l.push(_l(e)),l}function mf(e,t,r,n){let o=t.display==="reports",a=o?pf(e,t):df(e,t),s=[];if(t.ranked&&s.push(Bn(mo(t.offset+r+1,n),"cxi-rank")),s.push(Nl(e,t.analysisOff)),s.push(i("span",{class:o?"cxi-issue cxi-report":"cxi-issue"},[i("span",{class:"cxi-title",text:Fn(e,t.display)}),a])),o)return s;s.push(_l(e));let l=cf(e,t);l!==null&&a.append(l);let c=lf(e,t);return c===null||(t.folded?a.append(c):s.push(c)),s}function _l(e){return Bn(Zr(e.report_count??1,{newCount:e.new_reports??0}),"cxi-count")}function xf(e,t){let r=[Fn(e,t.display),Ol(e,t.analysisOff)];if(t.display==="issues"){let n=e.report_count??1;r.push(`${n} ${n===1?"report":"reports"}`),e.new_reports&&r.push(`${e.new_reports} new`),t.agentKnown||r.push(`last report ${rr(e.created_at,t.now)}`);let o=af(jn(e,t.agentKnown));o&&r.push(o)}else r.push(jo(e,t.now));return r.join(", ")}function Dl(){let e=i("input",{class:"cxi-check-input"});e.setAttribute("type","checkbox");let t=i("label",{class:"cxi-check"},[e]),r=i("a",{class:"cxi-link"}),n=i("div",{class:"cxi-row"},[t,r]);return n.setAttribute("role","listitem"),n}function $l(e,t,r,n,o){let a=e.querySelector("a.cxi-link"),s=e.querySelector("input.cxi-check-input"),l=St(r.severity);e.className=l!==null&&l!=="low"?`cxi-row ${Qr(l)}`:"cxi-row",e.dataset.id=r.id,o?a.setAttribute("aria-current","true"):a.removeAttribute("aria-current"),a.dataset.id=r.id,a.setAttribute("href",t.href(r.id)),a.setAttribute("aria-label",xf(r,t)),a.classList.toggle("cxi-link-phone",t.narrow),a.replaceChildren(...t.narrow?ff(r,t,n,o):mf(r,t,n,o)),s.setAttribute("aria-label",`Select ${Fn(r,t.display)}`)}function zl(e){let t=i("input",{class:"cxi-check-input",id:"inbox-select-all"});t.setAttribute("type","checkbox"),t.setAttribute("aria-label","Select all on this page");let r=i("label",{class:"cxi-check"},[t]),n=i("div",{class:e.narrow?"cxi-head-cells cxi-head-phone":"cxi-head-cells","aria-hidden":"true"});return e.narrow?n.append(i("span",{class:"cxi-head-cell",text:"select all"})):e.display==="reports"?n.append(i("span",{class:"cxi-head-cell",text:"severity"}),i("span",{class:"cxi-head-cell",text:"report"})):(e.ranked&&n.append(i("span",{class:"cxi-head-cell",text:"#"})),n.append(i("span",{class:"cxi-head-cell",text:"severity"}),i("span",{class:"cxi-head-cell",text:"issue"}),i("span",{class:"cxi-head-cell cxi-head-end",text:"reports"})),e.folded||n.append(i("span",{class:"cxi-head-cell",text:e.agentKnown?"agent":"last report"}))),{root:i("div",{class:"cxi-head"},[r,n]),selectAll:t}}var _r=1024,gf=150;function Bl(e,t){let{layout:r}=t,n=t.followDelayMs??gf,o=i("aside",{class:"cx-pane",hidden:!0}),a=null,s=null,l,c,d=()=>{window.clearTimeout(l),window.clearTimeout(c),l=void 0,c=void 0},p=()=>{window.clearTimeout(c),c=void 0,s?.abort(),s=null},m=(x,S)=>{p();let f=new AbortController;s=f;let{signal:I}=f;a=x;let g=e.label(x);r.dataset.paneOpen="true",o.hidden=!1,o.setAttribute("aria-label",`Issue ${g}`);let v=t.position(x),E=[i("span",{class:"cx-pane-id",text:g})];v&&E.push(i("span",{class:"cx-pane-pos",text:`${v.index+1} of ${v.total}`}));let w=i("span",{class:"cx-pane-keys"},[Ce("K"),Ce("J")]);w.append(" move"),E.push(w);let R=i("button",{type:"button",class:"cx-pane-close","aria-keyshortcuts":"Escape","aria-label":"close"},[Ce("esc")]);R.append(" close"),R.addEventListener("click",()=>t.onRequestClose()),E.push(R);let j=i("div",{class:"cx-pane-bar"},E),B=i("h2",{class:"cx-pane-heading",text:g});B.setAttribute("tabindex","-1");let U=i("div",{class:"cx-pane-loading"}),V=i("div",{class:"cx-pane-body",hidden:!0}),re=i("div",{class:"cx-pane-footer"});o.replaceChildren(j,i("div",{class:"cx-pane-scroll"},[B,U,V]),re),o.setAttribute("aria-busy","true"),S&&B.focus();let K=!1;c=window.setTimeout(()=>{c=void 0,!K&&!I.aborted&&U.replaceChildren(ar("pane"))},ir);let ee=()=>{K=!0,window.clearTimeout(c),c=void 0,o.removeAttribute("aria-busy")},oe;try{oe=e.render(x,{header:j,heading:B,body:V,footer:re},I)}catch(A){oe=Promise.reject(A)}Promise.resolve(oe).then(()=>{I.aborted||(ee(),U.replaceChildren(),V.hidden=!1)},()=>{if(I.aborted)return;ee();let A=nt({failureText:`Couldn't load ${g}.`},()=>m(x,!1));U.replaceChildren(A.element)})},u=()=>{d(),p(),a=null,o.hidden=!0,delete r.dataset.paneOpen};return{element:o,open:x=>{window.clearTimeout(l),m(x,!0)},follow:x=>{a!==null&&(window.clearTimeout(l),l=window.setTimeout(()=>{l=void 0,m(x,!1)},n))},close:u,isOpen:()=>!o.hidden,currentId:()=>a,destroy:()=>{u(),o.remove()}}}var vf=1439;function qo(e){let t=e.getRootNode();return t instanceof ShadowRoot||t instanceof Document?t.activeElement:null}function Fl(e){let{region:t,bulk:r}=e,n=i("div",{class:"cxi-list"});n.setAttribute("role","list");let o=null,a=[],s=null,l=!1,c=null,d=[],p=()=>Array.from(n.querySelectorAll("a.cxi-link")),m=T=>p().find(H=>H.dataset.id===T)??null,u=T=>a.findIndex(H=>H.id===T),x=()=>{let T=S.current()?.dataset.id??null;for(let H of d)H.querySelector("input.cxi-check-input")?.setAttribute("tabindex",H.dataset.id===T?"0":"-1")},S=pn({container:n,items:p,keyOf:T=>T.dataset.id??"",letterKeys:e.letterKeys,onMove:T=>{x(),T.dataset.id&&e.onMoved(T.dataset.id)},signal:e.signal}),f=()=>e.narrow||o===null||o.state.display==="reports"?!1:e.frame.hasAttribute("data-pane-open")&&window.innerWidth>=_r&&window.innerWidth<=vf,I=()=>{let T=o.state;return{display:T.display,ranked:T.display==="issues"&&T.sort==="impact",offset:(T.page-1)*T.perPage,agentKnown:o.agentKnown,narrow:e.narrow,folded:l,analysisOff:e.analysisOff(),now:Date.now(),href:e.href}},g=T=>{let H=a[T];$l(d[T],I(),H,T,H.id===s)},v=()=>{let T=0;a.forEach((H,$)=>{let se=r.has(H.id);se&&(T+=1);let pe=d[$]?.querySelector("input.cxi-check-input");pe&&(pe.checked=se),d[$]?.toggleAttribute("data-selected",se)}),c&&(c.selectAll.checked=a.length>0&&T===a.length,c.selectAll.indeterminate=T>0&&T<a.length)},E=()=>{let T=o.state,H=zl({display:T.display,ranked:T.display==="issues"&&T.sort==="impact",agentKnown:o.agentKnown,narrow:e.narrow,folded:l});return H.selectAll.addEventListener("change",()=>r.selectAll(a.map($=>$.id),H.selectAll.checked)),H},w=()=>{if(o===null)return;let T=E();c&&c.root.parentNode===t&&c.root.replaceWith(T.root),c=T},R=T=>{let{state:H,total:$}=T,se=i("div",{class:"cxi-end"});if(H.page*H.perPage>=$&&se.append(i("span",{class:"cxi-end-count",text:`\u2014 end \xB7 ${$} of ${$} ${bl(H)}`})),T.switchLink){let pe=i("a",{class:"cxi-end-link",href:T.switchLink.href,text:T.switchLink.link});pe.setAttribute("data-cx-nav","exact");let ue=i("span",{class:"cxi-end-sort"});ue.append(document.createTextNode(`${T.switchLink.lead} \xB7 `),pe),se.append(ue)}return se},j=T=>{let{state:H,total:$}=T;if($<=H.perPage)return null;let se=(H.page-1)*H.perPage+1,pe=Math.min($,H.page*H.perPage),ue=Math.ceil($/H.perPage),be=(he,N,G,te)=>{let D=i("button",{id:he,class:"cxi-pager-button",text:N});return D.setAttribute("type","button"),te||D.setAttribute("aria-disabled","true"),D.addEventListener("click",()=>{te&&T.onPage(G)}),D};return i("nav",{class:"cxi-pager","aria-label":"Pages"},[be("inbox-prev","\u2039 prev",H.page-1,H.page>1),i("span",{class:"cxi-sep","aria-hidden":"true",text:"\xB7"}),i("span",{class:"cxi-pager-range",text:`${se}\u2013${pe} of ${$}`}),i("span",{class:"cxi-sep","aria-hidden":"true",text:"\xB7"}),be("inbox-next","next \u203A",H.page+1,H.page<ue)])},B=T=>{if(a.length===0)return;let H=T.keepId&&u(T.keepId)>=0?T.keepId:null;H===null&&T.index!==void 0&&T.index!==null&&(H=a[Math.min(Math.max(T.index,0),a.length-1)].id),H===null&&(H=a[0].id),U(H)};function U(T){let H=m(T);H&&(S.sync(),H.dispatchEvent(new Event("focusin",{bubbles:!0})),x())}let V=()=>{let T=qo(n);return T!==null&&n.contains(T)},re=(T,H)=>{let $=V()||H.focus===!0;o=T,a=T.rows,l=f(),d=a.map(()=>Dl()),n.replaceChildren(...d),a.forEach((be,J)=>g(J)),c=E();let se=T.state,pe=[c.root,n,R(T)],ue=j(T);if(ue&&pe.push(ue),t.replaceChildren(...pe),t.dataset.display=se.display,t.toggleAttribute("data-ranked",se.display==="issues"&&se.sort==="impact"),t.toggleAttribute("data-fold",l),B(H),v(),$&&a.length>0){let be=S.current();be&&!(qo(n)&&n.contains(qo(n)))&&be.focus()}};n.addEventListener("change",T=>{let H=T.target;if(!(H instanceof HTMLInputElement)||!H.classList.contains("cxi-check-input"))return;let $=H.closest(".cxi-row")?.dataset.id;$&&r.set($,H.checked)}),n.addEventListener("click",T=>{let H=T.target,$=H instanceof Element?H.closest("a.cxi-link"):null;!$||!$.dataset.id||T.button!==0||T.metaKey||T.ctrlKey||T.shiftKey||T.altKey||(T.preventDefault(),U($.dataset.id),e.onOpen($.dataset.id))}),n.addEventListener("focusin",x);let K=!1,ee=0,oe=()=>{s!==null&&m(s)?.closest(".cxi-row")?.scrollIntoView({block:"nearest"})},A=()=>{if(o===null)return;let T=f();T!==l&&(l=T,t.toggleAttribute("data-fold",l),a.forEach((H,$)=>g($)),w(),v()),K&&oe()},q=()=>{A(),K=!0,window.cancelAnimationFrame(ee),ee=window.requestAnimationFrame(()=>{K=!1}),oe()};return{rows:()=>a,show:re,clear:()=>{o=null,a=[],d=[],c=null,l=!1,n.replaceChildren()},repaint:T=>{o!==null&&re({...o,...T},{keepId:S.current()?.dataset.id??null})},patchRows:T=>{a=T,o&&(o={...o,rows:[...T]}),a.forEach((H,$)=>g($)),v(),x()},cursorId:()=>a.length===0?null:S.current()?.dataset.id??null,cursorRow:()=>{let T=S.current()?.dataset.id;return a.find(H=>H.id===T)??null},setCursor:U,setOpenRow:T=>{let H=s;if(s=T,o!==null)for(let $ of[H,T]){let se=$===null?-1:u($);se>=0&&g(se)}T!==null?(U(T),q()):A()},focusRow:T=>{let H=T!==null?m(T):null;if(H){S.focusItem(H);return}let $=S.current();if($&&a.length>0){S.focusItem($);return}e.focusFilter()},moveCursor:T=>{if(a.length===0)return!1;if(!V()){let H=S.current();return H?.focus(),H!==null}return S.move(T)!==null},syncSelection:v,refold:A,labelOf:T=>{let H=a.find($=>$.id===T);return Ve(H??{id:T})},position:T=>{let H=u(T);return H<0||o===null?null:{index:(o.state.page-1)*o.state.perPage+H,total:o.total}},neighbour:(T,H)=>{let $=u(T);return $<0?null:a[$+H]?.id??null},hasFocus:V,pageIds:()=>a.map(T=>T.id)}}var jl=60,hf=`(min-width: ${_r}px)`,qn=()=>window.innerWidth>=_r;function ql(e){let{ctx:t,host:r,actions:n,list:o,pageContainer:a}=e,s=t.narrow?"phone":"page",l=new AbortController,c=!1,d=null,p=null,m=null,u=null,x=null,S=null,f=!1,I=!1,g=null,v=!1,E=!1,w=null,R=!1,j=!1;a.classList.add("cxm-page"),a.hidden=!0;let B=()=>t.chromeChanged(),U="",V=()=>{let k=q()?.ref()??null,L=k!==null&&k.submissionId===p?k:null,X=Or(t.frame)!==null;return L===null?`|${X}`:[L.submissionId,L.status,L.fixState,L.prUrl??"",L.loadFailed===!0,X].join("|")},re=new MutationObserver(()=>{if(c||d===null)return;let k=V();k!==U&&(U=k,B())});re.observe(a,{childList:!0,subtree:!0});let K=()=>{let L=t.screen.getRootNode().activeElement;return!L||L===document.body||L===document.documentElement?!0:L instanceof HTMLInputElement&&t.screen.contains(L)&&L.value===""},ee=k=>{w=v?null:k,o.focusRow(k)},oe=k=>{R!==k&&(R=k,o.setHidden(k))},A=k=>{j!==k&&(j=k,t.setImmersive(k))},q=()=>d==="pane"?u:x,T=()=>{if(m)return m;let k=il(r,n,{labelOf:L=>o.labelOf(L),onView:L=>{c||L&&L.ref()?.submissionId!==p||(u=L,B())},openFullPage:L=>N(L),close:()=>G()});return m=Bl(k,{layout:t.frame,position:L=>o.position(L),onRequestClose:()=>G()}),t.frame.append(m.element),re.observe(m.element,{childList:!0,subtree:!0}),m},H=(k,L)=>({position:()=>v?o.position(k):(E=!0,null),sortLabel:()=>o.sortLabel(),move:X=>{L.aborted||te(X)},close:()=>{L.aborted||G()}}),$=k=>{S?.abort();let L=new AbortController;S=L,x=null,a.replaceChildren(),a.dataset.layout=s,a.hidden=!1,oe(!0),A(s==="phone");let X=al(a,k,r,n,H(k,L.signal),{layout:s,label:o.labelOf(k),signal:L.signal});x=X,X.focusHeading()},se=()=>{S?.abort(),S=null,x=null,a.replaceChildren(),a.hidden=!0,delete a.dataset.layout,oe(!1),A(!1)},pe=k=>{let L=T();oe(!1),d="pane",p=k,u=null,o.setOpenRow(k),L.open(k)},ue=k=>{d=s,p=k,$(k),o.setOpenRow(k)},be=()=>{m?.close(),u=null},J=(k,L)=>{if(L==="pane"){(d==="page"||d==="phone")&&se(),pe(k);return}d==="pane"&&be(),ue(k)},he=()=>{d==="pane"?be():se()},N=k=>{c||(t.setParams({id:k},"replace"),I=!1,J(k,"page"),B())};function G(){if(c||d===null||p===null)return;let k=p;he(),d=null,p=null,I=!1,g=null,f?(f=!1,g={id:k,pushed:!0},window.history.back()):t.setParams({id:null},"replace"),o.setOpenRow(null),ee(k),B()}function te(k){if(c||d===null||p===null)return!1;let L=o.neighbour(p,k);return L===null?!1:(t.setParams({id:L},"replace"),d==="pane"?(p=L,u=null,m?.follow(L)):(p=L,$(L)),o.setOpenRow(L),B(),!0)}let D=k=>{p=k,d==="pane"?(u=null,m?.follow(k)):$(k),o.setOpenRow(k),B()},ae=()=>{if(c||d===null||p===null)return;let k=p;if(d==="pane"&&!qn()){I=!0,J(k,"page"),B();return}d!=="pane"&&I&&qn()&&(I=!1,J(k,"pane"),B())},h=()=>{if(c)return;v=!0,d!==null&&p!==null&&o.setOpenRow(p);let k=w;w=null,k!==null&&d===null&&K()&&o.focusRow(k),E&&(E=!1,x?.reload())},M=()=>{c||(c=!0,l.abort(),re.disconnect(),S?.abort(),S=null,a.replaceChildren(),a.hidden=!0,delete a.dataset.layout,m?.destroy(),m=null,A(!1),d=null,p=null,u=null,x=null)};return t.signal.aborted?c=!0:(t.signal.addEventListener("abort",M,{once:!0}),l.signal.addEventListener("abort",()=>t.signal.removeEventListener("abort",M),{once:!0}),Bt(hf,ae,l.signal),o.loaded().then(h,h)),{open:(k,L)=>{if(!c){if(L==="link"){f=!1,g=null,I=!1,J(k,"page"),B();return}v=!0,t.setParams({id:k},d===null?"push":"replace"),d===null&&(f=!0),g=null,I=!1,J(k,d==="page"||d==="phone"||!qn()?"page":"pane"),B()}},close:G,move:te,syncItem:k=>{if(!c){if(k===null){if(d===null||p===null)return;let L=p;g={id:L,pushed:f},he(),d=null,p=null,I=!1,o.setOpenRow(null),ee(L),B();return}if(k!==p){if(d!==null){D(k);return}f=g?.id===k?g.pushed:!1,g=null,J(k,qn()?"pane":"page"),B()}}},refreshPosition:()=>{if(c||d!=="pane"||p===null||!m)return;let k=m.element.querySelector(".cx-pane-bar");if(!k)return;let L=o.position(p),X=k.querySelector(".cx-pane-pos");if(!L){X?.remove();return}let le=`${L.index+1} of ${L.total}`;if(X){X.textContent!==le&&(X.textContent=le);return}k.querySelector(".cx-pane-id")?.after(i("span",{class:"cx-pane-pos",text:le}))},mode:()=>d,openId:()=>p,view:()=>q(),activeRef:()=>{let k=q()?.ref()??null;return k!==null&&k.submissionId===p?k:null},onEscape:()=>c||d===null?!1:(G(),!0),titleLeaf:()=>{if(c||d===null||p===null)return null;let k=q(),L=k?k.displayId():o.labelOf(p),X=k?.title();return X?`${L} ${X.length>jl?`${X.slice(0,jl)}\u2026`:X}`:L},destroy:M}}var Mt=4e3,bf=1.5,yf=15e3,wf=18e4,kf=new Set(["pending","processing"]),Sf=e=>e.distill_state!==void 0&&kf.has(e.distill_state);function Ef(e,t){return e.length===t.length&&e.every((r,n)=>r.id===t[n].id)}function Kl(e){let{ctx:t,list:r,signal:n}=e,o=!1,a=!1,s=null,l=null,c,d=Mt,p=null,m=null,u=()=>r.rows().filter(Sf).map(v=>v.id).sort().join(","),x=(v,E)=>{if(s?.isVisible()){if(!E)return;s.dismiss()}s=t.toast(v,"agent",{action:{label:"show",run:()=>{m=null,p=null,l=null,r.reload(r.cursorId()).catch(w=>e.onFailure(w))}}})},S=async()=>{if(o||a||document.hidden||e.holdOff()||r.totals()===null)return;a=!0;let v=JSON.stringify(r.query());try{let E=await Ie({...r.query().params,page:"1",perPage:"1"},n),w=r.totals();if(o||w===null||JSON.stringify(r.query())!==v)return;let R=E.reportTotal-w.reportTotal,j=E.total-w.total;if(R<=0&&j<=0)return;let B=`${E.total}:${E.reportTotal}`,U=`${w.total}:${w.reportTotal}`;if(l?.base===U&&l.found===B)return;l={base:U,found:B};let V=[R>0?ke(R,"new report"):null,j>0?ke(j,"new issue"):null];x(V.filter(re=>re!==null).join(" \xB7 "),!0)}catch(E){e.onFailure(E)}finally{a=!1}},f=async()=>{let v=r.query(),E=JSON.stringify(v);try{let w=v.display==="reports"?await Yt({...v.params}):await Ie({...v.params},n);if(o||JSON.stringify(r.query())!==E)return;let R=r.rows();if(e.onItems(w.items),Ef(w.items,R)){JSON.stringify(w.items)!==JSON.stringify(R)&&r.patchRows(w.items);return}x("list updated",!1),m=u(),p=null}catch(w){e.onFailure(w)}},I=async()=>{if(c=void 0,o)return;let v=Mt;if(document.hidden)p!==null&&(p+=Mt);else{let E=u();if(E==="")p=null,d=Mt,m=null;else if(E===m)p=null;else if(m!==null&&(m=null,p=null),p===null&&(p=Date.now(),d=Mt),Date.now()-p>wf)m=E,p=null,d=Mt;else{if(await f(),o)return;d=p===null?Mt:Math.min(yf,d*bf),v=d}}c=window.setTimeout(()=>{I()},v)},g=t.status.subscribe(()=>{S()});return c=window.setTimeout(()=>{I()},Mt),{destroy:()=>{o=!0,window.clearTimeout(c),c=void 0,g(),s?.dismiss()}}}var Ul=5e3,Gl=80,Tf=new Set(["pending","processing"]),Wl={sort:"created",dir:"asc",perPage:"1"},Jl=e=>`testosaurus.firstReportSeen.${e}`;function If(e){try{return window.localStorage.getItem(Jl(e))}catch{return null}}function Vl(e,t){try{window.localStorage.setItem(Jl(e),t)}catch{return}}function Yl(e){let t=Je({title:null,raw_preview:e.raw_preview});return t.length>Gl?`${t.slice(0,Gl)}\u2026`:t}function Xl(e,t){if(e.distill_state==="done"){let r=[e.severity,e.category?`[${e.category}]`:null].filter(n=>!!n).join(" ");return`Testo sorted it: ${r?`${r}, `:""}\u201C${Je(e)}\u201D.`}return e.distill_state&&Tf.has(e.distill_state)&&!(t&&e.distill_state==="pending")?`Testo is reading it now: \u201C${Yl(e)}\u201D.`:`A tester wrote: \u201C${Yl(e)}\u201D.`}function Ql(e,t){let{ctx:r,list:n,signal:o}=e,a=r.projectId,s=!1,l=!1,c,d=null,p=null,m=async g=>{try{await navigator.clipboard.writeText(g),s||r.toast("copied the line for claude code","done")}catch{s||r.toast("Couldn't copy the line.","error")}},u=g=>r.isMember()?null:F({label:"Let Claude Code fix it",variant:"ink-secondary",onClick:()=>{let v=r.status.snapshot().agent;if(v===null||v.kind==="none"){r.go({page:"settings",section:"agent"});return}m(`Fix Testosaurus issue ${p?.row.issue_id??g.issue_id??g.id} and record the fix with record_fix.`)}}),x=g=>{if(a===null)return;let v=i("div",{class:"cxm-moment"}),E=[F({label:"Open it",hint:"\u23CE",variant:"ink-primary",onClick:()=>{e.open(g.id),R.dismiss()}})],w=u(g);w&&E.push(w);let R=Ta({pose:"big-find",eyebrow:"first report",headline:"First report in.",body:Xl(g,Nr(a)),actions:E,signal:!0,onDismiss:()=>{Vl(a,"seen"),v.remove(),p?.wrapper===v&&(p=null)}});v.append(R.element),n.momentSlot.replaceChildren(v),p={row:g,card:R,wrapper:v}},S=async g=>{if(a!==null){Vl(a,"pending");try{await n.reload(null)}catch(v){e.onFailure(v)}s||(l=!1,r.status.refresh(),x(g),d=r.toast(`first report received \xB7 ${Ve(g)}`,"agent",{action:{label:"open",run:()=>{e.open(g.id),p?.card.dismiss()}}}))}},f=async()=>{if(c=void 0,!(s||a===null)){if(!document.hidden)try{let g=await Ie({project:a,...Wl},o);if(s)return;let v=g.items[0];if(g.total>0&&v){await S(v);return}}catch(g){if(e.onFailure(g),s)return}c=window.setTimeout(()=>{f()},Ul)}},I=async()=>{if(!(a===null||If(a)!=="pending"))try{let v=(await Ie({project:a,...Wl},o)).items[0];!s&&v&&x(v)}catch(g){e.onFailure(g)}};return a!==null&&!o.aborted&&(t?I():(l=!0,c=window.setTimeout(()=>{f()},Ul))),{waiting:()=>l,refresh:g=>{if(!p)return;let v=p,E=g.find(j=>j.id===v.row.id);if(!E)return;let w=v.card.element.querySelector(".moment-body"),R=Xl(E,Nr(a));w&&w.textContent!==R&&(w.textContent=R),v.row=E},destroy:()=>{s=!0,window.clearTimeout(c),c=void 0,d?.dismiss()}}}function Zl(e){let{ctx:t,list:r}=e,n=new AbortController,o=!1,a=()=>{},s=()=>{},l=()=>{o||(o=!0,n.abort(),a(),s())},c=m=>{!(m instanceof W)||o||(t.onAuthError(),l())};if(t.signal.aborted)return o=!0,{destroy:l};t.signal.addEventListener("abort",l,{once:!0}),n.signal.addEventListener("abort",()=>t.signal.removeEventListener("abort",l),{once:!0});let d=Ql({ctx:t,list:r,open:e.open,signal:n.signal,onFailure:c},e.appHasReports);return a=d.destroy,s=Kl({ctx:t,list:r,signal:n.signal,holdOff:d.waiting,onItems:d.refresh,onFailure:c}).destroy,{destroy:l}}var Lf=250,Pt="all",ec=[{value:"impact",label:"priority \u2193"},{value:"created",label:"last report"},{value:"first",label:"first seen"},{value:"reports",label:"reports"}],Af=[{value:"created",label:"received"}],Cf=[Pt,"critical","high","medium","low"].map(e=>({value:e,label:e})),Rf=[Pt,"bug","confusing","idea","other"].map(e=>({value:e,label:e})),Mf=[{value:"open",label:"open"},{value:"resolved",label:"resolved"},{value:"dismissed",label:"dismissed"},{value:"raised",label:"sent to tracker"},{value:"all",label:"all"}];function tc(e,t){let r=e.querySelector(".ui-tab-count");r&&(r.textContent=t===null?"":String(t))}function Pf(e){let t=e.getRootNode();return t instanceof ShadowRoot||t instanceof Document?t.activeElement:null}function rc(e){let t=mt({label:"show",options:[{value:"issues",label:"issues",count:""},{value:"reports",label:"reports",count:""}],value:"issues",onChange:f=>e.onDisplay(f)}),r=wr({id:"inbox-sort",name:"sort",options:ec,value:"impact",onSelect:f=>e.onSort(f)}),n=wr({id:"inbox-severity",name:"severity",options:Cf,value:Pt,onSelect:f=>e.onSeverity(f===Pt?"":f)}),o=wr({id:"inbox-category",name:"category",options:Rf,value:Pt,onSelect:f=>e.onCategory(f===Pt?"":f)}),a=wr({id:"inbox-status",name:"status",options:[...Mf],value:"open",onSelect:f=>e.onStatus(f)}),s=[r,n,o,a],l=i("input",{id:"inbox-search",class:"cxi-filter-input"});l.setAttribute("type","search"),l.setAttribute("placeholder","\u203A filter"),l.setAttribute("autocomplete","off"),l.setAttribute("spellcheck","false"),l.setAttribute("aria-keyshortcuts","/");let c=i("label",{class:"cxi-filter-label",text:"filter"});c.setAttribute("for","inbox-search");let d=i("div",{class:"cxi-filter"},[c,l,i("span",{class:"cxi-filter-key","aria-hidden":"true"},[Ce("/")])]),p=0,m=()=>Pf(l)===l;l.addEventListener("input",()=>{window.clearTimeout(p),p=window.setTimeout(()=>e.onQuery(l.value.trim()),Lf)}),l.addEventListener("keydown",f=>{f.key==="Enter"&&(f.preventDefault(),window.clearTimeout(p),e.onQuery(l.value.trim()))});let u=F({label:"export",variant:"ghost",hint:"E",id:"inbox-export",onClick:e.onExport});u.classList.add("cxi-export");let x=i("button",{class:"cxi-chip",hidden:!0});x.setAttribute("type","button"),x.addEventListener("click",e.onClearFix);let S=i("div",{class:"cxi-toolbar","aria-label":"Inbox filters"});return S.setAttribute("role","group"),S.append(t.root,...s.map(f=>f.root),d,x,u),{root:S,input:l,exportButton:u,sync:(f,I)=>{t.setValue(f.display),tc(t.buttons[0],I.issues),tc(t.buttons[1],I.reports),r.setOptions(f.display==="reports"?Af:ec),r.setValue(Mr(f.display,f.sort)),n.setValue(f.severity===""?Pt:f.severity),o.setValue(f.category===""?Pt:f.category),a.setValue(f.status),!m()&&l.value.trim()!==f.q&&(l.value=f.q),x.hidden=f.fix===null,f.fix&&(x.replaceChildren(i("span",{text:`fix ${f.fix}`}),i("span",{"aria-hidden":"true",text:"\xD7"})),x.setAttribute("aria-label",`Remove filter: fix ${f.fix}`))},setExporting:f=>Le(u,f),closeMenus:()=>{for(let f of s)f.close()},dispose:()=>{window.clearTimeout(p);for(let f of s)f.close()}}}var nc="testosaurus-export.ndjson",Hf=1500,Of=new Set(["status","raised","deleted","grouping"]);function Nf(e){let{signal:t}=e,r=e.projectId,n=e.narrow||ot(),o=fl(window.location.search),a=null,s=null,l={issues:null,reports:null},c=null,d={display:o.display,params:Nn(o,r)},p=null,m=null,u=0,x=0,S=0,f=null,I={},g=[],v=!1,E=null,w=!1,R=!1,j=()=>{},B=new Promise(y=>{j=y}),U=()=>{if(e.isMember())return!1;let y=e.status.snapshot().agent;return y!==null&&y.kind!=="none"},V=U(),re=!1,K=null,ee=null,oe=JSON.stringify(e.status.snapshot().visit??null),A=()=>new Promise(y=>{if(re||e.status.snapshot().ready){y();return}let Y=0,ne=()=>{},we=()=>{window.clearTimeout(Y),ne(),y()};ne=e.status.subscribe(fe=>{fe.ready&&we()}),Y=window.setTimeout(we,Hf)}),q=()=>[e.appName?e.appName.toLowerCase():"",zo(o)].filter(Boolean).join(" \xB7 "),T=i("div",{class:"cxi-wrap"}),H=pt({title:"inbox",scope:q()}),$=i("div",{class:"cxi-brief"}),se=i("div",{class:"cxi-bar"}),pe=i("div",{class:"cxi-moment"}),ue=i("div",{class:"cxi-region"}),be=i("div",{class:"cxi-page"});$.hidden=!0;let J=()=>{let y=H.querySelector(".ui-page-scope");y&&(y.textContent=q())},he={projectId:()=>e.projectId,appName:()=>e.appName,isMember:()=>e.isMember(),agent:()=>e.isMember()?null:e.status.snapshot().agent,onAuthError:()=>e.onAuthError(),toast:(y,Y,ne)=>e.toast(y,Y,ne),href:y=>e.href(y),go:y=>e.go(y),issueHref:y=>new URL(e.href({page:"inbox",id:y}),window.location.href).toString(),openKeySheet:y=>e.keys.openSheet(y),onChanged:y=>Ye(y)},N=ol(he),te=ll({rows:()=>D.rows(),setStatus:(y,Y,ne)=>kt(y,Y,void 0,ne),restoreStatus:(y,Y,ne,we)=>kt(y,Y,ne,we),sendToTracker:y=>N.sendToTracker(y),loadTracker:async()=>{if(r===null)return null;try{let[y,Y,ne]=await Promise.all([Jt(),Qt(r),Zt(r)]),we=!!(y.github&&Y.repo),fe=!!y.linear&&!!(ne.teamId||y.linear?.teamId);return y.configured==="linear"&&fe?"Linear":we?"GitHub":fe?"Linear":null}catch(y){return y instanceof W&&!t.aborted&&e.onAuthError(),null}},onAuthError:()=>e.onAuthError(),toast:(y,Y,ne)=>e.toast(y,Y,ne),reload:async()=>{ge(),e.status.refresh(),Me.view()?.reload(),await ve({keepId:D.cursorId(),index:M()})},onChange:()=>{D.syncSelection(),h()},returnFocus:()=>D.focusRow(D.cursorId())}),D=Fl({signal:t,frame:e.frame,region:ue,narrow:n,bulk:te,letterKeys:()=>e.keys.singleKeysEnabled(),analysisOff:()=>Nr(e.projectId),href:y=>e.href({page:"inbox",id:y}),onOpen:y=>Me.open(y,"list"),onMoved:y=>k(y),focusFilter:()=>ae.input.focus()}),ae=rc({onDisplay:y=>Ee(y==="reports"?{display:y,page:1,fix:null}:{display:y,page:1}),onSort:y=>{o.display!=="reports"&&Ee({sort:y,order:"desc",page:1})},onSeverity:y=>Ee({severity:y,page:1}),onCategory:y=>Ee({category:y,page:1}),onStatus:y=>Ee({status:y,page:1}),onQuery:y=>{y!==o.q&&Ee({q:y,page:1},{replace:!0})},onExport:()=>{Ue()},onClearFix:()=>Ee({fix:null,page:1})});se.append(ae.root,te.root),T.append(H,$,se,pe,ue),e.screen.append(T,be);let h=()=>{ae.root.hidden=te.count()>0,se.hidden=p===!1},M=()=>{let y=D.cursorId();return y===null?-1:D.rows().findIndex(Y=>Y.id===y)},k=y=>{let Y=Me.openId();if(Y===null)return;let ne=D.rows(),we=ne.findIndex(fe=>fe.id===y)-ne.findIndex(fe=>fe.id===Y);Math.abs(we)===1?Me.move(we>0?1:-1):we!==0&&Me.open(y,"list")},L=()=>({install:e.href({page:"settings",section:"install"}),agent:e.href({page:"settings",section:"agent"}),ai:e.href({page:"settings",section:"ai"}),report:y=>e.href({page:"inbox",id:y})}),X=()=>{let y=g;g=[];for(let Y of y)Y()},le=()=>{let y=m!==null&&m.issues===0&&a?.empty?.kind==="no-open",Y=a!==null&&a.state.status!=="open"&&a.state.status!=="all";if(m===null||a===null||p===!1||y||Y){$.replaceChildren(),$.hidden=!0;return}$.hidden=!1,$.replaceChildren(kn(m,{reports:e.inboxHref({display:"reports"}),issues:e.inboxHref({}),critical:e.inboxHref({severity:"critical"}),high:e.inboxHref({severity:"high"}),fixes:e.inboxHref({fix:"proposed"})},os(e.status.snapshot().visit,Date.now())))};async function ge(){if(r===null||t.aborted)return;u+=1;let y=u;try{let Y=await Sn(r,t);if(y!==u||t.aborted)return;m=Y,le()}catch(Y){Y instanceof W&&!t.aborted&&e.onAuthError()}}async function xe(y,Y=!1){let ne=o,we=ne.display==="reports",fe=A(),Wt=()=>we?null:e.status.snapshot().visit?.since??null,ut=Wt();K=ut;let He=Nn(ne,r),Qe=ce=>we?Yt(ce):Ie(ut===null?ce:{...ce,newSince:ut},y),[eo,wt]=await Promise.all([Qe(He),we?Ie(ml(ne,r),y):Promise.resolve(null)]),b=eo,O=null,P=Math.max(1,Math.ceil(b.total/ne.perPage));ne.page>P&&(O=P,He=Nn({...ne,page:P},r),b=await Qe(He)),await fe,re=!0,Wt()!==ut&&(ut=Wt(),K=ut,b=await Qe(He));let z=wt!==null?wt.total:b.total,Q=wt!==null?wt.reportTotal:b.reportTotal,Ae={state:O===null?ne:{...ne,page:O},params:He,rows:b.items,total:b.total,counts:{issues:z,reports:Q},clampedPage:O,empty:null,milestones:null};if(b.total>0)return Ae;let Te=Cl(ne,yl(ne)),me=0;if(Te===null){let ce=await Ie({...r?{project:r}:{},status:"resolved",perPage:"1"},y);if(me=we?ce.reportTotal:ce.total,me>0)Te="no-open";else{let Ge=await Ie({...r?{project:r}:{},perPage:"1"},y);if(Ge.total>0&&!Y)return xe(y,!0);Te=Ge.total>0?"no-open":"no-reports"}}if(Ae.empty={kind:Te,resolved:me},Te==="no-reports"&&!e.isMember()&&r!==null)try{Ae.milestones=await _n(r,e.status.snapshot().agent,{owner:!0,signal:y})}catch(ce){if(ce instanceof W)throw ce}return Ae}let C={clearFilters:()=>Ee({q:"",category:"",severity:"",url:"",from:"",to:"",fix:null,status:"open",page:1},{focus:!0}),clearText:()=>Ee({q:"",page:1},{focus:!0}),viewResolved:()=>Ee({status:"resolved",page:1},{focus:!0}),viewAll:()=>Ee({status:"all",page:1},{focus:!0})},_=y=>{let Y=ue.querySelector(".cxi-blocked-added:focus")!==null;ue.replaceChildren(Rl({kind:y.empty?.kind??"filters",state:y.state,resolved:y.empty?.resolved??0,member:e.isMember(),milestones:y.milestones,links:L(),actions:C,signal:t,projectId:r,appName:e.appName,allowedHosts:ee,onAllowed:ne=>{ee=ne,a!==null&&a.rows.length===0&&(_(a),ue.querySelector(".cxi-blocked-added")?.focus())},onAuthError:()=>e.onAuthError()})),Y&&ue.querySelector(".cxi-blocked-added")?.focus()},Z=(y,Y)=>{if(a=y,V=U(),l=y.counts,c={total:y.counts.issues,reportTotal:y.counts.reports},d={display:y.state.display,params:y.params},p=y.empty?.kind!=="no-reports",y.clampedPage!==null&&(o={...o,page:y.clampedPage},e.setParams($o({page:y.clampedPage}),"replace")),te.prune(new Set(y.rows.map(ne=>ne.id))),y.rows.length===0)D.clear(),_(y),ue.removeAttribute("data-display");else{let ne={state:y.state,rows:y.rows,total:y.total,agentKnown:V,switchLink:de(y.state),onPage:we=>Ee({page:we},{focus:!0})};D.show(ne,Y)}ae.sync(o,l),J(),h(),le(),Me.refreshPosition(),Y.focus&&y.rows.length===0&&ae.input.focus(),R||(R=!0,j()),X(),E===null&&!w&&!t.aborted&&(E=Zl({ctx:e,list:jr,appHasReports:p!==!1,open:ne=>Me.open(ne,"list")}))},de=y=>{let Y=hl(y);return Y===null?null:{lead:Y.lead,link:Y.link,href:e.inboxHref(vl(y,{sort:Y.sort,order:"desc",page:1}))}},Se=Et({container:ue,shape:"inbox",rows:6,get loadingLabel(){return o.display==="reports"?"Loading reports\u2026":"Loading issues\u2026"},get failureText(){return o.display==="reports"?"Couldn't load reports.":"Couldn't load issues."},get hintText(){return pr(s)??sr},load:y=>xe(y),render:y=>Z(y,I),onFailure:y=>{s=y,y instanceof W&&e.onAuthError(),a=null,le(),D.clear(),R||(R=!0,j()),X()}}),ye=y=>{I=y,x+=1,f?.abort();let Y=new Promise(ne=>g.push(ne));return Se.run(),Y};async function ve(y){if(w||t.aborted)return;if(Se.phase()!=="done")return ye(y);S+=1;let Y=S,ne=x;f?.abort();let we=new AbortController;f=we;try{let fe=await xe(we.signal);if(Y!==S||ne!==x||t.aborted)return;Z(fe,y)}catch(fe){if(we.signal.aborted||t.aborted)return;fe instanceof W?e.onAuthError():e.toast(Pe(fe),"error")}}function Ee(y,Y={}){if(w||t.aborted)return;let ne=$o(y);o=_o({...o,...y}),e.setParams(ne,Y.replace?"replace":"push"),te.clear(),ae.closeMenus(),ae.sync(o,l),J(),ye(Y.focus?{focus:!0}:{})}async function Ue(){if(!v){v=!0,ae.setExporting(!0);try{let y=await Ei(xl(o,r));wa(y,nc),t.aborted||e.toast(`downloaded ${nc}`,"done")}catch(y){if(t.aborted)return;y instanceof W?e.onAuthError():e.toast(Pe(y),"error")}finally{v=!1,ae.setExporting(!1)}}}function Ye(y){if(w||t.aborted)return;if(ge(),Of.has(y.kind)&&e.status.refresh(),y.kind==="deleted"){let ne=D.neighbour(y.submissionId,1)??D.neighbour(y.submissionId,-1),we=D.rows().findIndex(fe=>fe.id===y.submissionId);Me.close(),ve({keepId:ne,index:we}).then(()=>D.focusRow(ne));return}let Y=()=>Me.view()?.reload();if(Me.mode()==="page"){ve({keepId:D.cursorId(),index:M()}).then(Y);return}Y(),ve({keepId:D.cursorId(),index:M()})}let jr={rows:()=>D.rows(),labelOf:y=>D.labelOf(y),position:y=>D.position(y),neighbour:(y,Y)=>D.neighbour(y,Y),sortLabel:()=>zo(o),setOpenRow:y=>D.setOpenRow(y),focusRow:y=>D.focusRow(y),setHidden:y=>{T.hidden=y},loaded:()=>B,query:()=>d,totals:()=>c,reload:async y=>{ge(),await ve({keepId:y??D.cursorId(),index:M()})},patchRows:y=>D.patchRows(y),cursorId:()=>D.cursorId(),momentSlot:pe},Me=ql({ctx:e,host:he,actions:N,list:jr,pageContainer:be}),Qn=e.keys.register(Pl({frame:e.frame,modes:Me,actions:N,bulk:te,cursorId:()=>D.cursorId(),cursorRef:()=>{let y=D.cursorRow();return y===null?null:Hn(y)},moveCursor:y=>D.moveCursor(y),toggleDisplay:()=>Ee(o.display==="issues"?{display:"reports",page:1,fix:null}:{display:"issues",page:1}),exportList:()=>{Ue()},copyLabel:()=>V?"copy for claude code":"copy fix prompt"}));Tt(window,"resize",()=>D.refold(),t);let Zn=new MutationObserver(()=>D.refold());Zn.observe(e.frame,{attributes:!0,attributeFilter:["data-pane-open"]});let it=e.status.subscribe(y=>{a!==null&&(y.visit?.since??null)!==K&&a.state.display==="issues"&&ve({keepId:D.cursorId(),index:M()});let Y=JSON.stringify(y.visit??null);Y!==oe&&(oe=Y,a!==null&&le());let ne=a?.milestones??null;if(a!==null&&ne!==null){let fe=Tl(ne,y.agent);fe.agent!==ne.agent&&(a.milestones=fe,a.rows.length===0&&a.empty?.kind==="no-reports"&&_(a))}let we=U();we!==V&&(V=we,a!==null&&a.rows.length>0&&D.repaint({agentKnown:V}))});return J(),h(),ae.sync(o,l),e.location.id&&Me.open(e.location.id,"link"),ge(),ye({}),{syncItem:y=>Me.syncItem(y),onEscape:()=>Me.onEscape()?!0:te.count()===0?!1:(te.clear(),!0),focusFilter:()=>{let y=Me.mode();return y==="page"||y==="phone"?!1:(ae.input.focus(),ae.input.select(),!0)},keyHints:()=>e.keys.singleKeysEnabled()?Me.mode()===null?[{keys:"j k",label:"move"},{keys:"\u23CE",label:"open"},{keys:"c",label:"copy"},{keys:"/",label:"filter"},{keys:"?",label:"all keys"}]:Ml(Me.activeRef(),Or(e.frame)!==null):null,titleLeaf:()=>Me.titleLeaf(),exportList:()=>{Ue()},destroy:()=>{w||(w=!0,E?.destroy(),E=null,Me.destroy(),Qn(),it(),Zn.disconnect(),f?.abort(),ae.dispose(),Se.dispose(),X())}}}var oc={needsProject:!0,mount:e=>Nf(e)};var Ko=[7,30,90],_f=30,Df=["critical","high","medium","low"],Dr="undistilled",ic=["bug","confusing","idea","other"],$f=4;function Uo(e){let t=Number(e);return Ko.find(r=>r===t)??_f}function fr(e){return De(`${e}T12:00:00`)}function Go(e){return e.reduce((t,r)=>t+r.count,0)}function ac(e){return e.reduce((t,r)=>Math.max(t,r.count),0)}function sc(e,t){let r=Go(e);if(r===0)return`No reports in the last ${t} days.`;let n=e[0];for(let o of e)o.count>=n.count&&(n=o);return`${ke(r,"report")} in the last ${t} days, peak ${n.count} on ${fr(n.date)}.`}function lc(e){return e>=1&&e<=$f}function cc(e){return`Early days: ${ke(e,"report")} so far.`}function Wo(e){if(e<=0)return[{value:0,at:0}];let t=Math.round(e/2),r=[{value:0,at:0}];return t>0&&t<e&&r.push({value:t,at:t/e}),r.push({value:e,at:1}),r}function dc(e){if(e.length===0)return[];let t=e[Math.floor(e.length/2)];return[fr(e[0].date),fr(t.date),fr(e[e.length-1].date)]}function pc(e){let t=e.reduce((r,n)=>Math.max(r,n.count),0);return e.map(r=>({...r,width:t>0?Math.round(r.count/t*1e3)/10:0}))}function uc(e){let t=Df.map(n=>({key:n,count:e[n]??0})),r=e[Dr]??0;return r>0&&t.push({key:Dr,count:r}),pc(t)}function fc(e){let t=Object.keys(e).filter(n=>n!==Dr&&!ic.includes(n)),r=[...ic,...t];return pc(r.map(n=>({key:n,count:e[n]??0})).filter(n=>n.count>0))}var zf="http://www.w3.org/2000/svg",Kn=10,Bf=1,Ff=8,vt=100,mc=[3,5,4,7,6,9,5,8,12,7,6,10,14,9,7,11,8,6,9,13,10,8,12,15,11,9,7,10,13,9];function Un(e,t){let r=document.createElementNS(zf,e);for(let[n,o]of Object.entries(t))r.setAttribute(n,String(o));return r}function xc(e,t,r){let n=i("a",{class:e,href:t,text:r});return n.setAttribute("data-cx-nav","exact"),n}function gc(e,t,r){let n=Un("svg",{class:"cxo-chart-svg",viewBox:`0 0 ${Math.max(1,e.length)*Kn} ${vt}`,preserveAspectRatio:"none",focusable:"false"});for(let o of Wo(t))o.at>0&&n.append(Un("line",{class:"cxo-chart-grid",x1:0,x2:e.length*Kn,y1:vt-o.at*vt,y2:vt-o.at*vt,"vector-effect":"non-scaling-stroke"}));return n.append(Un("line",{class:"cxo-chart-base",x1:0,x2:e.length*Kn,y1:vt,y2:vt,"vector-effect":"non-scaling-stroke"})),e.forEach((o,a)=>{if(o.count<=0||t<=0)return;let s=o.count/t*vt;n.append(Un("rect",{class:r,x:a*Kn+Bf,y:vt-s,width:Ff,height:s}))}),n}function jf(e,t){let r=ac(e),n=gc(e,r,"cxo-chart-bar");n.setAttribute("role","img"),n.setAttribute("aria-label",t);let o=i("div",{class:"cxo-y","aria-hidden":"true"});for(let l of Wo(r)){let c=i("span",{class:"cxo-y-label",text:String(l.value)});c.style.setProperty("--at",`${Math.round(l.at*1e3)/10}%`),o.append(c)}let a=i("div",{class:"cxo-chart-plot"},[o]);a.append(n);let s=i("div",{class:"cxo-x","aria-hidden":"true"},dc(e).map(l=>i("span",{class:"cxo-x-label",text:l})));return i("figure",{class:"cxo-chart"},[a,s])}function qf(e){let t=lr({label:"daily reports",columns:[{key:"day",label:"day",cell:r=>fr(r.date)},{key:"count",label:"reports",cell:r=>String(r.count),align:"end"}],rows:e,empty:"No days to show.",rowKey:r=>r.date});return Ft({summary:"view daily counts",children:[t]})}function vc(e,t,r){let n=[i("p",{class:"cxo-summary",text:t})];return r&&n.push(i("p",{class:"cxo-sparse",text:r})),n.push(jf(e,t),qf(e)),Re({heading:"Reports per day",id:"cxo-volume",level:2,children:n})}function Kf(e,t){let r=i("span",{class:`cxo-row-fill ${t}`});return r.style.setProperty("--w",`${e}%`),i("span",{class:"cxo-row-bar","aria-hidden":"true"},[r])}function Vo(e,t,r){return[i("span",{class:"cxo-row-label"},[e]),Kf(t.width,r),i("span",{class:"cxo-row-count",text:String(t.count)})]}function hc(e,t){let r=e.map(n=>{if(n.key===Dr){let a=i("div",{class:"cxo-row cxo-row-plain"});return a.append(...Vo(i("span",{class:"cxo-row-name",text:"not analysed"}),n,"cxo-fill-muted")),a}let o=i("a",{class:"cxo-row",href:t.inboxHref({severity:n.key,status:"all"})});return o.setAttribute("data-cx-nav","exact"),o.append(...Vo(dt(n.key),n,`cxo-fill-${n.key}`)),o});return Re({heading:"By severity",id:"cxo-severity",level:2,children:[i("div",{class:"cxo-rows"},r)]})}function bc(e,t){let r=e.length===0?[i("p",{class:"cxo-muted",text:"Nothing is categorised yet."})]:[i("div",{class:"cxo-rows"},e.map(n=>{let o=i("a",{class:"cxo-row",href:t.inboxHref({category:n.key,status:"all"})});return o.setAttribute("data-cx-nav","exact"),o.append(...Vo(Ke(n.key),n,"cxo-fill-neutral")),o}))];return Re({heading:"By category",id:"cxo-category",level:2,children:r})}function yc(e,t){let r=e.length===0?[i("p",{class:"cxo-muted",text:"No pages yet."})]:[i("div",{class:"cxo-pages"},e.map(n=>i("div",{class:"cxo-page-row"},[i("span",{class:"cxo-page-path",text:tt(n.url)??n.url}),i("span",{class:"cxo-row-count",text:String(n.count)}),xc("cxo-page-link",t.inboxHref({url:n.url,status:"all"}),"open issues on this page \u2192")])))];return Re({heading:"Top pages",id:"cxo-pages",level:2,children:r})}function wc(e,t){let r=i("p",{class:"cxo-failures",text:`${ke(e,"report")} couldn't be analysed \xB7 `});return r.append(xc("cxo-failures-link",t.inboxHref({display:"reports",status:"all"}),"view reports \u2192")),r}function kc(e){let t=mc.map((s,l)=>({date:String(l),count:s})),r=Math.max(...mc),n=i("div",{class:"cxo-ghost","aria-hidden":"true"},[i("p",{class:"cxo-ghost-eyebrow",text:"example"})]);n.append(gc(t,r,"cxo-ghost-bar"));let o=Xe({label:"install the widget",href:e.href({page:"settings",section:"install"}),variant:"primary"});o.setAttribute("data-cx-nav","");let a=We({heading:"Insights appear after your first reports",body:"Send a test report to see the first chart.",action:o});return i("div",{class:"cxo-empty"},[n,a])}var Uf=3;function Gf(e,t,r){let n=e.trend.series,o=Go(n);if(o===0&&e.total===0)return kc(r);let a=i("div",{class:"cxo-insights"});return a.append(vc(n,sc(n,t),lc(o)?cc(o):null),i("div",{class:"cxo-pair"},[hc(uc(e.bySeverity),r),bc(fc(e.byCategory),r)]),yc(e.urls,r)),e.failures.length>0&&a.append(wc(e.failures.length,r)),a}var Sc={needsProject:!0,mount(e){let t=e.projectId;if(!t)return;let r=Uo(new URLSearchParams(window.location.search).get("days")),n=!1,o=mt({label:"range",options:Ko.map(l=>({value:String(l),label:`${l} days`})),value:String(r),onChange:l=>{r=Uo(l),e.setParams({days:String(r)},"replace"),s.run()}}),a=i("div",{class:"cxo-body"});e.screen.append(i("div",{class:"cxo-page"},[pt({title:"insights",scope:e.appName?e.appName.toLowerCase():void 0,actions:o.root}),a]));let s=Et({container:a,shape:"settings",rows:Uf,loadingLabel:"Loading insights",failureText:"Could not load insights.",load:async()=>{let l=r;try{return await Ti(l,t)}catch(c){if(!(c instanceof W))throw c;return n||(n=!0,e.onAuthError()),new Promise(()=>{})}},render:l=>a.replaceChildren(Gf(l,l.trend.days||r,e))});return s.run(),{destroy:()=>s.dispose()}}};var Wf=864e5,Vf=6,Yf=5,Xf=5;function Jf(e){return zt(e-Vf*Wf)}async function Tc(e,t){let r=Jf(Date.now()),[n,o]=await Promise.all([Sn(e,t),Yt({project:e,status:"open",from:r,perPage:"1"})]);return{facts:n,week:o.total,weekFrom:r}}async function Ic(e,t){let r=await Ie({project:e,status:"open",sort:"impact",dir:"desc",perPage:String(Yf)},t);return{items:r.items,total:r.total}}async function Lc(e){return(await is({project:e,limit:Xf})).items}async function Qf(e){try{return(await Pi()).teams.find(t=>t.id===e)?.name??null}catch(t){if(t instanceof W)throw t;return null}}async function Ec(e){try{return await e}catch(t){if(t instanceof W)throw t;return}}async function Ac(e){let t=await Jt(),[r,n]=await Promise.all([t.github?Ec(Qt(e)):null,t.linear?Ec(Zt(e)):null]),o=n&&n.teamId?await Qf(n.teamId):null;return[{name:"GitHub",connected:!!t.github,target:r&&r.repo?r.repo:null,...r===void 0?{unavailable:!0}:{}},{name:"Linear",connected:!!t.linear,target:n&&n.teamId?o??"Linear team":null,...n===void 0?{unavailable:!0}:{}}]}var Zf="cxo-agent",em="cxo-send",tm="No fixes recorded yet. Ask your agent to run /mcp__testosaurus__fix_top_issue.";function $r(e,t,r,n){let o=i("a",{class:e,href:t,text:r});return o.setAttribute("data-cx-nav",n?"exact":""),o}function Cc(e,t,r,n){let o=nt({failureText:r},n);return{element:Re({heading:e,id:t,level:2,children:[o.element]}),error:o}}function Yo(e,t,r,n){let o=i("div",{class:"cxo-stat"},[i("p",{class:"cxo-stat-eyebrow",text:e}),t]);return n&&o.append(n),o.append(r),o}function Rc(e,t){let{facts:r}=e,n=kn(r,{reports:t.inboxHref({display:"reports"}),issues:t.inboxHref({}),critical:t.inboxHref({severity:"critical"}),high:t.inboxHref({severity:"high"}),fixes:t.inboxHref({fix:"proposed"})}),o=r.critical>0?i("p",{class:"cxo-stat-critical",text:`${r.critical} critical`}):void 0,a=i("p",{class:r.fixes>0?"cxo-stat-num fix-count":"cxo-stat-num cxo-stat-zero",text:String(r.fixes)}),s=i("div",{class:"cxo-stats"},[Yo("open issues",i("p",{class:"cxo-stat-num",text:String(r.issues)}),$r("cxo-stat-link",t.inboxHref({}),"view inbox \u2192",!0),o),Yo("new reports this week",i("p",{class:"cxo-stat-num",text:String(e.week)}),$r("cxo-stat-link",t.inboxHref({display:"reports",from:e.weekFrom}),"view \u2192",!0)),Yo("fixes waiting for review",a,$r("cxo-stat-link",t.inboxHref({fix:"proposed"}),"review \u2192",!0))]);return i("div",{class:"cxo-glance"},[n,s])}function rm(e,t,r){let n=St(e.severity),o=n?i("span",{class:"cxo-issue-sev"},[dt(n)]):i("span",{class:"cxo-issue-sev"},[i("span",{class:"cxo-sev-none","aria-hidden":"true",text:"\u2014"}),i("span",{class:"cxk-sr",text:"not analysed"})]),a=i("span",{class:"cxo-issue-title",text:Je(e)}),s=t.isMember(),l=s?hr(e,!1):null,c=l!==null&&l.kind!=="none"?i("span",{class:"cxo-issue-main"},[a,i("span",{class:"cxo-issue-meta"},[Kt(l)])]):a,d=[o,c,Zr(e.report_count)];s||d.push(i("span",{class:"cxo-issue-chip"},[Kt(hr(e,r))]));let p=i("a",{class:`cxo-issue${t.isMember()?" cxo-issue-member":""} ${n?Qr(n):"ui-rail"}`,href:t.href({page:"inbox",id:e.id})},d);return p.setAttribute("data-cx-nav",""),p}function Mc(e,t,r){if(e.items.length===0&&!r)return null;let n=t.status.snapshot().agent,o=n!==null&&n.kind!=="none",a=e.items.length===0?[i("p",{class:"cxo-muted",text:"No open issues."})]:[i("div",{class:"cxo-issues"},e.items.map(c=>rm(c,t,o)))],s=e.items.length>0?[$r("cxo-top-all",t.inboxHref({}),`all ${ke(e.total,"open issue")} \u2192`,!0)]:void 0,l=Re({heading:"Top issues",id:"cxo-top",level:2,children:a,footer:s});return l.classList.add("cxo-top"),l}function nm(e,t,r){let n=Ve({id:e.submissionId??e.issueId,issue_id:e.issueId}),o=e.submissionId?$r("cxo-log-ref",t.href({page:"inbox",id:e.submissionId}),n,!1):i("span",{class:"cxo-log-ref",text:n}),a=i("li",{class:"cxo-log"},[i("span",{class:"fix-mark","aria-hidden":"true",text:"\u2713"})]);return a.append(document.createTextNode(` ${ct(e.client,e.agent)??"your agent"} `),i("span",{class:"fix-word",text:e.state==="shipped"?"shipped a fix":"proposed a fix"}),document.createTextNode(" for "),o,document.createTextNode(` \xB7 ${rr(e.createdAt,r)}`)),a}function Pc(e,t){let r=[],n=t.status.snapshot().agent;if(!t.isMember()&&n!==null&&r.push(i("p",{class:"cxo-agent-state"},[$t(n,t.href({page:"settings",section:"agent"}))])),e.length===0)r.push(i("p",{class:"cxo-muted",text:tm}));else{let o=Date.now();r.push(i("ul",{class:"cxo-logs"},e.map(a=>nm(a,t,o))))}return Re({heading:"Agent",id:Zf,level:2,children:r})}function om(e,t,r){let n=i("a",{class:"cxo-dest",href:t},[i("span",{class:"cxo-dest-name",text:e.name})]);return e.unavailable?n.append(document.createTextNode(" \xB7 "),i("span",{class:"cxo-dest-target",text:"unavailable"})):e.connected?n.append(document.createTextNode(" \xB7 connected \xB7 "),i("span",{class:"cxo-dest-target",text:e.target??(e.name==="GitHub"?"choose a repository":"choose a team")})):r?n.append(document.createTextNode(" \xB7 not connected")):n.append(document.createTextNode(" \xB7 not connected \xB7 "),i("span",{class:"cxo-dest-action",text:"connect"})),n.setAttribute("data-cx-nav",""),n}function Hc(e,t){let r=t.href({page:"settings",section:"integrations"});return Re({heading:"Send issues to",id:em,level:2,children:[i("div",{class:"cxo-dests"},e.map(n=>om(n,r,t.isMember())))]})}var Oc=1e3;function im(e){let r=e.getRootNode().activeElement;return r&&e.contains(r)?r:null}function am(e){let t=e.getAttribute("href"),r=e.tagName.toLowerCase();return t!==null?`${r}[href="${CSS.escape(t)}"]`:e.className?`${r}.${e.className.trim().split(/\s+/).map(n=>CSS.escape(n)).join(".")}`:r}function mr(e){let t=i("div",{class:"cxo-slot"}),r,n=0,o=0,a=0,s=null,l=()=>{window.clearTimeout(a),a=0},c=async()=>{try{return{ok:!0,data:await e.load(e.signal)}}catch(x){let S=x instanceof W;return S&&e.onAuth(),{ok:!1,error:x,auth:S}}},d=x=>{let S=im(t),f=S?am(S):null,I=e.show(x);t.replaceChildren(...I?[I]:[]),f&&t.querySelector(f)?.focus()},p=x=>{let S=va(n);x(S);let f=()=>{if(S-=1,S<=0){u(!1);return}x(S),a=window.setTimeout(f,Oc)};a=window.setTimeout(f,Oc)},m=x=>{if(l(),x.ok){n=0,s=null,r=x.data,d(x.data);return}if(x.auth||e.signal.aborted)return;n+=1;let S=Cc(e.heading,e.id,e.failureText,()=>{u(!1)});e.className&&S.element.classList.add(e.className),s=S.error.setRetrying,t.replaceChildren(S.element),p(S.error.setSeconds)};async function u(x){o+=1;let S=o;l(),s?.(!0);let f=await c();S!==o||e.signal.aborted||!f.ok&&x&&r!==void 0||m(f)}return{host:t,data:()=>r,attempt:c,paint:m,reload:u,rerender:()=>{r!==void 0&&d(r)},dispose:()=>{o+=1,l()}}}var sm=4;function lm(e){return e!==null&&(e.kind==="active"||e.kind==="idle")}var Nc={needsProject:!0,mount(e){let t=e.projectId;if(!t)return;let r=!1,n=()=>{r||(r=!0,e.onAuthError())},o={signal:e.signal,onAuth:n},a=()=>{let w=s.data();return w==null||w.report==="done"},s=mr({...o,heading:"Setup",id:"cxo-setup",failureText:"Could not load the setup steps.",load:w=>Il(t)?Promise.resolve(null):_n(t,e.status.snapshot().agent,{owner:!e.isMember(),signal:w}),show:w=>{if(w===null)return null;let R=Dn(w,{install:e.href({page:"settings",section:"install"}),agent:e.href({page:"settings",section:"agent"}),ai:e.href({page:"settings",section:"ai"}),report:j=>e.href({page:"inbox",id:j})});return R===null&&Ll(t),R}}),l=mr({...o,heading:"Overview",id:"cxo-stats",failureText:"Could not load the numbers.",load:w=>Tc(t,w),show:w=>Rc(w,e)}),c=mr({...o,heading:"Top issues",id:"cxo-top",className:"cxo-top",failureText:"Could not load the top issues.",load:w=>Ic(t,w),show:w=>Mc(w,e,a())}),d=mr({...o,heading:"Agent",id:"cxo-agent",failureText:"Could not load the agent activity.",load:()=>Lc(t),show:w=>Pc(w,e)}),p=mr({...o,heading:"Send issues to",id:"cxo-send",failureText:"Could not load the trackers.",load:()=>Ac(t),show:w=>Hc(w,e)}),m=[s,l,c,d,p],u=i("div",{class:"cxo-columns"}),x=()=>{u.replaceChildren(...lm(e.status.snapshot().agent)?[d.host,p.host]:[p.host,d.host])},S=i("div",{class:"cxo-body"});e.screen.append(i("div",{class:"cxo-page"},[pt({title:"overview",scope:e.appName?e.appName.toLowerCase():void 0}),S]));let f=!1,I=Et({container:S,shape:"settings",rows:sm,loadingLabel:"Loading overview",failureText:"Could not load the overview.",load:async()=>{let w=await Promise.all(m.map(R=>R.attempt()));return w.some(R=>!R.ok&&R.auth)?new Promise(()=>{}):w},render:w=>{S.replaceChildren(s.host,l.host,c.host,u),x(),m.forEach((R,j)=>R.paint(w[j])),f=!0,E(e.status.snapshot())}});I.run();let g=e.status.snapshot().openIssues,v=JSON.stringify(e.status.snapshot().agent);function E(w){if(!f)return;if(w.openIssues!==g){g=w.openIssues;for(let j of[l,c,d])j.reload(!0)}let R=JSON.stringify(w.agent);R!==v&&(v=R,x(),s.reload(!0),c.rerender(),d.rerender())}return e.status.subscribe(E),{destroy:()=>{I.dispose();for(let w of m)w.dispose()}}}};var Ht=[{scope:"triage",label:"triage key",hint:"Reads issues and records fixes. It can't change settings, delete data or start paid runs."},{scope:"readonly",label:"read-only key",hint:"Reads reports and issues. Every change is refused."},{scope:"full",label:"full-access key",hint:"Can change settings and data like you can."}];function cm(e){let t=e.scope??(e.readonly?"readonly":"full");return Ht.find(r=>r.scope===t)??Ht[2]}function dm(e,t){let r=tn({hasKey:!0,agent:e.name,lastUsedMs:e.lastUsedAt?Date.parse(e.lastUsedAt):null,nowMs:t}),n=r.kind==="active"?"active":r.kind==="idle"?"idle":"ready",o=r.kind==="active"?`active ${r.ago} ago`:r.kind==="idle"?`last active ${r.ago} ago`:"not used yet";return i("span",{class:`agent-connection agent-connection-${n}`},[i("span",{class:"agent-dot","aria-hidden":"true",text:n==="active"?"\u25CF":"\u25CB"}),i("span",{text:` ${o}`})])}var Xo=" \xB7 ";function pm(e,t){if(!e.client)return{head:e.name,app:null};let r=t.filter(n=>n!==""&&e.name.length>n.length+Xo.length&&e.name.endsWith(`${Xo}${n}`)).sort((n,o)=>o.length-n.length)[0];return r===void 0?{head:e.name,app:null}:{head:e.name.slice(0,e.name.length-r.length-Xo.length),app:r}}function um(e,t){let r=e.client?ct(e.client,null):null,{head:n,app:o}=pm(e,t),a=[i("span",{class:"cxu-key-name",text:n||"untitled key"})];return r&&a.push(i("span",{class:"cxu-key-client",text:r})),o&&a.push(i("span",{class:"cxu-key-origin",text:`connected from ${o}`})),i("span",{class:"cxu-key-cell"},a)}function _c(e){return lr({label:"access keys",rows:e.keys.filter(t=>t.revokedAt===null),rowKey:t=>t.id,empty:"No access keys yet. Connect an agent above and its key appears here.",columns:[{key:"name",label:"name",cell:t=>um(t,e.appNames)},{key:"kind",label:"kind",cell:t=>cm(t).label},{key:"app",label:"app",cell:()=>"all apps"},{key:"last",label:"last active",cell:t=>dm(t,e.nowMs)},{key:"created",label:"created",cell:t=>De(t.createdAt)},{key:"action",label:"",align:"end",cell:t=>{let r=F({label:"revoke",variant:"danger",size:"dense"});return r.setAttribute("aria-label",`revoke ${t.name||"untitled key"}`),r.addEventListener("click",()=>e.onRevoke(t,r)),r}}]})}var Dc="cxu-origin",$c="Enter an origin like https://app.example.com.",fm="Platform origins need your authenticator code.";function mm(e){try{let t=new URL(e);return(t.protocol==="https:"||t.protocol==="http:")&&t.hostname!==""}catch{return!1}}function xm(e,t){return lr({label:"platform origins",rows:e,rowKey:r=>r,empty:"No platform origins added.",columns:[{key:"origin",label:"origin",cell:r=>i("span",{class:"cxu-mono",text:r})},{key:"action",label:"",align:"end",cell:r=>{let n=F({label:"remove",variant:"danger",size:"dense"});return n.setAttribute("aria-label",`remove ${r}`),n.addEventListener("click",()=>t(r,n)),n}}]})}function zc(e){let t=i("div",{class:"cxu-origins-list"}),r=(p,m)=>{mn({ctx:e,opener:m,eyebrow:"remove origin",title:`Remove ${p}?`,body:"It stops being allowed over CORS for the whole platform.",confirm:"remove origin",failure:"Couldn't remove this origin. Try again.",run:()=>ho(()=>Fi(p)),then:async()=>{await a.reload(),e.isCurrent()&&gn(t.closest(".cxk-card"))}})},n=async()=>{let p=await Aa();p==="verified"?await a.reload():p==="signed-out"&&e.onAuthError()},o=()=>{let p=F({label:"enter code",variant:"secondary"});return p.addEventListener("click",()=>{n()}),[xt(fm),p]},a=xn({ctx:e,container:t,loadingLabel:"Loading platform origins",failureText:"Couldn't load platform origins.",rows:2,load:async()=>{try{return(await zi()).items}catch(p){if(La(p))return null;throw p}},render:p=>t.replaceChildren(...p===null?o():[xm(p,r)])});a.controller.run();let s=Be({id:Dc,label:"origin",placeholder:"https://app.example.com",validate:p=>mm(p.trim())?null:$c}),l=F({label:"add origin",variant:"secondary",type:"submit"}),c=rt({fields:[s],submit:l,successText:"\u2713 added",onAuthError:()=>e.onAuthError(),ariaLabel:"add a platform origin",failureText:p=>p instanceof Fe&&p.status===400?$c:Pe(p),onSubmit:async p=>{await ho(()=>Bi(p[Dc].trim())),e.isCurrent()&&(s.input.value="",await a.reload())}}),d=i("div",{class:"cxu-agent-operator"},[xt(`Allowed over CORS for the whole platform, in addition to ${window.location.host}.`),t,i("div",{class:"cxu-origins-add"},[c.root])]);return Re({heading:"Platform origins (operators)",level:2,id:"cxu-agent-operator",children:[d]})}var gm="Your coding agent reads issues and records fixes with an access key. App tokens are different: they go in your page.",Jo="cxu-key-kind";function vm(){let e=fo({label:"copy line",hint:"C",text:kr(window.location.origin),variant:"secondary",size:"dense"}),t=i("pre",{class:"ui-code-scroll cxu-agent-line"},[i("code",{text:kr(window.location.origin)})]);t.setAttribute("tabindex","0"),t.setAttribute("role","group"),t.setAttribute("aria-label","agent connect line");let r=i("div",{class:"ui-code cxu-agent-code"},[t,e.root]);return{node:i("div",{class:"cxu-agent-connect"},[r,Ca("cxu-muted")]),copy:e.copy}}function hm(e){let t=Be({id:"cxu-agent-intent",label:"what should your agent do? (optional)",hint:"Without it the agent gets a triage key: it reads issues and records fixes. With it the agent gets a full-access key and can change settings."}),r=F({label:"generate prompt",variant:"secondary",type:"submit"}),n=i("div",{class:"cxu-agent-prompt"}),o=rt({fields:[t],submit:r,successText:null,onAuthError:()=>e.onAuthError(),onSubmit:async a=>{let s=(a["cxu-agent-intent"]??"").trim(),l=s===""?null:s,c=await $i(l);if(!e.isCurrent())return;let d=rn({code:Ra(window.location.origin,c.token,l),ariaLabel:"one-time setup prompt",copyLabel:"copy prompt"});d.classList.add("cxu-prose"),n.replaceChildren(d,xt("Shown once. Generate a new prompt if you lose it."))},ariaLabel:"generate a one-time setup prompt"});return i("div",{class:"cxu-agent-setup"},[i("p",{class:"cxu-agent-setup-title",text:"one-time setup prompt"}),xt("Single-use, expires in 30 minutes. Don't share it."),o.root,n])}function bm(e){let t=vm(),r=Ft({summary:"other ways",children:[hm(e)]}),n=i("a",{class:"cxu-link",href:"/docs/agent-skill.md",text:"agent skill reference \u2197"});return n.setAttribute("target","_blank"),n.setAttribute("rel","noopener"),{card:Re({heading:"Connect a coding agent",level:2,id:"cxu-agent-connect",children:[t.node,xt("Paste it into Claude Code in your app's folder. You approve the request in this browser."),r,i("p",{class:"cxu-muted"},[n])]}),copy:t.copy}}function ym(e,t,r){let n=Be({id:"cxu-key-name",label:"key name",validate:d=>d.trim()===""?"Enter a name for the key.":null}),o=i("select",{id:Jo,class:"cxu-select"},Ht.map(d=>i("option",{value:d.scope,text:d.label})));o.value=Ht[0].scope;let a=i("p",{id:`${Jo}-hint`,class:"cxu-muted cxu-key-kind-hint",text:Ht[0].hint});o.setAttribute("aria-describedby",a.id);let s=i("label",{class:"cxu-kind-label",text:"kind"});s.setAttribute("for",Jo),o.addEventListener("change",()=>{a.textContent=Ht.find(d=>d.scope===o.value)?.hint??""});let l=F({label:"create key",variant:"secondary",type:"submit"}),c=rt({fields:[n],controls:[i("div",{class:"cxu-kind"},[s,o,a])],values:()=>({kind:o.value}),submit:l,successText:null,onAuthError:()=>e.onAuthError(),ariaLabel:"create an access key",onSubmit:async d=>{let p=await _i(d["cxu-key-name"].trim(),d.kind);e.isCurrent()&&(n.input.value="",t.replaceChildren(wm(p)),await r())}});return i("div",{class:"cxu-agent-new"},[i("h3",{class:"cxu-agent-new-title",text:"New key"}),c.root])}function wm(e){let t=fo({label:"copy key",text:e.key,size:"dense"});return i("div",{class:"cxu-agent-once",role:"group","aria-label":"new access key"},[i("div",{class:"cxu-agent-once-row"},[i("code",{class:"cxu-agent-once-key",text:e.key}),t.root]),i("p",{class:"cxu-agent-once-note",role:"status",text:"Copy it now. You won't see it again."})])}function km(){return Ft({summary:"what can each key do?",children:[fn(Ht.map(e=>[e.label,e.hint]))]})}function Sm(e){let t=i("div",{class:"cxu-agent-keys"}),r=i("div",{class:"cxu-agent-once-slot"}),n=(a,s)=>{mn({ctx:e,opener:s,eyebrow:"revoke key",title:`Revoke ${a.name||"untitled key"}?`,body:"Your agent loses access at once.",confirm:"revoke key",failure:"Couldn't revoke this key. Try again.",run:()=>Di(a.id),then:async()=>{await o.reload(),e.isCurrent()&&gn(t.parentElement),e.status.refresh()}})},o=xn({ctx:e,container:t,loadingLabel:"Loading access keys",failureText:"Couldn't load your access keys.",rows:2,load:async()=>{let[a,s]=await Promise.all([Ni(),st().catch(l=>{if(l instanceof W)throw l;return null})]);return{keys:a.items,appNames:s?s.items.map(l=>l.name):[]}},render:({keys:a,appNames:s})=>t.replaceChildren(_c({keys:a,appNames:s,nowMs:Date.now(),onRevoke:n}))});return o.controller.run(),Re({heading:"Access keys",level:2,id:"cxu-agent-keys",children:[t,r,ym(e,r,o.reload),km()]})}function Em(e){let t=e?`Your workspace owner ${e} manages agent access.`:"The workspace owner manages agent access.";return Re({heading:"Agent access",level:2,id:"cxu-agent-managed",children:[xt(t)]})}var Bc={needsProject:!1,mount(e){let t=i("div",{class:"cx-page cxu-page cxu-agent"},[pt({title:"agent access",scope:un("account",null)})]);if(e.screen.replaceChildren(t),e.isMember())return t.append(Em(e.access()?.ownerEmail??null)),{};let r=bm(e),n=Ia(e.href({page:"settings",section:"install"}),"install & domains"),o=i("p",{class:"cxu-muted"});return o.append("App tokens for your page live in each app's ",n,"."),t.append(xt(gm,"cxu-agent-intro"),r.card,Sm(e),o),e.isOperator()&&t.append(zc(e)),e.keys.register([{id:"copy-connect-line",keys:["c"],group:"everywhere",label:"copy the agent connect line",run:()=>(r.copy(),!0)}]),{keyHints:()=>e.keys.singleKeysEnabled()?[{keys:"c",label:"copy line"},{keys:"g i",label:"inbox"},{keys:"?",label:"all keys"}]:null}}};var Tm=429;function Qo(e){return`/api/projects/${encodeURIComponent(e)}/webhook`}function Fc(e){return Ze(Qo(e))}function Zo(e,t){return Ze(Qo(e),void 0,{method:"PATCH",body:JSON.stringify(t)})}async function jc(e){let t=await fetch(mi(`${Qo(e)}/test`),{credentials:"same-origin",method:"POST"});if(t.status===401)throw new W;if(t.status===Tm){let r=0;try{let n=await t.json();r=typeof n?.retryAfterSeconds=="number"?n.retryAfterSeconds:0}catch{r=0}return{limited:!0,retryAfterSeconds:Math.max(1,Math.ceil(r))}}if(!t.ok)throw await xi(t);return{limited:!1,delivery:await t.json()}}function qc(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),e=>e.toString(16).padStart(2,"0")).join("")}var Im="Enter a full address that starts with https://.",Lm="signing secret \xB7 set",Am="signing secret \xB7 none yet: saving generates one",Cm="New signing secret. Copy it into your receiver now; it is not shown again.",Rm="Replace the signing secret?",Mm="The old secret stops working immediately. Your receiver must use the new one.",Pm="Save a webhook URL first.",Hm="Save a webhook URL below to turn these on.",Om=10,Nm="Critical and high reports are already in your every-report emails.";function _m(e){try{let t=new URL(e.trim());return t.protocol==="https:"||t.protocol==="http:"}catch{return!1}}function Kc(e){return e?`webhook set for ${e}`:"no webhook set"}function Dm(e){return e.delivered?{ok:!0,text:`test delivered \xB7 ${e.status} in ${e.ms} ms`}:e.status!==null&&e.status>=300&&e.status<400?{ok:!1,text:"test failed \xB7 redirected, not followed"}:e.status!==null?{ok:!1,text:`test failed \xB7 ${[e.status,e.statusText].filter(Boolean).join(" ")}`}:e.error==="timeout"?{ok:!1,text:`test failed \xB7 no answer in ${Om} s`}:{ok:!1,text:"test failed \xB7 couldn't connect"}}function $m(e,t,r,n,o){let a=t.notify_new,s=t.notify_failed_distill,l=br({id:"cxa-notify-every",label:"Email me about every new report",checked:!!t.notify_every_report,onChange:E=>p(E)}),c=br({id:"cxa-notify-high",label:"Email me about critical and high issues",checked:t.notify_high_severity}),d=i("p",{class:"cxk-toggle-hint",id:"cxa-notify-high-hint",text:Nm}),p=E=>{d.hidden=!E,E?c.input.setAttribute("aria-describedby",d.id):c.input.removeAttribute("aria-describedby")};p(l.checked());let m=br({id:"cxa-notify-new",label:"Send a webhook for new reports",checked:o&&a,disabled:!o,onChange:E=>{a=E}}),u=br({id:"cxa-notify-failed",label:"Send a webhook when analysis fails",checked:o&&s,disabled:!o,onChange:E=>{s=E}}),x=i("p",{class:"cxa-webhook-toggle-hint",id:"cxa-notify-webhook-hint",text:Hm}),S=E=>{x.hidden=E;for(let w of[m.input,u.input])E?w.removeAttribute("aria-describedby"):w.setAttribute("aria-describedby",x.id)};S(o);let f=rt({fields:[],controls:[l.root,c.root,d,m.root,u.root,x],submit:F({label:"save",variant:"secondary",type:"submit"}),ariaLabel:"Notifications",onAuthError:e.onAuthError,onSubmit:async()=>{let E={notifyNew:a,notifyHighSeverity:c.checked(),notifyFailedDistill:s,notifyEveryReport:l.checked()};await Ii(t.id,E),t.notify_new=E.notifyNew,t.notify_high_severity=E.notifyHighSeverity,t.notify_failed_distill=E.notifyFailedDistill,t.notify_every_report=E.notifyEveryReport,g.saved()}}),I=Re({heading:"Notifications",level:2,description:"How you want to hear about new reports.",children:n?[f.root,n]:[f.root]}),g=Sr(r,I,"notifications",()=>JSON.stringify([l.checked(),c.checked(),a,s]));return{root:I,setWebhook:E=>{m.input.disabled=!E,u.input.disabled=!E,m.set(E&&a),u.set(E&&s),S(E)}}}function zm(e,t,r,n,o,a){let s=n,l=Be({id:"cxa-webhook-url",label:"webhook URL",type:"url",value:n.url??"",placeholder:"https://example.com/hooks/testosaurus",autocomplete:"off",validate:E=>_m(E)?null:Im}),c=i("p",{class:"cxa-webhook-secret",role:"status"}),d=i("div",{class:"cxa-webhook-reveal"}),p=F({label:"generate a new secret",variant:"ghost",id:"cxa-webhook-generate"}),m=F({label:"send test",variant:"secondary",id:"cxa-webhook-test"}),u=ya();u.element.classList.add("cxa-webhook-test-status");let x=()=>{c.textContent=s.secretSet?Lm:Am,p.hidden=s.url===null,s.url===null?(m.setAttribute("aria-disabled","true"),m.title=Pm):(m.removeAttribute("aria-disabled"),m.removeAttribute("title"))},S=E=>{let w=rn({code:E,ariaLabel:"new signing secret",copyLabel:"copy"}),R=w.querySelector(".ui-code-scroll");return R.id="cxa-webhook-new-secret",w.classList.add("cxa-webhook-secret-code"),d.replaceChildren(i("p",{class:"cxa-webhook-secret-label",text:"new signing secret"}),w,i("p",{class:"cxa-note",role:"status",text:Cm})),R},f=E=>{s={url:E,host:new URL(E).host,secretSet:!0},l.input.value=E,a(s.host),x()},I=rt({fields:[l],controls:[c,d],submit:F({label:"save",variant:"secondary",type:"submit"}),secondary:[p,m],ariaLabel:"Webhook",onAuthError:e.onAuthError,onSubmit:async E=>{let w=E["cxa-webhook-url"].trim(),R=await Zo(t.id,{url:w});e.isCurrent()&&(f(new URL(w).href),R.secret&&S(R.secret).focus(),v.saved())}});p.addEventListener("click",()=>{if(s.url===null)return;let E=s.url;lt({eyebrow:"signing secret",title:Rm,body:[i("p",{text:Mm})],opener:p,labels:{close:"Close",cancel:"cancel",confirm:"replace secret",actionFailed:"Could not replace the signing secret."},onClose:w=>{w==="confirm"&&e.isCurrent()&&d.querySelector("#cxa-webhook-new-secret")?.focus()},onConfirm:async()=>{let w=qc();try{await Zo(t.id,{url:E,secret:w})}catch(R){let j=Er(e,R);if(j)throw j;return}e.isCurrent()&&(s={...s,secretSet:!0},x(),S(w))}})}),m.addEventListener("click",()=>{s.url!==null&&(u.info("\u2026 sending test"),Le(m,!0),jc(t.id).then(E=>{if(!e.isCurrent())return;if(E.limited){u.error(`wait ${E.retryAfterSeconds} s before the next test`);return}let w=Dm(E.delivery);w.ok?u.info(`\u2713 ${w.text}`):u.error(w.text)},E=>{e.isCurrent()&&yn(e,E,u)}).finally(()=>Le(m,!1)))}),x();let g=Re({heading:"Webhook",level:2,description:"Where we send the webhooks you turned on above.",children:[o,I.root,u.element]}),v=Sr(r,g,"webhook",()=>hn([l.input]));return g}var Uc=vn({className:"cxa-alerts",title:"alerts",loadingLabel:"Loading alert settings",failureText:"Couldn't load this app's alerts.",load:(e,t)=>t?Promise.resolve(null):Fc(e.id),render:({ctx:e,app:t,data:r,body:n,guard:o})=>{let a=i("p",{class:"cxa-webhook-line",role:"status",text:Kc(r?r.host:t.webhook_host)}),s=r?!!r.url:!!t.webhook_host,l=$m(e,t,o,r?null:a,s);n.append(bn("Choose what reaches you when new reports arrive."),l.root),r&&n.append(zm(e,t,o,{url:r.url??null,host:r.host??null,secretSet:!!r.secretSet},a,c=>{a.textContent=Kc(c),l.setWebhook(c!==null)}))}});var Bm="Give your app a name.";function Fm(e,t,r){let n=Be({id:"cxa-app-name",label:"app name",value:t.name,autocomplete:"off",validate:c=>c.trim()===""?Bm:null}),o=F({label:"save",variant:"secondary",type:"submit"}),a=rt({fields:[n],submit:o,ariaLabel:"App name",onAuthError:e.onAuthError,onSubmit:async c=>{let d=c["cxa-app-name"].trim();if(await Ai(t.id,d),!e.isCurrent())return;t.name=d,n.input.value=d,l.saved(),e.appRenamed(t.id,d);let p=e.screen.querySelector(".ui-page-scope");p&&(p.textContent=un("app",d))}}),s=Re({heading:"App name",level:2,children:[a.root]}),l=Sr(r,s,"name",()=>hn([n.input]));return s}function ei(e){let t=i("p",{class:"cxa-general-row-label"},[i("span",{text:e.label})]);e.recommended&&t.append(" ",Ke("recommended",""));let r=i("div",{class:"cxa-general-row-text"},[t,i("p",{class:"cxa-general-row-note",text:e.note})]);return i("div",{class:"cxa-general-row"},[r,e.action])}function jm(e,t){let r=Re({heading:"Archive or delete",level:2,tone:"danger"}),n=i("div",{class:"cxk-card-body cxa-general-rows"});r.append(n);let o=c=>{let d=n.querySelector('[data-action="archive"]');d?.getAttribute("aria-busy")!=="true"&&(d?.setAttribute("aria-busy","true"),Ci(t.id,c).then(()=>{e.isCurrent()&&(t.archived=c,e.toast(c?`archived ${t.name}`:`restored ${t.name}`,"done"),e.appsChanged(),l())},p=>{e.isCurrent()&&(d?.removeAttribute("aria-busy"),yn(e,p))}))},a=c=>{let d=t.submission_count,p=typeof d=="number";lt({eyebrow:"delete reports",title:`Delete every report in ${t.name}?`,body:[i("p",{text:`${p?`${ke(d,"report")}`:"Every report"} and their issues, screenshots and replays are removed. This can't be undone.`})],tone:"danger",typeToConfirm:{name:"delete reports",label:"type delete reports to confirm"},opener:c,labels:{close:"Close",cancel:"cancel",confirm:p?`delete ${ke(d,"report")}`:"delete reports",actionFailed:"Could not delete the reports."},onConfirm:async()=>{try{let{deleted:m}=await vi(t.id);t.submission_count=0,e.isCurrent()&&(e.toast(`deleted ${ke(m,"report")}`,"done"),e.status.refresh())}catch(m){let u=Er(e,m);if(u)throw u}}})},s=c=>{let d=dn(t.name);lt({eyebrow:"delete app",title:`Delete ${t.name}?`,body:[i("p",{text:`${t.name}, its reports, tokens and settings are removed. This can't be undone.`})],tone:"danger",typeToConfirm:{name:d,label:`type ${d} to confirm`},opener:c,labels:{close:"Close",cancel:"cancel",confirm:`delete ${d}`,actionFailed:"Could not delete the app."},onConfirm:async()=>{try{await Ri(t.id),e.isCurrent()&&e.appsChanged()}catch(p){let m=Er(e,p);if(m)throw m}}})};function l(){let c=t.archived===!0,d=F({label:c?"restore":"archive",variant:"secondary",onClick:()=>o(!c)});d.dataset.action="archive";let p=F({label:"delete reports",variant:"danger"});p.addEventListener("click",()=>a(p));let m=F({label:"delete app",variant:"danger"});m.addEventListener("click",()=>s(m)),n.replaceChildren(ei(c?{label:"Restore app",note:"Accepts reports again and shows the app in the switcher.",action:d}:{label:"Archive app",recommended:!0,note:"Stops new reports and hides the app from the switcher. You can restore it.",action:d}),ei({label:"Delete all reports",note:"Removes every report and issue in this app. The app, its tokens and settings stay.",action:p}),ei({label:"Delete app",note:"Removes the app, its reports, tokens and settings. This can't be undone.",action:m}))}return l(),r}var Gc=vn({className:"cxa-general",title:"general",loadingLabel:"Loading general settings",failureText:"Couldn't load this app's settings.",render:({ctx:e,app:t,body:r,guard:n,member:o})=>{r.append(bn("The name shown in the app switcher and the top bar."),Fm(e,t,n)),o||r.append(jm(e,t))}});function ht(e,t){return{needsProject:e,mount:async r=>{let n=ar("settings"),o=window.setTimeout(()=>r.screen.append(n),ir),a;try{a=await t()}finally{window.clearTimeout(o),n.remove()}if(!(r.signal.aborted||!r.isCurrent()))return a?.mount(r)}}}var Wc={inbox:oc,insights:Sc,overview:Nc,"settings:general":Gc,"settings:install":ht(!0,async()=>(await $e(ze.install)).installScreen),"settings:widget":ht(!0,async()=>(await $e(ze.widget)).widgetScreen),"settings:ai":ht(!0,async()=>(await $e(ze.ai)).aiScreen),"settings:alerts":Uc,"settings:data":ht(!0,async()=>(await $e(ze.data)).dataScreen),"settings:agent":Bc,"settings:integrations":ht(!1,async()=>(await $e(ze.integrations)).integrationsScreen),"settings:team":ht(!1,async()=>(await $e(ze.team)).teamScreen),"settings:billing":ht(!1,async()=>(await $e(ze.billing)).billingScreen),"settings:security":ht(!1,async()=>(await $e(ze.security)).securityScreen),setup:ht(!1,async()=>(await $e(ze.setup)).setupScreen)};var qm=["app","account","you"];function ti(e,t){return e==="app"&&t?`${Yr.app} \xB7 ${t}`:Yr[e]}function ri(){let e=new Map,t=new Map,r=qm.map(o=>{let a=i("p",{class:"ui-eyebrow cx-subnav-eyebrow",id:`cx-subnav-${o}`,text:Yr[o]});t.set(o,a);let s=Vr.filter(c=>c.group===o).map(c=>{let d=i("a",{class:"cx-subnav-link","data-cx-nav":"","data-section":c.section,text:c.label});return e.set(c.section,d),i("li",{},[d])}),l=i("ul",{},s);return l.setAttribute("aria-labelledby",a.id),i("div",{class:"cx-subnav-group"},[a,l])});return{element:i("nav",{class:"cx-subnav","aria-label":"Settings sections"},r),update(o){let a=Jr(o.location,{narrow:o.narrow});for(let[s,l]of e)l.setAttribute("href",qe({page:"settings",section:s},o.href)),s===a?l.setAttribute("aria-current","page"):l.removeAttribute("aria-current");for(let[s,l]of t){let c=ti(s,o.appName);l.textContent=c,s==="app"&&o.appName?l.setAttribute("title",c):l.removeAttribute("title")}}}}function Vc(e){let t=e.querySelector('[aria-current="page"]');if(!t||e.clientHeight===0)return;let r=t.offsetTop,n=r+t.offsetHeight;r<e.scrollTop?e.scrollTop=r:n>e.scrollTop+e.clientHeight&&(e.scrollTop=n-e.clientHeight)}var Yc=`
.cx-shell { display: flex; flex-direction: column; min-height: 100dvh; background: var(--bg); color: var(--text); font-family: var(--font-sans); }
.cx-shell.cx-fallback { display: block; box-sizing: border-box; max-width: 640px; min-height: 0; margin: 0 auto; padding: var(--sp-8) var(--gutter); }
.cx-page { display: block; max-width: 760px; }
.cx-page .ui-section > .ui-btn { align-self: flex-start; }

.cx-skip { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; color: var(--primary-ink); }
.cx-skip:focus-visible { position: fixed; top: var(--sp-2); left: var(--sp-2); z-index: var(--z-toast); display: inline-flex; align-items: center; width: auto; height: var(--h-control); margin: 0; padding: 0 var(--sp-4); overflow: visible; clip-path: none; border-radius: var(--r-sm); background: var(--primary); color: var(--primary-ink); font: 600 var(--fs-ui) / 1 var(--font-mono); text-decoration: none; }

.cx-topbar { position: sticky; top: 0; z-index: var(--z-sticky); display: flex; flex: none; align-items: center; gap: var(--sp-3); box-sizing: border-box; height: var(--h-topbar); min-width: 0; padding: 0 var(--gutter); background: var(--bg); box-shadow: inset 0 -1px 0 var(--line); }
.cx-wordmark { display: inline-flex; flex: none; align-items: center; justify-content: center; color: var(--text); text-decoration: none; }
.cx-wordmark:hover { color: var(--text); }
.cx-mark-t { display: none; font-size: 20px; }
.cx-sep { flex: none; color: var(--text-faint); font: 400 var(--fs-ui) / 1 var(--font-mono); }
.cx-switcher { position: relative; flex: 0 1 auto; min-width: 0; }
.cx-switcher-button { display: inline-flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; max-width: 100%; height: var(--h-segmented); margin: 0; padding: 0 var(--sp-2); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: 600 13px / 1 var(--font-mono); text-align: left; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cx-switcher-button:hover { border-color: var(--line-strong); }
.cx-app-initial { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: var(--r-xs); background: var(--text); color: var(--bg); font: 700 10px / 1 var(--font-mono); }
.cx-app-slug { min-width: 0; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-chev { flex: none; color: var(--text-muted); font-size: 12px; }
.cx-views { flex: none; align-self: stretch; }
.cx-topbar .cx-search-trigger { flex: 0 1 var(--w-palette); min-width: 240px; margin-inline: auto; }
.cx-topbar-right { display: flex; flex: none; align-items: center; gap: var(--sp-3); }
.cx-docs { display: inline-flex; align-items: center; color: var(--text-muted); font: 12px / 1 var(--font-mono); text-decoration: none; }
.cx-docs:hover { color: var(--text); }
.cx-account { position: relative; flex: none; }
.cx-account-button { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 28px; height: 28px; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font: 600 12px / 1 var(--font-mono); cursor: pointer; }
.cx-account-button:hover { border-color: var(--line-strong); }
.cx-topbar .cx-status-button, .cx-topbar .cx-icon-button, .cx-tabbar { display: none; }
.cx-icon-button { align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); cursor: pointer; }

.cx-menu, .cx-popover { position: absolute; top: calc(100% + var(--sp-2)); left: 0; z-index: var(--z-menu); box-sizing: border-box; min-width: 240px; max-width: calc(100vw - 2 * var(--sp-4)); max-height: calc(100dvh - var(--h-topbar) - var(--sp-4)); overflow-y: auto; overscroll-behavior: contain; padding: var(--sp-1); border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); box-shadow: var(--shadow); animation: cx-menu-in var(--dur-2) var(--ease); }
.cx-popover { left: auto; right: 0; width: 340px; padding: var(--sp-3); }
@keyframes cx-menu-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.cx-menu-item { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 0 var(--sp-3); border: 0; border-left: 2px solid transparent; border-radius: 0 var(--r-sm) var(--r-sm) 0; background: transparent; color: var(--text); font: 13px / 1.3 var(--font-mono); text-align: left; text-decoration: none; cursor: pointer; transition: background var(--dur-1) var(--ease); }
.cx-menu-item:hover { background: var(--hover); }
.cx-menu-item[aria-current="true"] { border-left-color: var(--text); background: var(--sel); }
.cx-menu-item[aria-disabled="true"] { color: var(--text-faint); cursor: not-allowed; }
.cx-menu-item[aria-disabled="true"]:hover { background: transparent; }
.cx-app-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-app-count { color: var(--text-muted); white-space: nowrap; }
.cx-menu-separator { height: 1px; margin: var(--sp-1) 0; background: var(--line); }
.cx-menu-hint { margin: 0; padding: var(--sp-1) var(--sp-3) var(--sp-2) calc(var(--sp-3) + 2px); color: var(--text-muted); font: var(--fs-small) / var(--lh-small) var(--font-sans); }
.cx-signed-in { margin: 0 0 var(--sp-2); padding: 0 var(--sp-2); color: var(--text-muted); font: 12px / 1.4 var(--font-mono); overflow-wrap: anywhere; }
.cx-popover-link { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 0 var(--sp-2); border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 13px / 1.3 var(--font-mono); text-align: left; text-decoration: none; cursor: pointer; transition: background var(--dur-1) var(--ease); }
.cx-popover-link:hover { background: var(--hover); }
.cx-popover-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-2) var(--sp-3); min-height: var(--h-segmented); padding: var(--sp-1) var(--sp-2); }
.cx-popover-row .ui-segmented { margin-left: auto; overflow: visible; }
.cx-popover-label { color: var(--text-muted); font: 12px / 1.4 var(--font-mono); }
.cx-popover-divider { height: 0; margin: var(--sp-2) 0; border: 0; border-top: 1px solid var(--line); }

.cx-main { flex: 1 1 auto; min-width: 0; }
.cx-main:focus-visible { outline-offset: -2px; }
.cx-frame { min-width: 0; }
.cx-screen { box-sizing: border-box; min-width: 0; max-width: 1600px; margin: 0 auto; padding: var(--sp-6) var(--gutter) var(--sp-8); }
.cx-screen > .panel { margin-bottom: 20px; }
.cx-workspace { display: block; }
.cx-status-slot { position: sticky; bottom: 0; z-index: var(--z-sticky); flex: none; box-sizing: border-box; height: var(--h-statusbar); border-top: 1px solid var(--line); background: var(--raised); }
.cx-shell > .status-bar { position: sticky; bottom: 0; z-index: var(--z-sticky); flex: none; }
.cx-shell .status-heartbeat .agent-testo-32 { margin: -5px 0 0; }
.cx-pane .cx-pane-loading .skel-pane { padding: 0; }
.cx-pane .cx-pane-scroll { position: relative; }
#cx-toasts { position: fixed; bottom: calc(var(--h-statusbar) + var(--sp-3)); left: 50%; z-index: 1300; display: flex; flex-direction: column; align-items: center; gap: var(--sp-2); width: max-content; max-width: min(640px, calc(100vw - 2 * var(--sp-4))); transform: translateX(-50%); }
#cx-toasts .toast { display: flex; align-items: center; gap: var(--sp-2); box-sizing: border-box; max-width: none; min-height: 36px; padding: 5px var(--sp-3); border: 1px solid var(--float-line); border-radius: var(--r-sm); background: var(--float-bg); color: var(--float-text); font: 12px / 1.4 var(--font-mono); box-shadow: var(--shadow); }
.cx-toast-glyph { flex: none; color: var(--float-muted); }
.cx-toast-agent { color: var(--float-signal); }
.cx-toast-error { color: var(--float-danger); }
.cx-toast-text { min-width: 0; overflow-wrap: anywhere; }
.cx-toast-action { display: inline-flex; flex: none; align-items: center; gap: var(--sp-2); box-sizing: border-box; height: 24px; margin: 0 0 0 auto; padding: 0 var(--sp-2); border: 1px solid var(--float-line); border-radius: var(--r-xs); background: transparent; color: var(--float-text); font: inherit; cursor: pointer; transition: border-color var(--dur-1) var(--ease); }
.cx-toast-action:hover { border-color: var(--float-muted); }
.cx-toast-action:focus-visible { outline: var(--ring) solid var(--ink-focus); outline-offset: 0; }
.cx-toast-key { padding: 2px 4px; border: 1px solid var(--float-line); border-radius: var(--r-xs); color: var(--float-muted); font: 11px / 1 var(--font-mono); }
.cx-toast-dismiss { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 24px; height: 24px; margin: 0 calc(var(--sp-1) * -1) 0 auto; padding: 0; border: 0; border-radius: var(--r-xs); background: transparent; color: var(--float-muted); font: inherit; font-size: 16px; line-height: 1; cursor: pointer; }
.cx-toast-action + .cx-toast-dismiss { margin-left: 0; }
.cx-toast-dismiss:hover { color: var(--float-text); }
.cx-toast-dismiss:focus-visible { outline: var(--ring) solid var(--ink-focus); outline-offset: 0; }

.cx-settings { display: grid; grid-template-columns: 220px minmax(0, 1fr); column-gap: var(--sp-7); align-items: start; padding-inline-start: var(--gutter); }
.cx-settings-body { min-width: 0; }
.cx-settings .cx-screen { padding-inline-start: 0; }
.cx-subnav { position: sticky; top: var(--h-topbar); box-sizing: border-box; min-height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); max-height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); overflow-y: auto; padding: var(--sp-6) var(--sp-2) var(--sp-8) 0; border-right: 1px solid var(--line); }
.cx-subnav-group + .cx-subnav-group { margin-top: var(--sp-6); }
.cx-subnav .cx-subnav-eyebrow { padding: 0 0 var(--sp-2) var(--sp-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-subnav ul { margin: 0; padding: 0; list-style: none; }
.cx-subnav-link { display: block; box-sizing: border-box; padding: 6px var(--sp-3); border-left: 2px solid transparent; border-radius: var(--r-sm); color: var(--text-muted); font: 13px / 1.4 var(--font-mono); text-decoration: none; transition: color var(--dur-1) var(--ease); }
.cx-subnav-link:hover { color: var(--text); }
.cx-subnav-link:focus-visible { outline-offset: -2px; }
.cx-subnav-link[aria-current="page"] { border-left-color: var(--text); background: var(--sel); color: var(--text); font-weight: 600; }
.cx-back { display: none; }

@media (min-width: 641px) and (max-width: 860px) {
  .cx-settings { grid-template-columns: 168px minmax(0, 1fr); column-gap: var(--sp-5); }
  .cx-subnav .cx-subnav-eyebrow { overflow: visible; white-space: normal; overflow-wrap: anywhere; }
}

@media (min-width: 1024px) {
  .cx-workspace[data-pane-open] { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
  .cx-workspace[data-pane-open] > .cx-pane { position: sticky; top: var(--h-topbar); height: calc(100dvh - var(--h-topbar) - var(--h-statusbar)); }
}

@media (max-width: 1279px) {
  .cx-topbar .cx-search-trigger { flex: 0 1 320px; min-width: 200px; }
  .cx-app-slug { max-width: 160px; }
}
@media (min-width: 1100px) and (max-width: 1279px) {
  .cx-topbar .cx-search-trigger { flex-shrink: 0; }
}
@media (max-width: 1023px) {
  .cx-docs { display: none; }
}
@media (max-width: 899px) {
  .cx-toast-key { display: none; }
}
@media (min-width: 641px) {
  .cx-shell:has(.cx-pane:not([hidden]) .cx-pane-footer:not(:empty), .cxs-footer:not(:empty)) ~ #cx-toasts { bottom: calc(var(--h-statusbar) + 56px + var(--sp-3)); }
  .cx-switcher .cx-menu { top: calc(100% + var(--sp-3) + 1px); }
  .cx-account .cx-popover { top: calc(100% + var(--sp-3) + 2px); }
}
@media (min-width: 1280px) {
  .cx-switcher { flex-shrink: 0; }
  .cx-views { gap: 0; }
  .cx-views .ui-tab { padding-inline: var(--sp-3); }
}
@media (max-width: 1099px) {
  .cx-topbar .cx-search-trigger.is-icon { flex: none; min-width: 0; margin-inline: auto 0; }
}
@media (max-width: 767px) {
  .cx-wordmark .wordmark-17 { display: none; }
  .cx-mark-t { display: inline-block; }
}
@media (min-width: 641px) and (max-width: 767px) {
  .cx-topbar { gap: var(--sp-2); padding: 0 var(--sp-4); }
  .cx-views { gap: var(--sp-3); }
  .cx-topbar .ui-tab { font-size: var(--fs-ui); }
}

@media (max-width: 640px) {
  .cx-topbar { gap: var(--sp-2); padding: 0 var(--sp-2) 0 var(--sp-4); }
  .cx-wordmark { justify-content: flex-start; min-width: 44px; min-height: 44px; }
  .cx-sep, .cx-views, .cx-topbar .cx-search-trigger, .cx-docs { display: none; }
  .cx-switcher { flex: 1 1 auto; max-width: 140px; }
  .cx-switcher-button { height: 44px; }
  .cx-app-slug { max-width: none; }
  .cx-topbar-right { flex: 1 0 auto; justify-content: flex-end; gap: var(--sp-1); }
  .cx-topbar .cx-status-button { display: inline-flex; }
  .cx-topbar .cx-icon-button { display: inline-flex; }
  .cx-account-button { width: 44px; height: 44px; }
  .cx-main { padding-bottom: calc(var(--h-tabbar) + env(safe-area-inset-bottom)); }
  .cx-status-slot { display: none; }
  .cx-tabbar { position: fixed; right: 0; bottom: 0; left: 0; z-index: var(--z-sticky); display: flex; gap: 0; box-sizing: border-box; height: calc(var(--h-tabbar) + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); overflow: hidden; border-top: 1px solid var(--line); border-bottom: 0; background: var(--bg); }
  .cx-tabbar .ui-tab { flex: 1 1 0; justify-content: center; min-height: var(--h-tabbar); margin: 0; padding: 0; border-top: 2px solid transparent; border-bottom: 0; font-size: var(--fs-ui); }
  .cx-tabbar .ui-tab[aria-current="page"] { border-top-color: var(--text); border-bottom-color: transparent; color: var(--text); font-weight: 600; }
  .cx-settings { display: block; padding-inline-start: 0; }
  .cx-settings .cx-screen { padding-inline-start: var(--gutter); }
  .cx-settings:not(.is-root) .cx-subnav { display: none; }
  .cx-settings.is-root .ui-page-header { margin: 0; padding: var(--sp-6) var(--gutter) var(--sp-4); }
  .cx-settings.is-root .cx-subnav { position: static; min-height: 0; max-height: none; overflow: visible; padding: 0 var(--gutter) var(--sp-6); border-right: 0; }
  .cx-settings.is-root .cx-subnav-link { color: var(--text); }
  .cx-settings.is-root .cx-subnav-link::after { content: "\u203A" / ""; margin-left: auto; color: var(--text-faint); }
  .cx-settings.is-root .cx-subnav-link { display: flex; align-items: center; min-height: 44px; border-left: 0; border-bottom: 1px solid var(--line); border-radius: 0; font-size: 14px; }
  .cx-settings.is-root .cx-subnav .cx-subnav-eyebrow { padding-top: var(--sp-4); overflow: visible; white-space: normal; }
  .cx-back { display: inline-flex; align-items: center; box-sizing: border-box; min-height: 44px; padding: 0 var(--gutter); color: var(--text); font: 13px / 1 var(--font-mono); text-decoration: none; }
  .cx-shell[data-immersive] .cx-topbar, .cx-shell[data-immersive] .cx-tabbar { display: none; }
  .cx-shell[data-immersive] .cx-main { padding-bottom: 0; }
  #cx-toasts { bottom: calc(var(--h-tabbar) + var(--sp-3) + env(safe-area-inset-bottom)); width: calc(100vw - 2 * var(--sp-4)); max-width: none; }
  .cx-shell[data-immersive] ~ #cx-toasts { bottom: calc(56px + var(--sp-3) + env(safe-area-inset-bottom)); }
  #cx-toasts .toast { width: 100%; min-height: 44px; }
}

@media (pointer: coarse) {
  .cx-fine-only { display: none; }
  .cx-switcher-button, .cx-account-button, .cx-docs { min-height: var(--h-touch); }
  .cx-account-button { min-width: var(--h-touch); }
  .cx-topbar .cx-search-trigger { height: var(--h-touch); }
  .cx-wordmark { min-height: var(--h-touch); }
  .cx-menu-item, .cx-popover-link, .cx-subnav-link { min-height: var(--h-touch); }
  .cx-popover .ui-segmented .ui-seg { min-height: var(--h-touch); }
  .cx-toast-dismiss { width: var(--h-touch); height: var(--h-touch); margin-block: -6px; }
  .cx-toast-action { min-height: var(--h-touch); }
  .cx-toast-key { display: none; }
  .cx-back { min-height: var(--h-touch); }
}

@media (pointer: coarse) and (max-width: 1099px) {
  .cx-topbar .cx-search-trigger.is-icon { width: var(--h-touch); }
}
.cx-shell[data-takeover] .cx-topbar, .cx-shell[data-takeover] .cx-tabbar, .cx-shell[data-takeover] .cx-status-slot, .cx-shell[data-takeover] > .status-bar, .cx-shell[data-takeover] .cx-status-button { display: none; }
.cx-shell[data-takeover] .cx-main { min-height: 100dvh; padding-bottom: 0; }
.cx-takeover { min-height: 100dvh; }
.cx-takeover > .cx-screen { max-width: none; min-height: 100dvh; margin: 0; padding: 0; }
.cx-shell[data-takeover] ~ #cx-toasts { bottom: calc(var(--sp-3) + env(safe-area-inset-bottom)); }
:host([data-motion="reduced"]) *, :host([data-motion="reduced"]) *::before, :host([data-motion="reduced"]) *::after { transition: none !important; animation: none !important; }
`;var Xc=`
.beta-directory{display:grid;gap:20px;margin-top:20px}
.beta-invite-form,.beta-inline-fields{display:flex;gap:12px;align-items:end;flex-wrap:wrap}
.beta-invite-form label{flex:1;min-width:180px}
.beta-invite-form label,.beta-action-fields label{display:grid;gap:8px}
.beta-invite-form input,.beta-action-fields input,.beta-invite-result input{width:100%;box-sizing:border-box;min-width:0;min-height:42px;padding:10px 12px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface);color:var(--text);font:inherit}
.beta-invite-form input:focus-visible,.beta-action-fields input:focus-visible,.beta-invite-result input:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.beta-invite-result:empty{display:none}
.beta-invite-result{margin-top:18px;overflow-wrap:anywhere}
.beta-invite-result .form-row{margin-top:12px}
.beta-directory-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.beta-directory-row b,.beta-account b{overflow-wrap:anywhere}
.beta-account{padding:20px 0;border-bottom:1px solid var(--line)}
.beta-account:last-child,.beta-directory-row:last-child{border-bottom:0}
.beta-account-actions summary{cursor:pointer;padding:8px 0}
.beta-action-fields{display:grid;gap:14px;max-width:540px;padding:12px 0}
.beta-inline-fields label{flex:1;min-width:130px}
@media(max-width:600px){.beta-invite-form{align-items:stretch}.beta-invite-form label,.beta-invite-form button{flex-basis:100%}.beta-directory-row{align-items:start}}
`;var Jc=`
.coding-panel { min-width: 0; max-width: 100%; }
.coding-panel .coding-heading, .coding-panel .coding-run-heading, .coding-panel .coding-editor-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 0; }
.coding-panel .coding-heading > .btn-small { flex-shrink: 0; font-size: 11px; }
.coding-panel .coding-featured { display: grid; gap: 12px; min-width: 0; }
.coding-panel .coding-run { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; padding: 16px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); overflow-wrap: anywhere; }
.coding-panel .coding-featured > .coding-run[data-coding-state="completed"], .coding-panel .coding-featured > .coding-run[data-coding-state="active"] { border-color: var(--line-strong); }
.coding-panel .coding-run-heading { align-items: flex-start; }
.coding-panel .coding-run-heading strong { color: var(--text); font-size: 14px; line-height: 1.5; }
.coding-panel .coding-kind { flex-shrink: 0; padding: 2px 6px; border-radius: 4px; background: var(--raised); color: var(--text-muted); font-size: 10px; }
.coding-panel .coding-run-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 5px; color: var(--text-muted); font-size: 11px; line-height: 1.6; font-variant-numeric: tabular-nums; }
.coding-panel .coding-run-meta > span { min-width: 0; }
.coding-panel .coding-run-meta .coding-role-label { color: var(--text-soft); }
.coding-panel .coding-run-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
.coding-panel .btn-small { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; max-width: 100%; margin: 0; white-space: normal; text-decoration: none; line-height: 1.4; overflow-wrap: anywhere; }
.coding-panel .coding-quiet { background: transparent; color: var(--text-muted); border-color: transparent; padding-left: 4px; padding-right: 4px; }
.coding-panel .coding-quiet:hover { color: var(--text); background: var(--raised); border-color: transparent; }
.coding-panel .coding-summary-full { padding: 8px 0 4px; max-width: 100%; color: var(--text-soft); font-size: 12px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }
.coding-panel .coding-disclosure { min-width: 0; max-width: 100%; margin-top: 7px; }
.coding-panel .coding-disclosure > summary { padding: 6px 0; cursor: pointer; color: var(--text-muted); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
.coding-panel .coding-disclosure > summary:hover { color: var(--text); }
.coding-panel .coding-disclosure > summary::marker { color: var(--text-faint); }
.coding-panel .coding-disclosure pre { box-sizing: border-box; max-width: 100%; max-height: 280px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; margin: 7px 0; padding: 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--raised); color: var(--text-soft); font: 11px/1.7 var(--font-mono); }
.coding-panel .coding-test-result { min-width: 0; margin: 8px 0 12px; }
.coding-panel .coding-test-result > code { display: block; margin-bottom: 6px; color: var(--text-soft); font: 11px/1.7 var(--font-mono); overflow-wrap: anywhere; }
.coding-panel .coding-history, .coding-panel .coding-composer { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 8px; }
.coding-panel .coding-history > summary, .coding-panel .coding-composer > summary { font-size: 12px; font-weight: 550; min-height: 36px; box-sizing: border-box; }
.coding-panel .coding-history > .coding-run { margin-top: 10px; background: var(--raised); }
.coding-panel .coding-history .coding-run-heading strong { font-size: 12px; }
.coding-panel .coding-proposal-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 10px 0 7px; }
.coding-panel .coding-proposal-controls select { box-sizing: border-box; flex: 1 1 160px; width: 0; min-width: 0; max-width: 100%; min-height: 38px; margin: 0; padding: 8px 28px 8px 10px; font-size: 12px; background-color: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: 6px; }
.coding-panel .coding-proposal-controls > button { flex-shrink: 0; }
.coding-panel .coding-revision-editor { box-sizing: border-box; width: 100%; min-width: 0; margin: 14px 0; padding: 14px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--raised); }
.coding-panel .coding-editor-heading { flex-wrap: wrap; margin-bottom: 10px; }
.coding-panel .coding-editor-heading strong { color: var(--text); font-size: 12px; }
.coding-panel .coding-revision-editor label { display: block; margin: 0 0 6px; font-size: 11px; color: var(--text-muted); }
.coding-panel .coding-revision-editor textarea { display: block; box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 144px; margin: 0; padding: 10px 12px; resize: vertical; border: 1px solid var(--line-strong); border-radius: 6px; background: var(--surface); color: var(--text); font-size: 13px; line-height: 1.65; }
.coding-panel .coding-revision-editor > .btn-small { margin: 5px 8px 0 0; }
@media (max-width: 600px) {
  .coding-panel .coding-run { padding: 12px; }
  .coding-panel .btn-small, .coding-panel .coding-disclosure > summary { min-height: 44px; }
  .coding-panel .coding-disclosure > summary { box-sizing: border-box; padding-top: 12px; padding-bottom: 10px; }
  .coding-panel .coding-run-actions { gap: 6px; }
  .coding-panel .coding-run-actions > .btn-small { flex: 1 1 auto; }
  .coding-panel .coding-revision-editor { padding: 12px; }
}
`;var Qc=`
.guidance-panel{min-width:0}.guidance-panel textarea,.guidance-panel select{width:100%;box-sizing:border-box;min-width:0;max-width:100%;border:1px solid var(--line-strong);background:var(--surface);color:var(--text);border-radius:8px;padding:10px 12px;font:inherit;line-height:1.6}.guidance-panel textarea{resize:vertical;min-height:140px}.guidance-panel p{line-height:1.6}.guidance-panel pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;line-height:1.6}.guidance-panel .form-row{display:flex;flex-wrap:wrap;gap:8px}.guidance-state-row{display:flex;justify-content:space-between;align-items:start;gap:16px}.guidance-state-row>span{flex-shrink:0;margin-top:12px}.guidance-status{margin-bottom:0}.guidance-author{font-size:12px}.guidance-handoff{display:grid;gap:12px;margin-top:20px;padding-top:20px;border-top:1px solid var(--line)}.guidance-handoff label{display:grid;gap:8px}.guidance-handoff>button{justify-self:start}.guidance-history{margin-top:16px}.guidance-history summary,.guidance-prompt summary{cursor:pointer;padding:8px 0}.guidance-history-entry{border-top:1px solid var(--line);padding-top:10px}.guidance-comparison{padding:14px;margin-top:16px;background:var(--raised);border:1px solid var(--line);border-radius:8px}.guidance-prompt textarea{font-family:var(--font-mono);font-size:12px}.guidance-panel button{min-height:36px}@media(max-width:600px){.guidance-state-row{display:block}.guidance-state-row>span{display:block;margin:4px 0 12px}.guidance-panel .form-row>button{flex:1 1 auto}}
.guidance-panel .guidance-handoff{margin-top:0;padding-top:0;border-top:0;margin-bottom:16px}.guidance-notes{margin-top:8px}.guidance-notes>summary{cursor:pointer;padding:8px 0;font-weight:600}
`;var Zc=`
.mdl-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--sp-4);
  background: var(--overlay);
}
.mdl {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 520px;
  max-height: min(90dvh, 760px);
  overflow: hidden;
  overscroll-behavior: contain;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--line-strong);
  border-radius: var(--r-md);
  box-shadow: var(--shadow);
  animation: mdl-rise var(--dur-3) var(--ease) both;
}
.mdl.mdl-form { max-width: 720px; }
@keyframes mdl-rise {
  from { opacity: 0; transform: translateY(var(--sp-2)); }
  to { opacity: 1; transform: translateY(0); }
}
.mdl-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-3);
  flex: none;
  padding: var(--sp-5) var(--sp-6) 0;
}
.mdl-heading { min-width: 0; }
.mdl-eyebrow {
  margin: 0 0 var(--sp-1);
  font-family: var(--font-mono);
  font-size: var(--fs-eyebrow);
  line-height: var(--lh-eyebrow);
  font-weight: var(--fw-eyebrow);
  letter-spacing: var(--ls-eyebrow);
  color: var(--text-muted);
}
.mdl-title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-h2);
  line-height: var(--lh-h2);
  font-weight: var(--fw-h2);
  letter-spacing: var(--ls-h2);
  color: var(--text);
  overflow-wrap: anywhere;
}
.mdl-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--h-control-sm);
  height: var(--h-control-sm);
  margin: calc(var(--sp-1) * -1) calc(var(--sp-2) * -1) 0 0;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-sans);
  font-size: var(--fs-h2);
  line-height: 1;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease), background var(--dur-1) var(--ease);
}
.mdl-close:hover { color: var(--text); background: var(--hover); }
.mdl-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--sp-4) var(--sp-6) var(--sp-5);
  font-family: var(--font-sans);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  font-weight: var(--fw-body);
  color: var(--text-soft);
}
.mdl-body > :first-child { margin-top: 0; }
.mdl-body p { margin: 0 0 var(--sp-3); font-size: var(--fs-body); line-height: var(--lh-body); color: var(--text-soft); }
.mdl-body p.muted { font-size: var(--fs-small); line-height: var(--lh-small); color: var(--text-muted); }
.mdl-body ul { margin: 0 0 var(--sp-3); padding-left: var(--sp-5); font-size: var(--fs-body); }
.mdl-body > :last-child { margin-bottom: 0; }
.mdl-art {
  display: grid;
  place-items: center;
  flex: none;
  width: 96px;
  height: 96px;
  margin: 0 0 var(--sp-4);
  overflow: hidden;
  border-radius: var(--r-sm);
  background: var(--ink);
}
.mdl-art > img { display: block; width: 100%; height: 100%; margin: 0; border: 0; border-radius: 0; object-fit: contain; }
.mdl-field { margin: var(--sp-4) 0 0; }
.mdl-field-label {
  display: block;
  margin: 0 0 var(--sp-2);
  font-family: var(--font-mono);
  font-size: var(--fs-ui);
  line-height: var(--lh-ui);
  font-weight: var(--fw-ui);
  letter-spacing: var(--ls-ui);
  color: var(--text);
}
.mdl-overlay .mdl-input {
  display: block;
  width: 100%;
  height: var(--h-input);
  margin: 0;
  padding: 0 var(--sp-3);
  border: 1px solid var(--field-line);
  border-radius: var(--r-sm);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: var(--fs-input);
  transition: border-color var(--dur-1) var(--ease);
}
.mdl-overlay .mdl-input::placeholder { font-family: var(--font-mono); color: var(--text-faint); }
.mdl-overlay .mdl-input:hover { border-color: var(--text-muted); }
.mdl-overlay .mdl-input:focus { border-color: var(--text); }
.mdl-error {
  flex: none;
  min-height: 0;
  margin: 0;
  padding: 0 var(--sp-6);
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  color: var(--danger);
  overflow-wrap: anywhere;
}
.mdl-error:not(:empty) { padding-bottom: var(--sp-3); }
.mdl-footer {
  position: sticky;
  bottom: 0;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin: 0;
  padding: var(--sp-3) var(--sp-6);
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.mdl-reason {
  flex: 1 1 auto;
  margin-right: auto;
  font-family: var(--font-mono);
  font-size: var(--fs-meta);
  line-height: var(--lh-meta);
  color: var(--text-muted);
}
.mdl-reason[hidden] { display: none; }
.mdl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-2);
  min-height: var(--h-control);
  margin: 0;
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
  transition: border-color var(--dur-1) var(--ease), background var(--dur-1) var(--ease), color var(--dur-1) var(--ease);
}
.mdl-btn:active { transform: translateY(1px); }
.mdl-btn-secondary:hover { border-color: var(--text); }
.mdl-btn-primary { background: var(--primary); border-color: var(--primary); color: var(--primary-ink); }
.mdl-btn-primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.mdl-btn-danger { background: var(--danger); border-color: var(--danger); color: var(--danger-ink); }
.mdl-btn-danger:hover { filter: brightness(.92); }
.mdl-btn[aria-disabled="true"] { background: var(--raised); border-color: var(--line); color: var(--text-faint); cursor: not-allowed; }
.mdl-btn[aria-disabled="true"]:hover { filter: none; background: var(--raised); border-color: var(--line); }
.mdl-btn[aria-busy="true"] { cursor: progress; }
.mdl-hint {
  padding-left: var(--sp-2);
  border-left: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: var(--fs-kbd);
  line-height: 1;
  font-weight: var(--fw-kbd);
  color: var(--text-muted);
}
@media (max-width: 899px) {
  .mdl-hint { display: none; }
}
@media (pointer: coarse) {
  .mdl-hint { display: none; }
  .mdl-close { width: var(--h-touch); height: var(--h-touch); }
  .mdl-btn { min-height: var(--h-touch); }
}
@media (max-width: 640px) {
  .mdl-overlay { align-items: flex-end; padding: 0; }
  .mdl { max-width: none; max-height: 90dvh; border-width: 1px 0 0; border-radius: var(--r-md) var(--r-md) 0 0; }
  .mdl.mdl-form { max-width: none; }
  .mdl-header { padding: var(--sp-4) var(--gutter) 0; }
  .mdl-body { padding: var(--sp-3) var(--gutter) var(--sp-4); }
  .mdl-error { padding: 0 var(--gutter); }
  .mdl-footer { padding: var(--sp-3) var(--gutter); }
  .mdl-reason { flex-basis: 100%; }
  .mdl-btn { flex: 1 1 0; min-height: var(--h-touch); }
}
@media (prefers-reduced-motion: reduce) {
  .mdl { animation: none; }
}
:host([data-motion="reduced"]) .mdl { animation: none; }
#detail.mdl-overlay { z-index: 100; }
#cx-step-up.mdl-overlay { z-index: 110; }
#detail.mdl-overlay .mdl.card { position: relative; }
`;var ed=`
.operator-offers, .offers-listings {display:grid;gap:20px;min-width:0}
.operator-offers{margin-top:20px}
.offer-form{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
.offer-form label,.offer-review-row label{display:grid;gap:8px;min-width:0;flex:1}
.offer-form label:first-child{flex:2}
.offer-form input, .offer-form textarea, .offer-review-row textarea {width:100%;min-width:0;box-sizing:border-box;min-height:42px;padding:10px 12px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface);color:var(--text);font:inherit}
.offer-form input:focus-visible, .offer-review-row textarea:focus-visible {outline:2px solid var(--focus);outline-offset:2px}
.offer-highlight{font-size:1.1rem;font-weight:600;line-height:1.5}
.offer-metrics dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin:20px 0 0}
.offer-metrics dt{color:var(--muted);font-size:12px;line-height:1.5}
.offer-metrics dd{font-size:1.5rem;font-weight:600;margin:5px 0 0}
.offer-credit, .offer-review-row {min-width:0;overflow-wrap:anywhere}
.offer-credit p, .operator-offers p {line-height:1.6}
.offer-review-row,.offer-credit-row{padding:18px 0;border-bottom:1px solid var(--line)}
.offer-review-row:last-child,.offer-credit-row:last-child{border-bottom:0}
.offer-review-row label{margin:14px 0}
.offer-credit-history summary{cursor:pointer;padding:8px 0}
.offer-credit .stat-big{margin:16px 0}
.offer-terms p{line-height:1.6}
.offers-personal{display:grid;gap:20px}
@media(max-width:600px){.offer-form{align-items:stretch}.offer-form label,.offer-form label:first-child,.offer-form button{flex-basis:100%}.offer-metrics dl{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.offer-review-row .form-row{flex-wrap:wrap}}
`;var td=`
#view .section-card, #view .panel { scroll-margin-top: 84px; }
`,rd=`
.cx-search-trigger { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; height: 34px; padding: 0 10px; border: 1px solid var(--line-strong); border-radius: var(--r-sm); background: var(--surface); color: var(--text-muted); font: 12px/1 var(--font-mono); text-align: left; cursor: pointer; }
.cx-search-trigger:hover { border-color: var(--text-muted); color: var(--text); }
.cx-search-prompt { flex: none; color: var(--text); font-weight: 600; }
.cx-search-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-search-keys { display: inline-flex; flex: none; gap: 4px; }
.cx-search-icon { display: none; flex: none; }
.cx-search-trigger:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.cx-search-trigger.is-icon { width: 34px; justify-content: center; padding: 0; }
.cx-search-trigger.is-icon .cx-search-prompt, .cx-search-trigger.is-icon .cx-search-keys { display: none; }
.cx-search-trigger.is-icon .cx-search-icon { display: inline-flex; color: var(--text); }
.cx-search-trigger.is-icon .cx-search-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.cx-palette { position: fixed; inset: 0; z-index: var(--z-palette); background: none; }
.cx-palette-panel { position: fixed; top: calc(var(--h-topbar) + 8px); left: 0; right: 0; display: flex; flex-direction: column; width: min(640px, calc(100vw - 32px)); max-height: min(560px, calc(100dvh - var(--h-topbar) - var(--h-statusbar) - 24px)); margin: 0 auto; overflow: hidden; border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); box-shadow: var(--shadow); animation: cx-palette-in var(--dur-2) var(--ease); }
.cx-palette-panel[data-anchored] { right: auto; margin: 0; }
@keyframes cx-palette-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.cx-palette-header { display: flex; flex: none; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 14px; border-bottom: 1px solid var(--line-strong); }
.cx-palette-prompt { flex: none; color: var(--text); font: 600 14px/1 var(--font-mono); }
.cx-palette .cx-palette-input, .cx-palette .cx-palette-input:hover { flex: 1; min-width: 0; height: 28px; margin: 0; padding: 0 4px; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); font: 14px/1.4 var(--font-mono); transition: none; border-color: transparent; }
.cx-palette .cx-palette-input:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.cx-palette-close { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 34px; padding: 0 4px; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text-muted); cursor: pointer; }
.cx-palette-close-touch { display: none; font: 20px/1 var(--font-mono); }
.cx-palette-close:focus-visible { outline: 2px solid var(--focus); outline-offset: 0; }
.cx-palette-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 8px; }
.cx-palette-list:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.cx-palette-eyebrow { padding: 10px 14px 4px; color: var(--text-muted); font: 600 var(--fs-eyebrow)/var(--lh-eyebrow) var(--font-mono); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.cx-palette-note, .cx-palette-empty { margin: 0; padding: 6px 14px; color: var(--text-muted); font: 13px/1.5 var(--font-sans); }
.cx-palette-option { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 14px; border-left: 2px solid transparent; color: var(--text); font: 12px/1.3 var(--font-mono); cursor: pointer; }
.cx-palette-option.is-active { border-left-color: var(--text); background: var(--sel); }
.cx-palette-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cx-palette-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 13px/1.4 var(--font-sans); }
.cx-palette-context { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-muted); }
.cx-palette-hint { flex: none; margin-left: auto; color: var(--text-muted); font: 12px/1.3 var(--font-mono); }
@media (min-width: 1100px) and (max-width: 1279px) {
  .cx-search-trigger { gap: 6px; padding: 0 8px; }
}
@media (max-width: 640px), (pointer: coarse) {
  .cx-palette-close .ui-kbd, .cx-palette-enter { display: none; }
  .cx-palette-close-touch { display: inline; }
}
@media (max-width: 640px) {
  .cx-palette-panel, .cx-palette-panel[data-anchored] { inset: 0; width: 100%; max-height: none; margin: 0; border: 0; border-radius: 0; }
  .cx-palette .cx-palette-input, .cx-palette .cx-palette-input:hover { height: 32px; }
  .cx-palette-option { min-height: 44px; }
  .cx-palette-close { min-width: 44px; height: 44px; }
}
@media (pointer: coarse) {
  .cx-search-keys { display: none; }
  .cx-palette-option { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .cx-palette-panel { animation: none; }
}
`;var nd=`
.funding-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:18px 0}.funding-option{min-width:0;padding:18px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.funding-option p{line-height:1.6}.funding-fields{display:grid;gap:12px;margin-top:18px}.funding-field{display:grid;gap:7px;font-size:12px;margin:12px 0}.funding-field input{width:100%;box-sizing:border-box;min-width:0;min-height:38px;padding:9px 11px;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--text);font:inherit}.funding-consent{display:flex;align-items:flex-start;gap:9px;line-height:1.6;font-size:12px;margin:16px 0}.funding-consent input{flex:0 0 auto;margin-top:4px}.funding-option .form-row{display:flex;flex-wrap:wrap;gap:10px}.funding-option summary,.funding-history summary{cursor:pointer;font-size:12px;line-height:1.5}.funding-history{margin-top:18px}.funding-history ul{padding-left:18px}.funding-history li{font-size:12px;line-height:1.6;margin:10px 0}.funding-history a{margin-left:12px}@media(max-width:850px){.funding-options{grid-template-columns:1fr}}
.coding-fields{align-items:start}.billing-block{padding:18px 0;border-bottom:1px solid var(--line)}.billing-block:last-of-type{border:0}
`;var od=`
select { appearance: none; -webkit-appearance: none; padding: 8px 30px 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6l4 4 4-4' stroke='%23a1a1aa' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 10px center; background-size: 14px; color: var(--text); cursor: pointer; color-scheme: inherit; transition: border-color .12s ease; }
select:hover { border-color: var(--line-strong); }
input[type="text"], input[type="url"], input[type="email"], input[type="number"], input[type="password"], input[type="search"], input[type="date"], input:not([type]) { padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); font-size: 13px; font-family: inherit; transition: border-color .12s ease; }
textarea { padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); transition: border-color .12s ease; }
input[type="text"]:hover, input[type="url"]:hover, input[type="email"]:hover, input[type="number"]:hover, input[type="password"]:hover, input[type="search"]:hover, input[type="date"]:hover, input:not([type]):hover, textarea:hover { border-color: var(--line-strong); }
option { background: var(--raised); color: var(--text); }
.chip { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; }
.btn-small { padding: 6px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); font-size: 12px; cursor: pointer; transition: border-color .12s ease; }
.btn-small:hover { border-color: var(--field-line); }
.btn-small:disabled { opacity: .4; cursor: not-allowed; }
.btn-small.danger { color: var(--text-muted); border-color: var(--line); }
.btn-small.danger:hover { background: var(--danger-soft); border-color: var(--danger-line); }
.btn-link { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 12px; margin-left: 8px; padding: 0; }
.btn-link:hover { text-decoration: underline; color: var(--text); }
.error { color: var(--sev-critical); font-size: 13px; min-height: 18px; }
.success { color: var(--primary); font-size: 13px; min-height: 18px; }
.panel.section-card { padding: 20px; }
.panel.section-card > h3 { font-size: 14px; color: var(--text); font-weight: 600; margin: 0 0 4px; }
.section-desc { font-size: 12px; color: var(--text-faint); margin: 0 0 14px; }
.form-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
.form-row:last-of-type { margin-bottom: 0; }
.form-row input { flex: 1; min-width: 170px; width: auto; }
.status-line { display: block; margin-top: 8px; min-height: 0; }
.project-actions { display: flex; gap: 8px; margin-bottom: 8px; }
.toggle-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-muted); margin-bottom: 8px; cursor: pointer; }
.muted { color: var(--text-faint); font-size: 12px; }
.panel { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 16px; position: relative; transition: border-color .12s ease; }
.panel:hover { border-color: var(--line-strong); }
.panel h3 { margin: 0 0 12px; font-size: 14px; color: var(--text-muted); }
.stat-big { font-size: 28px; margin: 0 0 4px; font-weight: 600; }
.resource-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
@media (max-width: 640px) {
  .btn-small { padding: 10px 16px; font-size: 13px; }
  .resource-head { gap: 6px; }
}
.muted-accent { color: var(--primary); font-size: 13px; margin: 4px 0 8px; }
.btn-small.accent { background: var(--primary); border-color: var(--primary); color: var(--primary-ink); font-weight: 600; }
.btn-small.accent:disabled { opacity: .5; }
.invite-card { max-width: 520px; margin: 48px auto; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); display: flex; flex-direction: column; gap: 12px; }
.invite-card h2 { margin: 0; font-size: 18px; }
.invite-card p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--text-muted); }
.invite-warning { color: var(--text); background: var(--raised); border: 1px solid var(--field-line); border-radius: 6px; padding: 8px 10px; }
.invite-error { color: var(--danger); }
.invite-actions { display: flex; align-items: center; gap: 12px; }
.billing-block { padding: 14px 0; border-bottom: 1px solid var(--line); }
.billing-block:last-of-type { border-bottom: none; padding-bottom: 4px; }
.billing-block h4 { margin: 0 0 8px; font-size: 12px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--text-faint); }
.btn-small { border-radius: 7px; font-size: 12px; font-weight: 550; padding: 7px 12px; }
.btn-small.primary { background: var(--primary); color: var(--primary-ink); border-color: var(--primary); }
.btn-small.primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn-small:disabled { opacity: .55; }
.invite-card { background: var(--surface); }
@media (max-width: 640px) {
  .btn-small { min-height: 36px; padding: 8px 12px; }
  .invite-card { margin: 16px 0; padding: 20px; }
}
`;var id=`
.status-bar { display: flex; align-items: stretch; box-sizing: border-box; height: var(--h-statusbar); min-width: 0; border-top: 1px solid var(--line); background: var(--raised); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-meta); font-weight: 400; line-height: var(--lh-meta); }
.status-segment { position: relative; display: inline-flex; flex: 0 1 auto; align-items: center; gap: var(--sp-2); box-sizing: border-box; min-width: 0; height: 100%; margin: 0; padding: 0 var(--sp-3); border: 0; border-left: 1px solid var(--line); border-radius: 0; background: transparent; color: inherit; font: inherit; text-align: left; text-decoration: none; white-space: nowrap; cursor: pointer; transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.status-segment[hidden] { display: none; }
.status-segment:hover { background: var(--sel); color: var(--text); }
.status-segment:focus-visible { outline: var(--ring) solid var(--focus); outline-offset: calc(var(--ring) * -1); }
.status-agent { overflow: hidden; }
.status-agent > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.status-agent > .agent-connection { display: block; }
.status-agent > .agent-connection .agent-dot { margin-right: 6px; }
.status-plan, .status-apps, .status-keys { flex: none; }
.status-heartbeat-wrap { position: relative; display: flex; flex: none; }
.status-heartbeat-wrap > .status-segment { border-left: 0; }
.status-heartbeat .agent-testo-32 { margin: -2px 0; }
.status-heartbeat:not([data-state="live"]) .agent-testo { color: var(--text-faint); }
.status-text { min-width: 0; }
.live { color: var(--signal-text); font-weight: 600; }
.status-danger { color: var(--danger); }
.status-popover { position: absolute; left: 0; bottom: calc(100% + var(--sp-2)); z-index: var(--z-menu); box-sizing: border-box; width: max-content; max-width: min(320px, calc(100vw - 2 * var(--sp-4))); padding: var(--sp-3); border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--menu-bg); color: var(--text); box-shadow: var(--shadow); font-family: var(--font-sans); font-size: var(--fs-small); line-height: var(--lh-small); white-space: normal; }
.status-popover[hidden] { display: none; }
.status-meter { display: inline-block; flex: none; width: 64px; height: 5px; overflow: hidden; border-radius: var(--r-pill); background: var(--line); }
.status-meter-fill { display: block; height: 100%; background: var(--text); }
.status-plan[data-state="limit"] .status-meter-fill { background: var(--danger); }
.status-plan[data-state="limit"] .status-text { color: var(--danger); }
.status-keys { margin-left: auto; }
.status-key { color: var(--text); font-weight: 600; }
@media (max-width: 1099px) { .status-keys { display: none; } }
@media (max-width: 899px) { .status-meter { display: none; } }
@media (pointer: coarse) {
  .status-keys { display: none; }
  .status-segment::before { content: ""; position: absolute; top: -8px; right: 0; bottom: -8px; left: 0; }
}
@media (max-width: 640px) { .status-bar { display: none; } }

.moment-card { position: relative; display: grid; grid-template-columns: 160px minmax(0, 1fr); gap: var(--sp-6); align-items: center; box-sizing: border-box; padding: var(--sp-6); border: 1px solid var(--ink-line); border-radius: var(--r-md); background: var(--ink); color: var(--ink-text); animation: moment-in var(--dur-3) var(--ease); }
@keyframes moment-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.moment-card :focus-visible { outline-color: var(--ink-focus); }
.moment-pose { position: relative; width: 160px; overflow: hidden; }
.moment-pose img { position: absolute; display: block; max-width: none; height: auto; }
.moment-copy { min-width: 0; padding-right: var(--sp-5); }
.moment-eyebrow { margin: 0; color: var(--ink-muted); font-family: var(--font-mono); font-size: var(--fs-eyebrow); font-weight: var(--fw-eyebrow); line-height: var(--lh-eyebrow); letter-spacing: var(--ls-eyebrow); text-transform: uppercase; }
.agent-moment .moment-eyebrow { color: var(--ink-signal); }
.moment-headline { margin: var(--sp-2) 0 0; color: var(--ink-paper); font-family: var(--font-sans); font-feature-settings: var(--font-features-sans); font-size: 26px; font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; }
.moment-body { margin: var(--sp-2) 0 0; color: var(--ink-text); font-family: var(--font-sans); font-size: 15px; line-height: 1.5; }
.moment-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3); margin-top: var(--sp-4); }
.moment-dismiss { position: absolute; top: var(--sp-2); right: var(--sp-2); display: inline-flex; align-items: center; justify-content: center; width: var(--h-control-sm); height: var(--h-control-sm); margin: 0; padding: 0; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--ink-muted); font-family: var(--font-mono); font-size: 20px; line-height: 1; cursor: pointer; transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease); }
.moment-dismiss:hover { background: var(--ink-3); color: var(--ink-text); }
@media (max-width: 640px) {
  .moment-card { grid-template-columns: minmax(0, 1fr); gap: var(--sp-4); padding: var(--sp-5); }
  .moment-pose { width: 96px; }
}
`,ad=`
.status-popover { left: var(--sp-4); }
.cx-status-button { position: relative; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--r-sm); background: transparent; color: var(--text); cursor: pointer; }
.cx-status-button:focus-visible { outline: var(--ring) solid var(--focus); outline-offset: 2px; }
.cx-status-button .agent-testo-32 { margin: -2px 0; }
.cx-status-button .agent-status-dot { position: absolute; right: 7px; bottom: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--signal-dot); }
.cx-status-button:not([data-state="live"]) .agent-status-dot { background: var(--text-faint); }
.cx-status-button:not([data-state="live"]) .agent-testo { color: var(--text-faint); }
.cx-status-rows { margin: 0; padding: 0; list-style: none; }
.cx-status-rows > li { display: flex; flex-direction: column; justify-content: center; box-sizing: border-box; min-height: 44px; padding: var(--sp-2) 0; border-top: 1px solid var(--line); font-family: var(--font-mono); font-size: 12px; line-height: 1.5; color: var(--text); }
.cx-status-rows > li:first-child { border-top: 0; }
.cx-status-rows a { display: flex; align-items: center; gap: var(--sp-2); color: var(--text); text-decoration: none; }
.cx-status-rows a::after, .cx-status-rows button::after { content: "\u203A" / ""; margin-left: auto; color: var(--text-muted); }
.cx-status-rows .status-meter { display: inline-block; }
.cx-status-rows .status-danger { color: var(--danger); }
.cx-status-rows .cx-status-note { margin: 0; font-family: var(--font-sans); font-size: 13px; color: var(--text-muted); }
.cx-status-rows button { display: flex; align-items: center; box-sizing: border-box; width: 100%; min-height: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.cx-status-rows button:focus-visible, .cx-status-rows a:focus-visible { outline: var(--ring) solid var(--focus); outline-offset: 2px; }
`;var sd=[od,Jc,nd,Xc,ed,Qc,td,id,Zc].join(`
`);var Km=30,Um=0,Gn=e=>e instanceof Date?e.getTime():new Date(e).getTime();function je(e){return new Intl.NumberFormat("en-US").format(e)}function ld(e){return Gr(new Date(Gn(e)).toISOString(),{utc:!0,short:!0})}function ni(e){let t=new Date(Gn(e));return[t.getHours(),t.getMinutes(),t.getSeconds()].map(r=>String(r).padStart(2,"0")).join(":")}function Gm(e,t){switch(e.state){case"live":return{text:"live",className:"status-text live"};case"paused":return{text:"paused",className:"status-text"};case"stale":return{text:`updated ${en(Gn(t)-Gn(e.updatedAt))} ago`,className:"status-text"};case"offline":return{text:`offline \xB7 retrying in ${e.retryInSeconds} s`,className:"status-text status-danger"}}}function Wm(e){if(e.popover)return e.popover;let t=`Checks for new reports every ${Km} seconds while this tab is open.`;return e.lastCheckAt===void 0?t:`${t} Last check ${ni(e.lastCheckAt)}.`}function oi(e){let t=e.limit>0&&e.used>=e.limit,r=()=>{let a=e.limit>0?Math.min(100,Math.max(0,e.used/e.limit*100)):0;return i("span",{class:"status-meter","aria-hidden":"true"},[i("span",{class:"status-meter-fill",style:`width:${Math.round(a*10)/10}%`})])},n=a=>i("span",{class:"status-text",text:a});if(t){let a=e.plan==="free"?[r()]:[];return a.push(n(`limit reached \xB7 resets ${ld(e.resetsOn)}`)),{state:"limit",nodes:a}}if(e.plan==="beta")return{state:"beta",nodes:[n(`beta \xB7 pro until ${ld(e.proUntil??e.resetsOn)}`)]};let o=e.limit<0;return e.plan==="pro"?{state:"pro",nodes:[n(o?`pro \xB7 ${je(e.used)} reports`:`pro \xB7 ${je(e.used)}/${je(e.limit)} reports`)]}:o?{state:"free",nodes:[n(`free \xB7 ${je(e.used)} reports this month`)]}:{state:"free",nodes:[n("free \xB7 "),r(),n(`${je(e.used)}/${je(e.limit)} reports this month`)]}}function Vm(e){return e.limit!==void 0&&e.limit!==null&&e.limit>1?`${je(e.count)} of ${je(e.limit)} apps`:`${je(e.count)} ${e.count===1?"app":"apps"}`}function Ym(e){let t=[];return e.forEach((r,n)=>{n>0&&t.push(document.createTextNode(" \xB7 ")),t.push(i("b",{class:"status-key",text:r.keys}),document.createTextNode(` ${r.label}`))}),t}function cd(e,t){let r=or({size:32}),n=`status-popover-${++Um}`,o=i("button",{type:"button",class:"status-segment status-heartbeat","aria-expanded":"false","aria-controls":n}),a=i("div",{class:"status-popover",id:n,hidden:!0}),s=i("div",{class:"status-heartbeat-wrap"},[o,a]),l=i("a",{class:"status-segment status-agent","data-cx-nav":""}),c=i("a",{class:"status-segment status-plan","data-cx-nav":""}),d=i("button",{type:"button",class:"status-segment status-apps","aria-haspopup":"menu"}),p=i("button",{type:"button",class:"status-segment status-keys","aria-keyshortcuts":"?"}),m=i("footer",{class:"status-bar","aria-label":"Status"},[s,l,c,d,p]),u=e.heartbeat.state,x=()=>!a.hidden,S=v=>{v.composedPath().includes(s)||f()};function f(){x()&&(a.hidden=!0,o.setAttribute("aria-expanded","false"),document.removeEventListener("pointerdown",S,!0))}function I(){a.hidden=!1,o.setAttribute("aria-expanded","true"),document.addEventListener("pointerdown",S,!0)}o.addEventListener("click",()=>x()?f():I()),s.addEventListener("keydown",v=>{v.key!=="Escape"||!x()||(v.preventDefault(),v.stopPropagation(),f(),o.focus())}),s.addEventListener("focusout",v=>{let E=v.relatedTarget;E&&s.contains(E)||f()}),d.addEventListener("click",()=>t.onOpenApps(d)),p.addEventListener("click",()=>t.onOpenKeys(p));function g(v){let E=v.now??Date.now();u=v.heartbeat.state;let w=Gm(v.heartbeat,E);if(o.setAttribute("data-state",v.heartbeat.state),o.replaceChildren(r.element,i("span",{class:w.className,text:w.text})),a.textContent=Wm(v.heartbeat),v.heartbeat.state!=="live"&&r.stop(),l.hidden=v.agent===null,v.agent?(l.setAttribute("href",v.agent.href),l.replaceChildren(v.agent.content),l.title=l.textContent??""):l.removeAttribute("title"),c.hidden=v.plan===null,v.plan){let R=oi(v.plan);c.setAttribute("href",v.plan.href),c.setAttribute("data-state",R.state),c.replaceChildren(...R.nodes)}d.replaceChildren(i("span",{class:"status-text",text:Vm(v.apps)})),p.replaceChildren(...Ym(v.keys)),p.hidden=v.keys.length===0}return g(e),{element:m,testo:r,update:g,pollStarted(){u==="live"&&r.start()},pollFinished(v){v&&u==="live"?r.pulse():r.stop()},closePopover:f,destroy(){f(),r.destroy()}}}var dd=3e4,Xm=[20,40,80],Jm=1500,Qm=dd/1e3,Zm=-1;function pd(){return{status:e=>Ze("/api/console/status",e?{project:e}:void 0),openCount:async e=>(await Ie({project:e,status:"open",perPage:"1"})).total}}function ex(e){let[t,r]=e.split("-").map(Number);return new Date(Date.UTC(t,r,1))}function tx(e,t){let r=e.access?.effectivePlan,n=e.access?.kind==="beta"?"beta":e.plan==="pro"||r==="pro"||r==="enterprise"?"pro":"free",o={plan:n,used:e.submissions,limit:Number.isFinite(e.allowance)&&e.allowance>=0?e.allowance:Zm,resetsOn:ex(e.period),href:t};return n==="beta"&&e.access?.expiresAt&&(o.proUntil=e.access.expiresAt),o}function rx(e,t){let r=e.filter(o=>!o.revokedAt);if(r.length===0)return{kind:"none"};let n=null;for(let o of r)o.lastUsedAt&&(!n||Date.parse(o.lastUsedAt)>Date.parse(n.lastUsedAt))&&(n=o);return n?tn({hasKey:!0,agent:ct(n.client,n.name)??n.name,lastUsedMs:Date.parse(n.lastUsedAt),nowMs:t}):{kind:"ready"}}function ud(e,t){switch(e.state){case"live":return"live";case"paused":return"paused";case"stale":return`updated ${en(t-new Date(e.updatedAt).getTime())} ago`;case"offline":return`offline \xB7 retrying in ${e.retryInSeconds} s`}}function nx(e){let t=`Checks for new reports every ${Qm} seconds while this tab is open.`;return e===null?t:`${t} Last check ${ni(e)}.`}function ox(e){return Gr(new Date(e).toISOString(),{utc:!0,short:!0})}var ix=e=>e.limit>0&&e.used>=e.limit;function ii(e,t,r){return{heartbeat:e.heartbeat,agent:e.agent?{content:$t(e.agent),href:t.agent}:null,plan:e.plan,apps:e.apps,keys:r}}function ax(e,t){return e.state==="offline"?`offline, retrying in ${e.retryInSeconds} s`:ud(e,t)}function sx(e){switch(e.kind){case"active":return`${e.agent} active ${e.ago} ago`;case"idle":return`${e.agent} last active ${e.ago} ago`;case"ready":return"agent key ready, not used yet";case"none":return"no agent"}}function lx(e){return ix(e)?"report limit reached":e.plan==="beta"?`beta, pro until ${ox(e.proUntil??e.resetsOn)}`:e.limit<0?`${je(e.used)} reports`:`${je(e.used)} of ${je(e.limit)} reports`}function cx(e,t){let r=[ax(e.heartbeat,t)];return e.agent&&r.push(sx(e.agent)),e.plan&&r.push(lx(e.plan)),`Status: ${r.join(", ")}`}function dx(e){return e.limit!==null&&e.limit>1?`${je(e.count)} of ${je(e.limit)} apps`:`${je(e.count)} ${e.count===1?"app":"apps"}`}function fd(){let e=or({size:32}),t=i("span",{class:"agent-status-dot","aria-hidden":"true"}),r=i("button",{type:"button",class:"cx-status-button","aria-haspopup":"dialog"});r.append(e.element,t);let n="paused";return{element:r,testo:e,update(o){n=o.heartbeat.state,r.setAttribute("aria-label",cx(o,Date.now())),r.setAttribute("data-state",n),n!=="live"&&e.stop()},pollStarted(){n==="live"&&e.start()},pollFinished(o){o&&n==="live"?e.pulse():e.stop()},destroy(){e.destroy()}}}function md(e,t,r,n){let o=e.heartbeat,a=o.state==="live"?"live":o.state==="offline"?"status-danger":"",s=[i("li",{},[i("span",{class:a,text:ud(o,n)}),i("p",{class:"cx-status-note",text:nx(e.lastCheckAt)})])];if(e.agent&&s.push(i("li",{},[i("a",{href:t.agent,"data-cx-nav":""},[$t(e.agent)])])),e.plan){let c=oi(e.plan);s.push(i("li",{},[i("a",{class:"status-plan",href:t.billing,"data-cx-nav":"","data-state":c.state},c.nodes)]))}let l=i("button",{type:"button",text:`${dx(e.apps)} \xB7 switch app`});return l.addEventListener("click",()=>r.onOpenApps()),s.push(i("li",{},[l])),i("ul",{class:"cx-status-rows"},s)}function xd(e){let t=e.now??Date.now,r=e.intervalMs??dd,n={ready:!1,heartbeat:{state:"paused"},lastCheckAt:null,agent:null,plan:null,apps:{count:e.appCount(),limit:null},openIssues:null,visit:null},o=0,a=null,s=null,l=null,c=null,d=null,p=!1,m=!1,u=null,x=()=>({...n,apps:{...n.apps},visit:n.visit&&u!==null&&u===e.projectId()?{...n.visit}:null}),S=()=>{p||e.onChange(x())};function f(){a!==null&&clearTimeout(a),s!==null&&clearInterval(s),a=null,s=null}function I(){p=!0,f(),document.removeEventListener("visibilitychange",j)}function g(){if(f(),!(p||!m||document.hidden)){if(n.heartbeat.state==="offline"){s=setInterval(()=>{let B=n.heartbeat;if(B.state==="offline"){if(B.retryInSeconds<=1){v();return}n.heartbeat={...B,retryInSeconds:B.retryInSeconds-1},S()}},1e3);return}a=setTimeout(()=>{v()},r)}}function v(){return l||(d=e.projectId(),l=E().finally(()=>{l=null}),l)}async function E(){f(),e.onPoll?.("start",!0);let B=e.projectId(),[U]=await Promise.allSettled([e.sources.status(B)]);if(p||U.status==="rejected"&&!(U.reason instanceof W)&&!document.hidden&&(await new Promise(K=>setTimeout(K,Jm)),p||(document.hidden||([U]=await Promise.allSettled([e.sources.status(B)])),p)))return;if(U.status==="rejected"&&U.reason instanceof W){I(),e.onAuthError();return}let V=t(),re=U.status==="fulfilled";if(U.status==="fulfilled"){let K=U.value;n.plan=tx(K.usage,e.hrefs().billing),n.agent=K.keys===null?null:rx(K.keys,V),n.apps.limit=K.apps.limit;let ee=e.projectId();ee?ee===B&&(n.openIssues=K.openIssues,n.visit=K.visit??null,u=B):(n.openIssues=null,n.visit=null),n.lastCheckAt=V,n.heartbeat={state:"live",lastCheckAt:V},o=0}else document.hidden||(o+=1,n.heartbeat={state:"offline",retryInSeconds:Xm[Math.min(o-1,2)],...n.lastCheckAt===null?{}:{lastCheckAt:n.lastCheckAt}});document.hidden&&(n.heartbeat=w()),n.apps.count=e.appCount(),n.ready=!0,e.onPoll?.("end",re),S(),g()}function w(){return{state:"paused",...n.lastCheckAt===null?{}:{lastCheckAt:n.lastCheckAt}}}function R(){f(),n.heartbeat=w(),n.ready=!0,S()}function j(){m&&(document.hidden?R():v())}return e.signal.addEventListener("abort",I,{once:!0}),document.addEventListener("visibilitychange",j,{signal:e.signal}),{start(){m||p||(m=!0,document.hidden?R():v())},refresh(){return p?Promise.resolve():l?e.projectId()===d?l:(c??(c=l.then(()=>(c=null,p?void 0:v()))),c):(f(),v())},snapshot:x}}var px={done:"\u2713",agent:"\u25CF",error:"\u2717"},Ot="cx-toasts",ai="--cx-toasts-h",Nt={status:"cx-toast-status",alert:"cx-toast-alert"},vd=5e3,ux=2e3,fx=80,bt=null,xr=null,yt={status:{queue:[],current:null,frame:null},alert:{queue:[],current:null,frame:null}};function mx(e){let t=e.split(/\s+/).filter(Boolean).length;return Math.max(vd,ux+t*fx)}function li(){let e=bt,t=e?.getElementById(Ot),r=e?.host;if(!t||!(r instanceof HTMLElement))return;let n=Math.ceil(t.getBoundingClientRect().height);n>0?r.style.setProperty(ai,`${n}px`):r.style.removeProperty(ai)}function hd(){for(let e of Object.values(yt)){for(let t of[...e.queue,...e.current?[e.current]:[]])t.done=!0,t.shown=!1,t.stop?.();e.frame!==null&&window.cancelAnimationFrame(e.frame),e.queue=[],e.current=null,e.frame=null}}function bd(e){(bt!==e||e.getElementById(Ot)===null)&&hd(),bt=e;let t=e.querySelector(".cx-shell"),r=(o,a)=>{let s=e.getElementById(o);if(s){t=s;return}let l=a();t?t.after(l):e.append(l),t=l};r(Ot,()=>i("div",{id:Ot})),xr?.disconnect(),xr=null;let n=e.getElementById(Ot);n&&typeof ResizeObserver<"u"&&(xr=new ResizeObserver(li),xr.observe(n)),r(Nt.status,()=>i("div",{id:Nt.status,class:"sr-only",role:"status","aria-live":"polite","aria-atomic":"true"})),r(Nt.alert,()=>i("div",{id:Nt.alert,class:"sr-only",role:"alert"}))}function yd(e){bt===e&&(hd(),xr?.disconnect(),xr=null,e.host instanceof HTMLElement&&e.host.style.removeProperty(ai),bt=null),e.getElementById(Ot)?.remove(),e.getElementById(Nt.status)?.remove(),e.getElementById(Nt.alert)?.remove()}function xx(e,t,r){t&&(e.frame!==null&&window.cancelAnimationFrame(e.frame),t.textContent="",e.frame=window.requestAnimationFrame(()=>{e.frame=null,t.isConnected&&(t.textContent=r)}))}function gx(e,t,r){t&&(e.frame!==null&&(window.cancelAnimationFrame(e.frame),e.frame=null),t.textContent===r&&(t.textContent=""))}function wd(e){return e.options.action?`${e.message} \xB7 ${e.options.action.label}`:e.message}function vx(e){let t=[];e.tone&&t.push(i("span",{class:`cx-toast-glyph cx-toast-${e.tone}`,"aria-hidden":"true",text:px[e.tone]})),t.push(i("span",{class:"cx-toast-text",text:e.message}));let r=null,n=e.options.action;if(n){let s=[i("span",{class:"cx-toast-action-label",text:n.label})];n.hint&&s.push(i("span",{class:"cx-toast-key","aria-hidden":"true",text:n.hint})),r=i("button",{class:"cx-toast-action",type:"button"},s),n.key&&r.setAttribute("aria-keyshortcuts",n.key.toUpperCase()),t.push(r)}let o=i("button",{class:"cx-toast-dismiss",type:"button","aria-label":"Dismiss",text:"\xD7"});return t.push(o),{element:i("div",{class:"toast cx-toast","data-slot":e.slot},t),dismiss:o,action:r}}function si(e){let t=yt[e];t.current||t.queue.length===0||hx(t.queue.shift())}function Ut(e){if(e.done)return;e.done=!0;let t=yt[e.slot],r=t.queue.indexOf(e);if(r>=0&&t.queue.splice(r,1),!e.shown)return;e.shown=!1,e.stop?.();let n=e.element,o=bt,a=n!==null&&o!==null&&n.contains(o.activeElement);n?.remove(),t.current===e&&(t.current=null),li(),o&&(gx(t,o.getElementById(Nt[e.slot]),wd(e)),a&&(e.returnTo?.isConnected?e.returnTo:o.getElementById("view"))?.focus()),si(e.slot)}function hx(e){let t=bt,r=t?.getElementById(Ot);if(!t||!r){e.done=!0;return}let n=yt[e.slot],{element:o,dismiss:a,action:s}=vx(e),l=e.options.persistent===!0||e.tone==="error",c=mx(e.message),d=Math.max(vd,c/2),p,m=u=>{window.clearTimeout(p),l||(p=window.setTimeout(()=>Ut(e),u))};e.stop=()=>window.clearTimeout(p),e.element=o,e.shown=!0,n.current=e,o.addEventListener("mouseenter",()=>window.clearTimeout(p)),o.addEventListener("mouseleave",()=>{o.matches(":focus-within")||m(d)}),o.addEventListener("focusin",u=>{window.clearTimeout(p);let x=u.relatedTarget;x instanceof Element&&!o.contains(x)&&(e.returnTo=x)},!0),o.addEventListener("focusout",()=>{o.matches(":hover")||m(d)}),o.addEventListener("keydown",u=>{u.key==="Escape"&&(u.preventDefault(),u.stopPropagation(),Ut(e))}),a.addEventListener("click",()=>Ut(e)),s?.addEventListener("click",()=>{let u=e.options.action.run;Ut(e),u()}),e.slot==="alert"?r.prepend(o):r.append(o),li(),m(c),xx(n,t.getElementById(Nt[e.slot]),wd(e))}function _t(e,t,r={}){let n=t==="error"?"alert":"status",o={message:e,tone:t,options:r,slot:n,element:null,shown:!1,done:!1,stop:null,returnTo:null},a={dismiss:()=>Ut(o),isVisible:()=>o.shown&&!o.done};if(!bt||!bt.getElementById(Ot))return o.done=!0,a;let s=yt[n];return n==="status"&&r.action?.key==="u"?(s.queue.unshift(o),s.current&&Ut(s.current),si(n),a):(s.queue.push(o),si(n),a)}function gd(e){for(let t of[yt.status,yt.alert]){let r=t.current?.options.action;if(r&&r.key===e)return r}return null}function bx(e){for(let t of[yt.status,yt.alert])t.current?.options.action?.key===e&&Ut(t.current)}function kd(){return{id:"toast-undo",keys:["u"],group:"everywhere",label:"undo",when:()=>gd("u")!==null,run:()=>{let e=gd("u");return e?(bx("u"),e.run(),!0):!1}}}var Ed="testosaurus.shortcuts",yx=1500,Td="mod+k",wx=new Set(["button","checkbox","color","file","image","radio","range","reset","submit"]),kx=[{group:"everywhere",caption:"everywhere"},{group:"inbox",caption:"inbox and issue"},{group:"goto",caption:"go to"}],Sx={Escape:"esc",Enter:"\u23CE",ArrowDown:"\u2193",ArrowUp:"\u2191"};function Ex(e){let t=e.composedPath()[0];if(!(t instanceof HTMLElement))return!1;if(t instanceof HTMLInputElement)return!wx.has(t.type.toLowerCase());if(t instanceof HTMLTextAreaElement||t instanceof HTMLSelectElement||t.isContentEditable)return!0;let r=t.closest("[contenteditable]");return r!==null&&r.getAttribute("contenteditable")!=="false"}function Tx(e,t){return e.flatMap(r=>r===Td?[t?"\u2318":"ctrl","K"]:[Sx[r]??r])}function Ix(e,t){let r=e.filter(n=>n.keys.length===2&&n.keys[0]===t&&n.hint).map(n=>`${n.keys[1]} ${n.hint}`);return`${t} then ${r.join(" \xB7 ")}`}function Lx(){return/Mac|iPhone|iPad|iPod/.test(navigator.platform)}function Ax(){try{return localStorage}catch{return null}}function Cx(e){try{return e?.getItem(Ed)!=="off"}catch{return!0}}function Rx(e,t){try{e?.setItem(Ed,t?"on":"off")}catch{return}}function Sd(e){return e.when===void 0||e.when()}function Wn(e,t){return e.keys.length===t.length&&e.keys.every((r,n)=>r===t[n])}function Id(e){let t=e.isApple??Lx(),r=e.storage===void 0?Ax():e.storage,n=e.sequenceTimeoutMs??yx,o=[],a=Cx(r),s=null,l,c=null,d=null,p=()=>{s=null,window.clearTimeout(l),l=void 0},m=(g,v)=>{for(let E of g)if(Sd(E)&&E.run(v))return v.preventDefault(),!0;return!1},u=g=>{if(typeof g.key!="string"||g.isComposing||g.defaultPrevented)return;let v=g.key;if((t?g.metaKey:g.ctrlKey)&&!g.altKey&&!g.shiftKey&&v.toLowerCase()==="k"){p(),m(o.filter(w=>Wn(w,[Td])),g);return}if(v==="Escape"&&!e.isLayerOpen()){p(),m(o.filter(w=>Wn(w,["Escape"])),g);return}if(g.ctrlKey||g.metaKey||g.altKey||!a||Ex(g)||e.isLayerOpen()){p();return}if(s!==null){let w=s;if(p(),m(o.filter(R=>Wn(R,[w,v])),g))return}if(o.some(w=>w.keys.length===2&&w.keys[0]===v&&Sd(w))){s=v,g.preventDefault(),window.clearTimeout(l),l=window.setTimeout(()=>{p(),e.onSequenceHint(Ix(o,v))},n);return}m(o.filter(w=>Wn(w,[v])),g)},x=()=>{window.removeEventListener("keydown",u),p(),c?.close()};e.signal.aborted?x():(window.addEventListener("keydown",u),e.signal.addEventListener("abort",x,{once:!0}));let S=g=>{a=g,g||p(),Rx(r,g),d?.setValue(g?"on":"off"),e.onSingleKeysChange?.(g)},f=(g,v)=>{let E=o.filter(R=>R.group===g&&!R.hidden);return E.length===0?null:i("table",{class:"cx-keys-table"},[i("caption",{text:v}),i("tbody",{},E.map(R=>{let j=i("th");return j.setAttribute("scope","row"),(R.caps??Tx(R.keys,t)).forEach((B,U)=>{U>0&&j.append(" "),j.append(Ce(B))}),i("tr",{},[j,i("td",{text:R.label})])}))])};return{register:g=>{let v=[...g];return o=[...o,...v],()=>{o=o.filter(E=>!v.includes(E))}},list:()=>[...o],singleKeysEnabled:()=>a,setSingleKeysEnabled:S,openSheet:g=>{if(c)return;let v=mt({label:"single-key shortcuts",options:[{value:"on",label:"on"},{value:"off",label:"off"}],value:a?"on":"off",onChange:j=>S(j==="on")});d=v;let E=kx.map(j=>f(j.group,j.caption)).filter(j=>j!==null),w=i("div",{class:"cx-keys-columns"});w.append(...E);let R=i("div",{class:"cx-keys-setting"},[i("span",{class:"cx-keys-setting-label",text:"single-key shortcuts"}),v.root]);c=It({title:"Keyboard shortcuts",size:"wide",id:"shortcut-sheet",host:e.root,...g!==void 0?{opener:g}:{},body:[R,w],footer:[i("p",{class:"cx-keys-note",text:"Shortcuts never fire while you type in a field."})],onClose:()=>{c=null,d=null}})},isSheetOpen:()=>c!==null}}var Ld=`
.cx-sheet-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--sp-6);
  background: var(--overlay);
}
.cx-sheet {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 520px;
  max-height: calc(100dvh - 48px);
  overflow: hidden;
  overscroll-behavior: contain;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--line-strong);
  border-radius: var(--r-md);
  box-shadow: var(--shadow);
  animation: cx-sheet-rise var(--dur-3) var(--ease) both;
}
.cx-sheet.cx-sheet-wide { max-width: 720px; }
@keyframes cx-sheet-rise {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
.cx-sheet-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-3);
  flex: none;
  padding: var(--sp-5) var(--sp-6) 0;
}
.cx-sheet-heading { min-width: 0; }
.cx-sheet-heading .ui-eyebrow { margin: 0 0 var(--sp-1); }
.cx-sheet-title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-h2);
  line-height: var(--lh-h2);
  font-weight: var(--fw-h2);
  letter-spacing: normal;
  color: var(--text);
  overflow-wrap: anywhere;
}
.cx-sheet-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--h-control);
  height: var(--h-control);
  margin: calc(var(--sp-1) * -1) calc(var(--sp-2) * -1) 0 0;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-sans);
  font-size: var(--fs-h2);
  line-height: 1;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease), background var(--dur-1) var(--ease);
}
.cx-sheet-close:hover { color: var(--text); background: var(--hover); }
.cx-sheet-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--sp-4) var(--sp-6) var(--sp-5);
  font-family: var(--font-sans);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  font-weight: var(--fw-body);
  color: var(--text-soft);
}
.cx-sheet-footer {
  flex: none;
  padding: var(--sp-3) var(--sp-6);
  border-top: 1px solid var(--line);
}
.cx-sheet-footer > :first-child { margin-top: 0; }
.cx-sheet-footer > :last-child { margin-bottom: 0; }
.cx-sheet-overlay[data-variant="bottom"] { align-items: flex-end; padding: 0; }
.cx-sheet.cx-sheet-bottom {
  max-width: none;
  max-height: 85dvh;
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  padding-bottom: env(safe-area-inset-bottom);
}
@media (max-width: 640px) {
  .cx-sheet-overlay { align-items: flex-end; padding: 0; }
  .cx-sheet,
  .cx-sheet.cx-sheet-wide {
    max-width: none;
    max-height: 85dvh;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
    padding-bottom: env(safe-area-inset-bottom);
  }
}
@media (pointer: coarse) {
  .cx-sheet-close { width: var(--h-touch); height: var(--h-touch); }
}
.cx-keys-setting {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
  margin: 0 0 var(--sp-5);
}
.cx-keys-setting .ui-segmented { overflow: visible; }
.cx-keys-setting-label {
  font-family: var(--font-mono);
  font-size: var(--fs-ui);
  line-height: var(--lh-ui);
  font-weight: var(--fw-ui);
  color: var(--text);
}
.cx-keys-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--sp-5) var(--sp-4);
}
@media (min-width: 900px) {
  .cx-keys-columns { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.cx-keys-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--font-mono);
  font-size: var(--fs-ui);
  line-height: var(--lh-ui);
  color: var(--text);
}
.cx-keys-table caption {
  padding: 0 0 var(--sp-2);
  text-align: left;
  font-family: var(--font-mono);
  font-size: var(--fs-eyebrow);
  line-height: var(--lh-eyebrow);
  font-weight: var(--fw-eyebrow);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--text-muted);
}
.cx-keys-table tr { height: 32px; cursor: default; }
.cx-keys-table th,
.cx-keys-table td {
  padding: 6px var(--sp-3) 6px 0;
  text-align: left;
  vertical-align: top;
  font-family: var(--font-mono);
  font-size: var(--fs-ui);
  line-height: var(--lh-ui);
  font-weight: 400;
  color: var(--text);
}
.cx-keys-table td { padding: 7px 0 6px; }
.cx-keys-table th { white-space: nowrap; }
.cx-keys-table th .ui-kbd + .ui-kbd { margin-left: 2px; }
.cx-keys-note {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  color: var(--text-muted);
}
.cx-pane {
  display: none;
  flex-direction: column;
  min-height: 0;
  background: var(--surface);
  border-left: 1px solid var(--line-strong);
  color: var(--text);
  animation: cx-pane-enter var(--dur-2) var(--ease) both;
}
@keyframes cx-pane-enter {
  from { opacity: 0; transform: translateX(8px); }
  to { opacity: 1; transform: translateX(0); }
}
@media (min-width: 1024px) {
  .cx-pane:not([hidden]) { display: flex; flex: none; width: var(--w-pane-md); }
}
@media (min-width: 1280px) {
  .cx-pane:not([hidden]) { width: var(--w-pane); }
}
.cx-pane-bar {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  flex: none;
  height: 44px;
  padding: 0 var(--sp-4);
  border-bottom: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: var(--fs-id);
  line-height: var(--lh-id);
}
.cx-pane-id {
  font-weight: var(--fw-id);
  letter-spacing: var(--ls-id);
  text-transform: uppercase;
  color: var(--text);
}
.cx-pane-pos { color: var(--text-muted); }
.cx-pane-keys {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  margin-left: auto;
  color: var(--text-muted);
}
.cx-pane-close {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  height: var(--h-control-sm);
  padding: 0 var(--sp-2);
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: var(--fs-id);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease), background var(--dur-1) var(--ease);
}
.cx-pane-close:hover { color: var(--text); background: var(--hover); }
@media (pointer: coarse) {
  .cx-pane-close { height: var(--h-touch); }
}
.cx-pane-scroll {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  overflow: auto;
  padding: var(--sp-5) var(--sp-6);
}
.cx-pane-heading {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-h2);
  line-height: var(--lh-h2);
  font-weight: var(--fw-h2);
  letter-spacing: normal;
  color: var(--text);
  overflow-wrap: anywhere;
}
.cx-pane-body[hidden] { display: none; }
.cx-pane-footer {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  flex: none;
  height: 56px;
  padding: 0 var(--sp-6);
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.cx-pane-footer:empty { display: none; }
`;var Mx="testosaurus.recent";function Cd(e){return`${Mx}:${e}`}var Rd=5;function Md(){try{return localStorage}catch{return null}}function zr(e){return typeof e=="string"}function Ad(e){return e===null||typeof e=="string"}function Px(e){if(typeof e!="object"||e===null)return null;let t=e;return t.kind==="page"&&zr(t.key)&&zr(t.label)&&zr(t.context)?{kind:"page",key:t.key,label:t.label,context:t.context}:t.kind==="issue"&&zr(t.id)&&zr(t.title)&&Ad(t.projectId??null)&&Ad(t.severity??null)?{kind:"issue",id:t.id,projectId:t.projectId??null,title:t.title,severity:t.severity??null}:null}function Pd(e,t){return e.kind==="page"&&t.kind==="page"?e.key===t.key:e.kind==="issue"&&t.kind==="issue"?e.id===t.id:!1}function ci(e,t){try{let n=(e===void 0?Md():e)?.getItem(t);if(!n)return[];let o=JSON.parse(n);if(!Array.isArray(o))return[];let a=[];for(let s of o){let l=Px(s);l&&!a.some(c=>Pd(c,l))&&a.push(l)}return a.slice(0,Rd)}catch{return[]}}function Br(e,t,r){try{let n=t===void 0?Md():t;if(!n)return;let o=ci(n,r).filter(a=>!Pd(a,e));n.setItem(r,JSON.stringify([e,...o].slice(0,Rd)))}catch{return}}var Hx='<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>',Ox=200,Vn=2,gr=5,Nx=4,di="recent:page:",_x=8,pi=16,Dx=640,$x=640,ui="\u23CE",zx=1e4,Bx='[aria-modal="true"]:not(#sidebar)',Fx='[aria-modal="true"]:not(#sidebar):not(#search-palette)',jx=["critical","high","medium","low"],Yn={query:"",status:"idle",items:[],total:0};function qx(){return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches??!1}function Kx(e,t){if("selector"in t){let o=e.querySelector(t.selector);return o&&!o.closest("[hidden]")?o:null}let r=typeof t.heading=="string"?[t.heading]:t.heading,n=Array.from(e.querySelectorAll("h2, h3"));for(let o of r){let a=n.find(s=>s.textContent===o&&!s.closest("[hidden]"));if(a)return a}return null}function Ux(e){(e.closest(".section-card, .panel")??e).scrollIntoView?.({block:"start",behavior:qx()?"auto":"smooth"}),e.matches("input, select, textarea, button, a[href]")||e.setAttribute("tabindex","-1"),e.focus({preventScroll:!0})}var Xn=null;function Nd(e){Xn?.();let t=ie.getElementById("view");if(!e||!t)return;let r=ie.activeElement,n=()=>{if(ie.querySelector(Bx))return!0;let c=ie.activeElement;return c!==null&&c!==r&&c!==t&&c.isConnected},o=()=>{if(n())return!0;let c=Kx(t,e);return c?(Ux(c),!0):!1};if(o())return;let a=new MutationObserver(()=>{o()&&l()}),s=setTimeout(()=>l(),zx);function l(){a.disconnect(),clearTimeout(s),Xn===l&&(Xn=null)}Xn=l,a.observe(t,{childList:!0,subtree:!0})}function Gx(){return/Mac|iPhone|iPad|iPod/.test(navigator.platform)}function Hd(e){return e!==null&&jx.includes(e)?e:null}function _d(){let e=Gx();return i("button",{id:"global-search",type:"button",class:"cx-search-trigger",title:e?"\u2318 K":"ctrl K","aria-haspopup":"dialog","aria-keyshortcuts":e?"Meta+K":"Control+K"},[i("span",{class:"cx-search-prompt","aria-hidden":"true",text:"\u203A"}),i("span",{class:"cx-search-text",text:"search issues or run a command"}),i("span",{class:"cx-search-keys","aria-hidden":"true"},e?[Ce("\u2318"),Ce("K")]:[Ce("ctrl"),Ce("K")]),i("span",{class:"cx-search-icon",innerHTML:Hx})])}function Dd(e){return e.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)}function Wx(e,t,r,n){return t.startsWith(e)?8:Dd(t).some(o=>o.startsWith(e))?6:t.includes(e)?4:n.some(o=>o.toLowerCase().startsWith(e))?3:r.includes(e)?1:0}function Od(e,t){let r=Dd(t);if(r.length===0)return[];let n=[];return e.forEach((o,a)=>{let s=o.label.toLowerCase(),l=(o.context??"").toLowerCase(),c=0;for(let d of r){let p=Wx(d,s,l,o.keywords);if(p===0)return;c+=p}n.push({target:o,score:c,order:a})}),n.sort((o,a)=>a.score-o.score||o.order-a.order).map(o=>o.target)}function $d(e){let t=null,r,n,o,a,s,l=null,c=Yn,d=[],p=[],m=0,u=!1,x=null,S;function f(h="cancel"){if(!t)return;x?.abort(),clearTimeout(S),window.removeEventListener("resize",I),t.remove(),t=null,c=Yn;let M=l;l=null,M?.isConnected?M.focus():h==="activate"&&ie.getElementById("view")?.focus()}function I(){if(!t)return;let h=l?.isConnected?l.getBoundingClientRect():null,M=window.innerWidth;if(!h||h.width<=0||M<=$x){r.style.removeProperty("top"),r.style.removeProperty("left"),r.removeAttribute("data-anchored");return}let k=Math.min(Dx,M-2*pi),L=h.left+h.width/2-k/2,X=Math.max(pi,Math.min(L,M-pi-k));r.style.top=`${h.bottom+_x}px`,r.style.left=`${X}px`,r.setAttribute("data-anchored","")}function g(h){return{key:`go:${h.id}`,primary:h.label,primaryClass:"cx-palette-label",secondary:h.context,hint:ui,hintOnActive:!0,severity:null,counted:!0,run:()=>{Br({kind:"page",key:h.id,label:h.label,context:h.context},void 0,e.recentKey),h.run()}}}function v(h){return{key:`action:${h.id}`,primary:h.label,primaryClass:"cx-palette-label",secondary:null,hint:h.hint??"",hintOnActive:!1,severity:null,counted:!0,run:h.run}}function E(h){return _e().find(M=>M.id===h)?.name??""}function w(h,M,k,L){Br({kind:"issue",id:h,projectId:M,title:k,severity:L},void 0,e.recentKey),e.openIssue(h,M)}function R(h,M){let k=_e().filter(L=>L.name===h.project);if(k.length===1||!h.issue_id){w(h.id,k.length===1?k[0].id:null,M,h.severity);return}at(h.issue_id).then(L=>w(h.id,L.issue.projectId,M,h.severity),L=>{L instanceof W?e.onAuthError():w(h.id,null,M,h.severity)})}function j(h){let M=h.title??(h.raw_preview||"Feedback awaiting analysis");return{key:`issue:${h.id}`,primary:M,primaryClass:"cx-palette-title",secondary:null,hint:h.project,hintOnActive:!1,severity:Hd(h.severity),counted:!0,run:()=>R(h,M)}}function B(h){let M=[];for(let k of ci(void 0,e.recentKey))if(k.kind==="page"){let L=h.find(X=>X.id===k.key);L&&M.push({...g(L),key:`${di}${k.key}`})}else(k.projectId===null||_e().some(L=>L.id===k.projectId))&&M.push({key:`recent:issue:${k.id}`,primary:k.title,primaryClass:"cx-palette-title",secondary:null,hint:E(k.projectId),hintOnActive:!1,severity:Hd(k.severity),counted:!0,run:()=>w(k.id,k.projectId,k.title,k.severity)});return M.slice(0,gr)}function U(h,M,k){let L=[];for(let X of e.suggestedIds()){if(L.length===Nx)break;let le=h.find(xe=>xe.id===X);if(le){k.has(le.id)||L.push(g(le));continue}let ge=M.find(xe=>xe.id===X);ge&&L.push(v(ge))}return L}function V(h,M,k,L){return{key:h,primary:M,primaryClass:"cx-palette-label",secondary:null,hint:ui,hintOnActive:L,severity:null,counted:L,run:()=>e.searchAllText(k)}}function re(h){let M={key:"issues",heading:"issues",label:"issues"};if(h.length<Vn)return null;if(c.query!==h||c.status==="idle"||c.status==="loading")return{...M,note:{kind:"loading",text:"searching\u2026"},rows:[]};if(c.status==="error")return{...M,note:{kind:"error",text:"Couldn't search reports. Try again in a moment."},rows:[]};if(c.items.length===0)return null;let k=c.items.slice(0,gr).map(j);return c.total>gr&&k.push(V("issues:all",`show all ${c.total} matches in the inbox`,h,!0)),{...M,note:null,rows:k}}function K(h){return h.length<Vn||c.query===h&&(c.status==="ready"||c.status==="error")}function ee(h){let M=e.goTargets(),k=e.actions(),L=[],X=(xe,C,_)=>{_.length&&L.push({key:xe,heading:C,label:C,note:null,rows:_})};if(!h){let xe=B(M),C=new Set(xe.filter(_=>_.key.startsWith(di)).map(_=>_.key.slice(di.length)));return X("recent","recent",xe),X("suggested","suggested",U(M,k,C)),{groups:L,empty:!1}}let le=re(h);le&&L.push(le),X("go-to","go to",Od(M,h).slice(0,gr).map(g)),X("actions","actions",Od(k,h).slice(0,gr).map(v));let ge=!L.some(xe=>xe.rows.length>0)&&K(h);return{groups:L,empty:ge}}function oe(h,M){let k=[];h.severity&&k.push(dt(h.severity)),k.push(i("span",{class:h.primaryClass,text:h.primary})),h.secondary&&k.push(i("span",{class:"cx-palette-context",text:h.secondary})),k.push(i("span",{class:h.hint===ui?"cx-palette-hint cx-palette-enter":"cx-palette-hint",text:h.hintOnActive?"":h.hint}));let L=i("div",{id:`search-option-${M}`,class:"cx-palette-option",role:"option","aria-selected":"false"},k);return L.addEventListener("mousemove",()=>{m!==M&&(u=!0,se(M,!1))}),L.addEventListener("click",X=>{X.stopPropagation(),be(M)}),L}function A(h,M){let k=`search-heading-${h.key}`,L=[];if(h.heading&&L.push(i("div",{id:k,class:"cx-palette-eyebrow","aria-hidden":"true",text:h.heading})),h.note&&L.push(i("p",{class:`cx-palette-note ${h.note.kind}`,text:h.note.text})),h.rows.length){let X=h.rows.map((le,ge)=>{let xe=oe(le,M+ge);return p.push(xe),xe});L.push(i("div",{role:"group",...h.heading?{"aria-labelledby":k}:{"aria-label":h.label}},X))}return i("div",{class:"cx-palette-group",role:"presentation"},L)}function q(){return d.filter(h=>h.counted).length}function T(h){if(h)return"searching\u2026";let M=q();return M===1?"1 match":`${M} matches`}function H(h){let M=n.value.trim(),k=h&&u?d[m]?.key:void 0,{groups:L,empty:X}=ee(M);X&&L.push({key:"fallback",heading:null,label:"Search all report text",note:null,rows:[V("fallback:all",`\u203A search all report text for \u201C${M}\u201D`,M,!1)]}),d=L.flatMap(C=>C.rows),p=[];let le=0,ge=L.map(C=>{let _=A(C,le);return le+=C.rows.length,_});X&&ge.splice(ge.length-1,0,i("p",{class:"cx-palette-empty",text:`No issues, pages or actions match \u201C${M}\u201D.`})),o.replaceChildren(...ge);let xe=k?d.findIndex(C=>C.key===k):-1;xe<0&&(u=!1),n.setAttribute("aria-expanded",String(d.length>0)),a.textContent=T(M.length>=Vn&&c.status==="loading"&&c.query===M),se(xe>=0?xe:0,xe>=0)}function $(){let h=p[m];if(!h){n.removeAttribute("aria-activedescendant"),o.removeAttribute("aria-activedescendant");return}n.setAttribute("aria-activedescendant",h.id),ie.activeElement===o?o.setAttribute("aria-activedescendant",h.id):o.removeAttribute("aria-activedescendant")}function se(h,M){m=h,p.forEach((k,L)=>{let X=L===h;k.setAttribute("aria-selected",String(X)),k.classList.toggle("is-active",X);let le=k.querySelector(".cx-palette-hint");le&&d[L]?.hintOnActive&&(le.textContent=X?d[L].hint:"")}),$(),M&&p[h]?.scrollIntoView?.({block:"nearest"})}function pe(h){d.length!==0&&(u=!0,se((m+h+d.length)%d.length,!0))}function ue(h){d.length!==0&&(u=!0,se(h,!0))}function be(h){let M=d[h];M&&(f("activate"),M.run())}async function J(h){let M=new AbortController;x=M;try{let k=await Ie({q:h,perPage:String(gr)},M.signal);if(M.signal.aborted)return;c={query:h,status:"ready",items:k.items,total:k.total}}catch(k){if(M.signal.aborted)return;if(k instanceof W){f(),e.onAuthError();return}c={query:h,status:"error",items:[],total:0}}H(!0)}function he(){let h=n.value.trim(),M=h!==c.query;M&&(x?.abort(),clearTimeout(S),h.length>=Vn?(c={query:h,status:"loading",items:[],total:0},S=setTimeout(()=>{J(h)},Ox)):c=Yn),H(!M)}function N(h){h.isComposing||(h.key==="ArrowDown"?(h.preventDefault(),pe(1)):h.key==="ArrowUp"?(h.preventDefault(),pe(-1)):h.key==="Enter"&&(h.preventDefault(),be(m)))}function G(h){h.key==="ArrowDown"?(h.preventDefault(),pe(1)):h.key==="ArrowUp"?(h.preventDefault(),pe(-1)):h.key==="Home"?(h.preventDefault(),ue(0)):h.key==="End"?(h.preventDefault(),ue(d.length-1)):h.key==="Enter"&&(h.preventDefault(),be(m))}function te(h){let M=[n,o,s],k=M.findIndex(X=>X===ie.activeElement),L=k<0?0:(k+(h.shiftKey?-1:1)+M.length)%M.length;h.preventDefault(),M[L].focus()}function D(){return t===null&&ie.querySelector(Fx)===null}function ae(h){if(!D())return!1;l=h??(ie.activeElement instanceof HTMLElement?ie.activeElement:null),c=Yn,d=[],m=0,u=!1,n=i("input",{id:"search-palette-input",class:"cx-palette-input",type:"text",role:"combobox",autocomplete:"off",spellcheck:!1,placeholder:"search issues, pages and actions","aria-label":"search issues, pages and actions","aria-autocomplete":"list","aria-expanded":"true","aria-controls":"search-palette-list"}),o=i("div",{id:"search-palette-list",class:"cx-palette-list",role:"listbox","aria-label":"Results"}),o.setAttribute("tabindex","0"),a=i("div",{class:"sr-only",role:"status","aria-live":"polite"}),s=i("button",{type:"button",class:"cx-palette-close","aria-label":"Close search"},[Ce("esc"),i("span",{class:"cx-palette-close-touch","aria-hidden":"true",text:"\xD7"})]),r=i("div",{class:"cx-palette-panel"},[i("div",{class:"cx-palette-header"},[i("span",{class:"cx-palette-prompt","aria-hidden":"true",text:"\u203A"}),n,s]),o,a]);let M=i("div",{id:"search-palette",class:"cx-palette",role:"dialog","aria-modal":"true","aria-label":"Search and commands"},[r]);return t=M,M.addEventListener("click",k=>{k.target===M&&f()}),M.addEventListener("keydown",k=>{k.key==="Tab"?te(k):k.key==="Escape"&&(k.preventDefault(),k.stopPropagation(),f())}),s.addEventListener("click",()=>f()),o.addEventListener("mousedown",k=>k.preventDefault()),o.addEventListener("keydown",G),o.addEventListener("focus",$),o.addEventListener("blur",$),n.addEventListener("input",he),n.addEventListener("keydown",N),window.addEventListener("resize",I),Ur(ie),ie.append(M),I(),H(!1),n.focus(),!0}return{open:ae,canOpen:D,close:()=>f(),isOpen:()=>t!==null}}var Vx="testosaurus.activeProject",Yx=1e4,Xx='.spinner, .skel, [aria-busy="true"]',Jx=["q","status","category","severity","processing","url","from","to","display","sort","order","page","perPage","fix"],Fr=null;function Qx(){return Fr||(Fr=new CSSStyleSheet,Fr.replaceSync([sd,Yc,Ld,ad,rd,ns].join(`
`))),Fr}function zd(){let e=Qx();ie.adoptedStyleSheets=[...ie.adoptedStyleSheets.filter(t=>t!==e),e]}function Zx(){let e=Fr;e&&(ie.adoptedStyleSheets=ie.adoptedStyleSheets.filter(t=>t!==e))}function Jn(e){let t=new URL(e).searchParams;return t.delete("id"),Array.from(t.entries()).map(([r,n])=>`${r}=${n}`).sort().join("&")}function eg(e){return typeof e=="object"&&e!==null&&typeof e.then=="function"}function Gt(e,t){try{return e()}catch(r){return console.error(r),t}}async function l1(e){let t=new AbortController,{signal:r}=t,n=document.title,o=!1,a=window.location.href,s=Oe(a),l=null,c=null,d=null,p=null,m=!1,u=new Set,x=null,S=null,f=null,I=()=>{c?.(),c=null},g=()=>{let B=d,U=p;d=null,p=null;try{B?.destroy?.()}catch(V){console.error(V)}finally{U?.abort()}},v=[],E=!1,w=()=>{if(!E){E=!0,g(),t.abort(),I(),f?.close(),S?.destroy();for(let B of v)B();yd(ie)}},R=()=>{ro(),w(),ie.querySelectorAll(".cx-sheet-overlay").forEach(B=>B.remove()),so(null),co(null),oo(null),Zx(),ie.host.removeAttribute("data-ui"),ie.host.removeAttribute("data-motion"),document.title=n};if(e.signal.addEventListener("abort",R,{once:!0}),e.signal.aborted){R();return}let j=()=>{w(),ie.replaceChildren(),ie.append(Fa(e.restart)),ao()};try{let B=Cd(e.session.id),U=()=>e.access()?.workspaceRole==="member",V=()=>_e().find(b=>b.id===Ne())?.name??null,re=()=>({agent:qe({page:"settings",section:"agent"},window.location.href),billing:qe({page:"settings",section:"billing"},window.location.href)}),K=pd(),ee=fd();v.push(()=>ee.destroy());let oe=_d(),A=ba({email:e.session.email,search:oe,statusButton:ee.element}),q=i("div",{class:"cx-frame"}),T=i("main",{id:"view",class:"cx-main"},[q]);T.setAttribute("tabindex","-1");let H=i("div",{class:"cx-status-slot"}),$=i("div",{class:"cx-shell"},[A.skip,A.header,T,H,A.tabbar]);v.push(()=>$.remove());let se=()=>{for(let b of Array.from(ie.querySelectorAll(".cx-sheet-overlay")))b.querySelector(".cx-sheet-close")?.click()},pe=()=>{a=window.location.href,s=Oe(a)},ue=()=>{let b={keys:ha()?"\u2318 K":"ctrl K",label:"search"};return it.singleKeysEnabled()?[b,{keys:"g i",label:"inbox"},{keys:"?",label:"all keys"}]:[b]},be=()=>Gt(()=>d?.keyHints?.()??null,null)??ue(),J=b=>{if(r.aborted)return;let O=fe.snapshot(),P={location:b,href:window.location.href,appName:V(),openCount:O.openIssues},z=ot();A.update(P),l?.update({location:b,href:P.href,appName:P.appName,narrow:z});let Q=Gt(()=>d?.titleLeaf?.()??null,null);document.title=typeof Q=="string"?`${Q} \xB7 Testosaurus`:sa(b,P.appName,{narrow:z}),S?.update(ii(O,re(),be()))},he=()=>{Y.close(),ne.close(),S?.closePopover()},N=(b,O)=>{I();let P=()=>{if(ie.querySelector('[aria-modal="true"]'))return!0;let ce=ie.activeElement;return ce!==null&&ce!==O&&ce!==T},z=()=>b.getAttribute("aria-busy")!=="true"&&b.querySelector(Xx)===null,Q=()=>{if(P())return!0;let ce=b.querySelector("h1")??b.querySelector("h2");return!ce||!z()?!1:(ce.hasAttribute("tabindex")||ce.setAttribute("tabindex","-1"),ce.focus(),!0)};if(Q())return;let Ae=new MutationObserver(()=>{Q()&&me()}),Te=window.setTimeout(()=>me(),Yx);function me(){Ae.disconnect(),window.clearTimeout(Te),c===me&&(c=null)}c=me,Ae.observe(T,{childList:!0,subtree:!0,attributes:!0,attributeFilter:["aria-busy"]})},G=()=>{let b=V(),O=ta.map(z=>({id:`go:${z.page}`,label:z.label,context:z.page==="settings"?"settings":b??"",keywords:z.keywords,run:()=>_(z.page==="settings"?{page:"settings",section:null}:{page:z.page})}));for(let z of Vr)O.push({id:`go:settings:${z.section}`,label:z.label,context:ti(z.group,b),keywords:z.keywords,run:()=>_({page:"settings",section:z.section})});let P=e.access();return P?.operator===!0&&O.push({id:"go:beta",label:"operator: beta invitations",context:"operator",keywords:["beta","invitations","invites","operator","access"],run:()=>_({page:"beta"})}),P?.referralsEnabled===!0&&O.push({id:"go:referrals",label:"invite friends",context:"account",keywords:["invite","friends","referral","referrals","share"],run:()=>_({page:"referrals"})}),O},te=(b,O)=>{let P=null;if(b.page==="settings"){let Q=Jr(b,{narrow:O});P=Q?`go:settings:${Q}`:"go:settings"}else aa(b)&&(P=`go:${b.page}`);let z=P?G().find(Q=>Q.id===P):void 0;z&&Br({kind:"page",key:z.id,label:z.label,context:z.context},void 0,B)},D=(b,O)=>{let P=_e().find(z=>z.id===b);P&&(P.name=O),J(s)},ae=()=>{let b=Oe(window.location.href).project;if(!b)try{b=localStorage.getItem(Vx)}catch{b=null}b&&er(b),er(no(_e()))},h=Da({widget:()=>e.access()?.feedbackWidget,email:()=>e.session.email,signal:r,onFailure:()=>{_t("could not open the report form, try again","error");let b=ie.activeElement;(!b||b.closest("[hidden]"))&&ie.getElementById("account-trigger")?.focus()}}),M=async()=>{let b=()=>r.aborted||!e.isLive();if(await e.reloadAccess(),h.retire(),!b()){try{let O=await st();if(b())return;qr(O.items)}catch(O){if(b())return;if(O instanceof W){e.onAuthError();return}}Gi(),ae(),_({page:"inbox"}),fe.refresh()}},k=(b,O,P)=>{let z=e.onAuthError,Q=async()=>{switch(b){case"invite":{let me=i("div"),ce=i("h1",{class:"sr-only",text:"Join workspace"});ce.setAttribute("tabindex","-1"),O.append(ce,me);let{mountInvite:Ge}=await $e(ze.invite);if(!P())return;Ge({content:me,isCurrent:P,sessionEmail:e.session.email,onAuthError:z,onJoined:()=>{M()}});return}case"beta":{O.classList.add("cxy-operator");let{mountBeta:me}=await $e(ze.beta);P()&&me(O,P,z);return}case"referrals":{let{mountReferrals:me}=await $e(ze.referrals);P()&&me(O,P,z)}}},Ae=ar("settings"),Te=window.setTimeout(()=>{P()&&O.append(Ae)},ir);Q().finally(()=>{window.clearTimeout(Te),Ae.remove()}).catch(me=>{if(!P())return;let ce=me instanceof jt;ce||console.error(me);let Ge=()=>et(()=>C(Oe(window.location.href),{initial:!0}));O.replaceChildren(ce?yr():nt({failureText:"Couldn't load this page."},Ge).element)})},L=(b,O)=>{let P=ia(b,{narrow:O});return P?Wc[P]??null:null},X=(b,O)=>{let P=d;return!P?.syncItem||Jn(b)!==Jn(a)||Oe(b).id===s.id?!1:(O?window.history.replaceState(window.history.state,"",b):b!==window.location.href&&window.history.pushState({},"",b),pe(),Gt(()=>P.syncItem?.(s.id),void 0),J(s),!0)},le=(b,O)=>{let P=new URL(window.location.href);for(let[z,Q]of Object.entries(b))Q===null?P.searchParams.delete(z):P.searchParams.set(z,Q);O==="push"?window.history.pushState({},"",P.toString()):window.history.replaceState(window.history.state,"",P.toString()),pe(),J(s)},ge=(b,O)=>{let P=()=>!b.signal.aborted;return{screen:O.screen,frame:q,location:O.location,projectId:Ne(),appName:V(),narrow:O.narrow,signal:b.signal,isCurrent:O.isCurrent,session:e.session,access:e.access,isMember:U,isOperator:()=>e.access()?.operator===!0,onAuthError:e.onAuthError,go:(z,Q)=>{P()&&_(z,{replace:Q?.replace})},goHref:(z,Q)=>{P()&&Z(z,Q)},href:z=>qe({...z,project:z.project!==void 0?z.project:Ne()},window.location.href),inboxHref:(z,Q)=>ra(window.location.href,z,Q!==void 0?Q:Ne()),setParams:(z,Q)=>{P()&&le(z,Q)},keys:{register:z=>{if(!P())return()=>{};let Q=it.register(z),Ae=()=>{b.signal.removeEventListener("abort",Ae),Q()};return b.signal.addEventListener("abort",Ae,{once:!0}),Ae},singleKeysEnabled:()=>it.singleKeysEnabled(),openSheet:z=>it.openSheet(z)},status:{snapshot:()=>fe.snapshot(),subscribe:z=>{if(!P())return()=>{};u.add(z);let Q=()=>{b.signal.removeEventListener("abort",Q),u.delete(z)};return b.signal.addEventListener("abort",Q,{once:!0}),Q},refresh:()=>fe.refresh()},toast:_t,setImmersive:z=>{P()&&$.toggleAttribute("data-immersive",z)},chromeChanged:()=>{P()&&J(s)},openCreateApp:ve,appRenamed:D,appsChanged:de}},xe=(b,O)=>{let P=new AbortController,z=()=>P.abort();r.addEventListener("abort",z,{once:!0}),P.signal.addEventListener("abort",()=>r.removeEventListener("abort",z),{once:!0}),p=P;let Q=(Te,me)=>{if(P.signal.aborted||!O.isCurrent()){try{Te?.destroy?.()}catch(ce){console.error(ce)}return}d=Te??null,me&&J(O.location)},Ae=Te=>{let me=Te instanceof jt;if(me||console.error(Te),P.abort(),p!==P)return;p=null,d=null;let ce=()=>et(()=>C(Oe(window.location.href),{initial:!0}));O.screen.replaceChildren(me?yr():nt({failureText:"Couldn't load this page."},ce).element)};try{let Te=b.mount(ge(P,O));eg(Te)?Te.then(me=>Q(me,!0),Ae):Q(Te,!1)}catch(Te){Ae(Te)}},C=(b,O)=>{if(r.aborted)return;I(),g(),$.removeAttribute("data-immersive"),$.toggleAttribute("data-takeover",b.page==="setup");let P=ot(),z=L(b,P);if(z&&b.page!=="inbox"&&b.id){let Vt=qe({page:"inbox",project:b.project,id:b.id},window.location.href);window.history.replaceState(window.history.state,"",Vt),C(Oe(Vt),O);return}m=z!==null,O.initial?Y.close():(he(),se());let Q=ie.activeElement;oo(null),er(b.project),Ne()!==x&&(x=Ne(),fe.refresh());let Ae=ro(),Te=()=>Ae===vr(),me=oa(b,{narrow:P}),ce=i("div",{class:"cx-screen"}),Ge;if(l=null,me.placeholder==="settings-root")l=ri(),Ge=i("div",{class:"cx-frame cx-settings is-root"},[pt({title:"settings"}),l.element]);else if(b.page==="settings"){l=ri();let Vt=i("div",{class:"cx-settings-body"});if(P&&b.section!==null){let Bd=i("a",{class:"cx-back","data-cx-nav":"",href:qe({page:"settings",section:null},window.location.href),text:"\u2190 settings"});Vt.append(Bd)}Vt.append(ce),Ge=i("div",{class:"cx-frame cx-settings"},[l.element,Vt])}else b.page==="inbox"?Ge=i("div",{class:"cx-frame cx-workspace"},[ce]):b.page==="setup"?Ge=i("div",{class:"cx-frame cx-takeover"},[ce]):Ge=i("div",{class:"cx-frame"},[ce]);if(q.replaceWith(Ge),q=Ge,z?.needsProject&&!b.project&&!b.id?ce.append($a({member:U(),ownerEmail:e.access()?.ownerEmail,setupHref:qe({page:"setup",project:null},window.location.href)})):z?xe(z,{screen:ce,location:b,narrow:P,isCurrent:Te}):me.placeholder==="not-found"?ce.append(za(b.rawView,qe({page:"inbox"},window.location.href))):me.view&&k(me.view,ce,Te),z&&!Te())return;J(b),l&&Vc(l.element);let fi=O.reveal??null;fi?Nd(fi):!O.initial&&!b.id&&N(me.placeholder==="settings-root"?q:ce,Q),te(b,P),pe()},_=(b,O={})=>{!o||r.aborted||et(()=>{let P=qe({...b,project:b.project!==void 0?b.project:Ne()},window.location.href);X(P,O.replace===!0)||(O.replace?window.history.replaceState(window.history.state,"",P):P!==window.location.href&&window.history.pushState({},"",P),C(Oe(window.location.href),{reveal:O.reveal}))})},Z=(b,O={})=>{if(!o||r.aborted)return;let P=new URL(b,window.location.href);if(P.origin!==window.location.origin||P.pathname!==window.location.pathname)return;let z=Oe(P.toString());z.page!=="not-found"&&et(()=>{let Q=Xr(po(P.toString()),z.project??Ne());X(Q,O.replace===!0)||(O.replace?window.history.replaceState(window.history.state,"",Q):Q!==window.location.href&&window.history.pushState({},"",Q),C(Oe(window.location.href),{}))})},de=async()=>{let b=()=>r.aborted||!e.isLive();try{let P=await st();if(b())return;qr(P.items)}catch(P){if(b())return;P instanceof W&&e.onAuthError();return}ae(),fe.refresh(),s.project!==null&&!_e().some(P=>P.id===s.project)?_({page:"inbox",project:Ne()},{replace:!0}):et(()=>C(Oe(window.location.href),{initial:!0}))},Se=b=>{!o||r.aborted||et(()=>{let O=na(b,window.location.href);O!==window.location.href&&window.history.pushState({},"",O),C(Oe(window.location.href),{})})},ye=b=>{b!==Ne()&&et(()=>{er(b);let O=Oe(window.location.href),P=O.page==="not-found"?"inbox":O.page,z=new URL(qe({page:P,section:O.section,project:b,id:null},window.location.href));for(let Q of Jx)z.searchParams.delete(Q);window.history.pushState({},"",z.toString()),C(Oe(window.location.href),{})})},ve=b=>{he(),et(()=>{let O=Be({id:"new-app-name",label:"app name",hint:"One app for each website or product.",autocomplete:"off"}),P=null;lt({eyebrow:"new app",title:"Create an app",size:"form",body:[O.root],labels:{close:"Close",cancel:"cancel",confirm:"create app",actionFailed:"Could not create this app. Try again."},opener:b??A.switcherButton,onConfirm:async()=>{let z=O.value().trim();if(!z)throw new Error("Enter an app name.");let Q;try{Q=await Li(z)}catch(Ae){if(r.aborted||!e.isLive())return;if(Ae instanceof W){e.onAuthError();return}throw Ae}r.aborted||!e.isLive()||(qi({id:Q.id,name:Q.name,created_at:new Date().toISOString(),domains:void 0,turnstile_sitekey:void 0,turnstile_source:null,notify_new:!0,notify_high_severity:!0,notify_failed_distill:!0}),er(Q.id),P=Q)},onClose:z=>{z!=="confirm"||!P||(fe.refresh(),_({page:"settings",section:"install",project:P.id}))}})})},Ee=()=>{et(()=>{he(),gi().then(()=>{r.aborted||!e.isLive()||(window.history.replaceState(null,"",`/dashboard/?${Qi}=1`),e.restart())},()=>{r.aborted||!e.isLive()||_t("could not log out, try again","error")})})},Ue=()=>$.hasAttribute("data-takeover")?T:ot()?A.mobileSearch:oe,Ye=b=>!f||!f.canOpen()?!1:(he(),f.open(b??Ue())),jr=()=>{let b=()=>{_t("copied the agent connect line","done")},O=()=>{_t("Couldn't copy. Open settings, agent access, to copy it.","error")};try{navigator.clipboard.writeText(kr(window.location.origin)).then(b,O)}catch{O()}},Me=()=>{let b=ie.host.getAttribute("data-theme")==="dark";Kr(ie.host,b?"light":"dark")},Qn=()=>{let b=[];return U()||(b.push({id:"copy-connect",label:"copy agent connect line",keywords:["copy","agent","connect","claude","codex","line","prompt"],run:jr}),b.push({id:"new-app",label:"new app",keywords:["new","create","add","app","project"],run:()=>ve(Ue())})),d?.exportList&&b.push({id:"export-reports",label:"export reports",keywords:["export","download","reports","ndjson"],hint:"E",run:()=>Gt(()=>d?.exportList?.(),void 0)}),b.push({id:"switch-theme",label:"switch theme",keywords:["theme","dark","light","appearance","mode"],run:Me},{id:"log-out",label:"log out",keywords:["log","logout","sign","out"],run:Ee},{id:"keyboard-shortcuts",label:"keyboard shortcuts",keywords:["keyboard","shortcuts","keys","hotkeys","help"],hint:"?",run:()=>it.openSheet(Ue())}),h.available()&&b.push({id:"report-problem",label:"report a problem",keywords:["report","problem","bug","feedback","widget"],run:()=>{h.open()}}),b},it=Id({root:ie,signal:r,isLayerOpen:()=>ie.querySelector('[aria-modal="true"]')!==null||ie.querySelector("[data-cx-layer]")!==null||Y.isOpen()||ne.isOpen()||ie.querySelector(".status-popover:not([hidden])")!==null,onSequenceHint:b=>_t(b),onSingleKeysChange:()=>J(s)}),Dt=b=>()=>(_(b),!0),y=[{id:"palette",keys:["mod+k"],group:"everywhere",label:"open the command palette",run:()=>f?.isOpen()?(f.close(),!0):Ye()},{id:"slash",keys:["/"],group:"everywhere",label:"filter the inbox, or open the palette",run:()=>Gt(()=>d?.focusFilter?.()??!1,!1)?!0:Ye()},{id:"help",keys:["?"],group:"everywhere",label:"show keyboard shortcuts",run:()=>(it.openSheet(ie.activeElement instanceof HTMLElement?ie.activeElement:null),!0)},{id:"escape",keys:["Escape"],group:"everywhere",label:"close the topmost layer",run:()=>Gt(()=>d?.onEscape?.()??!1,!1)},kd(),{id:"go-inbox",keys:["g","i"],group:"goto",label:"go to inbox",hint:"inbox",run:Dt({page:"inbox"})},{id:"go-insights",keys:["g","n"],group:"goto",label:"go to insights",hint:"insights",run:Dt({page:"insights"})},{id:"go-overview",keys:["g","o"],group:"goto",label:"go to overview",hint:"overview",run:Dt({page:"overview"})},{id:"go-settings",keys:["g","s"],group:"goto",label:"go to settings",hint:"settings",run:Dt({page:"settings",section:null})},{id:"go-agent",keys:["g","a"],group:"goto",label:"go to agent access",run:Dt({page:"settings",section:"agent"})},{id:"go-billing",keys:["g","b"],group:"goto",label:"go to billing & usage",run:Dt({page:"settings",section:"billing"})}];it.register(y);let Y=Ha({root:ie,signal:r,button:A.switcherButton,menu:A.switcherMenu,wrap:A.switcher,apps:()=>_e(),activeId:Ne,isMember:U,appLimit:()=>fe.snapshot().apps.limit,openCount:b=>K.openCount(b),plansHref:()=>qe({page:"settings",section:"billing"},window.location.href),beforeOpen:()=>{ne.close(),S?.closePopover()},onSwitch:ye,onCreate:()=>ve(),onManage:()=>_({page:"settings",section:"general"})}),ne=Oa({root:ie,signal:r,trigger:A.accountTrigger,popover:A.accountMenu,wrap:A.account,email:e.session.email,isOperator:()=>e.access()?.operator===!0,referralsEnabled:()=>e.access()?.referralsEnabled===!0,securityHref:()=>qe({page:"settings",section:"security"},window.location.href),beforeOpen:()=>{Y.close(),S?.closePopover()},onShortcuts:()=>it.openSheet(A.accountTrigger),onBeta:()=>_({page:"beta"}),onOffers:()=>_({page:"beta"},{reveal:{heading:"Referral review"}}),onReferrals:()=>_({page:"referrals"}),onLogout:Ee,reportProblem:{available:h.available,open:()=>{h.open()}}});f=$d({goTargets:G,actions:Qn,suggestedIds:()=>U()?["go:inbox","go:insights","go:overview","go:settings:billing"]:["go:inbox","go:settings:install","go:settings:agent","go:settings:billing","go:insights","go:overview"],openIssue:(b,O)=>_({page:"inbox",project:O??Ne(),id:b}),recentKey:B,searchAllText:b=>Se({...lo(),view:"submissions",project:Ne(),section:null,id:null,inbox:{...ea(),q:b,display:"reports",sort:"created"}}),onAuthError:e.onAuthError});let fe=xd({sources:K,projectId:Ne,appCount:()=>_e().length,hrefs:re,onChange:b=>{if(!r.aborted){if(ee.update(b),b.ready){let O=ii(b,re(),be());S?S.update(O):(S=cd(O,{onOpenApps:P=>Y.open(P),onOpenKeys:P=>it.openSheet(P)}),H.replaceWith(S.element))}A.update({location:s,href:window.location.href,appName:V(),openCount:b.openIssues});for(let O of Array.from(u))try{O(b)}catch(P){console.error(P)}}},onAuthError:e.onAuthError,signal:r,onPoll:(b,O)=>{b==="start"?(S?.pollStarted(),ee.pollStarted()):(S?.pollFinished(O),ee.pollFinished(O))}});ie.replaceChildren(),ie.host.setAttribute("data-ui","console"),cn(ie.host,ln()),zd(),Ur(ie).then(()=>{r.aborted||zd()}),so(la),ie.append($),bd(ie),ao(),A.skip.addEventListener("click",b=>{b.preventDefault(),T.focus()}),A.skip.addEventListener("keydown",b=>{b.key==="Enter"&&(b.preventDefault(),T.focus())}),oe.addEventListener("click",()=>Ye(oe)),A.mobileSearch.addEventListener("click",()=>Ye(A.mobileSearch)),ee.element.addEventListener("click",()=>{he();let b=null,O=()=>{b?.close(),Y.open(ee.element)};b=It({title:"Status",id:"status-sheet",variant:"bottom",opener:ee.element,body:[md(fe.snapshot(),re(),{onOpenApps:O},Date.now())]})}),ji(b=>{let O=lo(),P=b==="settings"||b==="workspace"?O.section:null;Se({...O,view:b,section:P,project:Ne(),id:null})}),co(()=>{pe(),J(s)}),Tt(ie,"click",b=>{let O=b.target,P=O instanceof Element?O.closest("a[data-cx-nav]"):null;if(!P||b.defaultPrevented||b.button!==0||b.metaKey||b.ctrlKey||b.shiftKey||b.altKey)return;let z=new URL(P.href,window.location.href);if(z.origin!==window.location.origin||z.pathname!==window.location.pathname)return;b.preventDefault(),he(),se();let Q=Oe(P.href);if(Q.page!=="not-found"){if(P.getAttribute("data-cx-nav")==="exact"){Z(P.href);return}_({page:Q.page,section:Q.section,project:Q.project??void 0,id:Q.id})}},r),Tt(window,"popstate",()=>{if(!o||r.aborted)return;let b=window.location.href,O=Oe(b);if((!O.project||!_e().some(P=>P.id===O.project))&&(O={...O,project:no(_e())}),Jn(b)===Jn(a)){let P=d;if(P?.syncItem){pe(),Gt(()=>P.syncItem?.(s.id),void 0),J(s);return}if(b===a){pe(),J(s);return}}window.history.replaceState(window.history.state,"",a),queueMicrotask(()=>{et(()=>{window.history.replaceState(window.history.state,"",Xr(po(b),O.project)),C(O,{})})})},r),J(s);let Wt=ot(),ut=()=>{if(r.aborted)return;oe.classList.toggle("is-icon",go());let b=ot();b!==Wt&&(Wt=b,o&&(s.page==="setup"?J(s):s.page==="settings"||m?et(()=>C(s,{initial:!0})):J(s)))};oe.classList.toggle("is-icon",go()),Bt("(max-width: 640px)",ut,r),Bt("(max-width: 1099px)",ut,r);try{qr((await st()).items)}catch(b){if(!e.isLive()||r.aborted)return;if(b instanceof W){e.restart();return}let O=i("div",{class:"cx-frame"},[i("div",{class:"cx-screen"},[Ba(e.restart)])]);q.replaceWith(O),q=O;return}if(!e.isLive()||r.aborted)return;ae(),e.readOAuthResults();let He={...Oe(window.location.href),project:Ne()},Qe=(b,O=null)=>{He={...He,page:b,section:O}};Vi()&&(Yi(),Qe("referrals")),io()?Qe("invite"):new URLSearchParams(window.location.search).get("billing")?Qe("settings","billing"):Ki()||Ui()?Qe("settings","integrations"):He.id&&Qe("inbox"),He.page==="beta"&&e.access()?.operator!==!0&&Qe("inbox"),He.page==="setup"&&U()&&Qe("inbox"),_e().length===0&&!io()&&He.page==="inbox"&&!He.id&&!U()&&!Ma()&&Qe("setup");let eo=He.page==="not-found"?Xr(window.location.href,He.project):qe({page:He.page,section:He.section,project:He.project,id:He.id},window.location.href);window.history.replaceState(window.history.state,"",eo),o=!0,x=Ne(),C(Oe(window.location.href),{initial:!0});let wt=Zi();wt&&_t(wt.message,wt.tone),fe.start()}catch(B){if(!e.isLive()||r.aborted)return;if(B instanceof W){e.onAuthError();return}j()}}export{l1 as mountConsoleApp};
