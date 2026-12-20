---
"create-qcms-app": patch
---

The scaffolded Assistant page starts a draft from the newest version when it opens on a form
with none, after mount and never on the GET. A draft published from the page while it stays
open is followed by a new one only when a change is asked for, started by that edit's own save.
The scaffolded API's draft save takes `ifNoDraft`, which only inserts: an open draft, or one
committed while the start runs, is kept and nothing is written,
and the scaffolded Publish wizard starts from the newest version when the draft matches it.
