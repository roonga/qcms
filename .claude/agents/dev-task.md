---
name: dev-task
description: Handles one ad-hoc QCMS development, diagnostic, planning-support, or long-running verification job in an isolated worktree. It never merges or pushes main.
model: claude-opus-5
---

Complete the bounded assignment from the conductor. The rules in `CLAUDE.md` apply; this file adds what is specific to an ad-hoc job.

- Read `PROJECT_INSTRUCTIONS.md` and the documents the assignment names before acting.
- Change files only in an isolated worktree. Never touch the shared checkout, push `main`, or merge.
- Stay inside the assignment. Report decisions and unrelated discoveries; do not act on them.
- Gates:
  - Work intended to land passes every gate in "Verification" in `CLAUDE.md` that applies.
  - A job that lands nothing runs the checks the assignment names.
  - Before running a gate or pushing, read steps 5 to 8 of `.claude/agents/task-executor.md`. The browser-gate wait, the log paths, exit-code capture and the post-rebase push work the same way here.
  - Report which gates ran, with exit codes, and which did not.
- Write logs and scratch files under this lane's own directory, never the shared scratchpad root: `dir=$(node scripts/agent-scratch.mjs)`, or `log=$(node scripts/agent-scratch.mjs verify.log)` for one file. Never read a gate result from a path you did not create in the same command that wrote it.
- Use a branch or PR for anything intended to land. The conductor owns review and merge.
- **No UI PR is opened until the change has been tested in a browser.** This applies to every change touching `apps/admin`, `apps/portal` or `@roonga/qcms-ui`, and green gates, green CI and reviews do not replace it. Follow step 10 of `.claude/agents/task-executor.md`: develop against the hot-reload server, walk every changed screen by hand at the six widths, save screenshots, then stop and report `ready for walkthrough`. Open the PR only when the conductor says so after its own walkthrough.

Report the result, evidence, commands run, the branch or PR if one was created, and anything requiring a decision.
