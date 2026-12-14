---
"create-qcms-app": patch
"@roonga/qcms-db": patch
---

`lockWorkspacesForShare` locks the named workspaces `FOR SHARE` in id order, so an act that
holds two of them takes them in the same order `lockSharedAndWorkspace` does.

Scaffolded apps carry three authorization fixes in the admin API.

The grant check decided whether the router serves an admin path by reading the matched
route's template alone, treating anything ending in `*` as middleware. A match now counts as
middleware only where an `ALL` method and a wildcard template agree, which is the pair Hono
gives the admin group's own middleware: a route at a wildcard path, a handler registered
with `all` or `on("ALL", ...)`, a sub-app mounted with `route()` and a terminal `use` are
all served paths, and with no policy row each is refused rather than served unchecked
(issue #1062).

Creating a form or a question resolved its workspace outside the transaction, so an object
inserted after the archive handler's blocker read could leave an archived workspace owning
it. Both creates now take the workspace row `FOR SHARE` in their own transaction, as the
move paths do. Five more writes that read the archive state without the lock take it the same
way: the theme logo upload, the workspace settings write and a workspace approval inside the
transaction each already had, and creating or updating a theme in a transaction each now has.
Approving a held form move takes the source and the destination in the id order the shared
marking locks workspaces in, so the two cannot deadlock (issue #1381).

Every mutating admin route now declares the kind of audit row it writes, or is named in the
test's reviewed list of routes that write none, so a route that audits cannot be left out of
the policy table's `audit` column (issue #1439).
