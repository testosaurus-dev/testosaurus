export const consoleInboxModesStyles = `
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
`;
