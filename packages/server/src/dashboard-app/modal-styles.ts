export const modalStyles = `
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
`;
