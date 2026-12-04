---
"@roonga/qcms-core": minor
"create-qcms-app": patch
---

Read a theme from a website by what each colour does rather than by how often it appears, so a header, navigation or button colour outranks body text and links, and offer the runners-up as swatches the author can choose between and adjust. A font the registry lacks now maps to the nearest face it carries instead of falling to System, and the drawer says which font the site asked for. A screenshot pasted, dropped or chosen in the drawer gives up its colours in the browser, with nothing uploaded or stored.

`matchFaces` is new and `DerivationReport.face` now carries that whole match: the name the stack asked for, the face picked, the runners-up and how it was reached, in place of `{ requested, mapped }`.
