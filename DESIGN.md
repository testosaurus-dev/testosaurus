# Design — Testosaurus dashboard

Source of truth for the dashboard's visual system. Tokens and base styles live
in `packages/server/public/dashboard/base.css`; view styles are CSS-in-TS
modules in `packages/server/src/dashboard-app/` (`*-styles.ts`) that use the
same tokens, and `theme.ts` there picks the theme. Updated 2026-10-10 for the
light and dark themes shipped in 86f3869 (2026-09-13). Product context: see
[PRODUCT.md](PRODUCT.md). Register: **product** (design serves the tool).

## Theme

Light and dark, from one set of token names. The system appearance decides
unless the user picks a theme. Both are production themes: check every change
in both.

- **Appearance select** (sidebar footer): System (default), Light, Dark.
  Stored in `localStorage` as `testosaurus.appearance`; a missing, unknown or
  unreadable value means System. Sign-in has no sidebar and uses the stored
  choice.
- **System** follows `prefers-color-scheme` and updates live when the OS
  switches. A choice made in another tab applies through the `storage` event.
- **Switching**: `theme.ts` sets `data-theme` (`light` or `dark`) and
  `data-appearance` (the stored choice) on the shadow host. The light set is
  the default on `:host` with `color-scheme: light`;
  `:host([data-theme="dark"])` swaps in the dark set with `color-scheme: dark`.

## Color tokens

Defined in `base.css` and used via `var(--…)` everywhere. Never introduce
literal colors; add a token if a value is genuinely new, with a value in both
blocks.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--bg` | `#f7f8fa` | `#101318` | Page, chrome, inputs and small buttons at rest |
| `--surface` | `#ffffff` | `#171c23` | Panels, cards, tables, dialogs, picker menus |
| `--raised` | `#f0f2f5` | `#202731` | Table headers, select menus, toasts, hover fill |
| `--inset` | `#f5f6f8` | `#12171e` | Code blocks, report evidence column, inset fields |
| `--sidebar` | `#eef1f4` | `#141920` | Sidebar |
| `--text` | `#18212e` | `#e9eef5` | Primary text |
| `--text-soft` | `#364253` | `#cbd4e0` | Secondary emphasis, report body |
| `--text-muted` | `#536173` | `#a5b1c2` | Labels, meta, inactive nav |
| `--text-faint` | `#606d7e` | `#96a4b7` | Placeholders, footnotes |
| `--line` | `#dce1e8` | `#2e3744` | Hairline borders (default) |
| `--line-soft` / `--line-faint` | `#e4e8ee` / `#e9edf2` | `#28313d` / `#252d38` | Inner dividers, row borders, neutral chip fill |
| `--line-strong` / `--line-stronger` | `#bdc7d4` / `#97a6b9` | `#455268` / `#61728c` | Hover borders, form-field borders |
| `--accent` | `#17794e` | `#65d6a2` | Primary actions, selection, active state, links |
| `--accent-hover` | `#11643f` | `#8ae7bb` | Accent hover |
| `--accent-ink` | `#ffffff` | `#082c1d` | Text on accent fills |
| `--accent-ghost` | `#f0f7f3` | `#18271f` | Hover wash on rows, cards, menu options |
| `--accent-soft` | `#e0f2e8` | `#203d30` | Selected fill, active nav, account avatar |
| `--accent-line` / `--accent-border` | `#b4dbc6` / `#80bfa0` | `#365e49` / `#4e8a6b` | Active tab and nav borders; bulk bar, banner, connected-chip borders |
| `--accent-focus` | `#208c60` | `#75dfaf` | Focus ring |
| `--red` / `--red-soft` | `#bb3543` / `#fce9ec` | `#ff8c99` / `#43272e` | Destructive, bug, failure, critical |
| `--amber` / `--amber-soft` | `#95600b` / `#fff0d1` | `#eabe69` / `#3c3323` | Warning, pending, high severity, unsaved drafts |
| `--blue` / `--blue-soft` | `#316ab7` / `#e7efff` | `#89b3f4` / `#24354c` | Idea, raised, medium severity |
| `--blue-strong` | `#487fd0` | `#749fea` | Old chart rules (`.bar`, `.url-bar`) that no view renders |
| `--overlay` | `rgba(16,23,35,.42)` | `rgba(5,8,13,.64)` | Backdrop behind dialogs, the report detail and the nav drawer |

State colors are tinted fills + colored text, never neon. The accent is tuned
per theme: brand dino-green `#4ade80` is 1.7:1 on white, so light uses a
deeper green.

**Outside the dashboard**, `#4ade80` stays the brand green: the marketing
site's `--mk-green` (`packages/marketing/src/styles/marketing.css`) and the
widget's default accent (`packages/shared/src/widget-theme.ts`). The widget
has its own `--tsto-*` tokens (`packages/sdk/src/widget-styles.ts`): a dark
panel by default, a light one when the project picks the light surface. It
does not follow the dashboard's Appearance.

## Depth

Surface levels and hairline borders carry depth: `--bg` (page), `--surface`
(panels, cards, tables), `--raised` (headers, menus, hover); `--inset` sits
below `--surface` for code and evidence.

Shadows only on floating layers: menus and popovers (project and account
pickers, model picker, the report's More actions menu), modals (report
detail, dialogs, onboarding, the mobile nav drawer), toasts and the widget
panel. Flat surfaces (panels, cards, tables, buttons, tabs, segmented
controls) get no shadow. Floating layers use `--shadow`; the widget panel
uses its own `--tsto-panel-shadow`.

- Light: `0 12px 36px rgba(24,33,46,.12), 0 2px 6px rgba(24,33,46,.05)`
- Dark: `0 12px 36px rgba(0,0,0,.32), 0 2px 6px rgba(0,0,0,.2)`

