---
"create-qcms-app": patch
---

The scaffolded admin's agent builder preview carries the toolbar from the design canvas: one row of
equal-height controls, Device and Zoom as compact menu buttons around the width-by-height readout
and Rotate, polarity and high contrast as one segmented control, and Appearance, Inspect and Reset
answers with the admin's own icons. The preview renders the form's own Back and Continue or Submit
and you step through it there, so the toolbar adds Previous step and Next step buttons around its "Step N of M" readout, which jump between steps without validating; Continue and Submit are held back by
the same required and format checks the portal makes, with its error summary; Submit in the
preview stores nothing.
