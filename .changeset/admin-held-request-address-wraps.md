---
"create-qcms-app": patch
---

Wrap the account address a held approval request names, in the scaffolded admin's
workspace Settings, workspace Audit and Approval requests screens. An address has no
break opportunity of its own, so a long one pushed those screens past a 320px viewport
and broke WCAG 2.2 SC 1.4.10. The whole address stays on screen and the page no longer
scrolls sideways.

Generated from `apps/admin`, so this is the regenerated half of that fix rather than a
hand edit.
