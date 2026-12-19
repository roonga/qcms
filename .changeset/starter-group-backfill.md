---
"@roonga/qcms-db": minor
---

Issue #1207: `qcms-db-starter-groups` backfills the four starter groups into an existing
workspace.

- `backfillStarterGroups` gives every active workspace the Authors, Publishers, Response
  viewers and Response erasers groups of `docs/WORKSPACE_ACCESS.md` section 4, over the
  environments the site has when it runs.
- It adds nobody: a backfilled group is empty until an administrator grants somebody a place
  in it.
- It skips a group whose name, or whose role and environment set, that workspace already
  holds, so a repeated run creates nothing twice, and it leaves an archived workspace alone.
- Each group it creates writes one `group` row in that workspace's audit with actor `system`.
