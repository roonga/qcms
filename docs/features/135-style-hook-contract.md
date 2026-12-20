# 135 - The style template hook contract (kernel)

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, docs · **Depends on:** PR #1578 (merged)
**References:** issue #1574 (the plan, sections 2 to 16 and appendices A and B; the hook table; part 2's decision rows and slice 1A; the Code Owner rulings of 2026-12-20) · ADR-07, ADR-22, ADR-30, ADR-38 · `docs/theming.md` · `packages/core/src/appearance.ts`

## Context

Slice 1A of the style template's phase 1. An author downloads a CSS file of documented hooks, edits it and uploads it; QCMS parses it into typed values against a closed registry and generates the CSS it serves.
This slice builds the kernel half: the registry, the value validators, the static checks and the two writers (the generator and the exporter).
The parser (`css-tree`), the store, the routes, the readers and the admin are slices 1B to 1E and are not in this task.

The Code Owner approved the hook table (115 hooks in phase 1) and decision rows 1, 3, 4, 5, 21 (static half), 22, 28, 30, 31 and 32 (file half) on 2026-12-20, with these open-question rulings that bind this slice:

- Shadows are four presets (`none`, `small`, `medium`, `large`), not a free two-layer shadow.
- The type floor is kept: letter spacing at least 0.12em.
- A field's edge (`border`) is left unmeasured, as the kernel has it.
- The 13 dropped palette hooks stay dropped.

## Deliverables

- **The hook registry** (`packages/core/src/style-hooks.ts`): the 115 rows of the approved table, each with type, range, the sections it may appear in, its default and its group, and `TEMPLATE_VERSION` (1). Rows carry `since` and optionally `deprecatedIn`, `replacedBy` and `removedIn` (decision 31).
- **Value validators per type** (colour, length, number, keyword, time) and the limits of decision 32 (file 64 KiB, 400 declarations, stored data 32 KiB).
- **The style contrast pairs** as their own list, `STYLE_CONTRAST_PAIRS`, beside `CONTRAST_PAIRS` and not in it, and the check over a Theme palette plus a file's values. A pair is measured in a mode only when the file moves one of its two colours there, so an unchanged export always passes.
- **The generator** with two targets: `portal` (media queries at 40rem and 64rem) and `preview` (`@container qcms-respondent`). Its output declares only `--qcms-*` properties and matches one written grammar.
- **The exporter**: the blank template (every hook, commented out, at the value the given appearance resolves it to) and the current look (every hook written with its resolved value).
- **Records:** the ADR-30 amendment (the style layer and the hook contract); notes on ADR-22 and ADR-38; `docs/theming.md`; the hook reference on the docs site, generated from the registry.

## Exit criteria

- Export of any shipped theme, read back, gives the same typed data; export is byte-stable.
- Every registry row has a validator, a default and a generator line; a snapshot pins names and types.
- A failing pair or an out-of-range value is reported with hook, mode and ratio or bound.
- No stored appearance changes verdict: `checkPalettes` output is unchanged for the corpus of shipped themes.
- The generator's output matches one written grammar, for both targets.

## Required tests

- Vitest core: each hook type and each refusal; pair selection by mode; exporter fixed point; generator grammar; registry snapshot, with a guard that a removed or narrowed hook without the deprecation fields fails.

## Files and areas

`packages/core/src/style-hooks.ts`, `packages/core/src/style.ts`, `packages/core/src/style-css.ts`, their tests, `packages/core/src/index.ts` (export lines), `docs/adr/portal.md`, `docs/adr/core.md`, `docs/theming.md`, `apps/site/src/content/docs/reference/style-template.mdx`, `apps/site/astro.config.mjs` (the sidebar entry).

## Notes for slice 1B

- Some contrast pairs name a part whose wiring is slice 1B's (a table's head row and column heads, the phone's step-list fold); they are added now because a pair that never moves is never measured, loosening one later is safe, and a pair added after slice 1C ships would refuse files already accepted.
- A table's footer (`packages/ui/src/theme-components.css`, the total row) is not the head row: do not paint it with `group-table-head-background`.
- Date fields read `color-surface` inside the field, not `control-background`.
- Open: the step list's current row (`apps/portal/components/step-rail.tsx`) is `color-ghost-active` with `color-text` and a 3px `color-focus-ring` edge.
  `ghost-active` has no hook, so no file can move it, but a file can move `color-text` or the focus ring against it, and no pair can name an unhooked token.
  Slice 1B either re-points the row to a measured surface or the pair list learns to name an unhooked palette token.
  Shipped ratios on `color-ghost-active`, from the kernel's own derivation: `color-text` 15.64 to 16.14 in light, 11.56 to 11.67 in dark, 17.14 in light high contrast and 16.10 in dark high contrast.
  `color-focus-ring` 4.68 to 6.80 in light, 5.72 to 6.80 in light high contrast, 5.37 to 5.39 in dark high contrast except plum at 2.30, and 2.11 to 2.25 in dark: the edge is under 3:1 in every shipped dark theme today.

## Not in this task

`Appearance.style`, the parser, the store and its migration, the check and serving routes, the readers in the portal, the UI package and the preview, the admin dialog and the assistant (slices 1B to 1E). Fonts and images (phase 2).

## Migration

None.

## Gates

V, plus `pnpm --filter @roonga/qcms-core coverage`. Review: Fable first round (ADR-adjacent), Sonnet delta.
