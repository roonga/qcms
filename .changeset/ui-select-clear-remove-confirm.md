---
"@roonga/qcms-ui": minor
---

- `A2UIStepRenderer` takes a `messages` prop for the renderer's own chrome, with
  `DEFAULT_RENDERER_MESSAGES` as the English default.
- An answered optional single-choice `Select` shows a Clear button that reports the
  answer as absent; the placeholder comes from `messages` in both renderings.
- Removing a repeat instance that holds answers asks first: an `alertdialog` with
  scripting, a `confirmRemove` or `cancelRemove` `__qop` pair without it.
- A required table column marks its header with an `aria-hidden` asterisk.
