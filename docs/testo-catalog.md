# Testo Catalog

Artwork pipeline: drop transparent PNGs (512×512, flat minimal, `#4ade80`
family, legible on `#0a0a0a`) into `res/testo/poses/` and
`res/testo/props/`. `npm run build -w @testosaurus/server` copies the
pose/prop PNGs (flattened) to `packages/server/public/assets/testo/`.
`res/testo/poses` + `props` are VERSIONED (canon + art ship from git);
exploration dirs (`candidates/`, `probes/`) are unversioned throwaway. Commit the
copied files so the deployed site ships them.

Swapping a placeholder for real art: replace the `<div class="testo-slot" data-testo="hero">` for that pose with `<img src="/assets/testo/testo-hero.png" alt="" class="testo">` and set `status` to `supplied`.

## Poses

| Pose | File | Surface | View / event | Status |
| --- | --- | --- | --- | --- |
| `testo-hero` | `res/testo/poses/testo-hero.png` | Marketing | Landing hero | generated |
| `testo-docs` | `res/testo/poses/testo-docs.png` | Docs | Docs home | supplied |
| `testo-idle` | `res/testo/poses/testo-idle.png` | Dashboard / Widget | Auth screen, welcome bubble | supplied |
| `testo-empty` | `res/testo/poses/testo-empty.png` | Dashboard | Empty submissions/projects, onboarding step 1, deleted page | supplied |
| `testo-loading` | `res/testo/poses/testo-loading.png` | Dashboard / Email | Onboarding step 2; calm pose for warnings: high issue alert, usage alert, low-balance notice, beta expiry notice, already-have-an-account notice, new-address sign-in email change | supplied |
| `testo-error` | `res/testo/poses/testo-error.png` | Dashboard / Widget | Delete-account modal, widget submit failure | supplied |
| `testo-celebrate` | `res/testo/poses/testo-celebrate.png` | Marketing / Dashboard | Pricing Pro card | supplied |
| `testo-head` | `res/testo/icon/testo-head.png` | SDK | FAB button icon, inlined as base64 in the bundle | generated |
| `testo-usage-limit` | `res/testo/poses/testo-usage-limit.png` | Not in mail | Grinning, so held back from warning mails; usage and beta expiry notices use `testo-loading` | supplied |
| `testo-keymaster` | `res/testo/poses/testo-keymaster.png` | Email | Friendly access mails: confirm email, password reset, agent connected | supplied |
| `testo-error-outlined` | `res/testo/poses/testo-error-outlined.png` | Email | Worried pose for bad news: critical issue alert, old-address sign-in email change notice (`testo-error` with a dark outline and white eyes, made for mail because knockout poses lose their face on a white card) | generated |
| `testo-empty-outlined` | `res/testo/poses/testo-empty-outlined.png` | Email | Empty-balance notice (blank, serious face; `testo-empty` with a dark outline and white eyes) | generated |
| `testo-bouncer` | `res/testo/poses/testo-bouncer.png` | Email | Team invite (holding the rope) | supplied |
| `testo-book-concerned` | `res/testo/poses/testo-book-concerned.png` | Not in mail | Open-mouthed, so held back from alerts; issue alerts use `testo-error` (critical) and `testo-loading` (high) | supplied |
| `testo-pyjamas` | `res/testo/poses/testo-pyjamas.png` | Not in mail | Grinning, so held back from the balance notices; empty balance uses `testo-empty` | supplied |
| `testo-big-find` | `res/testo/poses/testo-big-find.png` | Not in mail | Held back for a good-news discovery mail if one is ever added; issue alerts use `testo-book-concerned` | supplied |
| `testo-newsdesk` | `res/testo/poses/testo-newsdesk.png` | Email | Weekly operator digest (news desk) | supplied |

## Props

| Prop | File | Surface | View / event | Status |
| --- | --- | --- | --- | --- |
| `prop-rock` | `res/testo/props/prop-rock.png` | Marketing / Dashboard | How-it-works card 2, empty states | generated |
| `prop-meat` | `res/testo/props/prop-meat.png` | Marketing | How-it-works card 3 | generated |

## Generated, not yet wired

Extra poses from the e02 art generation that have no page slot yet
(epic deferred), and earlier art whose page slot was removed. They ship in
`public/assets/testo/` but no wired source references them; flip to
`supplied` when a page adopts them. `*-raw` renders are sources only:
`copy-testo.mjs` never ships them.

| Pose | File | Surface | View / event | Status |
| --- | --- | --- | --- | --- |
| `testo-arms-wide-forward` | `res/testo/poses/testo-arms-wide-forward.png` | — | Unassigned | generated |
| `testo-arms-wide-forward-raw` | `res/testo/poses/testo-arms-wide-forward-raw.png` | — | Unassigned | generated |
| `testo-lab` | `res/testo/poses/testo-lab.png` | — | Unassigned | generated |
| `testo-playing-butterfly` | `res/testo/poses/testo-playing-butterfly.png` | — | Unassigned | generated |
| `testo-playing-butterfly-raw` | `res/testo/poses/testo-playing-butterfly-raw.png` | — | Unassigned | generated |
| `testo-point` | `res/testo/poses/testo-point.png` | — | Unassigned | generated |
| `testo-selfie` | `res/testo/poses/testo-selfie.png` | — | Unassigned | generated |
| `testo-tennis` | `res/testo/poses/testo-tennis.png` | — | Unassigned | generated |
| `testo-tennis-raw` | `res/testo/poses/testo-tennis-raw.png` | — | Unassigned | generated |
| `testo-typing` | `res/testo/poses/testo-typing.png` | — | Unassigned | generated |
| `testo-typing-240` | `res/testo/poses/testo-typing-240.png` | Docs | 240px copy of `testo-typing` for the 120px docs article slot | generated |
| `testo-waving-raw` | `res/testo/poses/testo-waving-raw.png` | — | Unassigned | generated |
| `testo_fists_in_the_air` | `res/testo/poses/testo_fists_in_the_air.png` | — | Unassigned | generated |
| `testo_peeking_static` | `res/testo/poses/testo_peeking_static.png` | — | Unassigned | generated |
| `testo-success` | `res/testo/poses/testo-success.png` | — | Unassigned | generated |
| `testo-waving` | `res/testo/poses/testo-waving.png` | — | Unassigned | generated |
| `prop-bone` | `res/testo/props/prop-bone.png` | — | Unassigned | generated |
