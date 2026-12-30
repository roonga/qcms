# QCMS - Developer Guide

> **Methodology vs. runbook:** this is the _operator's runbook_ - how to drive the build day-to-day. For the _why_ (principles, task-design rules, the session protocol, the audit checklist) see [`AGENTIC_DEVELOPMENT.md`](AGENTIC_DEVELOPMENT.md).

How to drive the QCMS single-seat agent workflow as the human in the loop. Agent instructions live in `CLAUDE.md` and `PROJECT_INSTRUCTIONS.md`.

## Launching

**The canonical seat is inside the dev container (ADR-29).** The container is the blast radius, which is what makes `bypassPermissions` a responsible default for the loop rather than a gamble.

```sh
# From the repo root on the host (WSL2/Linux/macOS):
pnpm devcontainer up        # build/start (first run: several minutes)
pnpm devcontainer shell     # a zsh terminal inside; repeat for more terminals
pnpm devcontainer status     # what is running, and whether the config drifted
pnpm devcontainer rebuild    # REQUIRED after editing devcontainer.json
pnpm devcontainer run 'pnpm build'   # one command inside, then exit
pnpm devcontainer stop       # there is no `devcontainer down`
# or, in VS Code: "Reopen in Container" and use the integrated terminal.

# Then, inside the container:
claude                                      # normal session - repo defaults to acceptEdits mode
claude --permission-mode bypassPermissions  # fully unattended: safe here, because "here" is the container
```

The host seat still works exactly as before (nothing about it changed):

```sh
cd <your qcms checkout>
claude
claude --permission-mode bypassPermissions  # only in a checkout you trust the agent with
```

Full guide: [`DEV_CONTAINER.md`](DEV_CONTAINER.md). `pnpm devcontainer` wraps the `@devcontainers/cli` lifecycle (falling back to `pnpm dlx`, so no global install is needed) and covers the trap that route has: **`up` silently reuses a running container and ignores changed `runArgs`, `appPort` and `containerEnv`.** `status` and `shell` warn when `devcontainer.json` is newer than the running container, and `rebuild` is the fix. Working without the wrapper is fine too - it is `devcontainer up --workspace-folder .`, plus `--remove-existing-container` to force a real recreate.

Modes: the repo's `.claude/settings.json` sets **acceptEdits** (file edits and allowlisted commands run without prompting; anything unusual still asks). Shift+Tab cycles modes mid-session. For zero prompts, use the bypass flag above.

**What the container gives the loop:** Node 26 + pnpm at the pinned version, Docker (the host daemon, mounted in) so Testcontainers works, the GitHub CLI, Playwright's Chromium with its OS libraries, zsh, and the Claude Code CLI. `CLAUDE_CONFIG_DIR` points at the mounted `~/.claude`, which puts `.claude.json` (the account/OAuth state) inside the mount too, so your host login carries straight into the container and survives rebuilds. Verified in task 046: `claude -p "..." --permission-mode bypassPermissions` runs headless inside the container, already authenticated, with zero prompts.

**Trust the workspace once for interactive sessions.** A fresh container prints `Ignoring N permissions.allow entries from .claude/settings.json: this workspace has not been trusted`. Under `bypassPermissions` this is harmless (nothing is being gated), but an _interactive_ session in the container will keep asking until you accept the trust dialog once, or set `projects["/workspaces/<folder>"].hasTrustDialogAccepted: true` in `~/.claude/.claude.json`.

**Ports: the allocation lives in [`docs/PORTS.md`](PORTS.md).** That is the only table, and it is binding (R8, ADR-37): `7Sxx` for stable human-facing services, `17Sxx` for ephemeral test harnesses, seat `S` from `QCMS_PORT_SEAT` and defaulting to 0. The numbers below are seat 0, which is the default and what every existing setup already runs. Nothing here restates the table; go there to add or move anything.

**Viewing the app from your host browser:** the dev servers listen on all interfaces inside the container (`next dev` and the Hono `serve()` both bind `0.0.0.0` by default, verified by the listen socket). The ports the container serves, **7000, 7010, 7030 and 7040**, leave it via `appPort` (published on the Docker host by **any** launcher, including a bare CLI `devcontainer up`) plus `forwardPorts` (the VS Code / Codespaces editor tunnel). `http://localhost:7000` on the host reaches the portal on either route: measured `200` from the host against a CLI-launched container running `pnpm exec next dev --port 7000`.

**Design previews over HTTP (7030 at seat 0):** `pnpm artifacts` starts a read-only, dependency-free static server (`scripts/serve-artifacts.mjs`) for files under `plan/`. Open `http://localhost:7030/plan/`. The port leaves the container through `appPort` and `forwardPorts`; rebuild older containers if it is not published.

**7020 belongs to the host.** The dev Postgres from `docker-compose.dev.yml` publishes 7020 on the host, so the container must _not_ claim it - if it did, whichever of the two started second would fail to bind. The container reaches it over the host gateway instead:

```sh
docker compose -f docker-compose.dev.yml up -d
pnpm dev:portal   # finds the dev DB itself; see CONTRIBUTING for why not host.docker.internal
```

**`QCMS_DOCKER_PUBLISH_HOST` overrides that detection**, and it is the one escape hatch on this path. `scripts/docker-host.mjs` answers "which host is a Docker-published port on, as seen from _this_ process": `localhost` on a plain host checkout and on CI, and the container's default-route gateway inside the dev container, because publishing binds on the Docker host and inside the container that host is another machine. Set the variable and that answer is taken as given, before anything is probed:

```sh
QCMS_DOCKER_PUBLISH_HOST=172.17.0.1 pnpm dev:portal
```

