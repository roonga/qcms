# 129 - The admin Checks list

**Stage:** 9 (Phase 4) · **Apps/packages:** `apps/admin`, `apps/api`, `apps/site` · **Depends on:** 128
**References:** ADR-47 · ADR-19, ADR-26 · issue #1291 · issue #1434 · `plan/admin-design-contracts.md` · `plan/admin-mobile-stance.md` · `docs/WORKSPACE_ACCESS.md` (who may edit a draft)

## Context

Authoring for 128's comparisons. A check belongs to the form, not to a question, so it gets its own list in the form builder rather than a row in the question editor. It is authored as a sentence with the same structured editing the rule editor has, which is what keeps it from becoming free text the kernel then argues with.

## Accepted before this task starts

- `propose_draft` takes `comparisons` before the admin models them, accepted by the Code
  Owner on 2026-12-21 against SEC-17 section 8d: the act it feeds, applying a draft, has a
  screen, and publish validates the content. So the assistant can already author a check,
  and this task must confirm that a builder save keeps a `comparisons` key the admin does
  not yet model rather than dropping it.

## Deliverables

- A **Checks** list in the form builder: add, edit, reorder and remove a check on the draft, each read back as a sentence ("End date must be on or after Start date").
- Structured editing: the left question, the operator and the right question chosen from the draft's pinned questions, filtered to the types ADR-47 admits for the chosen operator, so an unpublishable check cannot be composed.
- The optional authored message per check, localized, beside the sentence.
- Kernel refusals surfaced verbatim on publish, anchored to the check that failed, the way publish errors already are.
- The draft edit path and its audit, on the existing builder edit-op seam, so an undo works as it does for every other draft edit.
- Strings in `apps/admin/lib/i18n/en.ts`, and the admin's type mirror of the comparison shape following core through a type-only import where one already exists.
- Admin e2e over compose, publish, and a refusal.
- Glossary: the **Check** entry 128 added, and the builder's wording matching it.
- `docs/agent-authoring.md` and the builder docs updated where they enumerate what a form holds.

## Exit criteria

- A check is composed, published and shown back as a sentence without the author typing an id.
- An unpublishable pairing cannot be composed in the editor, and the kernel is still the authority: a refusal is surfaced verbatim rather than paraphrased.
- The list meets the responsive rules at a phone width, either side of both breakpoints, and at desktop.

## Required tests

- Admin unit: the sentence rendering for all five operators, the type filtering, and the message field.
- Admin e2e: compose, publish, a refusal anchored to the check, and an undo of the edit op.
- axe clean on the list and its editor.

## Files and areas

`apps/admin/components/forms/` (the Checks list and its editor), `apps/admin/lib/forms/`, `apps/admin/lib/i18n/en.ts`, `apps/admin/e2e/`, `apps/api/src/features/forms/` (the draft edit path, if the existing op shape needs one more kind), `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/agent-authoring.md`.

## Migration

None.

## Gates

V, D, B (`plan/work-order-sequence.md`, Gates).

## Review

Fable first round (ADR-adjacent: the editor must not be able to compose what publish refuses); Sonnet delta.

## Human gates

- **The Checks list goes on the design canvas before this task is dispatched** (Code Owner, 2026-11-30, PR #1436). It is a new area of the form builder rather than a row on an existing panel, so it is design-gated as the builder tasks 113 to 117 were. 128, the engine and portal half, is unaffected and may be dispatched without it.

## Design gate

Yes: the Checks list and its editor on the design canvas, seen by the Code Owner before dispatch. The browser walk in the PR body then records what was checked against those cards and at which widths.

## Out of scope

The assistant's edit op for comparisons (130). The engine, the compiler and the portal (128). Reporting a failure before Submit.
