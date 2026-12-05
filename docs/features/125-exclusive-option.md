# 125 - The exclusive option on multi-choice

**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-a2ui-compiler`, `@roonga/qcms-ui`, `apps/api`, `apps/admin`, `apps/portal`, `apps/site` · **Depends on:** 123
**References:** ADR-46 · ADR-18's batch Note · ADR-21, ADR-22, ADR-31 · issue #1289 · issue #1434 · `docs/COMPONENT_GUIDELINES.md`

## Context

One full vertical for "None of the above": an option that may not be ticked with any other. The marker travels in a QCMS wrapper prop on the group, the strict vendored `Checkbox` having no such prop, and the clearing behaviour sits in the QCMS renderer rather than in a fork of the component.

## Deliverables

- `ChoiceOption` gains `exclusive: z.literal(true).optional()`, absent on every existing definition.
- Parse refusals: `EXCLUSIVE_OPTION_NOT_ALLOWED` on a `singleChoice` option, `MULTIPLE_EXCLUSIVE_OPTIONS` for a second one in a question.
- `validateAnswer`: `EXCLUSIVE_OPTION_COMBINED`, constraint `exclusive`, on a deduplicated selection holding the exclusive option and any other.
- **Both count bounds read ordinary options only** (Code Owner, 2026-11-30, PR #1436): neither bound counts the standalone option, and `validateAnswer` waives `minSelected` and `maxSelected` alike for the exclusive option ticked alone. Each half is coded, not implied. The minimum's carries any positive `minSelected`; the maximum's shows below zero, since `maxSelected` has no lower bound at parse and `maxSelected: -1` reaches validation.
- Parse is **not** tightened to make that unreachable: a minimum of 1 on `maxSelected` would stop a definition parsing that parses today.
- The existing **parse** refusals `MIN_SELECTED_ABOVE_OPTION_COUNT` and `MAX_SELECTED_ABOVE_OPTION_COUNT` count the ordinary options once a question has an exclusive one, and their messages say which set they counted. No new code: the condition already has one, beside `MULTIPLE_EXCLUSIVE_OPTIONS` on the same question refinement.
- `exclusive` joins `ValidationMessageKey`, the canonical key order, `AuthorMessagesSchema` and both apps' mirrored key lists, authorable only on a question that has such an option; the catalog default message in both `en.ts`.
- Compiler: the marker in a wrapper prop on the group naming the option, and an `exclusive-option` corpus form added to `v5/`.
- Renderer: clearing **both ways** over the group's controlled value, an exclusive tick clearing the others and an ordinary tick clearing a ticked exclusive one, with the ADR-31 commit moment unchanged, so one post on group exit.
- Portal without scripting: the whole-step POST is refused and the step re-renders with the `exclusive` message on the group.
- Admin: a "stands alone" toggle per option row, one per question enforced in the editor, the option placed last by default and no divider in the first build.
- Validation corpus entries under `answers/`: the exclusive option alone, with one other, alone under `minSelected: 2`, and duplicates of the exclusive id.
- Glossary: the **Option** entry says what a standalone option is, in the editor's own wording.
- `docs/DOMAIN_SCHEMA.md`, `docs/a2ui-mapping.md`, `docs/COMPONENT_GUIDELINES.md` updated; regenerated artefacts refreshed.

## Exit criteria

- A response ticking the exclusive option with any other is refused at answer save and again in the sweep, on both portal paths.
- The exclusive option ticked alone passes a question whose `minSelected` is 2, one whose `maxSelected` is 0, **and one whose `maxSelected` is negative**, each a definition that parses today and must keep parsing. Both waivers are coded in `validateAnswer` and each has its own test, the maximum's being the negative case, which arithmetic alone would refuse.
- A rule reading the option is unchanged: `equals [opt_none]` and `contains opt_none` behave exactly as before, asserted against the evaluator corpus rather than reasoned about.

## Required tests

- Core: the two new parse refusals; the validation failure; **one test per waiver** - the exclusive option alone against `minSelected: 2` and against `maxSelected: 0`, neither reporting `TOO_FEW_SELECTED` or `TOO_MANY_SELECTED`; and that the two existing count refusals read the ordinary options while a question with no exclusive option parses exactly as before, `maxSelected: 0` included.
- Compiler: the corpus form, byte-compared.
- Renderer: clearing in both directions, and one commit on group exit.
- Portal: Playwright for the scripted clearing and for the no-JS refusal and its message.
- Admin: the toggle, the one-per-question rule, and the default position.

## Files and areas

`packages/core/src/{question-definition,validate-answer,validation-message,compile-draft,publish-error}.ts`, `packages/core/golden/validation/answers/`, `packages/a2ui-compiler/src/`, `packages/a2ui-compiler/golden/v5/exclusive-option.a2ui.json`, `packages/a2ui-compiler/fixtures/corpus/forms/`, `packages/ui/src/{registry.tsx,author-messages.ts}`, `packages/ui/src/native-submit.ts` (the group's refusal re-render), `apps/admin/lib/questions/`, `apps/admin/lib/i18n/en.ts`, `apps/portal/`, `docs/{DOMAIN_SCHEMA,a2ui-mapping,COMPONENT_GUIDELINES}.md`, `apps/site/src/content/docs/concepts/glossary.mdx`, `docs/openapi/`.

## Migration

None.

## Gates

V, D, B (`plan/work-order-sequence.md`, Gates).

## Review

Fable first round (ADR-adjacent); Sonnet delta.

## Design gate

None named by issue #1434. The toggle follows the option row's existing controls; verify it in a browser per "UI changes" in `PROJECT_INSTRUCTIONS.md`. The GOV.UK pattern ADR-46 cites also prescribes an "or" divider, which the Code Owner ruled out of the first build; raising it again is a Code Owner call, not this task's.

## Out of scope

A second standalone answer in one question, which stays unenforced. A rule between two ordinary options. A divider before the option. Any version constant or committed golden, which are 123's.
