---
"@roonga/qcms-db": minor
---

Order the workspace assistant audit by insertion once the confirmed time ties.

`listAgentActions` read newest first by `confirmed_at`, then by the random `id` beside it. A
pinned or frozen clock gives every row of a run one time, so the page the Assistant tab
reads came back in a different order each time, and which rows reached the first 50 depended
on how many other rows shared that instant.

Migration 0017 adds `control.agent_actions.seq`, a `bigint GENERATED ALWAYS AS IDENTITY`, and
the read's tiebreak is that column, descending. An identity column's sequence is internal and
its `nextval` is not privilege checked, so every `qcms_app_<env>` role keeps `INSERT` and
nothing more; a default over a named sequence would have owed each of them `USAGE` on it.
`seq` is not part of the API's audit row, and no other read changed.
