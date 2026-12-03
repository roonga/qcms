---
"@roonga/qcms-ui": minor
---

Generalise the author-messages wrapper into one QCMS-props wrapper (task 123).

`withQcmsProps(vendored, schemas)` takes a named prop schema per QCMS-owned prop and
extends a frozen vendored props object: it validates each named prop at its own path and
hands the vendored schema the node without them, so an unknown prop is still refused by
the schema that never saw the wrapper. `qcmsPropOf` reads one back off a compiled node.

Four of the five phase-4 engine decisions need a wrapper prop and ADR-22 forbids adding
one upstream, which is what the single wrapper is for. `AuthorMessagesSchema` keeps its
own shape and becomes one caller of it; `withAuthorMessages` and `authorMessagesOf` are
unchanged for every existing caller.
