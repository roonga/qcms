# Golden validation corpus - answers

The regression net for `validateAnswer`, the first of the two enforcement moments
(ADR-18's phase-4 batch Note, task 123). Each scenario describes _behaviour as
data_: one question definition, one raw value, and the exact outcome the kernel
must produce. The runner is `packages/core/src/validation-corpus.test.ts`, which
walks this directory, so a feature task adds a file and nothing else.

The sibling half, `../submissions/`, pins the second moment, the I9 submission
sweep.

## Append-only

`pnpm check:golden-append-only` fails any change that modifies, deletes or renames
a file under `packages/core/golden/validation/` in the diff against the default
branch; adding a scenario is always allowed and is how the corpus grows. This file
is exempt, because the rule is written here and any amendment has to be written
here too.

**There is no supersession mechanism.** The runner globs every file and asserts
each, so an appended scenario cannot retire an existing one. A correction is an
amendment in place under a hash-pinned exception in
`scripts/check-golden-append-only.mjs`, recorded here, and that is a Code Owner
decision. None has been granted.

## What a scenario pins

The failed **codes and constraints, in order**, or the **canonical value** of an
accepted answer. Deliberately not the built-in message: a message is presentation
content an author may override per constraint (ADR-32) and the catalogue
localizes, so freezing English prose here would freeze the wrong contract. The
runner still asserts every refusal carries a non-empty one.

`validateAnswer` reports **every** failed constraint rather than the first, so the
order of the `errors` array is part of the contract: `minLength`, `maxLength`,
`pattern` for text, bounds before `integer` for a number, and `options` then
`exclusive` before the count bounds for a multi choice.

Both count bounds measure the **ordinary ticks alone**, so a selection holding the
standalone option beside others is weighed by those others: `exclusive` may be the
only refusal, or may be followed by a count bound, according to how many ordinary
options were ticked. The standalone option ticked on its own waives both bounds.

Presence is never pinned here. `validateAnswer` does not check `required`, which
is a flow concern (I9), and the submission half carries it.

## Scenario format

```json
{
  "description": "what this scenario pins down, in one sentence",
  "definition": { "type": "number", "questionId": "q_corpus_number", "label": { "en": "…" } },
  "value": 1.5,
  "expected": { "ok": false, "errors": [{ "code": "NOT_AN_INTEGER", "constraint": "integer" }] }
}
```

- `definition` - a whole `QuestionDefinition`, inline rather than a fixture
  reference, so a scenario is self-contained and a fixture edit can never change
  what a frozen scenario means. `required` and `constraints` may be omitted. The
  sibling half reaches the same end differently, carrying its own copies of the
  forms and questions it pins under `../forms/` and `../questions/`, because a
  `prepareSubmission` scenario needs a published form and an inline one would be
  unreadable.
- `value` - the **raw** value, handed over uncanonicalized, so NFC normalization
  and multi-choice deduplication stay part of the asserted surface.
- `today` - **optional**, and present only in a scenario whose definition carries a
  date bound relative to today (ADR-45). The runner passes it through as
  `validateAnswer`'s `ValidationContext.today`, so a scenario fixes the day it is
  judged on and can never be silently reinterpreted on the day the suite happens to
  run. A scenario that holds such a bound and omits `today` pins the
  `TODAY_NOT_SUPPLIED` refusal, which is the whole point of the field being optional
  rather than required.
- `expected` - either `{ "ok": true, "value": <canonical> }` or
  `{ "ok": false, "errors": [...] }`.

## Coverage

Every member of `ValidationErrorCode` has at least one scenario, which the runner
asserts rather than trusting this table.

| What it pins                                                        | Scenario                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Absence is refused, never rewritten into a retraction               | `empty-text-is-not-an-answer`, `empty-selection-is-not-an-answer`                                                                                                                                                                                                          |
| The encoding stage, one per question type                           | `text-`, `number-`, `date-`, `boolean-`, `single-choice-`, `multi-choice-encoding-refused`                                                                                                                                                                                 |
| The text constraints and their order                                | `text-below-min-length`, `text-above-max-length`, `text-pattern-mismatch`, `text-every-failed-constraint-reported`                                                                                                                                                         |
| The number bounds, inclusive, and whole numbers                     | `number-below-min`, `number-above-max`, `number-at-its-bounds-accepted`, `number-not-an-integer`                                                                                                                                                                           |
| A decimal scale, and the magnitudes where it cannot refuse          | the `number-decimal-places-` scenarios                                                                                                                                                                                                                                     |
| The date bounds as calendar order, inclusive, over a leap day       | `date-below-min`, `date-above-max`, `date-at-its-bounds-accepted`                                                                                                                                                                                                          |
| A date bound relative to today, on each side of where it lands      | `date-relative-max-the-day-before`, `date-relative-max-on-the-day`, `date-relative-max-the-day-after`, `date-relative-day-offset-window-refuses-past-its-end`                                                                                                              |
| A month or year offset clamping, and a leap day                     | `date-relative-month-offset-clamps-to-month-end`, `date-relative-month-offset-refuses-the-day-before-the-clamp`, `date-relative-year-offset-leap-day-accepted`, `date-relative-year-offset-leap-day-refused-the-day-before`                                                |
| A relative bound judged with no day supplied                        | `date-relative-bound-without-today`                                                                                                                                                                                                                                        |
| Consent takes agreement alone, and refuses a posted refusal         | `consent-accepts-true`, `consent-refuses-false`                                                                                                                                                                                                                            |
| The option set and the count bounds                                 | `single-choice-unknown-option`, `multi-choice-unknown-option`, `too-few-selected`, `too-many-selected`, `multi-choice-every-failed-constraint-reported`                                                                                                                    |
| What the ledger stores for an accepted answer                       | `text-is-nfc-normalized`, `text-is-never-trimmed`, `multi-choice-is-deduplicated`                                                                                                                                                                                          |
| The standalone option, and the bounds it waives alone               | `exclusive-option-alone-is-the-answer`, `exclusive-option-combined-is-refused`, `exclusive-option-alone-waives-min-selected`, `exclusive-option-alone-waives-max-selected`, `exclusive-option-alone-waives-a-negative-maximum`, `exclusive-option-duplicated-stands-alone` |
| The count bounds reading the ordinary ticks of a combined selection | `exclusive-option-combined-counts-ordinary-ticks`, `exclusive-option-combined-is-still-too-few`                                                                                                                                                                            |

## Adding a scenario

1. Write the definition and the value, and derive `expected` **from
   `docs/DOMAIN_SCHEMA.md` and the constraint's own rule** - not from running the
   kernel and pasting its output.
2. `pnpm exec vitest run --project @roonga/qcms-core validation-corpus` must pass.
   If it fails, reconcile your reading of the rule before touching anything: a
   genuine disagreement between the documented rule and the kernel is a defect in
   one of them, not a corpus edit.
