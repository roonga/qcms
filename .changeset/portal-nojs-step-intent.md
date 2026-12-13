---
"@roonga/qcms-ui": patch
"create-qcms-app": patch
---

The scaffolded portal's no-JS step form can no longer submit from a button labelled Continue.

- The native form posts the label it rendered, and only a Submit press submits. A Continue that answers the last required question moves to the next step, whose button then reads Submit.
- A step post the API refuses returns to the step it was posted from, rather than to the first incomplete step.
- `nativeSubmit.hiddenFields` is now rendered with a plain URL action too, not only with a Server Action.
