---
"@roonga/qcms-a2ui-compiler": minor
---

Stop opening a form with its own title, so the respondent page has an `h1` to spend
(Code Owner, issue #1571).

The first step carried the form name as an `h1` above the step's own `h2`, repeating what
the page header now says. `step-resolver.ts` no longer emits it, so every step of every
form is a `h2` and the compiled document carries no `h1` at all.

This changes existing compiled output, so under the append-only golden policy (ADR-18) it
is a new generation: `COMPILER_VERSION` bumps `0.4.0 -> 0.5.0`, the corpus runner targets
the new `golden/v6/`, and `v1/` to `v5/` are retained untouched, each still asserted
spec-valid and each still asserted to carry the form-title `h1` that made `v6` a
generation. Every `v6` form is asserted equal to its `v5` document with that one heading
node removed and nothing else moved. No stored snapshot changes: a published version is
served from its own bytes and is never recompiled.

See `packages/a2ui-compiler/golden/README.md` and `docs/a2ui-mapping.md`.
