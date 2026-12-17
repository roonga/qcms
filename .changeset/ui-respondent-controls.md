---
"@roonga/qcms-ui": patch
---

Respondent controls: focus, required state, a long label and a typed comma.

- A checkbox or radio reached by Tab shows a focus ring on its drawn box, with and without scripting.
- The box sits on the first line of a long label instead of centring on the paragraph.
- A consent box says required through `aria-required` in the scripted render too, so the browser no longer reports it invalid on arrival. Required multi-choice and radio groups do the same once hydrated; the no-JS radio group keeps native `required`.
- A comma typed into a number field where the locale's decimal point is a full stop is refused with `RendererMessages.numberDecimalComma` instead of being read as a group separator; the separator the field displays itself still passes.
- The admin kit exports `TextArea`.
