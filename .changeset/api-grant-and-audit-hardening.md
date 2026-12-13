---
"create-qcms-app": patch
---

Scaffolded apps carry three authorization fixes in the admin API.

The grant check read a matched route's template to decide whether the router serves a path,
treating any template ending in `*` as middleware. Hono registers `use` with method `ALL`,
so the check now reads the method: a real admin route registered at a wildcard path is a
route, and with no policy row it is refused rather than served unchecked (issue #1062).

Form creation resolved its workspace outside the transaction, so a form inserted after the
archive handler's blocker read could leave an archived workspace owning a form. The create
now takes the workspace row `FOR SHARE` in its own transaction, as the move paths do
(issue #1381).

Every mutating admin route now declares the kind of audit row it writes, or is named as
writing none, so a route that audits cannot be left out of the policy table's `audit`
column (issue #1439).
