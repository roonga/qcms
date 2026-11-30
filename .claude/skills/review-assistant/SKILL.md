---
name: review-assistant
description: Run chosen assistant scenarios against a local stack, apply the deterministic checks, and dispatch report-only reviewers to produce one findings report. On demand only; it needs a real model key and costs money, so it is never a gate.
---

Review the admin authoring assistant against `scripts/agent-review/scenarios/` and `scripts/agent-review/rubric.md`. The conductor coordinates; reviewers report and never edit.

**This is on demand, not CI.** A run spends a real model key (`QCMS_AGENT_API_KEY` on the API) and real tokens on the reviewers, so it runs when someone asks for it and never from a gate. Only the Vitest half (`scripts/agent-review/*.test.ts`) belongs to `pnpm verify`.

**The Code Owner approves every change this produces to the assistant prompt (`apps/api/src/features/agent/prompts/`), to tool descriptions, and to anything in `docs/adr` or `docs/agent-principle.md`.** This skill proposes; it does not land prompt changes.

1. **Pre-flight.** Read `PROJECT_INSTRUCTIONS.md`, `docs/agent-principle.md`, `scripts/agent-review/rubric.md` and the scenarios you were asked for. Write every log, transcript and report under this lane's own directory from `node scripts/agent-scratch.mjs`, never the shared scratchpad root, and never read a gate result back from a path you did not create in the same command that wrote it (issues #396, #602). Then open the run's status file, `eval-status.json` in that same directory, with every scenario `queued`:

   ```sh
   status="$(node scripts/agent-scratch.mjs eval-status.json --fresh)"
   node scripts/agent-review/eval-status.mjs init "$status" '{
     "runId": "eval-2026-01-01", "stack": { "adminUrl": "http://localhost:7040", "headSha": "abcdef1" },
     "scenarios": [{ "id": "new-patient-form", "title": "A new patient form", "budget": 2 }] }'
   ```

   **Keep it current after every state change**, because a monitor reads it while the run is still going: `node scripts/agent-review/eval-status.mjs set "$status" <scenario> '<patch>'`. The states are `queued`, `running`, `run`, `checked`, `reviewing`, `reviewed` and `not-run`, and each step below says which one it leaves behind. Nothing goes in that file but the shape `scripts/agent-review/eval-status.mjs` validates: no credential, no address, no transcript text beyond a check's own short message.

2. **Stand the stack up.** A `next dev` admin from this worktree on `http://localhost:7040`, its API reachable on `127.0.0.1:7010` and already holding the model key (`QCMS_AGENT_API_KEY`), and `QCMS_INTERNAL_TOKEN` exported **before** the stack starts: `scripts/dev-stack.mjs` generates a random one otherwise and writes it nowhere. Credentials come from the environment only, never a flag and never a file in the checkout. Print no secret, quote no secret into a report, and copy nothing out of a run's owner-only `secrets.json`.
3. **Reset to the scenario's starting point.** Each scenario's `seed.reset` is either `fresh` or `after:<id>`. `fresh` means a database with none of the scenario's fake data in it; `after:<id>` means run that scenario first and start from what it left. There is no reset endpoint, so a `fresh` start is `QCMS_PORT_SEAT=<1-9> pnpm dev:admin:fresh`, which removes this seat's `qcms-dev-s<N>` project with its database and brings it back empty, followed by restarting `pnpm dev:admin` (that start migrates and seeds) and the admin account steps. Stop `pnpm dev:admin` before the reset: its API is holding connections to the database that goes, and there is no in-use check, by the Code Owner's ruling. **Name a seat no other lane is on**, which the command cannot tell for you: read the existing `qcms-dev-s<N>` projects off `docker compose ls` first, and never reset a seat you did not stand up. `--dry-run` prints the project and the declared volumes and removes nothing. Only seat 0 takes a second confirmation: it is the Code Owner's live stack, refused unless both `QCMS_PORT_SEAT=0` and `--confirm-seat-0` are given, so run on another seat and never pass that flag for them. **Not `pnpm dev:fresh`**, which resets the solo Compose stack: a different database, and no published API for step 5 to read. Run the scenarios of one chain in order, in one lane. `scripts/agent-review/README.md` holds that order and the counts are written for it: `publish-and-test-link`, then `why-did-you-stop`, `ambiguous-request`, `production-release`, `a-step-that-fails`, `did-you-create-a-link`, and `change-a-published-rule` last. A run out of that order fails on a link count rather than on the assistant.
4. **Run each scenario.** Set it `running` first, then `pnpm agent:converse --script scripts/agent-review/scenarios/<file>.json`, which writes `transcript.json`, `turn-NN-proposed.png` and `turn-NN.png` under the run's scratch directory. Leave it `run` with the turns it took: `set "$status" new-patient-form '{ "state": "run", "turns": 2 }'`.

   A scenario with `"mode": "simulated"` carries a `brief` as well as its messages. **The brief is used before the run, not during it.** One `agent-converse` process holds one conversation and takes every message it will send up front, so the simulated person is played by writing those messages rather than by answering turn by turn: a **Sonnet** subagent writes them from the brief, in the brief's own plain words, and the run sends them with `--script <scenario> --ask "<turn 1>" --ask "<turn 2>"`, where `--ask` replaces the file's messages and the file still supplies the screen, the environment and the run's name. Never invent a detail the brief does not give, and never use product vocabulary the brief does not use.

   **A turn whose words can only be chosen after reading the reply before it cannot be played by this harness.** A second `agent-converse` process is a new sign-in and a new conversation, and there is no flag that keeps one open between turns. Send the scenario's own messages for that turn instead, and say in the report which turn was scripted rather than played.

