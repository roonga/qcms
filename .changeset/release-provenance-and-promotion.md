---
"@roonga/qcms-db": minor
"create-qcms-app": minor
---

Releases record only a true promotion, read rollback from history, and name who released.

- A release or batch confirmation that names `fromEnvironment` is refused with
  `SOURCE_NOT_SERVING` unless that environment is serving the exact version now.
- `rollback` is true only when the version was live in that environment before, so publishing
  an older version that was never live there is not a rollback (ADR-40).
- The release history carries `releasedByEmail` and `approvedByEmail`, null where no account
  exists; the batch review lists `promotableFrom` per destination.
- The workflow check refuses only an environment no version could ever reach, so an any-of
  prerequisite with one reachable branch is accepted.
- The forms list and form detail carry `releasedVersion`.
- `listFormReleases` computes `rollback` from the served history rather than version order.
