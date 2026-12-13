---
"@roonga/qcms-db": patch
---

Reserve `healthz` as an environment name. The portal now serves `GET /healthz` (issue
#876), and `RESERVED_ENVIRONMENT_NAMES` has to cover every portal root segment or an
environment could be created whose address shape collides with a route (ADR-40, Q42).
`scripts/reserved-environment-names.test.ts` derives the set from `apps/portal/app` and is
what caught it.
