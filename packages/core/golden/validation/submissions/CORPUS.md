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
then the repeat-count refusals, then the unknown-question drift. For an
`INVALID_ANSWER` entry the nested validation codes travel as `codes`.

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
  "form": "fixtures/forms/valid/insurance.json",
  "answers": [{ "questionId": "q_at_fault_accident", "value": true }],
  "expected": { "ok": false, "errors": [{ "code": "MISSING_REQUIRED", "questionId": "q_accident_count" }] }
}
```

- `form` - a path relative to `packages/core/`, published through the real
  `compileDraft` path. Either a canonical fixture (`fixtures/forms/valid/...`) or
  a frozen form of the evaluator corpus (`golden/evaluator/forms/...`), which is
  reused rather than forked: both corpora are append-only, so neither can change
  under the other. The question store is `fixtures/questions/valid/` plus
  `golden/evaluator/questions/`.
- `answers` - the ledger's latest answers. A key is a bare `questionId` outside
  every repeating group and `instanceId/questionId` inside one (ADR-42). Each key
  may appear once.
- `rosters` - **optional, and absent from every scenario whose form has no
  group.** The live roster, already derived, exactly as the API hands it over.
- `expected` - either `{ "ok": true, "answers": [...] }` or
  `{ "ok": false, "errors": [...] }`.

## Coverage

| What it pins                                                    | Scenario                                |
| --------------------------------------------------------------- | --------------------------------------- |
| A hidden question's answer is neither validated nor locked (I6) | `hidden-answer-is-never-locked`         |
| A required question a rule has just shown                       | `missing-required-shown-by-a-rule`      |
| The sweep re-validates a present answer and lists its failures  | `invalid-answer-at-the-sweep`           |
| Ledger drift: an answer the form does not pin                   | `unknown-question-is-ledger-drift`      |
| An instance count outside the group's declared bounds           | `repeat-count-above-its-max`            |
| Required means required in each live instance                   | `missing-required-names-its-instance`   |
| A locked answer inside a group carries its instance              | `locked-answer-carries-its-instance`    |

## Adding a scenario

1. Reuse a frozen form where one has the shape you need; add a new corpus form to
   the evaluator corpus only if none has.
2. Derive `expected` **from `docs/DOMAIN_SCHEMA.md` and the sweep's documented
   order**, not from running it and pasting.
3. `pnpm exec vitest run --project @roonga/qcms-core validation-corpus` must pass.
