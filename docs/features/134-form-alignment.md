# 134 - Form alignment in Appearance

**Status:** awaiting Code Owner rulings. Draft, not executable and not in the ledger. The decisions are 23 to 25 and 27 in section 10 of `plan/respondent-facing-content.md`. The number is provisional.
**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `apps/api`, `apps/portal`, `apps/admin`, `apps/site`, `create-qcms-app` (templates) · **Depends on:** the rulings; the design gate below. Independent of 131 to 133.
**References:** `plan/respondent-facing-content.md` section 7 · ADR-30 as amended · ADR-38 · `docs/theming.md` "Per-form appearance" · `docs/portal-constraints.md` · tasks 116, 118, 119

## Context

Every form renders as a centred 42rem column. This task adds an alignment axis to a form's appearance: centre, start, or wide. It is stored with the appearance, frozen with the version and applied as a root class.

## Deliverables

- **Decision records, in this PR:** an ADR-30 amendment bullet, `docs/theming.md`, `docs/portal-constraints.md`. Glossary: **Alignment**, and **Appearance** names it.
- **Core:** `APPEARANCE_ALIGNMENTS = ["centre", "start", "wide"]`; `Appearance.alignment`, optional, absent meaning `centre`.
- **API:** nothing new to route; the draft save, publish copy, session status and workspace appearance lock carry the field as part of the appearance. OpenAPI regenerated.
- **Portal:**
  - One root class on `<html>` from `rootClassName`, beside face, density and corners, present in the first byte.
  - The header row, the step card, the side rail layout and the completion page read one pair of custom properties for the column's maximum width and inline margins.
  - `centre`: 42rem centred. `start`: 42rem at the inline start. `wide`: up to 72rem, with text and single fields held to 42rem and tables and grids using the width.
  - Logical properties throughout, so `start` mirrors under `dir="rtl"`.
  - Below 640px every value is the full width with the 16px gutter.
  - The packed completion appearance cookie carries the value.
- **Admin:**
  - A segmented control in the Appearance drawer, like Corners: Left, Centre, Wide. Disabled under the workspace appearance lock with the lock's existing message.
  - `preview-portal-chrome.tsx`, the builder preview and the Preview screen honour it at the previewed width.
  - Strings in `apps/admin/lib/i18n/en.ts`.
- **Assistant:** the appearance edit input gains `alignment`: a draft edit with Undo in the agent builder, carried by the `form.saveDraft` card elsewhere, refused under the lock. Prompt wording regenerated.
- Templates synced. Changesets.

## Exit criteria

Spec criteria owned: none.

- Each value renders as specified in all three progress modes, with and without JavaScript, with no layout shift after first paint.
- A stored appearance without the field, and a form with no appearance, render centred as before.
- Below 640px the three values are pixel-identical.
- Under `dir="rtl"` the `start` column sits at the right edge.
- In `wide`, a paragraph of help text is no wider than 42rem and a table presentation uses the full column.
- Reflow holds at 320 CSS px and at 200 percent text size for every value.
- A session keeps the alignment of the version it is pinned to, on `/done` too.

## Required tests

- Vitest, core: the schema, the absent default.
- Vitest, portal: the root class; the packed cookie round trip.
- Vitest, admin: the control, the lock, the preview chrome.
- Playwright, portal (`form-appearance.pw.ts` and the rail journeys): each value by progress mode at 375, 639, 641, 1023, 1025, 1280 and 1920; the no-JS path; the `rtl` mirror with the attribute forced; the completion page; axe clean.
- Playwright, admin: set it in the drawer, see both previews, publish; the assistant sets it and Undo restores it.

## UI checks

- Local hot-reload dev servers; a hands-on check of each value by progress mode, including a table presentation in `wide`.
- Design consistency against the canvas from the design gate; the ruling mirrored into the design system in the same turn.

## Files and areas

`packages/core/src/appearance.ts`, `apps/api/src/features/agent/tools/edit.ts`, `apps/api/src/features/agent/prompts/`, `apps/portal/lib/server/{theme,form-appearance}.ts`, `apps/portal/components/portal-shell.tsx`, `apps/portal/app/globals.css`, `packages/ui/src/theme.css` if the measure is a token, `apps/admin/components/forms/`, `apps/admin/lib/i18n/en.ts`, `apps/portal/e2e/`, `apps/admin/e2e/`, `docs/`.

## Migration

None. The field is optional inside the appearance jsonb.

## Gates

V, D, B, E.

## Review

Opus first round; Sonnet delta.

## Human gates

- **Rulings:** decisions 23 to 25.
- **Design gate (recommended):** the drawer control and the three layouts by progress mode on the design canvas before dispatch.
- **Walkthrough** on the PR head.

## Out of scope

- An unbounded full-bleed width.
- Alignment on a workspace theme or as a deployment variable.
- A right-to-left locale itself.
- Per-step or per-question alignment.
