---
"@roonga/qcms-a2ui-compiler": minor
"@roonga/qcms-core": minor
---

Take the phase-4 engine batch's one set of version moves and open the generation and the
corpus the batch fills (task 123, ADR-18's batch Note).

`SNAPSHOT_SCHEMA_VERSION` moves to 3 and `COMPILER_VERSION` to 0.4.0, once, for five
decisions that would otherwise take five sets of moves each. The snapshot stamp is a
**constant only**: the fields the batch adds are optional and absent rather than
defaulted, so nothing persists or dispatches on the number, no migration is written and a
published snapshot serves unchanged. `A2UI_SPEC_VERSION` and `SEMANTICS_VERSION` do not
move: every new compiled prop travels in a QCMS-owned wrapper prop, so no vendored schema
moves, and nothing in the batch reaches `FlowState`.

`packages/a2ui-compiler/golden/v5/` opens with the eleven `v4` forms carried across as
byte-identical documents apart from the stamp, asserted over all eleven rather than
eyeballed, and `v4` joins the retained generations. The feature tasks that follow append
one corpus form each and touch no version constant and no committed golden.

`packages/core/golden/validation/` is created in two guarded halves, `answers/` for
`validateAnswer` outcomes and `submissions/` for the I9 sweep, with one scenario per
existing validation code and a runner that walks each half. Both halves join
`GUARDED_PREFIXES`, so the corpus is append-only by CI from the day it exists.
