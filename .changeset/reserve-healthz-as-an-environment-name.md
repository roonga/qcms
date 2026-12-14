---
"@roonga/qcms-db": patch
---

Reserve `healthz` as an environment name. The portal now serves `GET /healthz` (issue
#876), and `RESERVED_ENVIRONMENT_NAMES` has to cover every portal root segment or an
environment could be created whose address shape collides with a route (ADR-40, Q42).
`scripts/reserved-environment-names.test.ts` derives the set from `apps/portal/app` and is
what caught it.

The refusal applies when an environment is created, so a deployment that already lists
`healthz` in `QCMS_PORTAL_ENVIRONMENTS` keeps it. There the portal resolves the listed
environment before the route tree, so a probe of `/healthz` is rewritten to that
environment's `/` and renders the landing page. It still answers 200 and the environment
goes on working; the probe just measures a rendered page rather than the health route.
Rename the environment to get the route back.
