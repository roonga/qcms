---
"@roonga/qcms-db": minor
"create-qcms-app": minor
---

Add the two queries behind the acts an account makes on its own credentials, and
record the self-service case on the site audit's `account` kind.

`revokeOtherAccountSessions(exec, userId, keepSessionId)` deletes every session
the account holds except the one named, and answers how many went.
`unverifyAdminTwoFactor(exec, userId)` marks the enrolled factor unverified and
deliberately leaves `user.twoFactorEnabled` set, so replacing a second factor
never leaves the account password-only, not even for an instant. It clears the
replay step and the lockout state with it: both belong to the secret about to be
replaced, and a step the old factor spent would refuse the new factor's first
codes.

The scaffolding templates carry the My account screen that drives both, the
claim screen's purpose-specific copy, and the QCMS recovery-code generator.
