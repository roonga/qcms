---
"@roonga/qcms-core": minor
---

`evaluateRules` dispatches on a snapshot's `semanticsVersion`, and `SUPPORTED_SEMANTICS_VERSIONS` lists the versions it implements.

- Version 1 is the only one, so every snapshot evaluates exactly as before and no golden file changes.
- A stamp outside the list is still `UNSUPPORTED_SEMANTICS_VERSION`.
