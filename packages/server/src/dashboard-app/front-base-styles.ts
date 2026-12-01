export const frontBaseStyles = `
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
`;
