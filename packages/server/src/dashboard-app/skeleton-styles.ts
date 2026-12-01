export const skeletonStyles = `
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
`;
