# 122 - Builder preview of proposed questions

**Status:** executable. The Code Owner ruled on `plan/builder-proposed-question-preview.md` on 2026-11-29 (Q23): option A and every recommended answer in its section 5, with the pre-dispatch design gate waived.
**Stage:** 9 (Phase 4) · **Apps/packages:** `apps/api`, `apps/admin`, `apps/site` (glossary), `create-qcms-app` (templates) · **Depends on:** 111, 112, 114, 115; PR #1417 ("Preview drafts", `allowUnpublishedPins`) merged; the Q23 ruling
**References:** `plan/builder-proposed-question-preview.md` (option A) · `plan/agent-builder-decisions.md` (Q14, Q17, Q22, Q23) · ADR-25 · ADR-02 and its preview Note · SEC-17 · `docs/agent-principle.md` · R1 · R6

## Context

In the agent builder a new or changed library question is a Confirm card, and the preview cannot show it until it is confirmed (Q22). This task lets the preview show a proposed question on its step before the Confirm. The library write stays behind a Confirm card bound to a signed proposal token; the card is deferred and covers every proposed question at once.

## Deliverables

- **Decision records, in this PR:** the Q23 row, the ADR-25 bullet, the ADR-02 Note sentence, the `docs/agent-principle.md` point, and the SEC-17, §4 and draft-preview text, as worded in section 4.5 of the plan. The glossary entry "Proposed question". `docs/agent-authoring.md` section 4.
- **Hold token:** `apps/api/src/features/agent/hold-token.ts`, purpose `agent-hold` under `qcms/agent-hold/v1`, binding the user, the form, a hold id and, per step, its kind, argument digest and placement digest, so a discarded step leaves the rest verifiable; lifetime the admin session's absolute lifetime. Bound to the admin session it was made in. Read on three routes only: the builder's assist route, the draft preview and the save-card route, and refused with the flag off.
- **Builder turn:** `propose_plan` in the builder takes a placement on each library step and yields a `held-proposal` event, not a card. Propose-time checks unchanged, plus the open draft validated with the placements applied and the steps as `pending`. At most 25 steps; one held proposal per form.
- **Preview:** `PreviewDraftBody.proposed`, the held steps with their hold token (checked against the caller, the form and every byte of every step), at most 25, each definition through `checkQuestionDefinition`, a create refused when its id exists, passed to `validateDraft` as `pending` by `makePreviewDraftHandler` alone. Nothing stored, nothing logged.
- **Save card:** `POST /admin/forms/{id}/draft/proposed/card` (`form: write`): verifies the hold token, repeats the propose-time checks, returns the ordinary plan card with a proposal token and one edit token per placement. Writes nothing. Rate limited with the turn limiter.
- **Next turn:** the held proposal travels back as a builder fact, verified against its hold token before the model reads it. The edit tools refuse a reference to a proposed id with a reason.
- **Admin:**
  - The held-proposal store, kept with the builder conversation (Q17) and cleared with it, keyed by account and form so a switcher change keeps it (Code Owner, 2026-11-30).
  - The preview overlay: the stored draft with the placements applied, sent with `proposed`.
  - The **Proposed** badge over the `data-qcms-question-id` wrapper, in words; the compiled document unchanged.
  - The proposed list in the conversation with Discard, and the save bar with Save to library and Discard all.
  - The save card in the existing card dialog; after Confirm, the placements saved as edits with Undo.
  - The dialog before the publish wizard opens, and the dialog on leaving the Assistant, the Editor tab and navigation out.
- **Prompts:** `prompts/system/17-the-assistants-own-screen.md` and the `propose_plan` tool text; `pnpm prompts:generate`.
- Strings in `apps/admin/lib/i18n/en.ts`. Templates through `pnpm qcms:sync-templates`. A changeset.

## Exit criteria

Spec criteria owned: none.

- A proposed question shows in the builder preview on its step, marked Proposed, before any Confirm.
- Until Confirm there is no library version, no draft change and no `control.agent_actions` row. Abandoning the conversation leaves none.
- No library write runs without Confirm on a card bound to a signed proposal token, with the model treated as fully compromised.
- `makePreviewDraftHandler` is the only caller that sets `allowUnpublishedPins` and the only one that takes `pending` from a request body. Publish, release and the portal are unchanged.
- One card saves every proposed question; each confirmed step writes its own row; each placement is a draft edit with Undo.
- The Assistant's action kinds are unchanged by the held proposal: it adds no kind and widens none.

## Required tests

- Vitest, API: the hold token's refusals; preview with `proposed` (renders, each refusal, nothing written, nothing logged); the strict paths never reading `proposed`; the single-caller pin; the save-card route (runs nothing, each refusal, rate limit, flag off); the injection script yielding a held proposal at most; one row per confirmed step and per placement and none before; the key-set and parity tests; the vocabulary and sentinel walks over the new fact.
- Vitest, admin: the overlay, the store, the save bar's states, the marker.
- Playwright (`apps/admin/e2e/`): propose three with no card and an empty library; change one with no card; save through one card; Cancel; Discard all; Publish and Exit with a held proposal; reload and a switcher change keep it and a second tab does not see it; axe clean in light, dark and high contrast.
- Gate M: the new route in `matrix-coverage.e2e.ts` and `01-authorization-matrix.e2e.ts`.

## UI checks

- Local hot-reload dev server with the agent flag on and the fake model.
- Hands-on browser check of the whole flow and each failure state that has a screen.
- Design consistency against the design system; any ruling mirrored into it in the same turn.
- The Playwright journeys above through `verify:browser:detached`.
- Responsive at 375, 639 and 641, 1023 and 1025, and 1280.

## Files and areas

`apps/api/src/features/agent/{hold-token,handler,schema,provenance-mount}.ts`, `apps/api/src/features/agent/tools/{propose,edit}.ts`, `apps/api/src/features/agent/prompts/`, `apps/api/src/features/forms/{handler,route,schema}.ts`, `apps/api/src/features/membership/route-policy.ts`, `apps/api/e2e/security/`, `apps/admin/components/forms/builder-{assistant,preview,shell}.tsx`, `apps/admin/components/agent/`, `apps/admin/lib/agent/`, `apps/admin/lib/forms/`, `apps/admin/lib/i18n/en.ts`, `apps/admin/e2e/`, `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/adr/{admin,core}.md`, `docs/SECURITY_DESIGN.md`, `docs/agent-principle.md`, `docs/agent-authoring.md`, `plan/agent-builder-decisions.md`.

## Migration

None.

## Gates

V, D, B, M (`plan/work-order-sequence.md`, Gates). D and B in sequence, never together on one checkout.

## Review

Fable first round (SEC-17 and ADR-adjacent); Sonnet delta.

## Human gates

- **Design gate:** waived by the Code Owner on 2026-11-29; the design system row "Proposed questions (agent builder Q23)" is the reference.
- **Walkthrough:** a hands-on browser walkthrough on the PR head before it enters the merge queue.

## Out of scope

- Proposed questions stored in the draft, and rules that name a proposed question (option B in the plan).
- Any card-less library write (Q22 stands).
- Open preview showing proposed questions.
- The docked assistant and the structured editor.
- `@roonga/qcms-core`, the compiler, the database and the portal.
