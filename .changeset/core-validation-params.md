---
"@roonga/qcms-core": minor
---

A refused answer carries the parameters its wording needs.

- `ValidationError` gains optional `params`: `limit` for a length, count, decimal-place or number bound, `day` for a resolved date bound, `optionId` for the standalone option a selection combined. `ValidationParams` is exported.
- `message` is unchanged and stays English, for logs and API clients; an app words the refusal from `code` and `params`.
