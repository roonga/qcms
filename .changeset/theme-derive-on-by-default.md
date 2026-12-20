---
"create-qcms-app": minor
---

Turn the theme derive on by default (SEC-18 S1, Code Owner ruling of 2026-12-19).

**Behaviour change on upgrade.** `QCMS_FLAG_THEME_DERIVE` unset or empty now mounts
`POST /admin/workspaces/{id}/themes/derive` and offers the appearance editor's "From your
website" address row. Before, unset meant off. A deployment that relied on leaving the flag unset
gains one kind of outbound request it did not make before: the fetch of an https address an
author typed, to start a theme from it.

- To keep the old behaviour, set `QCMS_FLAG_THEME_DERIVE=off` on the API and on the admin.
- `on` and `off` remain the only values the API accepts; any other value still refuses boot.
- Nothing else in SEC-18 moves: https only, every DNS record public and the connection pinned to
  the checked address, one same-site redirect, the byte, time and pixel caps, the per-user and
  per-workspace rate limits, the audit row per fetch, and what is stored.
  `QCMS_THEME_DERIVE_ALLOWED_HOSTS` and `QCMS_THEME_DERIVE_PROXY` still only narrow.
- With the flag off the appearance editor offers the screenshot way in alone, under its own
  heading.