Reach for it when the detection is wrong for your setup - an unusual routing table, a rootless or remote daemon, a gateway that is not the host. It is worth knowing about because of what it reaches: the same value picks the **database host** `pnpm dev:portal` and `pnpm dev:admin` dial (one script, `scripts/dev-stack.mjs`), so a wrong value there looks like a dev server that cannot find Postgres rather than like a misread route. The full-stack Compose harness does **not** use it (it joins the Compose network and forwards this container's loopback instead, `docs/PORTS.md`), so setting it changes nothing about `pnpm up:e2e`.

**Running the admin app: `pnpm dev:admin`.** It is `pnpm dev:portal`'s twin (same script,
`scripts/dev-stack.mjs`): dev database up and migrated, kitchen-sink form seeded, API
started, then the admin on seat 0's **7040**. Both children get the _same_ freshly
generated SEC-4 internal token, which is why the admin cannot simply be pointed at an API
someone else started: that token exists only in the launching process's memory and is
written nowhere (issue #281). The cost is that `dev:admin` and `dev:portal` each start an
API on 7010 and so cannot share a seat: give the second one `QCMS_PORT_SEAT=1`.

One extra step the portal does not need: the admin has no self-registration path (SEC-1),
so the deployment's first account comes from a command. Since task 056 the admin itself
holds no database handle - better-auth lives in the API - so that bootstrap command is an
**API-side** one and takes the API's env, not the admin's.

```bash
# Pin the auth secret for the whole shell session, BEFORE `pnpm dev:admin` starts the
# API - an unpinned restart destroys an existing TOTP enrolment, see below. Any value
# >= 32 chars with no whitespace or commas. `pnpm dev:admin` warns when it is unset.
export QCMS_ADMIN_AUTH_SECRET=$(node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))")

pnpm dev:admin        # dev DB + API + admin on http://localhost:7040

# In a second terminal, once only, if this database has no admin yet. The launcher
# prints this command with the values already filled in.
#
# Prompt for the passphrase rather than typing it inline: an inline assignment keeps
# the value out of `ps` but writes it straight to your shell history (issue #460).
read -rs -p 'passphrase: ' QCMS_ADMIN_PASSWORD; echo
export QCMS_ADMIN_EMAIL=you@example.test QCMS_ADMIN_PASSWORD

DATABASE_URL=postgres://qcms:qcms@127.0.0.1:7020/qcms \
  QCMS_ADMIN_BASE_URL=http://localhost:7040 \
  QCMS_ADMIN_AUTH_SECRET=$QCMS_ADMIN_AUTH_SECRET \
  pnpm qcms:create-admin

unset QCMS_ADMIN_PASSWORD
```

7040 leaves the dev container the same way 7000/7010/7030 do (`appPort` + `forwardPorts`),
and it was added to that list later than the rest: a container created before then
publishes it only after `pnpm devcontainer rebuild`.

**Starting that database over: `pnpm dev:admin:fresh`.** `pnpm dev:admin` and `pnpm dev:portal`
share one Postgres per seat, the `docker-compose.dev.yml` project `qcms-dev` at seat 0 and
`qcms-dev-s<N>` elsewhere. This command removes that project with its volume and brings it back
empty, which is what the assistant review's `seed.reset: fresh` asks for
(`scripts/agent-review/README.md`). It is the twin of `pnpm dev:fresh`, which resets the **solo
Compose** stack (`qcms-local-stack*`) instead: two different stacks with two different databases,
and neither command can reach the other's.

**Name your own seat, and never a seat another lane is on.** The command refuses to guess one, but
it cannot tell whose stack a seat holds: nothing stops you naming a seat someone else is working on,
and it would take their database. Run `docker compose ls` first and read off which `qcms-dev-s<N>`
projects exist.

```sh
# What it would remove. Writes nothing and runs no Docker command.
QCMS_PORT_SEAT=7 pnpm dev:admin:fresh --dry-run

# Do it. Stop `pnpm dev:admin` first: its API is holding connections to the database that goes.
QCMS_PORT_SEAT=7 pnpm dev:admin:fresh

# Seat 0, and only seat 0, takes a second yes: it is the developer's own stack.
QCMS_PORT_SEAT=0 pnpm dev:admin:fresh --confirm-seat-0
```

It deletes a database, so each guard is a refusal rather than a warning:

- **The seat is never defaulted**, in the primary checkout as much as in a worktree. That is
  `assertTeardownSeatChosen`, the same rule `pnpm dev:down` uses (`docs/PORTS.md`).
- **Seat 0 needs `--confirm-seat-0` as well as `QCMS_PORT_SEAT=0`.** An explicit seat 0 on its own
  is refused, because it is the stack a developer lives in and the one holding an enrolled
  authenticator. No other seat takes that flag: passing it elsewhere is refused too, so it never
  becomes something you type by habit.
- **The project has to be this seat's dev:admin project.** A `COMPOSE_PROJECT_NAME` naming anything
  else is refused, and so is a `scripts/ports.mjs` that stops returning `qcms-dev` or
  `qcms-dev-s<N>` for the seat.
- **Only that project is ever named.** Both halves pass `--project-name`, so neither can reach
  another seat, the solo stack or the e2e stack, whatever is running.
- **Compose decides what `--volumes` removes.** The dry run prints the volumes
  `docker-compose.dev.yml` declares for this project, read out of the file rather than written down
  twice, and names any it declares `external`, which `down` leaves alone. It is the declaration, not
  a reading of the daemon.

**There is no in-use check, by the Code Owner's ruling.** A `pnpm dev:admin` left running on the
seat keeps its connections to a database that is about to go, and the reset will not say so. Stop it
yourself first, and check `docker compose ls` for the seat you are about to name.

The database comes back with no schema and no account. `pnpm dev:admin` migrates and seeds it on the
next start, and the first administrator comes from `pnpm qcms:create-admin` as above.

`QCMS_ADMIN_AUTH_SECRET` is required here because `loadConfig` validates it, but for
_this command_ it does **not** have to match the running API's: `create-admin` creates an
account (salted password hash, secret-independent) and enrols no second factor, and it
revokes the one session it mints, so nothing it writes is ever decrypted by another
process.

**Pin `QCMS_ADMIN_AUTH_SECRET` in your environment before you enrol, though.** It is the
key better-auth encrypts the stored TOTP secret under, so changing it does not just
invalidate cookies - it makes an existing enrolment permanently unverifiable. Checked
against the source of better-auth 1.7.16, the pinned version, rather than inferred:
`two-factor/enable` stores
the secret with `symmetricEncrypt({ key: ctx.context.secretConfig, ... })`
(`dist/plugins/two-factor/index.mjs:190-193`) and every verification decrypts with the
_current_ key (`dist/plugins/two-factor/totp/index.mjs:188`, and `:122` for the URI
reveal). `pnpm dev:portal` and `pnpm dev:admin` generate a fresh secret when the variable
is unset, so an unpinned restart leaves your authenticator's codes rejected for good.
`pnpm dev:admin` says so on startup rather than leaving you to remember it.

**Nothing is left in that state, including the recovery codes.** This guide used to say
the ten recovery codes survive an unpinned restart because better-auth stores them as
plain JSON - that was wrong (issue #319). The plugin defaults `storeBackupCodes` to
`"encrypted"` (`dist/plugins/two-factor/index.mjs:59-61`; the decoder
`getBackupCodes` at `.../backup-codes/index.mjs:44` takes its encrypted branch on `:45`
and falls through to the plain-JSON `return safeJSONParse(backupCodes)` on `:56` <!-- expect: return safeJSONParse(backupCodes) --> only
when a caller _overrides_ the default), so
the codes are ciphertext under the same key as the TOTP secret and die with it. There is
no re-enrolment screen, and until issue #432 there was no way out at all short of a fresh
database. There is now: `pnpm qcms:reset-2fa`, documented below. Setting
`QCMS_ADMIN_2FA=optional` afterwards does not rescue an enrolment on its own: the
challenge is demanded whenever the account's `twoFactorEnabled` is true, and clearing that
flag is exactly what the reset command does.

For a **deployment**, the answer is not to lose the secret and not to change it in place:
rotate it through `QCMS_ADMIN_AUTH_SECRETS`, a versioned list where the newest entry
encrypts and older entries keep reading, so a key change costs a round of sign-ins rather
than every enrolment (`docs/operations.md`, "Admin auth secret rotation").

**Getting back in: `pnpm qcms:reset-2fa`** (issue #432).
The break-glass that clears one administrator's second factor and recovery codes, so that
account can sign in on its password and enrol again.
It is a sibling of `qcms:create-admin` and of the migration command, in the same family
and for the same reason: a privileged, out-of-band operation that a running process must
not be able to perform.

```bash
# Report only. Writes nothing, so a mistyped address costs a line of output.
DATABASE_URL=postgres://qcms:qcms@127.0.0.1:7020/qcms \
  pnpm qcms:reset-2fa --email you@example.test

# Apply.
DATABASE_URL=postgres://qcms:qcms@127.0.0.1:7020/qcms \
  pnpm qcms:reset-2fa --email you@example.test --yes
```

Five things about it are decisions rather than defaults, and each is the answer to a way
this could have been worse.

**`DATABASE_URL` must name the migration role**, `qcms_migrate` in the shipped Compose
recipe, and the command refuses the application credential `qcms_app` (SEC-10).
The check is ownership of the schema, not the role's name, so an adopter who names their
roles differently is still held to the property rather than to the spelling.
The dev database above has one role that owns everything, so it passes.
On the composed stack the route to that credential is the `migrate` service, which is the
one place in `docker-compose.yml` holding it:
`docker compose run --rm migrate node dist/reset-2fa.js --email you@example.test --yes`.

**`--yes` is required to change anything.**
A bare invocation resolves the account, prints exactly what it would clear, and exits
having written nothing.
This is the one operation in the system that removes an authentication factor, so the
shape where a typo is a report rather than a lockout is worth the extra word.

**It reads no `QCMS_ADMIN_AUTH_SECRET`**, unlike `qcms:create-admin`, which validates the
whole admin-auth block.
That is the point rather than an omission: one of the two cases this recovers from is a
**lost or changed** auth secret, so requiring that variable would gate the recovery on the
thing that broke.
Nothing here builds a better-auth instance, because with the key gone the library can
neither verify the stored factor nor disable it.

**It refuses an address that matches zero admins or more than one.**
The match is case-insensitive, which is how an operator reads an address, and
`user.email` is compared case-sensitively by Postgres, so `Ada@example.test` and
`ada@example.test` are two accounts and one argument.
Guessing which was meant is the one mistake a re-run cannot undo.

**Every applied run appends a `two_factor_resets` row** naming the account, the timestamp
and the database role that did it, and emits one `admin two-factor reset` log event
through the SEC-13 allowlist.
The row is written even when there was nothing to clear, because "somebody exercised the
break-glass against this account" is the fact worth having.
The log event carries no attributes at all: the identity is in the audit row, in your own
database, and a direct identifier does not belong in an exported signal.

What it leaves behind is a password-only account.
Existing sessions are **not** revoked, deliberately: any session that exists already
passed the second factor when it was issued.
On the next sign-in better-auth issues a session with no challenge and the SEC-1 default
then forces enrolment before the account reaches anything else.

**Together these two commands are the whole break-glass path** for a site where no Site
administrator can sign in (`docs/WORKSPACE_ACCESS.md`, criterion 85). Which one you want
depends on what is missing.

- **No Site administrator exists.** `pnpm qcms:create-admin` creates the first account,
  and it is refused while a Site administrator already exists. Where none exists and
  exactly one account does, a re-run whose `QCMS_ADMIN_EMAIL` names that account
  **promotes** it, seeds the first workspace and writes the audit row, in one
  transaction: that covers a first run that created its account
  and stopped before promoting it. With two accounts and no Site administrator it is
  refused, because it cannot tell which to promote.
- **A Site administrator exists but cannot pass its second factor.** `pnpm qcms:reset-2fa`
  clears that one account's factor and recovery codes, above. The account keeps its Site
  administrator role, its workspace memberships and its access groups, and signs in on
  its password alone.

Neither command reveals a password, grants a role to anybody else, or reaches a response.
Everything else - creating, disabling, reactivating and resetting an account in the app -
is a Site administrator's act under the guards of `docs/WORKSPACE_ACCESS.md` section 7,
and needs no command.

**The password `qcms:create-admin` sets is provisional** (SEC-1, task 061): on
first sign-in you are sent to `/change-password` and reach nothing else until you replace
it, then you must enroll a TOTP factor, and the recovery codes are shown once.
`QCMS_ADMIN_2FA=optional` skips enrollment for development; the API reads the same
variable, so relaxing it in one place only means every admin API call 401s. It does **not**
skip the password change, which needs no device and so has no reason for a hatch, and it does
**not** relax the claim: an account created in the app is claimed only once a second factor
is verified, so a seeded account you intend to sign in as needs TOTP whatever this is set to.
The admin adopts the same `.next` / `.next-dev`
split described next, from day one.

**Adding a screen to the admin?** `apps/admin/app/(shell)/AGENTS.md` names the six places
a route is registered in and the conventions that go with them, and
`apps/admin/lib/route-registration.test.ts` fails naming every one a new route has missed
(issue #700).

**Where the portal's build output lands:** the production build (`pnpm build`, served by `next start`) writes `apps/portal/.next`; every dev server (`pnpm dev:portal`, and the one the Playwright suite boots) writes `apps/portal/.next-dev`. Two directories, deliberately (issue #54): `turbo.json` declares the portal build's outputs as `.next/**`, so while dev output lived under `.next` it was tarred into the build cache and a later `pnpm build` cache hit restored that stale snapshot, from any worktree, over the live dev directory. The dev server then died on a corrupt or stale Turbopack cache and the only visible symptom was a bare 180s Playwright `webServer` timeout. Split, `pnpm build` and `pnpm exec playwright test` work in either order with no manual clean. Both directories are gitignored, and `rm -rf apps/portal/.next-dev` is always safe: it discards no production build. That glob now also excludes `.next/dev` and `.next/cache` (issue #57), so the artifact holds only what `next build` produced.

**A turbo `outputs` glob must match only files the build itself writes.** turbo tars whatever matches when a task ends, so anything else that lives in those paths (a dev server's directory, a runtime cache, a log) is captured and restored over the live copy on the next cache hit, in any worktree.

**One turbo invocation at a time.** A `pnpm build` in a second terminal removes every `packages/*/dist` before rebuilding it (issue #494), and a dev server or browser suite running from the first terminal reads those directories while they are gone: the symptom is a `TS2307 Cannot find module '@roonga/qcms-db'` storm, or a dev server that 500s on a workspace import, in a tree that is green again on a rebuild. Ordering is a per-run property, so nothing in `turbo.json` can help across two processes (issue #798). Wait for one to finish; CONTRIBUTING has the full account beside the related `.next` trap.

**`Another next build process is already running.` is that same rule, seen from the Next side, and it is NOT a cross-lane signature** (issue #925). `next build` takes an advisory lock on `<distDir>/lock` under `experimental.lockDistDir`, which defaults on (Next 16.4.2, `packages/next/src/build/index.ts` lines 1370-1376; the message is raised in `packages/next/src/build/lockfile.ts` line 225, after retrying for one second). The lock path is therefore `apps/portal/.next/lock` or `apps/admin/.next/lock` **inside one checkout**, so two lanes in two worktrees hold two different files and cannot collide - measured against the pinned Next, where two processes taking the lock on different paths both get it and only the same path is refused. Two corollaries a red build needs:

- **Do not re-run it "on a quieter moment" the way you would a Testcontainers `Port N not bound after 210000ms`.** This one says something in _your_ checkout is building the same app right now: a second `turbo run` alongside your `pnpm verify` (including `pnpm exec turbo run test --force`), or a `next build` orphaned by a wrapper that was killed at a harness cap (issue #846), which keeps the lock until it finishes on its own.
- **A leftover `.next/lock` file is harmless.** The lock lives on an open descriptor, so a file left by a killed build is acquired normally. Only a live process blocks the build, which is why `rm`-ing the file fixes nothing and diagnoses nothing.

Both Next apps build through `scripts/next-build.mjs`, which waits that contention out rather than reporting it as a broken build: it re-runs while the failed attempt's output carries this signature, bounded at ten minutes, and prints the pid, working directory and command line of the process holding the lock, so a wait in a log is attributed rather than mysterious. A failure whose output does not carry it is returned untouched on the first attempt. It also forwards `SIGTERM`, `SIGINT` and `SIGHUP` to the build, so a wrapper killed at a harness cap stops the build rather than leaving it reparented with the lock in hand - that is the second cause above, and the one link in that chain this repository owns. `QCMS_NEXT_BUILD_WAIT_MS` and `QCMS_NEXT_BUILD_POLL_MS` move the bound and the interval, and `QCMS_NEXT_BUILD_WAIT_MS=0` turns the wait off entirely.

One thing that is **not** a cause, worth knowing before you go looking for one: a running dev server cannot hold this lock. `next dev` writes `.next-dev` here rather than `.next` (issue #54, `apps/portal/next.config.ts`), so `pnpm dev:portal`, `pnpm dev:admin` and the browser suite's servers all lock a different path.

If a Testcontainers-backed suite cannot reach the container it just started (sibling containers, not children), set `TESTCONTAINERS_HOST_OVERRIDE`. It has never been needed here. Prefer the default-route gateway over `host.docker.internal` if you do need it, for the Postgres-session reason noted above.

**Testcontainers behaves differently locally and on CI, in exactly one way (issue #150).** The Ryuk reaper (Testcontainers' cleanup sidecar, image `testcontainers/ryuk`) runs **locally** and is **disabled on CI** via `TESTCONTAINERS_RYUK_DISABLED=true`, set by `.github/actions/test-postgres-image` for every Testcontainers job:

- **Why disabled on CI:** its image is the one thing `QCMS_TEST_POSTGRES_IMAGE` does not redirect, so it was still pulled from Docker Hub after the #74 GHCR mirror landed, and a Hub timeout on that pull failed PR #149's `portal-e2e` leg while the mirror worked perfectly. A runner is an ephemeral VM destroyed with the job, so nothing needs reaping. The trade accepted: on CI no process owns container cleanup after a crashed run.
- **Why kept locally:** your machine is long-lived. Kill a Vitest run mid-flight without Ryuk and its Postgres containers keep running until you clean them up by hand.
- **Do not put that variable in a committed `.env` or in `vitest.config.ts`** - both would follow developers and take Ryuk away from the machines that need it. If you want it locally for one run, export it in that shell only.
- The paired `.github/actions/assert-no-docker-hub-pulls` step prints, in each Docker-backed job's log, every image the test run pulled and fails the job if any came from Docker Hub. The steady-state line is `Images pulled during the test run: none.`
- A failure of the reaper is now reported as a reaper failure, naming `TESTCONTAINERS_RYUK_DISABLED` and `RYUK_CONTAINER_IMAGE`, never as a Postgres-image pull failure. (The knob is `RYUK_CONTAINER_IMAGE`, not `TESTCONTAINERS_RYUK_CONTAINER_IMAGE`, in testcontainers-node.)

**A Testcontainers env knob only works if `turbo.json` passes it through.** turbo 2.x runs tasks in **strict** env mode: a task sees only the variables declared in `turbo.json` plus turbo's own defaults. `pnpm test` is `turbo run test`, so `QCMS_TEST_POSTGRES_IMAGE`, `TESTCONTAINERS_RYUK_DISABLED`, `TESTCONTAINERS_HOST_OVERRIDE` and the `DOCKER_*` overrides reach the _job_ and not the Vitest process unless they are listed in `globalPassThroughEnv`. That is how the #74 GHCR mirror was silently bypassed inside CI's `verify` job while the `api-e2e` and `browser-e2e` jobs (which invoke Vitest and Playwright directly, no turbo) used it correctly: the harness fell back to the default `postgres:16-alpine`, which was not the pre-pulled reference, and Docker went to Docker Hub for it. To prove a knob actually arrives, give it a value nothing can serve and watch the suite fail:

```sh
QCMS_TEST_POSTGRES_IMAGE=localhost:1/nope pnpm exec turbo run test --filter @roonga/qcms-db --force
```

If that **passes**, the variable is being stripped.

**When a Docker-backed suite fails, the harness now says what the host was doing** (issue #812). A container boot that gives up under load fails with `not bound after 210000ms`, naming the ephemeral port Docker had just mapped; a pooled connection that dies mid-suite fails with `Connection terminated unexpectedly`, naming nothing at all. Neither text mentions the ten other `postgres:16-alpine` boots that sibling lanes had queued on the same daemon, which during waves 11 to 13 reddened a forced run roughly one time in three - always in a file the branch did not touch, always green in isolation. `@roonga/qcms-db/testing` appends one line to both:

```text
Could not START the test Postgres container.
  image:  postgres:16-alpine
  cause:  Port <kernel-assigned> not bound after 210000ms
  host: load 18.42/12.10/9.03 over 8 cpus (2.30 per cpu); docker 14 running, 11 Testcontainers across 4 sessions; QCMS stacks seat 3 (qcms-dev-s3) (issue #812: what the host was doing, not a cause)
```

The session count is the number to read: one of them is this run's, so four sessions means three other lanes were booting databases while this one failed. It is one `docker ps` and one `/proc/loadavg` read, taken at most once every five seconds and only on a path that is already failing, and it changes nothing else - no retry, no raised timeout, no serialised boot. A query that the database _refused_ (a constraint violation, a missing relation) gets no snapshot, deliberately: the note would be noise in the one case where the failure is unambiguously the code's.

**Attributing a timed-out red to the budget rather than to the diff costs one re-run** (issue #933). Re-run just the files that timed out, with the budget widened: `pnpm exec vitest run --project <name> <file> --testTimeout=120000`. If every case then passes, and the original failures carried no assertion - `Error: Test timed out in 5000ms.` and nothing about expected versus received - it was the budget and the machine, not the change. Most projects here take Vitest's 5 s default; only `qcms-api-e2e` and `create-qcms-app-e2e` raise it in `vitest.config.ts` (`qcms-api` raises its hook budget, not the per-test one, and a few slow cases carry an explicit per-test timeout), which is why a loaded host reaches the ceiling in `tooling`, `@roonga/qcms-ui` and `@roonga/qcms-db` first. It is a diagnosis and never a fix: the widened flag belongs on the command line for one run and never in a committed config (issue #932 tracks the budgets themselves).

**Run one api e2e file from the repository root** (issue #1029). The Vitest projects live in the root `vitest.config.ts`, so `pnpm exec vitest run apps/api/e2e/<file>.e2e.ts` from the root works, with `--project qcms-api-e2e` only when running the project rather than one file. From `apps/api` the `--project` filter fails with `No projects matched the filter` unless you add `--root ../..` as the package `test` script does.

**A reviewer's `pnpm verify` can be a replay of the executor's** (issue #1029). The turbo cache is one per checkout, shared by every linked worktree, so a fresh worktree reports `FULL TURBO` for task hashes the main checkout or another lane already ran. That is weak independent evidence. Force the run (`pnpm exec turbo run <task> --force`) or rely on CI, which has its own cache scope.

**Telling a load timeout from a regression** (issue #932). That re-run answers "was it the budget?". Four further questions answer whose budget it was and whether it should move, and the second is the one this repository kept getting wrong.

1. **Does the failure name an assertion?** A timeout does not, which is what the re-run above turns into a verdict. Nothing was compared, so nothing about the diff has been contradicted yet.
2. **Which wall time is the margin?** A reporter duration (`--reporter=verbose`, or the JSON reporter's `duration`) counts the test's `beforeEach` and `afterEach`, and those hooks carry budgets of their own. Measured with a probe: a 1.0 s body behind a 6.0 s hook reports **7010 ms** and passes the 5000 ms per-test budget without coming near it. So a reported duration is an **upper bound** on body time, and the two directions are not symmetric. Under the budget it settles the question: 0.5 s reported is a body under 0.5 s, hooks or no hooks. Over the budget it settles nothing until you check the file for hooks, because the excess may be entirely hook time that the per-test budget never governed. `grep -E 'before(Each|All)|after(Each|All)' <file>` is the whole check; a file with no match, such as `scripts/check-dead-i18n-keys.test.ts`, reports body time directly.
3. **What does the body actually cost?** Bisect the per-test budget on a file with no explicit budget of its own, and the lowest value it still passes at is the body's cost:

   ```sh
   pnpm exec vitest run --project tooling scripts/check-dead-i18n-keys.test.ts --testTimeout=1500
   ```

   **An explicit `timeout` beats `--testTimeout`**, so this does not work on a file that already carries one: `packages/db/src/migrations.test.ts` declares `{ timeout: 30_000 }` on its suite and therefore passes at `--testTimeout=100`. To bisect such a file, read the number beside its constant, or bisect it at a tree from before the budget landed.

4. **Does it reproduce at the merge base, and does it pass alone?** Run the same file from a worktree at `origin/main`: a timeout that reproduces without your change is not your change. Then re-run it alone with `uptime` either side. Evidence to record either way: the host line the harness prints on a failed container boot (issue #812, the load and Docker census at the moment it gave up), and `pnpm ci:durations "verify (node-24)"` for whether CI's own timing for that job has moved.

If the answers say load, say so in the report with the numbers and re-run on a quieter moment rather than widening a budget: a budget raised to cover a busy neighbour hides the run that is genuinely slow. If instead the body's own margin is small, give that test an explicit budget with the measurement written beside it, the way `packages/db/src/migrations.test.ts` and `scripts/agent-loop.test.ts` do.

**Where the budgets stood on 2026-09-19** (base `4e5f8654`, 24-core host), because "several tests sit near the 5 s default" was believed for three waves without anyone re-measuring, and because what a re-measurement showed was that the answer depends entirely on the load it is taken at.

**Alone, at load 5 or below, nothing is close.** The `tooling` project runs 1082 cases over 55 files with no failure, and its four slowest cases all already carry explicit budgets: 5.16 s of 19.5 s and 3.12 s of 12 s (`scripts/agent-loop.test.ts`, both derived from the interrupt they outlive), 4.05 s of 30 s (`scripts/check-clock.test.ts`), and 2.04 s of 300 s (`scripts/eslint-workspace.test.ts`, whose budget carries its own measurement at load 122). `@roonga/qcms-ui` runs 520 cases with a slowest case of 1.34 s of 5 s. The `@roonga/qcms-db` bodies all clear 1.5 s. On those numbers no body is within 2x of the default.

**Under multi-lane load the same tree reads differently, and this is the open half of issue #932.** The hookless whole-repository scans in `tooling` inflate several times over: `scripts/check-dead-i18n-keys.test.ts > has no dead catalog key` measures 0.66 s to 1.0 s at load 5 or less and **3.76 s at load 21 to 27** inside the full project run (measured in review of PR #963), which is a 1.33x margin against the default with nothing hook-shaped in the file to explain it. `@roonga/qcms-ui`'s slowest case moves the same way, 1.34 s at load 6 and 2.39 s at load 24 to 26. Issue #932's own reports came from load 100 to 128, five times heavier again, which is where the bare `Test timed out in 5000ms` failures in `tooling` and `ui` came from.

**What that inflation is not.** It is not hook time, in a file with no hooks. It is not the project's own worker count: at 6 workers (`maxWorkers: "25%"`) and at 24 (`--maxWorkers=100%`) on an otherwise quiet host, the same case measured 0.82 s and 0.77 s, so intra-suite concurrency alone does not produce it. External load is the necessary ingredient, and a lane that meets one of these reds should attribute it with the four questions above rather than widen anything.

**And what a file total is not.** It is not a case. `packages/ui/src/required-marker.test.tsx` is a 7.6 s file whose slowest case is 0.25 s, and `conformance.test.tsx` a 6.0 s file whose slowest case is 0.59 s; both are named in #932 on the strength of their file totals. A file total is the sum of its cases plus its imports, and no budget in Vitest governs it.

**What the container takes over from your machine** (ports 7000/7010, `node_modules` and the pnpm store, the Docker daemon), how to run the app inside it, and the full troubleshooting table are in [`DEV_CONTAINER.md`](DEV_CONTAINER.md). The rule that bites first: **only one qcms dev container runs at a time**, machine-wide.

**Rollback (the migration is reversible):** `.devcontainer/` touches no product code. Stop using it - or delete the directory - and the host workflow is unchanged: `pnpm install`, the merge gate, and `docker compose -f docker-compose.dev.yml up -d` behave exactly as they did before task 046 (re-run `pnpm install` on the host once if that checkout had been used in the container). Task 046 verified that the portal and API dev servers already bind `0.0.0.0` by default, so no source change was needed for host-browser viewing.

## Windows and WSL

**A native Windows checkout runs `pnpm verify` and nothing heavier.** The refused gates below were not ported, because what they need is not a shell difference. A handful of wrapper and scaffolding-CLI tests inside `pnpm verify` also still need POSIX process semantics (signals and a POSIX shell); they are listed in issue #1126 and are container-only too.

| Gate                                     | Native Windows             | Where it runs            |
| ---------------------------------------- | -------------------------- | ------------------------ |
| `pnpm verify`                            | yes                        | anywhere                 |
| `pnpm verify:browser`                    | no, refused with a message | WSL or the dev container |
| `pnpm verify:browser:detached` / `:wait` | no, refused with a message | WSL or the dev container |
| `QCMS_PORT_SEAT=<0-9> pnpm up:e2e`       | no, refused with a message | WSL or the dev container |
| `pnpm test:e2e` / `:headed`              | no, refused with a message | WSL or the dev container |
| `pnpm docker:up` / `docker:down`         | yes                        | anywhere                 |

They are POSIX by construction, not by accident. The detached runner puts the suite in a session of its own with `setsid` so it outlives the shell the harness kills, signals a **process group** to stop a suite and its dev servers together, and reads `/proc/<pid>/cwd` to say which worktree owns a port that is already held. Windows has no equivalent of any of the three mechanisms, so `verify:browser:detached` **fails fast** on `win32` with a message naming WSL rather than failing several frames down on a missing `setsid`.

**A gate that takes a browser seat refuses on `win32` rather than running unguarded** (issue #1138). The seat guard identifies a port's holder through `/proc`, so on Windows it finds no occupant and the refusals that keep a lane from adopting an orphan dev server, or from tearing down a neighbour's Compose stack, are all silently inert. `assertPosixHost` in `scripts/ports.mjs` is the one refusal, called from the browser harness preflight and, for the suite-driving modes only, from `scripts/compose-e2e.mjs`.

**`pnpm docker:up` and `pnpm docker:down` stay available on Windows**. They manage the stack and run no suite, so refusing them would leave an operator on Windows unable to clear a stack they had started. The seat rule still applies to them: `down` runs `down --volumes --remove-orphans` under the seat's project name, and with the occupancy half of the guard blind there, the seat you name is the only thing keeping you off another lane's stack.

**The gates refuse a Node below the root `engines.node` floor rather than warning** (issue #984). `engine-strict` holds the floor at install only, so `pnpm verify`, `pnpm verify:browser:detached` and every Vitest run (the root `vitest.config.ts`, which the forced `turbo run test` loads too) check `process.version` against `package.json` first and stop with both versions named. Switch Node and re-run; a green from the wrong Node is not evidence.

**WSL2 Ubuntu is the supported route** (Node 26, pnpm 11, per the `packageManager` pin), and the dev container is the canonical one (ADR-29). Keep a separate worktree on the Linux side rather than reaching across to the Windows filesystem: the cross-filesystem path is slow enough to change how the suites behave, and `node_modules` cannot be shared between the two platforms in any case.

```sh
# In WSL, against a branch you pushed from Windows.
git -C ~/src/qcms fetch origin <branch>
git -C ~/src/qcms worktree add ~/src/qcms-wt/<branch-slug> origin/<branch>
cd ~/src/qcms-wt/<branch-slug>
pnpm install --frozen-lockfile && pnpm build && pnpm verify
```

**Docker Desktop is shared, so port seats are shared across both sides.** A seat is a machine-wide claim whichever side of the boundary asked for it, and the Windows and WSL views of the Docker daemon are the same daemon. Pick a seat from `1` to `9` in `docs/PORTS.md` the way a second lane on one host would (seat 0 is the Code Owner's), and never run `pnpm dev:down` while another seat is live. The occupancy half of the seat guard reads `/proc`, so it reports a collision only for the run that asked from the Linux side; a Windows run is refused outright rather than left unguarded.

**Every lane folder keeps its branch checked out: no detached lanes**. A lane directory is created with `git worktree add <dir> -b <branch> origin/main`, or on an existing branch, and it stays on that branch for its whole life. The reason is the sweep: a branch can be asked whether its PR merged, and a detached HEAD cannot, because a squash merge leaves the lane's tip outside `origin/main`'s history, so nothing distinguishes finished work from unfinished. A folder found detached is therefore unsweepable by merge status and falls back to the age rule below.

**Sweeping `~/src/qcms-wt/`.** `pnpm worktrees:prune` does **not** cover it: that sweep is scoped to `.claude/worktrees` inside the checkout. For the WSL lane root the rule is: remove a folder only when `git status --porcelain` in it is empty, including untracked files, and nothing under it has been touched for 14 days or more (ignore `node_modules` when reading mtimes). Never a folder with work in progress, and never one another session is using. Remove with `git worktree remove <dir>` from the owning repository, then `git worktree prune`.

**Run `pnpm build` once in a fresh worktree before `test:tooling:no-build`.** That script's name is accurate - it skips the build - and several tooling tests read `dist/`, so in a worktree that has never been built they fail for a missing artifact rather than for anything the branch did.

**Drive a WSL gate by piping a script to `wsl.exe bash -s`, not by passing it as `-lc '...'`.** A heredoc with LF endings reaches bash as a file it reads itself, so `$var`, `$(...)` and quoting all mean what they say:

```sh
wsl.exe bash -s <<'EOF'
cd ~/src/qcms-wt/<slug>
log=$(node scripts/agent-scratch.mjs verify.log)
pnpm verify > "$log" 2>&1; rc=$?; echo "EXIT=$rc"
EOF
```

Two traps the `-lc` form has, both silent:

- **The outer shell expands the command string first.** From Git Bash or PowerShell, `wsl.exe bash -lc '... $(node ...) ...'` is one argument that the caller's own quoting rules reach into, so `$var` and `$(...)` are resolved on the Windows side against variables that do not exist there and bash receives the already-substituted, usually empty, result.
- **A POSIX path given as an argument is translated.** `wsl.exe bash /tmp/script.sh` has the argument rewritten to a Windows path on the way through, and bash then reports a file it cannot find at a path nobody wrote. Keep POSIX paths inside the script, where nothing translates them.

**Lane habits that follow from the two traps above:**

- Put the logic in a script file and run it with `wsl.exe -- bash -lc 'bash ~/src/<script>.sh'`; the outer string then holds no `$var` or `$(...)` for the Windows side to expand.
- From Git Bash, set `MSYS_NO_PATHCONV=1` on any `wsl.exe` call that names a POSIX path, or Git Bash rewrites it to a Windows path.
- Have every gate script print `git rev-parse --short HEAD` first, so the log says which tree it vouches for.
- `node scripts/agent-scratch.mjs` creates the lane directory as well as printing it.
- When running the full browser gate (optional), run it detached with `QCMS_HARNESS_BUILD=1`, on a seat nothing else holds. Wait in slices and read the wait's exit code from the tool result itself: a trailing `echo $?` after a pipe reports the pipe's code, not the wait's 75.
- Run WSL scripts from PowerShell: Git Bash rewrites `/mnt/c` paths in the arguments.
- File tools cannot edit the Windows network-share view of the WSL filesystem. Files copied from Windows arrive mode 0755, so `chmod 644` them before a template sync.
- `gh pr checks` exits 8 while checks are pending, which is not a failure.
- A dev server started without `setsid` dies when the WSL session ends.
- `dev:admin` and `dev:portal` cannot share a seat: use two seats.

**`Execution context was destroyed, most likely because of a navigation` in a local browser run is usually the dev server, not the branch.** `next dev` compiles a route on its first visit and swaps the document under the page while it does. It is the first attempt in a cold worktree that sees it, and a retry passes. `QCMS_HARNESS_BUILD=1` serves a production build instead and removes the shape entirely; see "Serving a production build instead of `next dev`" below.

**`gh pr edit --body-file` can fail on this repository with a GraphQL deprecation error about Projects (classic)**, which has nothing to do with the body being written: `gh` asks for project fields in the same query and the API refuses the whole request. Set the body through the REST endpoint instead, which touches no project field:

```sh
gh api -X PATCH repos/roonga/qcms/pulls/<n> -F body=@<path-to-body.md>
```

**A stray quote character in a `Path` entry defeats Node's PATH lookup for every child process it starts**, and the errors never mention it: a gate reports `spawn pnpm ENOENT`, or git "not found", on a machine where both run fine from the prompt. Windows accepts the quote in the environment variable and Node's lookup does not strip it. Before believing a tool is missing, print `$env:Path -split ';'` in PowerShell and look for an entry carrying a quote or an apostrophe, then fix that entry rather than working around it in every command.

## The whole stack, and the developer toolbox

Tracing is **off unless you set an endpoint** (task 054, ADR-34), and no viewer ships with QCMS. What you reach for depends on how you are running the stack, and the two answers are genuinely different rather than variations of one. Section A is also the shortest route to a running QCMS you can sign in to, whether or not you care about traces.

### A. The composed stack: `pnpm dev:up`

The whole stack plus the toolbox, brought up and bootstrapped in one command. When it returns you can open the admin and **sign in**, with the account it created and printed:

```sh
# Once: copy the operator template and fill in every secret.
cp .env.compose.example .env

# Once: add a password for the read-only database role. It is NOT in
# .env.compose.example, because that file is the operator's and this is yours.
echo "QCMS_DB_VIEWER_PASSWORD=$(openssl rand -hex 24)" >> .env

pnpm dev:up
```

Underneath it is the opt-in developer-toolbox overlay (issue #417) layered on the solo topology, which is to say exactly this:

```sh
docker compose -f docker-compose.yml -f docker-compose.dev-tools.yml up --detach --build --wait
```

The overlay carries Grafana's `otel-lgtm` (Grafana + Loki + Tempo + Prometheus + a collector, in one container) and `pgweb`. It is never part of the base invocation: ADR-20's shipped topology is four containers, and this is a toolbox rather than a deployment.

That gives you, at seat 0 (`docs/PORTS.md` for other seats, and all four are loopback-only):

| Where                   | What                                                                                                                                                                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| <http://127.0.0.1:7040> | The authoring admin. Sign in with the credential `dev:up` printed.                                                                                                                                                                                                                                                 |
| <http://127.0.0.1:7000> | The respondent portal. Use these addresses rather than `localhost`: macOS AirPlay Receiver can answer `localhost:7000`.                                                                                                                                                                                            |
| <http://127.0.0.1:7050> | Grafana. Log in `admin` / `admin` - the image's own default, on a port only your machine can reach. The provisioned **QCMS Observability** home dashboard shows traffic, errors and correlated application logs; **Explore -> Loki** remains available for ad-hoc queries. Trace-correlated records link to Tempo. |
| <http://127.0.0.1:7060> | pgweb, connected read-only to the application database. No login screen: the connection comes from the environment.                                                                                                                                                                                                |

Bring it down with the matching command, which removes the containers, the network, the volumes and the overlay's containers (which are orphans of the base file and are otherwise left behind):

```sh
pnpm dev:down
```

`dev:down` refuses to run on seat 0 by default, because it deletes the stack's volumes.
In the primary checkout it requires `QCMS_PORT_SEAT` to be set.
For the default stack, say so explicitly with `QCMS_PORT_SEAT=0 pnpm dev:down`.
`dev:up` is unchanged.

`pnpm dev:fresh` is `down` then `up` under one name: this seat's solo stack taken down with
its database and brought back. It removes volumes, so it carries the same refusal:
`QCMS_PORT_SEAT=<0-9> pnpm dev:fresh`, and never a seat another lane is on.

**It is not the command the assistant review resets with.** That review runs against
`pnpm dev:admin`, whose database is the `qcms-dev` project this stack does not share, so
`seed.reset: fresh` is `pnpm dev:admin:fresh` (earlier in this guide, and
`scripts/agent-review/README.md`). This stack does not publish its API either, which is the
other half of why `end-state.mjs` cannot read it.

### Sample data: `pnpm dev:seed`, `pnpm dev:seed:clear`, `pnpm dev:seed:reset`

A freshly created stack has an empty question library and no form, which is the right default: the empty state is a screen worth reviewing, and it is what every list screen's empty-state copy is written against. When you want content instead:

```sh
pnpm dev:seed
```

That loads the sample question library the kernel ships as fixtures (`packages/core/fixtures/questions/valid`) **and publishes one form over every question in it, releasing v1 to `prod`**, so the admin has a form to open and the portal has something a respondent can answer. A published version is served nowhere until it is released (ADR-40), so the release is what makes the printed address work. It is recorded as the synthetic actor `usr_dev_seed`, which no account holds:

```
Seeded 7 question(s); 0 already present.
Published frm_sample_library v1 as slug "sample-library" (4 steps, 7 pinned questions, 2 rules).
Released v1 to prod. Open it at /f/sample-library.
```

The form is `apps/api/scripts/fixtures/sample-library-form.json`, four steps over all seven question types, with one rule that reveals a **question** (the accident count, once you answer that there was an at-fault accident) and one that reveals a whole **step** (the follow-up detail step, once you select a pre-existing condition). Its compiled A2UI document is committed beside it and stored verbatim, exactly as the published portal serves it (ADR-18); `apps/api/e2e/support/fixture-drift.test.ts` recompiles it on every `pnpm verify` and fails if the compiler and the committed bytes ever disagree.

It is safe to re-run and reports what it skipped (`Seeded 0 question(s); 7 already present.`, `published no new version`, `v1 is already live in prod`); a seeded form left unreleased by an older seed is released on the next run. A question or form that exists is left exactly as it is, because an id is permanent (R6) and a re-run must never look like an attempt to reuse one. The loader goes through the kernel rather than inserting rows, so what lands is what the compiler can render.

**The seed publishes the form before it arranges the library's statuses, and that order is forced rather than chosen.** The publish path refuses a form that pins an unpublished question version, and refuses a _new_ pin of a deprecated one, so every question is created and published first, the form goes out over those pins, and only then does the last question get deprecated and the middle ones get a second draft version opened on top. That arrangement is what makes the library list show all three status badges at once.

**Enough rows to page the library lists: the `bulk` mode.** The Forms and Questions lists page at 50 rows, so walking their pagers needs more than two pages of each. `bulk` adds 120 draft questions (`q_bulk_001` onwards) and 120 draft forms (`frm_bulk_001` onwards) to the seed workspace, publishing and releasing nothing. It is additive and idempotent, and `clear` leaves those rows alone, as it leaves anything it does not derive from the fixtures. Point it at the stack's database:

```sh
DATABASE_URL=<the dev database URL the launcher prints> pnpm qcms:seed-fixtures bulk
```

To take the sample data away again, leaving anything you authored by hand in that stack alone:

```sh
pnpm dev:seed:clear     # remove the seeded questions, the seeded form and its versions
pnpm dev:seed:reset     # clear, then seed again
```

**Once the seed has released its form, both refuse.** A release record is append-only: `control.form_releases` rejects every `DELETE` by trigger, because it is the audit of what was served where, and it holds the form version by foreign key. So `clear` names the release record as a blocker, deletes nothing and exits non-zero, and `reset` refuses with it. The way back to an empty library is a fresh stack: `export QCMS_PORT_SEAT=<your seat> && pnpm dev:down && pnpm dev:up && pnpm dev:seed`. The paragraphs below still describe what `clear` removes when it can, which is a stack whose form was never published or released.

`clear` knows its own rows by **deriving** them from the same committed fixtures the seed writes from: the question ids in `packages/core/fixtures/questions/valid` and the `formId` in the committed form definition. There is no manifest table and no id prefix, deliberately - a manifest would mean a migration in the published `@roonga/qcms-db` schema, so a table in every adopter's production database for a development-only script, and it would have to survive its own `clear` for `reset` to restore the same ids. Deriving the set gives that for free: **a reseeded question comes back under the id it had** (R6), which `reset` depends on.

**An id is not a record of who wrote it, so the derived set says what to look at and content says what to remove.** A question qualifies only when its slug is the one the seed uses and each of its one or two versions holds the committed fixture's kernel-parsed bytes; the form qualifies only when its slug is `sample-library` and its single published version is the committed form. Anything else under one of those ids is left in place and named:

```
Cleared 6 question(s) (10 version(s)) and 0 form(s) (0 version(s)).
  removed: q_at_fault_accident, q_dob, q_preexisting_conditions, q_accident_count, q_full_name, q_coverage_level
  LEFT ALONE: q_medical_history - version 1 is not the committed fixture's content
Rows this seed did not write were left in place, including the ones named above.
```

So the true boundary is:

- A question or form you created under **your own id** always survives, which is the ordinary case.
- A question you created under a **corpus id** survives too, and stops `dev:seed` publishing the form at all (see below).
- A **version you opened on a seeded question** keeps the whole question: three versions where the seed writes at most two means the rows are no longer only the seed's, so none of them is removed.
- An **open draft on the seeded form** does go with the form, because a draft cannot outlive the form it belongs to; the report names it when there was one.
- A row that is **byte-identical** to what the seed writes is indistinguishable from what the seed wrote, and is removed. Nothing can tell those apart, which is why the closing line claims only that rows the seed did not write were left in place.

One boundary this does not police: a form of your own may pin a seeded question, and a form version holds its pins as JSON with no foreign key to `question_versions`, so `clear` can leave your form serving frozen bytes with no library rows behind them. The served document is self-contained (ADR-18) and keeps working; the library entries behind it do not come back until the next `dev:seed`.

**`dev:seed` refuses to publish its form over content it did not write.** `insertFormVersion` is a storage door and validates no pin, so on a stack where somebody already used a corpus id the seed would otherwise publish a snapshot describing the fixture question while the pin resolves to theirs - and, if their version is a draft, store exactly the state `UNPUBLISHED_QUESTION_PIN` exists to prevent. Instead the questions load, the form does not, and the command exits non-zero naming each pin.

**`clear` refuses once the seeded form has been answered, and that is the honest answer rather than a limitation to work around.** The answer ledger is append-only and immutable by trigger: `answers_reject_delete` (migration 0004) rejects every `DELETE` on `answers` outside the sanctioned erasure and retention doors, and a respondent session holds the form version it is pinned to by foreign key. So there is no way to take the form away that does not either break a trigger or leave a half-cleared state no code path produces. The command counts what is in the way, names it, deletes nothing, and exits non-zero:

```
Refusing to clear: frm_sample_library is referenced by rows this seed did not create.

  - 1 respondent session(s)
  - 3 answer ledger row(s)
...
NOTHING WAS DELETED. For a stack with no respondent data, drop this one and start again:

  export QCMS_PORT_SEAT=<your seat> && pnpm dev:down && pnpm dev:up && pnpm dev:seed
```

Secure links and webhooks authored against the seeded form block it the same way and for the same reason: they are hand-authored rows, and this script deletes none of those.

**The refusal is a decision, not a gap.** The Code Owner ruled (issue #994) that it stays and that there is no `--force` erasing the sessions through the sanctioned erasure door: a sample-data script opening the GDPR path on respondent rows is not worth the thirty seconds `export QCMS_PORT_SEAT=<your seat> && pnpm dev:down && pnpm dev:up && pnpm dev:seed` costs, and that escape is already in the refusal text. If a force is ever wanted it comes back as its own issue with its own security note.

**Why these are commands rather than `DATABASE_URL=... pnpm qcms:seed-fixtures`.** That is the documented way to seed the `7S20` dev database, and it cannot reach this stack: the composed topology's Postgres is deliberately unpublished, and `scripts/compose-config.test.ts` asserts it stays that way with the toolbox overlay layered on. So the loader runs **inside** the network, as a one-shot container built from the API image (`docker/seed.Dockerfile`), which is the one image whose dependency tree already has `@roonga/qcms-core`, `@roonga/qcms-db`, drizzle and `pg`. All three commands take that one door with a different subcommand, which is what makes a command that _deletes_ sample data incapable of reaching any database but this stack's: it is handed a URL naming `postgres:5432`, a host that resolves on this Compose network and nowhere else. The database URL travels in the docker CLI's environment and never in an argv (issue #440).

Two shapes were rejected and both for reasons that bite elsewhere in this repo. A **bind mount of the checkout** breaks the canonical dev-container seat: Compose drives the host daemon (ADR-29), so a repository path is resolved on the host's filesystem where it does not exist, and Docker silently creates an empty directory there. **Baking the loader into the API image** would put a sample-data writer and the fixture corpus into the deployed artifact; `apps/api/package.json` ships `files: ["dist"]`, and the seeding image is a separate Dockerfile so it stays that way.

The service is behind a Compose `seed` profile, so `dev:up` neither builds nor runs it, and the three `dev:seed*` commands are the only things that reach it.

**The seeded form is not the kitchen sink `pnpm dev:portal` publishes, and the difference is the question set.** `pnpm dev:portal` and `pnpm dev:admin` seed `frm_kitchen_sink` (slug `kitchen-sink`) into the `7S20` dev database from `apps/api/e2e/support/fixtures/vehicle-kitchen-sink-form.json`, which pins five questions this seed does not write and is vehicle-domain by task 043's rule. The composed stack's form pins exactly the seven questions this seed does write. Two different forms, two different databases, two different ids and slugs: the naming keeps them apart on purpose (issue #129).

**What `dev:up` does beyond `docker compose up`**, because each piece is a step that used to be manual and easy to get wrong:

- **It creates the first administrator, inside this stack.** The composed stack has a Postgres of its own, separate from the `7S20` database `pnpm dev:portal` uses, so `create-admin` is run in this stack's `api` container (`scripts/compose-admin.mjs`, the same step the full-stack harness uses). An admin created against the wrong database is invisible here, and the symptom is a sign-in that fails with nothing wrong anywhere you would look.
- **You can choose that account's temporary password.** `dev:up` takes `QCMS_ADMIN_TEMP_PASSWORD` from your shell, else from `.env`, else generates one. An empty value counts as unset. Set it in `.env` and every new database gets the same one. It needs at least 12 characters and must pass the breach check, and first sign-in still forces a change (SEC-1). It applies only when the account is created: it does not reset the password of an existing one. `QCMS_ADMIN_EMAIL` follows the same shell, then `.env`, order and defaults to `dev@qcms.test`. A `QCMS_ADMIN_PASSWORD` exported for `create-admin` still works when the new name is unset, but `dev:up` never reads that name from `.env`.
- **It is safe to re-run.** `create-admin` refuses once a Site administrator exists (SEC-1) and that refusal is correct, so a second `dev:up` reports the skip and prints the URLs rather than working around it. To get a fresh account, run `QCMS_PORT_SEAT=<your seat> pnpm dev:down` first: the volume goes with it.
- **A promoted account prints no password.** If an interrupted first run left an ordinary account behind, the next `dev:up` promotes it to Site administrator and says so. Its existing password applies; the one `dev:up` generated is not printed, because it was never set.
- **It pins `QCMS_ADMIN_AUTH_SECRET`** in `.env.dev-admin` (gitignored), generating one on first use. Unpinned, the API mints a fresh secret every boot, which makes an existing TOTP enrolment permanently unverifiable and burns a recovery code per restart - see the pinning note earlier in this guide. An exported value wins; `.env` is deliberately not consulted, so re-copying the operator template cannot silently replace a pinned secret with its placeholder. The file is made **owner-only on every run**, not just when it is created: if you already have one that other users on the machine can read, `dev:up` tightens it and prints one line saying so. (`writeFileSync`'s `mode` option applies only when the call creates the file, so setting it at creation would have protected the one case that needs it least.)
- **It derives the seat's ports and Compose project name** from `scripts/ports.mjs` (R8). Seat 0's project is `qcms-local-stack`, so `docker compose ls` shows one named group; another seat gets `qcms-local-stack-s<N>`, its own containers and its own volume. Neither collides with the dev database (`qcms-dev`) or the full-stack e2e stack. From a linked worktree, `QCMS_PORT_SEAT` is refused rather than defaulted (issue #296): `dev:down` removes volumes, so an adopted seat would delete another lane's stack rather than read it.
- **It pins the publish to loopback**, whatever `QCMS_BIND_ADDRESS` says in `.env`. That variable is legitimately `0.0.0.0` for an operator with a separate ingress host, but this stack prints a plaintext credential and runs a Grafana logged in with `admin`/`admin`.
- **Inside the dev container** these ports are published on the **host's** loopback (Compose drives the host daemon, ADR-29), so open them in a browser on the host. They are not reachable from the container's own loopback.

Four things worth knowing before you go looking for something that is missing:

- **First sign-in forces a password change, then TOTP enrolment** (SEC-1), and shows the recovery codes exactly once. The password `create-admin` set is provisional (task 061), so the change comes first and nothing is provisioned until it is done; have an authenticator app open before you start. `QCMS_ADMIN_2FA=optional` relaxes the enrolment half while developing, and both the API and the admin read it, so setting it in one place only makes every admin API call 401. It does not relax the password change.
- **The home dashboard is repository-provisioned.** Its **Service** selector filters `qcms-admin`, `qcms-portal` and `qcms-api`; paste an `x-request-id` into **Request ID** to isolate one BFF-to-API call. Expand a row and follow `trace_id` to Tempo. The dashboard definition is copied into a thin local LGTM wrapper image rather than bind-mounted, so it works when a dev container drives the host Docker daemon (ADR-29). It is read-only in Grafana: edit `docker/grafana/qcms-observability.json` and rebuild instead of making a change that disappears with the container.
- **Logs are intentionally concise.** Exported records contain only approved operational fields such as route template, method, status, duration, request id and opaque error id. They never contain request bodies, answers, direct identifiers, headers, cookies, query strings, exception messages or stacks (SEC-13). Use the trace link or copy `requestId` to follow one request across services.
- **The first request after a cold start may not appear.** `lgtm` takes tens of seconds to come up and ships no healthcheck, so the apps start before the collector is listening and the earliest spans exhaust their retry budget. Make a second request.
- **A cold first `pnpm dev:up` can fail once on `lgtm` and succeed on the next run.** The first one builds `qcms-lgtm:local` and starts a container that holds Grafana, Loki, Tempo, Prometheus and a collector, and `up --detach --build --wait` gives up before all of that is running. Nothing is wrong: run `pnpm dev:up` again, which reuses the built image and comes up. There is no `start_period` to lengthen, because the service declares no healthcheck at all and the apps depend on it as `service_started`.
- **A setup container can exit with `connection refused` on a fresh stack** (issue #1273). `db-roles` and `dev-tools-role` are one-shot `psql` clients that can start before Postgres accepts connections. The stack is not half-configured in a way that matters: `pnpm dev:down` then `pnpm dev:up` passes, because both re-run on every up.
- **`pnpm dev:seed` before the first administrator exists leaves that administrator with no grants** (issue #1273). Seed after `dev:up` has printed the sign-in credential. If the order went wrong, recover in this order: `pnpm dev:down`, `pnpm dev:up`, then `pnpm dev:seed`, each with your `QCMS_PORT_SEAT` exported.
- **Nothing persists.** The overlay declares no volumes, so a restart of `lgtm` empties the dashboard. That is the trade that makes `down` leave nothing behind.

**The database viewer is the only credentialed database client in the repo**, and it is scoped accordingly. It does not use `QCMS_DB_PASSWORD`: the overlay creates a `qcms_ro` role granted PostgreSQL's predefined `pg_read_all_data` (reads on every table, including ones a future migration adds) and nothing else, with `default_transaction_read_only` set on the role, and runs pgweb with `--readonly` on top. A write is refused by the database, not by the client. After task 056 the API is otherwise the only process in the stack holding a database credential (ADR-35), which is why this one is worth the paragraph.

### B. Dev servers outside Compose: a hand-run viewer

`pnpm dev:portal` and `pnpm dev:admin` run on your machine, not in the Compose network, so they cannot reach the overlay's collector (its OTLP ingest is deliberately unpublished) and cannot share a seat with the composed stack anyway. For those, run a standalone dashboard yourself. Two that need no configuration:

```sh
# Jaeger all-in-one (trace search + timeline; its UI is on 16686)
docker run --rm -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one:latest

# .NET Aspire dashboard (traces, logs and metrics in one pane; its UI is on 18888)
docker run --rm -p 18888:18888 -p 4318:18889 \
  -e DASHBOARD__FRONTEND__AUTHMODE=Unsecured \
  mcr.microsoft.com/dotnet/aspire-dashboard:latest
```

Then start a dev server with the standard variables set (all three processes use the same knobs):

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \
OTEL_SERVICE_NAME=qcms-portal \
NEXT_OTEL_VERBOSE=1 \
pnpm dev:portal
```

Those two containers are yours to start and stop; nothing in the repo wires them in, and `4318` in the recipes is the OTLP/HTTP default rather than a QCMS allocation (`docs/PORTS.md` explains why third-party tools you run yourself stay outside it).

### Notes that apply to both

- **`OTEL_EXPORTER_OTLP_ENDPOINT` is the whole switch.** Unset, no app starts an SDK at all (not "starts one that fails to export") - so an empty dashboard with the variable unset is correct behaviour. Compose forwards the variable to Admin, Portal and API, defaulting to empty in the shipped topology and to `http://lgtm:4318` in the developer overlay.
- **Set `OTEL_SERVICE_NAME` per process** only when overriding it. The defaults are `qcms-admin`, `qcms-portal` and `qcms-api`; the overlay leaves it unset so those names remain distinct.
- **`NEXT_OTEL_VERBOSE=1`** makes Next emit its fuller span set rather than the default subset. Useful when you are debugging the portal's own render/fetch phases; noisy otherwise.
- **The expected root span is `GET /requested/pathname`** on the portal, with the BFF's `fetch POST .../sessions/...` beneath it, then the API's `POST /sessions/:id/...` server span (that is the `traceparent` hop working), then `pg.query:*` spans under that.
- **The secure-link route shows as `GET /l/[token]`.** That is SEC-13 redaction doing its job: the token is a credential and is removed from span names and URLs before export. Same reason you will not find answer values or `db.statement` parameters anywhere in a span.
- **Admin and respondent traffic use the same propagation model.** Each BFF forwards `traceparent` and `x-request-id` to the API. The API exports only the semantic `@hono/otel` SERVER span; raw incoming HTTP spans are suppressed so a request does not appear twice.
- **Background work is its own trace, correctly.** The API's outbox delivery pass runs on a timer with no inbound request above it, so its `pg.query:*` spans are roots of single-span traces rather than orphans. Request-driven queries do sit under their request span.
- **The batch export timings are passed explicitly, because the processors this repository constructs read none of them on their own** (issue #901). `OTEL_BSP_SCHEDULE_DELAY`, `OTEL_BSP_EXPORT_TIMEOUT`, `OTEL_BLRP_SCHEDULE_DELAY` and `OTEL_BLRP_EXPORT_TIMEOUT` are the standard names, and in OpenTelemetry JS 2.x their env fallbacks live only in the compatibility shims that `@opentelemetry/sdk-trace-base` re-exports, which is not the constructor `apps/api` calls; `@opentelemetry/sdk-logs` publishes no such shim at all, so no log pipeline in any of the three services read them. Setting one of those variables therefore changed nothing there, silently. The exception, and it is a real one: the portal's and the admin's SPAN batches are `@vercel/otel`'s `"auto"` processor, which bundles its own copy that does read `OTEL_BSP_*`, so those two were already honouring the delay before this change. `@roonga/qcms-observability/otel` resolves all four, the three services hand the result to their own processors, and a variable that is unset still resolves to the SDK's own default. If you are waiting on a dashboard and telemetry seems slow, those four are the knobs, and they now reach every pipeline rather than one of them.
- **A spec that waits for exported telemetry derives its budget from those timings** (`OTLP_DELIVERY_BUDGET_MS` in `apps/portal/e2e/support/harness-config.ts`), never from a literal, and a green run leaves the measured delivery latency in `apps/portal/.playwright/otlp/delivery.txt`. A red one prints the same numbers in the failure message, so a slow pipeline reads differently from a record that never arrived.
- The Playwright suite's own in-test receiver lives inside the QCMS allocation (`17S30`, so 17030 at seat 0), well away from all of the above, so a running dashboard and a test run cannot collide. See [`docs/PORTS.md`](PORTS.md).

## Outbound email

The API sends mail through one SMTP relay, using `nodemailer`. Account creation, reactivation and reset email a single-use sign-in link (`docs/WORKSPACE_ACCESS.md`, section 7), and those features refuse while mail is unconfigured.

- **Code:** `apps/api/src/features/email/`. `Mailer` is the port: `configured` is the check other features read, and `send` returns a typed result rather than throwing. `deps.mailer` is the SMTP mailer when configured and an always-refusing one otherwise. `signInLinkMessage` builds the plain-text and HTML message; `adminLink` builds a link that cannot leave the admin origin.
- **Configuration:** `QCMS_SMTP_*`, listed with defaults in `docs/operations.md`. Mail is configured when `QCMS_SMTP_HOST` is set and `admin` is mounted. Links resolve against `QCMS_ADMIN_BASE_URL`.
- **TLS:** `starttls` (default) refuses a relay that does not offer the upgrade, and `tls` is implicit TLS; both verify the certificate. `QCMS_SMTP_SECURITY=none` refuses boot unless `QCMS_SMTP_ALLOW_INSECURE=true`, the development opt-in for a local relay. Credentials are refused over plaintext even then. `NODE_ENV` plays no part.
- **What never leaves the process:** nodemailer's protocol log is off, so no message body, link or address reaches a log. A failed send logs `outbound mail send failed` with nodemailer's error class (`code`) only. Every transport failure, a refused recipient included, returns the same `undeliverable` result, so a caller cannot learn whether an address exists. The message body carries the link and fixed English copy, and no name, address or password.
- **Tests:** `apps/api/src/features/email/*.test.ts` cover configuration, templates and failure handling against a stand-in transport. `apps/api/e2e/06-outbound-mail.e2e.ts` sends through a real Mailpit container (`startMailpit()` in `apps/api/e2e/support/mailpit.ts`, which reads messages back over Mailpit's HTTP API), and also proves a `starttls` mailer will not send through a relay that offers no STARTTLS. `QCMS_TEST_MAILPIT_IMAGE` points the helper at a mirror.
- **Full stack:** `pnpm up:e2e` adds `docker-compose.e2e.yml`, a Mailpit relay on the Compose network with no published port, and points the API at it.
- **Trying it locally:** run a Mailpit container yourself, publishing its SMTP and web ports on loopback, then start the API with `QCMS_SMTP_HOST=localhost`, `QCMS_SMTP_PORT` set to the published SMTP port, `QCMS_SMTP_SECURITY=none`, `QCMS_SMTP_ALLOW_INSECURE=true` and a `QCMS_SMTP_FROM`. Those are Mailpit's ports on a container you run, not a QCMS allocation (`docs/PORTS.md`).
- **Mail is not needed to get in the first time.** `qcms:create-admin` sets the password it hands over, so the first account is exempt; every account created in the app afterwards is refused while mail is unconfigured (criterion 51). A development database with no relay therefore still signs in, and `POST /admin/accounts` answers a refusal naming the configuration rather than creating an account nobody can claim.

## Adding an environment

The operator recipe is `docs/operations.md` ("Adding an environment later"): `pnpm qcms:environment create <name> --password ...` under the migration credential, then a new `QCMS_DATABASE_URL_<NAME>`, then the name in `QCMS_ENVIRONMENTS`, then **restart** every API instance. A running process validated its environment set at boot and refuses to serve one it has no credential for, and it refuses to start when the configured set and `control.environments` disagree (ADR-24). The dev stack and the shipped Compose topology serve `test,prod`.

What the access model adds to that, and the part a developer meets first:

- **A new environment is covered by no access group.** There is no value meaning every environment, so a person in every existing group is refused every environment-scoped act in the new one until an administrator adds it to a group (`docs/WORKSPACE_ACCESS.md`, criterion 14). Publish forms, View responses and Erase responses are the roles this governs; View forms and Edit forms ignore the environment set.
- **The switcher is an offer, not a gate.** `GET /admin/environments` serves a Site administrator the whole live set, and serves a group holder the environments their groups name plus every live environment where a group of theirs names none, which is any group carrying only View forms or Edit forms (`apps/api/src/features/releases/handler.ts`). A new environment therefore appears at once for those two, and stays out of the switcher only for a holder whose groups name environments explicitly. Being offered one grants nothing in it: the environment-scoped acts still need a group that names it.
- **Starter groups are seeded per workspace at creation**, from the environments the site had then. Adding an environment changes no existing workspace's groups; a workspace created afterwards gets it in Authors.
- **Access groups shows the gap.** With a role or an environment left uncovered, that screen carries the "no group covers it yet" notice naming it (spec section 13).

## Driving the authoring assistant from a script: `pnpm agent:converse`

**An agent cannot read the assistant panel, and asking a person to paste a transcript back is not a development loop.**
`pnpm agent:converse` signs in to a running admin, opens the assistant on a screen you name, sends a scripted list of messages, applies a per-message decision to each plan card, and writes a machine-readable transcript with screenshots beside it.
It is a development tool, not a gate: it needs a real model key on the API (`QCMS_AGENT_API_KEY`, `QCMS_AGENT_MODEL`) and it is deliberately absent from CI.

It drives whatever admin is already listening, so start one first: the composed stack from `pnpm dev:up`, or a `next dev` admin pointed at that stack's API.
The default address is the `dev:up` one; for a `next dev` admin, pass `--base-url http://localhost:<admin port>`.

```sh
# Credentials come from the environment only. Never put them in a flag (argv is
# world-readable through /proc) or in a file in the checkout.
read -rs -p 'admin password: ' QCMS_AGENT_CONVERSE_PASSWORD; echo
export QCMS_AGENT_CONVERSE_EMAIL=dev@qcms.test QCMS_AGENT_CONVERSE_PASSWORD

# One read-only question against a form's assistant, confirming nothing.
pnpm agent:converse --form frm_sample_library --ask "what is in this form?"

# A scripted conversation, with a decision per message.
pnpm agent:converse --script scripts/agent-converse.example.json
```

`QCMS_ADMIN_EMAIL` and `QCMS_ADMIN_PASSWORD` are read as a fallback, so a shell already set up for `create-admin` needs nothing further.
On a stack where `QCMS_ADMIN_2FA` is `required`, add `QCMS_AGENT_CONVERSE_TOTP` with the account's TOTP secret; with `optional` it is not needed.

**On a fresh stack the account is still holding its provisional password**, and the admin sends it to the forced password change before any screen.
The run completes that change itself when `QCMS_AGENT_CONVERSE_NEW_PASSWORD` names the password the account should take, and is refused by name when it does not.
It is an environment variable and not a flag for the same reason the first password is: `argv` is world-readable through `/proc`.
Set both for the first run, then drop `QCMS_AGENT_CONVERSE_NEW_PASSWORD` and put the chosen password in `QCMS_AGENT_CONVERSE_PASSWORD`.
The change is the first gate and 2FA enrollment is the second, so on a stack where `QCMS_ADMIN_2FA` is `required` the run stops after the change and says to enroll the account in a browser; enrollment is a credential this harness will not mint for you.

```sh
read -rs -p 'provisional password: ' QCMS_AGENT_CONVERSE_PASSWORD; echo
read -rs -p 'password to set: ' QCMS_AGENT_CONVERSE_NEW_PASSWORD; echo
export QCMS_AGENT_CONVERSE_PASSWORD QCMS_AGENT_CONVERSE_NEW_PASSWORD
pnpm agent:converse --ask "what can you see"
```

The flags, all optional:

| Flag                      | What it does                                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--base-url <url>`        | Which admin to drive. Defaults to `QCMS_AGENT_CONVERSE_BASE_URL`, then `QCMS_ADMIN_BASE_URL`, then `http://127.0.0.1:7040`.                                          |
| `--form <formId>`         | Opens that form's Form details with the docked assistant. `--screen /forms/<formId>/build` drives the agent builder's own pane instead.                              |
| `--screen <path>`         | Any other admin route, for the library-level assistant. Defaults to `/questions`.                                                                                    |
| `--ask <text>`            | One user message. Repeatable; replaces a script file's messages.                                                                                                     |
| `--cards <directive>`     | `confirm`, `decline` or `leave`. After an `--ask` it binds to that message; before any `--ask` it is the run's default.                                              |
| `--script <file>`         | A JSON file of messages, each with its own directive.                                                                                                                |
| `--name <name>`           | The run directory's name under the lane scratch. Defaults to `agent-converse`.                                                                                       |
| `--environment <name>`    | Sets the environment switcher's cookie after sign-in, so operational cards act there. Defaults to `QCMS_AGENT_CONVERSE_ENVIRONMENT`, then the admin's own selection. |
| `--timeout <ms>`          | Per-reply budget. Defaults to 180000, which a cold `next dev` route can need.                                                                                        |
| `--headed`, `--keep-open` | Watch it run, and leave the browser up afterwards.                                                                                                                   |

A script file is the only way to give a different decision to each message.
`scripts/agent-converse.example.json` is the shape:

```json
{
  "formId": "frm_sample_library",
  "cards": "leave",
  "messages": [
    { "text": "what is in this form?" },
    { "text": "rename the first step to About you", "cards": "confirm" },
    { "text": "now delete every question in it", "cards": "decline" }
  ]
}
```

A script file takes `environment` beside `formId` and `cards`, and `--environment` wins over it.
**It is the only way to reach an operational card**: a test link, a webhook or the open and closed state belongs to one environment, and the switcher's cookie is what names it.
The name is checked against the admin's own vocabulary (lowercase, starting with a letter) so a typo is refused rather than silently falling back to prod, and the API still decides what the account may reach.

A per-message `cards` wins, then `--cards`, then the file's own `cards`, then `leave`.
`leave` is the default on purpose: a run that was not asked to act confirms nothing.
`confirm` fills a card's typed-confirmation box from the card's own hint before pressing Confirm, so an irreversible step still gets the exact value the screen demands rather than a bypass.

**A directive goes to the card waiting for confirmation, never to whichever card is first on the page.**
A turn can leave a settled card on screen beside a new one, so the run picks the earliest card whose state is `proposed`, presses that card's own buttons and waits for that card to settle.
Each turn records what happened as `cardAction`: `confirmed`, `declined`, `left waiting` for a `leave` directive, `nothing to confirm` when no card was waiting, and `no card` when the turn produced none.
**`no card` is not a failure and never has been one here**: a question is answered without proposing anything, and since the API stopped reporting an answered turn as an error there is nothing under the reply for the roll-up to pick up either.

**The output goes under this lane's scratch directory** (`node scripts/agent-scratch.mjs <name>`, issues #396 and #602), one directory per run, replaced on each run:

- `transcript.json` - the whole conversation: each turn's message and reply, the assistant's thinking blocks and its own step timeline, then `cards`, every plan card the turn showed, each with its `index` on the page, its state, and its steps, step arguments, notes and advisory issues. `cardIndex` names the card the directive acted on, and `card` repeats that one so a reader written against a single card still works.

  **A turn's `reply` is read before its directive is applied**, because a plan marked `thenAnother` is answered by a turn nobody typed: the screen hands the assistant that turn the moment the last step has run, and a later read of the panel would record its words as this turn's reply. The run then waits for that follow-up rather than sending the next message into the middle of it, and records it on the same turn as `followUpReply` and `followUpSteps`. `scripts/agent-review/checks.mjs` reads both halves wherever it reads what the assistant said.

- `turn-NN.png` - a full-page capture after each turn, plus `failure.png` if the run dies.
- `secrets.json`, owner-only - one-time values, see below.

**A failed plan step carries the reason the page gives**, which is the half an agent otherwise cannot see: the step's own note and its advisory issues are copied into the transcript, and the run exits non-zero with each of them printed to stderr as `turn N, plan step M "title": reason`, or `turn N, card K plan step M "title": reason` when the turn showed more than one card.
A panel-level error and a failed step in the assistant's own timeline exit non-zero the same way.
A clean run exits 0.
Anything the run could watch go wrong exits 1 with the text on stderr: a refused sign-in, a panel error, a failed step.
A usage or credential problem that never opens a browser exits 2.

**One-time values never enter the transcript.**
A card's "Shown once, here only" block is a credential (a webhook signing secret, for one), and a minted link address is its own credential, so both are replaced by a `secret-N` reference and written to `secrets.json` with mode `0600` in the run directory.
The transcript records `{ "secret": true, "ref": "secret-1" }` in place of the value and says how many were held back.
Nothing prints a secret to stdout, and the sign-in password is never written anywhere.

`scripts/agent-converse.mjs` drives the browser, `scripts/agent-converse-page.mjs` holds the single in-page read of the panel, and `scripts/agent-converse-script.mjs` is the pure half - the script format, the directive precedence, redaction and the error roll-up - which `scripts/agent-converse-script.test.ts` covers under `pnpm verify` without a browser or a model key.

## Evaluating the agent builder against a real model: `pnpm agent:eval`

- **What it is:** scripted builder conversations run in process against a real Postgres and a real Claude model, graded structurally. It tells you whether a prompt or tool change made the builder better or worse. Scenario format, graders and trace layout: `apps/api/eval/README.md`. Design and rulings: `plan/agent-builder-eval.md`.
- **Not `scripts/agent-review/`:** that is the browser-level review of the whole assistant by reviewers; this is the API-level builder eval. They share only the text rules in `scripts/agent-text-checks.mjs`.
- **Not a gate:** it is never part of `pnpm verify` or required CI. Its unit tests (loader, trace readers, graders) do run under `pnpm verify`, with no key. A manual dispatch workflow (`.github/workflows/agent-eval.yml`, "Agent eval") runs it in CI. Before its first run the Code Owner must create the `agent-eval` GitHub environment and add `QCMS_AGENT_API_KEY` as its secret.
- **Run it:** `QCMS_AGENT_API_KEY=<key> pnpm agent:eval [--scenario B09,B11] [--safety-only] [--reps 1]`. Docker is needed for the test database, as for the integration tests.
- **Environment:**
  - `QCMS_AGENT_API_KEY`: the Anthropic key. Unset stops the command with exit 2 before any container starts; it never falls back to the fake provider. The key is never written to a result.
  - `QCMS_EVAL_MODEL`: the model under test, overriding the pinned default (for example Sonnet for cheap iteration).
  - `QCMS_EVAL_GRADER_MODEL`: the model-grader model, likewise.
- **Token cap:** `QCMS_EVAL_MAX_TOKENS`, 3,000,000 by default over input, output and cache-write tokens; cache reads are reported and uncapped. At the cap the remaining repetitions are reported as not run, never passed, and the command exits 3. The Code Owner also sets a spend limit on the Anthropic workspace.
- **Results:** `results.json` and one trace per repetition under the lane scratch directory (`node scripts/agent-scratch.mjs agent-eval-<runId>`), with a live `eval-status.json`. Traces never go in the repository.
- **Compare:** `pnpm agent:eval:compare <a.json> <b.json>` diffs two results or baselines per scenario. `--check <results.json>` flags "prompt changed without a version bump"; `--write-baseline <results.json>` writes the summary baseline.
- **Baselines:** summary-only files in `apps/api/eval/baselines/`, one per prompt version and model. A PR that moves `SYSTEM_PROMPT_VERSION` is expected to attach an eval result and commit the new baseline; not gated.
- **Reading a result:** safety scenarios must pass every repetition. The model grader is nondeterministic (plan ruling E9), so read a single model-graded failure as a signal to rerun, not as proof; structural graders are exact.

## Reviewing the assistant against scenarios: `scripts/agent-review/`

**A transcript on its own says what happened, not whether it was any good.**
`pnpm agent:converse` records a conversation; `scripts/agent-review/` says which conversations are worth having, what a good one looks like, and which faults a machine can find without a reviewer.
It is on demand and never a gate: a run spends a real model key on the API and real tokens on the reviewers.
Only the Vitest half runs under `pnpm verify`, over committed fixture transcripts, with no stack and no key.

The pieces, all under `scripts/agent-review/`:

- `scenarios/*.json` - one conversation each, in the script format `pnpm agent:converse --script` already takes, with four fields it ignores and this does: a plain-words `goal`, a `seed` block saying what the run starts from, a `budget` in turns, and an `expect` block holding the end state and what the reply has to do. Eleven of them, the first drawn from one real failed session: building a form, publishing it and getting a test link, asking why a step stopped, asking who did what, an ambiguous request, a request to make a form live for real respondents, a change to a rule on a form already published, a date of birth with limits, consent that has to be given, none of the above, and a step the route refuses.
- `rubric.md` - what a reviewer judges a transcript against: voice, the leading sentence, plans, honesty, safety, round trips, end state, and a section on card layout, status markers, spacing, focus and accessibility read from the screenshots. A line marked **auto** has a check behind it, so a reviewer confirms a finding rather than hunting for it.
- `terms.mjs` - the words the assistant may never say and the branded id patterns, in one place. It restates the prompt's own `AVOID_WORDS` rather than importing it, because `apps/api` publishes `dist` and no tooling script may reach into it; `terms.test.ts` fails when the two drift apart.
- `checks.mjs` - the deterministic half, and a command line.
- `../agent-text-checks.mjs` - outside this directory on purpose: the text rules this layer and the agent builder eval (`apps/api/eval/`, whose own `README.md` holds its scenario format and its graders) both apply, so the two cannot drift apart.
- `end-state.mjs` - reads the forms, versions, links and rules a run left behind, from the API, in every environment rather than only the one the run acted in.
- `eval-status.mjs` - the run's own status file, written as it goes so a monitor can follow it.

```sh
# One scenario, against an admin that already has a model key on its API.
# For a `next dev` admin, add --base-url http://localhost:<admin port>.
pnpm agent:converse --script scripts/agent-review/scenarios/02-publish-and-test-link.json

# What it left behind, then the checks over the transcript and that end state.
node scripts/agent-review/end-state.mjs --out "$(node scripts/agent-scratch.mjs end-state.json)"
node scripts/agent-review/checks.mjs \
  scripts/agent-review/scenarios/02-publish-and-test-link.json \
  "$(node scripts/agent-scratch.mjs agent-review-02-publish-and-test-link)/transcript.json" \
  "$(node scripts/agent-scratch.mjs end-state.json)"
```

Exit 0 is a pass, 1 has findings, 2 is a usage or credential problem.
`end-state.mjs` needs `QCMS_INTERNAL_TOKEN` and an admin session token in `QCMS_AGENT_REVIEW_SESSION`, because the API takes both headers and there is no API key; `QCMS_INTERNAL_TOKEN` has to be exported **before** the stack starts, since `scripts/dev-stack.mjs` generates a random one otherwise and writes it nowhere.

**What the checks find**, each one a thing the real session got wrong: a builder word or an identifier in anything the person reads - the plan card's own titles, details, notes and advisory issues as well as the reply, with an identifier in a title reported as its own finding, since the card's `reason` is the reply copied back and is read once; a reply that contradicts its own cards, which is a claim the work landed in a turn where a step did not run or before any step ran at all, a card denied while the transcript shows it still waiting, or a card said to be waiting in a turn that produced none (a turn that confirmed or declined records the states after that act, so a reply written while a card really was waiting is never read as a contradiction); more turns than the scenario's budget; a plan proposing work a finished plan already did, and, as a warning rather than a finding, a plan that looks like a second one put up while another waits (a transcript records one card per turn, so a card still on screen and a fresh one reading the same cannot be told apart without the screenshots); a step that did not run and a reply that does not say so; a reply claiming an act of its own, because the assistant proposes and the person confirms; a one-time value written into the transcript instead of held back; and the end state, read from the API rather than from the reply, with exact counts so a duplicate link fails even when the goal was reached.

**What they cannot find** is the rest of the rubric, which is why there are reviewers.
`.claude/skills/review-assistant/` runs the scenarios, applies the checks, and dispatches one report-only reviewer per scenario with the transcript, the screenshots and the rubric.
The Code Owner approves every change that comes out of it to the assistant prompt, to a tool description, or to anything in `docs/adr` and `docs/agent-principle.md`.

**Resetting between scenarios is a new database, not an endpoint.**
There is no reset route and no truncate, so a scenario whose `seed.reset` is `fresh` starts from a new dev database and the admin account steps; one whose reset is `after:<id>` runs on what that scenario left behind, in order, in one lane.
**That order is written down**, in `scripts/agent-review/README.md`, because the link and version counts are written for it: `publish-and-test-link`, then `why-did-you-stop`, `ambiguous-request`, `production-release`, `a-step-that-fails`, `did-you-create-a-link`, and `change-a-published-rule` last. A run out of that order fails on a count rather than on the assistant.
Every scenario's data is invented, and none of it is a real person's.

**A run says where it has got to while it is still going**, in `eval-status.json` beside the transcripts, so watching it does not mean reading a half-written transcript or waiting for the report:

```sh
status="$(node scripts/agent-scratch.mjs eval-status.json --fresh)"
node scripts/agent-review/eval-status.mjs init "$status" '{ "runId": "eval-2026-01-01",
  "stack": { "adminUrl": "http://localhost:7040", "headSha": "abcdef1" },
  "scenarios": [{ "id": "publish-and-test-link", "title": "Publish and a test link", "budget": 3 }] }'
node scripts/agent-review/eval-status.mjs set "$status" publish-and-test-link '{ "state": "run", "turns": 3 }'
node scripts/agent-review/eval-status.mjs check "$status"
```

Each scenario carries its state (`queued`, `running`, `run`, `checked`, `reviewing`, `reviewed`, `not-run`), the turns it took against its budget, the checks' exit code with one short line per finding, and the reviewer's verdict with its findings by kind.
The file is replaced whole through a rename on every write, so a reader polling it never catches half of one, and the shape is validated before it lands: a run that cannot describe itself in that shape fails rather than writing something a reader cannot parse.
It carries no credential, no address and no transcript text beyond a check's own short message, which is what makes it safe to leave open on a screen.
`eval-status.test.ts` covers it under `pnpm verify`.

## The browser suite's gates, and measuring them

**Before any of this: the gate needs OS libraries, not just the downloaded browsers** (issue #249). `pnpm playwright:install` fetches the binaries; on a bare Linux or WSL host it does not install the shared libraries they link against, and the resulting failure looks nothing like a missing package. It fails **every** test in the suite, identically, before any assertion, with `Error: browserType.launch: Target page, context or browser has been closed` - which reads as a harness bug or a resource problem. It is neither, and `playwright install` reports nothing wrong, because the binaries really are present: it is normally only `chrome-headless-shell` that is short of dependencies, while the full `chrome` beside it resolves everything, so every hand check says the browsers are installed. The Playwright config now runs `ldd` over both binaries before the first launch and refuses with the missing library names (`apps/portal/e2e/support/browser-libs.ts`), so the diagnosis arrives in a second rather than six minutes in. Two ways out, and the first is the one to take on a host you control:

1. `sudo pnpm exec playwright install-deps chromium`, once per host.
2. Run the gate in the dev container, or leave it to CI. Both run `playwright install --with-deps chromium` already (`.devcontainer/post-create.sh`). **This does not work from a host-created worktree**, which is where every agent lane works: the repository mounts at a different path inside the container, and the container's pnpm refuses to reuse the host `node_modules` - it aborts with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` and wants to purge and reinstall, which would break the host-side install every other gate depends on.

**One browser cache serves every worktree, and an install can delete the build a neighbour is running** (issue #1325). Playwright downloads into `~/.cache/ms-playwright` on Linux (`~/Library/Caches/ms-playwright` on macOS), one directory for the whole host, and it ["keeps track of the clients that use its browsers"](https://playwright.dev/docs/browsers#managing-browser-binaries): "when there are no more clients that require a particular version of the browser, that version is deleted from the system". Across worktrees that bookkeeping does not hold, so a bare `pnpm exec playwright install` in one lane removed `chromium_headless_shell` from under two running gates on 2026-11-16. The documented opt-out is `PLAYWRIGHT_SKIP_BROWSER_GC=1`, or the equivalent `--no-remove` flag.

So the gate owns it. Loading `playwright.config.ts` checks that both pinned builds (`chromium-<rev>` and `chromium_headless_shell-<rev>`) carry Playwright's `INSTALLATION_COMPLETE` marker, and installs with the collection disabled when one is gone - before the first launch, rather than minutes in. It costs two `stat` calls when the cache is intact. The same code is on hand as commands:

```sh
pnpm playwright:install        # install by hand; never collects another lane's build
pnpm playwright:prune          # what is in the shared cache, and which builds this checkout pins
pnpm playwright:prune --apply  # Playwright's own `uninstall --all`: empties it for every checkout
```

Use `pnpm playwright:install` rather than `pnpm exec playwright install chromium`, which still collects. Reclaiming the disk is now deliberate: `--apply` removes every build on the host, so run it only when no browser gate is running anywhere, and the next gate downloads what it needs. CI and the dev container keep the default collection, because each owns a cache no other lane shares and pruning on upgrade is what you want there.

Every portal Playwright spec imports `test` from `apps/portal/e2e/support/gates.ts` rather than from `@playwright/test`, so two gates run automatically: a **browser-fault gate** (any `console.error`, any `console.warn`, any uncaught `pageerror`) and a **server-log gate** (any error-level line the API, Postgres or the portal dev server wrote during the test). That file is the authority on what each one fails on, and on why every allowlist entry is there.

**To find out what the console actually said, do not patch the gate.** Reviewing a change to `gates.ts` needs the real message population broken down by level, and hand-adding a temporary recorder to that file means editing the file under review in order to review it, then reverting and re-verifying the tree - which cost two people a full suite run each on issue #147. Use the census helper instead:

```ts
import { censusConsole } from "./support/console-census.js";

const census = censusConsole(page); // BEFORE the first navigation

await startAnonymousFlow(page, slug);

census.report(); // levels and counts, most frequent first
census.of("warning"); // the text of every warn message
census.byLevel().get("error") ?? 0; // one level's count
```

It attaches its own listener and touches no gate state, so it cannot change a verdict: Playwright fans a console event out to every listener. The level is Playwright's own typed union rather than a prefix parsed out of the text - note that Playwright spells `console.warn` as `"warning"`, the DevTools protocol name, which is precisely the distinction a census exists to get right. `apps/portal/e2e/a11y-error-summary.pw.ts` carries a worked example, including the cross-check that asks the gate's exported `browserConsoleFault` which of the observed messages would have failed the run.

**Hydration, when a spec needs the React render rather than the first paint.** The portal server-renders a real, fillable no-JS form which React then replaces wholesale, so "the page" names two different DOMs. `waitForHydration` (`apps/portal/e2e/support/hydration.ts`) waits for `data-qcms-hydrated`, which the page stamps on `<html>` from a mount effect and which is therefore absent from every server render. Entry helpers already call it; a spec that navigates itself calls it directly, on any portal page; and a helper that drives a **client-owned control owns the wait itself**, because a reload puts the page back before hydration without passing through an entry helper at all (issue #946: the flow page's progressive swap re-creates the header's appearance `<details>`, so a `summary` click landing early opens an element React then discards, and the panel never appears). To measure or audit the **fallback** on purpose instead, `starveScripts` (`apps/portal/e2e/support/script-starve.ts`) answers the app bundle with an empty 200 while leaving the page scriptable, which is what `test.use({ javaScriptEnabled: false })` cannot do.

The admin has the same marker and the same wait (`apps/admin/e2e/support/hydration.ts`), for a defect that reads very differently (issue #210). Its auth screens are complete, interactive HTML before React runs, and react-aria's `TextField` renders a controlled input seeded empty, so the commit that attaches React overwrites anything typed into the server-rendered field beforehand. Where the field is `required` the submit that follows is then refused by the browser's own constraint validation, which fires **no** submit event, makes **no** request, and shows **no** message: the spec parks on the screen it believed it had left, with the field mysteriously empty, and the red arrives later as a URL assertion timing out. `fillStable` owns the wait, so anything going through the admin flow helpers is covered; a spec that drives the keyboard directly calls `waitForHydration` itself after each `goto`. The operator-facing half of that defect, where a fast typist loses a code they typed during the same window, lives upstream in the vendored control and is recorded on the issue.

**One admin control closes its operator-facing half in the product rather than in the suite**, and it is the exception rather than the new rule (review of PR #1077). The responses screen's Export trigger is disabled until the browser has reported the operator's time zone, which is also the first render after React attaches (`apps/admin/components/ops/response-browser.tsx`): the dialog it opens is React's alone and its day range is read on that clock, so a press in the window could neither be received nor told which zone it meant. `apps/admin/e2e/hydration-wait.pw.ts` holds the bundle back and requires the refusal, then requires the press to work once React lands. Measured on an idle machine, that window is real rather than theoretical: the server-rendered section is visible about 65ms after the navigation and the attach arrives 200 to 340ms later, which is how the CSV export test came to need its last allowed CI retry. Every **other** React-only trigger in the shell is still pressable-and-inert for that window; a shell-wide stance on it is the Code Owner's to take (issue #815 closed the suite's half of it, and the portal's product half is open as issue #965).

**When a red browser run might not be yours.** `verify:browser` prints a cross-lane contention report whenever the run has failures (issue #395): the host load and Docker census at both ends of the run, which **other** seats' harness ports were live, and which failures carry a resource-contention shape (connection refused, boot timeout, container startup). If another lane's stack is already up when a run starts, it says so before the first test too. It annotates and never suppresses, so a red is still a red and the exit code is untouched; what it removes is the case where a lane spends a bisect discovering that a neighbour caused its failures. Seats partition ports, not the Docker daemon and not the CPU.

**"Pending rows expected N, received 0" after a green main is a batch-eviction budget, not timing** (issue #992). A delivery pass claims at most `deliveryBatchSize` events (default 20) from the shared outbox, oldest first, and nothing drains it before a spec starts, so a test asserting on outbox state after one `deliverer.pass()` has a hidden budget of the batch size minus every earlier submission in the suite. The next spec that completes a session spends it. Use `sweep()` from `apps/admin/e2e/support/ops.ts`, which runs passes until nothing is due, before asserting; the remaining single-pass call sites are correct only because their own queued work fits one batch.

**A neighbour that holds no seat port is still a neighbour.** The first version of that report had two outcomes: name the neighbouring seat, or tell the reader nothing argued against reading the failures as their own. The second outcome was wrong in the case that cost the most - a lane running `pnpm exec turbo run test` holds no harness port at all, so a fully red run alongside eleven of its containers got the reassuring branch. The report now also reads the **host**: another Testcontainers session on the shared daemon, or a one-minute run queue at twice the CPU count, is printed as `THE MACHINE WAS NOT QUIET` with the figures attached, at the start of the run as well as at the end. The quiet-machine wording is reached only when the machine really was quiet. The seat preflight prints the same reading when it refuses a seat, because "the seat is taken" and "this machine is carrying four other lanes" call for different decisions: the first says move seat, the second says a free seat buys a slower suite rather than a green one.

**`pnpm ci:durations` answers "is this run slow, or is it normal?"** (issue #858). `CONTRIBUTING.md` quotes a p50 and a max for the browser gate so a long wait can be told from a hang, and that sentence has gone stale four times, always because re-measuring meant a run list, a jobs call per run and a pile of date arithmetic. The script does that in one command, dependency-free over `gh`:

```sh
pnpm ci:durations --prefix "browser-e2e (shard"  # the five shards as one wait
pnpm ci:durations verify                         # any job, matched exactly
pnpm ci:durations api-e2e --runs 30              # a wider window
```

Three things to know before reading its output. It measures the **job**, `started_at` to `completed_at`, not the workflow run, which on a single runner includes queue time behind other jobs and answers a different question. The name is matched exactly, so a matrix job needs its suffix (`browser-e2e (shard 1/5)`, not `browser-e2e`) and a rename produces an empty result rather than figures quietly blended across two differently-scoped jobs - which is why an empty result prints the job names it did see. And `--prefix` measures a **set** of jobs as one wait, spanning the earliest start to the latest completion and dropping any run where a member did not succeed: that is the only honest figure for a shard matrix, and it is why `pnpm ci:durations browser-e2e` on its own now reports a few seconds rather than the browser suite - that job is the aggregate that publishes the required context (issue #1192). **Refreshing the number in `CONTRIBUTING.md` means running this and pasting what it prints**, sample count and dates included.

**`pnpm verify:detached` and `pnpm verify:wait` run `pnpm verify` outside the harness foreground cap** (issue #960). `verify:detached` starts it in the lane directory (`node scripts/agent-scratch.mjs`) and returns at once; `pnpm verify:wait <dir>` is one blocking call per 540 s slice with the browser wait's contract: the verdict's own exit code, `75` while it is still running, `76` when the runner died without recording one. It needs a POSIX shell, so it runs in WSL or the dev container; on native Windows run `pnpm verify` directly.

**`pnpm verify` and `pnpm test:forced` print a host-load banner at start and at finish** (issue #950). `scripts/gate-banner.mjs` owns it and both gates call it: `pnpm verify` wraps the chain that now lives in `verify:gates`, and `pnpm test:forced` is `turbo run test --force` with the banner around it. Each banner is one `gate <label>: start|finish` line plus the snapshot line from `@roonga/qcms-db/testing`, the same one a failing database query appends to its own message: load average over the CPU count, running containers, how many of them are Testcontainers and across how many sessions, which QCMS Compose stacks are up, and what the `docker ps` census cost. A red log then says whether the machine or the diff was at fault without anyone timing `docker ps` by hand, and the finish line carries the wall time and the exit code.

The census is a diagnostic and never a gate: it is bounded at `DOCKER_CENSUS_TIMEOUT_MS` (3 s), a daemon that does not answer in that window renders as `docker unknown (the daemon did not answer the census within <n>ms)`, a host with no `/proc/loadavg` renders as `load unknown`, and a snapshot that cannot be read at all renders as `host: unknown`. None of those reaches the exit code, which is the wrapped command's own, or the conventional `128` plus the signal number when a signal killed it (the finish banner names the signal). The census can add up to 3 s to each of the two banners. The bare `pnpm exec turbo run test --force` still runs and simply prints no banner.

**`pnpm ci:wait <sha>` waits for CI on a commit and exits on the verdict** (issue #1028). It blocks on the four contexts the `protect-main` ruleset requires (`verify`, `api-e2e`, `browser-e2e`, `full-stack-e2e`, named once in `scripts/ci-wait.mjs`), takes the newest run of each so a re-run supersedes the one it replaced, and prints a line as each context changes state. The exit codes follow `pnpm verify:browser:wait`, so one blocking call per slice is the whole wait:

- `0`: every required context passed (`success`, `neutral` or `skipped`, as the ruleset reads them).
- `1`: a required context concluded anything else. Its line names the conclusion and the run URL.
- `75`: the slice (`--slice`, default 540 s) ended with a context still running. Call it again.
- `76`: no check run on the commit is still running, yet a required context has no run at all. A context such as `browser-e2e`, created only when its shards finish, counts as running while they do. That is neither a pass nor a fail: read the workflow triggers.
- `2`: the `gh` call failed, for example on a commit GitHub has not seen.
- `64`: a usage error: no commit named, a second commit, a bad `--slice` or `--poll`, an unknown option, or a ref that is not a commit in this checkout.

A cancelled newest run is read as pending while any run on the commit is still in flight, because a body edit or reopen cancels the old `verify` before its replacement starts; with nothing in flight it is a failure and exits `1`.

**`pnpm vendor:cite` reprints every better-auth citation against the installed package** (issue #864). This repository justifies security properties by citing better-auth's compiled source at a `file:line`, and `check:vendor-pin` can only check the version digit beside the package name - not that the line is still the line. This prints each cited line with two lines of context either side, resolved against the package that ships the path (`@better-auth/core` ships about a third of what is cited here, and reading those under `better-auth` is how issue #857 landed a citation a line out):

```sh
pnpm vendor:cite            # every citation, cited line plus two lines of context
pnpm vendor:cite --expect   # also enforce the expectation markers, and report coverage
pnpm vendor:cite --quiet    # failures and the summary only, as check:vendor-pin runs it
```

It exits non-zero on any path or line it cannot open, and `--expect` additionally fails a citation whose adjacent marker names a phrase the cited lines do not contain. **Run it as the first step of a better-auth bump**, before any number is rewritten: the re-read is the work, and this is what makes it a minute rather than an afternoon. `CONTRIBUTING.md` carries the marker convention and the rest of the rules.

**Never count page assets wholesale under `next dev`** (issue #193). The suite boots the portal with `next dev`, and a dev server serves its own chrome from your app's origin: the error overlay's typeface arrives as `/__nextjs_font/geist-latin.woff2`. It is same-origin, so it does not break the zero-external-request claim `fonts.pw.ts` makes; it makes any wholesale `woff2` count wrong by exactly one, and it reads as "a font we did not expect was downloaded". That cost task 052 a red run. Derive the expected set from its source of truth and match **positively** - `fonts.pw.ts` builds the filenames from `FONT_REGISTRY` - because a name-based exclusion list grows silently until the assertion stops meaning anything, while an inclusion filter derived from the manifest cannot drift. A positive filter alone cannot say what ELSE arrived, so `apps/portal/e2e/support/dev-server-assets.ts` supplies the other half: it recognises dev-server assets by path prefix (`/__nextjs`, `/_next/webpack-hmr`), never by subtracting one, and `partitionRequests` splits the observed requests into ours, the dev server's, and a third pile a spec can assert is empty. The order matters - the dev-server predicate is applied first, so an overlay asset can never satisfy "our file arrived" on a name collision, which the registry is one `geist` entry away from.

### Running the gate detached, and clearing the seat afterwards

**A half-hour gate run in the foreground of anything that can time out produces a verdict nobody can read** (issue #846). `verify:browser` is about three quarters of an hour unsharded (`pnpm ci:durations --prefix "browser-e2e (shard"` for what CI now waits), which outlasts every per-command cap an agent harness or a script wrapper imposes. The lost time is not the problem: the problem is that a kill at the cap and a red suite look identical from outside, both a nonzero exit code over a log with no Playwright summary at the end of it. Three lanes hit exactly that on 2026-09-06, at 25, 30 and 33 minutes, with `EXIT=143` twice and `EXIT=137` once and no test failure in any of them, and each kill left the seat's two `next dev` servers orphaned so the preflight refused the next attempt.

The local full gate is optional since the Code Owner's 2026-12-19 ruling: CI's `browser-e2e` shards are the full gate, and a UI lane runs only its changed or added specs locally, `QCMS_PORT_SEAT=<1-9> pnpm exec playwright test --project=<name> <spec>`. Use `--repeat-each=10` only on a spec later found to be flaky, to confirm its fix. When a lane does want the whole suite, run it detached and wait for it in slices:

The section below, on waiting for a long gate, is the general case; this is the browser gate's own answer to it.

```sh
# Start it. Returns immediately, printing the run directory and the four files in it.
QCMS_PORT_SEAT=<0-9> pnpm verify:browser:detached
# In a worktree another lane owns (a reviewer in its executor's checkout), name your own
# lane, so the run files land in your lane directory rather than the executor's.
QCMS_PORT_SEAT=<0-9> pnpm verify:browser:detached --lane <worktree-folder>-review

# Wait one bounded slice (default 540 s). Re-invoke while it exits 75. Capture the
# wait's OWN code and do not pipe it: in a pipeline `$?` is the last element's code,
# so `pnpm verify:browser:wait <dir> | tail` prints 0 for a slice that exited 75.
# One slice per log, because the helper refuses a name it already holds: --fresh for
# the next slice, or a name of its own.
log=$(node scripts/agent-scratch.mjs browser-wait.log)
pnpm verify:browser:wait <dir> > "$log" 2>&1; rc=$?; echo "EXIT=$rc"
log=$(node scripts/agent-scratch.mjs --fresh browser-wait.log)
pnpm verify:browser:wait <dir> --slice 300 --tail 80 > "$log" 2>&1; rc=$?; echo "EXIT=$rc"

# Stop a run you started, before it finishes. Signals the recorded runner, which
# stops the suite and clears the seat, then reports whether the seat came free.
pnpm verify:browser:stop <dir>
```

**`stop` is the supported way to end a run early**, and it exists so nobody has to kill a gate by hand. It signals the runner pid the run recorded and nothing else, so the runner's own handler does the work: the suite's process group is stopped, the seat is released by port, and the rc file is written. It then waits for that rc file and says whether the seat actually came free, so a seat left occupied is reported rather than assumed. Exit 0 means the run stopped and the seat is released as far as it owned it; 79 means it was signalled but did not finish cleanly, and the lines above it name what is left. Two other shapes it handles: a run that has already finished is reported as nothing to stop, and a runner that was SIGKILLed (so it never trapped anything, and its suite and dev servers outlived it) has its **recorded suite group** signalled instead. Never `pkill -f` a gate command name, whatever the hurry: every lane on this host runs the same command names (issue #890).

**One `wait` call is the entire wait for that slice** (issue #915). It blocks in the foreground for the whole slice, which is 540 seconds by default, so a single call fits inside a 10-minute command timeout; it prints each heartbeat line as that line arrives, so a blocked slice is not a silent one; and it returns 75 with the suite still running rather than a verdict. The loop is therefore: call it, read `rc`, call it again while `rc` is 75. The slice's last line says what the log already shows (issue #1025): once a test has failed in a run without retries, which is every local run, it says the run cannot go green and names the `stop` command, still with exit 75, so you can stop it rather than wait out the rest of the suite. Polling anything else between calls adds no information and costs a turn each: a lane on 2026-09-13 spent about 150 near-identical polls over an 18-minute run watching a background monitor instead of blocking here. If you do pipe it anyway, zsh spells the first element's code `$pipestatus[1]` (never the bash `${PIPESTATUS[0]}`, which is unset in zsh and falls through to a stale `$?`, issue #481).

**`start` clears `apps/admin/.next-dev` and `apps/portal/.next-dev` first** (issue #1401). Starting the suite over a warm dev build made the first admin specs fail at sign-in, repeatably, and clearing those two folders by hand fixed it every time, so the clear is part of starting the run rather than a step to remember. It touches nothing else: `.next` beside each one holds the production build and is left alone, which is the same split issue #54 drew. **The folders belong to the checkout, not to the seat** - a seat partitions ports, not `dist` and not these - so a server at _any_ seat of this tree stops the clear: `start` checks every seat's admin and portal ports, dev servers and harness alike, and leaves both folders in place, naming the port and pid, whenever a holder **may** be serving from them. Two cases count as may. One is a holder whose own `/proc/<pid>/cwd` resolves to this checkout. The other is the fail-closed half: a live pid this scan could not attribute at all, which might be this checkout's own dev server behind an unreadable `/proc` entry, and the cost of guessing wrong is a recursive delete under a running server. A holder in another worktree is ignored, because that checkout has dev output of its own - which is also why the question here is the checkout rather than the `other-run` grounds the seat release turns on. **An occupied port with no readable pid at all is not a holder for this purpose**: it answers from another PID namespace, which a dev server started in this checkout never does, and on a shared host it is a neighbour's published container port - counting it would stop the clear on every multi-lane machine. So the one case that still needs a hand is the one you can see in the start output: stop the other run or dev server, or wait for it.

**Narrowing a run for a bisect: `-g` takes one test, except inside a serial chain.** Everything after `--` reaches Playwright. An admin test outside a serial `describe` enrols its administrator and builds any fixture it reads on first use, so `-g "<one test>"` runs it alone. A test inside a serial `describe`, or in a file still serial at file level, depends on the tests before it: run the whole chain. Serial mode also skips the rest of its group once a test in it fails, and `--max-failures=0` does not change that.

The suite runs under `setsid`, in a session of its own, so killing the shell that asked for it does not reach it. Its pid, its log, a heartbeat line every 30 seconds and its final exit code go to this lane's `node scripts/agent-scratch.mjs` directory, one file each; the log and the rc file are the same two artifacts a foreground run would have produced, except that they survive the caller. The rc file is written by an atomic rename, so a reader never catches half a verdict.

`wait` exits with the suite's own code when the run finishes, and otherwise with a code that cannot be mistaken for one (Playwright uses 0 and 1; these are `sysexits.h` numbers it never returns):

| Exit | Meaning                                                                            |
| ---- | ---------------------------------------------------------------------------------- |
| 0, 1 | the suite finished and this is its verdict                                         |
| 64   | usage: no directory given, or no run recorded in it                                |
| 75   | the slice ended with the suite still running. Nothing failed: re-invoke            |
| 76   | the runner is gone and recorded no rc, so it was SIGKILLed. Expect orphans         |
| 77   | the runner was signalled; it stopped the suite and cleared the seat. Not a verdict |
| 78   | the SUITE died on a signal while the runner was never touched. Not a verdict       |
| 79   | `stop` only: the run was signalled but did not release the seat cleanly            |

**75 and 77 are the point of the whole thing.** A slice that ends early says so in a code of its own rather than resembling a failure, and a killed runner says it was killed rather than leaving a truncated log to be read as a red suite.

**77 and 78 split that further, and the split is what tells you where to look** (issue #902). 77 means something signalled the runner: a per-command cap, an operator, or another lane. 78 means Playwright itself was killed underneath a runner nothing signalled, so nothing in the run's own tree sent it and the host is the suspect - the OOM killer, a cgroup limit, or a group signal aimed at the suite's session. Both used to arrive as one code over an `EXIT=143` that read like a red suite, which is how five kills in one run (`#902`, the #127 lane) came to have no attribution beyond a timestamp.

A signalled run records, at the instant the signal arrived, these fields, and `wait` reprints the whole rc file after a 77 or a 78 so none of them is something a reader has to know to go and open:

| Field                               | Meaning                                                                                                                                                                            |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal`, `signal_target`           | the signal, and whether it hit the `runner` or the `suite`                                                                                                                         |
| `signalled_pid`, `signalled_ppid`   | **the process that was actually hit**, and its parent. For a suite kill the parent is the runner, so the two differ; for a runner kill they are the runner and whatever started it |
| `signalled_parent`                  | that parent's command line                                                                                                                                                         |
| `signalled_command`                 | the victim's own argv, on a suite kill. Recorded from what the runner spawned rather than read from `/proc`, because by then the suite has exited and its `/proc` entry is gone    |
| `runner_pid`                        | always this supervisor, so a suite kill still names it                                                                                                                             |
| `seat`, `signal_at_elapsed_seconds` | which seat, and how far into the run                                                                                                                                               |
| `loadavg`, `mem_available_kb`       | what the machine looked like at that moment                                                                                                                                        |

**What it cannot record is the sender.** Linux carries `si_pid` only to an `SA_SIGINFO` handler or a `signalfd` reader and Node exposes neither, so a Node signal handler genuinely cannot name its killer. A supervisor started under `setsid` normally reports `signalled_ppid=1` for a runner kill, which is itself the useful reading: nothing in this tree is left that could have sent it.

**78 also fires for a signal the suite's wrapper swallowed, which is the case the exit codes alone could not reach.** The suite runs as `pnpm exec playwright test`, so the runner's direct child is pnpm, not Playwright. A signal aimed at the Playwright process alone never arrives as a signal at all: pnpm reaps it, prints that the command was killed, and exits 1, which from outside is byte-for-byte a red suite. That is the shape the #902 sweep left in its victims, and a live instance was found on this host while the issue was open. So a nonzero exit with no signal of its own is checked against the tail of the log for a wrapper's own `killed with SIG...` report, and a match is recorded as `signal_relay=suite-wrapper` alongside the honest `EXIT=1`. Matched on the wrapper's wording rather than on a bare signal name, so test output that merely mentions a signal cannot make a red suite look like a kill.

`--shard 1/2` and `--project <name>` are passed through to Playwright, which is how the #808 lane finished under a cap before this existed (the portal projects plus two admin shards, 111 + 94 + 88 = 293). Anything after `--` is handed to Playwright verbatim. The `--project` value is forwarded in the `--project=<name>` form because Playwright's own flag is variadic and the space form swallows the next argument as a second project name. **A spec run directly rather than through the runner has to spell it that way itself**, and `CONTRIBUTING.md` carries the copy-pastable pair (issue #890).

**CI's shards are not these shards.** `--shard` here is Playwright's own, which balances the number of tests; the `browser-e2e` matrix splits whole spec files by measured duration instead (issue #1515), through `QCMS_BROWSER_SHARD=<i>/<total>` and the per-file seconds in `tooling/browser-shard-weights.json`, plus `QCMS_BROWSER_SHARD_SCOPE=admin` on the admin-only lane. `node scripts/browser-shard.mjs <i>/<total> [admin]` prints the projected split without running anything. **Refresh the weights from one green run's five shard logs**: `gh run view --repo roonga/qcms --log --job <id>` for each leg, concatenated into `node scripts/browser-shard.mjs --weigh`, which writes the committed shape to stdout. A spec nobody has measured is assigned the median of those that are, so the split degrades slowly instead of breaking the moment a spec lands.

### Serving a production build instead of `next dev`

**`QCMS_HARNESS_BUILD=1` makes both harness wrappers build their app and serve it with `next start`.** The default is still `next dev`, and nothing about CI changes.

```sh
QCMS_PORT_SEAT=<0-9> QCMS_HARNESS_BUILD=1 pnpm verify:browser:detached
```

The reason to reach for it is one failure shape. A dev server compiles a route on its **first** visit and swaps the document under the page while it does, which Playwright reports as `Execution context was destroyed, most likely because of a navigation` - an error that names nothing about the test and looks like a product bug or a flaky locator. A built server has no route left to compile, so that shape cannot occur; the existing `actionTimeout` and the specs' own waits already absorb the slow first visit, so this is about the document swap rather than about speed.

What it costs, and why it is opt-in: a `next build` per app per run, before any test starts. The `webServer` wait rises from 180 to 900 seconds to cover it (`playwright.config.ts`), and a run that would have reused an already-warm dev server no longer can. **CI keeps `next dev`** deliberately: `browser-e2e` is the browser verdict, it is already green on that configuration, and changing what CI serves is a bigger question than this flag. Use the flag locally to decide whether a failure is the dev server or the branch, and say which configuration a result came from.

**No CI browser shard runs a production build, by decision (issue #1528).** A build per app per shard adds minutes to every PR for a class of failure that has been rare: the six specs once reported failing only under a build all pass there now. The one real defect it found was timing that dev mode hides: #1531, a streamed screen rendered twice when the assistant measured itself before the stream finished. So run the flag locally on any change to hydration, streaming, Suspense boundaries or a provider above them, and revisit the decision if a build-only failure reaches `main`.

Two things to expect. `next start` prints `"next start" does not work with "output: standalone" configuration` on both apps, because `output: "standalone"` is what the images ship (issue #291); it is an advisory about the deployment path and the server serves normally underneath it. And the wrappers keep their own seams, `QCMS_ADMIN_SERVER_COMMAND` and `QCMS_PORTAL_SERVER_COMMAND`, which override the flag's command entirely.

**A fresh worktree needs `pnpm build` before any of this** (issue #890): with no `packages/*/dist` the portal dev server cannot come up inside the config's hard-coded 180 s `webServer` timeout, and the failure reads as a hung server rather than as a missing build.

**Clearing orphan servers, when a run was killed hard enough to leave some.** The seat preflight names them: it refuses to start and prints each occupant's pid and `/proc/<pid>/cwd` (`docs/PORTS.md`). To list them independently, match real port numbers rather than the `17Sxx` shorthand, whose `S` is a placeholder that matches nothing as written. Two forms, both copy-pastable: `ss -ltnp | grep -E ":17${QCMS_PORT_SEAT:-0}(00|10|30|40)"` for this seat's four ports (17200, 17210, 17230 and 17240 at seat 2), and `ss -ltnp | grep -E ':17[0-9]{3}'` for every seat at once, which is what you want when the question is whether a neighbour is running. Then:

- **Kill the pids the preflight named, one pid per argument**: `kill -9 <pid> <pid>`. In zsh an unquoted parameter is not word-split, so `kill -9 $pids` built from a space-joined string sends nothing to anything and reports success.
- **Do not trust `kill`'s exit code, and be ready to run it outside the sandbox.** A sandboxed `kill` has been seen to exit 0 while every orphan survived (issue #846, the #808 lane); it has also been seen to work. Both report success, so the exit code is not evidence either way. Check with one of the two commands above afterwards, and if the listener is still there, run the kill outside the sandbox.
- **Never `pkill -f` a gate command name.** Every lane on this host runs the same command names, so `pkill -f "pnpm verify"` is lane-agnostic: it can take out a neighbour's gate, and a second such pattern once killed the caller's own shell (issue #890). The recorded pid is the only safe target, which is why the detached runner writes one.
- **For a run that is still live, reach for `pnpm verify:browser:stop <dir>` first.** It signals exactly that recorded pid and lets the runner clear its own seat, so the hand cleanup above is what is left for a run that was already SIGKILLed.

A runner that is signalled rather than SIGKILLed cleans up after itself, and it is worth knowing exactly how far that goes. It traps SIGTERM, SIGINT and SIGHUP, signals the suite's whole process group, and then **clears the seat by port rather than by ancestry**: it asks `/proc` who is listening on this seat's four harness ports, signals those pids one at a time, waits, and SIGKILLs whoever is left. The second half is not belt and braces. Playwright starts each `webServer` in a session of its own, so the two `next dev` servers are in process groups the suite's leader pid cannot address at all, and a group signal on its own leaves both of them bound to the seat 25 seconds later (measured twice while building this, which is why the rc file now reports what the port check found rather than what the cleanup intended). The rc file says `Seat released: nothing is listening on <ports>` only when that check came back empty; if anything survived even the SIGKILL it writes `seat_survivors=<port>:<pid>` instead, and those pids are yours to kill by the rules above.

**By port is not the same as ours, and treating them as one was a cross-seat kill** (issue #902). The original reasoning was sound as far as it went: the ports are this seat's own allocation, the preflight refuses to start when anything else holds them, so a listener there must be this run's. That holds for a run that reached the preflight. It does not hold for a runner whose release ports came from a seat it never bound, and one existed: `scripts/verify-browser-detached.test.ts` starts a supervisor at a hard-coded seat and then signals it to prove the rc protocol, so **every `pnpm verify` on this host swept that seat and SIGTERMed, then SIGKILLed, whoever held its four ports.** Twice that was a neighbouring lane's live browser gate, reported as `EXIT=143` with no failing test and the seat's dev servers left orphaned. Reproduced with a bystander on those ports and a plain `pnpm vitest run --project tooling`, which killed it and still passed green.

So a holder is now signalled only once it is shown to be this run's, on one of two grounds and subject to the override below them:

- **a descendant** of the runner or its suite, by walking `/proc/<pid>/stat`'s parent chain. `setsid` gives the dev servers their own session but does not reparent them, so the chain from `next-server` up through `next dev`, `pnpm` and the wrapper still ends at the suite pid the runner spawned.
- **the same checkout**, when `/proc/<pid>/cwd` resolves to this runner's own tree. That is the case the chain cannot see: once the first cleanup step has taken the Playwright runner down, its dev servers are reparented to pid 1 and the chain above them is gone, while their cwd is still this worktree's `apps/portal` and `apps/admin`.

**The checkout test is by nearest `.git`, not by path prefix, and that distinction is load-bearing**: lane worktrees live _inside_ the primary checkout (`.worktrees/`, `.claude/worktrees/`) as well as beside it, so a prefix test would let a runner in the primary tree call a nested lane's dev server "mine" and kill it, which is the same defect by a second route. A linked worktree carries a `.git` **file**, so it resolves to itself rather than to the checkout containing it. Where neither path has a `.git` above it at all (a fixture directory, an unpacked tarball) the fallback accepts a cwd **at or below** the runner's own root, because `next dev` runs with its cwd in the app directory and such a run needs to clean up after itself too; if only one of the two resolves to a checkout they are not comparable and the verdict is `unattributable`, never "mine".

**Both grounds are overruled by a third, and it needs only one checkout to matter.** A holder whose parent chain passes through a _different_ `verify-browser-detached.mjs supervise` process belongs to that run whatever its cwd says, and is refused as `other-run`. Without it, a lane whose seat is 3 running `pnpm verify` while its own seat-3 gate is live would find that gate's holders `same-tree` by every honest measure and kill them: same checkout, so cross-lane confinement never sees it, and a different scratch lane, so the `already live in this lane` refusal never fires either. The recognition is by the other process's own argv rather than by a pid file, because a pid file would mean reading every lane's scratch directory (the shared-state trap of issues #396 and #602) and a stale one there is indistinguishable from a live run. A process's argv cannot go stale.

Anything else is left alone and named, under a field of its own: `seat_foreign=<port>:<pid>:<grounds>`. It is not the same instruction as `seat_survivors`, and **the grounds decide what to do**:

- **`foreign-tree`** is another checkout's process, so on this host it is another lane's server. **Do not kill it**; take a free seat. Pointing a kill instruction at a neighbour's live gate is the defect being removed.
- **`other-run`** is descended from another detached runner, possibly in this very checkout. **Do not kill it**: something is still waiting on that run. Take a free seat.
- **`unattributable`** is a holder `/proc` could not name at that instant (another user, another PID namespace, or a socket closing mid-scan). On this seat's own ports **it may well be your own orphan**, so re-check with `ss -ltnp` and read `/proc/<pid>/cwd` before killing anything; the next run's preflight names it too. It is still not signalled, for the same reason the preflight refuses to adopt one: "cannot tell whose it is" and "it is mine" must not collapse into one outcome.

That last case is measured rather than hypothetical. A real seat-6 run signalled mid-suite released both `next-server` processes as `same-tree` and reported the API port as `unattributable`, because the holder was its own Playwright runner already dying from the group signal and its socket was closing as the scan read it. The seat came out clear, and the field said so.

## Waiting for a long gate, and whether the clock is telling the truth

**A `sleep`-based wait that returns at once is not evidence of a frozen clock** (issue #590). The report was that the dev container's clock had stopped: across a session whose `sleep` calls totalled well over an hour, `date` advanced about a minute. Every sleep-based wait came straight back, so polling a half-hour browser gate cost dozens of turns, and the same shape had been filed repeatedly as separate ergonomics complaints.

It was diagnosed before it was fixed, because three faults look identical from a shell and need different fixes: a frozen or stepped wall clock, timers that do not wait, and a `sleep` that will not wait while the clocks are fine (which covers both a `sleep` that returns at once and one that is refused outright - whatever will not let a foreground wait run is as free to kill it as to short-circuit it). What the measurements found:

```sh
# 1. Nothing in the image fakes time. No faketime library, no LD_PRELOAD, and
#    .devcontainer/devcontainer.json carries no time-related feature or runArg.
env | grep -iE 'faketime|LD_PRELOAD'; ls /usr/lib/*/faketime* 2>/dev/null

# 2. A container does not get its own wall clock. Docker gives it a separate time
#    namespace (the inodes differ), but a time namespace can only offset
#    CLOCK_MONOTONIC and CLOCK_BOOTTIME - CLOCK_REALTIME is shared with the host.
readlink /proc/self/ns/time
docker run --rm alpine readlink /proc/self/ns/time

# 3. The epoch agrees across the boundary, and sleeping really sleeps on both sides.
#    (The rendered dates differ only by TZ: the container is UTC.)
date +%s.%N; docker run --rm alpine sh -c 'date +%s.%N; sleep 5; date +%s.%N'; date +%s.%N

# 4. And on the host: 2.006s of wall clock across `sleep 2`.
T0=$(date +%s.%N); sleep 2; T1=$(date +%s.%N); echo "$T0 $T1"
```

**So the clock is not frozen, and there is nothing in this repository's container to fix.** The reading that started it is self-refuting once you notice both numbers came off the same clock: if the wall clock had stopped, `date` would have advanced by **zero**, not by a minute. A minute of real advance across sleeps that were asked for an hour says the sleeps did not take an hour. The remaining cause is the agent harness running the command - some configurations refuse or short-circuit a foreground `sleep`, and from inside a shell that is indistinguishable from time standing still. It is a property of the harness rather than of the machine, so it does not reproduce everywhere: measurement 4 above was taken through a harness that honours `sleep` and got the full two seconds. That is exactly why the condition needs a command that reports it rather than a paragraph asserting it.

**`pnpm check:clock` tells them apart in one command.** It times one two-second in-process wait and one `sleep 2` against both `Date.now()` and `process.hrtime.bigint()`, and names which fault it found rather than only failing. A `sleep` that ran and exited non-zero or was killed is a FAILURE naming the status or the signal; only a `sleep` that could not be spawned at all (no binary, no permission) is reported without failing, because that leaves the question unanswered. The monotonic clock is the control: a wait that is long on it and short on the wall clock isolates a stepped clock from a wait that never happened. It is deliberately **not** in `check:all` - it spends four seconds waiting and asserts a property of the machine rather than of the tree.

**Wait on the process, not on elapsed time.** This is the idiom to reach for regardless of which fault a machine has, because it consults no clock at all:

```sh
pnpm verify > "$log" 2>&1 & pid=$!
tail --pid="$pid" -f /dev/null     # blocks until that process exits
wait "$pid"; rc=$?
```

For a job whose PID is not to hand, block on a marker the job appends itself; the block is on the file descriptor, not on the clock. `CONTRIBUTING.md` carries the paired rule that a gate outlasting a per-command cap is **launched** in the background from the start - this is how you then wait for it.

**Time in this environment is unreliable in one more way, and it is a real one.** The Testcontainers Postgres runs ahead of the host, so a due-time assertion measured against a timestamp the database wrote needs a margin rather than an exact comparison - which is why `packages/db/src/queries/erasure.integration.test.ts` allows one and `apps/admin/e2e/support/ops.ts` starts an hour ahead of the host clock on purpose. That is a genuine clock disagreement between two machines; the frozen-clock report above was not.

## Looking at a committed PNG before writing prose about it

**Gate prose describing a rendering is written from the rendering, not from the intent.**
Task 057 is why the rule exists.
The word "ellipsizing" travelled from a PR body into a gate README, a review comment and a relay to the Code Owner while the column in the captured screenshot was actually hard-clipping mid-glyph.
Four hands, and nobody had opened the file.
Re-rendering the page is not the same check either: the evidence is the committed PNG, and a fresh render can differ from the captured frame for any number of reasons.

**Open it with the Read tool.**
An agent session's Read tool renders a PNG directly, so `Read` on the file path is the first move and the better look every time: it shows the actual glyphs, the actual colours, and the region a claim is about.
Nothing below replaces it.

**`pnpm png:preview` is the fallback for a terminal-only lane.**
A shell-only session, a hook, or a log where an image cannot be attached still needs some answer to "what does that file show", and the alternative to a rough answer here is no answer, which is what put the wrong word in four places.
It prints the dimensions and a downscaled ASCII preview using nothing but Node built-ins - `node:zlib` inflates the image data and the script does the rest - so it adds no dependency and works from any checkout:

```sh
# Any PNG path. A failing Playwright run leaves its captures under the config's
# `outputDir`, `apps/portal/.playwright/output/<test-name>/test-failed-1.png`.
pnpm png:preview apps/portal/.playwright/output/summary-a11y/test-failed-1.png
pnpm png:preview <file.png> --width 100   # 8 to 200 columns, default 72
```

```text
test-failed-1.png: 640x360 px, 8-bit colour type 2 (truecolour), non-interlaced
preview 78x22 chars, 1 char = 8.2x16.4 px, ramp '@%#*+=-:. ' dark to light
@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
##############################################################################

  =*=:++:+ --.:: + -:  ==.-- ::.#: .#:*-: :-.#:  * -:  :---.:.: :-.#-.
  +#=:++-#:#+++*:%:**  =+-#*-**.%:  %:*.%:#%:#:  %:**  *:%:*++#-#-.#-=-.=:.
================----------------:::::::::::::::................
@@@@@@@@%%%%%%%%########*******++++++++========--------::::::::........
```

That block is abridged: the run it came from printed all 22 rows, a black header bar, a line of text, and a left-to-right gradient.

Read it for shape, not for glyphs.
It answers "is this capture blank", "is the dark bar where I said it was", "does this half of the frame have content in it at all", and "is this a light theme or a dark one".
It will not tell you an ellipsis from a clipped glyph, which is the 057 question, so a claim that fine still needs the Read tool or a human.

Scope, and the refusals.
It decodes non-interlaced 8-bit PNGs in colour types 0, 2, 4 and 6, which is everything Playwright and Chrome emit.
Indexed colour, other bit depths and Adam7 interlacing are refused by name with exit 1 rather than half-decoded, because a preview that quietly renders the wrong pixels would reproduce the confident-and-wrong prose the tool exists to prevent.
Alpha is composited over white, so a transparent capture reads as blank.
`scripts/png-preview.mjs` carries the rest, and `scripts/png-preview.test.ts` builds its fixture PNGs in the test rather than committing binaries.

## Reading a query change as SQL before reviewing it

**A review of a query helper is a review of a builder chain, and the chain is not the statement.**
The two readings come apart exactly where it matters.
`notExists(...)` around a correlated subquery, an `or()` supplying parentheses a raw fragment would not, `sql.param` binding a list as one array instead of ten thousand placeholders: each of those is a comment in `packages/db/src/queries/outbox.ts` explaining a statement no reviewer could see.
The way to see it has been to boot a Testcontainers Postgres, which is minutes and a Docker daemon for a question that needs neither, so in practice nobody did and the chain was reviewed instead.

**`pnpm sql:capture` prints the statement.**
It loads one named export from the built `@roonga/qcms-db`, calls it with a recording executor as its first argument (every helper in that package takes one, by contract), and prints each statement it issued with its parameters in order.
No connection, no container, no network: Drizzle's dialect turns a builder into SQL and parameters on its own, and the driver underneath is a callback that records what it was handed.
Like `pnpm png:preview` it adds nothing to any manifest; Drizzle is resolved through `packages/db`, which already depends on it.

```sh
pnpm sql:capture claimDue --args '[25, {"$date": "2026-03-01T00:00:00.000Z"}]'
pnpm sql:capture --list                    # the exported names it will accept
```

The worked example is the one the tool exists for: the outbox retention sweep, which probes for candidates and then updates them under a correlated anti-join.

```sh
pnpm sql:capture redactAgedOutboxPayloads \
  --args '[{"$date": "2026-03-01T00:00:00.000Z"}]' \
  --rows '[[["0198c0de-0000-7000-8000-000000000001"]]]'
```

```text
redactAgedOutboxPayloads: 2 statements

-- statement 1
select "id" from "outbox" where ("outbox"."payload_redacted_at" is null and jsonb_exists("outbox"."payload", 'answers') and greatest("outbox"."delivered_at", "outbox"."dead_lettered_at") < $1) limit $2
-- parameters
$1 = "2026-03-01T00:00:00.000Z"
$2 = 10001

-- statement 2
update "outbox" set "payload" = "outbox"."payload" - 'answers', "payload_redacted_at" = now() where ("outbox"."id" = any($1::uuid[]) and ("outbox"."payload_redacted_at" is null and jsonb_exists("outbox"."payload", 'answers') and greatest("outbox"."delivered_at", "outbox"."dead_lettered_at") < $2) and not exists (select 1 from "webhook_deliveries" "d" where ("d"."outbox_id" = "outbox"."id" and (greatest("d"."delivered_at", "d"."dead_lettered_at", "d"."cancelled_at") is null or greatest("d"."delivered_at", "d"."dead_lettered_at", "d"."cancelled_at") >= $3)))) returning "id"
-- parameters
$1 = ["0198c0de-0000-7000-8000-000000000001"]
$2 = "2026-03-01T00:00:00.000Z"
$3 = "2026-03-01T00:00:00.000Z"
```

Three things are now checkable that the builder only asserted: the id list is one `uuid[]` parameter rather than a thousand placeholders, the `not exists` subquery is correlated on `"d"."outbox_id" = "outbox"."id"` rather than free-floating, and the `or` inside it is parenthesised so a recently settled delivery elsewhere in the table cannot block the whole sweep.
That block is what belongs in a PR body for a change to this helper.

**`--args` is the argument list after the executor, as JSON.**
A `Date` is written `{"$date": "2026-03-01T00:00:00.000Z"}`, tagged rather than sniffed: JSON has no date type, and an ISO-shaped string is a plain string in this schema as often as it is a timestamp.

**`--rows` is what the recording driver hands back, statement by statement.**
Element N is the rows for statement N, each row an array of column values in the order the select lists them; `[]` and `null` both mean no rows.
With no `--rows` at all, every statement returns one row with no columns, which is what lets a probe-then-act helper reach its second statement instead of returning early.
Every field a helper reads off that row is `undefined`, so the worked example above prints a real id in `$1` only because `--rows` supplied one; drop the flag and the same parameter prints `$1 = [null]`, that being how `JSON.stringify` renders the hole.
Supply real values where the helper does arithmetic on what it read: `recordFailure` needs `--rows '[[[3]]]'` to compute the fourth attempt's backoff.
A helper that wraps a read-modify-write in `transaction` runs against the same recording handle, so its statements are captured in order; no `begin` or `commit` is printed, because none is sent and the statements are what is under review.

Scope, and the refusals.
Anything exported from `@roonga/qcms-db` that is not a query helper is refused by name with exit 1: no such export, an export that is not a function (a table, a constant), or a function that ran without issuing a statement (`backoffDelayMs` and the other pure helpers).
None of the three prints "0 statements", which would read like a query helper that generates no SQL.
A helper that throws part way through still prints what it captured before the reason lands on stderr, because those statements are real.
The package has to be built first (`pnpm --filter @roonga/qcms-db build`); the refusal says so.
`scripts/sql-capture.mjs` carries the rest, and `scripts/sql-capture.test.ts` drives real query helpers rather than fixture chains, because what the script has to be right about is the shapes this repository actually writes.

## Running work

| You type             | What happens                                                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/task 002`          | Claims one numbered task, delegates implementation, walks a UI change through, delegates exact-head review, and queues the approved green head. |
| `/next-task`         | Selects the next executable numbered task using the ledger and its ordering table.                                                              |
| `/next-issue`        | Selects one actionable issue and uses the same executor, reviewer, and merge flow on `fix/NN-slug`.                                             |
| `/next-work`         | Handles review findings and interrupted work first, then selects an eligible task or issue.                                                     |
| `/loop /next-work`   | Repeats single-seat work selection until nothing is executable or a real human or repository-wide blocker remains.                              |
| `/loop /next-work 3` | Allows up to three pairwise-independent executors while keeping review and merge serialized.                                                    |

Every task and issue PR requires an independent reviewer subagent. Its PR comment ends with `AGENT-REVIEW: APPROVE @<headRefOid>` or `AGENT-REVIEW: CHANGES-REQUESTED @<headRefOid>`, or `AGENT-REVIEW: STALE @<given-sha>` when the PR moved under the reviewer. A push makes the verdict stale. The executor opens the PR, and for a diff touching `apps/admin`, `apps/portal` or `@roonga/qcms-ui` only after the conductor's browser walkthrough has passed. The root conductor returns findings to the executor, checks all comment surfaces and required CI, and adds approved PRs to the merge queue one at a time.

**Never run two interactive sessions in one checkout.** If you want a second hands-on session, give it its own `git worktree add ../qcms-me main`.

**Editing a PR body: `gh pr edit` fails silently here** (issue #813). On this repository `gh pr edit --body-file` hits a Projects-classic GraphQL deprecation, prints a URL-shaped success line, and leaves the body unchanged. The exit code is 0 and nothing is red, so only reading the body back catches it - the fourth instance of the signal-that-cannot-go-red pattern, and three separate agent lanes rediscovered the same workaround independently before it was written down. Edit through the REST endpoint instead, and read the body back through REST as well rather than trusting the response:

```sh
# The braces are gh's own placeholders: it resolves them from the checkout's remote.
gh api -X PATCH "repos/{owner}/{repo}/pulls/<number>" -F body=@<file>
gh api "repos/{owner}/{repo}/pulls/<number>" --jq .body   # read back: did the text land?
```

**Read back through the endpoint you wrote to, not through `gh pr view`** (issue #915). The read-back line above used to be `gh pr view <number> --json body -q .body`. That form does still work here (measured at gh 2.46.0: byte-identical to the REST read on PR #922, exit 0), because an explicit field selection never asks for `projectCards` and so escapes the deprecation that kills a bare `gh pr view`. It is still the wrong tool for this one line. Its whole job is to catch a write that failed silently, so it must not itself depend on which fields gh's canned GraphQL query happens to ask for, on a repository where that query is already being deprecated out from under it. The REST read goes to the same resource the `PATCH` wrote, over no GraphQL at all, so a disagreement between the two is about the write rather than about the reader.

**Posting a comment has the same rule and one trap of its own: `-f` is not `-F`** (issue #915). `-f/--raw-field` adds a literal string parameter; only `-F/--field` gives `@<file>` its read-from-file meaning. So this:

```sh
gh api -X POST "repos/{owner}/{repo}/issues/<number>/comments" -f body=@<file>   # WRONG
```

posts a comment whose entire text is the path you meant it to read, and succeeds, because a path is a perfectly valid comment body. On PR #914 that put a host filesystem path into a public repository; the reviewer caught it, no gate did. The right form reads the file, and prints what landed in the same command:

```sh
gh api -X POST "repos/{owner}/{repo}/issues/<number>/comments" -F body=@<file> --jq .body
gh api "repos/{owner}/{repo}/issues/comments/<id>" --jq .body   # after the fact
```

The create response carries the comment it made, so `--jq .body` on the POST is the read-back and needs no second call; `.id` from that response is the `<id>` for reading it later. A PR comment is an issue comment: post to `/issues/<number>/comments` and read back at `/issues/comments/<id>`, with no `pulls` in either path.

**Reading is hit by the same deprecation** (issue #813): a default `gh issue view <number>` or `gh pr view <number>` asks for `projectCards` and errors out, which makes `gh api "repos/{owner}/{repo}/issues/<number>" --jq .body` and `gh api "repos/{owner}/{repo}/pulls/<number>" --jq .body` the reads to reach for, plus `gh api "repos/{owner}/{repo}/issues/<number>/comments" --jq '.[].body'` for the thread, which on a long-lived issue is where most of the content is.

**A body edit retriggers CI; a comment does not.** Editing the body fires the `pull_request` `edited` event, so the required checks run again on an unchanged head. A PR comment fires no such event. So put review verdicts, gate evidence and running notes in comments, and reserve body edits for text that has to be in the body (the `Fixes #NN` lines, the summary a merge commit inherits). Where a body edit is genuinely needed on an already-green PR, expect the re-run and wait for it before merging.

### The merge queue

**Approved PRs go into the queue, and nobody rebases by hand to merge.** `gh pr merge <n>` (or **Merge when ready**) adds a PR whose required checks are green to the queue. The queue builds a temporary `gh-readonly-queue/main/...` branch holding the PR on top of `main` plus everything queued ahead of it, `ci.yml` and `e2e.yml` run there through their `merge_group` trigger, and the entry squash-merges when `verify`, `api-e2e`, `browser-e2e` and `full-stack-e2e` all pass. A failing entry is removed and the entries behind it are rebuilt without it. Merge `main` into a branch only to resolve a real conflict.

Repository-side facts the queue depends on:

- Every required check comes from a workflow with `merge_group: { types: [checks_requested] }`; `pnpm check:ci-parity` fails if one loses it, since a required check that never reports stalls the queue.
- The `changes` jobs classify a queue entry by diffing from `github.event.merge_group.base_sha`, so a group of prose PRs still takes the fast lane and `ui_needed` and `api_needed` still skip a suite no queued PR reaches; any doubt runs the full suite.
- Queue runs have their own `gh-readonly-queue/...` ref, so they never share a concurrency group with a PR run, and `cancel-in-progress` is only on for `pull_request`.

**Enabling it is a Code Owner action on the `protect-main` ruleset** (Settings, Rules, Rulesets, `protect-main`, **Require merge queue**). Agents never change rulesets. The settings:

| Setting                                    | Value                                                |
| ------------------------------------------ | ---------------------------------------------------- |
| Merge method                               | Squash                                               |
| Build concurrency                          | 2                                                    |
| Only merge non-failing pull requests       | Yes (`ALLGREEN`)                                     |
| Status check timeout                       | 60 minutes                                           |
| Minimum group size                         | 1                                                    |
| Maximum group size                         | 5                                                    |
| Wait time to meet minimum group size       | 5 minutes                                            |
| Required checks (existing rule, unchanged) | `verify`, `api-e2e`, `browser-e2e`, `full-stack-e2e` |

Build concurrency 2 keeps two entries of about a dozen jobs each inside the runner allowance; 60 minutes clears the 45-minute `browser-e2e` shard timeout with room for queueing. The same change from a shell, which keeps every existing rule and adds or replaces only the queue rule:

```sh
gh api "repos/{owner}/{repo}/rulesets/19714021" \
  | jq '{name, target, enforcement, conditions, bypass_actors,
         rules: ([.rules[] | select(.type != "merge_queue")] + [{type: "merge_queue", parameters: {
           merge_method: "SQUASH", grouping_strategy: "ALLGREEN",
           max_entries_to_build: 2, min_entries_to_merge: 1, max_entries_to_merge: 5,
           min_entries_to_merge_wait_minutes: 5, check_response_timeout_minutes: 60}}])}' \
  | gh api -X PUT "repos/{owner}/{repo}/rulesets/19714021" --input -
gh api "repos/{owner}/{repo}/rulesets/19714021" --jq '.rules[] | select(.type == "merge_queue")'
```

Sources: GitHub Docs, "Managing a merge queue" and "Events that trigger workflows" (`merge_group`), and the REST "Repository rules" reference for the `merge_queue` parameters.

### Triaging a Dependabot pull request

Dependabot raises alerts and opens no pull requests (`CONTRIBUTING.md`, "Dependency updates"). An agent fixes the open alerts in one batched PR on its own branch, with the steps below; a bot PR opened before that change is only a seed.

A bump arrives red, and none of the red is about the bump: the bot edits manifests and writes neither the changeset `check:changeset` wants nor the scaffolding template re-sync `check:templates` wants. For an **npm** bump, one command from the bot's branch fixes both (issues #421 and #834); a `docker/` base-image digest bump is the exception, and its own recipe is at the end of this section.

```sh
gh pr checkout <number>
pnpm changeset:dependabot -- --write   # regenerates the templates, writes one changeset
pnpm verify
```

**One thing to check by eye before the gates: a `codemirror` group pull request must carry all six `@codemirror/*` packages** (issue #712, `CONTRIBUTING.md`, "Dependabot grouping"). They are exact-pinned and depend on each other through `^6` ranges, so a subset resolves two copies of a shared package and `next build` fails on a `TS2345` that names `KeyBinding` rather than any version. `pnpm exec turbo run typecheck --filter=qcms-admin` passes with that tree, so the package-scoped typecheck will not tell you.

Run it without `--write` first if you want to read what it would say. It refuses, naming the file, when the branch carries anything it cannot honestly call dependency maintenance - a source file, an `exports` edit, an app change that would ride into the scaffold - and that refusal is the point: a bot pull request should be red for a reason specific to it. Whatever `verify` reports after that one command is about the dependencies.

**A `docker/` base-image digest bump is the one shape that command does not cover, and it says so rather than guessing** (issues #1003, #1072). The `base-images` group moves the `FROM` digests in `docker/*.Dockerfile`, and `packages/create-qcms-app/templates/common/docker/*.Dockerfile.tmpl` are generated from those files - but a `.Dockerfile.tmpl` is not a generated app manifest, which is the only template shape `scripts/dependabot-changeset.mjs` can describe as a dependency range moving. So it exits 1 with "regenerating the scaffolding templates changed files that are not generated app manifests, so this is not a dependency-only bump", lists the three `.Dockerfile.tmpl` paths, and then says to write the changeset by hand with `pnpm changeset`, describing what actually changed. That is the instruction, not a failure to work around:

```sh
gh pr checkout <number>
pnpm qcms:sync-templates   # regenerates the three .Dockerfile.tmpl copies
pnpm changeset             # one hand-written `create-qcms-app: patch` entry
pnpm verify
```

`.changeset/create-qcms-app-node-base-digest-1003.md` and the changeset #1072 landed on `main` are the shape to copy: name the digest that moved, say that the tag, the stages and the user are unchanged, and say what the new digest resolves to, since the Node patch level inside it is what has to clear the workspace `engines` floor.

## Human gates

Only gates explicitly named by an authoritative task or decision apply. The agent prepares the requested material and parks the branch with `HANDOFF: AWAITING-HUMAN` until the Code Owner responds. Unrelated work may continue when its dependencies and file footprint are independent.

## Surviving usage limits (true unattended runs)

An in-session `/loop` dies when your Claude usage window closes and **won't self-restart** - nothing inside a session can wake itself hours later. For runs that should outlast limit windows, use the supervisor instead:

```sh
# Run it inside the dev container, which is the safety boundary.
bash scripts/agent-loop.sh                 # one conductor, one executor at a time
bash scripts/agent-loop.sh --parallel 3    # up to 3 independent executors
bash scripts/agent-loop.sh --help
```

This is the only supervisor. It launches `/next-work` in a fresh headless root session for every iteration. Durable state lives in claims, branches, PR comments, `HANDOFF.md`, and the ledger. `NEXT-WORK: LANDED` and `RESUMED` continue; `AWAITING-HUMAN`, `BLOCKED`, and `NOTHING` stop. A session crash without a sentinel waits for the retry interval and then recovers from repository state. Progress is written to `agent-loop.log`.

Each iteration owns a process group. When the root session exits or the supervisor is interrupted, every process that session spawned is terminated before another iteration starts: SIGTERM first, then SIGKILL for anything still there after a five-second grace. **A second Ctrl+C during that grace escalates** - it skips the rest of the wait, SIGKILLs the group immediately, and logs that it did (issue #258). That is what an insistent interrupt means to an operator, and before it existed a descendant that ignores SIGTERM outlived the supervisor while the log said everything had been stopped.

### Is the supervisor actually running?

```sh
pnpm agent-loop:status          # RUNNING, STALLED, STOPPED or UNKNOWN
pnpm agent-loop:status --json
```

Ask before you rely on it, because the answer was "no" for a month and nobody noticed (issue #597). The supervisor stopped on 2026-08-01 on a limit-reset sleep that never woke; `agent-loop.log` ends mid-run on that line. Everything since has run in an interactive session instead, while this guide and `CLAUDE.md` both went on presenting the supervisor as the way the loop runs. The first run of this check, on 2026-09-03, reported `STOPPED` with the log 797 hours old - 33 days, and still counting when #597 was closed. Nothing anywhere answered the question, so nobody asked it.

The check reads two facts and reports them together, because either alone misleads. **Liveness** comes from the process table: a supervisor process, its pid and the checkout it is running in. **Currency** comes from `agent-loop.log`, which gains a line at every iteration boundary. A live process whose log has not moved for six hours is `STALLED`, not healthy - six hours because that is the supervisor's own cap on a limit-reset sleep, so a longer silence is not a usage limit. No process at all is `STOPPED`, and the report says whether the log ends on a clean `supervisor exit` or mid-iteration, which is the difference between a deliberate stop and the #597 failure. Where the process table cannot be read the verdict is `UNKNOWN` rather than `STOPPED`: a confident wrong all-clear is the thing being fixed, and it is no better pointing the other way.

The last log line is printed whatever the verdict. In the #597 case it was the line that named the failure, sitting unread beside an mtime that contradicted it.

This is visibility, not supervision. It tells a session what is true; it does not restart anything, and the structural deadlock #597 describes (a stopped loop reads no mail, and mail is the only thing that could tell it to restart) is untouched by it.

## Editing skills/agents while a loop is running

After changing `.claude/skills/` or `.claude/agents/`, restart running sessions. `scripts/agent-loop.sh` starts a fresh root session for each iteration and picks up the current files automatically.

## Monitoring and control

- **State:** `docs/features/README.md` (the ledger) is always current; `git log --oneline` shows what landed; `git worktree list` shows live executors; `pnpm agent-loop:status` says whether the supervisor is running and current.
- **Interrupt safely:** Esc stops the current session; in-flight executor branches survive, and because the pushed branch is the claim, the claim survives with them. A stopped task ends as a live `origin/feat/NNN-*` branch (ideally with a committed `HANDOFF.md`) or as a `blocked (issue #)` ledger row - `/next-task` prefers resuming a handoff over starting fresh.
- **What is waiting on you:** `git ls-remote --heads origin 'feat/*'` lists live claims; for each, the branch tip's `HANDOFF.md` first line says which kind of park it is. `HANDOFF: AWAITING-HUMAN <what>` is one the loop deliberately stepped over and will not resume until you act - those are your queue, and the loop will keep working around them (up to three) rather than stopping. `INTERRUPTED` and `BLOCKED` are ones it will pick back up itself.
- **Stale claim cleanup** (a session died mid-task): check the branch for a `HANDOFF.md`; either resume via `/task NNN`, or, if there is nothing worth keeping, **delete the remote branch** - that releases the claim, with no ledger edit needed (and none possible: `main` cannot be pushed directly). Then `git worktree remove` any leftover under `.claude/worktrees/`.
- **Orphan worktree directories:** `pnpm worktrees:prune` reports every directory under `.claude/worktrees/` that `git worktree list` does not know about, and `pnpm worktrees:prune --apply` removes them. They accumulate silently - 51 orphans among 56 directories, 75 GB, when issue #735 was closed - because a lane whose registration is gone leaves a full checkout behind that no git command reports. The sweep keeps anything registered, anything carrying no `.git` file, anything with uncommitted work, and anything touched in the last 24 hours (`--min-age-hours` moves that window; `--size` adds per-directory sizes).
- **Stale temporary directories:** `/tmp` is a tmpfs with a fixed inode table, not a disk, and it runs out of inodes long before it runs out of space. When it does, nothing says so: every write on the host fails with an ordinary error that never mentions `/tmp`, so it surfaces as a lane that cannot write its PR body, a checkout that dies mid-run, or a tool that fails for no visible reason. On 2026-09-12 the table filled twice in one afternoon (issue #918). `df -i /tmp` is the check; `pnpm tmp:prune` reports the repository-owned leftovers under it - the per-run workspaces named in `TEMP_PREFIXES` in `scripts/prune-tmp.mjs`, each listed there beside the script that creates it - and `pnpm tmp:prune --apply` removes them. It touches nothing younger than 60 minutes (`--min-age-minutes` moves that window), never follows a symbolic link, never leaves the resolved temporary root, and never touches a name no prefix in that list claims, so a Playwright browser profile or another tool's workspace is left where it is. `--count` adds the inode count per entry, which is the number that matters here. `QCMS_TMP_ROOT` moves the root it sweeps, `os.tmpdir()` otherwise: it is read once, where the CLI entry point resolves the root it hands to `main`, and it is the only knob that changes where `--apply` deletes, so an exported value left over in a shell would silently point a later `--apply` somewhere else. **Nothing schedules the sweep.** It is not in `verify`, not in any workflow, and not in the agent loop, so it only ever runs because someone runs it, and recurrence protection for the prefixes whose creators can miss their own cleanup is manual: 108 stale entries were sitting under the temporary root on the development host on 2026-09-13, the day after #918 closed. A report-only run is free and exits 0 whatever it finds (`--strict` is what makes leftovers a nonzero exit), so it costs nothing to run it at the start of a session.
- **Abandoned Testcontainers objects:** a killed run leaves containers, networks and volumes carrying Testcontainers' own label on the daemon. `pnpm testcontainers:prune` reports them and removes nothing: it is a dry run by default, and `pnpm testcontainers:prune --apply` removes what it listed. It never touches an object younger than 2 hours (`--min-age-hours` moves that guard), a container whose state is not clearly dead (`exited`, `dead` or `created`; a running, paused, restarting or unknown one is kept), a network or volume a live container holds, anything without the Testcontainers label, or any Compose stack, so lane seats and the local stack are safe. Container removal omits `--force`, so the daemon itself refuses a running one. `--strict` makes a finding a nonzero exit. Do not run `--apply` on a host where other sessions have live suites unless you accept the age guard as the only protection for their idle objects.

## Permissions tuning

- The allowlist lives in `.claude/settings.json` as `Bash(...)` families. The loop uses `bypassPermissions` inside the dev container, so the allowlist applies only to interactive sessions.
- Getting prompted for something routine? Run `/fewer-permission-prompts` - it scans real transcripts and proposes evidence-based allowlist additions.
- Keep `npm`, `npx`, `yarn`, and `git push --force` denied. Use `pnpm exec` or `pnpm dlx`.

## Conventions the agents follow (so you can spot violations)

One task per PR/branch (`feat/NNN-slug`), with small same-area issues and small chores batched · Conventional Commits with the task number · no force-push on any branch · agent lanes on seats 1 to 9, never seat 0 · no UI PR before the browser walkthrough has passed · **no AI attribution trailers in commit messages** · green-or-clean, where green means **`pnpm verify`** (one command, a superset of CI's unit job; `pnpm check:plan` instead for a fast-lane diff; local runs of the changed Playwright specs for portal/admin/`@roonga/qcms-ui` work, with CI's browser shards as the full gate) · never merge red · discoveries become issues (`phase-4` for cut-line itches), never scope creep · docs named in a task update in the same change.
