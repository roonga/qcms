---
name: next-issue
description: Select one actionable QCMS GitHub issue, or a few small same-area ones, and land it through the task skill's executor, walkthrough, exact-head review and merge-queue flow.
---

Select and land one GitHub issue. The issue body is the work order.

1. Stop if the shared checkout is dirty. Inspect open `fix/*` PRs and claims before selecting fresh work:
   - a current-head `AGENT-REVIEW: CHANGES-REQUESTED` outranks new work;
   - a stale verdict needs a fresh review;
   - a current approval goes to the land checks.
2. List open issues. Exclude closed-routing labels, decision-blocked work, issues folded into unfinished numbered tasks, and live claims. Prefer `security`, then `bug`, unlabeled, and `enhancement`; within a tier prefer the smallest well-specified issue.
3. Small issues in the same area may be taken together on one branch. Each keeps its own `Fixes #NN` line in the PR. Never combine unrelated issues.
4. Claim with a `fix/NN-slug` branch from current `origin/main`, named for the lowest issue number taken, and a one-line claim comment on every issue taken. List remote claims again before continuing.
5. Run steps 3 to 9 of the `task` skill with the issue body as the work order. There is no ledger row to update. Lane logs go under `node scripts/agent-scratch.mjs`, as that skill says.
6. Park unfinished work with `HANDOFF.md` and an honest issue comment.
7. End with one line: `NEXT-ISSUE: LANDED #NN`, `NEXT-ISSUE: RESUMED #NN`, `NEXT-ISSUE: AWAITING-HUMAN <reason>`, `NEXT-ISSUE: BLOCKED <reason>`, or `NEXT-ISSUE: NOTHING`.

With a count argument, only independent executors run concurrently. Walkthroughs, reviews and merges are serialized. Never merge red, skip review, or expand scope.
