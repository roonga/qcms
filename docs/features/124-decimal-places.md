# 124 - Decimal places on a number

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/api`, `apps/admin`, `apps/site` · **Depends on:** 123
**References:** the decimals Note on ADR-32 · ADR-18's batch Note · issue #1293 · issue #1434 · `docs/COMPONENT_GUIDELINES.md` rule 13 · `docs/DOMAIN_SCHEMA.md` sections 2.2, 2.3, 4.3

## Context

One full vertical for a decimal-place scale on `number`: parser, server check, compiled `step`, renderer format, admin field. It is the one decision in the batch that needs **no wrapper prop**, `step` being an existing prop of the strict `NumberField` schema. Currency stays prose and a calculated total stays out (issue #1354).

## Deliverables

- `constraints.decimalPlaces: z.number().int().min(1).max(6).optional()` on `NumberQuestion`, optional and absent rather than defaulted.
- Parse refusals: `DECIMAL_PLACES_WITH_INTEGER` with `integer: true`, and `BOUND_EXCEEDS_DECIMAL_PLACES` for a `min` or `max` carrying more decimals than the scale, since the HTML step base is `min` when present.
- `validateAnswer`: `TOO_MANY_DECIMAL_PLACES`, constraint `decimalPlaces`, tested as `Number(value.toFixed(n)) === value`. Multiplying by a power of ten is wrong on doubles and is not used.
- `decimalPlaces` joins `ValidationMessageKey`, `VALIDATION_MESSAGE_KEYS` in the canonical order ADR-32's key-set Note gives, and `AuthorMessagesSchema`; the admin's and portal's hand-mirrored key lists follow.
- The catalog default message for the new key in `apps/admin/lib/i18n/en.ts`. The portal adds none: ADR-32's Note gives it one generic fallback, `answer.invalid`, rather than a default per code, and a respondent whose author set no message reads the kernel's own wording.
- Compiler: `step` derived from the scale (`0.01` for two places), no `formatOptions` compiled, and a `decimal-places` corpus form added to `v5/`.
- Renderer: `maximumFractionDigits` derived from `step` in `packages/ui/src/registry.tsx`, replacing today's reliance on the `Intl.NumberFormat` default of three fraction digits. A value shows as typed, not padded; the control keeps its default snap to the nearest step on blur. `packages/ui/src/native-number-field.tsx` forwards the same `step`.
- Admin: a "decimal places" field on a number question, mutually exclusive with "whole numbers only", with its strings in `apps/admin/lib/i18n/en.ts`.
- Validation corpus entries under `answers/`: `12.5`, `12.345`, `0.57`, `1.005`, `0.30000000000000004`, a negative value, `-0`, a value at 10^21, and the entry that pins the precision ceiling above about 2^46 where no finer value is representable.
- Glossary: the **Constraint** entry names decimal places, and the editor wording it names matches the field (`apps/site/src/content/docs/concepts/glossary.mdx`).
- `docs/DOMAIN_SCHEMA.md`, `docs/a2ui-mapping.md`, `docs/COMPONENT_GUIDELINES.md` updated; regenerated artefacts refreshed (`docs/openapi/*.json`, the template mirror).

## Exit criteria

- A scaled number refuses an off-scale value at answer save and again in the submission sweep, and stores nothing on refusal.
- The compiled document carries `step` and no format, and the rendered field shows the full scale rather than three digits.
- Reporting, export and the canonical encoding are unchanged: a stored `12.5` is exported as `12.5`.

## Required tests

- Core: the parse refusals, the `toFixed` test over every corpus value, and the ceiling entry.
- Compiler: the corpus form, byte-compared.
- Renderer: a two-place field formats and parses in the configured locale and shows four significant decimals where the scale allows; the no-JS field carries the same `step`.
- Admin: the field, its mutual exclusion with whole numbers, and the message key reaching the question's messages.
- Portal: a refusal on both paths with the authored `decimalPlaces` message.

## Files and areas

`packages/core/src/{question-definition,validate-answer,validation-message,publish-error}.ts`, `packages/core/golden/validation/answers/`, `packages/a2ui-compiler/src/`, `packages/a2ui-compiler/golden/v5/decimal-places.a2ui.json`, `packages/a2ui-compiler/fixtures/corpus/forms/`, `packages/ui/src/{registry.tsx,native-number-field.tsx,author-messages.ts}`, `apps/admin/lib/questions/`, `apps/admin/lib/i18n/en.ts`, `apps/portal/lib/i18n/`, `docs/{DOMAIN_SCHEMA,a2ui-mapping,COMPONENT_GUIDELINES}.md`, `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/openapi/`.

## Migration

None. The constraint is optional and absent on every stored definition.

## Gates

V, D, B (`plan/work-order-sequence.md`, Gates).

## Review

Fable first round (ADR-adjacent); Sonnet delta.

## Design gate

None named by issue #1434. The admin field follows the question editor's existing constraint rows; verify it in a browser per "UI changes" in `PROJECT_INSTRUCTIONS.md`.

## Out of scope

Calculated or derived questions (issue #1354). A currency on the question or the form. An arbitrary `step`. Any version constant or committed golden, which are 123's.
