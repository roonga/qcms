---
"@roonga/qcms-ui": patch
---

Draw outlines, marks and link text in the focus-ring colour, and give a dialog
description the bottom margin it was always meant to have (issue #1571).

A checkbox outline, a radio mark, a selected chip's edge and a link's text were drawn in
`--color-primary`, which is no longer measured against the page or a card: a dark accent
an author declares now stays dark, so an edge drawn in it could disappear. They are drawn
in `--color-focus-ring`, which is still measured and is the token already used for the
same job elsewhere. The shipped themes' own dark values are unchanged.

A dialog description is rendered in a `span`, so the `mb-4` it carried never applied and
the body sat against the buttons below it. The class list now makes it a block.

The renderer's heading demotion follows the compiler's new generation: a `v6` document
opens at `h2`, so an embedded step demotes to `h3` where a `v5` document demoted to `h2`.
