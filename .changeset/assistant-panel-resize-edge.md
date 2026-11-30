---
"create-qcms-app": patch
---

Make the assistant panel's width draggable, and hold it inside the space the content leaves.

- The resize edge takes a pointer drag (mouse, touch and pen), with its grip shown on hover and focus and `col-resize` under the cursor; a drag selects no text and commits one width per frame.
- Keyboard: arrow keys step 16px, Home and End reach the clamp's ends, Enter and a double-click return the panel to 400px.
- One `role="separator"` component serves the dock and the builder's assistant pane, named Resize assistant panel in both.
- The clamp now counts the space beside the panel: the dock leaves the content column its `bp-compact` minimum and the builder pane leaves the preview 480px, measured on load, on a window resize and on a rail change (issue #1444).
- The Help menu keeps Narrow, Default and Wide as presets, and offers a width this window has no room for as a disabled row that says why.
- Below the sidebar breakpoint the panel is a sheet or a tab, and no edge is drawn.
