---
"@roonga/qcms-a2ui-compiler": minor
"@roonga/qcms-core": minor
"@roonga/qcms-ui": minor
"create-qcms-app": minor
---

Comparisons between two answers (ADR-47, task 128).

A form may now carry `comparisons`: a list, beside `steps` and `rules`, of statements that
one answer must stand in a fixed relation to another - an end date on or after a start
date, a confirmed address equal to the first one. Each reads two questions of one type with
one of `equals`, `lt`, `lte`, `gt` or `gte`, and nothing else: no literal operand, no
combinator, no arithmetic. It has no effect on visibility, no rule can read it, and the
evaluator never sees it, so `FlowState` and `contentHash` are exactly what they were for
every form that declares none.

`compileDraft` refuses a comparison it could never judge, with one code each: a duplicate
`comparisonId`, a question the form does not pin, two sides of different types, a question
compared with itself, an operator the type does not admit, and a pair whose sides sit in
different repetition scopes. `prepareSubmission` is where a comparison is enforced, and the
only place: a side that is hidden, unanswered, blank or individually invalid leaves it
unjudged rather than failed, and a failure is one `COMPARISON_FAILED` naming the pair and,
inside a repeating group, the instance it failed in. Inside a group the check runs per live
instance and never across two.

The compiled document carries each check on the control of whichever side is **later in
document order**, in a QCMS-owned `comparisons` wrapper prop beside `messages`. That is
where the portal finds the author's message and the other side's label when the submit
sweep refuses the pair; nothing renders it before then. No version
constant moves: a form declaring no comparison compiles byte-identically, which the golden
corpus proves, and `golden/v6/comparisons.a2ui.json` is appended for one that does.

`@roonga/qcms-ui` admits the prop on the three control types a comparison can read, and
`comparisonFieldErrors` resolves a refused comparison against the rendered document: the
author's message first, and otherwise the sentence the app's own catalogue words for that
operator, naming the other question by the label the compiled check carries.

See `docs/DOMAIN_SCHEMA.md` §2.3 and §4.3, and `docs/a2ui-mapping.md`.
