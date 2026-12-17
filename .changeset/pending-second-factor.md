---
"@roonga/qcms-db": minor
"create-qcms-app": patch
---

Replacing an admin account's second factor no longer has a window in which nothing works. The
replacement authenticator's secret waits in a new nullable `pendingSecret` column beside the
live one for fifteen minutes, and the account's existing authenticator and recovery codes keep
working until a code from the replacement verifies; only then does the secret swap in, in one
conditional write that also spends the proving code. An abandoned, expired or mistyped
replacement changes no column at all, and the verify allows ten tries per account for the life
of one hold.

Migration `0019_pending_second_factor` adds the nullable `pendingSecret` and
`pendingSecretAt` columns to `control."twoFactor"`. Both default to null and nothing is
dropped, so a process running the previous code keeps working against the new shape.
