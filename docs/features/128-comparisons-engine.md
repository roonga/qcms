# 128 - Comparisons: the engine and the portal

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/api`, `apps/portal`, `apps/site` · **Depends on:** 123, 127
**References:** ADR-47 · ADR-18's batch Note · ADR-02, ADR-03, ADR-32, ADR-42 · issue #1291 · issue #1434 · `docs/DOMAIN_SCHEMA.md` sections 2.2, 2.3, 4.3

## Context

The kernel, compiler and portal half of form-level comparisons. It follows 127 rather than running beside it because both rewrite `prepareSubmission` and the portal's Submit path, and a parallel pair would conflict in exactly the two files that matter. The admin's Checks list is 129.

## Deliverables

- `FormDefinition` gains `comparisons?: Comparison[]`, optional, absent, and with **no `[]` default**: `{ comparisonId, left, operator: "equals" | "lt" | "lte" | "gt" | "gte", right, message? }`, the id prefix `cmp`.
- Publish refusals, each with its own code and a message naming the comparison and both questions: `COMPARISON_QUESTION_NOT_PINNED`, `COMPARISON_TYPE_MISMATCH`, `COMPARISON_SELF_REFERENCE`, `COMPARISON_OPERATOR_NOT_ALLOWED` (ordered operators on `number` and `date` only, `equals` on `shortText`, `number` and `date`), `COMPARISON_SPANS_SCOPES` (both outside every group, or both in the same one), and `DUPLICATE_COMPARISON_ID`.
- The sweep: after the per-question pass, each comparison checked only when both sides are visible, answered and individually valid, and once per live instance within a group. `SubmissionError` gains `COMPARISON_FAILED` with `comparisonId`, `leftQuestionId`, `rightQuestionId` and an optional `instanceId`, its message naming ids only.
- The implementation reuses `valuesEqual` and `compareValues`, so there is one comparison semantics in the engine. Text equality is exact on the canonical NFC string.
- Compiler: the authored message compiled onto the later question's control in a QCMS wrapper prop beside `messages`, as `comparisons: [{ comparisonId, role, operator, otherLabel, message? }]`, **carrying the other question's label** so a default message can name it. A `comparisons` corpus form added to `v5/`.
- Portal: a failed comparison reported at Submit, landing on the step holding whichever of the two questions is later in document order, with the message on that question naming the other by its label; both paths.
- Catalog default messages for the five operators, in the portal's `en.ts`, phrased so the other question's label reads naturally in them.
- `packages/core/fixtures/submissions/` gains a pass, a fail, one side hidden, one side unanswered and a per-instance case; the `submissions/` half of the validation corpus pins the same sweeps.
- Glossary: a **Check** entry, in the builder's own wording, and the **Rule** entry saying what a check is not.
- `docs/DOMAIN_SCHEMA.md`, `docs/a2ui-mapping.md` updated; regenerated artefacts refreshed.

## Exit criteria

- An end date before its start date is refused at Submit and nowhere else, and the respondent lands on the end date's step with a message naming the start date.
- A comparison whose sides are not both answered, both visible and both individually valid is skipped rather than failed.
- Inside a repeating group a comparison is checked per live instance and never across instances.
- It is not a second rule engine: no literal operand, no combinator, no arithmetic, no effect on visibility, not readable by a rule, and the evaluator never sees it. Asserted by the evaluator corpus passing with no `expected` block edited.

## Required tests

- Core: each publish refusal; the skip conditions; the per-instance case; exact text equality including a case difference and an NFC-equivalent pair.
- Compiler: the corpus form, byte-compared, and the label carried in the wrapper prop.
- Portal: Playwright over a Submit refusal on the scripted path and the whole-step POST path, and over a form with two comparisons where only one fails.
- Evaluator corpus: every committed scenario passes unedited.

## Files and areas

`packages/core/src/{form-definition,prepare-submission,compile-draft,publish-error,ids}.ts`, `packages/core/fixtures/submissions/`, `packages/core/golden/validation/submissions/`, `packages/a2ui-compiler/src/`, `packages/a2ui-compiler/golden/v5/comparisons.a2ui.json`, `packages/a2ui-compiler/fixtures/corpus/forms/`, `packages/ui/src/{registry.tsx,author-messages.ts}`, `apps/api/src/features/responses/`, `apps/portal/`, `docs/{DOMAIN_SCHEMA,a2ui-mapping}.md`, `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/openapi/`.

## Migration

None. The new field is optional and absent on every stored snapshot.

## Gates

V, D, B, E (`plan/work-order-sequence.md`, Gates). E because the Submit path crosses the portal and the API on both respondent paths.

## Review

Fable first round (ADR-adjacent, and "not a second rule engine" is a property a reviewer has to check against the diff); Sonnet delta.

## Design gate

None named by issue #1434; the portal shows the message through its existing validation presentation.

## Out of scope

The admin Checks list (129). "At least one of these must be answered" (issue #1353). Reporting a failure before Submit. A comparison across two groups. Any version constant or committed golden, which are 123's.
