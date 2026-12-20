---
"create-qcms-app": patch
---

The scaffolded assistant builder stays on screen for a form with no open draft: it shows
the newest version, can publish it from the conversation, and starts a draft on its own
`form.startDraft` card before any edit. The scaffolded API refuses an agent edit or apply
while no draft is open.
