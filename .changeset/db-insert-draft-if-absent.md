---
"@roonga/qcms-db": minor
---

Add `insertDraftIfAbsent`, which opens a form's draft only where none is open. A draft
committed first is kept unchanged and returned, so a draft start can never overwrite one.
