export const keyboardStyles = `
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
`;
