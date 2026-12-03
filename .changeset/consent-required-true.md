---
"@roonga/qcms-core": minor
"@roonga/qcms-a2ui-compiler": minor
"@roonga/qcms-ui": minor
"create-qcms-app": patch
---

Add consent: a yes-or-no question the respondent has to agree to, not just answer (ADR-36).

`BooleanQuestion.constraints.requiredTrue` is the switch, absent rather than defaulted, so
no existing definition gains the object and nothing dispatches on its presence. It needs
`required: true` beside it, because presence stays `required`'s job: an unticked box is
absence, not a false answer. A posted `false` is refused as `MUST_BE_TRUE`, so the ledger
holds `true` or a retraction and never a recorded refusal, and a consent question refuses a
`noLabel`, because the respondent sees one checkbox and there is no No answer to label.

Publish refuses a consent question with no `yesLabel` (`CONSENT_LABEL_MISSING`) or in a
table column (`CONSENT_COLUMN_NOT_ALLOWED`: a cell has no room for a notice or an
agreement), and warns on a rule whose condition tests one for `false`
(`CONSENT_CONDITION_NEVER_MATCHES`), which can never match. On a consent question
`requiredTrue` replaces `required` as the authorable message key, because a respondent
cannot tell an unticked box from a posted `false` and must read one sentence for the one
state they can see.

The compiler emits a QCMS-owned `Consent` node rather than the `boolean` type's usual
`RadioGroup`: the question's `label` names the group, its `help` describes it, and
`yesLabel` labels the one checkbox. It is QCMS-owned because the vendored `Checkbox` carries
a label and no description, and a vendored `CheckboxGroup` would be indistinguishable from a
`multiChoice` (ADR-22). Only a `boolean` carrying `requiredTrue` reaches it, so the
append-only corpus gains a form rather than a generation and `COMPILER_VERSION` does not
move.

The renderer never pre-ticks the box, ticking commits `true` and unticking posts a
retraction, and the no-JS render carries the constraint in ARIA rather than the native
`required` attribute: a browser that refused the submit would leave a respondent who has
agreed and then unticked unable to post the retraction.
