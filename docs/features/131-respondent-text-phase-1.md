# 131 - Respondent text, phase 1: header title, completion message, buttons

**Status:** ruled 2026-12-01; design canvas gate (decision 27) before dispatch. The Code Owner accepted section 10 of `plan/respondent-facing-content.md` as recommended and made the work higher priority, ahead of the remaining engine batch work. First of 131 to 134.
**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-ui`, `apps/api`, `apps/portal`, `apps/admin`, `apps/site`, `create-qcms-app` (templates) · **Depends on:** the design gate below. No code dependency on 123: this task needs nothing 123 builds. Both move `SNAPSHOT_SCHEMA_VERSION` as a constant only, so whichever lands second takes the next number and rebases that one line.
**References:** `plan/respondent-facing-content.md` sections 3 to 6 and 8 · ADR-07 · ADR-11 · ADR-18 · ADR-27 · ADR-30 · SEC-9 · SEC-13 · SEC-17 · R1 · `docs/theming.md` "Completion page" · `docs/portal-constraints.md`

## Context

An author cannot change any text the portal shows around the questions. This task builds the per-form text model and uses it for the first seven strings: the header title, the completion title and body, and Start, Back, Continue and Submit. The text is draft wording frozen at publish. It takes no markup, no link and no answer value.

## Deliverables

- **Decision records, in this PR:** the Notes on ADR-11, ADR-18 and ADR-27, `docs/DOMAIN_SCHEMA.md`, the SEC text and the cookie's inventory row, as listed in section 9 of the plan. Glossary: **Respondent text**, **Header title**, **Completion message**; **Reference** reworded.
- **Core:**
  - The respondent text registry: a closed key set, each key with its maximum length, line rule and placeholder names. Phase 1 keys: `header.title`, `completion.title`, `completion.body`, `action.start`, `action.back`, `action.continue`, `action.submit`.
  - `FormDefinition.text`, optional and absent rather than defaulted: a strict map from registry key to `LocalizedText`.
  - Parse refusals: an unknown key, a length over the key's limit, a control character other than a line break in a multi-line key, a bidirectional override or isolate character, a brace that is not one of the key's placeholders, a missing required placeholder.
  - A publish error for a key that lacks the form's default locale.
  - `SNAPSHOT_SCHEMA_VERSION` moved by one as a constant only. The compiler, `COMPILER_VERSION`, `SEMANTICS_VERSION` and both golden corpora unchanged.
- **API:** `SessionStatusResponse.text`, the pinned version's overrides resolved for its default locale and checked against the registry, a failing key dropped. Read without serving a step. OpenAPI regenerated.
- **Portal:**
  - A text provider fed by the root layout's existing status read; resolution is form, then catalogue. The hand-mirrored key list and its agreement test.
  - The header and the tab title take `header.title`, then `QCMS_PORTAL_BRAND_NAME`, then the catalogue.
  - Both step paths take the four button labels, with and without JavaScript.
  - `lib/server/completion-text.ts` beside `session-appearance.ts`: cookie `qcms_done_text`, httpOnly, `SameSite=Lax`, `Secure` as configured, the receipt's lifetime, deleted when the form sets none of its keys. Both submit routes feed it from the status read they already make.
  - `/done` renders the override or the catalogue text, puts the completion title first in `<title>`, and reads nothing from the URL. The Submitted time and the Reference unchanged.
- **UI package:** a presentational completion component in `@roonga/qcms-ui` (heading, paragraphs, receipt slot), text nodes only, used by the portal and the admin previews.
- **Admin:**
  - The "Respondent text" tab on a form: groups Header, Buttons, Completion; per row the default, the override, a count, Reset; "Use the form title" on the header row. Saved with the draft.
  - The agent builder preview and the Preview screen show the header title, the button labels and, after the final Submit, the completion page with the not-stored note.
  - The version view and the publish review list the overrides and their changes.
  - Strings in `apps/admin/lib/i18n/en.ts`.
- **Assistant:** the `edit_text` builder tool (one key, its text, or a clear), a draft-scoped edit with an edit token, Undo and its `control.agent_actions` row; the `form.saveDraft` card lists overrides in full; prompt wording, `pnpm prompts:generate`, one `SYSTEM_PROMPT_VERSION` bump. No new action kind.
- **Docs:** `docs/theming.md`, `docs/portal-constraints.md`, `docs/a11y-manual-pass-checklist.md`, `docs/agent-authoring.md`, and a docs site page on respondent text.
- Templates through `pnpm qcms:sync-templates`. A changeset for each publishable package touched.

## Exit criteria

Spec criteria owned: none.

- A respondent of a version with overrides sees its header title, button labels and completion message, with and without JavaScript; the Submitted time and the Reference are always present.
- A version without overrides, a failing key, and an expired or malformed cookie each show the deployment's or the catalogue's text. No page renders an empty string.
- A session started before a later publish keeps the text of the version it is pinned to.
- Markup, a script tag and a URL in any override render as literal text. No page gains a link, and `/done` ignores its query string.
- No answer value, respondent identifier or session token is in the text cookie.
- Text changes in an environment only through a publish and a release.
- The assistant changes text only as a draft edit with Undo in the agent builder, or on a `form.saveDraft` card with a Confirm elsewhere.

## Required tests

- Vitest, core: the registry, each parse refusal, the default-locale publish error, a stored definition without the field parsing unchanged.
- Vitest, API: the status projection with every key, some and none; a failing key dropped; the sentinel and field-vocabulary walks green.
- Vitest, portal: the key-list agreement; resolution order; pack and unpack; the worst-case cookie size; a forged or oversized cookie falling back.
- Vitest, UI and admin: hostile strings rendered as text; the tab's rows, counts, limits and Reset; the preview end state; `edit_text` and Undo.
- Playwright, portal: overrides on the scripted and no-JS paths; the fallbacks; a pinned older version; maximum-length text in a three-byte script with the cookie header measured; axe clean in light, dark and both high-contrast palettes; reflow at 320 CSS px at 200 percent; the tab titles.
- Playwright, admin: write overrides, see them in both previews, publish, read them in the version view; the assistant sets one and Undo removes it; axe clean.
- Full stack: one `up:e2e` journey from authored text to the respondent's completion page.

## UI checks

- Local hot-reload dev servers for the admin and the portal.
- Hands-on browser check of authoring, both previews, publish and the respondent's flow, scripted and with scripting off.
- Design consistency against the canvas from the design gate; any ruling mirrored into the design system in the same turn.
- Responsive: the admin at 375, 639 and 641, 1023 and 1025, and 1280; the portal at 320, 375 and desktop, at 100 and 200 percent text size.

## Files and areas

`packages/core/src/` (a new `respondent-text.ts`, `form-definition.ts`, `compile-draft.ts`, `publish-error.ts`, `index.ts`), `packages/ui/src/`, `apps/api/src/features/responses/start-session/`, `apps/api/src/features/agent/{tools,prompts}/`, `apps/portal/lib/{i18n,server}/`, `apps/portal/app/{layout.tsx,done}/`, `apps/portal/app/s/[sessionId]/`, `apps/portal/components/`, `apps/admin/app/(shell)/forms/[formId]/`, `apps/admin/components/forms/`, `apps/admin/lib/i18n/en.ts`, `apps/portal/e2e/`, `apps/admin/e2e/`, `apps/site/src/content/docs/`, `docs/`, `docs/openapi/`.

## Migration

None. The field is optional and absent on every stored definition.

## Gates

V, D, B, E (`plan/work-order-sequence.md`, Gates). D and B in sequence, never together on one checkout. M applies only if a ruling adds a route.

## Review

Fable first round (security-sensitive and ADR-adjacent); Sonnet delta.

## Human gates

- **Design gate (decision 27):** the Respondent text tab and the preview end state on the design canvas before dispatch.
- **Walkthrough:** a hands-on browser walkthrough on the PR head before it enters the merge queue.

## Out of scope

- Every key not listed above (132) and every deployment-layer string (133).
- A link, a redirect, Markdown, images, answer values, merge fields.
- A second locale in the editor or the portal.
- Text that varies by rule or answer.
- The `SESSION_SUBMITTED` screen, which keeps the catalogue text.
