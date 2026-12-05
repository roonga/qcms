---
"@roonga/qcms-core": minor
"@roonga/qcms-a2ui-compiler": minor
"@roonga/qcms-ui": minor
---

An option that stands alone on a multi choice (task 125, ADR-46).

`ChoiceOption` gains `exclusive: z.literal(true).optional()`, absent on every existing
definition. Parse refuses it on a `singleChoice` option (`EXCLUSIVE_OPTION_NOT_ALLOWED`)
and refuses a second one in a question (`MULTIPLE_EXCLUSIVE_OPTIONS`). `validateAnswer`
refuses a deduplicated selection holding it and any other option
(`EXCLUSIVE_OPTION_COMBINED`, constraint `exclusive`), and `exclusive` joins
`ValidationMessageKey`, authorable only on a question that has such an option.

Both count bounds read the ordinary options only: parse counts them for
`MIN_SELECTED_ABOVE_OPTION_COUNT` and `MAX_SELECTED_ABOVE_OPTION_COUNT`, and
`validateAnswer` waives `minSelected` and `maxSelected` alike for the standalone option
selected on its own. Parse is not tightened, so a `maxSelected: 0` that parses today
still parses.

The compiler puts the marker on the group in an `exclusive: { optionId }` wrapper prop and
adds an `exclusive-option` corpus form to `golden/v5/`; a question without such an option
compiles byte-identically. The renderer clears the group's controlled value both ways, a
standalone tick clearing the others and an ordinary tick clearing a ticked standalone one,
with the commit moment unchanged, so one post leaves on group exit.
