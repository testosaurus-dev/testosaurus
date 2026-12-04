# Product

## Register

product

## Users

Small product teams with live web apps and real users. They add a permanent “Report a problem” button with a script tag, then sort through what their users report in the dashboard or through their own coding agent: short sessions, task-focused, often late at night or between builds. The dashboard audience is the developer themselves; their users only ever touch the widget.

## Product Purpose

The report-a-problem button that gets bugs fixed. Every report is grouped and counted, and the coding agent you already use fixes it. Flat price, AI sorting included, open source, made in the EU. Users report through a widget that captures automatic context (URL, console, viewport), and the reporter can hear back: a confirmation, the team's reply and a note when it is fixed. The dashboard is where developers manage apps and tokens, watch grouped issues, and connect GitHub/Linear. Success: a developer goes from script tag to first grouped issue in five minutes and keeps trusting the tool with real users.

## Brand Personality

Playful-but-concrete. Testo (the flat green baby dinosaur) carries the personality; every claim stays specific and developer-direct. Three words: friendly, credible, no-fluff. Voice examples: "Your users won't file a bug report." / "Testosaurus costs you a script tag."

## Anti-references

- Glassmorphism of any kind (no backdrop-filter, no translucency, no blur).
- Single-theme styling: the dashboard ships light and dark themes and follows the system appearance unless the user picks one (System, Light, Dark); every color is a token with a value in both.
- Drop shadows on flat surfaces: panels, cards, tables and buttons get depth from surface levels and hairline borders. Shadows belong to floating layers only: menus, popovers, modals, toasts, the widget panel.
- Corner-bracket "fossil dig" decorations on cards (removed by user preference): plain hairline borders only.
- Neon semantic colors; state colors are muted, not neon.
- Vague marketing language anywhere in the tool.
- One-off styling: if a treatment applies to one card, it applies to all cards.

## Design Principles

- Serious tool first, mascot at emotional moments: Testo appears on auth, empty states, onboarding, toasts, and destructive confirms — never in the data grid or chrome furniture.
- Depth by surface level and hairline borders, in both themes: page / surface / raised #F7F8FA / #FFFFFF / #F0F2F5 with #DCE1E8 hairlines in light, #101318 / #171C23 / #202731 with #2E3744 hairlines in dark. Shadows only on floating layers.
- One accent: dino-green, reserved for primary actions, selection, and state. Brand #4ADE80 is the marketing site's green and the widget's default accent; the dashboard tunes it per theme for contrast: #17794E (hover #11643F) in light, #65D6A2 (hover #8AE7BB) in dark.
- Consistency is the affordance: same button shape, same control vocabulary, same date and status formats everywhere.
- Motion serves state only: 120–200ms ease, no decoration, respect prefers-reduced-motion.

## Accessibility & Inclusion

- WCAG AA contrast on all text and state colors.
- Visible focus indicators (accent ring) on every interactive element; keyboard paths for menus, modals, and list navigation.
- prefers-reduced-motion respected globally.
- Decorative props and mascot images are aria-hidden or given empty alt; accessible names asserted in smoke tests.
