---
"@roonga/qcms-ui": minor
"create-qcms-app": patch
---

Message catalogs become swappable and count in ICU plurals.

- `@roonga/qcms-ui/messages` exports `createTranslator`, `formatMessage`, `isMessageTemplate` and the `Catalog` type, over `intl-messageformat`.
- Renderer messages are ICU MessageFormat templates; the English output is unchanged.
- The scaffolded admin and portal take `t` from `lib/i18n`, with the English catalog in `lib/i18n/en.ts`; `tPlural` is gone and counted messages carry their plural forms.
- The scaffolded emails read from one catalog that names its own language.
- The respondent page marks the form's own text with the form's language and direction.
