---
"@roonga/qcms-ui": patch
"create-qcms-app": patch
---

Paint the text field, text area and number field focus ring in the focus-ring colour,
and show one form name on every version's first step (issue #1571).

- The vendored text field, text area and number field hide the outline and draw focus as a
  ring in `--color-primary`, which the kernel no longer measures against the page or a card.
  `theme-components.css` sets the ring's own colour to `--color-focus-ring` on those three
  controls, so a light brand colour no longer leaves a ring under 3:1. An invalid control
  keeps its danger ring.
- The step response names the compiler version the pinned version was compiled under. A
  version compiled before generation `v6` still opens its first step with the form title as
  an `h1`; the portal leaves that heading out when it draws the step, so the header's form
  name is the page's one `h1` on every version. The stored document is unchanged.
- The step rail's current-step marker draws its edge in `--color-focus-ring`.
- The completion page's cookie stays under the browser's size limit: a form title too long
  to fit is dropped and the page shows its own heading, and the earlier form's copy is still
  replaced or cleared.
