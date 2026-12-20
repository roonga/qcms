---
"create-qcms-app": patch
---

The scaffolded Assistant page starts a draft from the newest version when it opens on a form
with none, after mount and never on the GET. A draft published from the page while it stays
open is followed by a new one only when a change is asked for, started by that edit's own save.
The scaffolded API's draft save takes `ifNoDraft`, which keeps an open draft and writes nothing,
and the scaffolded Publish wizard starts from the newest version when the draft matches it.