Exception, product decision: the sign-in and sign-up screen (`#auth`) is a deliberate bold full-bleed accent page with a hard offset shadow on its form panel and button and its own 2px input borders. The rule stays strict everywhere else.

## Typography

Inter (one variable file at `/assets/fonts/InterVariable.woff2`, preloaded by
the dashboard page) for text; code, IDs and paths use JetBrains Mono through
`--mono`, with the system monospace stack as fallback. Body 13px/1.5,
meta and labels 9–12px, `h1` 25px (23px under 640px), `h2` 18px (report
detail and setup titles 22px), panel and section headings 13–16px. Headings
carry slight negative tracking; quantities use tabular numerals. Hierarchy
comes from size + weight + muted color, not from font variety.

Inter is self-hosted and serves the site, the docs and the dashboard. The file
is the full upstream Inter, not a subset: a subset that keeps Latin with
Vietnamese, Greek, Cyrillic, punctuation, currency, arrows and the math
operators, with every layout feature, measured 287,288 of 352,240 bytes (82%),
under the quarter saving that justifies changing the file for every visitor.
To regenerate a subset, run `pyftsubset` from fonttools on the full file with
the unicode ranges U+0000-024F, U+02B0-036F, U+0370-03FF, U+0400-052F,
U+1E00-1EFF, U+1F00-1FFF, U+2000-20CF, U+2100-22FF, U+2713 and U+2717 plus
every character the static text uses, layout features `*`, glyph names kept,
name records and the notdef outline kept, woff2 output. Then prove coverage
by comparing the subset against the full file for every mapped character:
the glyf coordinates, composites, advance widths and gvar variations must be
identical per glyph name.

## Components

- **Shell**: grid `228px minmax(0, 1fr)`, a full-height sticky sidebar beside
  a sticky 60px chrome. The sidebar narrows to 212px under 1180px; one column
  under 900px.
- **Chrome**: `--bg` fill, `--line-soft` bottom border. Location (scope /
  destination) on the left; Search feedback, Docs and the account menu on the
  right.
- **Sidebar**: `--sidebar` fill. Brand, project picker, Project and Workspace
  nav groups, and a footer with the Appearance select. Under 900px it becomes
  a 270px drawer (`menu-toggle` + backdrop, `role="dialog"` + `aria-modal`
  while open, the page behind `inert`, `aria-expanded` managed, Tab trapped,
  Esc closes).
- **Panels** (`.panel`, `.section-card`): `--surface` fill + hairline border,
  8px radius (10px on insights, 12px for settings section cards and overview
  panels). No nested panels.
- **Tables**: `--surface` fill, `--raised` header, 1px `--line-soft` or
  `--line-faint` row dividers. Inbox rows are focusable and open the report
  detail; the inbox drops secondary columns on narrow screens, other tables
  scroll inside `.table-wrap`.
- **Chips**: tinted fill + colored text per state (`.chip.sev-*`, `.chip.*`);
  muted gray for neutral states.
- **Buttons**: `.btn-small` (12px, 7px radius, hairline, `--bg` fill) for most
  actions; accent fill with `--accent-ink` text (`.btn-small.primary`) for the
  one primary action per task area. `.btn-small.danger` stays quiet (muted
  text) and tints red on hover; danger menu items use `--red`.
- **Report detail**: right-side panel over the inbox, up to 1120px wide and
  full height (full width under 600px), with evidence tabs in an `--inset`
  column. `role="dialog"` + `aria-modal`, labelled by the report title; focus
  moves in on open, Tab is trapped, Esc/backdrop/Close restore focus to the
  originating row.
- **Stats**: `.stat` blocks, 20px value + 12px label; the overview shows three
  stats in one bordered strip (26px values).
- **Toasts**: bottom-right stack of up to three, `--raised` fill with a 3px
  accent left edge, `role="status"`.

## Motion

120–200ms ease, for state changes only (hover, selection, the drawer slide,
meter fills). `prefers-reduced-motion` disables all transitions and
animations globally.

## Accessibility baseline

Global `:focus-visible` ring: 2px `--accent-focus`, 3px offset. Status lines
carry `aria-live="polite"`; filter selects, search, and icon buttons have
accessible names; decorative mascots are `alt=""` or aria-hidden; smoke tests
assert accessible names. Text, accent and state tokens meet WCAG AA (4.5:1) on
every surface level and on their soft fills in both themes; the focus ring
clears 3:1. Narrow-screen blocks raise key touch targets to 40–44px;
`.btn-small` keeps a 36px minimum.

## Open questions

- Literals that ignore the theme remain: near-black-era values in `base.css`
  (white-alpha borders and spinner tracks, `rgba(74,222,128,…)`, red and
  yellow tints, the `#a1a1aa` select chevron), a `#168357` focus outline in
  the access, accounting and offers forms, `rgba(4,12,10,…)` backdrops with
  `backdrop-filter: blur()` on onboarding and settings dialogs (PRODUCT.md
  rules out blur), and the near-black session replay player
  (`replaySection.ts`). Move them to tokens.
- Shadows on flat surfaces still ship and break the depth rule: `.panel` and
  `.picker-button` (faint), the `#auth` and `.invite-card` cards
  (`--shadow`), and selected segments (`.insights-period`,
  `.detail-evidence-tab`, `.inbox-display` buttons). The toast and the
  onboarding card use literal shadows instead of `--shadow`.
- `public/dashboard/index.html` paints `#0a0a0a` with `color-scheme: dark` and
  loads `/assets/site.css`, whose 7% film-grain `body::before` sits over the
  dashboard in both themes; the first paint is dark in the light theme.
- `.chip.dismissed` (`--text-faint` on `--line-soft`) is 4.3:1 in light, under
  AA.
