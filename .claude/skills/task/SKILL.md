---
name: task
description: Execute one numbered QCMS task end to end. The conductor claims and coordinates; an executor implements and opens the PR; the conductor walks a UI change through; an independent reviewer verifies the exact PR head; the conductor queues only a current approved head.
---

Orchestrate one numbered task from `docs/features/NNN-*.md`. `CLAUDE.md` holds the rules; this is the order of work. `next-issue` runs steps 3 to 9 for an issue.

Every lane, the conductor included, writes logs under its own directory from `node scripts/agent-scratch.mjs` and never reads a gate result from a path it did not create in the same command that wrote it.

1. **Pre-flight.** Read `PROJECT_INSTRUCTIONS.md`, the task file, the ledger and its ordering exceptions, remote `feat/*` claims, and any open PR for the task. Refuse a completed task or one with an unmet dependency. Report a human gate that blocks progress; never simulate it.
2. **Claim or recover.**
   - New task: push `feat/NNN-slug` from current `origin/main`, then list remote claims again to catch a race.
   - Existing claim: read its commits, `HANDOFF.md`, worktree registration, PR, comments and latest `AGENT-REVIEW` verdict before acting. Never discard executor commits.
   - A push counts only when the remote ref moved: `git symbolic-ref -q HEAD` before it, and `git ls-remote origin <branch>` equal to `git rev-parse HEAD` after it.
3. **Brief and execute.** Spawn `task-executor` in an isolated worktree with the work order.
   - First look for an open PR amending a contract the work order cites, and brief the pending version explicitly.
   - Record a ruling made during the lane as a comment on the task's issue or PR as well as in the amendment that makes it normative (`CONTRIBUTING.md`, "Ground rules").
   - Prepare only the human-review material the work order names.
   - On an interruption or a decision, the executor commits and pushes `HANDOFF.md`; remove the worktree and report.
4. **Walk a UI change through.** For a diff touching `apps/admin`, `apps/portal` or `@roonga/qcms-ui` the executor stops and reports `ready for walkthrough`.
   - Start the hot-reload server from the executor's worktree on a free seat, `QCMS_PORT_SEAT=<1-9> pnpm dev:admin` or `QCMS_PORT_SEAT=<1-9> pnpm dev:portal`.
   - Walk every changed screen in a browser at 375, 639, 641, 1023, 1025 and 1280 px wide, against the design and the executor's screenshots.
   - For `ready for walkthrough: no screen changed`, confirm from the diff that no screen changed.
   - Send every finding back to the executor and walk it again. When it passes, resume the same executor with SendMessage so its context is intact, and tell it the walkthrough passed.
5. **PR.** The executor opens the PR: after step 4 for a UI change, once its gates are green otherwise.
   - Check the Conventional Commit title and the `## Summary` and `## Test plan` body.
   - Add the PR number to the ledger row and any recurring friction to `docs/RETRO.md` on the same branch, push, and wait for required CI.
   - Never rebase or force-push. Merge `main` in only to resolve a conflict, then have the gates rerun.
6. **Review the current head.** Spawn `task-reviewer` with the PR number, the work order and the current `headRefOid`. Post its report as a PR comment. Its last line is `AGENT-REVIEW: APPROVE @<sha>`, `AGENT-REVIEW: CHANGES-REQUESTED @<sha>` or `AGENT-REVIEW: STALE @<sha>`; on `STALE`, review the new head.
7. **Fix findings.** On changes requested, send every finding and unresolved review comment to the executor. It reruns the gates and pushes; wait for CI and spawn a fresh reviewer for the new head. A fix that changes a screen repeats step 4. After two unsuccessful fix cycles, park with `HANDOFF.md` and ask the Code Owner.
8. **Land.** Immediately before merging, confirm:
   - the latest approval names the current head (any push makes it stale);
   - issue comments, line comments and review bodies are all resolved;
   - required CI is green;
   - every named human gate is complete;
   - no open PR uses this branch as its base.

   Then `gh pr merge <n>` adds it to the merge queue. Delete the branch once it lands, and confirm the merge commit is green before landing more work.

9. **Clean up.** Remove only this task's registered worktree, then run `node scripts/prune-worktrees.mjs` and read its report; `--apply` when the report is what you expect. A parked branch stays as the claim. Delete an abandoned branch so the claim releases.

Never merge red, skip the independent reviewer, widen scope, push `main`, force-push, or perform a human sign-off.
