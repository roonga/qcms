---
"@roonga/qcms-db": minor
"create-qcms-app": minor
---

Add the query behind the sessions an account ends on itself, and record the
self-service case on the site audit's `account` kind.

`revokeOtherAccountSessions(exec, userId, keepSessionId)` deletes every session
the account holds except the one named, and answers how many went.

The scaffolding templates carry the My account screen that drives the
self-service acts, the claim screen's purpose-specific copy, and the QCMS
recovery-code generator.
