---
"@roonga/qcms-ui": patch
---

Draw outlines, marks and link text in the focus-ring colour, and give a dialog
description the bottom margin it was always meant to have (issue #1571).

A checkbox edge, a radio mark, a focused date field, today in a calendar, a hovered
select trigger, a chosen option or menu row, a breadcrumb link and every focus ring were
drawn in `--color-primary`, which the kernel no longer measures against the page or a
card: a dark accent an author declares now stays dark, so an edge or a mark drawn in it
can fall under 3:1 on a light page. They are drawn in `--color-focus-ring`, which is
still measured and is the token already used for the same job elsewhere. Fills are
untouched: a button and a ticked checkbox keep the brand colour.

The vendored sources are upstream's byte for byte, so the colour is replaced from outside
them, in `theme-components.css`, by what the control is rather than by the utility class
it carries. One rule is the exception, for text the renderer is asked to draw in the
brand colour, which has no role, state or shape to name.

A dialog description is rendered in a `span`, so the `mb-4` it carries never applied and
the body sat against the buttons below it. The same sheet gives it a block box.

The renderer's heading demotion follows the compiler's new generation: a `v6` document
opens at `h2`, so an embedded step demotes to `h3` where a `v5` document demoted to `h2`.
