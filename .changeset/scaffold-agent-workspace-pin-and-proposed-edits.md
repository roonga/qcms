---
"create-qcms-app": patch
---

Scaffolded copies of the assistant carry the agent's two new rules and prompt v42: a
`question.create`, `question.saveDraft` or `question.newVersion` step is refused at propose
time unless it writes in the form's own workspace or the shared question library, in words
naming no workspace and whatever its target's state, and every edit tool result answers
`saved: false` so a card-less edit is spoken of as proposed until the browser has saved it.
