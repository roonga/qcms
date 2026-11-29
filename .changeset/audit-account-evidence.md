---
"@roonga/qcms-db": minor
"create-qcms-app": patch
---

`workspaceAccountEvidence` reports which of a set of accounts a workspace holds now, has seen act in its audit, or has granted something to, so a caller names an account only where the workspace vouches for it. Typed values in access audit detail (group names) are written JSON-quoted.
