# 126 - Consent that must be agreed to

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/api`, `apps/admin`, `apps/portal`, `apps/site` · **Depends on:** 123
**References:** the consent Note on ADR-36 · ADR-18's batch Note · ADR-22, ADR-31, ADR-32, ADR-33, ADR-43 · issue #1290 · issue #1434 · `docs/a2ui-mapping.md` (why a `boolean` compiles to a `RadioGroup`) · `docs/COMPONENT_GUIDELINES.md`

## Context

One full vertical for a first-class consent: `requiredTrue` on `boolean`, presented as a single checkbox in a labelled, described group. It is the decision with the most accessibility detail and the one that needs a new no-JS field kind, a lone checkbox being undecodable today.

## Deliverables

- `BooleanQuestion` gains `constraints: { requiredTrue?: true }`, absent on every existing definition and **not** `.prefault({})` (issue #1434, planner constraints).
- Parse refusals: `REQUIRED_TRUE_WITHOUT_REQUIRED` without `required: true`, and `CONSENT_NO_LABEL_NOT_ALLOWED` for a `noLabel` on such a question.
- Publish refusals: `CONSENT_LABEL_MISSING` for a missing `yesLabel`, and `CONSENT_COLUMN_NOT_ALLOWED` for a `requiredTrue` question pinned as a **table column**, whose message names the stacked presentation as the fix.
- Publish warning `CONSENT_CONDITION_NEVER_MATCHES` for a rule condition `equals false` on such a question.
- `validateAnswer`: `MUST_BE_TRUE`, constraint `requiredTrue`, on `false`.
- `requiredTrue` joins `ValidationMessageKey`, the canonical key order, `AuthorMessagesSchema` and both apps' mirrored key lists, and **replaces `required` as the authorable key** on such a question; the portal shows it for an unticked box and a posted `false` alike. Catalog default in both `en.ts`.
- Compiler: a QCMS-owned consent node, a labelled and described group holding one checkbox, with `label` naming the group, `help` as its description and `yesLabel` labelling the checkbox; every other `boolean` keeps its `RadioGroup`. A `consent` corpus form added to `v5/`.
- Renderer: the box is never pre-ticked and renders ticked only when the server already holds `true`; the error is associated with the checkbox, which also carries the required state; ticking commits `true` on change and unticking posts a retraction where the server holds an answer.
- `packages/ui/src/native-submit.ts` gains a `NativeFieldKind` for a lone checkbox: a ticked box decodes to `true`, an absent value with the answered marker (`__qa__`) is a retraction, an absent value without it is untouched.
- Admin: a "must be agreed to" switch on a yes-or-no question, which sets `required`, hides the No label and previews the checkbox.
- Validation corpus: `true` and `false` under `answers/`, and the question-absent sweep under `submissions/`.
- Glossary: a **Consent** entry, in the switch's own wording, and the **Required** entry pointing at it.
- `docs/DOMAIN_SCHEMA.md`, `docs/a2ui-mapping.md` (the `RadioGroup` rule gains its exception), `docs/COMPONENT_GUIDELINES.md` updated; regenerated artefacts refreshed.

## Exit criteria

- An unticked box reports `MISSING_REQUIRED` and a posted `false` reports `MUST_BE_TRUE`, and the respondent sees one message for both.
- A consent question pinned as a table column is refused at publish, naming the stacked presentation.
- The ledger for such a question holds `true` or a retraction and never `false`, asserted at the API.
- A long notice in step content with a short `help` pointer reads correctly to a screen reader: one group name, one description, one checkbox label.

## Required tests

- Core: the two parse refusals, the two publish refusals, the warning, and `MUST_BE_TRUE`.
- Compiler: the corpus form, byte-compared, and that an ordinary `boolean` still compiles to a `RadioGroup`.
- Renderer and axe: group and legend semantics, `aria-describedby` on the group, the checkbox labelled by `yesLabel`, the error association, and never pre-ticked.
- Decoder: the new field kind over ticked, cleared-with-marker and untouched.
- Portal: Playwright for ticking, unticking to a retraction, and the no-JS refusal.
- Admin: the switch, the hidden No label, the preview.

## Files and areas

`packages/core/src/{question-definition,validate-answer,validation-message,compile-draft,publish-error,publish-warning}.ts`, `packages/core/golden/validation/{answers,submissions}/`, `packages/a2ui-compiler/src/`, `packages/a2ui-compiler/golden/v5/consent.a2ui.json`, `packages/a2ui-compiler/fixtures/corpus/forms/`, `packages/ui/src/{registry.tsx,author-messages.ts,native-submit.ts}`, `apps/admin/lib/questions/`, `apps/admin/lib/i18n/en.ts`, `apps/portal/`, `docs/{DOMAIN_SCHEMA,a2ui-mapping,COMPONENT_GUIDELINES}.md`, `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/openapi/`.

## Migration

None. Existing forms built on the one-option `singleChoice` substitute keep working and nothing migrates.

## Gates

V, D, B (`plan/work-order-sequence.md`, Gates).

## Review

Fable first round (ADR-adjacent, and the accessibility association is the part a reviewer has to check rather than trust); Sonnet delta.

## Design gate

None named by issue #1434. The switch follows the question editor's existing rows; verify the control and the long-notice layout in a browser per "UI changes" in `PROJECT_INSTRUCTIONS.md`.

## Out of scope

A consent question type. A notice id or hash on the answer. `required` meaning true for every boolean. Any version constant or committed golden, which are 123's.
