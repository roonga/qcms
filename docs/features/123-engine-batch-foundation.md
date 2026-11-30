# 123 - Phase-4 engine batch foundation

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/portal` · **Depends on:** nothing; the ADR text of ADR-45, ADR-46, ADR-47 and the Notes on ADR-32 and ADR-36 approved by the Code Owner
**References:** ADR-18 (its batch Note and its amendment), ADR-22, ADR-32, ADR-36, ADR-42, ADR-45, ADR-46, ADR-47 · issue #1434 (build plan and rulings) · `packages/a2ui-compiler/golden/README.md` (the spec-bump procedure and the generation table) · `packages/core/golden/evaluator/CORPUS.md` (the corpus conventions this one copies) · task 073 and its re-stamp commit `c9e9bac95`

## Context

Every version move, every new corpus and every shared seam of the five-decision batch lands once, here, so that 124 to 129 **add corpus and golden files only**. They still edit shared files, which is where their rebase conflicts come from; what none of them touches is a version constant, a committed golden or the generation table, and this task is what makes that true. Nothing user-visible ships from it except the portal's Submit-refusal routing, which is a defect fix the batch needs because every new check can fail at Submit.

## Deliverables

- `SNAPSHOT_SCHEMA_VERSION` to 3, as a constant only: nothing persists or dispatches on it, no migration is written, published snapshots serve unchanged (ADR-18's batch Note).
- `COMPILER_VERSION` to 0.4.0 and `packages/a2ui-compiler/package.json` with it; `A2UI_SPEC_VERSION` and `SEMANTICS_VERSION` unchanged.
- Fixtures re-stamped, the way task 073 did it (commit `c9e9bac95`), so a stamp move is one mechanical pass and not a diff anybody has to read twice.
- `packages/a2ui-compiler/golden/v5/` opened: the eleven `v4` forms carried across as **byte-identical documents apart from the stamp**, `v4` retained, and the generation table in `golden/README.md` gaining its row.
- `packages/core/golden/validation/` created in two halves: `answers/` for `validateAnswer` scenarios as `{ definition, value, today?, expected }`, one file per scenario, and `submissions/` for `prepareSubmission` sweeps. Each half gets its own `CORPUS.md` stating what it pins, how a scenario is named and that it is append-only.
- The corpus runner: a Vitest suite that walks each half, so a feature task adds a file and nothing else.
- `packages/core/golden/validation/` added to `GUARDED_PREFIXES` in `scripts/check-golden-append-only.mjs`, with a test that the guard refuses an edit and a deletion under both halves.
- `withAuthorMessages` generalised into one QCMS-props wrapper in `@roonga/qcms-ui` that takes a named prop schema and extends a frozen vendored props object, since four of the five decisions need a wrapper prop and ADR-22 forbids editing upstream. `AuthorMessagesSchema` keeps its own shape and becomes one caller of it.
- Portal Submit-refusal routing on **both** paths: a `SubmissionError` of `INVALID_ANSWER` is unreachable at Submit today, so the portal has no route for it. Submit refusals land the respondent on the step holding the failing question, scripted and no-JS alike, with the message on that question.
- `docs/DOMAIN_SCHEMA.md` and `docs/a2ui-mapping.md` record the new generation, the snapshot constant and the validation corpus.

## Exit criteria

- `v5/` holds eleven documents that differ from `v4/` only in the compiler stamp, asserted rather than eyeballed.
- The validation corpus guard fails on an edit to a committed scenario in either half.
- Every `SubmissionError` code that names a pinned question or group reaches that question's step with its message, on both portal paths: `MISSING_REQUIRED`, `INVALID_ANSWER` and `REPEAT_COUNT_OUT_OF_RANGE`. The other two name nothing routable and are not routed: `FLOW_EVALUATION_FAILED` carries no question or group, and `UNKNOWN_QUESTION` names an id outside the snapshot, so both keep today's whole-form refusal on the Submit screen and neither moves the respondent.
- No feature task that follows needs to touch a version constant, a committed golden or the generation table.

## Required tests

- Compiler: `v4` to `v5` equality apart from the stamp, over all eleven forms.
- Guard: `check-golden-append-only` refuses an edit, a deletion and a rename under `golden/validation/answers/` and `golden/validation/submissions/`.
- Runner: a seeded scenario in each half passes, and a scenario whose `expected` is wrong fails.
- Props wrapper: a vendored schema extended by the wrapper still refuses an unknown prop, and the wrapper's own prop round-trips.
- Portal: Playwright over a Submit refusal on the scripted path and on the whole-step POST path.

## Files and areas

`packages/core/src/compile-draft.ts` (`SNAPSHOT_SCHEMA_VERSION`), `packages/a2ui-compiler/src/version.ts`, `packages/a2ui-compiler/package.json`, `packages/a2ui-compiler/golden/{README.md,v5/}`, `packages/core/golden/validation/`, `packages/core/src/` (the corpus runner), `scripts/check-golden-append-only.mjs`, `packages/ui/src/author-messages.ts`, `packages/ui/src/index.ts`, `apps/portal/` (Submit-refusal routing), `docs/{DOMAIN_SCHEMA.md,a2ui-mapping.md}`, `docs/features/README.md`.

## Migration

None. The snapshot constant moves without a schema change and no stored row is read or written differently.

## Gates

V, D, B, E (`plan/work-order-sequence.md`, Gates). E because the Submit-refusal routing crosses the portal and the API.

## Review

Fable first round (ADR-adjacent: it moves three version constants, opens a golden generation and creates a guarded corpus); Sonnet delta.

## Design gate

None named by issue #1434. The Submit-refusal step and message reuse the portal's existing validation presentation, so there is no new design.

## Out of scope

Every feature of the batch (124 to 129). Any package release: nothing is published between this task and 130 (issue #1434, planner constraints). A changeset for the compiler and core version moves ships here, but no release is cut.
