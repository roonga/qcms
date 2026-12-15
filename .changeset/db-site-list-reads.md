---
"@roonga/qcms-db": minor
"create-qcms-app": patch
---

Add the batched reads the Site configuration lists need, so each screen costs one query per
page rather than one per row (issues #1384, #1369, #1373).

`listSiteAudit` now narrows on `actor` and `workspaceId`, and `listSiteAuditActors` names the
accounts the whole audit holds, most recently active first, so the Person filter can be
widened again from a narrowed page. `listWorkspaceAdministratorsFor` reads the Workspace
administrators of many workspaces at once, each marked with whether the account still counts
as one: a disabled or unclaimed administrator administers nothing. `listWorkspacesForAccounts`
reads the workspaces many accounts belong to, by membership or by a group they hold.
`newestSignInLinkSending` reads when one account's newest sign-in link went out and how it
went, and `newestSignInLinkPurposes` reads the purpose of the newest link for many accounts in
one query, which is how a suspended hold names the act it answers to without a column of its
own. `suspensionPerformersFor` reads who performed the open suspension of many accounts at
once, for a reader asking the question of a whole group of holders.

`AccessGroupHolderRow` now carries `suspendedBy`, the account that performed the reset or
reactivation. A reader needs it, with the administrators still standing, to tell a refused
re-confirmation from an offered one before the route answers.

The scaffolded admin and API carry the same list fields, columns and filters, so a new app
starts with the Site configuration screens the repository ships.
