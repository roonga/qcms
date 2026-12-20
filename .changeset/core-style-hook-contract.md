---
"@roonga/qcms-core": minor
---

Add the style template's hook contract (issue #1574, slice 1A).

- `STYLE_HOOKS` and `TEMPLATE_VERSION`: the 115 typed `--qcms-*` hooks of template version 1, each with its range, sections and default.
- `validateStyleValue`, `checkStyleDeclarations` and `checkStyleData`: literal values only, the decision 32 limits, and `STYLE_CONTRAST_PAIRS` measured beside the unchanged `CONTRAST_PAIRS`.
- `servableStyleData` and `servableStyleEntry`: stored data re-checked against the current registry before it is measured, served or exported.
- `generateStyleCss` for the portal and the preview, declaring only `--qcms-*`, and `matchesStyleOutputGrammar`.
- `exportStyleTemplate` and `blankStyleTemplate`, deterministic and round-tripping.
- `renderStyleHookReference` for the generated docs page.

No stored appearance changes: `Appearance` and `checkPalettes` are untouched.
