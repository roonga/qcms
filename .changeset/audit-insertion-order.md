---
"@roonga/qcms-db": minor
---

Order the access audit, the site audit and a form's assistant timeline by insertion when their times tie.

- Migration 0020 adds `seq`, a `bigint GENERATED ALWAYS AS IDENTITY`, to `control.access_audit` and `control.site_audit`, as 0018 did for `control.agent_actions`.
- `listAccessAudit` and `listSiteAudit` break a tied `occurred_at` on `seq` rather than the random `id`.
- `listFormAgentActions` breaks a tied `confirmed_at` on `seq` rather than the random `proposal_id`, so its newest rows are the newest inserted.
