# 114 - Builder preview and inspect

**Stage:** 9 (Phase 4) · **Apps/packages:** `apps/admin`, `@roonga/qcms-ui` (the field wrapper in `registry.tsx` only) · **Depends on:** 113, 111, 109; the preview toolbar on the Agent Builder design canvas seen by the Code Owner
**References:** `plan/agent-builder-decisions.md` (U2, U3, Q3, review findings) · ADR-22 · ADR-38 · `plan/work-order-sequence.md`

## Context

The preview is the inline ADR-38 island with container-query breakpoints; no iframe (Q3). It renders the draft as a respondent would see it, including the draft's appearance (109). Inspect lets the user point at a question and build 111's selection fact for it.

## Deliverables

- U2:
  - Preview pane toolbar, one row of equal-height controls: a Device menu button, a width-by-height readout, Rotate, a Zoom menu button, polarity and high contrast as one segmented control, Appearance, Inspect, and Previous step and Next step buttons around a "Step N of M" readout, and Reset answers. Previous step, Next step, Reset answers and Appearance are icon-only, each with an accessible name and a tooltip.
  - The form's own step navigation inside the preview: Back and Continue or Submit, with the portal's labels and theme. Continue and Submit validate as the portal does: they hold back on a required question with no answer or an answer the portal would refuse, show inline errors and the portal's error summary, and focus it. Submit stores nothing.
  - The draft's appearance applied to the island; the environment default where the draft has none.
  - The portal's chrome around the step: the header's brand mark and step indicator, and the step rail or its narrow fold, by the appearance's progress mode.
  - The layout collector: measures in the browser and builds 111's layout fact, held for the next builder turn; no API route.
- U3:
  - Inspect mode: hover and select a question in the preview; the selection is built as 111's selection fact and held for the next builder turn.
  - `data-qcms-question-id` on the qcms-owned field wrapper (`FieldBlur` in `packages/ui/src/registry.tsx`), never on vendored files (ADR-22).
- Strings in `apps/admin/lib/i18n/en.ts`.

## Exit criteria

Spec criteria owned: none.

- Preview output equals the portal's rendering of the same draft at the same width, appearance included.

## Required tests

- Playwright (X3): the toolbar's controls share one bottom edge and height and carry their accessible names; device switch and rotate change the container breakpoint; polarity and high contrast toggles; the form's own navigation holds back on an empty required question with the portal's error summary, steps the preview once it is answered, and Submit writes no session, answer or submission; Reset answers clears the preview; inspect selects a question and the fact carries only its id; the header and the rail or its fold follow the progress mode and the frame width; axe clean in light, dark and high contrast.
- Vitest: the layout fact and selection fact pass 111's strict schemas; the wrapper attribute is present and absent from vendored files.

## Files and areas

`apps/admin/components/forms/` (preview pane, new), `apps/admin/components/preview-theme-island.tsx`, `apps/admin/lib/{preview-theme,measure}.ts`, `apps/admin/lib/forms/preview-views.ts`, `packages/ui/src/registry.tsx`, `apps/admin/lib/i18n/en.ts`, `apps/admin/e2e/`.

## Migration

None.

## Gates

V, B (`plan/work-order-sequence.md`, Gates).

## Review

Opus first round; Sonnet delta.

## Design gate

Yes: the preview toolbar and inspect states on the Agent Builder canvas, seen by the Code Owner before dispatch.

## Accepted simplifications

Code Owner, round-1 review of PR #1359:

- The builder builds and holds both facts; sending them with assist requests is issue #1363.
- The preview pages itself, so the rail's completed rows are buttons that move the preview, not the portal's links, and the rail's resume point is the shown step.
- The respondent's own appearance menu in the portal header is not shown; the preview toolbar sets polarity and high contrast.
- The header shows the deployment's brand (`QCMS_PORTAL_BRAND_NAME`, and `QCMS_PORTAL_BRAND_LOGO` when it is a `data:` image). A root-relative logo is a portal path the admin origin cannot load.
- The draft's own logo is not shown: the admin has no read path to the logo store. Tracked in #1365.

Code Owner, 2026-11-30 (issue #1432):

- Zoom is a compact menu button in the Device style, right after the width-by-height readout and Rotate.
- The preview looks exactly like the final form: it renders the form's own step navigation and steps there.
- Open preview stays in the builder heading row, so the toolbar has no "open in a new tab" icon.

Code Owner, 2026-12-01 (PR #1454): the preview validates like the final form.

- Continue and Submit run the portal's required, format and constraint checks and block until valid; hidden-by-rule questions are not validated.
- The draft preview route returns the portal's `missingRequired` and the first refusal per visible answer; the error summary and message wording are `@roonga/qcms-ui/step-errors`, shared with the portal.
- Reset answers clears the errors with the answers. Submit still stores nothing.
- The toolbar carries Previous step and Next step buttons beside the "Step N of M" readout, disabled at the first and last step. They jump between steps without validating, as an author's navigation aid, and skip the steps rules hide as the form's own navigation does; the form's own Back, Continue and Submit validate.
- No toolbar interaction moves a control or the stage: the Device and Zoom buttons and the size readout hold fixed widths, polarity is three icon-only segments, the status line reserves its height and the step group is right-anchored. The toolbar wraps by pane width alone: one row from a viewport of about 1375px (one row at 1440px), two rows below it.
- Rotate is named "Rotate device" and carries a device-rotate glyph.
- The form's text size applies to the preview as the portal applies it: the surface carries `text-scale-100` and `--text-base` (the form's base over 16px), and its type tokens follow the surface's own size. The respondent's own text scale has no control in the preview, so it shows scale 100. Spacing tokens stay in `rem`, so they do not grow with the text as the portal's do.
- Inspect is a toggle with `aria-pressed`. Turning it off, by its button or Escape, clears the selected question and its highlight.

## Out of scope

Editing appearance (116). Edits and Undo (115). Sending the builder facts (issue #1363).
