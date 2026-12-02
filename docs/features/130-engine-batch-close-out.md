# 130 - The engine batch close-out: assistant, docs, acceptance

**Stage:** 9 (Phase 4) · **Apps/packages:** `apps/api` (agent prompts and recipes), `apps/admin`, `apps/site`, docs, e2e · **Depends on:** 124, 125, 126, 127, 128, 129
**References:** ADR-45, ADR-46, ADR-47, the Notes on ADR-32 and ADR-36 · ADR-25 as amended, SEC-17 · `docs/agent-principle.md` · `docs/agent-question-recipes.md` · issue #1434 (one closing PR, one approval, one prompt bump, one eval run)

## Context

The batch's single closing change. The Code Owner ruled that recipes and prompt move **once**, in one PR, so the assistant's picture of what a question can express is updated in one approval, under one `SYSTEM_PROMPT_VERSION` bump, measured by one eval run. It also flips the five ADR statuses and closes the ledger rows.

## Deliverables

- Thirteen recipes updated, each exactly as its record says: `date-of-birth`, `past-date`, `future-date` (ADR-45); `none-of-the-above`, `select-all-that-apply`, `voluntary-and-non-answer` (ADR-46); `consent-and-acknowledgement`, `declaration-and-signature` (the ADR-36 Note); `date-range`, `email-address`, `quantity`, `age-in-years` (ADR-47); `money-amount` (the ADR-32 Note). Each one's "Cannot be expressed" list loses only the lines the batch actually closes and keeps the rest.
- System prompt section 19 (`19-a-complete-question-definition.md`) gains the new constraints; section 28 (`28-draft-shape.md`) gains `comparisons`.
- One `SYSTEM_PROMPT_VERSION` bump, and the rendered prompts regenerated.
- The builder edit op for comparisons, so the assistant can propose a check on 129's list through the existing op seam rather than a new path, with its SEC-17 sentinel and vocabulary coverage.
- `docs/agent-question-recipes.md` updated to match the recipe files.
- The five ADR statuses moved to **implemented** in `docs/adr/core.md`, and `docs/adr/README.md` left consistent.
- Acceptance e2e across the batch: one form carrying a relative date bound, an exclusive option, a consent, a scaled number and a comparison, walked, submitted, exported and read back, on both respondent paths.
- Docs site: the glossary entries each feature task added, reviewed as one set for consistency, and the user documentation pages that enumerate constraints.
- Ledger rows 123 to 130 closed in `docs/features/README.md`.

## Exit criteria

- One prompt bump and one eval run for the whole batch, with the eval result in the PR.
- Every recipe's claim is true of the shipped engine: a claim that a thing can now be expressed is backed by a test or a corpus entry, not by the recipe saying so.
- The acceptance walk passes on the scripted path and the no-JS path.
- No ADR in the batch still reads "not built", and no ledger row for 123 to 130 is still open.

## Required tests

- Recipe and prompt: the dead-key check, the rendered-prompt regeneration check, and the vocabulary test over the new constraint names.
- SEC-17 sentinel over the comparisons edit op and every fact it sends to a turn.
- Acceptance e2e as above, with the export compared field by field.
- A regression pass that the five features interact: a comparison between two date questions each carrying a relative bound, and a scaled number inside a repeating group.

## Files and areas

`apps/api/src/features/agent/prompts/recipes/`, `apps/api/src/features/agent/prompts/system/{19-a-complete-question-definition,28-draft-shape}.md`, `apps/api/src/features/agent/prompts/rendered/`, `apps/api/src/features/agent/system-prompt.ts`, `apps/api/src/features/agent/tools/edit.ts`, `docs/agent-question-recipes.md`, `docs/adr/{core.md,README.md}`, `apps/site/src/content/docs/`, `apps/api/e2e/`, `apps/portal/e2e/`, `apps/admin/e2e/`, `docs/features/README.md`.

## Migration

None.

## Gates

V, D, B, E (`plan/work-order-sequence.md`, Gates). E because the acceptance walk runs across the stack on both respondent paths.

## Review

Fable first round (ADR-adjacent and SEC-17-adjacent); Sonnet delta. The docs sweep may be a Sonnet executor with its own docs-only review.

## Human gates

- **The Code Owner approves the recipe and prompt wording** before the PR is opened for merge (issue #1434).
- One eval run on the bumped prompt, its result in the PR body. The review-assistant run is on demand and is never a gate.

## Design gate

None.

## Out of scope

Anything a feature task owns. A package release, which is the first thing that may happen after this task and is not part of it. Issue #1353 and issue #1354.
