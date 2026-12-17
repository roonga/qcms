---
"create-qcms-app": patch
---

Scaffolded portal and API: the respondent session cookie is kept per environment and form, so
starting a second form, or a `test` link session, no longer displaces a session already in
progress (issue #1081). The anonymous entry page offers "Continue where you left off" ahead of
"Start again" when the browser holds an open session on that form, and reopening a secure link
returns this browser to the session that link started, while it is still open. A link alone
never resumes anything: without that session's own cookie, a used one-time link is still
refused as already used and a reusable link starts a new session.
