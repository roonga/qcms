---
"create-qcms-app": patch
---

Mirror the workspace appearance lock into the scaffolded assistant's read context.

A scaffolded builder turn carries `appearanceLocked` in its screen facts and in
`read_form`, and the prompt tells the assistant to name the lock and attempt no
appearance edit while it holds.
