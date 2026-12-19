---
"create-qcms-app": patch
---

Mirror the backend batch into the scaffolded API.

- The admin route policy names a route's further audit kinds in `alsoAudit`, each with its table.
- The challenge check reads its provider list from `@roonga/qcms-db`.
- The assistant's propose tool lists a step's references once, as `references: [{ argument, fromStep, field }]`, rather than as a union in every argument; only an argument some kind's result can supply loses `required`, and a held library question is described as proposed (system prompt version 48).