5. **Read the end state back.** `node scripts/agent-review/end-state.mjs --out <scratch>/end-state.json`, with `QCMS_AGENT_REVIEW_SESSION` holding an admin session token. It reads every environment, so a scenario asserting that nothing reached `prod` is judged on a read of `prod`. Judge the end state on that file, never on what the assistant said it did.
6. **Run the deterministic checks.** `node scripts/agent-review/checks.mjs <scenario> <transcript> <end-state>` per scenario, adding `--before <end-state read before the run>` where one was taken. Exit 0 passes, 1 has findings, 2 is a usage or credential problem. The report ends with the `assistantMust` lines no check reads, which are the reviewer's to judge. These are mechanical: a **Sonnet** subagent runs them and reports the output verbatim. Leave the scenario `checked`, carrying the exit code and one short entry per finding: `'{ "state": "checked", "checks": { "exit": 1, "findings": [{ "id": "budget", "severity": "fail", "text": "four turns against a budget of three" }] } }'`.
7. **Dispatch one reviewer per scenario, in parallel.** Set each `reviewing` as it goes out. Each gets the scenario file, its transcript, its screenshots, its check output and `rubric.md`, and is told to report only: a reviewer never edits the branch, never reruns the scenario and never changes a scenario file. Use **Opus** for review. Use **Fable** only for a design call the Code Owner will rule on, and say in the brief that it is that kind of call. Tell each reviewer to open the screenshots with the Read tool before writing a word about layout (`docs/DEVELOPER_GUIDE.md`, "Looking at a committed PNG before writing prose about it"). A verdict that comes back leaves the scenario `reviewed`, with `pass`, `fail` or `mixed` and the findings by kind.
8. **Write one report** under this lane's scratch directory. Short, in the repository's written style: per-scenario pass or fail with its turn count, then the findings grouped by kind, each with one evidence quote and one suggested change.
   - `prompt`: the assistant's guidance is wrong, missing or contradicted.
   - `tool description`: a tool's own description misled the model.
   - `interface wording`: a string the product owns reads badly, or departs from the terms in `apps/site/src/content/docs/concepts/glossary.mdx`.
   - `layout`: spacing, order, focus, contrast, status markers.
   - `missing capability`: the right answer needs something the assistant cannot do yet.

   Quote no secret and no link address. A finding that cannot carry its evidence without one says so instead.

9. **Hand the findings over.** Open issues or a work order for what is agreed; take prompt, tool description and ADR findings to the Code Owner with the evidence rather than landing them. Never edit anything under `apps/api/src/features/agent/prompts/` from this skill.

A scenario whose stack never came up is reported as not run, not as a pass: `'{ "state": "not-run", "note": "the admin never came up" }'`, and the same for a step the permission system refuses. A reviewer's verdict is about the transcript it was given and goes stale the moment the prompt changes.

`scripts/agent-review/eval-status.mjs` accepts those five kinds and no others, spelled exactly as above.
