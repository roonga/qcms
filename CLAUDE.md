# QCMS

QCMS is a TypeScript engine for questionnaires with conditional logic.

- Read `PROJECT_INSTRUCTIONS.md` at the start of every session. It wins where instructions conflict.
- Detail lives in `CONTRIBUTING.md` (coding, dependencies, gates, git, PRs), `docs/DEVELOPER_GUIDE.md` (operator commands, WSL, the browser gate, worktree upkeep) and `.claude/skills/` (orchestration).

## Roles

- The root session is the conductor. It selects and plans work, delegates, talks to the Code Owner, walks UI changes through in a browser, posts review verdicts and merges one PR at a time.
- The conductor delegates anything broad or likely to run longer than a few minutes:
  - `task-executor` implements a numbered task or an issue and opens its PR;
  - `dev-task` does ad-hoc development, diagnostics and long-running checks;
  - `task-reviewer` reviews an exact PR head and never fixes it.
- Choose the model per dispatch:
  - Sonnet: delta re-reviews after a rebase or small fix, status and CI monitoring, comment and docs sweeps, rebases and renumbers, small design-system card edits, mechanical fixes. A sweep PR still gets an independent review confirming only comments changed.
  - Opus (the default): implementation, first-round reviews, anything not listed for Sonnet.
  - Fable: first-round reviews of security-sensitive or ADR-adjacent changes, and design calls the Code Owner will rule on.
- The Code Owner decides ADR changes, scope changes, explicit human gates, destructive operations and ambiguous security acceptance. Bring a recommendation and evidence, then ask. Never simulate a human decision.

## Planning and state

- Trust `origin/main`, the ledger in `docs/features/README.md`, open issues, PRs and `git log` over chat or memory.
- Read the work order and every document it names before changing code, and stay within its deliverables and exit criteria.
- A small same-area discovery may ride along only when it needs no new decision, dependency or golden-corpus change. Report everything else.
- Check a plan that depends on external technology against its current official documentation, and record the sources in the plan.
- Flag a conflict with an ADR or SEC decision. A substantive plan change updates the decision record and every affected task or document in the same PR.
- A human gate or review artifact exists only where an authoritative task or decision names it. Do not invent others.

## Repository rules

- Write **QCMS** in prose, titles and UI. Lowercase `qcms` is for repository, directory and package identifiers.
- Registry names: published packages are `@roonga/qcms-*`, the scaffolding CLI is unscoped `create-qcms-app`, the private apps are `qcms-api`, `qcms-portal` and `qcms-admin`. The `@roonga` scope appears nowhere else: not in the repository name, the `ghcr.io/roonga/qcms-*` images, the `QCMS_` environment prefix, branded ID prefixes, or the `@qcms.test` and `@qcms.invalid` fixture domains.
- pnpm only. Vitest below the browser, Playwright in it.
- No Unicode em dash. Use punctuation or a spaced hyphen.
- Committed content calls the human owner **Code Owner** (legal attribution in `LICENSE` and the README excepted), uses repo-relative paths, and carries no personal names, machine-specific paths or real secrets.
- No AI attribution in anything an agent writes: commits, PR bodies, comments, issues, reviews. No `Co-Authored-By` naming a model, no `Generated with` line. The tooling adds one by default, so leave it out explicitly.
- Text rules are in `PROJECT_INSTRUCTIONS.md`: "Written text" (PR bodies, comments, reviews, issues, commit bodies), "Code comments", and the glossary rule for user-facing terms.
- Follow `docs/COMPONENT_GUIDELINES.md` when adding or changing an input control.

## Verification

`<n>` is a seat `1` to `9` that no other lane is using (`docs/PORTS.md`). Seat 0 is the Code Owner's stack: agent lanes never use it. The dev container publishes seat 0's ports for the Code Owner; a lane inside it still takes `1` to `9`.

