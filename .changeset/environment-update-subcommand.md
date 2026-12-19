---
"@roonga/qcms-db": minor
---

Add `qcms-db-environment update <name>`, which changes an existing environment's per-environment settings.

- It takes the settings flags `create` takes, parsed the same way, at least one of them, and runs under the migration credential only.
- Each changed value writes one SEC-15 `setting` row to every active workspace's access audit, with actor `system`; an unchanged value writes none.
- `updateEnvironment` is exported beside `createEnvironment`.
