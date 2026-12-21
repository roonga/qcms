# Golden validation corpus - submissions

The regression net for `prepareSubmission`, the second enforcement moment and the
I9 sweep (ADR-18's phase-4 batch Note, task 123). Each scenario describes
_behaviour as data_: a published form, the answers the ledger holds, the live
roster, and the exact outcome the sweep must produce. The runner is
`packages/core/src/validation-corpus.test.ts`, which walks this directory, so a
feature task adds a file and nothing else.

The sibling half, `../answers/`, pins the first moment, `validateAnswer` at answer
save. It also carries the append-only rule, the no-supersession rule and the
"codes, not messages" rule, which hold here unchanged.

## What a scenario pins

For a refusal, the `SubmissionError` **codes and the ids each one names**, in the
order the sweep reports them: the visible pass in document then roster order,
then the comparison pass in list then roster order, then the repeat-count
refusals, then the unknown-question drift. For an `INVALID_ANSWER` entry the
nested validation codes travel as `codes`; a `COMPARISON_FAILED` entry names no
single question, so it travels as `comparisonId`, `leftQuestionId`,
`rightQuestionId` and, inside a group, `instanceId`.

For an acceptance, the **locked answers** in order, with `instanceId` present only
inside a repeating group. The `contentHash` is asserted to be a well-formed
digest rather than pinned to a value: it is taken over the locked answers **and
the flow state**, which the evaluator corpus already freezes, so pinning it here
would make this corpus fail for an additive `FlowState` field that changed no
behaviour.

**`FLOW_EVALUATION_FAILED` has no scenario and cannot have one.** It is
unreachable on a published snapshot: `compileDraft` refuses a form whose pins do
not resolve, so no publish-shaped form reaches it. The code exists because the
sweep stays total rather than throwing.

## Scenario format

```json
{
  "description": "what this scenario pins down, in one sentence",
  "form": "golden/validation/forms/insurance.json",
  "answers": [{ "questionId": "q_at_fault_accident", "value": true }],
  "expected": {
    "ok": false,
    "errors": [{ "code": "MISSING_REQUIRED", "questionId": "q_accident_count" }]
  }
}
```

- `form` - a path relative to `packages/core/`, published through the real
  `compileDraft` path, and **always under `golden/validation/forms/`** (Code Owner,
  2026-12-01). This half carries its own copies of the forms it pins, and
  `questions/` beside them is the only question store the runner builds, because
  **`packages/core/fixtures/` is not guarded**: a canonical fixture stays editable, so
  a scenario reading one could be reddened by an edit it may then never be amended to
  match. The copies are byte-identical to the canonical forms they were taken from on
  the day they were taken, and they are frozen from then on like every other file
  here. Two tests hold the rule: one that no `form` ref leaves the prefix, and one
  that runs every scenario against a tree whose `fixtures/` and `golden/evaluator/`
  copies have a rule flipped and their constraints stripped, which passes only
  because nothing reads them.
- `answers` - the ledger's latest answers. A key is a bare `questionId` outside
  every repeating group and `instanceId/questionId` inside one (ADR-42). Each key
  may appear once.
- `rosters` - **optional, and absent from every scenario whose form has no
  group.** The live roster, already derived, exactly as the API hands it over.
- `comparisons` on a form are checked only where the per-question pass accepted
  both sides, so a scenario that pins a skip pins an **acceptance**: the three
  skip scenarios differ from `comparison-fails-at-the-sweep` only in why one side
  was not available to compare.
- `expected` - either `{ "ok": true, "answers": [...] }` or
  `{ "ok": false, "errors": [...] }`.

## Coverage

| What it pins                                                    | Scenario                                                                            |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A hidden question's answer is neither validated nor locked (I6) | `hidden-answer-is-never-locked`                                                     |
| A required question a rule has just shown                       | `missing-required-shown-by-a-rule`                                                  |
| The sweep re-validates a present answer and lists its failures  | `invalid-answer-at-the-sweep`                                                       |
| Ledger drift: an answer the form does not pin                   | `unknown-question-is-ledger-drift`                                                  |
| An instance count outside the group's declared bounds           | `repeat-count-above-its-max`                                                        |
| Required means required in each live instance                   | `missing-required-names-its-instance`                                               |
| A locked answer inside a group carries its instance             | `locked-answer-carries-its-instance`                                                |
| The standalone option, combined and alone, at the second moment | `exclusive-option-combined-at-the-sweep`, `exclusive-option-alone-passes-the-sweep` |
| A comparison that holds, and one that fails at Submit (ADR-47)  | `comparison-holds-at-the-sweep`, `comparison-fails-at-the-sweep`                    |
| Skipped when one side is hidden, unanswered or invalid          | `comparison-skipped-when-one-side-is-hidden`, `...-unanswered`, `...-invalid`       |
| Per live instance inside a group, and never across instances    | `comparison-per-instance-names-its-instance`                                        |
| Text equality exact on case, and one across NFC spellings       | `comparison-text-equality-is-exact-on-case`, `...-holds-across-nfc-spellings`       |

## Layout

```
golden/validation/submissions/
  CORPUS.md    this file
  *.json       the golden scenario files - one scenario per file
golden/validation/forms/      this half's own FormDefinitions
golden/validation/questions/  the questions those forms pin
```

## Adding a scenario

1. Reuse a form under `../forms/` where one has the shape you need. If none has,
   add the form there and its questions under `../questions/` - as new files, never
   by editing one, and never by pointing a scenario outside the prefix.
2. Derive `expected` **from `docs/DOMAIN_SCHEMA.md` and the sweep's documented
   order**, not from running it and pasting.
3. `pnpm exec vitest run --project @roonga/qcms-core validation-corpus` must pass.
