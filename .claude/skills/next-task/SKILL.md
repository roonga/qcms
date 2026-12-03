---
name: next-task
description: Select the next executable numbered QCMS task and run the task skill. Supports independent parallel executors while serializing review and merge.
---

Select numbered work from `docs/features/README.md` and run the `task` skill.

1. Stop if the shared checkout is dirty. Run `node scripts/prune-worktrees.mjs` to see orphan worktree directories, and `--apply` to remove them.
2. Inspect live `feat/*` branches before selecting fresh work:
   - resume an interrupted claim before starting new work;
   - for an open PR, read all comments and the latest `AGENT-REVIEW` verdict: current-head changes requested are the work order, a current-head approval goes to the task skill's land checks, and a stale verdict needs a fresh review;
   - do not resume `HANDOFF: AWAITING-HUMAN` until the named human action has happened.
3. Otherwise choose the lowest eligible `todo` task whose dependencies are done and that has no live claim, honoring the ledger's ordering-exception table. The table is the only ordering source.
4. A human-gated or decision-blocked task is parked with `HANDOFF.md`. It does not authorize bypassing the gate or reordering a dependent task.
5. With a count argument, select only pairwise-independent tasks: no dependency path, overlapping file seam, or stage-boundary crossing. Claim all branches before spawning executors. Walkthroughs, reviews and merges stay serialized.
6. End with one line: `NEXT-TASK: LANDED <NNN>`, `NEXT-TASK: RESUMED <NNN>`, `NEXT-TASK: AWAITING-HUMAN <reason>`, `NEXT-TASK: BLOCKED <reason>`, or `NEXT-TASK: NOTHING`.

Never stash or discard another session's work, invent ordering, or run concurrent merges.
