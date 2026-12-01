# Testo Styleguide — Character Canon

> The character bible for the Testo mascot. Every generated asset must be
> derived from this document. Markers: `DIRECTION:` and `CANON:` below are
> the approval gates — nothing is frozen until the human approves.

## Identity

Testo is a flat, friendly baby dinosaur mascot for the Testosaurus
feedback widget: approachable, minimal, legible at small sizes.

## Palette

- Primary: `#4ade80` (the green family — lighter/darker tints allowed
  within the same hue, e.g. `#86efac`, `#22c55e`)
- Surface: `#0a0a0a` (the dark theme base the character sits on)
- Neutrals allowed for outlines/eyes: `#0a0a0a`, `#052e16`, white
- NO other hues unless documented per-prop in the catalog (e.g. a prop
  that demands a companion color) — recorded BEFORE generation

## Shape rules — APPROVED 2026-08-14

Direction: **flat-minimal** — ultra-flat vector sticker, bold solid
shapes, no gradients, clean simple outlines, geometric body.
Model: `google/nano-banana-2` (generation endpoint).
Chosen from candidates (flat-minimal beat rounded-chibi, geometric,
and the wan2.6 cute-minimal-flat set on human review).
## Prompt system — FROZEN 2026-08-14

The canon prefix is the character description that EVERY generation copies
verbatim. It was frozen when `DIRECTION: approved` — never rephrase in
later stories (drift is the #1 consistency killer).

**Canon prompt (THE verbatim prompt — copy in full, never rephrase):**
"friendly baby dinosaur mascot character, bright green #4ade80 body,
standing facing forward, waving one arm, isolated on plain solid
background, flat vector style, ultra-flat minimalist vector sticker,
bold solid shapes, no gradients, clean simple outlines, geometric body.
no text, no watermark, no logo, no photo-realism, no shading gradients,
no ground shadow, no background objects"
**Pose edits:** derive poses from the canon PNG via
`alibaba/wan2.6-image` (edit/transform endpoint, text + reference image) —
wan2.6 is the model for all future generation per user directive
2026-08-14. The canon itself was generated with
`google/nano-banana-2` and stays the source of truth; the prompt above
regenerates the canon if it is ever lost.

**Pose suffix (per pose, appended):** e.g. "now sitting down, looking
curious", "jumping up celebrating, arms raised", "pointing at something",
"resting, neutral expression".

**Negative prompt (always):** no text, no watermark, no logo, no
photo-realism, no shading gradients, no ground shadow, no background
objects.

## Props (e02s03) — companion colors, documented BEFORE generation

Props are standalone objects in the canon's flat-minimal language. Each
prop's allowed companion colors are fixed here — no ad-hoc palette drift.

| Prop | Companion colors (with the #4ade80 family) |
|---|---|
| prop-bone | bone white `#f5f5f4` family, dark neutral `#a8a29e` |
| prop-rock | neutral gray `#a3a3a3` family (legible on #0a0a0a) |
| prop-meat | warm amber `#b45309` family, `#78350f` dark accent |

Prop generation: `alibaba/wan2.6-image` edit with the canon as the style
reference (same locked pipeline as poses).

## Per-pose intent (from docs/testo-catalog.md)

| Pose | Intent |
| --- | --- |
| hero | landing hero — full presence, welcoming |
| docs | docs home — helpful, pointing |
| idle | auth/welcome bubble — resting, neutral |
| empty | empty states — looking around, curious |
| loading | onboarding step 2 — waiting, patient |
| success | onboarding 3 / submit success — thumbs up |
| error | delete modal / submit failure — apologetic |
| celebrate | pricing Pro card — jumping, arms up |

## Approval gates

- `DIRECTION: approved` — set 2026-08-14 (flat-minimal, nano-banana);
  the canon prompt above is FROZEN
- `CANON: approved` — set 2026-08-14 — canonical reference PNG:
  `res/testo/poses/testo-hero.png` (512x512, RGBA; validator-passed)
