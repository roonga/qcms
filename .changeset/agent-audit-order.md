---
"@roonga/qcms-db": minor
---

Order the workspace assistant audit by insertion once the confirmed time ties.

`listAgentActions` read newest first by `confirmed_at`, then by the random `id` beside it. A
pinned or frozen clock gives every row of a run one time, so which rows reached the first
page of the Assistant tab changed from run to run.

Migration 0017 adds `control.agent_actions.seq`, a `bigint GENERATED ALWAYS AS IDENTITY`, and
the read's tiebreak is that column, descending. Identity rather than a default over a named
sequence: an identity column's sequence is internal and its `nextval` is not privilege
checked, so every `qcms_app_<env>` role keeps `INSERT` on the table and nothing more. The
migration repeats the baseline's `GRANT USAGE ON ALL SEQUENCES IN SCHEMA "control" TO
"qcms_app_control"`, which ran before this sequence existed, so `qcms db regrant` still
reports no change on a correct database.

`seq` is not part of the API's audit row, and no other read changed.
