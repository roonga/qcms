# 132 - Respondent text, phase 2: the rest of the per-form catalogue

**Status:** ruled 2026-12-01; design canvas gate (decision 27) before dispatch. The Code Owner accepted section 10 of `plan/respondent-facing-content.md` as recommended and made the work higher priority, ahead of the remaining engine batch work.
**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/api`, `apps/portal`, `apps/admin`, `apps/site`, `create-qcms-app` (templates) · **Depends on:** 131; 123, a hard dependency for the compiler half only: 123 opens the golden generation this task appends its corpus form to and creates the validation corpus. 124 to 130 are not dependencies; a batch task that lands later adds its own validation key to the registry.
**References:** `plan/respondent-facing-content.md` sections 3.5 to 3.7 and appendices A and B · ADR-18 · ADR-27 · ADR-32 · ADR-36 · ADR-43 · SEC-9 · SEC-17 · `docs/a2ui-mapping.md`

## Context

Phase 1 made seven strings per-form. This task makes every other form-layer string of appendix A overridable, adds form-level defaults for validation messages and the compiled lexicon, and moves the last hard-coded respondent strings into the catalogue.

## Deliverables

- **Decision records, in this PR:** the Note on ADR-32 (the form default in the message order), the line in ADR-18's Note (the compiler reads form defaults; existing corpus byte-identical), `docs/a2ui-mapping.md`, `docs/DOMAIN_SCHEMA.md`.
- **Registry:** every key marked "form" and phase 2 in appendix A, each with its limit and placeholders; plural pairs declared so one is refused without the other; a flag on keys a screen reader alone speaks.
- **Validation defaults:** registry keys for each `ValidationMessageKey`, with the bound as `{min}` or `{max}`. The compiler writes the form default into a control's `messages` where the question sets none, bound filled in. Order: question, form, kernel, `answer.invalid`.
- **Compiled lexicon:** form-level yes and no labels and Add and Remove labels as compiler inputs; a question's own labels (ADR-36) still win. Existing corpus forms compile byte-identically; one corpus form appended to the current generation.
- **Portal:**
  - Every catalogue call site resolves through the text provider, on both paths.
  - A public read of a released version's text by form slug, for the entry page and the closed-form screen; rate limited with the entry path; a secure-link form's text read only after the link is accepted.
  - "Select an option" and "System default" moved into the catalogue.
  - The two receipt labels join the text cookie.
- **Guard:** a check that fails on a respondent-facing string literal in `apps/portal` or `packages/ui/src` outside the catalogue, wired into `pnpm check:all`.
- **Admin:** the Respondent text tab's remaining groups (Entry, Progress and steps, Messages, Validation, Screen reader announcements), placeholder chips, the screen-reader mark; the previews honour every key they can show.
- **Assistant:** `edit_text` accepts the new keys; prompt wording regenerated.
- **Docs:** the docs site page, `docs/portal-constraints.md`, `docs/COMPONENT_GUIDELINES.md` where a control's string moved. Templates synced. Changesets.

## Exit criteria

Spec criteria owned: none.

- Every form-layer key of appendix A can be overridden and shows on the portal, with and without JavaScript.
- An override that drops a placeholder, or sets one half of a plural pair, is refused at save and at publish.
- A question's own validation message still wins; a form default shows where the question has none, on both portal paths.
- A form with no overrides compiles to the bytes it compiled to before.
- No respondent-facing literal remains outside the catalogue, and the guard holds that.
- Deployment-layer strings are unchanged by any form.

## Required tests

- Core and compiler: the registry rules; the compiled defaults; the byte-identical corpus; the appended corpus form.
- Portal: each key resolved through the provider; the public read's refusals and rate limit; live-region announcements with overridden templates.
- Admin: the groups, chips and marks; the previews.
- Playwright, portal: a form overriding every key, walked scripted and no-JS, including a refused step, a repeating group and the closed-form screen; axe clean; screen-reader announcements asserted from the live region.
- Gate M: the new public route in `matrix-coverage.e2e.ts` and `01-authorization-matrix.e2e.ts`.

## UI checks

As 131, at the same widths.

## Files and areas

`packages/core/src/respondent-text.ts`, `packages/a2ui-compiler/src/`, `packages/a2ui-compiler/fixtures/corpus/forms/`, `packages/ui/src/`, `apps/api/src/features/responses/`, `apps/api/src/features/membership/route-policy.ts`, `apps/api/e2e/security/`, `apps/portal/`, `apps/admin/components/forms/`, `scripts/`, `docs/`.

## Migration

None.

## Gates

V, D, B, E, M.

## Review

Fable first round (ADR-adjacent); Sonnet delta.

## Human gates

- **Design gate (decision 27):** the tab's remaining groups on the design canvas before dispatch.
- **Task 030:** the manual screen-reader pass repeats the announcement checks with overridden text.
- **Walkthrough** on the PR head.

## Out of scope

- Deployment-layer strings, workspace text sets, import and export (133).
- A second locale, and translations of the kernel's sentences.
- The browser's, react-aria's and the challenge provider's own strings.
