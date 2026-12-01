import{a as It,b as nt,c as Ea,d as ho,e as Bt,f as fr,g as Lt,h as Sn,i as bo}from"./chunk-H3ESQ7SE.js";import{a as ur,b as Ta}from"./chunk-B2O4M6Y5.js";import{a as yr,b as Tn,c as wr,d as kr,f as Sr,g as In}from"./chunk-LJRAGICQ.js";import{a as vr,b as hr,c as gt,d as Pa,e as br}from"./chunk-NZEPD6F5.js";import{a as Ha,b as Oa,c as yo}from"./chunk-NSXLCCKA.js";import{a as Xn,b as ea,d as ta,e as jt,f as Aa,g as kn,h as Ne,i as _e}from"./chunk-7B3OOZFG.js";import{a as ia,b as Jn,c as Qn,d as Re,e as fo,f as Fe,g as aa,h as Zn,i as sa,j as la,k as ca,l as da,m as er,n as pa,p as ua}from"./chunk-QYA5TKEY.js";import{a as oa,c as co,d as po,e as uo}from"./chunk-7KNUOF3W.js";import{a as En,b as Na,d as _a}from"./chunk-C5L4FQK3.js";import{e as Ca,h as Ra}from"./chunk-ZTXURZNA.js";import{c as Ma}from"./chunk-ZD62N5C4.js";import{a as na,g as ra,h as fa,i as ma,l as on,m as cr,n as dr,o as ya,p as pr}from"./chunk-7JJG367B.js";import{a as ct,b as tn,c as va,d as Ue,e as Et,f as Xe,g as Ze,h as sr,i as yn,j as nn,k as lr,l as Ge,m as ha,n as rn,o as ba,p as wn,q as ge}from"./chunk-SN3UPWDE.js";import{b as ka,c as Sa}from"./chunk-TVGPB663.js";import{a as Ie,b as cn,c as Ft,d as mr,e as Ia,f as xr,g as gr,h as dn,i as La}from"./chunk-YZ7XSP3B.js";import{g as Qi,i as Zi}from"./chunk-6ZAAVPLG.js";import{a as an,b as sn,c as ln,d as tt,e as wa,f as Tt}from"./chunk-SJ7LIIGO.js";import"./chunk-RLE64BWB.js";import{A as Ke,C as pt,G as Me,H as et,c as j,d as Ve,f as ke,g as mo,h as xa,i as xo,j as $e,l as ga,m as xt,n as Ye,o as dt,p as tr,q as go,r as nr,s as vo,t as rr,u as or,v as zt,w as Te,x as ir,y as ar}from"./chunk-RR6UEYXC.js";import{A as Ai,B as Ci,F as $i,H as zi,I as Bi,J as Fi,K as ji,L as qi,M as Ki,N as Ui,f as bi,h as yi,n as Yt,o as we,p as ot,q as ki,r as Si,s as Ei,t as Ti,u as mt,v as no,w as Ii,x as Xt,y as St,z as Li}from"./chunk-GQ6KXT65.js";import{d as wi}from"./chunk-O7TD43RZ.js";import{a as Jt,d as _i,f as Di,g as Qt,j as Zt}from"./chunk-YUKPO4J4.js";import{a as st,c as Ri,d as Mi,e as Pi,f as Hi,k as Oi,m as Ni}from"./chunk-I5ISRQWP.js";import"./chunk-DO32YGKN.js";import"./chunk-4PO23JGI.js";import{A as Xi,B as lt,C as Ji,D as Wn,E as Vn,F as Yn,I as so,K as i,M as lo,a as W,b as qe,c as vi,d as hi,e as ft,f as re,g as ro,h as bn,i as Un,j as Gi,k as He,l as en,m as oo,n as Oe,o as Gn,p as Wi,q as io,r as Qe,s as Vi,v as Yi,y as ao}from"./chunk-FHW7K6A3.js";import"./chunk-MR2SPORM.js";var qd=2e6,Kd=1e6;function Da(e){return e.policy==="overage"&&e.overageAvailable&&e.overageAllowed}function Ud(e){return(e.resources??[]).some(Da)}function Gd(e){if(e>=Kd)return null;let t=e<=0,n=i("div",{class:t?"balance-strip empty":"balance-strip",role:t?"alert":"status"});return n.append(i("span",{class:"balance-strip-icon","aria-hidden":"true",text:t?"\u26D4":"\u26A0"}),i("span",{class:"balance-strip-text",text:t?"Your beta AI grant is used up \u2014 analysis beyond the monthly allowance is paused until an operator adds credit.":`Your beta AI grant is low: ${so(e)} left.`})),n.append(i("button",{class:"btn-small",text:"View details",onclick:()=>Un("usage")})),n}function Wd(e){let t=i("div",{class:"balance-strip empty",role:"alert"});t.append(i("span",{class:"balance-strip-icon","aria-hidden":"true",text:"\u26D4"}),i("span",{class:"balance-strip-text",text:`Extra usage is paused: your credit does not cover this month's extra usage so far. Top up to ${Sa(e)}.`}));let n=i("button",{class:"btn-small",text:"Top up"});return n.addEventListener("click",()=>Un("usage")),t.append(n),t}function Vd(e){if(e.access?.kind==="beta")return Gd(e.access.sponsoredBalanceMicros);if(e.purchasesAllowed===!1||e.access?.kind==="internal"||typeof e.balanceMicros!="number"||!Ud(e))return null;let t=e.balanceMicros>0?ka((e.resources??[]).filter(Da)):[];if(t.length>0)return Wd(t);if(e.balanceMicros>qd)return null;let n=e.balanceMicros<=0,r=i("div",{class:n?"balance-strip empty":"balance-strip",role:n?"alert":"status"});r.append(i("span",{class:"balance-strip-icon","aria-hidden":"true",text:n?"\u26D4":"\u26A0"}),i("span",{class:"balance-strip-text",text:n?"Prepaid balance is empty \u2014 reports over your allowance will be refused.":`Prepaid balance is low: ${so(e.balanceMicros)} left.`}));let o=i("button",{class:"btn-small",text:"Top up"});return o.addEventListener("click",()=>Un("usage")),r.append(o),r}async function $a(e){let t;try{t=await yi()}catch{return}let n=Vd(t);n&&(e.replaceChildren(n),e.hidden=!1)}var Yd=3e4,Xd="a[href], button:not([disabled])";function Er(e,t="button"){let n=i(t,{id:e,class:"cx-menu-item"});return t==="button"&&n.setAttribute("type","button"),n.setAttribute("role","menuitem"),n}function Jd(e){return e===1?"Free includes one app":`Your plan includes ${e} apps`}function za(e,t,n,r){It(e,"click",o=>{let a=o.composedPath();n.some(s=>a.includes(s))||r()},t,!0)}function Ba(e){let{button:t,menu:n}=e,r=new Map,o=()=>Array.from(n.querySelectorAll('[role="menuitem"]')),a=fr({container:n,items:o,letterKeys:()=>!1,keyOf:x=>x.id,signal:e.signal}),s=null,l=()=>!n.hidden,c=(x={})=>{if(!l())return;n.hidden=!0,t.setAttribute("aria-expanded","false");let k=s?.isConnected?s:t;s=null,x.restoreFocus&&k.focus()},d=(x,k)=>{let f=Array.from(n.querySelectorAll(".cx-app-count")).find(S=>S.dataset.app===x);f&&(f.textContent=`\xB7 ${k} open`)},p=()=>{for(let x of e.apps()){let k=r.get(x.id);if(k&&Date.now()-k.at<Yd){d(x.id,k.value);continue}e.openCount(x.id).then(f=>{r.set(x.id,{value:f,at:Date.now()}),d(x.id,f)},()=>{})}},m=()=>{let x=[];for(let S of e.apps()){let v=Er(`picker-app-${S.id}`);v.setAttribute("title",S.name),v.append(i("span",{class:"cx-app-name",text:ur(S.name)}),i("span",{class:"cx-app-count","data-app":S.id})),S.id===e.activeId()&&v.setAttribute("aria-current","true"),v.addEventListener("click",()=>{c(),e.onSwitch(S.id)}),x.push(v)}let k=i("div",{class:"cx-menu-separator"});if(k.setAttribute("role","separator"),x.push(k),!e.isMember()){let S=Er("picker-new-project");S.textContent="+ new app";let v=e.appLimit(),g=v!==null&&e.apps().length>=v;if(g&&(S.setAttribute("aria-disabled","true"),S.setAttribute("aria-describedby","picker-limit-hint")),S.addEventListener("click",()=>{S.getAttribute("aria-disabled")!=="true"&&e.onCreate()}),x.push(S),g){let L=i("p",{id:"picker-limit-hint",class:"cx-menu-hint",text:Jd(v)});L.setAttribute("role","none"),x.push(L);let E=Er("picker-see-plans","a");E.textContent="see plans",E.setAttribute("href",e.plansHref()),E.setAttribute("data-cx-nav",""),x.push(E)}}let f=Er("picker-manage");f.textContent="manage apps\u2026",f.addEventListener("click",()=>{c(),e.onManage()}),x.push(f),n.replaceChildren(...x),a.sync()},u=x=>{e.beforeOpen(),m(),s=x??null,n.hidden=!1,t.setAttribute("aria-expanded","true");let k=o(),f=k.find(S=>S.getAttribute("aria-current")==="true")??k[0];f&&a.focusItem(f),p()};return t.addEventListener("click",()=>l()?c():u()),t.addEventListener("keydown",x=>{if(x.key==="ArrowDown")if(x.preventDefault(),l()){let k=o(),f=k.find(S=>S.getAttribute("aria-current")==="true")??k[0];f&&a.focusItem(f)}else u()}),e.wrap.addEventListener("keydown",x=>{x.key==="Escape"&&l()?(x.preventDefault(),x.stopPropagation(),c({restoreFocus:!0})):x.key==="Tab"&&l()&&n.contains(e.root.activeElement)&&c()}),za(e.root,e.signal,[n,t],()=>c()),{open:u,close:c,isOpen:l}}function Fa(e){let{trigger:t,popover:n,root:r}=e,o=()=>!n.hidden,a=(m={})=>{o()&&(n.hidden=!0,t.setAttribute("aria-expanded","false"),m.restoreFocus&&t.focus())},s=(m,u)=>i("div",{class:"cx-popover-row"},[i("span",{class:"cx-popover-label",text:m}),u]),l=(m,u,x)=>{let k=i("button",{class:"cx-popover-link",type:"button",text:u});return m&&(k.id=m),k.addEventListener("click",()=>{a(),x()}),k},c=()=>{let m=i("a",{id:"account-security",class:"cx-popover-link","data-cx-nav":"",href:e.securityHref(),text:"account & security"}),u=xt({label:"appearance",options:[{value:"system",label:"system"},{value:"light",label:"light"},{value:"dark",label:"dark"}],value:Ji(),onChange:g=>Wn(r.host,g)}),x=xt({label:"motion",options:[{value:"system",label:"system"},{value:"reduced",label:"reduced"}],value:dr(),onChange:g=>{ya(g),pr(r.host,g)}}),k=l("account-shortcuts","keyboard shortcuts",e.onShortcuts);k.classList.add("cx-fine-only"),k.append(Te("?"));let f=i("a",{class:"cx-popover-link",href:"/docs/"});f.setAttribute("target","_blank"),f.setAttribute("rel","noopener noreferrer");let S=i("span",{text:"docs"});S.append(i("span",{"aria-hidden":"true",text:"\xA0\u2197"})),f.append(S,i("span",{class:"sr-only",text:" (opens in a new tab)"}));let v=[i("p",{class:"cx-signed-in",text:`signed in as ${e.email}`}),m,s("appearance",u.root),s("motion",x.root),k,f];e.reportProblem?.available()&&v.push(l("account-report-problem","report a problem",()=>e.reportProblem?.open())),e.isOperator()&&v.push(l(null,"operator: beta invitations",e.onBeta),l(null,"operator: offers",e.onOffers)),e.referralsEnabled()&&v.push(l(null,"invite friends",e.onReferrals)),v.push(i("hr",{class:"cx-popover-divider"}),l("account-logout","log out",e.onLogout)),n.replaceChildren(...v)},d=()=>{let m=window.matchMedia("(pointer: coarse)").matches;return Array.from(n.querySelectorAll(Xd)).filter(u=>!(m&&u.classList.contains("cx-fine-only")))},p=()=>{e.beforeOpen(),c(),n.hidden=!1,t.setAttribute("aria-expanded","true"),n.querySelector("a[href]")?.focus()};return t.addEventListener("click",()=>o()?a():p()),t.addEventListener("keydown",m=>{m.key==="ArrowDown"&&(m.preventDefault(),o()?n.querySelector("a[href]")?.focus():p())}),n.addEventListener("keydown",m=>{if(m.key!=="ArrowDown"&&m.key!=="ArrowUp")return;let u=d(),x=u.indexOf(r.activeElement);if(x<0||u.length===0)return;m.preventDefault();let k=m.key==="ArrowDown"?(x+1)%u.length:(x+u.length-1)%u.length;u[k].focus()}),e.wrap.addEventListener("keydown",m=>{m.key!=="Escape"||!o()||(m.preventDefault(),m.stopPropagation(),a({restoreFocus:!0}))}),It(e.wrap,"focusout",m=>{let u=m.relatedTarget;u&&!e.wrap.contains(u)&&a()},e.signal),za(r,e.signal,[n,t],()=>a()),{open:p,close:a,isOpen:o}}var ja="testosaurus-sdk",Qd="/testosaurus.latest.js",Zd="testosaurus-root";function qa(){let e=window.Testosaurus;return e&&typeof e.init=="function"&&typeof e.open=="function"?e:null}function ep(){let e=qa();return e?Promise.resolve(e):new Promise((t,n)=>{let r=document.getElementById(ja),o=r??document.createElement("script");o.addEventListener("load",()=>{let a=qa();if(a){t(a);return}o.remove(),n(new Error("the widget script did not define Testosaurus"))},{once:!0}),o.addEventListener("error",()=>{o.remove(),n(new Error("the widget script could not be loaded"))},{once:!0}),!r&&(o.id=ja,o.setAttribute("src",Qd),o.setAttribute("async",""),document.head.append(o))})}function Ka(e){let{signal:t}=e,n=!1,r=!1,o=!1,a=null,s=()=>{let f=e.widget()?.apiKey;return typeof f=="string"&&f!==""?f:null},l=()=>s()!==null,c=()=>document.getElementById(Zd),d=()=>{c()?.style.setProperty("display","none")},p=()=>{c()?.style.removeProperty("display")},m=()=>{o=!0,d(),!(!n||r)&&(r=!0,(e.reload??(()=>window.location.reload()))())},u=m;t.aborted?u():t.addEventListener("abort",u,{once:!0});let x=async f=>{try{let S=await(e.loadSdk??ep)();if(t.aborted||o||!l())return;if(n=!0,await S.init({apiKey:f,endpoint:window.location.origin,showWelcome:!1}),t.aborted||o||!l()){d();return}p(),S.open()||e.onFailure()}catch{t.aborted||e.onFailure()}};return{available:l,open:()=>{let f=s();if(f===null)return Promise.resolve();if(a)return a;let S=x(f).finally(()=>{a===S&&(a=null)});return a=S,S},retire:m}}function Ua(e){if(e.member)return Ke({eyebrow:"waiting for an app",heading:"No app to show yet.",body:`${e.ownerEmail??"The workspace owner"} has not created an app in this workspace. It appears here as soon as they do.`,action:Ve({label:"read the quickstart",href:"/docs/quickstart",external:!0})});let t=Ve({label:"set up your app",href:e.setupHref,variant:"primary"});return t.setAttribute("data-cx-nav",""),Ke({eyebrow:"your first app",heading:"Create your first app",body:"Create an app, install the widget, and capture reports with the context you need to fix them.",action:t})}function Ga(e,t){let n=Ve({label:"go to the inbox",href:t,variant:"secondary"});n.setAttribute("data-cx-nav","");let r=cr();return queueMicrotask(()=>{if(!r.element.isConnected)return;r.walk();let o=new MutationObserver(()=>{r.element.isConnected||(r.destroy(),o.disconnect())});o.observe(r.element.getRootNode(),{childList:!0,subtree:!0})}),Ke({art:r.element,eyebrow:"404",heading:"Page not found",body:`There's no ${e??"such"} page.`,action:n})}function Wa(e){return tt({failureText:"Couldn't load your apps."},e).element}function Va(e){return i("div",{class:"cx-shell cx-fallback"},[tt({failureText:"Couldn't load the console."},e).element])}var Ya=`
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
`;var Xa=`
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
`;var Ja=`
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
`;var Qa=`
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
`;var Za=`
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
`;var es=`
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
`;var ts=`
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
`;var ns=`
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
`;var rs=`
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
`;var os=`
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
`;var is=`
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
`;var as=`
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
`;var ss=`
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
`;var ls=`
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
`;var cs=[ma,fa,Za,Qa,ns,ts,os,Xa,ss,ls,Ya,es,Ja,rs,as,is].join(`
`);var tp="100";function At(e,t,n,r="cxk-brief-link"){let o=i("a",{class:r,href:e});return o.setAttribute("data-cx-nav","exact"),o.append(i("span",{class:"cxk-brief-num",text:String(t)}),document.createTextNode(` ${n}`)),o}function np(e,t){let n=i("a",{class:"cxk-brief-link agent-brief",href:e});n.setAttribute("data-cx-nav","exact");let r=t.fixes===1?"fix":"fixes",o=i("span",{class:"cxk-brief-num",text:String(t.fixes)});return t.fixAgents.length===0?(n.append(o,document.createTextNode(` ${r} proposed`)),n):(n.append(document.createTextNode(t.fixAgents.length===1?`${t.fixAgents[0]} proposed `:"Agents proposed "),o,document.createTextNode(` ${r}`)),n)}function ds(e,t){return!e||!e.since||e.newReports<=0||Number.isNaN(Date.parse(e.since))?null:{label:ha(e.since,t),reports:e.newReports,issues:e.newIssues}}function rp(e,t,n){e.append(document.createTextNode(`Since ${t.label}: `),At(n.reports,t.reports,t.reports===1?"new report":"new reports"),document.createTextNode(". ")),t.issues>0&&e.append(document.createTextNode(t.reports===1?"It is in ":"They are in "),At(n.issues,t.issues,t.issues===1?"issue":"issues"),document.createTextNode(". "))}function Tr(e,t,n){let r=i("p",{class:"cxk-brief"});if(e.issues===0)return r.textContent="No open issues.",r;let o=e.reports===1?"report":"reports",a=e.issues===1?"issue":"issues";return n&&n.reports===e.reports&&n.issues===e.issues?r.append(document.createTextNode(`Since ${n.label}: `),At(t.reports,n.reports,n.reports===1?"new report":"new reports"),document.createTextNode(" in "),At(t.issues,n.issues,a),document.createTextNode(".")):(n&&rp(r,n,t),r.append(At(t.reports,e.reports,o),document.createTextNode(", grouped into "),At(t.issues,e.issues,a),document.createTextNode("."))),e.critical===0&&e.high===0?r.append(document.createTextNode(" Nothing critical or high.")):(r.append(document.createTextNode(" ")),e.critical>0&&r.append(At(t.critical,e.critical,"critical","cxk-brief-link cxk-brief-critical")),e.critical>0&&e.high>0&&r.append(document.createTextNode(", ")),e.high>0&&r.append(At(t.high,e.high,"high","cxk-brief-link cxk-brief-high")),r.append(document.createTextNode("."))),e.fixes>0&&r.append(document.createTextNode(" "),np(t.fixes,e),document.createTextNode(".")),r}async function Ir(e,t){let[n,r]=await Promise.all([we({project:e,status:"open",perPage:"1"},t),we({project:e,status:"open",fix:"proposed",perPage:tp},t)]),o=new Set;for(let a of r.items){let s=ct(a.fix_client,a.fix_agent);s&&o.add(s)}return{issues:n.total,reports:n.reportTotal,critical:n.stats.bySeverity.critical??0,high:n.stats.bySeverity.high??0,fixes:r.total,fixAgents:Array.from(o).sort()}}function Lr(e){return ft(`/api/issues/${encodeURIComponent(e)}/fixes`)}function ps(e){return ft("/api/fixes/recent",{...e.project?{project:e.project}:{},...e.limit?{limit:String(e.limit)}:{}})}function us(e,t){return ft(`/api/issues/${encodeURIComponent(e)}/fixes`,void 0,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(t)})}var op={github:!1,linear:!1};async function wo(e,t){try{return await e}catch(n){if(n instanceof W)throw n;return t}}function ko(e){return wo(Promise.all([Jt(),Qt(e),Zt(e)]).then(([t,n,r])=>({github:!!(t.github&&n.repo),linear:!!(t.linear&&(r.teamId||t.linear.teamId))})),op)}async function ip(e){return(await Ni(e)).status==="installed"}async function So(e){let t;if(e.submission)t=e.submission;else try{t=await mt(e.id)}catch(c){if(c instanceof qe&&c.status===404)return{kind:"missing"};throw c}let n=t.issue,[r,o,a,s,l]=await Promise.all([n?ot(n.id):Promise.resolve(null),n?Lr(n.id).then(c=>c.fixes):Promise.resolve([]),ko(t.projectId),e.isMember?Promise.resolve(!1):wo(ip(t.projectId),!1),n?wo(Xn(n.id).then(c=>c.roles),[]):Promise.resolve([])]);return{kind:"loaded",load:{submission:t,detail:r,fixes:o,trackers:a,codingWorkflow:s,roles:l}}}var ap=[[/\bEdg(?:e|A|iOS)?\/(\d+)/,"Edge"],[/\bOPR\/(\d+)/,"Opera"],[/\bSamsungBrowser\/(\d+)/,"Samsung Internet"],[/\b(?:Firefox|FxiOS)\/(\d+)/,"Firefox"],[/\b(?:Chrome|CriOS)\/(\d+)/,"Chrome"],[/\bVersion\/(\d+)[^]*\bSafari\//,"Safari"]],sp=[[/iPhone|iPad|iPod/,"iOS"],[/Android/,"Android"],[/Windows/,"Windows"],[/CrOS/,"ChromeOS"],[/Macintosh|Mac OS X/,"macOS"],[/Linux|X11/,"Linux"]];function Ar(e){let t=e??"";for(let[n,r]of ap){let o=n.exec(t);if(o)return`${r} ${o[1]}`}return null}function fs(e){let t=e??"";for(let[n,r]of sp)if(n.test(t))return r;return null}function Cr(e){let t=Number(e.viewport?.width),n=Number(e.viewport?.height);return t>0&&n>0?`${t}\xD7${n}`:null}function vt(e){return Number.isNaN(Date.parse(e))?null:`${Ge(e)}, ${rn(e)}`}function ms(e){return Number.isNaN(Date.parse(e))?null:ba(e)}var lp=2,cp=2,dp="M682.",xs=/^(\d+(?:\.\d+)?)x$/,pp="Session replay of the page when the report was sent",Rr=new WeakMap;function up(e){let t=e;return typeof t=="object"&&t!==null&&t.type===lp&&typeof t.tagName=="string"&&t.tagName.toLowerCase()==="base"}function vs(e){if(typeof e!="object"||e===null)return e;let t=e;if(!Array.isArray(t.childNodes))return e;let n=t.childNodes.filter(o=>!up(o)).map(vs);return n.length===t.childNodes.length&&n.every((o,a)=>o===t.childNodes[a])?e:{...t,childNodes:n}}function fp(e){if(typeof e!="object"||e===null)return e;let t=e;if(t.type!==cp||typeof t.data!="object"||t.data===null)return e;let n=t.data,r=vs(n.node);return r===n.node?e:{...t,data:{...n,node:r}}}function hs(e){return e.querySelector(".rr-controller__btns")}function mp(e){let t=hs(e)?.firstElementChild;return t instanceof HTMLButtonElement?t:null}function bs(e){return(e.querySelector("path")?.getAttribute("d")??"").startsWith(dp)}function gs(e){let t=hs(e);if(t){let n=Array.from(t.children).filter(a=>a instanceof HTMLButtonElement),r=n[0];r&&r.setAttribute("aria-label",bs(r)?"Pause":"Play");for(let a of n){let s=xs.exec((a.textContent??"").trim());s&&(a.setAttribute("aria-label",`Speed ${s[1]}x`),a.setAttribute("aria-pressed",String(a.classList.contains("active"))))}let o=n[n.length-1];o&&o!==r&&!xs.test((o.textContent??"").trim())&&o.setAttribute("aria-label","Full screen"),t.querySelector('.switch input[type="checkbox"]')?.setAttribute("aria-label","Skip inactive periods")}e.querySelector("iframe")?.setAttribute("title",pp)}async function ys(e,t,n){Rr.get(e)?.disconnect();let r=t.map(fp),{mountReplay:o}=await Ne(_e.replay);if(!e.isConnected)return!1;e.replaceChildren(),o(e,r,n),gs(e);let a=new MutationObserver(()=>{if(!e.isConnected){a.disconnect();return}gs(e)});return a.observe(e,{childList:!0,subtree:!0,attributes:!0,attributeFilter:["class","d"]}),Rr.set(e,a),!0}function Eo(e){let t=mp(e);t&&bs(t)&&t.click()}function To(e){Rr.get(e)?.disconnect(),Rr.delete(e),Eo(e),e.replaceChildren()}var Io=["console","screenshot","replay","context"],xp=2;function Lo(e){return Array.isArray(e.context.console)?e.context.console:[]}function Mr(e,t){let n=[],r=new Set,o=a=>{r.has(a.id)||(r.add(a.id),n.push(a))};for(let a of e.detail?.occurrences??[])o({id:a.id,createdAt:a.createdAt,context:a.context});o({id:e.submission.id,createdAt:e.submission.created_at,context:e.submission.context});for(let a of t.values())o(a);return n}function gp(e,t){let n=e.detail?.issue.representativeSubmissionId??null;return n&&t.some(r=>r.id===n)?n:e.submission.id}function Pr(e){return i("p",{class:"cxe-evidence-empty",text:e})}function vp(e){let t=e.level==="warning"?"warn":e.level,n=t==="error"||t==="warn"?t:"log",r=ms(e.time),o=i("div",{class:`cxe-line cxe-line-${n}`});if(r){let s=i("time",{class:"cxe-time",text:r});s.setAttribute("datetime",e.time),o.append(s)}let a=i("span",{class:"cxe-text"});return n!=="log"&&(a.append(i("span",{class:"sr-only",text:n==="error"?"error ":"warning "})),n==="error"&&a.append(i("span",{class:"cxe-mark","aria-hidden":"true",text:"\u2717 "}))),a.append(document.createTextNode(e.text)),o.append(a),o}function hp(e){let t=[];e.url&&t.push(["page",e.url]);let n=Ar(e.userAgent),r=fs(e.userAgent),o=[n,r].filter(Boolean).join(" \xB7 ")||e.userAgent;o&&t.push(["browser",o]);let a=Cr(e);return a&&t.push(["viewport",a]),e.language&&t.push(["language",e.language]),t}function Ao(e){let{root:t,signal:n}=e,r=e.data,o=new Map,a=new Map,s=gp(r,Mr(r,o)),l=null,c=null,d="",p="",m=0,u=i("p",{class:"cxe-evidence-caption"});u.setAttribute("tabindex","-1"),u.setAttribute("role","status"),u.setAttribute("aria-live","polite"),u.setAttribute("aria-atomic","true");let x=i("div",{class:"cxe-evidence-head"},[i("p",{class:"ui-eyebrow",text:"evidence"}),u]),k=i("div",{class:"cxe-evidence-tabs"}),f=i("div",{class:"cxe-evidence-status"}),S={console:i("div",{class:"cxe-panel cxe-console"}),screenshot:i("div",{class:"cxe-panel cxe-shot-panel"}),replay:i("div",{class:"cxe-panel cxe-replay-panel"}),context:i("div",{class:"cxe-panel cxe-context"})},v=Pr("This report has no session replay.");S.replay.append(v);let g=i("section",{class:"cxe-evidence","aria-label":"evidence"},[x,k,f,...Io.map(C=>S[C])]),L=()=>{f.replaceChildren(),f.removeAttribute("role")},E=(C,Y)=>{let T=i("p",{class:"cxe-evidence-failure",text:C});return T.append(" ",j({label:"retry",variant:"link",size:"dense",onClick:Y})),T},P=async C=>{C.state="loading";let Y=Pr("Loading session replay\u2026");Y.setAttribute("role","status"),C.node.replaceChildren(Y);let T=()=>{C.state="error";let D=E("Couldn't load the session replay.",()=>{P(C)});D.setAttribute("role","alert"),C.node.replaceChildren(D)},M;try{M=await Ii(C.id)}catch(D){if(n.aborted)return;if(D instanceof W){C.state="idle",C.node.replaceChildren(),e.onAuthError();return}T();return}if(!n.aborted){if(!Array.isArray(M)||M.length<xp){C.state="ready",C.node.replaceChildren(Pr("This session replay has no recorded activity."));return}try{let D=await ys(C.node,M,t);if(n.aborted)return;C.state=D?"ready":"idle"}catch(D){if(n.aborted)return;if(D instanceof jt){C.state="error",C.node.replaceChildren(kn());return}To(C.node),T()}}},q=()=>{let C=Mr(r,o);return C.find(Y=>Y.id===s)??C[0]},F=()=>{if(n.aborted)return;let C=q();if(!C.context.replayRef)return;let Y=a.get(C.id);Y||(Y={id:C.id,node:i("div",{class:"cxe-replay"}),state:"idle"},a.set(C.id,Y),S.replay.append(Y.node)),Y.state==="idle"&&P(Y)},U=C=>{l=C,C==="replay"&&F()},Q=C=>{let{context:Y}=C;return JSON.stringify([C.id,C.createdAt,Lo(C).length,Y.screenshotRef??null,Y.replayRef??null,Y.userAgent??null,Y.url??null,Y.viewport??null,Y.language??null])},V=C=>{let Y=Q(C);Y!==p&&(p=Y,ae(C)),v.hidden=!!C.context.replayRef;for(let T of a.values()){let M=T.id!==C.id;M&&!T.node.hidden&&Eo(T.node),T.node.hidden=M}},ae=C=>{let Y=Lo(C);if(S.console.replaceChildren(...Y.map(vp)),C.context.screenshotRef){let T=vt(C.createdAt),M=i("img",{class:"cxe-shot",alt:T?`Screenshot from the report sent ${T}`:"Screenshot from the report"});M.setAttribute("src",no(C.id)),M.setAttribute("loading","lazy");let D=i("a",{class:"cxe-shot-link"},[M]);D.setAttribute("href",no(C.id)),D.setAttribute("target","_blank"),D.setAttribute("rel","noopener"),S.screenshot.replaceChildren(D)}else S.screenshot.replaceChildren(Pr("This report has no screenshot."));S.context.replaceChildren(gr(hp(C.context)))},oe=()=>{let C=Mr(r,o),Y=C.find(ne=>ne.id===s)??C[0];s=Y.id;let T={console:Lo(Y).length,screenshot:C.filter(ne=>ne.context.screenshotRef).length,replay:C.filter(ne=>ne.context.replayRef).length,context:0},M=Io.filter(ne=>ne==="context"||T[ne]>0),D=l&&M.includes(l)?l:M[0];l=D;let ie=M.map(ne=>ne==="context"?{id:ne,label:ne}:{id:ne,label:ne,count:T[ne]}),fe=ie.map(ne=>`${ne.id}:${ne.count??""}`).join("|"),ue=c?.tabs.findIndex(ne=>ne===t.activeElement)??-1,ve=ue>=0?d.split("|")[ue]?.split(":")[0]:null;if(u.textContent=vt(Y.createdAt)?`from report ${vt(Y.createdAt)}`:"",V(Y),c&&fe===d)c.select(D);else{for(let le of Io)M.includes(le)||(S[le].hidden=!0);c=ga({kind:"panels",label:"evidence",idPrefix:"cxe-evidence",items:ie,selected:D,panels:S,onSelect:le=>U(le)}),d=fe,k.replaceChildren(c.root);let ne=ve?c.tabs[M.indexOf(ve)]??null:null;ne&&ne.focus()}D==="replay"&&F()},pe=C=>{let Y=++m;L(),mt(C).then(T=>{n.aborted||Y!==m||(o.set(C,{id:C,createdAt:T.created_at,context:T.context}),s=C,oe())},T=>{if(!(n.aborted||Y!==m)){if(T instanceof W){e.onAuthError();return}f.setAttribute("role","alert"),f.replaceChildren(E("Couldn't load that report's evidence.",()=>pe(C)))}})};return n.addEventListener("abort",()=>{for(let C of a.values())To(C.node)},{once:!0}),oe(),{element:g,showReport:C=>{if(!n.aborted){if(m+=1,L(),Mr(r,o).some(Y=>Y.id===C)){s=C,oe();return}pe(C)}},update:C=>{n.aborted||(r=C,oe())}}}var pn=100,bp={github:"GitHub",linear:"Linear"},yp=new Set(["creating","uncertain"]),wp=new Set(["no confident match to an open issue","closed by the owner before it was grouped"]),kp="Marked as not created by the owner",Sp="Enter the full HTTPS URL of the existing issue.";function Ct(e){return bp[e]}function ws(e){if(!e)return null;try{let t=new URL(e);return t.protocol==="https:"||t.protocol==="http:"?t.toString():null}catch{return null}}function Ep(e){let{report:t}=e,n=vt(t.createdAt);return[n?`received ${n}`:"",e.viewing?"viewing this report":"",t.context.screenshotRef?"screenshot":"",t.context.replayRef?"replay":"",t.groupingLocked?"grouping locked by you":""].filter(Boolean).join(" \xB7 ")}function ks(e){let{report:t}=e,n=tn(t.raw),r=n.text.trim(),o=i("input",{type:"checkbox",class:"cxe-grouping-check","data-select-report":t.id});o.setAttribute("aria-label",`select report: ${r===""?"no written feedback":r.slice(0,80)}`),o.checked=e.checked,o.disabled=e.disabled,o.addEventListener("change",()=>{e.onToggle(o.checked)||(o.checked=!1)});let a=i("div",{class:"cxe-grouping-report-body"},[i("p",{class:r===""?"cxe-report-text cxe-report-text-empty":"cxe-report-text",text:r===""?"No written feedback.":r})]);n.tags.length>0&&a.append(i("div",{class:"cxe-report-tags"},n.tags.map(p=>Ye(p,"tag"))));let s=Ep(e);s&&a.append(i("p",{class:"cxe-report-meta",text:s})),a.append(i("p",{class:"cxe-report-meta cxe-grouping-path",text:Ze(t.context.url)??"no page captured"})),!e.leader&&t.groupingReason&&!wp.has(t.groupingReason.trim().toLowerCase())&&a.append(i("p",{class:"cxe-grouping-reason",text:`Grouped because: ${t.groupingReason}`}));let l=i("div",{class:"cxe-report-actions"},[j({label:"inspect report",variant:"link",size:"dense",onClick:()=>e.onInspect()})]),c=ws(t.raisedRef);if(c){let p=i("a",{class:"cxs-link",href:c,target:"_blank",rel:"noopener noreferrer"});p.append("original tracker link \u2197"),l.append(p)}a.append(l);let d=i("label",{class:"cxe-grouping-select"},[o]);return{item:i("li",{class:"cxe-grouping-report","data-report":t.id},[d,a]),checkbox:o}}function Tp(e){let t=i("div",{class:"cxe-grouping-link","data-state":e.state},[i("p",{class:"cxe-grouping-link-name",text:`${Ct(e.provider)} \xB7 ${e.destination}`})]),n=ws(e.url),r=i("p",{class:"cxe-grouping-note"});if(r.append(`Sent to ${Ct(e.provider)}. `),n){let o=i("a",{class:"cxs-link",href:n,target:"_blank",rel:"noopener noreferrer"});o.append("open issue \u2197"),r.append(o)}return t.append(r),t}function Ip(e){let t=e.error===kp,n=i("div",{class:"cxe-grouping-link","data-state":e.state},[i("p",{class:"cxe-grouping-link-name",text:`${Ct(e.provider)} \xB7 ${e.destination}`}),i("p",{class:"cxe-grouping-note",text:t?`Not sent to ${Ct(e.provider)}. You can send it again.`:`Sending to ${Ct(e.provider)} failed. You can send it again.`})]);return e.error&&!t&&n.append(i("p",{class:"cxe-grouping-note",text:e.error})),n}function Lp(e,t,n){let r=Ct(e.provider),o=i("div",{class:"cxe-grouping-link","data-state":e.state},[i("p",{class:"cxe-grouping-link-name",text:`${r} \xB7 ${e.destination}`}),i("p",{class:"cxe-grouping-note",text:`Not confirmed. Check ${r} and link the existing issue to avoid a duplicate, or mark it as not created if nothing was made.`})]);e.error&&o.append(i("p",{class:"cxe-grouping-note",text:e.error}));let a=$e({id:`cxe-link-url-${t}`,label:`existing ${r} issue URL`,type:"url",placeholder:"https://\u2026"});a.input.setAttribute("data-reconcile-url","");let s=j({label:"verify and link",size:"dense",onClick:()=>{let c=a.value().trim();try{if(new URL(c).protocol!=="https:")throw new Error}catch{a.setError(Sp),a.input.focus();return}a.setError(null),n.reconcile(e,c)}});s.setAttribute("data-reconcile-link","");let l=j({label:"mark as not created",size:"dense",onClick:()=>n.discard(e)});return l.setAttribute("data-discard-link",""),o.append(a.root,i("div",{class:"cxe-grouping-actions"},[s,l])),o}function Ss(e,t){if(e.length===0)return null;let n=e.map((r,o)=>r.state==="created"?Tp(r):yp.has(r.state)?Lp(r,o,t):Ip(r));return i("section",{class:"cxe-grouping-section cxe-grouping-links","aria-label":"linked trackers"},[i("p",{class:"ui-eyebrow",text:"linked trackers"}),...n])}var Es=409,Ap=/changed|merged|refresh/i,Ts="This issue changed. Refresh and retry.",Cp="20";function Rp(e){if(e.issue.status!=="raised")return va[e.issue.status]??e.issue.status;let t=e.links.find(n=>n.state==="created")??e.links[0];return t?`sent to ${Ct(t.provider)}`:"sent to tracker"}function Mp(e){return e instanceof qe&&e.status===Es&&Ap.test(e.message)?Ts:Me(e)}function Is(e){let{submission:t,host:n}=e,r=t.issue,o=!0,a=null,s=!1,l=!1,c=0,d=null,p=[],m=0,u=new Set,x=i("div",{class:"cxe-grouping-content"}),k=i("p",{class:"cxe-grouping-status",role:"status"}),f=i("div",{class:"cxe-grouping-alert",role:"alert"}),S=i("div",{class:"cxe-grouping"},[k,f,x]),v=i("span",{class:"cxe-grouping-selection",role:"status"}),g=j({label:"move selected to a new issue",variant:"secondary"});g.setAttribute("data-split-issue",""),g.hidden=!0;let L=j({label:"close",variant:"secondary",hint:"esc",onClick:()=>a?.close()}),E=i("div",{class:"cxe-grouping-footer"},[v,i("div",{class:"cxe-grouping-footer-actions"},[g,L])]);x.append(i("p",{class:"cxe-grouping-loading",text:"Loading reports\u2026"}));let P=()=>o&&S.isConnected,q=()=>[...x.querySelectorAll("button,input"),g],F=()=>{let N=u.size;g.disabled=s||l||N===0||N>pn||N>=r.reportCount,r.reportCount<=1?v.textContent="":N===0?v.textContent=`Select up to ${pn} reports that describe a different issue.`:v.textContent=`${N} selected${N>=r.reportCount?" \xB7 Leave at least one report in this issue.":""}`},U=null,Q=N=>{if(N&&!s){let X=S.getRootNode().activeElement;U=X instanceof HTMLElement&&(x.contains(X)||E.contains(X))?X:null}s=N;for(let K of q())K.disabled=N||l;if(!N){F();let K=S.getRootNode();U&&U.isConnected&&!U.hasAttribute("disabled")&&K.activeElement!==U&&U.focus(),U=null}},V=N=>{if(P()){if(N instanceof W){n.onAuthError();return}f.dataset.tone="error",f.replaceChildren(i("p",{text:Mp(N)}),j({label:"refresh",variant:"secondary",size:"dense",onClick:()=>{le()}}))}},ae=N=>{let X=S.getRootNode().activeElement;X instanceof HTMLElement&&(x.contains(X)||E.contains(X))||N.focus()},oe=(N,K,X)=>{let _=j({label:"retry analysis",size:"dense"});return _.setAttribute("data-retry-analysis",""),_.addEventListener("click",async()=>{if(s||!P())return;Q(!0),ke(_,!0),X.textContent="";let ce=[];try{for(let h of[...N]){if(!P())return;try{let R=await ot(h);if(!P())return;(await Xt(R.issue.representativeSubmissionId,R.issue.revision)).queued===!1?ce.push("The analysis was not queued. Try again."):N.delete(h)}catch(R){if(R instanceof W){n.onAuthError();return}ce.push(Me(R))}}if(e.changed(),!P())return;N.size>0?X.textContent=`${ge(N.size,"issue")} still ${N.size===1?"needs":"need"} analysis queued. ${[...new Set(ce)].join(" ")}`.trim():pe(K)}finally{ke(_,!1),Q(!1)}}),_},pe=N=>{a?.close(),N&&n.go({page:"inbox",id:N})},C=(N,K,X)=>{if(e.changed(),!P())return;Q(!1);let _=new Set(K),ce=N.representativeSubmissionId;if(_.size===0){n.toast(X,"done"),pe(ce);return}l=!0;for(let w of q())w.disabled=!0;let h=i("p",{class:"cxe-grouping-note"}),R=j({label:"view updated issue",size:"dense",onClick:()=>pe(ce)});k.textContent="",f.dataset.tone="note",f.replaceChildren(i("p",{text:"Grouping saved, but the analysis refresh was not queued. Your reports are safe."}),h,i("div",{class:"cxe-grouping-actions"},[oe(_,ce,h),R]))},Y=async(N,K)=>{if(!(s||l||!P())){Q(!0),ke(K,!0),f.replaceChildren();try{let X=await ki(r.id,N.id,r.revision,N.revision);r=X.issue,C(X.issue,X.queued?[]:[X.issue.id],"merged the issues")}catch(X){V(X)}finally{ke(K,!1),Q(!1)}}},T=async(N,K)=>{let X=++m;K.replaceChildren(i("p",{class:"cxe-grouping-note",text:"Loading the issue to review\u2026"}));try{let _=await ot(N);if(!P()||X!==m)return;if(_.issue.projectId!==r.projectId||_.issue.id===r.id)throw new Error("Choose another issue in this app.");let ce=_.issue.distilled?.title??"Issue awaiting analysis",h=_.issue.distilled?.summary??tn(_.occurrences[0]?.raw??"").text.trim(),R=j({label:"merge into this issue",variant:"secondary",onClick:()=>{Y(_.issue,R)}});R.setAttribute("data-merge-issue",""),K.replaceChildren(i("p",{class:"cxe-grouping-preview-title",text:ce}),i("p",{class:"cxe-grouping-preview-summary",text:h===""?"No summary yet.":h}),i("p",{class:"cxe-grouping-note",text:`${ge(_.issue.reportCount,"report")} \xB7 ${Rp(_)}. All ${ge(r.reportCount,"report")} from this issue will move into it.`}),R)}catch(_){if(X!==m)return;K.replaceChildren(),V(_)}},M=()=>{let N=i("div",{class:"cxe-grouping-preview","aria-live":"polite"}),K=i("ul",{class:"cxe-grouping-results"}),X=i("p",{class:"cxe-grouping-note cxe-grouping-count",role:"status"}),_=$e({id:"cxe-grouping-search",label:"search issues in this app",type:"search",placeholder:"words from the issue"}),ce=(I,J)=>{for(let se of K.querySelectorAll(".cxe-grouping-result"))se.setAttribute("aria-pressed",String(se===J));T(I.issue_id,N).then(()=>N.scrollIntoView({block:"nearest"}))},h=j({label:"find issues",size:"dense"});h.setAttribute("data-search-issues","");let R=async()=>{if(!s){Q(!0),ke(h,!0);try{let I=await we({project:r.projectId,status:"open",q:_.value().trim(),perPage:Cp});if(!P())return;let J=I.items.filter(se=>se.issue_id&&se.issue_id!==r.id);m+=1,N.replaceChildren(),K.replaceChildren(...J.map(se=>{let he=j({label:`${Xe(se)} \xB7 ${ge(se.report_count??1,"report")}`,variant:"ghost"});he.classList.add("cxe-grouping-result"),he.setAttribute("aria-pressed","false"),he.addEventListener("click",()=>ce(se,he));let A=j({label:"merge into this",variant:"secondary",size:"dense",onClick:()=>ce(se,he)});return A.classList.add("cxe-grouping-merge-into"),A.setAttribute("aria-label",`merge into this issue: ${Xe(se)}`),i("li",{},[he,A])})),X.textContent=J.length===0?"No matching open issues.":`${ge(J.length,"open issue")} found.`}catch(I){V(I)}finally{ke(h,!1),Q(!1)}}};h.addEventListener("click",()=>{R()}),_.input.addEventListener("keydown",I=>{I.key==="Enter"&&(I.preventDefault(),h.click())});let w=Ft({summary:"merge with another issue",children:[i("p",{class:"cxe-grouping-note",text:"Review the other issue first. Merge when both describe the same underlying problem."}),i("div",{class:"cxe-grouping-search"},[_.root,h]),X,K,N]});return w.classList.add("cxe-grouping-merge"),{details:w,review:I=>{w.open=!0,T(I,N)}}},D=(N,K)=>K&&u.size>=pn?(k.textContent=`Select up to ${pn} reports at a time.`,!1):(K?u.add(N):u.delete(N),k.textContent="",F(),!0),ie=N=>ks({report:N,viewing:N.id===t.id,leader:N.id===r.representativeSubmissionId,checked:u.has(N.id),disabled:s||l,onToggle:K=>D(N.id,K),onInspect:()=>{s||pe(N.id)}}).item,fe=()=>{let N=i("ul",{class:"cxe-grouping-reports"},p.map(ie)),K=i("div",{class:"cxe-reports-more"}),X=()=>{if(K.replaceChildren(),d===null)return;let _=j({label:"load more reports",variant:"secondary",size:"dense"});_.setAttribute("data-load-reports",""),_.addEventListener("click",async()=>{if(s||d===null)return;let ce=r.revision;Q(!0),ke(_,!0);try{let h=await ot(r.id,d);if(!P())return;if(h.issue.revision!==ce)throw new qe(Es,null,Ts);let R=new Set(p.map(I=>I.id)),w=h.occurrences.filter(I=>!R.has(I.id));p=[...p,...w],N.append(...w.map(ie)),d=h.nextCursor,X()}catch(h){V(h)}finally{ke(_,!1),Q(!1)}}),K.append(_)};return X(),i("section",{class:"cxe-grouping-section","aria-label":"reports in this issue"},[i("p",{class:"ui-eyebrow",text:`reports in this issue \xB7 ${r.reportCount}`}),N,K])},ue={reconcile:(N,K)=>{ve(()=>Ei(r.id,N.provider,N.destination,K))},discard:N=>{ve(()=>Ti(r.id,N.provider,N.destination))}};async function ve(N){if(!(s||l)){Q(!0),f.replaceChildren();try{await N(),e.changed(),await le()}catch(K){V(K)}finally{Q(!1)}}}let ne=N=>{r=N.issue,d=N.nextCursor,p=[...N.occurrences],u.clear();let K=i("h3",{class:"cxe-grouping-heading",text:`${ge(r.reportCount,"report")} \xB7 one issue`});K.setAttribute("tabindex","-1");let X=M(),_=[K,i("p",{class:"cxe-grouping-note",text:"The AI summary and workflow are shared. Every report keeps its own text, screenshot, replay and context."})];if(t.possibleIssueId){let h=t.possibleIssueId;_.push(i("div",{class:"cxe-grouping-possible"},[i("p",{class:"cxe-grouping-note",text:"Possible match. It was kept separate because the match was uncertain."}),j({label:"review possible match",size:"dense",onClick:()=>X.review(h)})]))}let ce=Ss(N.links,ue);ce&&_.push(ce),r.reportCount>1&&_.push(fe()),_.push(X.details),x.replaceChildren(..._),g.hidden=r.reportCount<=1,g.disabled=!0,F(),ae(K)};async function le(){let N=++c;try{let K=await ot(r.id);if(!P()||N!==c)return;f.replaceChildren(),l=!1,ne(K)}catch(K){if(N!==c)return;x.querySelector(".cxe-grouping-loading")?.remove(),V(K)}}g.addEventListener("click",async()=>{if(s||l||u.size===0||u.size>pn||u.size>=r.reportCount)return;let N=[...u];Q(!0),ke(g,!0),f.replaceChildren();try{let K=await Si(r.id,N,r.revision);r=K.created,C(K.created,[...K.sourceQueued?[]:[K.source.id],...K.createdQueued?[]:[K.created.id]],`moved ${N.length===1?"the report":"the reports"} to a new issue`)}catch(K){V(K)}finally{ke(g,!1),Q(!1)}}),a=Lt({eyebrow:"issue grouping",title:"merge or split",body:[S],footer:[E],size:"wide",variant:nt()?"bottom":"dialog",onClose:()=>{o=!1}}),a.panel.classList.add("cxe-sheet","cxe-grouping-sheet"),F(),le()}var Ln={connect:{label:"connect claude code to fix this",hint:"\u23CE"},"copy-line":{label:"copy for claude code",hint:"C"},"copy-prompt":{label:"copy fix prompt",hint:"C"},resolve:{label:"resolve",hint:"R"},reopen:{label:"reopen",hint:"R"},"review-pr":{label:"review pull request",hint:"P"},ship:{label:"mark fix shipped",hint:"S"}},Pp="Connect once and Claude Code can read this issue, its screenshots and console, then record its fix here.",Hp="Paste the prompt into your coding agent. It has the reports, steps and console.",Op="Paste it into Claude Code. It reads the reports, screenshots and console over MCP.";function Rt(e){if(!e)return null;try{return new URL(e).protocol==="https:"?e:null}catch{return null}}function Np(e){if(e.status==="resolved"||e.status==="dismissed")return"E";if(e.status==="raised")return"F";let t=e.fix;return t?.state==="shipped"?"D":t?.state==="proposed"?t.tests.some(n=>!n.passed)?"C-failed":"C":e.agent===null?"A-member":e.agent.kind==="none"?"A":"B"}function Ls(e){let t=Np(e),n=t==="C"||t==="C-failed"||t==="D"?Rt(e.fix?.prUrl):null,r={kind:t,primary:null,cardAction:null,blockAction:null,footer:[],copy:null,prUrl:n};switch(t){case"A":return{...r,primary:"connect",footer:["copy-prompt","resolve"],copy:Pp};case"A-member":return{...r,primary:"copy-prompt",footer:["resolve"],copy:Hp};case"B":return{...r,primary:"copy-line",footer:["resolve"],copy:Op};case"C":case"C-failed":return{...r,primary:n?"review-pr":"ship",cardAction:n?"ship":null,footer:["copy-prompt","resolve"]};case"D":return{...r,primary:"resolve"};case"E":return{...r,blockAction:"reopen"};case"F":return{...r,footer:["resolve"]}}}function As(e){let t=e.tests.length;if(t===0)return null;let n=e.tests.filter(r=>!r.passed).length;return{passed:t-n,failed:n,total:t}}function Cs(e){if(!e)return null;try{let t=/^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/.exec(new URL(e).pathname);return t?`${t[1]}/${t[2]}#${t[3]}`:null}catch{return null}}var Co="testosaurus.promptStyle";function An(){try{let e=window.localStorage.getItem(Co);return e||null}catch{return null}}function Rs(e){try{e===null?window.localStorage.removeItem(Co):window.localStorage.setItem(Co,e)}catch{return}}var Ms=409,_p="cxe-sheet",Dp="Enter an http or https address.",Ro=new Set,Cn=null;function Ps(e){return e.ref.revision??e.data.submission.issue?.revision??void 0}function $p(e){try{let t=new URL(e.trim()).protocol;return t==="http:"||t==="https:"}catch{return!1}}function zp(e){return e.distill_state!=="skipped"?!1:e.distill_error==="ai_daily_cap"?wn(Date.now())===wn(e.issue?.lastSeenAt??e.created_at):e.distill_error==="ai_disabled"?Oe().find(t=>t.id===e.projectId)?.distill_enabled===!1:!1}function Rn(e,t,n){t.onChanged({submissionId:e.ref.submissionId,issueId:e.ref.issueId,kind:n})}async function Bp(e,t){let n=e.ref.submissionId;if(!Ro.has(n)){Ro.add(n);try{(await Xt(n,Ps(e))).queued===!1?t.toast("The analysis wasn't queued. Try again in a moment.","error"):t.toast("analysis requested","done"),Rn(e,t,"analysis")}catch(r){if(r instanceof W){t.onAuthError();return}t.toast(Me(r),"error"),r instanceof qe&&r.status===Ms&&Rn(e,t,"analysis")}finally{Ro.delete(n)}}}function Fp(e,t,n){let r=null,o=t(()=>r?.close());r=Lt({title:e,eyebrow:n,body:[o],size:"wide",variant:nt()?"bottom":"dialog"}),r.panel.classList.add(_p)}function jp(e,t){Is({submission:e.data.submission,host:t,changed:()=>Rn(e,t,"grouping")})}function qp(e,t){let n=bn(),{signal:r}=e;if(Cn?.signal===r&&Cn.gen===n)return;let o={signal:r,gen:n};Cn=o;let a=()=>r.aborted||n!==bn(),s=e.data.submission,l={id:s.id,projectId:s.projectId,distilled:!!s.distilled};Ne(_e.codingRuns).then(({buildCodingPanel:c})=>{a()||Fp("Run a fix in GitHub",d=>c(l,()=>t.onAuthError(),d,e.guidance??void 0),"beta")},c=>{a()||(c instanceof jt?t.toast(c.message,"error",{action:{label:"reload",run:Aa}}):t.toast("Couldn't open the fix panel. Try again.","error"))}).finally(()=>{Cn===o&&(Cn=null)})}function Kp(e,t){lt({eyebrow:"delete report",title:"Delete this report?",body:[i("p",{text:"The report, its screenshot and replay are removed. This can't be undone."})],tone:"danger",labels:{close:"Close",cancel:"cancel",confirm:"delete report",actionFailed:"Could not delete the report."},onConfirm:async()=>{try{await Li(e.ref.submissionId)}catch(n){if(n instanceof W){t.onAuthError();return}throw new Error(Me(n))}t.toast("deleted the report","done"),Rn(e,t,"deleted")}})}function Up(e,t){let n=null,r=$e({id:"cxe-link-url",name:"url",type:"url",label:"issue URL",placeholder:"https://github.com/you/app/issues/1",autocomplete:"off",validate:s=>$p(s)?null:Dp}),o=j({label:"link issue",variant:"primary",type:"submit"}),a=et({fields:[r],submit:o,ariaLabel:"link an existing issue",successText:null,onAuthError:()=>{t.onAuthError(),n?.close()},onSubmit:async s=>{let l=s.url.trim();try{await St(e.ref.submissionId,"raised",l,Ps(e))}catch(d){if(d instanceof qe&&d.status===Ms){n?.close(),Mn(t,d,e.ref);return}throw d}n?.close();let c=Rt(l);t.toast("linked the issue","done",c?{action:{label:"open",run:()=>window.open(c,"_blank","noopener,noreferrer")}}:void 0),Rn(e,t,"raised")}});n=lt({eyebrow:"link an issue",title:"Link an existing issue",size:"form",body:[i("p",{text:"Paste the address of an issue you already filed in GitHub, Linear or another tracker. This report is then marked as sent and links to that issue."}),a.root],labels:{close:"Close",cancel:"cancel",confirm:"link issue",actionFailed:"Could not link the issue."},onConfirm:()=>{}}),n.confirmButton.remove()}function Gp(e,t){if(e.roles.length===0)return null;let n=An(),r=e.roles.find(s=>s.slug===n)??null,o=(s,l)=>()=>{Rs(s),t.toast(`prompt style: ${l}`,"done")},a=(s,l,c)=>({id:s,label:l,...c===(r?.slug??null)?{tag:"current"}:{},run:o(c,l)});return{id:"prompt-style",label:`prompt style: ${r?.label??"default"}`,items:[a("prompt-style-default","default",null),...e.roles.map(s=>a(`prompt-style-${s.slug}`,s.label,s.slug))]}}function Mo(e,t,n){let{ref:r}=e,o=[],a=!(r.status==="raised"&&!r.issueId);a&&e.trackers.github&&o.push({id:"send-github",label:"send to GitHub",hint:"T",run:()=>{n.sendToTracker(r,"github")}}),a&&e.trackers.linear&&o.push({id:"send-linear",label:"send to Linear",...e.trackers.github?{}:{hint:"T"},run:()=>{n.sendToTracker(r,"linear")}}),r.status!=="raised"&&o.push({id:"link-issue",label:"link an existing issue\u2026",run:()=>Up(e,t)}),(r.status==="new"||r.status==="raised")&&o.push({id:"dismiss",label:"dismiss",run:()=>{n.dismiss(r)}}),(r.status==="resolved"||r.status==="dismissed"||r.status==="raised")&&o.push({id:"reopen",label:"reopen",run:()=>{n.reopen(r)}}),o.push({id:"copy-link",label:"copy link",run:()=>{n.copyLink(r)}});let s=Gp(e,t);return s&&o.push(s),!e.analysisRunning&&!zp(e.data.submission)&&o.push({id:"re-analyse",label:"re-analyse",run:()=>{Bp(e,t)}}),e.data.submission.issue&&o.push({id:"merge-split",label:"merge or split\u2026",run:()=>jp(e,t)}),e.codingWorkflow&&o.push({id:"run-fix",label:"run a fix in GitHub",tag:"beta",run:()=>qp(e,t)}),o.push({id:"delete",label:"delete this report\u2026",danger:!0,run:()=>Kp(e,t)}),o}function Wp(e){let t=[],n=vt(e.createdAt);n&&t.push(`received ${n}`);let r=Ze(e.context.url);r&&t.push(r);let o=Ar(e.context.userAgent);o&&t.push(o);let a=Cr(e.context);return a&&t.push(a),t.join(" \xB7 ")}function Po(e){let{signal:t}=e,n=e.detail,r=[...n.occurrences],o=n.nextCursor,a=0,s=!1,l=i("p",{class:"ui-eyebrow"}),c=i("div",{class:"cxe-reports-head"},[l,i("span",{class:"cxe-reports-sort",text:"newest first"})]),d=i("ul",{class:"cxe-report-list"}),p=i("div",{class:"cxe-reports-more"}),m=i("section",{class:"cxe-reports","aria-label":"reports in this issue"},[c,d,p]),u=()=>{m.getRootNode().querySelector(".cxe-evidence-caption")?.focus()},x=v=>{let g=tn(v.raw),L=g.text.trim(),E=i("li",{class:"cxe-report"}),P=i("p",{class:L===""?"cxe-report-text cxe-report-text-empty":"cxe-report-text",text:L===""?"No written feedback.":L});E.append(P),g.tags.length>0&&E.append(i("div",{class:"cxe-report-tags"},g.tags.map(Q=>Ye(Q,"tag"))));let q=Wp(v);q&&E.append(i("p",{class:"cxe-report-meta",text:q})),v.groupingReason&&v.id!==n.issue.representativeSubmissionId&&E.append(i("p",{class:"cxe-report-reason",text:`grouped because: ${v.groupingReason}`}));let F=vt(v.createdAt),U=j({label:"show its evidence",variant:"link",size:"dense",ariaLabel:F?`show its evidence for the report received ${F}`:"show its evidence",onClick:()=>{e.onShowEvidence(v.id),u()}});return E.append(i("div",{class:"cxe-report-actions"},[U])),E},k=v=>{if(p.replaceChildren(),v){let g=i("p",{class:"cxe-reports-failure",text:"Couldn't load more reports."});g.setAttribute("role","alert"),g.append(" ",j({label:"retry",variant:"link",size:"dense",onClick:()=>{S()}})),p.append(g);return}o!==null&&p.append(j({label:"load more reports",variant:"secondary",size:"dense",onClick:()=>{S()}}))},f=()=>{l.textContent=`reports in this issue \xB7 ${n.issue.reportCount}`,d.replaceChildren(...r.map(x)),k(!1)};async function S(){if(s||o===null||t.aborted)return;s=!0;let v=a,g=p.querySelector("button");g&&ke(g,!0);try{let L=await ot(n.issue.id,o);if(t.aborted||v!==a)return;let E=new Set(r.map(q=>q.id)),P=L.occurrences.filter(q=>!E.has(q.id));r=[...r,...P],o=L.nextCursor,d.append(...P.map(x)),k(!1)}catch(L){if(t.aborted||v!==a)return;if(L instanceof W){g&&ke(g,!1),e.onAuthError();return}k(!0)}finally{v===a&&(s=!1)}}return f(),{element:m,update:v=>{t.aborted||(a+=1,s=!1,n=v,r=[...v.occurrences],o=v.nextCursor,f())}}}var Vp="This issue changed since you opened it. Reload it and try again.",Yp="Couldn't copy. Select the text instead.",Xp="Copying needs an issue. This report is still being grouped.",Jp="Save or discard your notes first, then copy the prompt.",Qp="Connect GitHub or Linear to send issues.",Oo=new WeakMap;function Os(e,t,n){let r=Oo.get(e)??new Map;return Oo.set(e,r),r.set(t,n),()=>{r.get(t)===n&&r.delete(t)}}function Mn(e,t,n){if(t instanceof W){e.onAuthError();return}if(t instanceof qe&&t.status===409){e.toast(Vp,"error",{action:{label:"reload",run:()=>e.onChanged({submissionId:n.submissionId,issueId:n.issueId,kind:"status"})}});return}e.toast(Me(t),"error")}async function Ho(e,t){try{return await navigator.clipboard.writeText(t),!0}catch{return e.toast(Yp,"error"),!1}}function Zp(e){let t=e.agent();return t!==null&&(t.kind==="active"||t.kind==="idle"||t.kind==="ready")}function Hs(e){window.open(e,"_blank","noopener,noreferrer")}function eu(e,t){let n=sr(t),r=e==="github"?"GitHub":"Linear";if(!n||n.destination==="tracker")return`sent to ${r}`;let o=n.label.slice(n.destination.length).trim();return o?`sent to ${r} \xB7 ${o}`:`sent to ${r}`}function Ns(e){let t=u=>Ue({id:u.submissionId,issue_id:u.issueId}),n=(u,x)=>e.onChanged({submissionId:u.submissionId,issueId:u.issueId,kind:x}),r=async(u,x)=>{try{return await x()}catch(k){return Mn(e,k,u),!1}},o=u=>r(u,async()=>{let x=u.revision;return x===null&&u.issueId&&(x=(await mt(u.submissionId)).issue?.revision??null),await St(u.submissionId,"new",void 0,x??void 0),e.toast(`reopened ${t(u)}`,"done"),n(u,"status"),!0}),a=(u,x)=>r(u,async()=>{let k=await St(u.submissionId,x,void 0,u.revision??void 0),f=u.status==="new"?{action:{label:"undo",hint:"U",key:"u",run:()=>{o({...u,status:x,revision:k.issue?.revision??null})}}}:void 0;return e.toast(`${x} ${t(u)}`,"done",f),n(u,"status"),!0}),m={resolve:u=>a(u,"resolved"),reopen:o,dismiss:u=>a(u,"dismissed"),copyPrompt:u=>r(u,async()=>{if(!u.issueId)return e.toast(Xp),!1;if(Zp(e))return await Ho(e,`Fix Testosaurus issue ${u.issueId} and record the fix with record_fix.`)?(e.toast("copied the line for claude code","done"),!0):!1;if(Oo.get(m)?.get(u.issueId)?.getState().dirty)return e.toast(Jp),!1;let x=await Xn(u.issueId),k=An(),f=k&&x.roles.some(v=>v.slug===k)?k:void 0,S=await ea(u.issueId,x.guidance.revision,f);return await Ho(e,S.prompt)?(e.toast("copied the fix prompt","done"),!0):!1}),markShipped:u=>r(u,async()=>!u.issueId||u.fixState!=="proposed"?!1:(await us(u.issueId,{expectedRevision:u.revision??void 0}),e.toast(`fix shipped \xB7 ${t(u)}`,"done"),n(u,"fix"),!0)),openPullRequest:u=>r(u,async()=>{if(!u.issueId)return!1;let x=Rt((await Lr(u.issueId)).fixes[0]?.prUrl);return x?(Hs(x),!0):!1}),sendToTracker:(u,x)=>r(u,async()=>{let k=e.projectId()??(await mt(u.submissionId)).projectId,f=await ko(k);if(!f.github&&!f.linear)return e.toast(Qp,void 0,{action:{label:"open integrations",run:()=>e.go({page:"settings",section:"integrations"})}}),!1;let S=x??(f.github?"github":"linear");if(!f[S])return!1;let v=await Di(u.submissionId,S),g=Rt(v.url);return e.toast(eu(S,v.url),"done",g?{action:{label:"open",run:()=>Hs(g)}}:void 0),n(u,"raised"),!0}),copyLink:u=>r(u,async()=>await Ho(e,e.issueHref(u.submissionId))?(e.toast("copied the link","done"),!0):!1)};return m}var tu="AI analysis is running. This report updates when it finishes.",nu="A report was removed after this summary was written, so it may not match the remaining reports.",_s=160;function Mt(e){let t=e.distill_state??e.issue?.distillState;return t==="pending"||t==="processing"}function Ds(e){let t=e.submission.raised_ref??e.detail?.links.find(r=>r.url)?.url??null,n=sr(t);return!n||n.destination==="tracker"?{destination:"tracker",number:null,href:n?.href??null}:{destination:n.destination,number:n.label.slice(n.destination.length).trim()||null,href:n.href}}function $s(e){let{submission:t}=e,n=t.issue,r=t.distilled,o=i("div",{class:"cxs-meta"}),a=Et(r?.severity);if(a){let l=dt(a);a==="critical"&&l.classList.add("cxs-chip"),o.append(l)}r?.category&&o.append(Ye(r.category)),n&&o.append(i("span",{class:"cxs-count",text:ge(n.reportCount,"report")}));let s=Ze(t.context?.url);return s&&o.append(i("span",{class:"cxs-path",text:s})),o.append(i("span",{class:"cxs-dates",text:n?`first seen ${Ge(n.createdAt)} \xB7 last report ${Ge(n.lastSeenAt)}`:`received ${Ge(t.created_at)}`})),o}function ru(e){let t=(e??"").replace(/^\[[^\]]*\]\s*/,"").trim().replace(/[.!?]+$/,"");return t===""?"AI analysis failed.":`AI analysis failed: ${t.length>_s?`${t.slice(0,_s).trimEnd()}\u2026`:t}.`}function ou(e,t){return e==="ai_credit_exhausted"?{message:"Not enough AI credit is left this month, included or prepaid, to analyse this report. Add credit or wait for the monthly reset, then re-analyse.",action:{label:"open billing & usage",id:"open-billing",run:t.openBilling}}:e==="ai_daily_cap"?{message:"This workspace reached its daily AI analysis limit. Analysis resumes after 00:00 UTC."}:e==="ai_disabled"?t.isMember?{message:"AI analysis is off for this app. The workspace owner can turn it on."}:{message:"AI analysis is off for this app. Turn it on in AI analysis, then re-analyse.",action:{label:"open ai analysis",id:"open-ai",run:t.openAiSettings}}:e==="ai_gateway_missing"?{message:"AI analysis is not available on this server right now. The report and its evidence are here."}:{message:"AI analysis was skipped for this report. Re-analyse to request it."}}function iu(e){let{submission:t}=e.load,n=t.issue,r=t.distill_state??n?.distillState??null,o=t.distill_error??n?.distillError??null,a={label:"re-analyse",id:"reanalyse",run:e.reanalyse};return r==="pending"||r==="processing"?t.distilled?null:{message:tu}:r==="failed"?{message:ru(o),action:a}:r==="skipped"?ou(o,e):t.distilled&&n?.analysisOutdated?{message:nu,action:a}:null}function au(e,t){let n=e.action,r=n?j({label:n.label,variant:"secondary",size:"dense"}):void 0;return r&&n&&(r.dataset.action=n.id,r.addEventListener("click",()=>n.run(r))),ar({message:e.message,action:r,live:t})}function zs(e){let{submission:t}=e.load,n=t.distilled,r=i("section",{class:"cxs-summary"});if(n){let a=t.issue?.reportCount??1,s=i("div",{class:"cxs-eyebrow-row"},[i("p",{class:"ui-eyebrow",text:`ai summary \xB7 from ${ge(a,"report")}`})]);Mt(t)&&s.append(i("span",{class:"cxs-analysing",text:"analysing\u2026"}));let l=i("div",{class:"cxs-prose"});l.append(dn(n.summary)),r.append(s,l)}let o=iu(e);return o&&r.append(au(o,e.live)),r.childElementCount>0?r:null}function Bs(e){let t=e.submission.distilled;if(!t)return null;let n=[],r=t.steps??[];if(r.length>0){let a=i("ol",{class:"cxs-list"});for(let s of r){let l=i("li");l.append(dn(s)),a.append(l)}n.push(i("section",{class:"cxs-steps"},[i("p",{class:"ui-eyebrow",text:"steps to reproduce"}),a]))}let o=t.suggested_cause?.trim()??"";if(o!==""&&o.toLowerCase()!=="none"){let a=i("div",{class:"cxs-prose"});a.append(dn(o)),n.push(i("section",{class:"cxs-cause"},[i("p",{class:"ui-eyebrow",text:"suggested cause"}),a]))}return n.length===0?null:i("div",{class:"cxs-analysis"},n)}function qt(e,t,n,r){let o=Ln[e];if(e==="review-pr"&&t.prUrl){let s=Ve({label:o.label,href:t.prUrl,variant:n,hint:o.hint,external:!0});return s.querySelector(".ui-btn-label")?.append(" ",i("span",{"aria-hidden":"true",text:"\u2197"})),s.dataset.action=e,s}let a=j({label:o.label,variant:n,hint:o.hint});return a.dataset.action=e,a.addEventListener("click",()=>r(e,a)),a}function su(e){let{plan:t,agent:n}=e,r=i("div",{class:"cxs-block-head"},[i("p",{class:"ui-eyebrow",text:t.kind==="B"?"agent":"fix it"})]);t.kind==="B"&&n&&r.append(zt(n));let o=i("div",{class:"cxs-block cxs-block-plain","data-state":t.kind},[r,i("p",{class:"cxs-block-copy",text:t.copy??""})]);return!e.compact&&t.primary&&o.append(i("div",{class:"cxs-block-actions"},[qt(t.primary,t,"primary",e.invoke)])),o}function Hr(e,t){let n=i("div",{class:`loop-line ${e}`.trim()});return n.append(...t),n}function No(e,t="fix-glyph"){return i("span",{class:t,"aria-hidden":"true",text:e})}function lu(e){let{plan:t,load:n}=e,r=n.fixes[0],o=t.kind==="D",a=on({size:16}).element,s=i("div",{class:"loop-head"});s.append(a,i("span",{class:"loop-eyebrow",text:"agent loop"}));let l=ct(r.keyClient,r.keyName??r.userName);l&&s.append(i("span",{class:"loop-agent",text:l}));let c=[],d=Cs(t.prUrl),p=[No("\u2713")," ",i("span",{class:"fix-word",text:o?"fix shipped":"fix proposed"})];r.commit&&p.push(` \xB7 commit ${r.commit.slice(0,7)}`),d&&p.push(" \xB7 pull request ",i("span",{class:"cxs-pr",text:d})),c.push(Hr("",p));let m=As(r);m&&m.failed>0?c.push(Hr("fix-checks fix-checks-failed",[No("\u2717","fix-glyph fix-glyph-failed"),` ${m.failed} of ${m.total} checks failed`])):m&&c.push(Hr("fix-checks",[No("\u2713"),` ${m.passed} of ${m.total} checks passed`]));let u=r.tests.find(k=>k.note);u&&c.push(Hr("loop-test",["$ ",i("span",{class:"loop-cmd",text:u.command}),"  ",i("span",{class:"loop-note",text:u.note??""})]));let x=i("div",{class:"cxs-block loop-card","data-state":t.kind},[s,i("div",{class:"loop-log"},c)]);if(r.summary.trim()!==""){let k=i("div",{class:"loop-summary"});k.append(dn(r.summary)),x.append(k)}if(!e.compact){let k=i("div",{class:"loop-actions"});t.primary&&k.append(qt(t.primary,t,"primary",e.invoke)),t.cardAction&&k.append(qt(t.cardAction,t,"secondary",e.invoke)),k.append(i("span",{class:"loop-recorded",text:`recorded ${Ge(r.createdAt)}, ${rn(r.createdAt)}`})),x.append(k)}return x}function cu(e){let{plan:t,load:n}=e,r=n.submission.status==="dismissed"?"dismissed":"\u2713 resolved",o=i("div",{class:"cxs-block cxs-block-line","data-state":t.kind},[i("p",{class:"cxs-state-line",text:r})]);return t.blockAction&&o.append(qt(t.blockAction,t,"secondary",e.invoke)),o}function du(e){let t=Ds(e.load),n=`sent to ${t.destination}${t.number?` \xB7 ${t.number}`:""}`,r=i("p",{class:"cxs-state-line"});if(t.href){let o=i("a",{class:"cxs-link",href:t.href,target:"_blank",rel:"noopener noreferrer"});o.append(`${n} \u2197`),r.append(o)}else r.append(n);return i("div",{class:"cxs-block cxs-block-line","data-state":e.plan.kind},[r])}function Fs(e){switch(e.plan.kind){case"A":case"A-member":case"B":return su(e);case"C":case"C-failed":case"D":return lu(e);case"E":return cu(e);case"F":return du(e)}}var js="cxs-more";function qs(e,t){return[e.kind,e.primary,e.cardAction,e.footer.join(","),e.prUrl??"",t?"compact":"wide"].join("|")}function pu(e,t){return[...e.plan.cardAction?[e.plan.cardAction]:[],...e.plan.footer].map(r=>({id:r,label:Ln[r].label,hint:Ln[r].hint,run:()=>e.invoke(r,t())}))}function uu(e){let t=j({label:"keys",variant:"ghost",ariaLabel:"keyboard shortcuts"});return t.dataset.action="keys",t.prepend(Te("?")," "),t.addEventListener("click",()=>e.openKeys(t)),t}function Ks(e){let{plan:t,compact:n}=e,r=i("div",{class:"cxs-footer-row","data-compact":String(n),role:"group","aria-label":"issue actions"});if(n){let a=t.primary?qt(t.primary,t,"primary",e.invoke):null;a&&(a.classList.add("cxs-footer-primary"),r.append(a));let s=bo({id:js,label:a?"\u22EF":"more \u22EF",ariaLabel:"more",variant:"secondary",items:()=>[...pu(e,()=>s.button),...e.moreItems()]});return s.button.dataset.action="more",s.root.classList.add(a?"cxs-more-compact":"cxs-more-solo"),r.append(s.root),r}for(let a of t.footer)r.append(qt(a,t,"secondary",e.invoke));let o=bo({id:js,label:"more \u22EF",ariaLabel:"more",items:e.moreItems});return o.button.dataset.action="more",r.append(o.root,i("span",{class:"cxs-spacer"}),uu(e)),r}var fu=[["Saved \xB7 ready for a proposal or external agent prompt.","Saved \xB7 your agent reads these notes."],["Unsaved \xB7 save or discard before copying or starting a fix.","Unsaved \xB7 save or discard these notes."],["Not loaded \xB7 retry to continue.","Notes not loaded \xB7 retry to continue."],["Developer guidance could not be loaded","Couldn't load the notes."],["Could not load guidance. Please retry.","Couldn't load the notes. Try again."],["This issue was merged. Guidance on the current issue","This issue was merged. Notes on the current issue"],["not applied to new runs","not used by new runs"]],mu=/guidance/gi,xu="textarea, pre, script, style";function _o(e){let t=e;for(let[n,r]of fu)t.includes(n)&&(t=t.replace(n,r));return t.replace(mu,n=>n[0]==="G"?"Notes":"notes")}function Us(e,t){for(let n of Array.from(e.childNodes))n.nodeType===3?t.push(n):n.nodeType===1&&Us(n,t)}function gu(e){let t=[];Us(e,t);for(let n of t){if(n.parentElement?.closest(xu))continue;let r=n.nodeValue??"",o=_o(r);o!==r&&(n.nodeValue=o)}}function vu(e){for(let t of[e,...e.querySelectorAll("[aria-label], [placeholder]")])if(!t.matches("textarea"))for(let n of["aria-label"]){let r=t.getAttribute(n);r!==null&&_o(r)!==r&&t.setAttribute(n,_o(r))}}function Gs(e){let t=()=>{gu(e),vu(e)};if(t(),typeof MutationObserver>"u")return()=>{};let n=new MutationObserver(t);return n.observe(e,{childList:!0,subtree:!0,characterData:!0}),()=>n.disconnect()}var Ws=["meta","action","summary","analysis","notes","evidence","reports"],hu=new Set(["copy-line","copy-prompt"]),Zs=["(max-width: 899px)","(pointer: coarse)"],bu=4e3,yu=15e3,wu=18e4,ku=1.5,Su="Analysis finished.",Eu=50,Tu="Your agent reads these with the issue. Editing notes doesn't use AI analysis.",Iu="e.g. keep the draft in localStorage, the API change ships separately",Lu="notes history",Vs="data-quiet-focus";function el(e){let n=e.getRootNode().activeElement;try{return n instanceof HTMLElement&&n.matches(":focus-visible")}catch{return!1}}function Or(e,t=el(e)){if(t){e.focus();return}e.setAttribute(Vs,""),e.addEventListener("blur",()=>e.removeAttribute(Vs),{once:!0}),e.focus({focusVisible:!1})}function Ys(e){if(e==="phone")return!0;try{return Zs.some(t=>window.matchMedia(t).matches)}catch{return!1}}function Xs(e){let t=e.issue;return JSON.stringify([e.distill_state,e.distill_error,e.distilled,e.status,e.raised_ref,e.groupingReason,t?.id,t?.revision,t?.status,t?.distillState,t?.distillError,t?.reportCount,t?.analysisOutdated])}function Au(e){return Ue({id:e.submission.id,issue_id:e.submission.issue?.id??null})}function Js(e){return Xe({title:e.submission.distilled?.title??null,raw_preview:e.submission.raw})}function Qs(e){let{submission:t}=e;return{submissionId:t.id,issueId:t.issue?.id??null,revision:t.issue?.revision??null,status:t.status,fixState:e.fixes[0]?.state??null,prUrl:Rt(e.fixes[0]?.prUrl),loadFailed:!1}}function Cu(e){return{submissionId:e,issueId:null,revision:null,status:"",fixState:null,prUrl:null,loadFailed:!0}}function Nr(e){let{host:t,actions:n,regions:r,layout:o}=e;r.content.classList.add("cxs-content"),r.content.dataset.layout=o;let a=new AbortController,s=new Map,l=i("div",{class:"sr-only",role:"status","data-section":"status"}),c=!1,d=null,p=0,m,u=new WeakSet,x=!1,k=Ys(o),f="",S=null,v=null,g=null,L=null,E,P=!1,q=0,F=null,U=!1,Q=A=>(A==="evidence"||A==="reports")&&r.side?r.side:r.content,V=(A,z)=>{let B=s.get(A);if(z===null){B?.remove(),s.delete(A);return}if(z.dataset.section=A,B===z)return;let te=Q(A);if(B&&B.parentElement===te)B.replaceWith(z);else{B?.remove();let Pe=null;for(let be of Ws.slice(Ws.indexOf(A)+1)){let Le=s.get(be);if(Le&&Le.parentElement===te){Pe=Le;break}}te.insertBefore(z,Pe)}s.set(A,z)},ae=()=>d?Qs(d):U?Cu(e.submissionId):null,oe=A=>Ls({status:A.submission.status,fix:A.fixes[0]??null,agent:t.agent()}),pe=()=>{let A=d;if(!A)return[];let z={ref:Qs(A),data:{submission:A.submission,detail:A.detail},trackers:A.trackers,codingWorkflow:A.codingWorkflow,roles:A.roles,guidance:L?.controller??null,analysisRunning:Mt(A.submission),signal:a.signal};try{return Mo(z,t,n)}catch(B){return console.error("issue more menu failed",B),[]}},C=async(A,z,B)=>{x=!0,ke(A,!0);let te=!1;try{te=await B()}finally{x=!1,ke(A,!1)}te&&hu.has(z)&&A.isConnected&&xa(A)},Y=(A,z)=>{let B=ae();if(!(!B||x||c))switch(A){case"connect":t.go({page:"settings",section:"agent"});return;case"copy-line":case"copy-prompt":C(z,A,()=>n.copyPrompt(B));return;case"resolve":C(z,A,()=>n.resolve(B));return;case"reopen":C(z,A,()=>n.reopen(B));return;case"ship":C(z,A,()=>n.markShipped(B))}},T=async A=>{let z=d,B=ae();if(!(!z||!B||x||Mt(z.submission))){x=!0,ke(A,!0);try{(await Xt(B.submissionId,z.submission.issue?.revision)).queued===!1&&t.toast("Analysis was not queued. Try again.","error"),t.onChanged({submissionId:B.submissionId,issueId:B.issueId,kind:"analysis"})}catch(te){Mn(t,te,B)}finally{x=!1,ke(A,!1)}}},M=A=>{let B=r.content.getRootNode().activeElement;return B instanceof HTMLElement&&A.some(te=>te?.contains(B))?B:null},D=A=>{let z=M([s.get("action"),r.footer]),B=z?.dataset.action??"",te=z?el(z):!1;if(A(),!z||z.isConnected)return;let Pe=[s.get("action"),r.footer],be=ze=>{for(let ye of Pe){let We=ye?.querySelector(`[data-action="${ze}"]`);if(We)return We}return null},Le=be(B)??be("more");Le?Le.focus():Or(r.heading,te)},ie=A=>{V("action",Fs({load:A,plan:oe(A),agent:t.agent(),compact:k,invoke:Y}))},fe=(A,z)=>{let B=oe(A),te=qs(B,k);!z&&te===f||(f=te,r.footer.replaceChildren(Ks({plan:B,compact:k,invoke:Y,openKeys:Pe=>t.openKeySheet(Pe),moreItems:pe})))},ue=A=>{let z=A.submission.issue?.id??null;if(L&&L.issueId===z)return;L?.unbind();let B=i("section",{class:"cxs-notes"},[i("div",{class:"cxs-notes-head"},[i("p",{class:"ui-eyebrow",text:"notes for your agent"}),i("span",{class:"cxs-hint",text:Tu})])]),te=null,Pe=()=>{};if(z){let be=ta(z,()=>t.onAuthError());be.element.removeAttribute("aria-label"),be.element.querySelector("details.guidance-notes")?.setAttribute("open","");let Le=be.element.querySelector("textarea");Le?.setAttribute("aria-label","notes for your agent"),Le?.setAttribute("placeholder",Iu),be.element.querySelector("details.guidance-notes > p")?.setAttribute("hidden","");let ze=be.element.querySelector("details.guidance-history > summary");ze&&(ze.textContent=Lu),B.append(be.element),te=be;let ye=Os(n,z,be),We=Gs(be.element);Pe=()=>{We(),ye()}}else B.append(i("p",{class:"cxs-muted",text:"Notes become available once this report is grouped into an issue."}));V("notes",B),L={issueId:z,controller:te,unbind:Pe}},ve=A=>{let z={submission:A.submission,detail:A.detail};S||(S=new AbortController);let B=S.signal;v?v.update(z):(v=Ao({data:z,root:r.content.getRootNode(),signal:B,onAuthError:()=>t.onAuthError()}),V("evidence",v.element)),A.detail?g?g.update(A.detail):(g=Po({detail:A.detail,signal:B,onShowEvidence:te=>v?.showReport(te),onAuthError:()=>t.onAuthError()}),V("reports",g.element)):g&&(V("reports",null),g=null)},ne=()=>{S?.abort(),S=null,v=null,g=null,L?.unbind(),L=null},le=()=>{window.clearTimeout(E),E=void 0,P=!1,q+=1,F&&document.removeEventListener("visibilitychange",F),F=null},N=()=>{let A=d;if(!A||!Mt(A.submission)){le();return}if(P)return;P=!0,q+=1;let z=q,B=Date.now(),te=bu,Pe=()=>!c&&P&&z===q,be=async()=>{if(E=void 0,!Pe())return;if(document.visibilityState==="hidden"){F=()=>{document.visibilityState!=="hidden"&&(document.removeEventListener("visibilitychange",F),F=null,be())},document.addEventListener("visibilitychange",F);return}let Le=null;try{Le=await mt(e.submissionId)}catch(We){if(We instanceof W){le(),c||t.onAuthError();return}}if(!Pe())return;Le&&d&&Xs(Le)!==Xs(d.submission)&&await I(Le);let ze=d;if(!Pe()||!ze||!Mt(ze.submission)){le();return}let ye=Math.min(yu,Math.round(te*ku));if(Date.now()-B+ye>wu){le();return}te=ye,E=window.setTimeout(()=>{be()},te)};E=window.setTimeout(()=>{be()},te)},K=()=>{let A=t.appName()??"this app",z=j({label:"back to the inbox",variant:"primary",onClick:()=>e.close()});return Ke({heading:"Issue not found",body:`No issue has the ID ${e.label} in ${A}. It may have been deleted, or it belongs to another app.`,action:z,headingLevel:3})},X=()=>{ne(),le(),s.clear(),f="",r.content.replaceChildren(),r.side?.replaceChildren(),r.footer.replaceChildren()},_=()=>{X(),d=null,r.heading.textContent=e.label,r.content.append(K()),e.onShown?.()},ce=A=>{let z=d;z===null&&(X(),r.content.prepend(l)),d=A,r.heading.textContent=Js(A),V("meta",$s(A)),D(()=>{ie(A),fe(A,!1)}),V("summary",zs({load:A,isMember:t.isMember(),openBilling:()=>t.go({page:"settings",section:"billing"}),openAiSettings:()=>t.go({page:"settings",section:"ai"}),reanalyse:B=>{T(B)},live:z!==null})),V("analysis",Bs(A)),ue(A);try{ve(A)}catch(B){console.error("issue parts failed to mount",B)}window.clearTimeout(m),l.textContent="",z&&Mt(z.submission)&&!Mt(A.submission)&&(A.submission.distill_state??A.submission.issue?.distillState)==="done"&&(m=window.setTimeout(()=>{c||(l.textContent=Su)},Eu)),e.onShown?.(),N()},h=()=>{c||d||(U=!0)},R=A=>{if(!(c||u.has(A))){if(U=!1,A.kind==="auth"){X(),d=null;return}if(A.kind==="missing"){_();return}ce(A.load)}},w=async()=>{p+=1;let A=p;try{let z=await So({id:e.submissionId,isMember:t.isMember()});return A!==p&&u.add(z),z}catch(z){if(z instanceof W)return c||t.onAuthError(),{kind:"auth"};throw z}};async function I(A){if(c)return;p+=1;let z=p,B;try{B=await So({id:e.submissionId,isMember:t.isMember(),submission:A})}catch(te){if(c||z!==p)return;te instanceof W?t.onAuthError():t.toast(Me(te),"error");return}c||z!==p||R(B)}let J=()=>{let A=Ys(o);if(A===k)return;k=A;let z=d;z&&D(()=>{ie(z),fe(z,!0)})},se=()=>{c||(c=!0,a.abort(),window.clearTimeout(m),le(),ne(),e.onDestroy?.())},he={ref:ae,displayId:()=>d?Au(d):e.label,title:()=>d?Js(d):null,reload:()=>{I()},focusHeading:()=>Or(r.heading),destroy:se};if(o!=="phone")for(let A of Zs)Bt(A,J,a.signal);return e.signal.aborted?se():e.signal.addEventListener("abort",se,{once:!0}),{view:he,load:w,apply:R,markFailed:h,destroy:se}}var Ru="This is on Testosaurus's side, not your connection.",Mu=500;function un(e){return e instanceof qe&&e.status>=Mu?Ru:null}function tl(e,t,n){return{label:r=>n.labelOf(r),render:async(r,o,a)=>{o.header.append(j({label:"open full page",variant:"ghost",size:"dense",onClick:()=>n.openFullPage(r)})),a.addEventListener("abort",()=>n.onView(null),{once:!0});let s=null,l=()=>{let m=s?.view.displayId();if(!m)return;let u=o.header.querySelector(".cx-pane-id");u&&u.textContent!==m&&(u.textContent=m),o.header.closest("aside")?.setAttribute("aria-label",`Issue ${m}`)};s=Nr({layout:"pane",submissionId:r,label:n.labelOf(r),host:e,actions:t,regions:{heading:o.heading,content:o.body,side:null,footer:o.footer},signal:a,close:()=>n.close(),onShown:l});let c=!1,d=null,p=async()=>{if(c)return;c=!0,d?.setRetrying(!0),o.body.setAttribute("aria-busy","true");let m;try{m=await s.load()}catch(u){if(c=!1,o.body.removeAttribute("aria-busy"),a.aborted)return;let x=d!==null;s.markFailed(),x||n.onView(s.view),d=tt({failureText:`Couldn't load ${n.labelOf(r)}.`,hintText:un(u)??ln},()=>{p()}),o.body.replaceChildren(d.element);return}c=!1,o.body.removeAttribute("aria-busy"),!a.aborted&&(d=null,o.body.replaceChildren(),s.apply(m),n.onView(s.view))};await p()}}}function nl(e){let t=i("button",{type:"button",class:"cxs-back cxs-bar-button"});return t.append(i("span",{"aria-hidden":"true",text:"\u2190"})," inbox"),t.addEventListener("click",()=>e.close()),t}function rl(e,t){let n=i("span",{class:"cxs-bar-hint"});return n.append(...e,` ${t}`),n}function ol(e,t,n,r){let o=i("button",{type:"button",class:"cxs-bar-button cxs-pager-button","aria-label":e});return o.append(i("span",{"aria-hidden":"true",text:t})),o.addEventListener("click",()=>n.move(r)),o}function Pu(e,t){let n=e.layout==="phone",r=i("span",{class:"cxs-bar-id",text:e.label}),o=i("span",{class:"cxs-bar-pos"}),a=i("header",{class:"cxs-bar","data-variant":n?"phone":"page"});if(n){let l=i("div",{class:"cxs-bar-center"},[r]),c=i("div",{class:"cxs-pager"},[ol("previous issue","\u2191",t,-1),ol("next issue","\u2193",t,1)]);a.append(nl(t),l,c)}else a.append(nl(t),r,i("span",{class:"cxs-bar-keys"},[rl([Te("K"),Te("J")],"prev / next issue"),rl([Te("esc")],"back to inbox")]));let s=l=>{r.textContent=l;let c=t.position();if(!c){o.remove();return}let d=n?"":t.sortLabel();o.textContent=`${c.index+1} of ${c.total}${d?` \xB7 ${d}`:""}`,o.isConnected||r.after(o)};return s(e.label),{element:a,sync:s}}function il(e,t,n,r,o,a){let s=i("h2",{class:"cxs-title",text:a.label});s.setAttribute("tabindex","-1");let l=i("div",{class:"cxs-content"}),c=i("div",{class:"cxs-col-main"},[s,l]),d=a.layout==="page"?i("div",{class:"cxs-col-side"}):null,p=i("footer",{class:"cxs-footer"}),m=Pu(a,o),u=i("div",{class:"cxs-page-body"},d?[c,d]:[c]),x=i("div",{class:"cxs-page","data-layout":a.layout},[m.element,u,p]);e.replaceChildren(x);let k=null,f=null,S=Nr({layout:a.layout,submissionId:t,label:a.label,host:n,actions:r,regions:{heading:s,content:l,side:d,footer:p},signal:a.signal,close:()=>o.close(),onShown:()=>m.sync(S.view.displayId()),onDestroy:()=>{k?.dispose(),x.remove()}});return a.signal.aborted||(k=Tt({container:l,shape:"pane",loadingLabel:`Loading ${a.label}\u2026`,failureText:`Couldn't load ${a.label}.`,get hintText(){return un(f)??ln},onFailure:v=>{f=v,S.markFailed()},load:()=>S.load(),render:v=>S.apply(v)}),k.run(),Or(s)),S.view}function _r(e){return{submissionId:e.id,issueId:e.issue_id??null,revision:e.issue_revision??null,status:e.status,fixState:e.fix_state??null}}function al(e){return Ns(e)}function sl(e,t,n){return tl(e,t,n)}function ll(e,t,n,r,o,a){return il(e,t,n,r,o,a)}var Hu={resolved:"resolving",dismissed:"dismissing",tracker:"sending"},Ou={resolved:"resolve",dismissed:"dismiss",tracker:"send"};function Dr(){return i("span",{class:"cxi-sep","aria-hidden":"true",text:"\xB7"})}function cl(e){let t=e.getRootNode(),n=t instanceof ShadowRoot||t instanceof Document?t.activeElement:null;return n!==null&&e.contains(n)}function dl(e){let t=new Set,n=!1,r=null,o=null,a=!1,s=i("div",{class:"cxi-bulk","aria-label":"Bulk actions"});s.setAttribute("role","group"),s.hidden=!0;let l=null,c=[],d=()=>{if(s.hidden=t.size===0,t.size===0){s.replaceChildren(),l=null,c=[];return}if(n&&l!==null&&s.contains(l)){l.textContent=r??`${t.size} selected`;for(let P of c)mo(P,!0);s.setAttribute("aria-busy","true");return}let f=i("span",{class:"cxi-bulk-count",text:r??`${t.size} selected`});f.setAttribute("role","status");let S=j({label:"resolve",variant:"secondary",size:"dense",hint:"R",id:"inbox-bulk-resolve",onClick:()=>{x("resolved")}}),v=j({label:"dismiss",variant:"secondary",size:"dense",id:"inbox-bulk-dismiss",onClick:()=>{x("dismissed")}}),g=j({label:"clear",variant:"ghost",size:"dense",hint:"esc",id:"inbox-bulk-clear",onClick:()=>u()}),L=[S,v],E=[f,Dr(),S,Dr(),v];if(o!==null){let P=j({label:`send to ${o}`,variant:"secondary",size:"dense",hint:"T",id:"inbox-bulk-send",onClick:()=>{x("tracker")}});L.push(P),E.push(Dr(),P)}if(L.push(g),E.push(Dr(),g),n)for(let P of L)mo(P,!0);s.setAttribute("aria-busy",String(n)),s.replaceChildren(...E),l=f,c=L},p=()=>{a||(a=!0,e.loadTracker().then(f=>{o=f,d()},()=>{}))},m=()=>{t.size>0&&p(),d(),e.onChange()},u=()=>{if(n||t.size===0)return;let f=cl(s);t.clear(),m(),f&&e.returnFocus()},x=async f=>{if(n||t.size===0||f==="tracker"&&o===null)return;n=!0;let S=cl(s),v=e.rows(),g=new Map;for(let V of t){let ae=v.find(C=>C.id===V);if(!ae)continue;let oe=ae.issue_id??ae.id,pe=g.get(oe);pe?pe.ids.push(V):g.set(oe,{row:ae,ids:[V]})}let L=0,E=0,P=null,q=0,F=[];for(let V of g.values()){q+=1,r=`${Hu[f]} ${q} of ${g.size}\u2026`,d();let ae=!1;try{if(f==="tracker")ae=await e.sendToTracker(_r(V.row));else{let oe=await e.setStatus(V.row.id,f,V.row.issue_revision??void 0);F.push({id:V.row.id,status:V.row.status,raisedRef:V.row.raised_ref??void 0,revision:oe.issue?.revision}),ae=!0}}catch(oe){if(oe instanceof W){n=!1,r=null,d(),S&&e.returnFocus(),e.onAuthError();return}P??(P=oe)}if(ae){L+=1;for(let oe of V.ids)t.delete(oe)}else E+=1}if(r=null,n=!1,d(),e.onChange(),await e.reload(),S&&e.returnFocus(),L===0&&E===0)return;if(L===0){let V=P===null?"":` ${Me(P)}`;e.toast(`Couldn't ${Ou[f]} ${ge(E,"issue")}.${V}`,"error");return}let U=f==="tracker"?`sent ${L} to ${o}`:`${f} ${L}`,Q=E>0?`${U} \xB7 ${E} failed`:U;f==="tracker"?e.toast(Q,"done"):e.toast(Q,"done",{action:{label:"undo",hint:"U",key:"u",run:()=>{k(F)}}})},k=async f=>{let S=0,v=0;for(let g of f)try{await e.restoreStatus(g.id,g.status,g.status==="raised"?g.raisedRef:void 0,g.revision),S+=1}catch(L){if(L instanceof W){S>0&&await e.reload(),e.onAuthError();return}v+=1}await e.reload(),S>0&&e.toast(`restored ${S}`,"done"),v>0&&e.toast(`Couldn't undo ${ge(v,"issue")}.`,"error")};return{root:s,has:f=>t.has(f),count:()=>t.size,ids:()=>Array.from(t),set:(f,S)=>{n||S!==t.has(f)&&(S?t.add(f):t.delete(f),m())},toggle:f=>{n||(t.has(f)?t.delete(f):t.add(f),m())},clear:u,selectAll:(f,S)=>{if(!n){for(let v of f)S?t.add(v):t.delete(v);m()}},prune:f=>{let S=!1;for(let v of Array.from(t))f.has(v)||(t.delete(v),S=!0);S?m():d()},busy:()=>n,canSend:()=>o!==null,run:x}}function Nu(e,t){return`We saw reports from ${e} in the last 24 hours. ${t??"This app"} doesn't allow it yet.`}function pl(){let e=i("p",{class:"cxi-blocked-added",role:"status",text:"Added. Send the report again."});return e.setAttribute("tabindex","-1"),e}async function _u(e){let{items:t}=await st(),n=t.find(r=>r.id===e.projectId);return n?(n.domains??"").split(",").map(r=>r.trim()).filter(Boolean):e.hosts}function ul(e){let t=e.rejection.host,n=i("div",{class:"cxi-blocked"}),r=i("p",{class:"cxi-blocked-failure",role:"alert"}),o=j({label:`allow ${t}`,variant:"secondary",size:"dense"});return o.addEventListener("click",()=>{o.getAttribute("aria-disabled")!=="true"&&(o.setAttribute("aria-disabled","true"),r.textContent="",_u(e).then(a=>Ca(e.projectId,[...a.filter(s=>s!==t),t].join(", "))).then(a=>{e.signal.aborted||e.onAllowed(a)}).catch(a=>{if(!e.signal.aborted){if(a instanceof W){e.onAuthError();return}r.textContent=`\u2717 ${Me(a)}`}}).finally(()=>o.removeAttribute("aria-disabled")))}),n.append(ar({message:Nu(t,e.appName),action:o,live:!0}),r),n}var Du=[10,25,50,100],Do=25,$u=["impact","created","first","reports"],zu=["resolved","dismissed","raised","all"],Bu=["critical","high","medium","low"],Fu=["proposed","shipped"],ju=/^[A-Za-z0-9_-]{1,40}$/,fl=/^\d{4}-\d{2}-\d{2}$/,qu=200,Pn=2e3,ml={impact:"ranked by priority",created:"sorted by last report",first:"sorted by first seen",reports:"sorted by reports"},Ku={created:"last report",first:"first seen",reports:"reports"},Uu={open:"open",resolved:"resolved",dismissed:"dismissed",raised:"sent to tracker",all:"all"},Gu={open:"open issues",resolved:"resolved issues",dismissed:"dismissed issues",raised:"issues sent to a tracker",all:"issues"},Wu={q:"",status:"open",category:"",severity:"",url:"",from:"",to:"",display:"issues",sort:"impact",order:"desc",page:1,perPage:Do,fix:null};function fn(e,t){return(e??"").trim().slice(0,t)}function Hn(e,t){return e==="reports"?"created":t}function xl(e){let t=typeof e=="string"?new URLSearchParams(e):e,n=t.get("display")==="reports"?"reports":"issues",r=t.get("sort"),o=r!==null&&$u.includes(r)?r:"impact",a=t.get("status"),s=Number(t.get("page")),l=Number(t.get("perPage")),c=fn(t.get("category"),Pn),d=fn(t.get("severity"),Pn),p=fn(t.get("from"),Pn),m=fn(t.get("to"),Pn),u=t.get("fix");return{q:fn(t.get("q"),qu),status:a!==null&&zu.includes(a)?a:"open",category:ju.test(c)?c:"",severity:Bu.includes(d)?d:"",url:fn(t.get("url"),Pn),from:fl.test(p)?p:"",to:fl.test(m)?m:"",display:n,sort:o,order:t.get("order")==="asc"&&Hn(n,o)!=="impact"?"asc":"desc",page:Number.isSafeInteger(s)&&s>0?s:1,perPage:Du.includes(l)?l:Do,fix:n==="issues"&&u!==null&&Fu.includes(u)?u:null}}function $o(e){let t=e.display==="reports";return{...e,order:e.order==="asc"&&Hn(e.display,e.sort)!=="impact"?"asc":"desc",fix:t?null:e.fix}}function Vu(e){return e==="open"?"open":e==="all"?"":e}function zo(e,t){let n={};t&&(n.project=t),e.q&&(n.q=e.q);let r=Vu(e.status);return r&&(n.status=r),e.category&&(n.category=e.category),e.severity&&(n.severity=e.severity),e.url&&(n.url=e.url),e.from&&(n.from=e.from),e.to&&(n.to=e.to),n}function $r(e,t){let n=e.display==="reports",r={...zo(e,t),sort:Hn(e.display,e.sort),dir:e.order,page:String(e.page),perPage:String(e.perPage)};return!n&&e.fix&&(r.fix=e.fix),r}function gl(e,t){return{...zo(e,t),page:"1",perPage:"1"}}function vl(e,t){return zo(e,t)}function hl(e,t){switch(e){case"status":return t==="open"?null:String(t);case"display":return t==="reports"?"reports":null;case"sort":return t==="impact"?null:String(t);case"order":return t==="asc"?"asc":null;case"page":return t===1?null:String(t);case"perPage":return t===Do?null:String(t);default:return t===""||t===null?null:String(t)}}function Bo(e){let t={};for(let n of Object.keys(e))t[n]=hl(n,e[n]);return t}function bl(e,t={}){let n=$o({...e,...t}),r={};for(let o of Object.keys(Wu)){let a=hl(o,n[o]);a!==null&&(r[o]=a)}return n.display==="reports"&&delete r.sort,r}function Fo(e){return e.display==="reports"?"sorted by received":ml[e.sort]}function yl(e){return e.display==="reports"?null:e.sort==="impact"?{lead:"priority = severity, then report count",link:`switch to ${Ku.created}`,sort:"created"}:{lead:ml[e.sort],link:"switch to priority",sort:"impact"}}function wl(e){return e.display==="reports"?"reports":Gu[e.status]}function kl(e){return!!(e.q||e.category||e.severity||e.url||e.from||e.to||e.fix)}function jo(e){let t=[];return e.status!=="open"&&t.push(`Status: ${Uu[e.status]}`),e.severity&&t.push(`Severity: ${e.severity}`),e.category&&t.push(`Category: ${e.category}`),e.fix&&t.push(`Fix: ${e.fix}`),e.url&&t.push(`Page: ${e.url}`),e.from&&t.push(`From: ${e.from}`),e.to&&t.push(`To: ${e.to}`),e.q&&t.push(`Filter: \u201C${e.q}\u201D`),t}var Tl="testosaurus.milestones.done.",Yu=new Set(["pending","processing"]),Xu={done:"\u2713",progress:"\u2026",todo:"\u25CB",unknown:"\xB7"},Ju={done:"done",progress:"in progress",todo:"not started",unknown:"checking"};function Qu(e){return e?.state!=null&&Yu.has(e.state)}function Il(e){if(!e.owner)return null;let t=e.agent;return t===null?"unknown":t.kind==="active"||t.kind==="idle"?"done":t.kind==="ready"?"progress":"todo"}function Zu(e,t,n,r,o={}){let a=!!e.first_submission_at,s=o.recentRejection??null,l=!!o.rejected||s!==null||!!e.widget_first_seen_at,c=a?"done":l?"progress":"todo",d=e.distill_enabled!==!1,p="todo",m=null;e.first_insight_at?p="done":a&&(d?Qu(r)?(m="running",p="progress"):m="not-run":m="off");let u=(e.domains??"").split(",").map(x=>x.trim()).filter(Boolean);return{report:c,analysis:p,analysisNote:m,agent:Il(t),tokenReady:n,firstReportId:r?.id??null,recentRejection:s,domains:u}}function Ll(e,t){return e.agent===null?e:{...e,agent:Il({owner:!0,agent:t})}}function ef(e){return[e.report,e.analysis,e.agent].every(t=>t===null||t==="done")}async function zr(e,t,n){let[r,o]=await Promise.all([st(),n.owner?$i(e):Promise.resolve(null)]),a=r.items.find(d=>d.id===e);if(!a)throw new Error("App not found.");let s=o?.items.some(d=>!d.revoked_at)??!1,l=null;if(a.first_submission_at&&!a.first_insight_at){n.signal?.throwIfAborted();let p=(await we({project:e,sort:"created",dir:"asc",perPage:"1"},n.signal)).items[0];l=p?{id:p.id,state:p.distill_state??null}:null}let c={};if(n.owner&&!a.first_submission_at){n.signal?.throwIfAborted();let d=await tf(e);d!==null&&(c={rejected:d.rejection!=null,recentRejection:d.recentRejection??null})}return Zu(a,n.owner?{owner:!0,agent:t}:{owner:!1},s,l,c)}async function tf(e){try{return await Ra(e)}catch(t){if(t instanceof W)throw t;return null}}function qo(e,t,n,r){let o=n==="done"&&r?"cxk-milestone-glyph agent-milestone-done":"cxk-milestone-glyph",a=i("div",{class:"cxk-milestone"},[i("span",{class:"cxk-milestone-step",text:e}),i("span",{class:"cxk-milestone-label",text:t}),i("span",{class:o,"aria-hidden":"true",text:Xu[n]}),i("span",{class:"cxk-sr",text:Ju[n]})]);return a.dataset.state=n,a}function Sl(e,t){let n=i("a",{class:"cxk-milestone-link",href:e,text:t});return n.setAttribute("data-cx-nav",""),n}function El(e,t){let n=Ve({label:e,href:t,variant:"primary"});return n.setAttribute("data-cx-nav",""),n}function nf(e,t){switch(e.analysisNote){case"running":return i("p",{class:"cxk-milestone-note",text:"\u2026 analysing your first report"});case"off":return i("p",{class:"cxk-milestone-note"},[i("span",{text:"AI analysis is off for this app \xB7 "}),Sl(t.ai,"turn it on")]);case"not-run":{let n=i("p",{class:"cxk-milestone-note"});return e.firstReportId===null?(n.textContent="AI analysis did not run on your first report",n):(n.append(document.createTextNode("AI analysis did not run on your first report \xB7 "),Sl(t.report(e.firstReportId),"see why")),n)}default:return null}}function Br(e,t){if(ef(e))return null;let n=i("section",{class:"cxk-milestones","aria-label":"setup"}),r=i("div",{class:"cxk-milestone-cells"},[qo("01","widget sent a report",e.report,!1),qo("02","AI analysed it",e.analysis,!1)]);e.agent!==null&&r.append(qo("03","agent connected",e.agent,!0)),n.append(r);let o=null;return e.report!=="done"?o=El(e.tokenReady?"send a test report":"install the widget",t.install):e.analysis!=="done"?o=nf(e,t):(e.agent==="todo"||e.agent==="progress")&&(o=El("connect claude code",t.agent)),o&&n.append(i("div",{class:"cxk-milestone-action"},[o])),n}function Al(e){try{return localStorage.getItem(`${Tl}${e}`)==="1"}catch{return!1}}function Cl(e){try{localStorage.setItem(`${Tl}${e}`,"1")}catch{return}}function Ml(e,t){return t?e.q&&!jo({...e,q:""}).length?"text":"filters":e.status==="open"?null:e.status==="resolved"?"resolved":e.status==="all"?"no-reports":"filters"}function On(e,t){let n=cr();e==="blink"&&n.element.classList.add("cxi-testo-rest");let r=()=>{let o=new MutationObserver(()=>{n.element.isConnected||(n.destroy(),o.disconnect())});o.observe(n.element.getRootNode(),{childList:!0,subtree:!0}),t.addEventListener("abort",()=>{n.destroy(),o.disconnect()},{once:!0})};return queueMicrotask(()=>{!n.element.isConnected||t.aborted||(e==="walk"?n.walk():n.pulse(),r())}),n.element}function rf(e,t){let n=Ve({label:e,href:t,variant:"secondary"});return n.setAttribute("data-cx-nav",""),n}function of(e){return e.member?Ve({label:"read the quickstart",href:"/docs/quickstart",external:!0,variant:"secondary"}):rf("install the widget",e.links.install)}function af(e){let t=e.milestones,n=e.member||e.projectId===null||t===null?null:t.recentRejection;if(n===null)return null;let r=e.allowedHosts??t.domains;return e.allowedHosts!==null&&e.allowedHosts.includes(n.host)?i("div",{class:"cxi-blocked"},[pl()]):r.includes(n.host)?null:ul({projectId:e.projectId,appName:e.appName,rejection:n,hosts:r,signal:e.signal,onAllowed:e.onAllowed,onAuthError:e.onAuthError})}function Rl(e){return e.querySelector(".ui-empty-actions")?.remove(),e}function Pl(e){let t=e.state.display==="reports"?"reports":"issues",n=document.createElement("div");switch(n.className="cxi-empty",e.kind){case"no-reports":{let r=!e.member&&e.milestones?Br(e.milestones,e.links):null;r&&n.append(r);let o=af(e);o&&n.append(o);let a=Ke({art:On("walk",e.signal),eyebrow:"inbox",heading:"No reports yet",body:"Reports land here a few seconds after a tester sends one. Send a test report from your app to see the whole loop.",action:of(e)});n.append(r?.querySelector(".cxk-milestone-action")?Rl(a):a);break}case"filters":n.append(Ke({art:On("walk",e.signal),heading:`No ${t} match these filters`,body:jo(e.state).join(" \xB7 "),action:j({label:"clear filters",variant:"secondary",onClick:e.actions.clearFilters})}));break;case"text":n.append(Ke({art:On("walk",e.signal),heading:`No ${t} match \u201C${e.state.q}\u201D`,body:"The filter searches titles, paths and report text.",action:j({label:"clear filter",variant:"secondary",onClick:e.actions.clearText})}));break;case"resolved":n.append(Rl(Ke({art:On("walk",e.signal),heading:"Nothing resolved yet",body:"Resolve an issue with R, or once its fix ships.",action:document.createElement("span")})));break;case"no-open":n.append(Ke({art:On("blink",e.signal),heading:`No open ${t}`,body:e.resolved>0?`${e.resolved} resolved so far.`:"Everything else is dismissed.",action:j({label:e.resolved>0?"view resolved":"view all",variant:"secondary",onClick:e.resolved>0?e.actions.viewResolved:e.actions.viewAll})}));break}return n}function _n(e){for(let t of Array.from(e.querySelectorAll(".load-error-retry")))if(!(t.closest("[hidden]")||t.disabled||t.getAttribute("aria-disabled")==="true"))return t;return null}function Hl(e,t){let n=[{keys:"j k",label:"next issue"}];return e!==null&&e.prUrl&&n.push({keys:"p",label:"pull request"}),e!==null&&e.fixState==="proposed"&&n.push({keys:"s",label:"fix shipped"}),t||e?.loadFailed===!0?n.push({keys:"r",label:"retry"}):e!==null&&(e.status==="resolved"||e.status==="dismissed")?n.push({keys:"r",label:"reopen"}):n.push({keys:"r",label:"resolve"}),n.push({keys:"esc",label:"inbox"}),n}function Nn(e){let t=e.mode();return t!=="page"&&t!=="phone"}function Ol(e){let{modes:t,actions:n,bulk:r}=e,o=()=>t.mode()!==null?t.activeRef():e.cursorRef(),a=l=>{let c=o();return c===null?!1:(l(c),!0)},s=l=>t.mode()!==null?t.move(l):e.moveCursor(l);return[{id:"inbox-next",keys:["j"],group:"inbox",label:"next row",caps:["j","\u2193"],run:()=>s(1)},{id:"inbox-previous",keys:["k"],group:"inbox",label:"previous row",caps:["k","\u2191"],run:()=>s(-1)},{id:"inbox-open",keys:["o"],group:"inbox",label:"open the issue",caps:["\u23CE","o"],run:()=>{if(!Nn(t))return!1;let l=e.cursorId();return l===null?!1:(t.open(l,"list"),!0)}},{id:"inbox-select",keys:["x"],group:"inbox",label:"select the row",run:()=>{if(!Nn(t))return!1;let l=e.cursorId();return l===null?!1:(r.toggle(l),!0)}},{id:"inbox-display",keys:["v"],group:"inbox",label:"switch issues and reports",run:()=>Nn(t)?(e.toggleDisplay(),!0):!1},{id:"inbox-export",keys:["e"],group:"inbox",label:"export the list",run:()=>(e.exportList(),!0)},{id:"inbox-copy",keys:["c"],group:"inbox",get label(){return e.copyLabel()},run:()=>a(l=>{n.copyPrompt(l)})},{id:"inbox-resolve",keys:["r"],group:"inbox",label:"resolve or reopen",run:()=>{let l=_n(e.frame);if(l!==null)return l.click(),!0;if(Nn(t)&&r.count()>0){let c=e.cursorRef();return r.busy()||c!==null&&(c.status==="resolved"||c.status==="dismissed")?!1:(r.run("resolved"),!0)}return a(c=>{c.status==="resolved"||c.status==="dismissed"?n.reopen(c):n.resolve(c)})}},{id:"inbox-ship",keys:["s"],group:"inbox",label:"mark fix shipped",run:()=>{let l=o();return l===null||l.fixState!=="proposed"?!1:(n.markShipped(l),!0)}},{id:"inbox-pull-request",keys:["p"],group:"inbox",label:"open the pull request",run:()=>{let l=o();return l===null||l.fixState===null||l.prUrl===null?!1:(n.openPullRequest(l),!0)}},{id:"inbox-tracker",keys:["t"],group:"inbox",label:"send to GitHub or Linear",run:()=>Nn(t)&&r.count()>0?r.busy()||!r.canSend()?!1:(r.run("tracker"),!0):a(l=>{n.sendToTracker(l)})}]}function Dn(e){return e===null?!1:Oe().find(t=>t.id===e)?.distill_enabled===!1}function Fr(e,t="agent-glyph"){return i("span",{class:t,"aria-hidden":"true",text:e})}function sf(e,t,n){let r=i("span",{class:"agent-line"});return r.append(e,i("span",{class:"agent-name",text:t}),i("span",{class:"agent-state"},[Fr("\u2192"),i("span",{text:n})])),r}function Kt(e){if(e.kind==="raised")return vo({kind:"raised",destination:e.destination});if(e.kind!=="proposed"&&e.kind!=="shipped")return vo(e);let t=e.kind==="proposed",n=i("span",{class:`agent-chip agent-chip-${e.kind}`});return n.append(sf(t?Fr("\u25CF","agent-dot"):Fr("\u2713"),e.agent,t?"fix proposed":"fix shipped")),t&&e.checks&&e.checks.failed>0&&n.append(i("span",{class:"agent-line agent-sub agent-failed"},[Fr("\u2717"),i("span",{text:`${e.checks.failed} of ${e.checks.total} checks failed`})])),n}var lf=new Set(["pending","processing"]),cf="analysing\u2026",Nl="not analysed",df="\xB7";function qr(e,t){return e.classList.add(t),e}function jr(){return i("span",{class:"cxi-sep","aria-hidden":"true",text:df})}function _l(e,t){let n=Et(e.severity);return n||(t&&e.distill_state==="pending"?Nl:lf.has(e.distill_state??"")?cf:Nl)}function Dl(e,t){let n=Et(e.severity);return n?qr(dt(n),"cxi-sev"):i("span",{class:"cxi-sev cxi-sev-none"},[i("span",{class:"cxi-sev-dash","aria-hidden":"true",text:"\u2014"}),i("span",{class:"cxi-sev-word",text:_l(e,t)})])}function Kr(e,t){return t==="reports"?Xe({title:null,raw_preview:e.raw_preview}):Xe(e)}function Ur(e,t){let n=yn(e,t);return n.kind==="raised"?{kind:"raised",destination:n.destination}:n}function pf(e){switch(e.kind){case"none":return"";case"no-fix":return"no fix yet";case"proposed":return e.checks&&e.checks.failed>0?`fix proposed by ${e.agent}, ${e.checks.failed} of ${e.checks.total} checks failed`:`fix proposed by ${e.agent}`;case"shipped":return`fix shipped by ${e.agent}`;case"resolved":return"resolved";case"dismissed":return"dismissed";case"raised":return`sent to ${e.destination}`}}function uf(e,t){return i("span",{class:"cxi-last",title:lr(e.created_at),text:nn(e.created_at,t)})}function ff(e,t){let n=Ur(e,t.agentKnown);return t.agentKnown?t.folded&&n.kind==="none"?null:i("span",{class:"cxi-agent"},[Kt(n)]):t.folded?null:i("span",{class:"cxi-agent cxi-agent-last"},[uf(e,t.now)])}function mf(e,t){if(t.agentKnown)return null;let n=Ur(e,!1);return n.kind==="none"?null:i("span",{class:"cxi-agent cxi-agent-meta"},[Kt(n)])}function Ko(e,t){return`received ${new Date(e.created_at).toDateString()===new Date(t).toDateString()?rn(e.created_at):Ge(e.created_at)}`}function xf(e,t){let n=i("span",{class:"cxi-meta"},[i("span",{class:"cxi-id",text:Ue(e)})]);e.category&&n.append(Ye(e.category));let r=Ze(e.url);return r&&n.append(i("span",{class:"cxi-path",text:r})),n.append(i("span",{class:"cxi-ago",title:lr(e.created_at),text:nn(e.created_at,t.now)})),n}function gf(e,t){let n=i("span",{class:"cxi-meta"},[i("span",{class:"cxi-id",text:`\u2192 ${Ue(e)}`})]),r=Ze(e.url);return r&&n.append(i("span",{class:"cxi-path",text:r})),n.append(i("span",{class:"cxi-ago",title:lr(e.created_at),text:Ko(e,t.now)})),n}function vf(e,t){let n=i("span",{class:"cxi-line cxi-line2"},[Dl(e,t.analysisOff)]);if(t.display==="reports")return n.append(jr(),i("span",{class:"cxi-id",text:`\u2192 ${Ue(e)}`}),jr(),i("span",{class:"cxi-ago",text:Ko(e,t.now)})),n;e.category&&n.append(jr(),Ye(e.category));let r=Ze(e.url);return r&&n.append(jr(),i("span",{class:"cxi-path",text:r})),n}function hf(e,t,n,r){let o=i("span",{class:"cxi-line cxi-line1"});t.ranked&&o.append(qr(go(t.offset+n+1,r),"cxi-rank")),o.append(i("span",{class:"cxi-title",text:Kr(e,t.display)}));let a=i("span",{class:"cxi-main"},[o,vf(e,t)]),s=Ur(e,t.agentKnown);t.display==="issues"&&(s.kind==="proposed"||s.kind==="shipped"||s.kind==="raised")&&a.append(i("span",{class:"cxi-line cxi-line3"},[Kt(s)]));let l=[a];return t.display==="issues"&&l.push($l(e)),l}function bf(e,t,n,r){let o=t.display==="reports",a=o?gf(e,t):xf(e,t),s=[];if(t.ranked&&s.push(qr(go(t.offset+n+1,r),"cxi-rank")),s.push(Dl(e,t.analysisOff)),s.push(i("span",{class:o?"cxi-issue cxi-report":"cxi-issue"},[i("span",{class:"cxi-title",text:Kr(e,t.display)}),a])),o)return s;s.push($l(e));let l=mf(e,t);l!==null&&a.append(l);let c=ff(e,t);return c===null||(t.folded?a.append(c):s.push(c)),s}function $l(e){return qr(nr(e.report_count??1,{newCount:e.new_reports??0}),"cxi-count")}function yf(e,t){let n=[Kr(e,t.display),_l(e,t.analysisOff)];if(t.display==="issues"){let r=e.report_count??1;n.push(`${r} ${r===1?"report":"reports"}`),e.new_reports&&n.push(`${e.new_reports} new`),t.agentKnown||n.push(`last report ${nn(e.created_at,t.now)}`);let o=pf(Ur(e,t.agentKnown));o&&n.push(o)}else n.push(Ko(e,t.now));return n.join(", ")}function zl(){let e=i("input",{class:"cxi-check-input"});e.setAttribute("type","checkbox");let t=i("label",{class:"cxi-check"},[e]),n=i("a",{class:"cxi-link"}),r=i("div",{class:"cxi-row"},[t,n]);return r.setAttribute("role","listitem"),r}function Bl(e,t,n,r,o){let a=e.querySelector("a.cxi-link"),s=e.querySelector("input.cxi-check-input"),l=Et(n.severity);e.className=l!==null&&l!=="low"?`cxi-row ${tr(l)}`:"cxi-row",e.dataset.id=n.id,o?a.setAttribute("aria-current","true"):a.removeAttribute("aria-current"),a.dataset.id=n.id,a.setAttribute("href",t.href(n.id)),a.setAttribute("aria-label",yf(n,t)),a.classList.toggle("cxi-link-phone",t.narrow),a.replaceChildren(...t.narrow?hf(n,t,r,o):bf(n,t,r,o)),s.setAttribute("aria-label",`Select ${Kr(n,t.display)}`)}function Fl(e){let t=i("input",{class:"cxi-check-input",id:"inbox-select-all"});t.setAttribute("type","checkbox"),t.setAttribute("aria-label","Select all on this page");let n=i("label",{class:"cxi-check"},[t]),r=i("div",{class:e.narrow?"cxi-head-cells cxi-head-phone":"cxi-head-cells","aria-hidden":"true"});return e.narrow?r.append(i("span",{class:"cxi-head-cell",text:"select all"})):e.display==="reports"?r.append(i("span",{class:"cxi-head-cell",text:"severity"}),i("span",{class:"cxi-head-cell",text:"report"})):(e.ranked&&r.append(i("span",{class:"cxi-head-cell",text:"#"})),r.append(i("span",{class:"cxi-head-cell",text:"severity"}),i("span",{class:"cxi-head-cell",text:"issue"}),i("span",{class:"cxi-head-cell cxi-head-end",text:"reports"})),e.folded||r.append(i("span",{class:"cxi-head-cell",text:e.agentKnown?"agent":"last report"}))),{root:i("div",{class:"cxi-head"},[n,r]),selectAll:t}}var $n=1024,wf=150;function jl(e,t){let{layout:n}=t,r=t.followDelayMs??wf,o=i("aside",{class:"cx-pane",hidden:!0}),a=null,s=null,l,c,d=()=>{window.clearTimeout(l),window.clearTimeout(c),l=void 0,c=void 0},p=()=>{window.clearTimeout(c),c=void 0,s?.abort(),s=null},m=(x,k)=>{p();let f=new AbortController;s=f;let{signal:S}=f;a=x;let v=e.label(x);n.dataset.paneOpen="true",o.hidden=!1,o.setAttribute("aria-label",`Issue ${v}`);let g=t.position(x),L=[i("span",{class:"cx-pane-id",text:v})];g&&L.push(i("span",{class:"cx-pane-pos",text:`${g.index+1} of ${g.total}`}));let E=i("span",{class:"cx-pane-keys"},[Te("K"),Te("J")]);E.append(" move"),L.push(E);let P=i("button",{type:"button",class:"cx-pane-close","aria-keyshortcuts":"Escape","aria-label":"close"},[Te("esc")]);P.append(" close"),P.addEventListener("click",()=>t.onRequestClose()),L.push(P);let q=i("div",{class:"cx-pane-bar"},L),F=i("h2",{class:"cx-pane-heading",text:v});F.setAttribute("tabindex","-1");let U=i("div",{class:"cx-pane-loading"}),Q=i("div",{class:"cx-pane-body",hidden:!0}),V=i("div",{class:"cx-pane-footer"});o.replaceChildren(q,i("div",{class:"cx-pane-scroll"},[F,U,Q]),V),o.setAttribute("aria-busy","true"),k&&F.focus();let ae=!1;c=window.setTimeout(()=>{c=void 0,!ae&&!S.aborted&&U.replaceChildren(sn("pane"))},an);let oe=()=>{ae=!0,window.clearTimeout(c),c=void 0,o.removeAttribute("aria-busy")},pe;try{pe=e.render(x,{header:q,heading:F,body:Q,footer:V},S)}catch(C){pe=Promise.reject(C)}Promise.resolve(pe).then(()=>{S.aborted||(oe(),U.replaceChildren(),Q.hidden=!1)},()=>{if(S.aborted)return;oe();let C=tt({failureText:`Couldn't load ${v}.`},()=>m(x,!1));U.replaceChildren(C.element)})},u=()=>{d(),p(),a=null,o.hidden=!0,delete n.dataset.paneOpen};return{element:o,open:x=>{window.clearTimeout(l),m(x,!0)},follow:x=>{a!==null&&(window.clearTimeout(l),l=window.setTimeout(()=>{l=void 0,m(x,!1)},r))},close:u,isOpen:()=>!o.hidden,currentId:()=>a,destroy:()=>{u(),o.remove()}}}var kf=1439;function Uo(e){let t=e.getRootNode();return t instanceof ShadowRoot||t instanceof Document?t.activeElement:null}function ql(e){let{region:t,bulk:n}=e,r=i("div",{class:"cxi-list"});r.setAttribute("role","list");let o=null,a=[],s=null,l=!1,c=null,d=[],p=()=>Array.from(r.querySelectorAll("a.cxi-link")),m=T=>p().find(M=>M.dataset.id===T)??null,u=T=>a.findIndex(M=>M.id===T),x=()=>{let T=k.current()?.dataset.id??null;for(let M of d)M.querySelector("input.cxi-check-input")?.setAttribute("tabindex",M.dataset.id===T?"0":"-1")},k=fr({container:r,items:p,keyOf:T=>T.dataset.id??"",letterKeys:e.letterKeys,onMove:T=>{x(),T.dataset.id&&e.onMoved(T.dataset.id)},signal:e.signal}),f=()=>e.narrow||o===null||o.state.display==="reports"?!1:e.frame.hasAttribute("data-pane-open")&&window.innerWidth>=$n&&window.innerWidth<=kf,S=()=>{let T=o.state;return{display:T.display,ranked:T.display==="issues"&&T.sort==="impact",offset:(T.page-1)*T.perPage,agentKnown:o.agentKnown,narrow:e.narrow,folded:l,analysisOff:e.analysisOff(),now:Date.now(),href:e.href}},v=T=>{let M=a[T];Bl(d[T],S(),M,T,M.id===s)},g=()=>{let T=0;a.forEach((M,D)=>{let ie=n.has(M.id);ie&&(T+=1);let fe=d[D]?.querySelector("input.cxi-check-input");fe&&(fe.checked=ie),d[D]?.toggleAttribute("data-selected",ie)}),c&&(c.selectAll.checked=a.length>0&&T===a.length,c.selectAll.indeterminate=T>0&&T<a.length)},L=()=>{let T=o.state,M=Fl({display:T.display,ranked:T.display==="issues"&&T.sort==="impact",agentKnown:o.agentKnown,narrow:e.narrow,folded:l});return M.selectAll.addEventListener("change",()=>n.selectAll(a.map(D=>D.id),M.selectAll.checked)),M},E=()=>{if(o===null)return;let T=L();c&&c.root.parentNode===t&&c.root.replaceWith(T.root),c=T},P=T=>{let{state:M,total:D}=T,ie=i("div",{class:"cxi-end"});if(M.page*M.perPage>=D&&ie.append(i("span",{class:"cxi-end-count",text:`\u2014 end \xB7 ${D} of ${D} ${wl(M)}`})),T.switchLink){let fe=i("a",{class:"cxi-end-link",href:T.switchLink.href,text:T.switchLink.link});fe.setAttribute("data-cx-nav","exact");let ue=i("span",{class:"cxi-end-sort"});ue.append(document.createTextNode(`${T.switchLink.lead} \xB7 `),fe),ie.append(ue)}return ie},q=T=>{let{state:M,total:D}=T;if(D<=M.perPage)return null;let ie=(M.page-1)*M.perPage+1,fe=Math.min(D,M.page*M.perPage),ue=Math.ceil(D/M.perPage),ve=(le,N,K,X)=>{let _=i("button",{id:le,class:"cxi-pager-button",text:N});return _.setAttribute("type","button"),X||_.setAttribute("aria-disabled","true"),_.addEventListener("click",()=>{X&&T.onPage(K)}),_};return i("nav",{class:"cxi-pager","aria-label":"Pages"},[ve("inbox-prev","\u2039 prev",M.page-1,M.page>1),i("span",{class:"cxi-sep","aria-hidden":"true",text:"\xB7"}),i("span",{class:"cxi-pager-range",text:`${ie}\u2013${fe} of ${D}`}),i("span",{class:"cxi-sep","aria-hidden":"true",text:"\xB7"}),ve("inbox-next","next \u203A",M.page+1,M.page<ue)])},F=T=>{if(a.length===0)return;let M=T.keepId&&u(T.keepId)>=0?T.keepId:null;M===null&&T.index!==void 0&&T.index!==null&&(M=a[Math.min(Math.max(T.index,0),a.length-1)].id),M===null&&(M=a[0].id),U(M)};function U(T){let M=m(T);M&&(k.sync(),M.dispatchEvent(new Event("focusin",{bubbles:!0})),x())}let Q=()=>{let T=Uo(r);return T!==null&&r.contains(T)},V=(T,M)=>{let D=Q()||M.focus===!0;o=T,a=T.rows,l=f(),d=a.map(()=>zl()),r.replaceChildren(...d),a.forEach((ve,ne)=>v(ne)),c=L();let ie=T.state,fe=[c.root,r,P(T)],ue=q(T);if(ue&&fe.push(ue),t.replaceChildren(...fe),t.dataset.display=ie.display,t.toggleAttribute("data-ranked",ie.display==="issues"&&ie.sort==="impact"),t.toggleAttribute("data-fold",l),F(M),g(),D&&a.length>0){let ve=k.current();ve&&!(Uo(r)&&r.contains(Uo(r)))&&ve.focus()}};r.addEventListener("change",T=>{let M=T.target;if(!(M instanceof HTMLInputElement)||!M.classList.contains("cxi-check-input"))return;let D=M.closest(".cxi-row")?.dataset.id;D&&n.set(D,M.checked)}),r.addEventListener("click",T=>{let M=T.target,D=M instanceof Element?M.closest("a.cxi-link"):null;!D||!D.dataset.id||T.button!==0||T.metaKey||T.ctrlKey||T.shiftKey||T.altKey||(T.preventDefault(),U(D.dataset.id),e.onOpen(D.dataset.id))}),r.addEventListener("focusin",x);let ae=!1,oe=0,pe=()=>{s!==null&&m(s)?.closest(".cxi-row")?.scrollIntoView({block:"nearest"})},C=()=>{if(o===null)return;let T=f();T!==l&&(l=T,t.toggleAttribute("data-fold",l),a.forEach((M,D)=>v(D)),E(),g()),ae&&pe()},Y=()=>{C(),ae=!0,window.cancelAnimationFrame(oe),oe=window.requestAnimationFrame(()=>{ae=!1}),pe()};return{rows:()=>a,show:V,clear:()=>{o=null,a=[],d=[],c=null,l=!1,r.replaceChildren()},repaint:T=>{o!==null&&V({...o,...T},{keepId:k.current()?.dataset.id??null})},patchRows:T=>{a=T,o&&(o={...o,rows:[...T]}),a.forEach((M,D)=>v(D)),g(),x()},cursorId:()=>a.length===0?null:k.current()?.dataset.id??null,cursorRow:()=>{let T=k.current()?.dataset.id;return a.find(M=>M.id===T)??null},setCursor:U,setOpenRow:T=>{let M=s;if(s=T,o!==null)for(let D of[M,T]){let ie=D===null?-1:u(D);ie>=0&&v(ie)}T!==null?(U(T),Y()):C()},focusRow:T=>{let M=T!==null?m(T):null;if(M){k.focusItem(M);return}let D=k.current();if(D&&a.length>0){k.focusItem(D);return}e.focusFilter()},moveCursor:T=>{if(a.length===0)return!1;if(!Q()){let M=k.current();return M?.focus(),M!==null}return k.move(T)!==null},syncSelection:g,refold:C,labelOf:T=>{let M=a.find(D=>D.id===T);return Ue(M??{id:T})},position:T=>{let M=u(T);return M<0||o===null?null:{index:(o.state.page-1)*o.state.perPage+M,total:o.total}},neighbour:(T,M)=>{let D=u(T);return D<0?null:a[D+M]?.id??null},hasFocus:Q,pageIds:()=>a.map(T=>T.id)}}var Kl=60,Sf=`(min-width: ${$n}px)`,Gr=()=>window.innerWidth>=$n;function Ul(e){let{ctx:t,host:n,actions:r,list:o,pageContainer:a}=e,s=t.narrow?"phone":"page",l=new AbortController,c=!1,d=null,p=null,m=null,u=null,x=null,k=null,f=!1,S=!1,v=null,g=!1,L=!1,E=null,P=!1,q=!1;a.classList.add("cxm-page"),a.hidden=!0;let F=()=>t.chromeChanged(),U="",Q=()=>{let w=Y()?.ref()??null,I=w!==null&&w.submissionId===p?w:null,J=_n(t.frame)!==null;return I===null?`|${J}`:[I.submissionId,I.status,I.fixState,I.prUrl??"",I.loadFailed===!0,J].join("|")},V=new MutationObserver(()=>{if(c||d===null)return;let w=Q();w!==U&&(U=w,F())});V.observe(a,{childList:!0,subtree:!0});let ae=()=>{let I=t.screen.getRootNode().activeElement;return!I||I===document.body||I===document.documentElement?!0:I instanceof HTMLInputElement&&t.screen.contains(I)&&I.value===""},oe=w=>{E=g?null:w,o.focusRow(w)},pe=w=>{P!==w&&(P=w,o.setHidden(w))},C=w=>{q!==w&&(q=w,t.setImmersive(w))},Y=()=>d==="pane"?u:x,T=()=>{if(m)return m;let w=sl(n,r,{labelOf:I=>o.labelOf(I),onView:I=>{c||I&&I.ref()?.submissionId!==p||(u=I,F())},openFullPage:I=>N(I),close:()=>K()});return m=jl(w,{layout:t.frame,position:I=>o.position(I),onRequestClose:()=>K()}),t.frame.append(m.element),V.observe(m.element,{childList:!0,subtree:!0}),m},M=(w,I)=>({position:()=>g?o.position(w):(L=!0,null),sortLabel:()=>o.sortLabel(),move:J=>{I.aborted||X(J)},close:()=>{I.aborted||K()}}),D=w=>{k?.abort();let I=new AbortController;k=I,x=null,a.replaceChildren(),a.dataset.layout=s,a.hidden=!1,pe(!0),C(s==="phone");let J=ll(a,w,n,r,M(w,I.signal),{layout:s,label:o.labelOf(w),signal:I.signal});x=J,J.focusHeading()},ie=()=>{k?.abort(),k=null,x=null,a.replaceChildren(),a.hidden=!0,delete a.dataset.layout,pe(!1),C(!1)},fe=w=>{let I=T();pe(!1),d="pane",p=w,u=null,o.setOpenRow(w),I.open(w)},ue=w=>{d=s,p=w,D(w),o.setOpenRow(w)},ve=()=>{m?.close(),u=null},ne=(w,I)=>{if(I==="pane"){(d==="page"||d==="phone")&&ie(),fe(w);return}d==="pane"&&ve(),ue(w)},le=()=>{d==="pane"?ve():ie()},N=w=>{c||(t.setParams({id:w},"replace"),S=!1,ne(w,"page"),F())};function K(){if(c||d===null||p===null)return;let w=p;le(),d=null,p=null,S=!1,v=null,f?(f=!1,v={id:w,pushed:!0},window.history.back()):t.setParams({id:null},"replace"),o.setOpenRow(null),oe(w),F()}function X(w){if(c||d===null||p===null)return!1;let I=o.neighbour(p,w);return I===null?!1:(t.setParams({id:I},"replace"),d==="pane"?(p=I,u=null,m?.follow(I)):(p=I,D(I)),o.setOpenRow(I),F(),!0)}let _=w=>{p=w,d==="pane"?(u=null,m?.follow(w)):D(w),o.setOpenRow(w),F()},ce=()=>{if(c||d===null||p===null)return;let w=p;if(d==="pane"&&!Gr()){S=!0,ne(w,"page"),F();return}d!=="pane"&&S&&Gr()&&(S=!1,ne(w,"pane"),F())},h=()=>{if(c)return;g=!0,d!==null&&p!==null&&o.setOpenRow(p);let w=E;E=null,w!==null&&d===null&&ae()&&o.focusRow(w),L&&(L=!1,x?.reload())},R=()=>{c||(c=!0,l.abort(),V.disconnect(),k?.abort(),k=null,a.replaceChildren(),a.hidden=!0,delete a.dataset.layout,m?.destroy(),m=null,C(!1),d=null,p=null,u=null,x=null)};return t.signal.aborted?c=!0:(t.signal.addEventListener("abort",R,{once:!0}),l.signal.addEventListener("abort",()=>t.signal.removeEventListener("abort",R),{once:!0}),Bt(Sf,ce,l.signal),o.loaded().then(h,h)),{open:(w,I)=>{if(!c){if(I==="link"){f=!1,v=null,S=!1,ne(w,"page"),F();return}g=!0,t.setParams({id:w},d===null?"push":"replace"),d===null&&(f=!0),v=null,S=!1,ne(w,d==="page"||d==="phone"||!Gr()?"page":"pane"),F()}},close:K,move:X,syncItem:w=>{if(!c){if(w===null){if(d===null||p===null)return;let I=p;v={id:I,pushed:f},le(),d=null,p=null,S=!1,o.setOpenRow(null),oe(I),F();return}if(w!==p){if(d!==null){_(w);return}f=v?.id===w?v.pushed:!1,v=null,ne(w,Gr()?"pane":"page"),F()}}},refreshPosition:()=>{if(c||d!=="pane"||p===null||!m)return;let w=m.element.querySelector(".cx-pane-bar");if(!w)return;let I=o.position(p),J=w.querySelector(".cx-pane-pos");if(!I){J?.remove();return}let se=`${I.index+1} of ${I.total}`;if(J){J.textContent!==se&&(J.textContent=se);return}w.querySelector(".cx-pane-id")?.after(i("span",{class:"cx-pane-pos",text:se}))},mode:()=>d,openId:()=>p,view:()=>Y(),activeRef:()=>{let w=Y()?.ref()??null;return w!==null&&w.submissionId===p?w:null},onEscape:()=>c||d===null?!1:(K(),!0),titleLeaf:()=>{if(c||d===null||p===null)return null;let w=Y(),I=w?w.displayId():o.labelOf(p),J=w?.title();return J?`${I} ${J.length>Kl?`${J.slice(0,Kl)}\u2026`:J}`:I},destroy:R}}var Pt=4e3,Ef=1.5,Tf=15e3,If=18e4,Lf=new Set(["pending","processing"]),Af=e=>e.distill_state!==void 0&&Lf.has(e.distill_state);function Cf(e,t){return e.length===t.length&&e.every((n,r)=>n.id===t[r].id)}function Gl(e){let{ctx:t,list:n,signal:r}=e,o=!1,a=!1,s=null,l=null,c,d=Pt,p=null,m=null,u=()=>n.rows().filter(Af).map(g=>g.id).sort().join(","),x=(g,L)=>{if(s?.isVisible()){if(!L)return;s.dismiss()}s=t.toast(g,"agent",{action:{label:"show",run:()=>{m=null,p=null,l=null,n.reload(n.cursorId()).catch(E=>e.onFailure(E))}}})},k=async()=>{if(o||a||document.hidden||e.holdOff()||n.totals()===null)return;a=!0;let g=JSON.stringify(n.query());try{let L=await we({...n.query().params,page:"1",perPage:"1"},r),E=n.totals();if(o||E===null||JSON.stringify(n.query())!==g)return;let P=L.reportTotal-E.reportTotal,q=L.total-E.total;if(P<=0&&q<=0)return;let F=`${L.total}:${L.reportTotal}`,U=`${E.total}:${E.reportTotal}`;if(l?.base===U&&l.found===F)return;l={base:U,found:F};let Q=[P>0?ge(P,"new report"):null,q>0?ge(q,"new issue"):null];x(Q.filter(V=>V!==null).join(" \xB7 "),!0)}catch(L){e.onFailure(L)}finally{a=!1}},f=async()=>{let g=n.query(),L=JSON.stringify(g);try{let E=g.display==="reports"?await Yt({...g.params}):await we({...g.params},r);if(o||JSON.stringify(n.query())!==L)return;let P=n.rows();if(e.onItems(E.items),Cf(E.items,P)){JSON.stringify(E.items)!==JSON.stringify(P)&&n.patchRows(E.items);return}x("list updated",!1),m=u(),p=null}catch(E){e.onFailure(E)}},S=async()=>{if(c=void 0,o)return;let g=Pt;if(document.hidden)p!==null&&(p+=Pt);else{let L=u();if(L==="")p=null,d=Pt,m=null;else if(L===m)p=null;else if(m!==null&&(m=null,p=null),p===null&&(p=Date.now(),d=Pt),Date.now()-p>If)m=L,p=null,d=Pt;else{if(await f(),o)return;d=p===null?Pt:Math.min(Tf,d*Ef),g=d}}c=window.setTimeout(()=>{S()},g)},v=t.status.subscribe(()=>{k()});return c=window.setTimeout(()=>{S()},Pt),{destroy:()=>{o=!0,window.clearTimeout(c),c=void 0,v(),s?.dismiss()}}}var Wl=5e3,Vl=80,Rf=new Set(["pending","processing"]),Yl={sort:"created",dir:"asc",perPage:"1"},Zl=e=>`testosaurus.firstReportSeen.${e}`;function Mf(e){try{return window.localStorage.getItem(Zl(e))}catch{return null}}function Xl(e,t){try{window.localStorage.setItem(Zl(e),t)}catch{return}}function Jl(e){let t=Xe({title:null,raw_preview:e.raw_preview});return t.length>Vl?`${t.slice(0,Vl)}\u2026`:t}function Ql(e,t){if(e.distill_state==="done"){let n=[e.severity,e.category?`[${e.category}]`:null].filter(r=>!!r).join(" ");return`Testo sorted it: ${n?`${n}, `:""}\u201C${Xe(e)}\u201D.`}return e.distill_state&&Rf.has(e.distill_state)&&!(t&&e.distill_state==="pending")?`Testo is reading it now: \u201C${Jl(e)}\u201D.`:`A tester wrote: \u201C${Jl(e)}\u201D.`}function ec(e,t){let{ctx:n,list:r,signal:o}=e,a=n.projectId,s=!1,l=!1,c,d=null,p=null,m=async v=>{try{await navigator.clipboard.writeText(v),s||n.toast("copied the line for claude code","done")}catch{s||n.toast("Couldn't copy the line.","error")}},u=v=>n.isMember()?null:j({label:"Let Claude Code fix it",variant:"ink-secondary",onClick:()=>{let g=n.status.snapshot().agent;if(g===null||g.kind==="none"){n.go({page:"settings",section:"agent"});return}m(`Fix Testosaurus issue ${p?.row.issue_id??v.issue_id??v.id} and record the fix with record_fix.`)}}),x=v=>{if(a===null)return;let g=i("div",{class:"cxm-moment"}),L=[j({label:"Open it",hint:"\u23CE",variant:"ink-primary",onClick:()=>{e.open(v.id),P.dismiss()}})],E=u(v);E&&L.push(E);let P=Ma({pose:"big-find",eyebrow:"first report",headline:"First report in.",body:Ql(v,Dn(a)),actions:L,signal:!0,onDismiss:()=>{Xl(a,"seen"),g.remove(),p?.wrapper===g&&(p=null)}});g.append(P.element),r.momentSlot.replaceChildren(g),p={row:v,card:P,wrapper:g}},k=async v=>{if(a!==null){Xl(a,"pending");try{await r.reload(null)}catch(g){e.onFailure(g)}s||(l=!1,n.status.refresh(),x(v),d=n.toast(`first report received \xB7 ${Ue(v)}`,"agent",{action:{label:"open",run:()=>{e.open(v.id),p?.card.dismiss()}}}))}},f=async()=>{if(c=void 0,!(s||a===null)){if(!document.hidden)try{let v=await we({project:a,...Yl},o);if(s)return;let g=v.items[0];if(v.total>0&&g){await k(g);return}}catch(v){if(e.onFailure(v),s)return}c=window.setTimeout(()=>{f()},Wl)}},S=async()=>{if(!(a===null||Mf(a)!=="pending"))try{let g=(await we({project:a,...Yl},o)).items[0];!s&&g&&x(g)}catch(v){e.onFailure(v)}};return a!==null&&!o.aborted&&(t?S():(l=!0,c=window.setTimeout(()=>{f()},Wl))),{waiting:()=>l,refresh:v=>{if(!p)return;let g=p,L=v.find(q=>q.id===g.row.id);if(!L)return;let E=g.card.element.querySelector(".moment-body"),P=Ql(L,Dn(a));E&&E.textContent!==P&&(E.textContent=P),g.row=L},destroy:()=>{s=!0,window.clearTimeout(c),c=void 0,d?.dismiss()}}}function tc(e){let{ctx:t,list:n}=e,r=new AbortController,o=!1,a=()=>{},s=()=>{},l=()=>{o||(o=!0,r.abort(),a(),s())},c=m=>{!(m instanceof W)||o||(t.onAuthError(),l())};if(t.signal.aborted)return o=!0,{destroy:l};t.signal.addEventListener("abort",l,{once:!0}),r.signal.addEventListener("abort",()=>t.signal.removeEventListener("abort",l),{once:!0});let d=ec({ctx:t,list:n,open:e.open,signal:r.signal,onFailure:c},e.appHasReports);return a=d.destroy,s=Gl({ctx:t,list:n,signal:r.signal,holdOff:d.waiting,onItems:d.refresh,onFailure:c}).destroy,{destroy:l}}var Pf=250,Ht="all",nc=[{value:"impact",label:"priority \u2193"},{value:"created",label:"last report"},{value:"first",label:"first seen"},{value:"reports",label:"reports"}],Hf=[{value:"created",label:"received"}],Of=[Ht,"critical","high","medium","low"].map(e=>({value:e,label:e})),Nf=[Ht,"bug","confusing","idea","other"].map(e=>({value:e,label:e})),_f=[{value:"open",label:"open"},{value:"resolved",label:"resolved"},{value:"dismissed",label:"dismissed"},{value:"raised",label:"sent to tracker"},{value:"all",label:"all"}];function rc(e,t){let n=e.querySelector(".ui-tab-count");n&&(n.textContent=t===null?"":String(t))}function Df(e){let t=e.getRootNode();return t instanceof ShadowRoot||t instanceof Document?t.activeElement:null}function oc(e){let t=xt({label:"show",options:[{value:"issues",label:"issues",count:""},{value:"reports",label:"reports",count:""}],value:"issues",onChange:f=>e.onDisplay(f)}),n=Sn({id:"inbox-sort",name:"sort",options:nc,value:"impact",onSelect:f=>e.onSort(f)}),r=Sn({id:"inbox-severity",name:"severity",options:Of,value:Ht,onSelect:f=>e.onSeverity(f===Ht?"":f)}),o=Sn({id:"inbox-category",name:"category",options:Nf,value:Ht,onSelect:f=>e.onCategory(f===Ht?"":f)}),a=Sn({id:"inbox-status",name:"status",options:[..._f],value:"open",onSelect:f=>e.onStatus(f)}),s=[n,r,o,a],l=i("input",{id:"inbox-search",class:"cxi-filter-input"});l.setAttribute("type","search"),l.setAttribute("placeholder","\u203A filter"),l.setAttribute("autocomplete","off"),l.setAttribute("spellcheck","false"),l.setAttribute("aria-keyshortcuts","/");let c=i("label",{class:"cxi-filter-label",text:"filter"});c.setAttribute("for","inbox-search");let d=i("div",{class:"cxi-filter"},[c,l,i("span",{class:"cxi-filter-key","aria-hidden":"true"},[Te("/")])]),p=0,m=()=>Df(l)===l;l.addEventListener("input",()=>{window.clearTimeout(p),p=window.setTimeout(()=>e.onQuery(l.value.trim()),Pf)}),l.addEventListener("keydown",f=>{f.key==="Enter"&&(f.preventDefault(),window.clearTimeout(p),e.onQuery(l.value.trim()))});let u=j({label:"export",variant:"ghost",hint:"E",id:"inbox-export",onClick:e.onExport});u.classList.add("cxi-export");let x=i("button",{class:"cxi-chip",hidden:!0});x.setAttribute("type","button"),x.addEventListener("click",e.onClearFix);let k=i("div",{class:"cxi-toolbar","aria-label":"Inbox filters"});return k.setAttribute("role","group"),k.append(t.root,...s.map(f=>f.root),d,x,u),{root:k,input:l,exportButton:u,sync:(f,S)=>{t.setValue(f.display),rc(t.buttons[0],S.issues),rc(t.buttons[1],S.reports),n.setOptions(f.display==="reports"?Hf:nc),n.setValue(Hn(f.display,f.sort)),r.setValue(f.severity===""?Ht:f.severity),o.setValue(f.category===""?Ht:f.category),a.setValue(f.status),!m()&&l.value.trim()!==f.q&&(l.value=f.q),x.hidden=f.fix===null,f.fix&&(x.replaceChildren(i("span",{text:`fix ${f.fix}`}),i("span",{"aria-hidden":"true",text:"\xD7"})),x.setAttribute("aria-label",`Remove filter: fix ${f.fix}`))},setExporting:f=>ke(u,f),closeMenus:()=>{for(let f of s)f.close()},dispose:()=>{window.clearTimeout(p);for(let f of s)f.close()}}}var ic="testosaurus-export.ndjson",$f=1500,zf=new Set(["status","raised","deleted","grouping"]);function Bf(e){let{signal:t}=e,n=e.projectId,r=e.narrow||nt(),o=xl(window.location.search),a=null,s=null,l={issues:null,reports:null},c=null,d={display:o.display,params:$r(o,n)},p=null,m=null,u=0,x=0,k=0,f=null,S={},v=[],g=!1,L=null,E=!1,P=!1,q=()=>{},F=new Promise(b=>{q=b}),U=()=>{if(e.isMember())return!1;let b=e.status.snapshot().agent;return b!==null&&b.kind!=="none"},Q=U(),V=!1,ae=null,oe=null,pe=JSON.stringify(e.status.snapshot().visit??null),C=()=>new Promise(b=>{if(V||e.status.snapshot().ready){b();return}let Z=0,ee=()=>{},xe=()=>{window.clearTimeout(Z),ee(),b()};ee=e.status.subscribe(Ce=>{Ce.ready&&xe()}),Z=window.setTimeout(xe,$f)}),Y=()=>[e.appName?e.appName.toLowerCase():"",Fo(o)].filter(Boolean).join(" \xB7 "),T=i("div",{class:"cxi-wrap"}),M=pt({title:"inbox",scope:Y()}),D=i("div",{class:"cxi-brief"}),ie=i("div",{class:"cxi-bar"}),fe=i("div",{class:"cxi-moment"}),ue=i("div",{class:"cxi-region"}),ve=i("div",{class:"cxi-page"});D.hidden=!0;let ne=()=>{let b=M.querySelector(".ui-page-scope");b&&(b.textContent=Y())},le={projectId:()=>e.projectId,appName:()=>e.appName,isMember:()=>e.isMember(),agent:()=>e.isMember()?null:e.status.snapshot().agent,onAuthError:()=>e.onAuthError(),toast:(b,Z,ee)=>e.toast(b,Z,ee),href:b=>e.href(b),go:b=>e.go(b),issueHref:b=>new URL(e.href({page:"inbox",id:b}),window.location.href).toString(),openKeySheet:b=>e.keys.openSheet(b),onChanged:b=>hn(b)},N=al(le),X=dl({rows:()=>_.rows(),setStatus:(b,Z,ee)=>St(b,Z,void 0,ee),restoreStatus:(b,Z,ee,xe)=>St(b,Z,ee,xe),sendToTracker:b=>N.sendToTracker(b),loadTracker:async()=>{if(n===null)return null;try{let[b,Z,ee]=await Promise.all([Jt(),Qt(n),Zt(n)]),xe=!!(b.github&&Z.repo),Ce=!!b.linear&&!!(ee.teamId||b.linear?.teamId);return b.configured==="linear"&&Ce?"Linear":xe?"GitHub":Ce?"Linear":null}catch(b){return b instanceof W&&!t.aborted&&e.onAuthError(),null}},onAuthError:()=>e.onAuthError(),toast:(b,Z,ee)=>e.toast(b,Z,ee),reload:async()=>{he(),e.status.refresh(),Ae.view()?.reload(),await ze({keepId:_.cursorId(),index:R()})},onChange:()=>{_.syncSelection(),h()},returnFocus:()=>_.focusRow(_.cursorId())}),_=ql({signal:t,frame:e.frame,region:ue,narrow:r,bulk:X,letterKeys:()=>e.keys.singleKeysEnabled(),analysisOff:()=>Dn(e.projectId),href:b=>e.href({page:"inbox",id:b}),onOpen:b=>Ae.open(b,"list"),onMoved:b=>w(b),focusFilter:()=>ce.input.focus()}),ce=oc({onDisplay:b=>ye(b==="reports"?{display:b,page:1,fix:null}:{display:b,page:1}),onSort:b=>{o.display!=="reports"&&ye({sort:b,order:"desc",page:1})},onSeverity:b=>ye({severity:b,page:1}),onCategory:b=>ye({category:b,page:1}),onStatus:b=>ye({status:b,page:1}),onQuery:b=>{b!==o.q&&ye({q:b,page:1},{replace:!0})},onExport:()=>{We()},onClearFix:()=>ye({fix:null,page:1})});ie.append(ce.root,X.root),T.append(M,D,ie,fe,ue),e.screen.append(T,ve);let h=()=>{ce.root.hidden=X.count()>0,ie.hidden=p===!1},R=()=>{let b=_.cursorId();return b===null?-1:_.rows().findIndex(Z=>Z.id===b)},w=b=>{let Z=Ae.openId();if(Z===null)return;let ee=_.rows(),xe=ee.findIndex(Ce=>Ce.id===b)-ee.findIndex(Ce=>Ce.id===Z);Math.abs(xe)===1?Ae.move(xe>0?1:-1):xe!==0&&Ae.open(b,"list")},I=()=>({install:e.href({page:"settings",section:"install"}),agent:e.href({page:"settings",section:"agent"}),ai:e.href({page:"settings",section:"ai"}),report:b=>e.href({page:"inbox",id:b})}),J=()=>{let b=v;v=[];for(let Z of b)Z()},se=()=>{let b=m!==null&&m.issues===0&&a?.empty?.kind==="no-open",Z=a!==null&&a.state.status!=="open"&&a.state.status!=="all";if(m===null||a===null||p===!1||b||Z){D.replaceChildren(),D.hidden=!0;return}D.hidden=!1,D.replaceChildren(Tr(m,{reports:e.inboxHref({display:"reports"}),issues:e.inboxHref({}),critical:e.inboxHref({severity:"critical"}),high:e.inboxHref({severity:"high"}),fixes:e.inboxHref({fix:"proposed"})},ds(e.status.snapshot().visit,Date.now())))};async function he(){if(n===null||t.aborted)return;u+=1;let b=u;try{let Z=await Ir(n,t);if(b!==u||t.aborted)return;m=Z,se()}catch(Z){Z instanceof W&&!t.aborted&&e.onAuthError()}}async function A(b,Z=!1){let ee=o,xe=ee.display==="reports",Ce=C(),je=()=>xe?null:e.status.snapshot().visit?.since??null,ut=je();ae=ut;let kt=$r(ee,n),De=de=>xe?Yt(de):we(ut===null?de:{...de,newSince:ut},b),[at,Wt]=await Promise.all([De(kt),xe?we(gl(ee,n),b):Promise.resolve(null)]),Je=at,y=null,O=Math.max(1,Math.ceil(Je.total/ee.perPage));ee.page>O&&(y=O,kt=$r({...ee,page:O},n),Je=await De(kt)),await Ce,V=!0,je()!==ut&&(ut=je(),ae=ut,Je=await De(kt));let H=Wt!==null?Wt.total:Je.total,$=Wt!==null?Wt.reportTotal:Je.reportTotal,G={state:y===null?ee:{...ee,page:y},params:kt,rows:Je.items,total:Je.total,counts:{issues:H,reports:$},clampedPage:y,empty:null,milestones:null};if(Je.total>0)return G;let Se=Ml(ee,kl(ee)),Ee=0;if(Se===null){let de=await we({...n?{project:n}:{},status:"resolved",perPage:"1"},b);if(Ee=xe?de.reportTotal:de.total,Ee>0)Se="no-open";else{let me=await we({...n?{project:n}:{},perPage:"1"},b);if(me.total>0&&!Z)return A(b,!0);Se=me.total>0?"no-open":"no-reports"}}if(G.empty={kind:Se,resolved:Ee},Se==="no-reports"&&!e.isMember()&&n!==null)try{G.milestones=await zr(n,e.status.snapshot().agent,{owner:!0,signal:b})}catch(de){if(de instanceof W)throw de}return G}let z={clearFilters:()=>ye({q:"",category:"",severity:"",url:"",from:"",to:"",fix:null,status:"open",page:1},{focus:!0}),clearText:()=>ye({q:"",page:1},{focus:!0}),viewResolved:()=>ye({status:"resolved",page:1},{focus:!0}),viewAll:()=>ye({status:"all",page:1},{focus:!0})},B=b=>{let Z=ue.querySelector(".cxi-blocked-added:focus")!==null;ue.replaceChildren(Pl({kind:b.empty?.kind??"filters",state:b.state,resolved:b.empty?.resolved??0,member:e.isMember(),milestones:b.milestones,links:I(),actions:z,signal:t,projectId:n,appName:e.appName,allowedHosts:oe,onAllowed:ee=>{oe=ee,a!==null&&a.rows.length===0&&(B(a),ue.querySelector(".cxi-blocked-added")?.focus())},onAuthError:()=>e.onAuthError()})),Z&&ue.querySelector(".cxi-blocked-added")?.focus()},te=(b,Z)=>{if(a=b,Q=U(),l=b.counts,c={total:b.counts.issues,reportTotal:b.counts.reports},d={display:b.state.display,params:b.params},p=b.empty?.kind!=="no-reports",b.clampedPage!==null&&(o={...o,page:b.clampedPage},e.setParams(Bo({page:b.clampedPage}),"replace")),X.prune(new Set(b.rows.map(ee=>ee.id))),b.rows.length===0)_.clear(),B(b),ue.removeAttribute("data-display");else{let ee={state:b.state,rows:b.rows,total:b.total,agentKnown:Q,switchLink:Pe(b.state),onPage:xe=>ye({page:xe},{focus:!0})};_.show(ee,Z)}ce.sync(o,l),ne(),h(),se(),Ae.refreshPosition(),Z.focus&&b.rows.length===0&&ce.input.focus(),P||(P=!0,q()),J(),L===null&&!E&&!t.aborted&&(L=tc({ctx:e,list:$t,appHasReports:p!==!1,open:ee=>Ae.open(ee,"list")}))},Pe=b=>{let Z=yl(b);return Z===null?null:{lead:Z.lead,link:Z.link,href:e.inboxHref(bl(b,{sort:Z.sort,order:"desc",page:1}))}},be=Tt({container:ue,shape:"inbox",rows:6,get loadingLabel(){return o.display==="reports"?"Loading reports\u2026":"Loading issues\u2026"},get failureText(){return o.display==="reports"?"Couldn't load reports.":"Couldn't load issues."},get hintText(){return un(s)??ln},load:b=>A(b),render:b=>te(b,S),onFailure:b=>{s=b,b instanceof W&&e.onAuthError(),a=null,se(),_.clear(),P||(P=!0,q()),J()}}),Le=b=>{S=b,x+=1,f?.abort();let Z=new Promise(ee=>v.push(ee));return be.run(),Z};async function ze(b){if(E||t.aborted)return;if(be.phase()!=="done")return Le(b);k+=1;let Z=k,ee=x;f?.abort();let xe=new AbortController;f=xe;try{let Ce=await A(xe.signal);if(Z!==k||ee!==x||t.aborted)return;te(Ce,b)}catch(Ce){if(xe.signal.aborted||t.aborted)return;Ce instanceof W?e.onAuthError():e.toast(Me(Ce),"error")}}function ye(b,Z={}){if(E||t.aborted)return;let ee=Bo(b);o=$o({...o,...b}),e.setParams(ee,Z.replace?"replace":"push"),X.clear(),ce.closeMenus(),ce.sync(o,l),ne(),Le(Z.focus?{focus:!0}:{})}async function We(){if(!g){g=!0,ce.setExporting(!0);try{let b=await Ai(vl(o,n));La(b,ic),t.aborted||e.toast(`downloaded ${ic}`,"done")}catch(b){if(t.aborted)return;b instanceof W?e.onAuthError():e.toast(Me(b),"error")}finally{g=!1,ce.setExporting(!1)}}}function hn(b){if(E||t.aborted)return;if(he(),zf.has(b.kind)&&e.status.refresh(),b.kind==="deleted"){let ee=_.neighbour(b.submissionId,1)??_.neighbour(b.submissionId,-1),xe=_.rows().findIndex(Ce=>Ce.id===b.submissionId);Ae.close(),ze({keepId:ee,index:xe}).then(()=>_.focusRow(ee));return}let Z=()=>Ae.view()?.reload();if(Ae.mode()==="page"){ze({keepId:_.cursorId(),index:R()}).then(Z);return}Z(),ze({keepId:_.cursorId(),index:R()})}let $t={rows:()=>_.rows(),labelOf:b=>_.labelOf(b),position:b=>_.position(b),neighbour:(b,Z)=>_.neighbour(b,Z),sortLabel:()=>Fo(o),setOpenRow:b=>_.setOpenRow(b),focusRow:b=>_.focusRow(b),setHidden:b=>{T.hidden=b},loaded:()=>F,query:()=>d,totals:()=>c,reload:async b=>{he(),await ze({keepId:b??_.cursorId(),index:R()})},patchRows:b=>_.patchRows(b),cursorId:()=>_.cursorId(),momentSlot:fe},Ae=Ul({ctx:e,host:le,actions:N,list:$t,pageContainer:ve}),to=e.keys.register(Ol({frame:e.frame,modes:Ae,actions:N,bulk:X,cursorId:()=>_.cursorId(),cursorRef:()=>{let b=_.cursorRow();return b===null?null:_r(b)},moveCursor:b=>_.moveCursor(b),toggleDisplay:()=>ye(o.display==="issues"?{display:"reports",page:1,fix:null}:{display:"issues",page:1}),exportList:()=>{We()},copyLabel:()=>Q?"copy for claude code":"copy fix prompt"}));It(window,"resize",()=>_.refold(),t);let Kn=new MutationObserver(()=>_.refold());Kn.observe(e.frame,{attributes:!0,attributeFilter:["data-pane-open"]});let xi=e.status.subscribe(b=>{a!==null&&(b.visit?.since??null)!==ae&&a.state.display==="issues"&&ze({keepId:_.cursorId(),index:R()});let Z=JSON.stringify(b.visit??null);Z!==pe&&(pe=Z,a!==null&&se());let ee=a?.milestones??null;if(a!==null&&ee!==null){let Ce=Ll(ee,b.agent);Ce.agent!==ee.agent&&(a.milestones=Ce,a.rows.length===0&&a.empty?.kind==="no-reports"&&B(a))}let xe=U();xe!==Q&&(Q=xe,a!==null&&a.rows.length>0&&_.repaint({agentKnown:Q}))});return ne(),h(),ce.sync(o,l),e.location.id&&Ae.open(e.location.id,"link"),he(),Le({}),{syncItem:b=>Ae.syncItem(b),onEscape:()=>Ae.onEscape()?!0:X.count()===0?!1:(X.clear(),!0),focusFilter:()=>{let b=Ae.mode();return b==="page"||b==="phone"?!1:(ce.input.focus(),ce.input.select(),!0)},keyHints:()=>e.keys.singleKeysEnabled()?Ae.mode()===null?[{keys:"j k",label:"move"},{keys:"\u23CE",label:"open"},{keys:"c",label:"copy"},{keys:"/",label:"filter"},{keys:"?",label:"all keys"}]:Hl(Ae.activeRef(),_n(e.frame)!==null):null,titleLeaf:()=>Ae.titleLeaf(),exportList:()=>{We()},destroy:()=>{E||(E=!0,L?.destroy(),L=null,Ae.destroy(),to(),xi(),Kn.disconnect(),f?.abort(),ce.dispose(),be.dispose(),J())}}}var ac={needsProject:!0,mount:e=>Bf(e)};var Go=[7,30,90],Ff=30,jf=["critical","high","medium","low"],zn="undistilled",sc=["bug","confusing","idea","other"],qf=4;function Wo(e){let t=Number(e);return Go.find(n=>n===t)??Ff}function mn(e){return Ge(`${e}T12:00:00`)}function Vo(e){return e.reduce((t,n)=>t+n.count,0)}function lc(e){return e.reduce((t,n)=>Math.max(t,n.count),0)}function cc(e,t){let n=Vo(e);if(n===0)return`No reports in the last ${t} days.`;let r=e[0];for(let o of e)o.count>=r.count&&(r=o);return`${ge(n,"report")} in the last ${t} days, peak ${r.count} on ${mn(r.date)}.`}function dc(e){return e>=1&&e<=qf}function pc(e){return`Early days: ${ge(e,"report")} so far.`}function Yo(e){if(e<=0)return[{value:0,at:0}];let t=Math.round(e/2),n=[{value:0,at:0}];return t>0&&t<e&&n.push({value:t,at:t/e}),n.push({value:e,at:1}),n}function uc(e){if(e.length===0)return[];let t=e[Math.floor(e.length/2)];return[mn(e[0].date),mn(t.date),mn(e[e.length-1].date)]}function fc(e){let t=e.reduce((n,r)=>Math.max(n,r.count),0);return e.map(n=>({...n,width:t>0?Math.round(n.count/t*1e3)/10:0}))}function mc(e){let t=jf.map(r=>({key:r,count:e[r]??0})),n=e[zn]??0;return n>0&&t.push({key:zn,count:n}),fc(t)}function xc(e){let t=Object.keys(e).filter(r=>r!==zn&&!sc.includes(r)),n=[...sc,...t];return fc(n.map(r=>({key:r,count:e[r]??0})).filter(r=>r.count>0))}var Kf="http://www.w3.org/2000/svg",Wr=10,Uf=1,Gf=8,ht=100,gc=[3,5,4,7,6,9,5,8,12,7,6,10,14,9,7,11,8,6,9,13,10,8,12,15,11,9,7,10,13,9];function Vr(e,t){let n=document.createElementNS(Kf,e);for(let[r,o]of Object.entries(t))n.setAttribute(r,String(o));return n}function vc(e,t,n){let r=i("a",{class:e,href:t,text:n});return r.setAttribute("data-cx-nav","exact"),r}function hc(e,t,n){let r=Vr("svg",{class:"cxo-chart-svg",viewBox:`0 0 ${Math.max(1,e.length)*Wr} ${ht}`,preserveAspectRatio:"none",focusable:"false"});for(let o of Yo(t))o.at>0&&r.append(Vr("line",{class:"cxo-chart-grid",x1:0,x2:e.length*Wr,y1:ht-o.at*ht,y2:ht-o.at*ht,"vector-effect":"non-scaling-stroke"}));return r.append(Vr("line",{class:"cxo-chart-base",x1:0,x2:e.length*Wr,y1:ht,y2:ht,"vector-effect":"non-scaling-stroke"})),e.forEach((o,a)=>{if(o.count<=0||t<=0)return;let s=o.count/t*ht;r.append(Vr("rect",{class:n,x:a*Wr+Uf,y:ht-s,width:Gf,height:s}))}),r}function Wf(e,t){let n=lc(e),r=hc(e,n,"cxo-chart-bar");r.setAttribute("role","img"),r.setAttribute("aria-label",t);let o=i("div",{class:"cxo-y","aria-hidden":"true"});for(let l of Yo(n)){let c=i("span",{class:"cxo-y-label",text:String(l.value)});c.style.setProperty("--at",`${Math.round(l.at*1e3)/10}%`),o.append(c)}let a=i("div",{class:"cxo-chart-plot"},[o]);a.append(r);let s=i("div",{class:"cxo-x","aria-hidden":"true"},uc(e).map(l=>i("span",{class:"cxo-x-label",text:l})));return i("figure",{class:"cxo-chart"},[a,s])}function Vf(e){let t=cn({label:"daily reports",columns:[{key:"day",label:"day",cell:n=>mn(n.date)},{key:"count",label:"reports",cell:n=>String(n.count),align:"end"}],rows:e,empty:"No days to show.",rowKey:n=>n.date});return Ft({summary:"view daily counts",children:[t]})}function bc(e,t,n){let r=[i("p",{class:"cxo-summary",text:t})];return n&&r.push(i("p",{class:"cxo-sparse",text:n})),r.push(Wf(e,t),Vf(e)),Ie({heading:"Reports per day",id:"cxo-volume",level:2,children:r})}function Yf(e,t){let n=i("span",{class:`cxo-row-fill ${t}`});return n.style.setProperty("--w",`${e}%`),i("span",{class:"cxo-row-bar","aria-hidden":"true"},[n])}function Xo(e,t,n){return[i("span",{class:"cxo-row-label"},[e]),Yf(t.width,n),i("span",{class:"cxo-row-count",text:String(t.count)})]}function yc(e,t){let n=e.map(r=>{if(r.key===zn){let a=i("div",{class:"cxo-row cxo-row-plain"});return a.append(...Xo(i("span",{class:"cxo-row-name",text:"not analysed"}),r,"cxo-fill-muted")),a}let o=i("a",{class:"cxo-row",href:t.inboxHref({severity:r.key,status:"all"})});return o.setAttribute("data-cx-nav","exact"),o.append(...Xo(dt(r.key),r,`cxo-fill-${r.key}`)),o});return Ie({heading:"By severity",id:"cxo-severity",level:2,children:[i("div",{class:"cxo-rows"},n)]})}function wc(e,t){let n=e.length===0?[i("p",{class:"cxo-muted",text:"Nothing is categorised yet."})]:[i("div",{class:"cxo-rows"},e.map(r=>{let o=i("a",{class:"cxo-row",href:t.inboxHref({category:r.key,status:"all"})});return o.setAttribute("data-cx-nav","exact"),o.append(...Xo(Ye(r.key),r,"cxo-fill-neutral")),o}))];return Ie({heading:"By category",id:"cxo-category",level:2,children:n})}function kc(e,t){let n=e.length===0?[i("p",{class:"cxo-muted",text:"No pages yet."})]:[i("div",{class:"cxo-pages"},e.map(r=>i("div",{class:"cxo-page-row"},[i("span",{class:"cxo-page-path",text:Ze(r.url)??r.url}),i("span",{class:"cxo-row-count",text:String(r.count)}),vc("cxo-page-link",t.inboxHref({url:r.url,status:"all"}),"open issues on this page \u2192")])))];return Ie({heading:"Top pages",id:"cxo-pages",level:2,children:n})}function Sc(e,t){let n=i("p",{class:"cxo-failures",text:`${ge(e,"report")} couldn't be analysed \xB7 `});return n.append(vc("cxo-failures-link",t.inboxHref({display:"reports",status:"all"}),"view reports \u2192")),n}function Ec(e){let t=gc.map((s,l)=>({date:String(l),count:s})),n=Math.max(...gc),r=i("div",{class:"cxo-ghost","aria-hidden":"true"},[i("p",{class:"cxo-ghost-eyebrow",text:"example"})]);r.append(hc(t,n,"cxo-ghost-bar"));let o=Ve({label:"install the widget",href:e.href({page:"settings",section:"install"}),variant:"primary"});o.setAttribute("data-cx-nav","");let a=Ke({heading:"Insights appear after your first reports",body:"Send a test report to see the first chart.",action:o});return i("div",{class:"cxo-empty"},[r,a])}var Xf=3;function Jf(e,t,n){let r=e.trend.series,o=Vo(r);if(o===0&&e.total===0)return Ec(n);let a=i("div",{class:"cxo-insights"});return a.append(bc(r,cc(r,t),dc(o)?pc(o):null),i("div",{class:"cxo-pair"},[yc(mc(e.bySeverity),n),wc(xc(e.byCategory),n)]),kc(e.urls,n)),e.failures.length>0&&a.append(Sc(e.failures.length,n)),a}var Tc={needsProject:!0,mount(e){let t=e.projectId;if(!t)return;let n=Wo(new URLSearchParams(window.location.search).get("days")),r=!1,o=xt({label:"range",options:Go.map(l=>({value:String(l),label:`${l} days`})),value:String(n),onChange:l=>{n=Wo(l),e.setParams({days:String(n)},"replace"),s.run()}}),a=i("div",{class:"cxo-body"});e.screen.append(i("div",{class:"cxo-page"},[pt({title:"insights",scope:e.appName?e.appName.toLowerCase():void 0,actions:o.root}),a]));let s=Tt({container:a,shape:"settings",rows:Xf,loadingLabel:"Loading insights",failureText:"Could not load insights.",load:async()=>{let l=n;try{return await Ci(l,t)}catch(c){if(!(c instanceof W))throw c;return r||(r=!0,e.onAuthError()),new Promise(()=>{})}},render:l=>a.replaceChildren(Jf(l,l.trend.days||n,e))});return s.run(),{destroy:()=>s.dispose()}}};var Qf=864e5,Zf=6,em=5,tm=5;function nm(e){return wn(e-Zf*Qf)}async function Lc(e,t){let n=nm(Date.now()),[r,o]=await Promise.all([Ir(e,t),Yt({project:e,status:"open",from:n,perPage:"1"})]);return{facts:r,week:o.total,weekFrom:n}}async function Ac(e,t){let n=await we({project:e,status:"open",sort:"impact",dir:"desc",perPage:String(em)},t);return{items:n.items,total:n.total}}async function Cc(e){return(await ps({project:e,limit:tm})).items}async function rm(e){try{return(await _i()).teams.find(t=>t.id===e)?.name??null}catch(t){if(t instanceof W)throw t;return null}}async function Ic(e){try{return await e}catch(t){if(t instanceof W)throw t;return}}async function Rc(e){let t=await Jt(),[n,r]=await Promise.all([t.github?Ic(Qt(e)):null,t.linear?Ic(Zt(e)):null]),o=r&&r.teamId?await rm(r.teamId):null;return[{name:"GitHub",connected:!!t.github,target:n&&n.repo?n.repo:null,...n===void 0?{unavailable:!0}:{}},{name:"Linear",connected:!!t.linear,target:r&&r.teamId?o??"Linear team":null,...r===void 0?{unavailable:!0}:{}}]}var om="cxo-agent",im="cxo-send",am="No fixes recorded yet. Ask your agent to run /mcp__testosaurus__fix_top_issue.";function Bn(e,t,n,r){let o=i("a",{class:e,href:t,text:n});return o.setAttribute("data-cx-nav",r?"exact":""),o}function Mc(e,t,n,r){let o=tt({failureText:n},r);return{element:Ie({heading:e,id:t,level:2,children:[o.element]}),error:o}}function Jo(e,t,n,r){let o=i("div",{class:"cxo-stat"},[i("p",{class:"cxo-stat-eyebrow",text:e}),t]);return r&&o.append(r),o.append(n),o}function Pc(e,t){let{facts:n}=e,r=Tr(n,{reports:t.inboxHref({display:"reports"}),issues:t.inboxHref({}),critical:t.inboxHref({severity:"critical"}),high:t.inboxHref({severity:"high"}),fixes:t.inboxHref({fix:"proposed"})}),o=n.critical>0?i("p",{class:"cxo-stat-critical",text:`${n.critical} critical`}):void 0,a=i("p",{class:n.fixes>0?"cxo-stat-num fix-count":"cxo-stat-num cxo-stat-zero",text:String(n.fixes)}),s=i("div",{class:"cxo-stats"},[Jo("open issues",i("p",{class:"cxo-stat-num",text:String(n.issues)}),Bn("cxo-stat-link",t.inboxHref({}),"view inbox \u2192",!0),o),Jo("new reports this week",i("p",{class:"cxo-stat-num",text:String(e.week)}),Bn("cxo-stat-link",t.inboxHref({display:"reports",from:e.weekFrom}),"view \u2192",!0)),Jo("fixes waiting for review",a,Bn("cxo-stat-link",t.inboxHref({fix:"proposed"}),"review \u2192",!0))]);return i("div",{class:"cxo-glance"},[r,s])}function sm(e,t,n){let r=Et(e.severity),o=r?i("span",{class:"cxo-issue-sev"},[dt(r)]):i("span",{class:"cxo-issue-sev"},[i("span",{class:"cxo-sev-none","aria-hidden":"true",text:"\u2014"}),i("span",{class:"cxk-sr",text:"not analysed"})]),a=i("span",{class:"cxo-issue-title",text:Xe(e)}),s=t.isMember(),l=s?yn(e,!1):null,c=l!==null&&l.kind!=="none"?i("span",{class:"cxo-issue-main"},[a,i("span",{class:"cxo-issue-meta"},[Kt(l)])]):a,d=[o,c,nr(e.report_count)];s||d.push(i("span",{class:"cxo-issue-chip"},[Kt(yn(e,n))]));let p=i("a",{class:`cxo-issue${t.isMember()?" cxo-issue-member":""} ${r?tr(r):"ui-rail"}`,href:t.href({page:"inbox",id:e.id})},d);return p.setAttribute("data-cx-nav",""),p}function Hc(e,t,n){if(e.items.length===0&&!n)return null;let r=t.status.snapshot().agent,o=r!==null&&r.kind!=="none",a=e.items.length===0?[i("p",{class:"cxo-muted",text:"No open issues."})]:[i("div",{class:"cxo-issues"},e.items.map(c=>sm(c,t,o)))],s=e.items.length>0?[Bn("cxo-top-all",t.inboxHref({}),`all ${ge(e.total,"open issue")} \u2192`,!0)]:void 0,l=Ie({heading:"Top issues",id:"cxo-top",level:2,children:a,footer:s});return l.classList.add("cxo-top"),l}function lm(e,t,n){let r=Ue({id:e.submissionId??e.issueId,issue_id:e.issueId}),o=e.submissionId?Bn("cxo-log-ref",t.href({page:"inbox",id:e.submissionId}),r,!1):i("span",{class:"cxo-log-ref",text:r}),a=i("li",{class:"cxo-log"},[i("span",{class:"fix-mark","aria-hidden":"true",text:"\u2713"})]);return a.append(document.createTextNode(` ${ct(e.client,e.agent)??"your agent"} `),i("span",{class:"fix-word",text:e.state==="shipped"?"shipped a fix":"proposed a fix"}),document.createTextNode(" for "),o,document.createTextNode(` \xB7 ${nn(e.createdAt,n)}`)),a}function Oc(e,t){let n=[],r=t.status.snapshot().agent;if(!t.isMember()&&r!==null&&n.push(i("p",{class:"cxo-agent-state"},[zt(r,t.href({page:"settings",section:"agent"}))])),e.length===0)n.push(i("p",{class:"cxo-muted",text:am}));else{let o=Date.now();n.push(i("ul",{class:"cxo-logs"},e.map(a=>lm(a,t,o))))}return Ie({heading:"Agent",id:om,level:2,children:n})}function cm(e,t,n){let r=i("a",{class:"cxo-dest",href:t},[i("span",{class:"cxo-dest-name",text:e.name})]);return e.unavailable?r.append(document.createTextNode(" \xB7 "),i("span",{class:"cxo-dest-target",text:"unavailable"})):e.connected?r.append(document.createTextNode(" \xB7 connected \xB7 "),i("span",{class:"cxo-dest-target",text:e.target??(e.name==="GitHub"?"choose a repository":"choose a team")})):n?r.append(document.createTextNode(" \xB7 not connected")):r.append(document.createTextNode(" \xB7 not connected \xB7 "),i("span",{class:"cxo-dest-action",text:"connect"})),r.setAttribute("data-cx-nav",""),r}function Nc(e,t){let n=t.href({page:"settings",section:"integrations"});return Ie({heading:"Send issues to",id:im,level:2,children:[i("div",{class:"cxo-dests"},e.map(r=>cm(r,n,t.isMember())))]})}var _c=1e3;function dm(e){let n=e.getRootNode().activeElement;return n&&e.contains(n)?n:null}function pm(e){let t=e.getAttribute("href"),n=e.tagName.toLowerCase();return t!==null?`${n}[href="${CSS.escape(t)}"]`:e.className?`${n}.${e.className.trim().split(/\s+/).map(r=>CSS.escape(r)).join(".")}`:n}function xn(e){let t=i("div",{class:"cxo-slot"}),n,r=0,o=0,a=0,s=null,l=()=>{window.clearTimeout(a),a=0},c=async()=>{try{return{ok:!0,data:await e.load(e.signal)}}catch(x){let k=x instanceof W;return k&&e.onAuth(),{ok:!1,error:x,auth:k}}},d=x=>{let k=dm(t),f=k?pm(k):null,S=e.show(x);t.replaceChildren(...S?[S]:[]),f&&t.querySelector(f)?.focus()},p=x=>{let k=wa(r);x(k);let f=()=>{if(k-=1,k<=0){u(!1);return}x(k),a=window.setTimeout(f,_c)};a=window.setTimeout(f,_c)},m=x=>{if(l(),x.ok){r=0,s=null,n=x.data,d(x.data);return}if(x.auth||e.signal.aborted)return;r+=1;let k=Mc(e.heading,e.id,e.failureText,()=>{u(!1)});e.className&&k.element.classList.add(e.className),s=k.error.setRetrying,t.replaceChildren(k.element),p(k.error.setSeconds)};async function u(x){o+=1;let k=o;l(),s?.(!0);let f=await c();k!==o||e.signal.aborted||!f.ok&&x&&n!==void 0||m(f)}return{host:t,data:()=>n,attempt:c,paint:m,reload:u,rerender:()=>{n!==void 0&&d(n)},dispose:()=>{o+=1,l()}}}var um=4;function fm(e){return e!==null&&(e.kind==="active"||e.kind==="idle")}var Dc={needsProject:!0,mount(e){let t=e.projectId;if(!t)return;let n=!1,r=()=>{n||(n=!0,e.onAuthError())},o={signal:e.signal,onAuth:r},a=()=>{let E=s.data();return E==null||E.report==="done"},s=xn({...o,heading:"Setup",id:"cxo-setup",failureText:"Could not load the setup steps.",load:E=>Al(t)?Promise.resolve(null):zr(t,e.status.snapshot().agent,{owner:!e.isMember(),signal:E}),show:E=>{if(E===null)return null;let P=Br(E,{install:e.href({page:"settings",section:"install"}),agent:e.href({page:"settings",section:"agent"}),ai:e.href({page:"settings",section:"ai"}),report:q=>e.href({page:"inbox",id:q})});return P===null&&Cl(t),P}}),l=xn({...o,heading:"Overview",id:"cxo-stats",failureText:"Could not load the numbers.",load:E=>Lc(t,E),show:E=>Pc(E,e)}),c=xn({...o,heading:"Top issues",id:"cxo-top",className:"cxo-top",failureText:"Could not load the top issues.",load:E=>Ac(t,E),show:E=>Hc(E,e,a())}),d=xn({...o,heading:"Agent",id:"cxo-agent",failureText:"Could not load the agent activity.",load:()=>Cc(t),show:E=>Oc(E,e)}),p=xn({...o,heading:"Send issues to",id:"cxo-send",failureText:"Could not load the trackers.",load:()=>Rc(t),show:E=>Nc(E,e)}),m=[s,l,c,d,p],u=i("div",{class:"cxo-columns"}),x=()=>{u.replaceChildren(...fm(e.status.snapshot().agent)?[d.host,p.host]:[p.host,d.host])},k=i("div",{class:"cxo-body"});e.screen.append(i("div",{class:"cxo-page"},[pt({title:"overview",scope:e.appName?e.appName.toLowerCase():void 0}),k]));let f=!1,S=Tt({container:k,shape:"settings",rows:um,loadingLabel:"Loading overview",failureText:"Could not load the overview.",load:async()=>{let E=await Promise.all(m.map(P=>P.attempt()));return E.some(P=>!P.ok&&P.auth)?new Promise(()=>{}):E},render:E=>{k.replaceChildren(s.host,l.host,c.host,u),x(),m.forEach((P,q)=>P.paint(E[q])),f=!0,L(e.status.snapshot())}});S.run();let v=e.status.snapshot().openIssues,g=JSON.stringify(e.status.snapshot().agent);function L(E){if(!f)return;if(E.openIssues!==v){v=E.openIssues;for(let q of[l,c,d])q.reload(!0)}let P=JSON.stringify(E.agent);P!==g&&(g=P,x(),s.reload(!0),c.rerender(),d.rerender())}return e.status.subscribe(L),{destroy:()=>{S.dispose();for(let E of m)E.dispose()}}}};var Ot=[{scope:"triage",label:"triage key",hint:"Reads issues and records fixes. It can't change settings, delete data or start paid runs."},{scope:"readonly",label:"read-only key",hint:"Reads reports and issues. Every change is refused."},{scope:"full",label:"full-access key",hint:"Can change settings and data like you can."}];function mm(e){let t=e.scope??(e.readonly?"readonly":"full");return Ot.find(n=>n.scope===t)??Ot[2]}function xm(e,t){let n=or({hasKey:!0,agent:e.name,lastUsedMs:e.lastUsedAt?Date.parse(e.lastUsedAt):null,nowMs:t}),r=n.kind==="active"?"active":n.kind==="idle"?"idle":"ready",o=n.kind==="active"?`active ${n.ago} ago`:n.kind==="idle"?`last active ${n.ago} ago`:"not used yet";return i("span",{class:`agent-connection agent-connection-${r}`},[i("span",{class:"agent-dot","aria-hidden":"true",text:r==="active"?"\u25CF":"\u25CB"}),i("span",{text:` ${o}`})])}var Qo=" \xB7 ";function gm(e,t){if(!e.client)return{head:e.name,app:null};let n=t.filter(r=>r!==""&&e.name.length>r.length+Qo.length&&e.name.endsWith(`${Qo}${r}`)).sort((r,o)=>o.length-r.length)[0];return n===void 0?{head:e.name,app:null}:{head:e.name.slice(0,e.name.length-n.length-Qo.length),app:n}}function vm(e,t){let n=e.client?ct(e.client,null):null,{head:r,app:o}=gm(e,t),a=[i("span",{class:"cxu-key-name",text:r||"untitled key"})];return n&&a.push(i("span",{class:"cxu-key-client",text:n})),o&&a.push(i("span",{class:"cxu-key-origin",text:`connected from ${o}`})),i("span",{class:"cxu-key-cell"},a)}function $c(e){return cn({label:"access keys",rows:e.keys.filter(t=>t.revokedAt===null),rowKey:t=>t.id,empty:"No access keys yet. Connect an agent above and its key appears here.",columns:[{key:"name",label:"name",cell:t=>vm(t,e.appNames)},{key:"kind",label:"kind",cell:t=>mm(t).label},{key:"app",label:"app",cell:()=>"all apps"},{key:"last",label:"last active",cell:t=>xm(t,e.nowMs)},{key:"created",label:"created",cell:t=>Ge(t.createdAt)},{key:"action",label:"",align:"end",cell:t=>{let n=j({label:"revoke",variant:"danger",size:"dense"});return n.setAttribute("aria-label",`revoke ${t.name||"untitled key"}`),n.addEventListener("click",()=>e.onRevoke(t,n)),n}}]})}var zc="cxu-origin",Bc="Enter an origin like https://app.example.com.",hm="Platform origins need your authenticator code.";function bm(e){try{let t=new URL(e);return(t.protocol==="https:"||t.protocol==="http:")&&t.hostname!==""}catch{return!1}}function ym(e,t){return cn({label:"platform origins",rows:e,rowKey:n=>n,empty:"No platform origins added.",columns:[{key:"origin",label:"origin",cell:n=>i("span",{class:"cxu-mono",text:n})},{key:"action",label:"",align:"end",cell:n=>{let r=j({label:"remove",variant:"danger",size:"dense"});return r.setAttribute("aria-label",`remove ${n}`),r.addEventListener("click",()=>t(n,r)),r}}]})}function Fc(e){let t=i("div",{class:"cxu-origins-list"}),n=(p,m)=>{vr({ctx:e,opener:m,eyebrow:"remove origin",title:`Remove ${p}?`,body:"It stops being allowed over CORS for the whole platform.",confirm:"remove origin",failure:"Couldn't remove this origin. Try again.",run:()=>yo(()=>Ui(p)),then:async()=>{await a.reload(),e.isCurrent()&&br(t.closest(".cxk-card"))}})},r=async()=>{let p=await Oa();p==="verified"?await a.reload():p==="signed-out"&&e.onAuthError()},o=()=>{let p=j({label:"enter code",variant:"secondary"});return p.addEventListener("click",()=>{r()}),[gt(hm),p]},a=hr({ctx:e,container:t,loadingLabel:"Loading platform origins",failureText:"Couldn't load platform origins.",rows:2,load:async()=>{try{return(await qi()).items}catch(p){if(Ha(p))return null;throw p}},render:p=>t.replaceChildren(...p===null?o():[ym(p,n)])});a.controller.run();let s=$e({id:zc,label:"origin",placeholder:"https://app.example.com",validate:p=>bm(p.trim())?null:Bc}),l=j({label:"add origin",variant:"secondary",type:"submit"}),c=et({fields:[s],submit:l,successText:"\u2713 added",onAuthError:()=>e.onAuthError(),ariaLabel:"add a platform origin",failureText:p=>p instanceof qe&&p.status===400?Bc:Me(p),onSubmit:async p=>{await yo(()=>Ki(p[zc].trim())),e.isCurrent()&&(s.input.value="",await a.reload())}}),d=i("div",{class:"cxu-agent-operator"},[gt(`Allowed over CORS for the whole platform, in addition to ${window.location.host}.`),t,i("div",{class:"cxu-origins-add"},[c.root])]);return Ie({heading:"Platform origins (operators)",level:2,id:"cxu-agent-operator",children:[d]})}var wm="Your coding agent reads issues and records fixes with an access key. App tokens are different: they go in your page.",Zo="cxu-key-kind";function km(){let e=xo({label:"copy line",hint:"C",text:En(window.location.origin),variant:"secondary",size:"dense"}),t=i("pre",{class:"ui-code-scroll cxu-agent-line"},[i("code",{text:En(window.location.origin)})]);return t.setAttribute("tabindex","0"),t.setAttribute("role","group"),t.setAttribute("aria-label","agent connect line"),{node:i("div",{class:"ui-code cxu-agent-code"},[t,e.root]),copy:e.copy}}function Sm(e){let t=$e({id:"cxu-agent-intent",label:"what should your agent do? (optional)",hint:"Without it the agent gets a triage key: it reads issues and records fixes. With it the agent gets a full-access key and can change settings."}),n=j({label:"generate prompt",variant:"secondary",type:"submit"}),r=i("div",{class:"cxu-agent-prompt"}),o=et({fields:[t],submit:n,successText:null,onAuthError:()=>e.onAuthError(),onSubmit:async a=>{let s=(a["cxu-agent-intent"]??"").trim(),l=s===""?null:s,c=await ji(l);if(!e.isCurrent())return;let d=ir({code:Na(window.location.origin,c.token,l),ariaLabel:"one-time setup prompt",copyLabel:"copy prompt"});d.classList.add("cxu-prose"),r.replaceChildren(d,gt("Shown once. Generate a new prompt if you lose it."))},ariaLabel:"generate a one-time setup prompt"});return i("div",{class:"cxu-agent-setup"},[i("p",{class:"cxu-agent-setup-title",text:"one-time setup prompt"}),gt("Single-use, expires in 30 minutes. Don't share it."),o.root,r])}function Em(e){let t=km(),n=Ft({summary:"other ways",children:[Sm(e)]}),r=i("a",{class:"cxu-link",href:"/docs/agent-skill.md",text:"agent skill reference \u2197"});return r.setAttribute("target","_blank"),r.setAttribute("rel","noopener"),{card:Ie({heading:"Connect a coding agent",level:2,id:"cxu-agent-connect",children:[t.node,gt("Paste it into Claude Code in your app's folder. You approve the request in this browser."),n,i("p",{class:"cxu-muted"},[r])]}),copy:t.copy}}function Tm(e,t,n){let r=$e({id:"cxu-key-name",label:"key name",validate:d=>d.trim()===""?"Enter a name for the key.":null}),o=i("select",{id:Zo,class:"cxu-select"},Ot.map(d=>i("option",{value:d.scope,text:d.label})));o.value=Ot[0].scope;let a=i("p",{id:`${Zo}-hint`,class:"cxu-muted cxu-key-kind-hint",text:Ot[0].hint});o.setAttribute("aria-describedby",a.id);let s=i("label",{class:"cxu-kind-label",text:"kind"});s.setAttribute("for",Zo),o.addEventListener("change",()=>{a.textContent=Ot.find(d=>d.scope===o.value)?.hint??""});let l=j({label:"create key",variant:"secondary",type:"submit"}),c=et({fields:[r],controls:[i("div",{class:"cxu-kind"},[s,o,a])],values:()=>({kind:o.value}),submit:l,successText:null,onAuthError:()=>e.onAuthError(),ariaLabel:"create an access key",onSubmit:async d=>{let p=await Bi(d["cxu-key-name"].trim(),d.kind);e.isCurrent()&&(r.input.value="",t.replaceChildren(Im(p)),await n())}});return i("div",{class:"cxu-agent-new"},[i("h3",{class:"cxu-agent-new-title",text:"New key"}),c.root])}function Im(e){let t=xo({label:"copy key",text:e.key,size:"dense"});return i("div",{class:"cxu-agent-once",role:"group","aria-label":"new access key"},[i("div",{class:"cxu-agent-once-row"},[i("code",{class:"cxu-agent-once-key",text:e.key}),t.root]),i("p",{class:"cxu-agent-once-note",role:"status",text:"Copy it now. You won't see it again."})])}function Lm(){return Ft({summary:"what can each key do?",children:[gr(Ot.map(e=>[e.label,e.hint]))]})}function Am(e){let t=i("div",{class:"cxu-agent-keys"}),n=i("div",{class:"cxu-agent-once-slot"}),r=(a,s)=>{vr({ctx:e,opener:s,eyebrow:"revoke key",title:`Revoke ${a.name||"untitled key"}?`,body:"Your agent loses access at once.",confirm:"revoke key",failure:"Couldn't revoke this key. Try again.",run:()=>Fi(a.id),then:async()=>{await o.reload(),e.isCurrent()&&br(t.parentElement),e.status.refresh()}})},o=hr({ctx:e,container:t,loadingLabel:"Loading access keys",failureText:"Couldn't load your access keys.",rows:2,load:async()=>{let[a,s]=await Promise.all([zi(),st().catch(l=>{if(l instanceof W)throw l;return null})]);return{keys:a.items,appNames:s?s.items.map(l=>l.name):[]}},render:({keys:a,appNames:s})=>t.replaceChildren($c({keys:a,appNames:s,nowMs:Date.now(),onRevoke:r}))});return o.controller.run(),Ie({heading:"Access keys",level:2,id:"cxu-agent-keys",children:[t,n,Tm(e,n,o.reload),Lm()]})}function Cm(e){let t=e?`Your workspace owner ${e} manages agent access.`:"The workspace owner manages agent access.";return Ie({heading:"Agent access",level:2,id:"cxu-agent-managed",children:[gt(t)]})}var jc={needsProject:!1,mount(e){let t=i("div",{class:"cx-page cxu-page cxu-agent"},[pt({title:"agent access",scope:xr("account",null)})]);if(e.screen.replaceChildren(t),e.isMember())return t.append(Cm(e.access()?.ownerEmail??null)),{};let n=Em(e),r=Pa(e.href({page:"settings",section:"install"}),"install & domains"),o=i("p",{class:"cxu-muted"});return o.append("App tokens for your page live in each app's ",r,"."),t.append(gt(wm,"cxu-agent-intro"),n.card,Am(e),o),e.isOperator()&&t.append(Fc(e)),e.keys.register([{id:"copy-connect-line",keys:["c"],group:"everywhere",label:"copy the agent connect line",run:()=>(n.copy(),!0)}]),{keyHints:()=>e.keys.singleKeysEnabled()?[{keys:"c",label:"copy line"},{keys:"g i",label:"inbox"},{keys:"?",label:"all keys"}]:null}}};var Rm=429;function ei(e){return`/api/projects/${encodeURIComponent(e)}/webhook`}function qc(e){return ft(ei(e))}function ti(e,t){return ft(ei(e),void 0,{method:"PATCH",body:JSON.stringify(t)})}async function Kc(e){let t=await fetch(vi(`${ei(e)}/test`),{credentials:"same-origin",method:"POST"});if(t.status===401)throw new W;if(t.status===Rm){let n=0;try{let r=await t.json();n=typeof r?.retryAfterSeconds=="number"?r.retryAfterSeconds:0}catch{n=0}return{limited:!0,retryAfterSeconds:Math.max(1,Math.ceil(n))}}if(!t.ok)throw await hi(t);return{limited:!1,delivery:await t.json()}}function Uc(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),e=>e.toString(16).padStart(2,"0")).join("")}var Mm="Enter a full address that starts with https://.",Pm="signing secret \xB7 set",Hm="signing secret \xB7 none yet: saving generates one",Om="New signing secret. Copy it into your receiver now; it is not shown again.",Nm="Replace the signing secret?",_m="The old secret stops working immediately. Your receiver must use the new one.",Dm="Save a webhook URL first.",$m="Save a webhook URL below to turn these on.",zm=10;function Bm(e){try{let t=new URL(e.trim());return t.protocol==="https:"||t.protocol==="http:"}catch{return!1}}function Gc(e){return e?`webhook set for ${e}`:"no webhook set"}function Fm(e){return e.delivered?{ok:!0,text:`test delivered \xB7 ${e.status} in ${e.ms} ms`}:e.status!==null&&e.status>=300&&e.status<400?{ok:!1,text:"test failed \xB7 redirected, not followed"}:e.status!==null?{ok:!1,text:`test failed \xB7 ${[e.status,e.statusText].filter(Boolean).join(" ")}`}:e.error==="timeout"?{ok:!1,text:`test failed \xB7 no answer in ${zm} s`}:{ok:!1,text:"test failed \xB7 couldn't connect"}}function jm(e,t,n,r,o){let a=t.notify_new,s=t.notify_failed_distill,l=mr({id:"cxa-notify-high",label:"Email me about critical and high issues",checked:t.notify_high_severity}),c=mr({id:"cxa-notify-new",label:"Send a webhook for new reports",checked:o&&a,disabled:!o,onChange:S=>{a=S}}),d=mr({id:"cxa-notify-failed",label:"Send a webhook when analysis fails",checked:o&&s,disabled:!o,onChange:S=>{s=S}}),p=i("p",{class:"cxa-webhook-toggle-hint",id:"cxa-notify-webhook-hint",text:$m}),m=S=>{p.hidden=S;for(let v of[c.input,d.input])S?v.removeAttribute("aria-describedby"):v.setAttribute("aria-describedby",p.id)};m(o);let u=et({fields:[],controls:[l.root,c.root,d.root,p],submit:j({label:"save",variant:"secondary",type:"submit"}),ariaLabel:"Notifications",onAuthError:e.onAuthError,onSubmit:async()=>{let S={notifyNew:a,notifyHighSeverity:l.checked(),notifyFailedDistill:s};await Ri(t.id,S),t.notify_new=S.notifyNew,t.notify_high_severity=S.notifyHighSeverity,t.notify_failed_distill=S.notifyFailedDistill,k.saved()}}),x=Ie({heading:"Notifications",level:2,description:"How you want to hear about new reports.",children:r?[u.root,r]:[u.root]}),k=Tn(n,x,"notifications",()=>JSON.stringify([l.checked(),a,s]));return{root:x,setWebhook:S=>{c.input.disabled=!S,d.input.disabled=!S,c.set(S&&a),d.set(S&&s),m(S)}}}function qm(e,t,n,r,o,a){let s=r,l=$e({id:"cxa-webhook-url",label:"webhook URL",type:"url",value:r.url??"",placeholder:"https://example.com/hooks/testosaurus",autocomplete:"off",validate:L=>Bm(L)?null:Mm}),c=i("p",{class:"cxa-webhook-secret",role:"status"}),d=i("div",{class:"cxa-webhook-reveal"}),p=j({label:"generate a new secret",variant:"ghost",id:"cxa-webhook-generate"}),m=j({label:"send test",variant:"secondary",id:"cxa-webhook-test"}),u=Ia();u.element.classList.add("cxa-webhook-test-status");let x=()=>{c.textContent=s.secretSet?Pm:Hm,p.hidden=s.url===null,s.url===null?(m.setAttribute("aria-disabled","true"),m.title=Dm):(m.removeAttribute("aria-disabled"),m.removeAttribute("title"))},k=L=>{let E=ir({code:L,ariaLabel:"new signing secret",copyLabel:"copy"}),P=E.querySelector(".ui-code-scroll");return P.id="cxa-webhook-new-secret",E.classList.add("cxa-webhook-secret-code"),d.replaceChildren(i("p",{class:"cxa-webhook-secret-label",text:"new signing secret"}),E,i("p",{class:"cxa-note",role:"status",text:Om})),P},f=L=>{s={url:L,host:new URL(L).host,secretSet:!0},l.input.value=L,a(s.host),x()},S=et({fields:[l],controls:[c,d],submit:j({label:"save",variant:"secondary",type:"submit"}),secondary:[p,m],ariaLabel:"Webhook",onAuthError:e.onAuthError,onSubmit:async L=>{let E=L["cxa-webhook-url"].trim(),P=await ti(t.id,{url:E});e.isCurrent()&&(f(new URL(E).href),P.secret&&k(P.secret).focus(),g.saved())}});p.addEventListener("click",()=>{if(s.url===null)return;let L=s.url;lt({eyebrow:"signing secret",title:Nm,body:[i("p",{text:_m})],opener:p,labels:{close:"Close",cancel:"cancel",confirm:"replace secret",actionFailed:"Could not replace the signing secret."},onClose:E=>{E==="confirm"&&e.isCurrent()&&d.querySelector("#cxa-webhook-new-secret")?.focus()},onConfirm:async()=>{let E=Uc();try{await ti(t.id,{url:L,secret:E})}catch(P){let q=In(e,P);if(q)throw q;return}e.isCurrent()&&(s={...s,secretSet:!0},x(),k(E))}})}),m.addEventListener("click",()=>{s.url!==null&&(u.info("\u2026 sending test"),ke(m,!0),Kc(t.id).then(L=>{if(!e.isCurrent())return;if(L.limited){u.error(`wait ${L.retryAfterSeconds} s before the next test`);return}let E=Fm(L.delivery);E.ok?u.info(`\u2713 ${E.text}`):u.error(E.text)},L=>{e.isCurrent()&&Sr(e,L,u)}).finally(()=>ke(m,!1)))}),x();let v=Ie({heading:"Webhook",level:2,description:"Where we send the webhooks you turned on above.",children:[o,S.root,u.element]}),g=Tn(n,v,"webhook",()=>wr([l.input]));return v}var Wc=yr({className:"cxa-alerts",title:"alerts",loadingLabel:"Loading alert settings",failureText:"Couldn't load this app's alerts.",load:(e,t)=>t?Promise.resolve(null):qc(e.id),render:({ctx:e,app:t,data:n,body:r,guard:o})=>{let a=i("p",{class:"cxa-webhook-line",role:"status",text:Gc(n?n.host:t.webhook_host)}),s=n?!!n.url:!!t.webhook_host,l=jm(e,t,o,n?null:a,s);r.append(kr("Choose what reaches you when new reports arrive."),l.root),n&&r.append(qm(e,t,o,{url:n.url??null,host:n.host??null,secretSet:!!n.secretSet},a,c=>{a.textContent=Gc(c),l.setWebhook(c!==null)}))}});var Km="Give your app a name.";function Um(e,t,n){let r=$e({id:"cxa-app-name",label:"app name",value:t.name,autocomplete:"off",validate:c=>c.trim()===""?Km:null}),o=j({label:"save",variant:"secondary",type:"submit"}),a=et({fields:[r],submit:o,ariaLabel:"App name",onAuthError:e.onAuthError,onSubmit:async c=>{let d=c["cxa-app-name"].trim();if(await Pi(t.id,d),!e.isCurrent())return;t.name=d,r.input.value=d,l.saved(),e.appRenamed(t.id,d);let p=e.screen.querySelector(".ui-page-scope");p&&(p.textContent=xr("app",d))}}),s=Ie({heading:"App name",level:2,children:[a.root]}),l=Tn(n,s,"name",()=>wr([r.input]));return s}function ni(e){let t=i("p",{class:"cxa-general-row-label"},[i("span",{text:e.label})]);e.recommended&&t.append(" ",Ye("recommended",""));let n=i("div",{class:"cxa-general-row-text"},[t,i("p",{class:"cxa-general-row-note",text:e.note})]);return i("div",{class:"cxa-general-row"},[n,e.action])}function Gm(e,t){let n=Ie({heading:"Archive or delete",level:2,tone:"danger"}),r=i("div",{class:"cxk-card-body cxa-general-rows"});n.append(r);let o=c=>{let d=r.querySelector('[data-action="archive"]');d?.getAttribute("aria-busy")!=="true"&&(d?.setAttribute("aria-busy","true"),Hi(t.id,c).then(()=>{e.isCurrent()&&(t.archived=c,e.toast(c?`archived ${t.name}`:`restored ${t.name}`,"done"),e.appsChanged(),l())},p=>{e.isCurrent()&&(d?.removeAttribute("aria-busy"),Sr(e,p))}))},a=c=>{let d=t.submission_count,p=typeof d=="number";lt({eyebrow:"delete reports",title:`Delete every report in ${t.name}?`,body:[i("p",{text:`${p?`${ge(d,"report")}`:"Every report"} and their issues, screenshots and replays are removed. This can't be undone.`})],tone:"danger",typeToConfirm:{name:"delete reports",label:"type delete reports to confirm"},opener:c,labels:{close:"Close",cancel:"cancel",confirm:p?`delete ${ge(d,"report")}`:"delete reports",actionFailed:"Could not delete the reports."},onConfirm:async()=>{try{let{deleted:m}=await wi(t.id);t.submission_count=0,e.isCurrent()&&(e.toast(`deleted ${ge(m,"report")}`,"done"),e.status.refresh())}catch(m){let u=In(e,m);if(u)throw u}}})},s=c=>{let d=ur(t.name);lt({eyebrow:"delete app",title:`Delete ${t.name}?`,body:[i("p",{text:`${t.name}, its reports, tokens and settings are removed. This can't be undone.`})],tone:"danger",typeToConfirm:{name:d,label:`type ${d} to confirm`},opener:c,labels:{close:"Close",cancel:"cancel",confirm:`delete ${d}`,actionFailed:"Could not delete the app."},onConfirm:async()=>{try{await Oi(t.id),e.isCurrent()&&e.appsChanged()}catch(p){let m=In(e,p);if(m)throw m}}})};function l(){let c=t.archived===!0,d=j({label:c?"restore":"archive",variant:"secondary",onClick:()=>o(!c)});d.dataset.action="archive";let p=j({label:"delete reports",variant:"danger"});p.addEventListener("click",()=>a(p));let m=j({label:"delete app",variant:"danger"});m.addEventListener("click",()=>s(m)),r.replaceChildren(ni(c?{label:"Restore app",note:"Accepts reports again and shows the app in the switcher.",action:d}:{label:"Archive app",recommended:!0,note:"Stops new reports and hides the app from the switcher. You can restore it.",action:d}),ni({label:"Delete all reports",note:"Removes every report and issue in this app. The app, its tokens and settings stay.",action:p}),ni({label:"Delete app",note:"Removes the app, its reports, tokens and settings. This can't be undone.",action:m}))}return l(),n}var Vc=yr({className:"cxa-general",title:"general",loadingLabel:"Loading general settings",failureText:"Couldn't load this app's settings.",render:({ctx:e,app:t,body:n,guard:r,member:o})=>{n.append(kr("The name shown in the app switcher and the top bar."),Um(e,t,r)),o||n.append(Gm(e,t))}});function bt(e,t){return{needsProject:e,mount:async n=>{let r=sn("settings"),o=window.setTimeout(()=>n.screen.append(r),an),a;try{a=await t()}finally{window.clearTimeout(o),r.remove()}if(!(n.signal.aborted||!n.isCurrent()))return a?.mount(n)}}}var Yc={inbox:ac,insights:Tc,overview:Dc,"settings:general":Vc,"settings:install":bt(!0,async()=>(await Ne(_e.install)).installScreen),"settings:widget":bt(!0,async()=>(await Ne(_e.widget)).widgetScreen),"settings:ai":bt(!0,async()=>(await Ne(_e.ai)).aiScreen),"settings:alerts":Wc,"settings:data":bt(!0,async()=>(await Ne(_e.data)).dataScreen),"settings:agent":jc,"settings:integrations":bt(!1,async()=>(await Ne(_e.integrations)).integrationsScreen),"settings:team":bt(!1,async()=>(await Ne(_e.team)).teamScreen),"settings:billing":bt(!1,async()=>(await Ne(_e.billing)).billingScreen),"settings:security":bt(!1,async()=>(await Ne(_e.security)).securityScreen),setup:bt(!1,async()=>(await Ne(_e.setup)).setupScreen)};var Wm=["app","account","you"];function ri(e,t){return e==="app"&&t?`${Qn.app} \xB7 ${t}`:Qn[e]}function oi(){let e=new Map,t=new Map,n=Wm.map(o=>{let a=i("p",{class:"ui-eyebrow cx-subnav-eyebrow",id:`cx-subnav-${o}`,text:Qn[o]});t.set(o,a);let s=Jn.filter(c=>c.group===o).map(c=>{let d=i("a",{class:"cx-subnav-link","data-cx-nav":"","data-section":c.section,text:c.label});return e.set(c.section,d),i("li",{},[d])}),l=i("ul",{},s);return l.setAttribute("aria-labelledby",a.id),i("div",{class:"cx-subnav-group"},[a,l])});return{element:i("nav",{class:"cx-subnav","aria-label":"Settings sections"},n),update(o){let a=er(o.location,{narrow:o.narrow});for(let[s,l]of e)l.setAttribute("href",Fe({page:"settings",section:s},o.href)),s===a?l.setAttribute("aria-current","page"):l.removeAttribute("aria-current");for(let[s,l]of t){let c=ri(s,o.appName);l.textContent=c,s==="app"&&o.appName?l.setAttribute("title",c):l.removeAttribute("title")}}}}function Xc(e){let t=e.querySelector('[aria-current="page"]');if(!t||e.clientHeight===0)return;let n=t.offsetTop,r=n+t.offsetHeight;n<e.scrollTop?e.scrollTop=n:r>e.scrollTop+e.clientHeight&&(e.scrollTop=r-e.clientHeight)}var Jc=`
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
.cx-balance { min-width: 0; }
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
.cx-shell[data-takeover] .cx-topbar, .cx-shell[data-takeover] .cx-tabbar, .cx-shell[data-takeover] .cx-status-slot, .cx-shell[data-takeover] > .status-bar, .cx-shell[data-takeover] .cx-status-button, .cx-shell[data-takeover] .cx-balance { display: none; }
.cx-shell[data-takeover] .cx-main { min-height: 100dvh; padding-bottom: 0; }
.cx-takeover { min-height: 100dvh; }
.cx-takeover > .cx-screen { max-width: none; min-height: 100dvh; margin: 0; padding: 0; }
.cx-shell[data-takeover] ~ #cx-toasts { bottom: calc(var(--sp-3) + env(safe-area-inset-bottom)); }
:host([data-motion="reduced"]) *, :host([data-motion="reduced"]) *::before, :host([data-motion="reduced"]) *::after { transition: none !important; animation: none !important; }
`;var Qc=`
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
`;var Zc=`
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
`;var ed=`
.guidance-panel{min-width:0}.guidance-panel textarea,.guidance-panel select{width:100%;box-sizing:border-box;min-width:0;max-width:100%;border:1px solid var(--line-strong);background:var(--surface);color:var(--text);border-radius:8px;padding:10px 12px;font:inherit;line-height:1.6}.guidance-panel textarea{resize:vertical;min-height:140px}.guidance-panel p{line-height:1.6}.guidance-panel pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;line-height:1.6}.guidance-panel .form-row{display:flex;flex-wrap:wrap;gap:8px}.guidance-state-row{display:flex;justify-content:space-between;align-items:start;gap:16px}.guidance-state-row>span{flex-shrink:0;margin-top:12px}.guidance-status{margin-bottom:0}.guidance-author{font-size:12px}.guidance-handoff{display:grid;gap:12px;margin-top:20px;padding-top:20px;border-top:1px solid var(--line)}.guidance-handoff label{display:grid;gap:8px}.guidance-handoff>button{justify-self:start}.guidance-history{margin-top:16px}.guidance-history summary,.guidance-prompt summary{cursor:pointer;padding:8px 0}.guidance-history-entry{border-top:1px solid var(--line);padding-top:10px}.guidance-comparison{padding:14px;margin-top:16px;background:var(--raised);border:1px solid var(--line);border-radius:8px}.guidance-prompt textarea{font-family:var(--font-mono);font-size:12px}.guidance-panel button{min-height:36px}@media(max-width:600px){.guidance-state-row{display:block}.guidance-state-row>span{display:block;margin:4px 0 12px}.guidance-panel .form-row>button{flex:1 1 auto}}
.guidance-panel .guidance-handoff{margin-top:0;padding-top:0;border-top:0;margin-bottom:16px}.guidance-notes{margin-top:8px}.guidance-notes>summary{cursor:pointer;padding:8px 0;font-weight:600}
`;var td=`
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
`;var nd=`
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
`;var rd=`
#view .section-card, #view .panel { scroll-margin-top: 84px; }
`,od=`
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
`;var id=`
.funding-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:18px 0}.funding-option{min-width:0;padding:18px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.funding-option p{line-height:1.6}.funding-fields{display:grid;gap:12px;margin-top:18px}.funding-field{display:grid;gap:7px;font-size:12px;margin:12px 0}.funding-field input{width:100%;box-sizing:border-box;min-width:0;min-height:38px;padding:9px 11px;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--text);font:inherit}.funding-consent{display:flex;align-items:flex-start;gap:9px;line-height:1.6;font-size:12px;margin:16px 0}.funding-consent input{flex:0 0 auto;margin-top:4px}.funding-option .form-row{display:flex;flex-wrap:wrap;gap:10px}.funding-option summary,.funding-history summary{cursor:pointer;font-size:12px;line-height:1.5}.funding-history{margin-top:18px}.funding-history ul{padding-left:18px}.funding-history li{font-size:12px;line-height:1.6;margin:10px 0}.funding-history a{margin-left:12px}@media(max-width:850px){.funding-options{grid-template-columns:1fr}}
.coding-fields{align-items:start}.billing-block{padding:18px 0;border-bottom:1px solid var(--line)}.billing-block:last-of-type{border:0}
`;var ad=`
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
.balance-strip { display: flex; align-items: center; gap: 12px; padding: 8px 20px; font-size: 13px; color: var(--text); background: var(--raised); border-bottom: 1px solid var(--line); }
.balance-strip .balance-strip-icon { flex: 0 0 auto; font-size: 13px; line-height: 1; }
.balance-strip .balance-strip-text { flex: 1; }
.balance-strip.empty { background: var(--danger-soft); }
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
.balance-strip { padding: 9px 32px; font-size: 12px; }
.balance-strip-text { min-width: 0; overflow-wrap: anywhere; }
.btn-small { border-radius: 7px; font-size: 12px; font-weight: 550; padding: 7px 12px; }
.btn-small.primary { background: var(--primary); color: var(--primary-ink); border-color: var(--primary); }
.btn-small.primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn-small:disabled { opacity: .55; }
.invite-card { background: var(--surface); }
@media (max-width: 640px) {
  .balance-strip { padding-inline: 16px; flex-wrap: wrap; gap: 6px; }
  .balance-strip .btn-small { padding: 5px 8px; }
  .btn-small { min-height: 36px; padding: 8px 12px; }
  .invite-card { margin: 16px 0; padding: 20px; }
}
`;var sd=`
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
`,ld=`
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
`;var cd=[ad,Zc,id,Qc,nd,ed,rd,sd,td].join(`
`);var Vm=30,Ym=0,Yr=e=>e instanceof Date?e.getTime():new Date(e).getTime();function Be(e){return new Intl.NumberFormat("en-US").format(e)}function dd(e){return Yn(new Date(Yr(e)).toISOString(),{utc:!0,short:!0})}function ii(e){let t=new Date(Yr(e));return[t.getHours(),t.getMinutes(),t.getSeconds()].map(n=>String(n).padStart(2,"0")).join(":")}function Xm(e,t){switch(e.state){case"live":return{text:"live",className:"status-text live"};case"paused":return{text:"paused",className:"status-text"};case"stale":return{text:`updated ${rr(Yr(t)-Yr(e.updatedAt))} ago`,className:"status-text"};case"offline":return{text:`offline \xB7 retrying in ${e.retryInSeconds} s`,className:"status-text status-danger"}}}function Jm(e){if(e.popover)return e.popover;let t=`Checks for new reports every ${Vm} seconds while this tab is open.`;return e.lastCheckAt===void 0?t:`${t} Last check ${ii(e.lastCheckAt)}.`}function ai(e){let t=e.limit>0&&e.used>=e.limit,n=()=>{let a=e.limit>0?Math.min(100,Math.max(0,e.used/e.limit*100)):0;return i("span",{class:"status-meter","aria-hidden":"true"},[i("span",{class:"status-meter-fill",style:`width:${Math.round(a*10)/10}%`})])},r=a=>i("span",{class:"status-text",text:a});if(t){let a=e.plan==="free"?[n()]:[];return a.push(r(`limit reached \xB7 resets ${dd(e.resetsOn)}`)),{state:"limit",nodes:a}}if(e.plan==="beta")return{state:"beta",nodes:[r(`beta \xB7 pro until ${dd(e.proUntil??e.resetsOn)}`)]};let o=e.limit<0;return e.plan==="pro"?{state:"pro",nodes:[r(o?`pro \xB7 ${Be(e.used)} reports`:`pro \xB7 ${Be(e.used)}/${Be(e.limit)} reports`)]}:o?{state:"free",nodes:[r(`free \xB7 ${Be(e.used)} reports this month`)]}:{state:"free",nodes:[r("free \xB7 "),n(),r(`${Be(e.used)}/${Be(e.limit)} reports this month`)]}}function Qm(e){return e.limit!==void 0&&e.limit!==null&&e.limit>1?`${Be(e.count)} of ${Be(e.limit)} apps`:`${Be(e.count)} ${e.count===1?"app":"apps"}`}function Zm(e){let t=[];return e.forEach((n,r)=>{r>0&&t.push(document.createTextNode(" \xB7 ")),t.push(i("b",{class:"status-key",text:n.keys}),document.createTextNode(` ${n.label}`))}),t}function pd(e,t){let n=on({size:32}),r=`status-popover-${++Ym}`,o=i("button",{type:"button",class:"status-segment status-heartbeat","aria-expanded":"false","aria-controls":r}),a=i("div",{class:"status-popover",id:r,hidden:!0}),s=i("div",{class:"status-heartbeat-wrap"},[o,a]),l=i("a",{class:"status-segment status-agent","data-cx-nav":""}),c=i("a",{class:"status-segment status-plan","data-cx-nav":""}),d=i("button",{type:"button",class:"status-segment status-apps","aria-haspopup":"menu"}),p=i("button",{type:"button",class:"status-segment status-keys","aria-keyshortcuts":"?"}),m=i("footer",{class:"status-bar","aria-label":"Status"},[s,l,c,d,p]),u=e.heartbeat.state,x=()=>!a.hidden,k=g=>{g.composedPath().includes(s)||f()};function f(){x()&&(a.hidden=!0,o.setAttribute("aria-expanded","false"),document.removeEventListener("pointerdown",k,!0))}function S(){a.hidden=!1,o.setAttribute("aria-expanded","true"),document.addEventListener("pointerdown",k,!0)}o.addEventListener("click",()=>x()?f():S()),s.addEventListener("keydown",g=>{g.key!=="Escape"||!x()||(g.preventDefault(),g.stopPropagation(),f(),o.focus())}),s.addEventListener("focusout",g=>{let L=g.relatedTarget;L&&s.contains(L)||f()}),d.addEventListener("click",()=>t.onOpenApps(d)),p.addEventListener("click",()=>t.onOpenKeys(p));function v(g){let L=g.now??Date.now();u=g.heartbeat.state;let E=Xm(g.heartbeat,L);if(o.setAttribute("data-state",g.heartbeat.state),o.replaceChildren(n.element,i("span",{class:E.className,text:E.text})),a.textContent=Jm(g.heartbeat),g.heartbeat.state!=="live"&&n.stop(),l.hidden=g.agent===null,g.agent?(l.setAttribute("href",g.agent.href),l.replaceChildren(g.agent.content),l.title=l.textContent??""):l.removeAttribute("title"),c.hidden=g.plan===null,g.plan){let P=ai(g.plan);c.setAttribute("href",g.plan.href),c.setAttribute("data-state",P.state),c.replaceChildren(...P.nodes)}d.replaceChildren(i("span",{class:"status-text",text:Qm(g.apps)})),p.replaceChildren(...Zm(g.keys)),p.hidden=g.keys.length===0}return v(e),{element:m,testo:n,update:v,pollStarted(){u==="live"&&n.start()},pollFinished(g){g&&u==="live"?n.pulse():n.stop()},closePopover:f,destroy(){f(),n.destroy()}}}var ud=3e4,ex=[20,40,80],tx=1500,nx=ud/1e3,rx=-1;function fd(){return{status:e=>ft("/api/console/status",e?{project:e}:void 0),openCount:async e=>(await we({project:e,status:"open",perPage:"1"})).total}}function ox(e){let[t,n]=e.split("-").map(Number);return new Date(Date.UTC(t,n,1))}function ix(e,t){let n=e.access?.effectivePlan,r=e.access?.kind==="beta"?"beta":e.plan==="pro"||n==="pro"||n==="enterprise"?"pro":"free",o={plan:r,used:e.submissions,limit:Number.isFinite(e.allowance)&&e.allowance>=0?e.allowance:rx,resetsOn:ox(e.period),href:t};return r==="beta"&&e.access?.expiresAt&&(o.proUntil=e.access.expiresAt),o}function ax(e,t){let n=e.filter(o=>!o.revokedAt);if(n.length===0)return{kind:"none"};let r=null;for(let o of n)o.lastUsedAt&&(!r||Date.parse(o.lastUsedAt)>Date.parse(r.lastUsedAt))&&(r=o);return r?or({hasKey:!0,agent:ct(r.client,r.name)??r.name,lastUsedMs:Date.parse(r.lastUsedAt),nowMs:t}):{kind:"ready"}}function md(e,t){switch(e.state){case"live":return"live";case"paused":return"paused";case"stale":return`updated ${rr(t-new Date(e.updatedAt).getTime())} ago`;case"offline":return`offline \xB7 retrying in ${e.retryInSeconds} s`}}function sx(e){let t=`Checks for new reports every ${nx} seconds while this tab is open.`;return e===null?t:`${t} Last check ${ii(e)}.`}function lx(e){return Yn(new Date(e).toISOString(),{utc:!0,short:!0})}var cx=e=>e.limit>0&&e.used>=e.limit;function si(e,t,n){return{heartbeat:e.heartbeat,agent:e.agent?{content:zt(e.agent),href:t.agent}:null,plan:e.plan,apps:e.apps,keys:n}}function dx(e,t){return e.state==="offline"?`offline, retrying in ${e.retryInSeconds} s`:md(e,t)}function px(e){switch(e.kind){case"active":return`${e.agent} active ${e.ago} ago`;case"idle":return`${e.agent} last active ${e.ago} ago`;case"ready":return"agent key ready, not used yet";case"none":return"no agent"}}function ux(e){return cx(e)?"report limit reached":e.plan==="beta"?`beta, pro until ${lx(e.proUntil??e.resetsOn)}`:e.limit<0?`${Be(e.used)} reports`:`${Be(e.used)} of ${Be(e.limit)} reports`}function fx(e,t){let n=[dx(e.heartbeat,t)];return e.agent&&n.push(px(e.agent)),e.plan&&n.push(ux(e.plan)),`Status: ${n.join(", ")}`}function mx(e){return e.limit!==null&&e.limit>1?`${Be(e.count)} of ${Be(e.limit)} apps`:`${Be(e.count)} ${e.count===1?"app":"apps"}`}function xd(){let e=on({size:32}),t=i("span",{class:"agent-status-dot","aria-hidden":"true"}),n=i("button",{type:"button",class:"cx-status-button","aria-haspopup":"dialog"});n.append(e.element,t);let r="paused";return{element:n,testo:e,update(o){r=o.heartbeat.state,n.setAttribute("aria-label",fx(o,Date.now())),n.setAttribute("data-state",r),r!=="live"&&e.stop()},pollStarted(){r==="live"&&e.start()},pollFinished(o){o&&r==="live"?e.pulse():e.stop()},destroy(){e.destroy()}}}function gd(e,t,n,r){let o=e.heartbeat,a=o.state==="live"?"live":o.state==="offline"?"status-danger":"",s=[i("li",{},[i("span",{class:a,text:md(o,r)}),i("p",{class:"cx-status-note",text:sx(e.lastCheckAt)})])];if(e.agent&&s.push(i("li",{},[i("a",{href:t.agent,"data-cx-nav":""},[zt(e.agent)])])),e.plan){let c=ai(e.plan);s.push(i("li",{},[i("a",{class:"status-plan",href:t.billing,"data-cx-nav":"","data-state":c.state},c.nodes)]))}let l=i("button",{type:"button",text:`${mx(e.apps)} \xB7 switch app`});return l.addEventListener("click",()=>n.onOpenApps()),s.push(i("li",{},[l])),i("ul",{class:"cx-status-rows"},s)}function vd(e){let t=e.now??Date.now,n=e.intervalMs??ud,r={ready:!1,heartbeat:{state:"paused"},lastCheckAt:null,agent:null,plan:null,apps:{count:e.appCount(),limit:null},openIssues:null,visit:null},o=0,a=null,s=null,l=null,c=null,d=null,p=!1,m=!1,u=null,x=()=>({...r,apps:{...r.apps},visit:r.visit&&u!==null&&u===e.projectId()?{...r.visit}:null}),k=()=>{p||e.onChange(x())};function f(){a!==null&&clearTimeout(a),s!==null&&clearInterval(s),a=null,s=null}function S(){p=!0,f(),document.removeEventListener("visibilitychange",q)}function v(){if(f(),!(p||!m||document.hidden)){if(r.heartbeat.state==="offline"){s=setInterval(()=>{let F=r.heartbeat;if(F.state==="offline"){if(F.retryInSeconds<=1){g();return}r.heartbeat={...F,retryInSeconds:F.retryInSeconds-1},k()}},1e3);return}a=setTimeout(()=>{g()},n)}}function g(){return l||(d=e.projectId(),l=L().finally(()=>{l=null}),l)}async function L(){f(),e.onPoll?.("start",!0);let F=e.projectId(),[U]=await Promise.allSettled([e.sources.status(F)]);if(p||U.status==="rejected"&&!(U.reason instanceof W)&&!document.hidden&&(await new Promise(ae=>setTimeout(ae,tx)),p||(document.hidden||([U]=await Promise.allSettled([e.sources.status(F)])),p)))return;if(U.status==="rejected"&&U.reason instanceof W){S(),e.onAuthError();return}let Q=t(),V=U.status==="fulfilled";if(U.status==="fulfilled"){let ae=U.value;r.plan=ix(ae.usage,e.hrefs().billing),r.agent=ae.keys===null?null:ax(ae.keys,Q),r.apps.limit=ae.apps.limit;let oe=e.projectId();oe?oe===F&&(r.openIssues=ae.openIssues,r.visit=ae.visit??null,u=F):(r.openIssues=null,r.visit=null),r.lastCheckAt=Q,r.heartbeat={state:"live",lastCheckAt:Q},o=0}else document.hidden||(o+=1,r.heartbeat={state:"offline",retryInSeconds:ex[Math.min(o-1,2)],...r.lastCheckAt===null?{}:{lastCheckAt:r.lastCheckAt}});document.hidden&&(r.heartbeat=E()),r.apps.count=e.appCount(),r.ready=!0,e.onPoll?.("end",V),k(),v()}function E(){return{state:"paused",...r.lastCheckAt===null?{}:{lastCheckAt:r.lastCheckAt}}}function P(){f(),r.heartbeat=E(),r.ready=!0,k()}function q(){m&&(document.hidden?P():g())}return e.signal.addEventListener("abort",S,{once:!0}),document.addEventListener("visibilitychange",q,{signal:e.signal}),{start(){m||p||(m=!0,document.hidden?P():g())},refresh(){return p?Promise.resolve():l?e.projectId()===d?l:(c??(c=l.then(()=>(c=null,p?void 0:g()))),c):(f(),g())},snapshot:x}}var xx={done:"\u2713",agent:"\u25CF",error:"\u2717"},Nt="cx-toasts",li="--cx-toasts-h",_t={status:"cx-toast-status",alert:"cx-toast-alert"},bd=5e3,gx=2e3,vx=80,yt=null,gn=null,wt={status:{queue:[],current:null,frame:null},alert:{queue:[],current:null,frame:null}};function hx(e){let t=e.split(/\s+/).filter(Boolean).length;return Math.max(bd,gx+t*vx)}function di(){let e=yt,t=e?.getElementById(Nt),n=e?.host;if(!t||!(n instanceof HTMLElement))return;let r=Math.ceil(t.getBoundingClientRect().height);r>0?n.style.setProperty(li,`${r}px`):n.style.removeProperty(li)}function yd(){for(let e of Object.values(wt)){for(let t of[...e.queue,...e.current?[e.current]:[]])t.done=!0,t.shown=!1,t.stop?.();e.frame!==null&&window.cancelAnimationFrame(e.frame),e.queue=[],e.current=null,e.frame=null}}function wd(e){(yt!==e||e.getElementById(Nt)===null)&&yd(),yt=e;let t=e.querySelector(".cx-shell"),n=(o,a)=>{let s=e.getElementById(o);if(s){t=s;return}let l=a();t?t.after(l):e.append(l),t=l};n(Nt,()=>i("div",{id:Nt})),gn?.disconnect(),gn=null;let r=e.getElementById(Nt);r&&typeof ResizeObserver<"u"&&(gn=new ResizeObserver(di),gn.observe(r)),n(_t.status,()=>i("div",{id:_t.status,class:"sr-only",role:"status","aria-live":"polite","aria-atomic":"true"})),n(_t.alert,()=>i("div",{id:_t.alert,class:"sr-only",role:"alert"}))}function kd(e){yt===e&&(yd(),gn?.disconnect(),gn=null,e.host instanceof HTMLElement&&e.host.style.removeProperty(li),yt=null),e.getElementById(Nt)?.remove(),e.getElementById(_t.status)?.remove(),e.getElementById(_t.alert)?.remove()}function bx(e,t,n){t&&(e.frame!==null&&window.cancelAnimationFrame(e.frame),t.textContent="",e.frame=window.requestAnimationFrame(()=>{e.frame=null,t.isConnected&&(t.textContent=n)}))}function yx(e,t,n){t&&(e.frame!==null&&(window.cancelAnimationFrame(e.frame),e.frame=null),t.textContent===n&&(t.textContent=""))}function Sd(e){return e.options.action?`${e.message} \xB7 ${e.options.action.label}`:e.message}function wx(e){let t=[];e.tone&&t.push(i("span",{class:`cx-toast-glyph cx-toast-${e.tone}`,"aria-hidden":"true",text:xx[e.tone]})),t.push(i("span",{class:"cx-toast-text",text:e.message}));let n=null,r=e.options.action;if(r){let s=[i("span",{class:"cx-toast-action-label",text:r.label})];r.hint&&s.push(i("span",{class:"cx-toast-key","aria-hidden":"true",text:r.hint})),n=i("button",{class:"cx-toast-action",type:"button"},s),r.key&&n.setAttribute("aria-keyshortcuts",r.key.toUpperCase()),t.push(n)}let o=i("button",{class:"cx-toast-dismiss",type:"button","aria-label":"Dismiss",text:"\xD7"});return t.push(o),{element:i("div",{class:"toast cx-toast","data-slot":e.slot},t),dismiss:o,action:n}}function ci(e){let t=wt[e];t.current||t.queue.length===0||kx(t.queue.shift())}function Ut(e){if(e.done)return;e.done=!0;let t=wt[e.slot],n=t.queue.indexOf(e);if(n>=0&&t.queue.splice(n,1),!e.shown)return;e.shown=!1,e.stop?.();let r=e.element,o=yt,a=r!==null&&o!==null&&r.contains(o.activeElement);r?.remove(),t.current===e&&(t.current=null),di(),o&&(yx(t,o.getElementById(_t[e.slot]),Sd(e)),a&&(e.returnTo?.isConnected?e.returnTo:o.getElementById("view"))?.focus()),ci(e.slot)}function kx(e){let t=yt,n=t?.getElementById(Nt);if(!t||!n){e.done=!0;return}let r=wt[e.slot],{element:o,dismiss:a,action:s}=wx(e),l=e.options.persistent===!0||e.tone==="error",c=hx(e.message),d=Math.max(bd,c/2),p,m=u=>{window.clearTimeout(p),l||(p=window.setTimeout(()=>Ut(e),u))};e.stop=()=>window.clearTimeout(p),e.element=o,e.shown=!0,r.current=e,o.addEventListener("mouseenter",()=>window.clearTimeout(p)),o.addEventListener("mouseleave",()=>{o.matches(":focus-within")||m(d)}),o.addEventListener("focusin",u=>{window.clearTimeout(p);let x=u.relatedTarget;x instanceof Element&&!o.contains(x)&&(e.returnTo=x)},!0),o.addEventListener("focusout",()=>{o.matches(":hover")||m(d)}),o.addEventListener("keydown",u=>{u.key==="Escape"&&(u.preventDefault(),u.stopPropagation(),Ut(e))}),a.addEventListener("click",()=>Ut(e)),s?.addEventListener("click",()=>{let u=e.options.action.run;Ut(e),u()}),e.slot==="alert"?n.prepend(o):n.append(o),di(),m(c),bx(r,t.getElementById(_t[e.slot]),Sd(e))}function Dt(e,t,n={}){let r=t==="error"?"alert":"status",o={message:e,tone:t,options:n,slot:r,element:null,shown:!1,done:!1,stop:null,returnTo:null},a={dismiss:()=>Ut(o),isVisible:()=>o.shown&&!o.done};if(!yt||!yt.getElementById(Nt))return o.done=!0,a;let s=wt[r];return r==="status"&&n.action?.key==="u"?(s.queue.unshift(o),s.current&&Ut(s.current),ci(r),a):(s.queue.push(o),ci(r),a)}function hd(e){for(let t of[wt.status,wt.alert]){let n=t.current?.options.action;if(n&&n.key===e)return n}return null}function Sx(e){for(let t of[wt.status,wt.alert])t.current?.options.action?.key===e&&Ut(t.current)}function Ed(){return{id:"toast-undo",keys:["u"],group:"everywhere",label:"undo",when:()=>hd("u")!==null,run:()=>{let e=hd("u");return e?(Sx("u"),e.run(),!0):!1}}}var Id="testosaurus.shortcuts",Ex=1500,Ld="mod+k",Tx=new Set(["button","checkbox","color","file","image","radio","range","reset","submit"]),Ix=[{group:"everywhere",caption:"everywhere"},{group:"inbox",caption:"inbox and issue"},{group:"goto",caption:"go to"}],Lx={Escape:"esc",Enter:"\u23CE",ArrowDown:"\u2193",ArrowUp:"\u2191"};function Ax(e){let t=e.composedPath()[0];if(!(t instanceof HTMLElement))return!1;if(t instanceof HTMLInputElement)return!Tx.has(t.type.toLowerCase());if(t instanceof HTMLTextAreaElement||t instanceof HTMLSelectElement||t.isContentEditable)return!0;let n=t.closest("[contenteditable]");return n!==null&&n.getAttribute("contenteditable")!=="false"}function Cx(e,t){return e.flatMap(n=>n===Ld?[t?"\u2318":"ctrl","K"]:[Lx[n]??n])}function Rx(e,t){let n=e.filter(r=>r.keys.length===2&&r.keys[0]===t&&r.hint).map(r=>`${r.keys[1]} ${r.hint}`);return`${t} then ${n.join(" \xB7 ")}`}function Mx(){return/Mac|iPhone|iPad|iPod/.test(navigator.platform)}function Px(){try{return localStorage}catch{return null}}function Hx(e){try{return e?.getItem(Id)!=="off"}catch{return!0}}function Ox(e,t){try{e?.setItem(Id,t?"on":"off")}catch{return}}function Td(e){return e.when===void 0||e.when()}function Xr(e,t){return e.keys.length===t.length&&e.keys.every((n,r)=>n===t[r])}function Ad(e){let t=e.isApple??Mx(),n=e.storage===void 0?Px():e.storage,r=e.sequenceTimeoutMs??Ex,o=[],a=Hx(n),s=null,l,c=null,d=null,p=()=>{s=null,window.clearTimeout(l),l=void 0},m=(v,g)=>{for(let L of v)if(Td(L)&&L.run(g))return g.preventDefault(),!0;return!1},u=v=>{if(typeof v.key!="string"||v.isComposing||v.defaultPrevented)return;let g=v.key;if((t?v.metaKey:v.ctrlKey)&&!v.altKey&&!v.shiftKey&&g.toLowerCase()==="k"){p(),m(o.filter(E=>Xr(E,[Ld])),v);return}if(g==="Escape"&&!e.isLayerOpen()){p(),m(o.filter(E=>Xr(E,["Escape"])),v);return}if(v.ctrlKey||v.metaKey||v.altKey||!a||Ax(v)||e.isLayerOpen()){p();return}if(s!==null){let E=s;if(p(),m(o.filter(P=>Xr(P,[E,g])),v))return}if(o.some(E=>E.keys.length===2&&E.keys[0]===g&&Td(E))){s=g,v.preventDefault(),window.clearTimeout(l),l=window.setTimeout(()=>{p(),e.onSequenceHint(Rx(o,g))},r);return}m(o.filter(E=>Xr(E,[g])),v)},x=()=>{window.removeEventListener("keydown",u),p(),c?.close()};e.signal.aborted?x():(window.addEventListener("keydown",u),e.signal.addEventListener("abort",x,{once:!0}));let k=v=>{a=v,v||p(),Ox(n,v),d?.setValue(v?"on":"off"),e.onSingleKeysChange?.(v)},f=(v,g)=>{let L=o.filter(P=>P.group===v&&!P.hidden);return L.length===0?null:i("table",{class:"cx-keys-table"},[i("caption",{text:g}),i("tbody",{},L.map(P=>{let q=i("th");return q.setAttribute("scope","row"),(P.caps??Cx(P.keys,t)).forEach((F,U)=>{U>0&&q.append(" "),q.append(Te(F))}),i("tr",{},[q,i("td",{text:P.label})])}))])};return{register:v=>{let g=[...v];return o=[...o,...g],()=>{o=o.filter(L=>!g.includes(L))}},list:()=>[...o],singleKeysEnabled:()=>a,setSingleKeysEnabled:k,openSheet:v=>{if(c)return;let g=xt({label:"single-key shortcuts",options:[{value:"on",label:"on"},{value:"off",label:"off"}],value:a?"on":"off",onChange:q=>k(q==="on")});d=g;let L=Ix.map(q=>f(q.group,q.caption)).filter(q=>q!==null),E=i("div",{class:"cx-keys-columns"});E.append(...L);let P=i("div",{class:"cx-keys-setting"},[i("span",{class:"cx-keys-setting-label",text:"single-key shortcuts"}),g.root]);c=Lt({title:"Keyboard shortcuts",size:"wide",id:"shortcut-sheet",host:e.root,...v!==void 0?{opener:v}:{},body:[P,E],footer:[i("p",{class:"cx-keys-note",text:"Shortcuts never fire while you type in a field."})],onClose:()=>{c=null,d=null}})},isSheetOpen:()=>c!==null}}var Cd=`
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
`;var Nx="testosaurus.recent";function Md(e){return`${Nx}:${e}`}var Pd=5;function Hd(){try{return localStorage}catch{return null}}function Fn(e){return typeof e=="string"}function Rd(e){return e===null||typeof e=="string"}function _x(e){if(typeof e!="object"||e===null)return null;let t=e;return t.kind==="page"&&Fn(t.key)&&Fn(t.label)&&Fn(t.context)?{kind:"page",key:t.key,label:t.label,context:t.context}:t.kind==="issue"&&Fn(t.id)&&Fn(t.title)&&Rd(t.projectId??null)&&Rd(t.severity??null)?{kind:"issue",id:t.id,projectId:t.projectId??null,title:t.title,severity:t.severity??null}:null}function Od(e,t){return e.kind==="page"&&t.kind==="page"?e.key===t.key:e.kind==="issue"&&t.kind==="issue"?e.id===t.id:!1}function pi(e,t){try{let r=(e===void 0?Hd():e)?.getItem(t);if(!r)return[];let o=JSON.parse(r);if(!Array.isArray(o))return[];let a=[];for(let s of o){let l=_x(s);l&&!a.some(c=>Od(c,l))&&a.push(l)}return a.slice(0,Pd)}catch{return[]}}function jn(e,t,n){try{let r=t===void 0?Hd():t;if(!r)return;let o=pi(r,n).filter(a=>!Od(a,e));r.setItem(n,JSON.stringify([e,...o].slice(0,Pd)))}catch{return}}var Dx='<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>',$x=200,Jr=2,vn=5,zx=4,ui="recent:page:",Bx=8,fi=16,Fx=640,jx=640,mi="\u23CE",qx=1e4,Kx='[aria-modal="true"]:not(#sidebar)',Ux='[aria-modal="true"]:not(#sidebar):not(#search-palette)',Gx=["critical","high","medium","low"],Qr={query:"",status:"idle",items:[],total:0};function Wx(){return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches??!1}function Vx(e,t){if("selector"in t){let o=e.querySelector(t.selector);return o&&!o.closest("[hidden]")?o:null}let n=typeof t.heading=="string"?[t.heading]:t.heading,r=Array.from(e.querySelectorAll("h2, h3"));for(let o of n){let a=r.find(s=>s.textContent===o&&!s.closest("[hidden]"));if(a)return a}return null}function Yx(e){(e.closest(".section-card, .panel")??e).scrollIntoView?.({block:"start",behavior:Wx()?"auto":"smooth"}),e.matches("input, select, textarea, button, a[href]")||e.setAttribute("tabindex","-1"),e.focus({preventScroll:!0})}var Zr=null;function Dd(e){Zr?.();let t=re.getElementById("view");if(!e||!t)return;let n=re.activeElement,r=()=>{if(re.querySelector(Kx))return!0;let c=re.activeElement;return c!==null&&c!==n&&c!==t&&c.isConnected},o=()=>{if(r())return!0;let c=Vx(t,e);return c?(Yx(c),!0):!1};if(o())return;let a=new MutationObserver(()=>{o()&&l()}),s=setTimeout(()=>l(),qx);function l(){a.disconnect(),clearTimeout(s),Zr===l&&(Zr=null)}Zr=l,a.observe(t,{childList:!0,subtree:!0})}function Xx(){return/Mac|iPhone|iPad|iPod/.test(navigator.platform)}function Nd(e){return e!==null&&Gx.includes(e)?e:null}function $d(){let e=Xx();return i("button",{id:"global-search",type:"button",class:"cx-search-trigger",title:e?"\u2318 K":"ctrl K","aria-haspopup":"dialog","aria-keyshortcuts":e?"Meta+K":"Control+K"},[i("span",{class:"cx-search-prompt","aria-hidden":"true",text:"\u203A"}),i("span",{class:"cx-search-text",text:"search issues or run a command"}),i("span",{class:"cx-search-keys","aria-hidden":"true"},e?[Te("\u2318"),Te("K")]:[Te("ctrl"),Te("K")]),i("span",{class:"cx-search-icon",innerHTML:Dx})])}function zd(e){return e.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)}function Jx(e,t,n,r){return t.startsWith(e)?8:zd(t).some(o=>o.startsWith(e))?6:t.includes(e)?4:r.some(o=>o.toLowerCase().startsWith(e))?3:n.includes(e)?1:0}function _d(e,t){let n=zd(t);if(n.length===0)return[];let r=[];return e.forEach((o,a)=>{let s=o.label.toLowerCase(),l=(o.context??"").toLowerCase(),c=0;for(let d of n){let p=Jx(d,s,l,o.keywords);if(p===0)return;c+=p}r.push({target:o,score:c,order:a})}),r.sort((o,a)=>a.score-o.score||o.order-a.order).map(o=>o.target)}function Bd(e){let t=null,n,r,o,a,s,l=null,c=Qr,d=[],p=[],m=0,u=!1,x=null,k;function f(h="cancel"){if(!t)return;x?.abort(),clearTimeout(k),window.removeEventListener("resize",S),t.remove(),t=null,c=Qr;let R=l;l=null,R?.isConnected?R.focus():h==="activate"&&re.getElementById("view")?.focus()}function S(){if(!t)return;let h=l?.isConnected?l.getBoundingClientRect():null,R=window.innerWidth;if(!h||h.width<=0||R<=jx){n.style.removeProperty("top"),n.style.removeProperty("left"),n.removeAttribute("data-anchored");return}let w=Math.min(Fx,R-2*fi),I=h.left+h.width/2-w/2,J=Math.max(fi,Math.min(I,R-fi-w));n.style.top=`${h.bottom+Bx}px`,n.style.left=`${J}px`,n.setAttribute("data-anchored","")}function v(h){return{key:`go:${h.id}`,primary:h.label,primaryClass:"cx-palette-label",secondary:h.context,hint:mi,hintOnActive:!0,severity:null,counted:!0,run:()=>{jn({kind:"page",key:h.id,label:h.label,context:h.context},void 0,e.recentKey),h.run()}}}function g(h){return{key:`action:${h.id}`,primary:h.label,primaryClass:"cx-palette-label",secondary:null,hint:h.hint??"",hintOnActive:!1,severity:null,counted:!0,run:h.run}}function L(h){return Oe().find(R=>R.id===h)?.name??""}function E(h,R,w,I){jn({kind:"issue",id:h,projectId:R,title:w,severity:I},void 0,e.recentKey),e.openIssue(h,R)}function P(h,R){let w=Oe().filter(I=>I.name===h.project);if(w.length===1||!h.issue_id){E(h.id,w.length===1?w[0].id:null,R,h.severity);return}ot(h.issue_id).then(I=>E(h.id,I.issue.projectId,R,h.severity),I=>{I instanceof W?e.onAuthError():E(h.id,null,R,h.severity)})}function q(h){let R=h.title??(h.raw_preview||"Feedback awaiting analysis");return{key:`issue:${h.id}`,primary:R,primaryClass:"cx-palette-title",secondary:null,hint:h.project,hintOnActive:!1,severity:Nd(h.severity),counted:!0,run:()=>P(h,R)}}function F(h){let R=[];for(let w of pi(void 0,e.recentKey))if(w.kind==="page"){let I=h.find(J=>J.id===w.key);I&&R.push({...v(I),key:`${ui}${w.key}`})}else(w.projectId===null||Oe().some(I=>I.id===w.projectId))&&R.push({key:`recent:issue:${w.id}`,primary:w.title,primaryClass:"cx-palette-title",secondary:null,hint:L(w.projectId),hintOnActive:!1,severity:Nd(w.severity),counted:!0,run:()=>E(w.id,w.projectId,w.title,w.severity)});return R.slice(0,vn)}function U(h,R,w){let I=[];for(let J of e.suggestedIds()){if(I.length===zx)break;let se=h.find(A=>A.id===J);if(se){w.has(se.id)||I.push(v(se));continue}let he=R.find(A=>A.id===J);he&&I.push(g(he))}return I}function Q(h,R,w,I){return{key:h,primary:R,primaryClass:"cx-palette-label",secondary:null,hint:mi,hintOnActive:I,severity:null,counted:I,run:()=>e.searchAllText(w)}}function V(h){let R={key:"issues",heading:"issues",label:"issues"};if(h.length<Jr)return null;if(c.query!==h||c.status==="idle"||c.status==="loading")return{...R,note:{kind:"loading",text:"searching\u2026"},rows:[]};if(c.status==="error")return{...R,note:{kind:"error",text:"Couldn't search reports. Try again in a moment."},rows:[]};if(c.items.length===0)return null;let w=c.items.slice(0,vn).map(q);return c.total>vn&&w.push(Q("issues:all",`show all ${c.total} matches in the inbox`,h,!0)),{...R,note:null,rows:w}}function ae(h){return h.length<Jr||c.query===h&&(c.status==="ready"||c.status==="error")}function oe(h){let R=e.goTargets(),w=e.actions(),I=[],J=(A,z,B)=>{B.length&&I.push({key:A,heading:z,label:z,note:null,rows:B})};if(!h){let A=F(R),z=new Set(A.filter(B=>B.key.startsWith(ui)).map(B=>B.key.slice(ui.length)));return J("recent","recent",A),J("suggested","suggested",U(R,w,z)),{groups:I,empty:!1}}let se=V(h);se&&I.push(se),J("go-to","go to",_d(R,h).slice(0,vn).map(v)),J("actions","actions",_d(w,h).slice(0,vn).map(g));let he=!I.some(A=>A.rows.length>0)&&ae(h);return{groups:I,empty:he}}function pe(h,R){let w=[];h.severity&&w.push(dt(h.severity)),w.push(i("span",{class:h.primaryClass,text:h.primary})),h.secondary&&w.push(i("span",{class:"cx-palette-context",text:h.secondary})),w.push(i("span",{class:h.hint===mi?"cx-palette-hint cx-palette-enter":"cx-palette-hint",text:h.hintOnActive?"":h.hint}));let I=i("div",{id:`search-option-${R}`,class:"cx-palette-option",role:"option","aria-selected":"false"},w);return I.addEventListener("mousemove",()=>{m!==R&&(u=!0,ie(R,!1))}),I.addEventListener("click",J=>{J.stopPropagation(),ve(R)}),I}function C(h,R){let w=`search-heading-${h.key}`,I=[];if(h.heading&&I.push(i("div",{id:w,class:"cx-palette-eyebrow","aria-hidden":"true",text:h.heading})),h.note&&I.push(i("p",{class:`cx-palette-note ${h.note.kind}`,text:h.note.text})),h.rows.length){let J=h.rows.map((se,he)=>{let A=pe(se,R+he);return p.push(A),A});I.push(i("div",{role:"group",...h.heading?{"aria-labelledby":w}:{"aria-label":h.label}},J))}return i("div",{class:"cx-palette-group",role:"presentation"},I)}function Y(){return d.filter(h=>h.counted).length}function T(h){if(h)return"searching\u2026";let R=Y();return R===1?"1 match":`${R} matches`}function M(h){let R=r.value.trim(),w=h&&u?d[m]?.key:void 0,{groups:I,empty:J}=oe(R);J&&I.push({key:"fallback",heading:null,label:"Search all report text",note:null,rows:[Q("fallback:all",`\u203A search all report text for \u201C${R}\u201D`,R,!1)]}),d=I.flatMap(z=>z.rows),p=[];let se=0,he=I.map(z=>{let B=C(z,se);return se+=z.rows.length,B});J&&he.splice(he.length-1,0,i("p",{class:"cx-palette-empty",text:`No issues, pages or actions match \u201C${R}\u201D.`})),o.replaceChildren(...he);let A=w?d.findIndex(z=>z.key===w):-1;A<0&&(u=!1),r.setAttribute("aria-expanded",String(d.length>0)),a.textContent=T(R.length>=Jr&&c.status==="loading"&&c.query===R),ie(A>=0?A:0,A>=0)}function D(){let h=p[m];if(!h){r.removeAttribute("aria-activedescendant"),o.removeAttribute("aria-activedescendant");return}r.setAttribute("aria-activedescendant",h.id),re.activeElement===o?o.setAttribute("aria-activedescendant",h.id):o.removeAttribute("aria-activedescendant")}function ie(h,R){m=h,p.forEach((w,I)=>{let J=I===h;w.setAttribute("aria-selected",String(J)),w.classList.toggle("is-active",J);let se=w.querySelector(".cx-palette-hint");se&&d[I]?.hintOnActive&&(se.textContent=J?d[I].hint:"")}),D(),R&&p[h]?.scrollIntoView?.({block:"nearest"})}function fe(h){d.length!==0&&(u=!0,ie((m+h+d.length)%d.length,!0))}function ue(h){d.length!==0&&(u=!0,ie(h,!0))}function ve(h){let R=d[h];R&&(f("activate"),R.run())}async function ne(h){let R=new AbortController;x=R;try{let w=await we({q:h,perPage:String(vn)},R.signal);if(R.signal.aborted)return;c={query:h,status:"ready",items:w.items,total:w.total}}catch(w){if(R.signal.aborted)return;if(w instanceof W){f(),e.onAuthError();return}c={query:h,status:"error",items:[],total:0}}M(!0)}function le(){let h=r.value.trim(),R=h!==c.query;R&&(x?.abort(),clearTimeout(k),h.length>=Jr?(c={query:h,status:"loading",items:[],total:0},k=setTimeout(()=>{ne(h)},$x)):c=Qr),M(!R)}function N(h){h.isComposing||(h.key==="ArrowDown"?(h.preventDefault(),fe(1)):h.key==="ArrowUp"?(h.preventDefault(),fe(-1)):h.key==="Enter"&&(h.preventDefault(),ve(m)))}function K(h){h.key==="ArrowDown"?(h.preventDefault(),fe(1)):h.key==="ArrowUp"?(h.preventDefault(),fe(-1)):h.key==="Home"?(h.preventDefault(),ue(0)):h.key==="End"?(h.preventDefault(),ue(d.length-1)):h.key==="Enter"&&(h.preventDefault(),ve(m))}function X(h){let R=[r,o,s],w=R.findIndex(J=>J===re.activeElement),I=w<0?0:(w+(h.shiftKey?-1:1)+R.length)%R.length;h.preventDefault(),R[I].focus()}function _(){return t===null&&re.querySelector(Ux)===null}function ce(h){if(!_())return!1;l=h??(re.activeElement instanceof HTMLElement?re.activeElement:null),c=Qr,d=[],m=0,u=!1,r=i("input",{id:"search-palette-input",class:"cx-palette-input",type:"text",role:"combobox",autocomplete:"off",spellcheck:!1,placeholder:"search issues, pages and actions","aria-label":"search issues, pages and actions","aria-autocomplete":"list","aria-expanded":"true","aria-controls":"search-palette-list"}),o=i("div",{id:"search-palette-list",class:"cx-palette-list",role:"listbox","aria-label":"Results"}),o.setAttribute("tabindex","0"),a=i("div",{class:"sr-only",role:"status","aria-live":"polite"}),s=i("button",{type:"button",class:"cx-palette-close","aria-label":"Close search"},[Te("esc"),i("span",{class:"cx-palette-close-touch","aria-hidden":"true",text:"\xD7"})]),n=i("div",{class:"cx-palette-panel"},[i("div",{class:"cx-palette-header"},[i("span",{class:"cx-palette-prompt","aria-hidden":"true",text:"\u203A"}),r,s]),o,a]);let R=i("div",{id:"search-palette",class:"cx-palette",role:"dialog","aria-modal":"true","aria-label":"Search and commands"},[n]);return t=R,R.addEventListener("click",w=>{w.target===R&&f()}),R.addEventListener("keydown",w=>{w.key==="Tab"?X(w):w.key==="Escape"&&(w.preventDefault(),w.stopPropagation(),f())}),s.addEventListener("click",()=>f()),o.addEventListener("mousedown",w=>w.preventDefault()),o.addEventListener("keydown",K),o.addEventListener("focus",D),o.addEventListener("blur",D),r.addEventListener("input",le),r.addEventListener("keydown",N),window.addEventListener("resize",S),Vn(re),re.append(R),S(),M(!1),r.focus(),!0}return{open:ce,canOpen:_,close:()=>f(),isOpen:()=>t!==null}}var Qx="testosaurus.activeProject",Zx=1e4,eg='.spinner, .skel, [aria-busy="true"]',tg=["q","status","category","severity","processing","url","from","to","display","sort","order","page","perPage","fix"],qn=null;function ng(){return qn||(qn=new CSSStyleSheet,qn.replaceSync([cd,Jc,Cd,ld,od,cs].join(`
`))),qn}function Fd(){let e=ng();re.adoptedStyleSheets=[...re.adoptedStyleSheets.filter(t=>t!==e),e]}function rg(){let e=qn;e&&(re.adoptedStyleSheets=re.adoptedStyleSheets.filter(t=>t!==e))}function eo(e){let t=new URL(e).searchParams;return t.delete("id"),Array.from(t.entries()).map(([n,r])=>`${n}=${r}`).sort().join("&")}function og(e){return typeof e=="object"&&e!==null&&typeof e.then=="function"}function Gt(e,t){try{return e()}catch(n){return console.error(n),t}}async function aS(e){let t=new AbortController,{signal:n}=t,r=document.title,o=!1,a=window.location.href,s=Re(a),l=null,c=null,d=null,p=null,m=!1,u=new Set,x=null,k=null,f=null,S=()=>{c?.(),c=null},v=()=>{let F=d,U=p;d=null,p=null;try{F?.destroy?.()}catch(Q){console.error(Q)}finally{U?.abort()}},g=[],L=!1,E=()=>{if(!L){L=!0,v(),t.abort(),S(),f?.close(),k?.destroy();for(let F of g)F();kd(re)}},P=()=>{ro(),E(),re.querySelectorAll(".cx-sheet-overlay").forEach(F=>F.remove()),co(null),uo(null),io(null),rg(),re.host.removeAttribute("data-ui"),re.host.removeAttribute("data-motion"),document.title=r};if(e.signal.addEventListener("abort",P,{once:!0}),e.signal.aborted){P();return}let q=()=>{E(),re.replaceChildren(),re.append(Va(e.restart)),lo()};try{let F=Md(e.session.id),U=()=>e.access()?.workspaceRole==="member",Q=()=>Oe().find(y=>y.id===He())?.name??null,V=()=>({agent:Fe({page:"settings",section:"agent"},window.location.href),billing:Fe({page:"settings",section:"billing"},window.location.href)}),ae=fd(),oe=xd();g.push(()=>oe.destroy());let pe=$d(),C=Ta({email:e.session.email,search:pe,statusButton:oe.element}),Y=i("div",{class:"cx-balance",hidden:!0}),T=i("div",{class:"cx-frame"}),M=i("main",{id:"view",class:"cx-main"},[Y,T]);M.setAttribute("tabindex","-1");let D=i("div",{class:"cx-status-slot"}),ie=i("div",{class:"cx-shell"},[C.skip,C.header,M,D,C.tabbar]);g.push(()=>ie.remove());let fe=()=>{for(let y of Array.from(re.querySelectorAll(".cx-sheet-overlay")))y.querySelector(".cx-sheet-close")?.click()},ue=()=>{a=window.location.href,s=Re(a)},ve=()=>{let y={keys:Ea()?"\u2318 K":"ctrl K",label:"search"};return it.singleKeysEnabled()?[y,{keys:"g i",label:"inbox"},{keys:"?",label:"all keys"}]:[y]},ne=()=>Gt(()=>d?.keyHints?.()??null,null)??ve(),le=y=>{if(n.aborted)return;let O=je.snapshot(),H={location:y,href:window.location.href,appName:Q(),openCount:O.openIssues},$=nt();C.update(H),l?.update({location:y,href:H.href,appName:H.appName,narrow:$});let G=Gt(()=>d?.titleLeaf?.()??null,null);document.title=typeof G=="string"?`${G} \xB7 Testosaurus`:pa(y,H.appName,{narrow:$}),k?.update(si(O,V(),ne()))},N=()=>{ee.close(),xe.close(),k?.closePopover()},K=(y,O)=>{S();let H=()=>{if(re.querySelector('[aria-modal="true"]'))return!0;let me=re.activeElement;return me!==null&&me!==O&&me!==M},$=()=>y.getAttribute("aria-busy")!=="true"&&y.querySelector(eg)===null,G=()=>{if(H())return!0;let me=y.querySelector("h1")??y.querySelector("h2");return!me||!$()?!1:(me.hasAttribute("tabindex")||me.setAttribute("tabindex","-1"),me.focus(),!0)};if(G())return;let Se=new MutationObserver(()=>{G()&&de()}),Ee=window.setTimeout(()=>de(),Zx);function de(){Se.disconnect(),window.clearTimeout(Ee),c===de&&(c=null)}c=de,Se.observe(M,{childList:!0,subtree:!0,attributes:!0,attributeFilter:["aria-busy"]})},X=()=>{let y=Q(),O=ia.map($=>({id:`go:${$.page}`,label:$.label,context:$.page==="settings"?"settings":y??"",keywords:$.keywords,run:()=>te($.page==="settings"?{page:"settings",section:null}:{page:$.page})}));for(let $ of Jn)O.push({id:`go:settings:${$.section}`,label:$.label,context:ri($.group,y),keywords:$.keywords,run:()=>te({page:"settings",section:$.section})});let H=e.access();return H?.operator===!0&&O.push({id:"go:beta",label:"operator: beta invitations",context:"operator",keywords:["beta","invitations","invites","operator","access"],run:()=>te({page:"beta"})}),H?.referralsEnabled===!0&&O.push({id:"go:referrals",label:"invite friends",context:"account",keywords:["invite","friends","referral","referrals","share"],run:()=>te({page:"referrals"})}),O},_=(y,O)=>{let H=null;if(y.page==="settings"){let G=er(y,{narrow:O});H=G?`go:settings:${G}`:"go:settings"}else da(y)&&(H=`go:${y.page}`);let $=H?X().find(G=>G.id===H):void 0;$&&jn({kind:"page",key:$.id,label:$.label,context:$.context},void 0,F)},ce=(y,O)=>{let H=Oe().find($=>$.id===y);H&&(H.name=O),le(s)},h=()=>{let y=Re(window.location.href).project;if(!y)try{y=localStorage.getItem(Qx)}catch{y=null}y&&en(y),en(oo(Oe()))},R=Ka({widget:()=>e.access()?.feedbackWidget,signal:n,onFailure:()=>{Dt("could not open the report form, try again","error");let y=re.activeElement;(!y||y.closest("[hidden]"))&&re.getElementById("account-trigger")?.focus()}}),w=async()=>{let y=()=>n.aborted||!e.isLive();if(await e.reloadAccess(),R.retire(),!y()){try{let O=await st();if(y())return;Gn(O.items)}catch(O){if(y())return;if(O instanceof W){e.onAuthError();return}}Xi(),h(),te({page:"inbox"}),je.refresh()}},I=(y,O,H)=>{let $=e.onAuthError,G=async()=>{switch(y){case"invite":{let de=i("div"),me=i("h1",{class:"sr-only",text:"Join workspace"});me.setAttribute("tabindex","-1"),O.append(me,de);let{mountInvite:rt}=await Ne(_e.invite);if(!H())return;rt({content:de,isCurrent:H,sessionEmail:e.session.email,onAuthError:$,onJoined:()=>{w()}});return}case"beta":{O.classList.add("cxy-operator");let{mountBeta:de}=await Ne(_e.beta);H()&&de(O,H,$);return}case"referrals":{let{mountReferrals:de}=await Ne(_e.referrals);H()&&de(O,H,$)}}},Se=sn("settings"),Ee=window.setTimeout(()=>{H()&&O.append(Se)},an);G().finally(()=>{window.clearTimeout(Ee),Se.remove()}).catch(de=>{if(!H())return;let me=de instanceof jt;me||console.error(de);let rt=()=>Qe(()=>B(Re(window.location.href),{initial:!0}));O.replaceChildren(me?kn():tt({failureText:"Couldn't load this page."},rt).element)})},J=(y,O)=>{let H=ca(y,{narrow:O});return H?Yc[H]??null:null},se=(y,O)=>{let H=d;return!H?.syncItem||eo(y)!==eo(a)||Re(y).id===s.id?!1:(O?window.history.replaceState(window.history.state,"",y):y!==window.location.href&&window.history.pushState({},"",y),ue(),Gt(()=>H.syncItem?.(s.id),void 0),le(s),!0)},he=(y,O)=>{let H=new URL(window.location.href);for(let[$,G]of Object.entries(y))G===null?H.searchParams.delete($):H.searchParams.set($,G);O==="push"?window.history.pushState({},"",H.toString()):window.history.replaceState(window.history.state,"",H.toString()),ue(),le(s)},A=(y,O)=>{let H=()=>!y.signal.aborted;return{screen:O.screen,frame:T,location:O.location,projectId:He(),appName:Q(),narrow:O.narrow,signal:y.signal,isCurrent:O.isCurrent,session:e.session,access:e.access,isMember:U,isOperator:()=>e.access()?.operator===!0,onAuthError:e.onAuthError,go:($,G)=>{H()&&te($,{replace:G?.replace})},goHref:($,G)=>{H()&&Pe($,G)},href:$=>Fe({...$,project:$.project!==void 0?$.project:He()},window.location.href),inboxHref:($,G)=>aa(window.location.href,$,G!==void 0?G:He()),setParams:($,G)=>{H()&&he($,G)},keys:{register:$=>{if(!H())return()=>{};let G=it.register($),Se=()=>{y.signal.removeEventListener("abort",Se),G()};return y.signal.addEventListener("abort",Se,{once:!0}),Se},singleKeysEnabled:()=>it.singleKeysEnabled(),openSheet:$=>it.openSheet($)},status:{snapshot:()=>je.snapshot(),subscribe:$=>{if(!H())return()=>{};u.add($);let G=()=>{y.signal.removeEventListener("abort",G),u.delete($)};return y.signal.addEventListener("abort",G,{once:!0}),G},refresh:()=>je.refresh()},toast:Dt,setImmersive:$=>{H()&&ie.toggleAttribute("data-immersive",$)},chromeChanged:()=>{H()&&le(s)},openCreateApp:ye,appRenamed:ce,appsChanged:be}},z=(y,O)=>{let H=new AbortController,$=()=>H.abort();n.addEventListener("abort",$,{once:!0}),H.signal.addEventListener("abort",()=>n.removeEventListener("abort",$),{once:!0}),p=H;let G=(Ee,de)=>{if(H.signal.aborted||!O.isCurrent()){try{Ee?.destroy?.()}catch(me){console.error(me)}return}d=Ee??null,de&&le(O.location)},Se=Ee=>{let de=Ee instanceof jt;if(de||console.error(Ee),H.abort(),p!==H)return;p=null,d=null;let me=()=>Qe(()=>B(Re(window.location.href),{initial:!0}));O.screen.replaceChildren(de?kn():tt({failureText:"Couldn't load this page."},me).element)};try{let Ee=y.mount(A(H,O));og(Ee)?Ee.then(de=>G(de,!0),Se):G(Ee,!1)}catch(Ee){Se(Ee)}},B=(y,O)=>{if(n.aborted)return;S(),v(),ie.removeAttribute("data-immersive"),ie.toggleAttribute("data-takeover",y.page==="setup");let H=nt(),$=J(y,H);if($&&y.page!=="inbox"&&y.id){let Vt=Fe({page:"inbox",project:y.project,id:y.id},window.location.href);window.history.replaceState(window.history.state,"",Vt),B(Re(Vt),O);return}m=$!==null,O.initial?ee.close():(N(),fe());let G=re.activeElement;io(null),en(y.project),He()!==x&&(x=He(),je.refresh());let Se=ro(),Ee=()=>Se===bn(),de=la(y,{narrow:H}),me=i("div",{class:"cx-screen"}),rt;if(l=null,de.placeholder==="settings-root")l=oi(),rt=i("div",{class:"cx-frame cx-settings is-root"},[pt({title:"settings"}),l.element]);else if(y.page==="settings"){l=oi();let Vt=i("div",{class:"cx-settings-body"});if(H&&y.section!==null){let jd=i("a",{class:"cx-back","data-cx-nav":"",href:Fe({page:"settings",section:null},window.location.href),text:"\u2190 settings"});Vt.append(jd)}Vt.append(me),rt=i("div",{class:"cx-frame cx-settings"},[l.element,Vt])}else y.page==="inbox"?rt=i("div",{class:"cx-frame cx-workspace"},[me]):y.page==="setup"?rt=i("div",{class:"cx-frame cx-takeover"},[me]):rt=i("div",{class:"cx-frame"},[me]);if(T.replaceWith(rt),T=rt,$?.needsProject&&!y.project&&!y.id?me.append(Ua({member:U(),ownerEmail:e.access()?.ownerEmail,setupHref:Fe({page:"setup",project:null},window.location.href)})):$?z($,{screen:me,location:y,narrow:H,isCurrent:Ee}):de.placeholder==="not-found"?me.append(Ga(y.rawView,Fe({page:"inbox"},window.location.href))):de.view&&I(de.view,me,Ee),$&&!Ee())return;le(y),l&&Xc(l.element);let gi=O.reveal??null;gi?Dd(gi):!O.initial&&!y.id&&K(de.placeholder==="settings-root"?T:me,G),_(y,H),ue()},te=(y,O={})=>{!o||n.aborted||Qe(()=>{let H=Fe({...y,project:y.project!==void 0?y.project:He()},window.location.href);se(H,O.replace===!0)||(O.replace?window.history.replaceState(window.history.state,"",H):H!==window.location.href&&window.history.pushState({},"",H),B(Re(window.location.href),{reveal:O.reveal}))})},Pe=(y,O={})=>{if(!o||n.aborted)return;let H=new URL(y,window.location.href);if(H.origin!==window.location.origin||H.pathname!==window.location.pathname)return;let $=Re(H.toString());$.page!=="not-found"&&Qe(()=>{let G=Zn(fo(H.toString()),$.project??He());se(G,O.replace===!0)||(O.replace?window.history.replaceState(window.history.state,"",G):G!==window.location.href&&window.history.pushState({},"",G),B(Re(window.location.href),{}))})},be=async()=>{let y=()=>n.aborted||!e.isLive();try{let H=await st();if(y())return;Gn(H.items)}catch(H){if(y())return;H instanceof W&&e.onAuthError();return}h(),je.refresh(),s.project!==null&&!Oe().some(H=>H.id===s.project)?te({page:"inbox",project:He()},{replace:!0}):Qe(()=>B(Re(window.location.href),{initial:!0}))},Le=y=>{!o||n.aborted||Qe(()=>{let O=sa(y,window.location.href);O!==window.location.href&&window.history.pushState({},"",O),B(Re(window.location.href),{})})},ze=y=>{y!==He()&&Qe(()=>{en(y);let O=Re(window.location.href),H=O.page==="not-found"?"inbox":O.page,$=new URL(Fe({page:H,section:O.section,project:y,id:null},window.location.href));for(let G of tg)$.searchParams.delete(G);window.history.pushState({},"",$.toString()),B(Re(window.location.href),{})})},ye=y=>{N(),Qe(()=>{let O=$e({id:"new-app-name",label:"app name",hint:"One app for each website or product.",autocomplete:"off"}),H=null;lt({eyebrow:"new app",title:"Create an app",size:"form",body:[O.root],labels:{close:"Close",cancel:"cancel",confirm:"create app",actionFailed:"Could not create this app. Try again."},opener:y??C.switcherButton,onConfirm:async()=>{let $=O.value().trim();if(!$)throw new Error("Enter an app name.");let G;try{G=await Mi($)}catch(Se){if(n.aborted||!e.isLive())return;if(Se instanceof W){e.onAuthError();return}throw Se}n.aborted||!e.isLive()||(Wi({id:G.id,name:G.name,created_at:new Date().toISOString(),domains:void 0,turnstile_sitekey:void 0,turnstile_source:null,notify_new:!0,notify_high_severity:!0,notify_failed_distill:!0}),en(G.id),H=G)},onClose:$=>{$!=="confirm"||!H||(je.refresh(),te({page:"settings",section:"install",project:H.id}))}})})},We=()=>{Qe(()=>{N(),bi().then(()=>{n.aborted||!e.isLive()||(window.history.replaceState(null,"",`/dashboard/?${na}=1`),e.restart())},()=>{n.aborted||!e.isLive()||Dt("could not log out, try again","error")})})},hn=()=>ie.hasAttribute("data-takeover")?M:nt()?C.mobileSearch:pe,$t=y=>!f||!f.canOpen()?!1:(N(),f.open(y??hn())),Ae=()=>{let y=()=>{Dt("copied the agent connect line","done")},O=()=>{Dt("Couldn't copy. Open settings, agent access, to copy it.","error")};try{navigator.clipboard.writeText(En(window.location.origin)).then(y,O)}catch{O()}},to=()=>{let y=re.host.getAttribute("data-theme")==="dark";Wn(re.host,y?"light":"dark")},Kn=()=>{let y=[];return U()||(y.push({id:"copy-connect",label:"copy agent connect line",keywords:["copy","agent","connect","claude","codex","line","prompt"],run:Ae}),y.push({id:"new-app",label:"new app",keywords:["new","create","add","app","project"],run:()=>ye(hn())})),d?.exportList&&y.push({id:"export-reports",label:"export reports",keywords:["export","download","reports","ndjson"],hint:"E",run:()=>Gt(()=>d?.exportList?.(),void 0)}),y.push({id:"switch-theme",label:"switch theme",keywords:["theme","dark","light","appearance","mode"],run:to},{id:"log-out",label:"log out",keywords:["log","logout","sign","out"],run:We},{id:"keyboard-shortcuts",label:"keyboard shortcuts",keywords:["keyboard","shortcuts","keys","hotkeys","help"],hint:"?",run:()=>it.openSheet(hn())}),R.available()&&y.push({id:"report-problem",label:"report a problem",keywords:["report","problem","bug","feedback","widget"],run:()=>{R.open()}}),y},it=Ad({root:re,signal:n,isLayerOpen:()=>re.querySelector('[aria-modal="true"]')!==null||re.querySelector("[data-cx-layer]")!==null||ee.isOpen()||xe.isOpen()||re.querySelector(".status-popover:not([hidden])")!==null,onSequenceHint:y=>Dt(y),onSingleKeysChange:()=>le(s)}),b=y=>()=>(te(y),!0),Z=[{id:"palette",keys:["mod+k"],group:"everywhere",label:"open the command palette",run:()=>f?.isOpen()?(f.close(),!0):$t()},{id:"slash",keys:["/"],group:"everywhere",label:"filter the inbox, or open the palette",run:()=>Gt(()=>d?.focusFilter?.()??!1,!1)?!0:$t()},{id:"help",keys:["?"],group:"everywhere",label:"show keyboard shortcuts",run:()=>(it.openSheet(re.activeElement instanceof HTMLElement?re.activeElement:null),!0)},{id:"escape",keys:["Escape"],group:"everywhere",label:"close the topmost layer",run:()=>Gt(()=>d?.onEscape?.()??!1,!1)},Ed(),{id:"go-inbox",keys:["g","i"],group:"goto",label:"go to inbox",hint:"inbox",run:b({page:"inbox"})},{id:"go-insights",keys:["g","n"],group:"goto",label:"go to insights",hint:"insights",run:b({page:"insights"})},{id:"go-overview",keys:["g","o"],group:"goto",label:"go to overview",hint:"overview",run:b({page:"overview"})},{id:"go-settings",keys:["g","s"],group:"goto",label:"go to settings",hint:"settings",run:b({page:"settings",section:null})},{id:"go-agent",keys:["g","a"],group:"goto",label:"go to agent access",run:b({page:"settings",section:"agent"})},{id:"go-billing",keys:["g","b"],group:"goto",label:"go to billing & usage",run:b({page:"settings",section:"billing"})}];it.register(Z);let ee=Ba({root:re,signal:n,button:C.switcherButton,menu:C.switcherMenu,wrap:C.switcher,apps:()=>Oe(),activeId:He,isMember:U,appLimit:()=>je.snapshot().apps.limit,openCount:y=>ae.openCount(y),plansHref:()=>Fe({page:"settings",section:"billing"},window.location.href),beforeOpen:()=>{xe.close(),k?.closePopover()},onSwitch:ze,onCreate:()=>ye(),onManage:()=>te({page:"settings",section:"general"})}),xe=Fa({root:re,signal:n,trigger:C.accountTrigger,popover:C.accountMenu,wrap:C.account,email:e.session.email,isOperator:()=>e.access()?.operator===!0,referralsEnabled:()=>e.access()?.referralsEnabled===!0,securityHref:()=>Fe({page:"settings",section:"security"},window.location.href),beforeOpen:()=>{ee.close(),k?.closePopover()},onShortcuts:()=>it.openSheet(C.accountTrigger),onBeta:()=>te({page:"beta"}),onOffers:()=>te({page:"beta"},{reveal:{heading:"Discount links"}}),onReferrals:()=>te({page:"referrals"}),onLogout:We,reportProblem:{available:R.available,open:()=>{R.open()}}});f=Bd({goTargets:X,actions:Kn,suggestedIds:()=>U()?["go:inbox","go:insights","go:overview","go:settings:billing"]:["go:inbox","go:settings:install","go:settings:agent","go:settings:billing","go:insights","go:overview"],openIssue:(y,O)=>te({page:"inbox",project:O??He(),id:y}),recentKey:F,searchAllText:y=>Le({...po(),view:"submissions",project:He(),section:null,id:null,inbox:{...oa(),q:y,display:"reports",sort:"created"}}),onAuthError:e.onAuthError});let je=vd({sources:ae,projectId:He,appCount:()=>Oe().length,hrefs:V,onChange:y=>{if(!n.aborted){if(oe.update(y),y.ready){let O=si(y,V(),ne());k?k.update(O):(k=pd(O,{onOpenApps:H=>ee.open(H),onOpenKeys:H=>it.openSheet(H)}),D.replaceWith(k.element))}C.update({location:s,href:window.location.href,appName:Q(),openCount:y.openIssues});for(let O of Array.from(u))try{O(y)}catch(H){console.error(H)}}},onAuthError:e.onAuthError,signal:n,onPoll:(y,O)=>{y==="start"?(k?.pollStarted(),oe.pollStarted()):(k?.pollFinished(O),oe.pollFinished(O))}});re.replaceChildren(),re.host.setAttribute("data-ui","console"),pr(re.host,dr()),Fd(),Vn(re).then(()=>{n.aborted||Fd()}),co(ua),re.append(ie),wd(re),lo(),$a(Y),C.skip.addEventListener("click",y=>{y.preventDefault(),M.focus()}),C.skip.addEventListener("keydown",y=>{y.key==="Enter"&&(y.preventDefault(),M.focus())}),pe.addEventListener("click",()=>$t(pe)),C.mobileSearch.addEventListener("click",()=>$t(C.mobileSearch)),oe.element.addEventListener("click",()=>{N();let y=null,O=()=>{y?.close(),ee.open(oe.element)};y=Lt({title:"Status",id:"status-sheet",variant:"bottom",opener:oe.element,body:[gd(je.snapshot(),V(),{onOpenApps:O},Date.now())]})}),Gi(y=>{let O=po(),H=y==="settings"||y==="workspace"?O.section:null;Le({...O,view:y,section:H,project:He(),id:null})}),uo(()=>{ue(),le(s)}),It(re,"click",y=>{let O=y.target,H=O instanceof Element?O.closest("a[data-cx-nav]"):null;if(!H||y.defaultPrevented||y.button!==0||y.metaKey||y.ctrlKey||y.shiftKey||y.altKey)return;let $=new URL(H.href,window.location.href);if($.origin!==window.location.origin||$.pathname!==window.location.pathname)return;y.preventDefault(),N(),fe();let G=Re(H.href);if(G.page!=="not-found"){if(H.getAttribute("data-cx-nav")==="exact"){Pe(H.href);return}te({page:G.page,section:G.section,project:G.project??void 0,id:G.id})}},n),It(window,"popstate",()=>{if(!o||n.aborted)return;let y=window.location.href,O=Re(y);if((!O.project||!Oe().some(H=>H.id===O.project))&&(O={...O,project:oo(Oe())}),eo(y)===eo(a)){let H=d;if(H?.syncItem){ue(),Gt(()=>H.syncItem?.(s.id),void 0),le(s);return}if(y===a){ue(),le(s);return}}window.history.replaceState(window.history.state,"",a),queueMicrotask(()=>{Qe(()=>{window.history.replaceState(window.history.state,"",Zn(fo(y),O.project)),B(O,{})})})},n),le(s);let ut=nt(),kt=()=>{if(n.aborted)return;pe.classList.toggle("is-icon",ho());let y=nt();y!==ut&&(ut=y,o&&(s.page==="setup"?le(s):s.page==="settings"||m?Qe(()=>B(s,{initial:!0})):le(s)))};pe.classList.toggle("is-icon",ho()),Bt("(max-width: 640px)",kt,n),Bt("(max-width: 1099px)",kt,n);try{Gn((await st()).items)}catch(y){if(!e.isLive()||n.aborted)return;if(y instanceof W){e.restart();return}let O=i("div",{class:"cx-frame"},[i("div",{class:"cx-screen"},[Wa(e.restart)])]);T.replaceWith(O),T=O;return}if(!e.isLive()||n.aborted)return;h(),e.readOAuthResults();let De={...Re(window.location.href),project:He()},at=(y,O=null)=>{De={...De,page:y,section:O}};Qi()&&(Zi(),at("referrals")),ao()?at("invite"):new URLSearchParams(window.location.search).get("billing")?at("settings","billing"):Vi()||Yi()?at("settings","integrations"):De.id&&at("inbox"),De.page==="beta"&&e.access()?.operator!==!0&&at("inbox"),De.page==="setup"&&U()&&at("inbox"),Oe().length===0&&!ao()&&De.page==="inbox"&&!De.id&&!U()&&!_a()&&at("setup");let Wt=De.page==="not-found"?Zn(window.location.href,De.project):Fe({page:De.page,section:De.section,project:De.project,id:De.id},window.location.href);window.history.replaceState(window.history.state,"",Wt),o=!0,x=He(),B(Re(window.location.href),{initial:!0});let Je=ra();Je&&Dt(Je.message,Je.tone),je.start()}catch(F){if(!e.isLive()||n.aborted)return;if(F instanceof W){e.onAuthError();return}q()}}export{aS as mountConsoleApp};
