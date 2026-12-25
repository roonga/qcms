---
"create-qcms-app": patch
---

A newly scaffolded API app installs `better-auth` 1.7.16 and `hono` ^4.13.26, past the
better-auth phone-number advisory (GHSA-q747-mqgr-4gh7) and the hono AWS Lambda `Host`
advisory (GHSA-fchq-xxfc-3c5m). The better-auth source citations in the scaffolded API
and admin comments point at 1.7.16's lines.
