# 127 - Date bounds relative to today

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/api`, `apps/admin`, `apps/portal`, `apps/site` · **Depends on:** 123
**References:** ADR-45 · ADR-18 and its amendment · ADR-15, ADR-22, ADR-24, ADR-27 · issue #1288 · issue #1434 · `apps/api/src/clock.ts` · `docs/DOMAIN_SCHEMA.md` section 2.4

## Context

One full vertical for a moving date bound, and the only one in the batch that adds an input to validation. The amendment to ADR-18 is already in the record; this task builds it, and the whole design rests on core never reading a clock.

## Deliverables

- `DateBound` as a union of `DateAnswerValue` and `{ relativeTo: "today", offset?: { unit: "days" | "months" | "years", amount: number } }`, taken by `constraints.min` and `constraints.max`, optional and absent rather than defaulted.
- Parse refusals: a zero `amount`, and a magnitude above the caps - 200 `years`, 2,400 `months`, 73,050 `days`.
- `validateAnswer` and `prepareSubmission` take `{ today: DateAnswerValue }`; a relative bound without it fails with `TODAY_NOT_SUPPLIED` rather than passing silently. Codes and message keys stay `VALUE_BELOW_MIN`, `VALUE_ABOVE_MAX`, `min`, `max`; the built-in message quotes the resolved date.
- Date arithmetic in core, ISO proleptic Gregorian, clamping to the last valid day of the target month, beside the existing leap-year table and not on runtime `Temporal`.
- `QCMS_TIME_ZONE` in the typed environment registry (ADR-24): an IANA zone id, default `UTC`, installation-wide, validated at boot, and the one input to the day the API derives from `apps/api/src/clock.ts`.
- Publish stays day-blind: two literal bounds compared as today (`MIN_ABOVE_MAX`), two relative bounds in one unit compared by amount, every other pair a publish warning `DATE_BOUNDS_NOT_COMPARABLE`.
- `LockedSubmission` gains `evaluatedOn`, inside the hashed content, **present only** when the snapshot holds a relative bound, so a form without one keeps its `contentHash` shape.
- Compiler: the bound stored in relative form in a QCMS wrapper prop on the `DatePicker`, never resolved, and a `relative-date-bounds` corpus form added to `v5/`.
- API: the serve response carries the server `today`; that response and every other response carrying the day are `no-store` at the API, not only at the portal fetch.
- Renderer: the bound resolved from the served `today` for the `DatePicker`, with one exception recorded in the next bullet; the no-JS three-box field keeps no native bound, so the whole-step POST is the enforcement there.
- Known limitation, portal calendar: the days the calendar offers and every refusal come from the served day, but its today marker and the month it opens on still follow the browser's clock. react-aria derives both from the system clock, and the vendored `DatePicker` is pinned byte-identical (ADR-22) with no prop that takes a served day, so moving them needs an upstream `a2-react-aria` change and a pin move (issue #1512). The validation kernel, the compiler output and server enforcement never read the browser clock.
- Admin: a bound editor offering a fixed date, today, or today plus or minus N days, months or years, with a line showing what it resolves to today; question and preview responses carry a server `today` so no resolved bound is drawn on a browser clock.
- Validation corpus entries under `answers/`: the day before, on and after a bound; the month-end clamp; the leap day; a year offset; a relative bound with no `today` supplied.
- Glossary: the **Constraint** entry says a date bound may be relative to today, in the editor's own wording.
- `docs/DOMAIN_SCHEMA.md` (section 2.4), `docs/a2ui-mapping.md`, `docs/COMPONENT_GUIDELINES.md`, `docs/operations.md` (the new setting) updated; regenerated artefacts refreshed.

## Exit criteria

- A date of birth capped at today refuses tomorrow's date tomorrow, with no republish.
- Core refuses to resolve a relative bound without an explicit day, proven by a test rather than by reading.
- A submission locked against a relative bound can be re-verified from `evaluatedOn`, and a form without one has an unchanged `contentHash` shape.
- 2026-03-31 minus one month is 2026-02-28, and a person born 2008-02-29 first passes an 18-year floor on 2026-03-01.
- A response carrying the day is never cached: asserted on the API's own headers.

## Required tests

- Core: the arithmetic table (clamp, leap day, each unit), the caps, `TODAY_NOT_SUPPLIED`, and the publish warning's three cases.
- Compiler: the corpus form, byte-compared, and that the stored bound is relative on two different publish days.
- API: `no-store` on every response carrying `today`; the day derived in a configured non-UTC zone; a boot refusal for an unparseable zone that names the variable and not the value.
- Renderer: the resolved bound on the `DatePicker`; the no-JS field carrying no native bound and the POST refusing.
- Admin: the editor's three modes and the resolved-bound line, drawn from the server `today`.
- Portal: Playwright over an accepted and a refused date on both paths.

## Files and areas

`packages/core/src/{question-definition,validate-answer,prepare-submission,compile-draft,publish-warning}.ts`, core's date arithmetic module, `packages/core/golden/validation/answers/`, `packages/a2ui-compiler/src/`, `packages/a2ui-compiler/golden/v5/relative-date-bounds.a2ui.json`, `packages/a2ui-compiler/fixtures/corpus/forms/`, `packages/ui/src/{registry.tsx,native-date-field.tsx}`, `apps/api/src/clock.ts`, `apps/api/src/config.ts` (the typed registry), `apps/api/src/features/responses/serve-step/handler.ts`, `apps/api/src/features/forms/handler.ts`, `apps/admin/lib/questions/panels.ts`, `apps/admin/lib/i18n/en.ts`, `apps/portal/`, `docs/{DOMAIN_SCHEMA,a2ui-mapping,COMPONENT_GUIDELINES,operations}.md`, `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/openapi/`.

## Migration

None. `evaluatedOn` is an optional field inside the locked submission's existing content and no column is added.

## Gates

V, D, B, E (`plan/work-order-sequence.md`, Gates). E because `QCMS_TIME_ZONE` is a boot setting and compose forwards it, and because the day crosses the API, the portal and the admin.

## Review

Fable first round (ADR-adjacent: it builds the one amendment to ADR-18's immutability rule and adds a boot setting); Sonnet delta.

## Design gate

None named by issue #1434. The bound editor extends the question editor's existing date rows; verify the three modes and the resolved-bound line in a browser per "UI changes" in `PROJECT_INSTRUCTIONS.md`.

## Out of scope

`today` as a rules DSL operand. A general date expression. A separate `minAge` constraint. Per-form time zones. A bound read from another answer, which is 128's. Any version constant or committed golden, which are 123's.
