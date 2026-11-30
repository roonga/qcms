---
"@roonga/qcms-db": minor
"create-qcms-app": patch
---

Add the `workspace` kind to `control.site_audit` (migration 0017), so creating a workspace
writes one site audit row in the create's own transaction, with the name it was given quoted
in `detail` (issue #1426). The workspace's own audit row is unchanged, so the act is not
mirrored twice.