- Every change: `pnpm verify`. A diff confined to the fast-lane paths (`CONTRIBUTING.md`, "The instruction and plan fast lane") runs `pnpm check:plan` instead.
- `apps/portal`, `apps/admin` or `@roonga/qcms-ui`: also run each changed or added Playwright spec locally, once, on the mobile and desktop projects where they apply (`QCMS_PORT_SEAT=<n> pnpm exec playwright test --project=<name> <spec>`). Use `--repeat-each=10` only on a spec later found to be flaky, to confirm its fix. CI's `browser-e2e` shards are the full browser gate: the local full gate is not required (Code Owner ruling, 2026-12-19). `pnpm verify:browser:detached` stays available, and when used it is always detached, then `pnpm verify:browser:wait <dir>` again each time it exits 75. Never `pnpm verify:browser` in the foreground: it outlasts the harness timeout, and a kill at the cap looks like a red suite.
- Docker, boot-environment or cross-service changes: also `QCMS_PORT_SEAT=<n> pnpm up:e2e`.
- Docker-backed tests: `pnpm test:forced` (`turbo run test --force` with the host-load banner), and confirm in the output that they executed and were not replayed from cache.
- `packages/core`: also `pnpm --filter @roonga/qcms-core coverage`. CI runs it in `verify` on a kernel diff and skips it on every other, so a local run is the faster way to find a gap.
- Never at the same time: the forced run and a local browser gate or spec run in one checkout (the forced build rewrites `dist/` under the harness); the browser gate and `up:e2e` on one seat.
- On Windows the browser and e2e gates are refused. Run them in WSL or the dev container, from a worktree on the Linux filesystem (`docs/DEVELOPER_GUIDE.md`, "Windows and WSL").
- Write gate logs under the lane directory, `node scripts/agent-scratch.mjs <name>`, never the shared scratchpad root. Never read a gate result from a file you did not create in the same command that wrote it: the scratchpad is shared across sessions.
- One package's typecheck: `pnpm exec turbo run typecheck --filter=<pkg>`.

## UI changes

**No UI PR is opened until the change has been tested in a browser.** This applies to every diff touching `apps/admin`, `apps/portal` or `@roonga/qcms-ui`. Green CI and reviews do not replace it.

1. The executor develops against the hot-reload server (`QCMS_PORT_SEAT=<1-9> pnpm dev:admin` or `QCMS_PORT_SEAT=<1-9> pnpm dev:portal`).
2. The executor walks every changed screen by hand in a browser at 375, 639, 641, 1023, 1025 and 1280 px wide (phone, either side of the 640 and 1024 breakpoints, desktop) and saves a screenshot of each.
3. The executor stops and reports `ready for walkthrough`, or `ready for walkthrough: no screen changed` when the diff changes no screen.
4. The conductor walks the same screens in a browser, or confirms from the diff that no screen changed.
5. When the walkthrough passes, the conductor resumes the same executor with SendMessage, so its context is intact, and only then does the executor open the PR.

Design comparison and e2e coverage are in "UI changes" in `PROJECT_INSTRUCTIONS.md`.

## Change flow

- One branch per task or issue, each in its own worktree: `feat/NNN-slug` for a numbered task, `fix/NN-slug` for an issue, `docs/slug` or `chore/slug` otherwise.
- Small same-area issues may share one branch and PR, each closed by its own `Fixes #NN` line. Small untracked chores are batched into one PR too.
- Batches are area-sized: CI and the merge queue cost about an hour per PR regardless of size, so fewer, larger PRs finish sooner. An item that stalls more than one fix round is cut from its batch. A large batch gets two reviewers splitting the diff.
- Never share a worktree between sessions. Never push to `main`.
- Never force-push any branch, `--force-with-lease` included. To take `main`, merge it in and push plainly, and only to resolve a conflict, never to catch up.
- The pushed branch is the claim. Park unfinished work with a committed `HANDOFF.md` whose first line is `HANDOFF: AWAITING-HUMAN`, `HANDOFF: BLOCKED` or `HANDOFF: INTERRUPTED`. Nothing else freezes a live branch.
- The executor cuts the branch from `origin/main` and opens the PR with the applicable gates green; a UI change waits for the walkthrough above.
- A review covers the whole PR at its current head. Its PR comment ends `AGENT-REVIEW: APPROVE @<full-head-sha>` or `AGENT-REVIEW: CHANGES-REQUESTED @<full-head-sha>`. A reviewer whose PR moved reports `AGENT-REVIEW: STALE @<given-sha>`. Any push makes a verdict stale.
- Merge only when every review comment is addressed, the approval names the current head, required CI is green and every named human gate is complete.
- Merge with `gh pr merge <n>`, which adds the PR to the merge queue; the queue tests it on current `main` and squash-merges it.
