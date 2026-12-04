# QCMS port allocation

**Status:** authoritative. This is the **only** place the allocation table is written down. Every other document points here; none restates it. (The repo has been bitten by duplicated tables before: the ordering-exception table once had five divergent copies.)

**Binding as R8** (`PROJECT_INSTRUCTIONS.md`), decided in **ADR-37** (`docs/adr/core.md`), enforced by **`pnpm check:ports`** (`scripts/check-ports.mjs`, part of `check:all`, so `pnpm verify` and CI both run it). Motivated by **issue #255**.

## The rule

**QCMS uses two port blocks and nothing else. Never invent a port.**

Which block something belongs in is decided by **lifetime and audience**, not by what it is:

|              | Block   | Means                                                                                                                      |
| ------------ | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| **4 digits** | `7Sxx`  | A **stable, long-running, human-facing** service. A person may open it in a browser. Exclusive per seat, per machine.      |
| **5 digits** | `17Sxx` | An **ephemeral test harness**. Nothing outside the suite should ever point at it. Owned by a seat, torn down with the run. |

`S` is the **seat**: a single index, `QCMS_PORT_SEAT`, selecting both blocks together. Default **0**.

**Seat 0 is the Code Owner's stack, and CI's.** An agent lane uses a seat from `1` to `9` that no other lane is using, and never seat 0. The dev container's static publishes (`.devcontainer/devcontainer.json`) stay on seat 0 because they are the Code Owner's own stack; a lane running inside the container still takes `1` to `9`.

That split is the judgement to apply to anything new. A long-running preview a human opens is 7xxx-shaped and takes a seat's stable block. A throwaway harness is 17xxx and takes a seat's harness block. Neither one gets a number picked because it looked free.

## The table

Seat `S`, where `S` is `0`-`9`:

| Port    | Service                             | Block   | Notes                                                                                                                                                                                                                                                                                                                                                          |
| ------- | ----------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `7S00`  | portal dev server                   | stable  | `pnpm dev:portal` (`pnpm dev:admin` does not start it). Published out of the dev container. The solo Compose stack (`docker-compose.yml`, brought up by `pnpm dev:up`) publishes its portal here too: same audience, same lifetime, so it takes a seat's stable slot rather than a number of its own, and it cannot run at the same seat as `pnpm dev:portal`. |
| `7S10`  | API dev server                      | stable  | `pnpm dev:portal` and `pnpm dev:admin` each start their own, which is why the two cannot share a seat. Published out of the dev container.                                                                                                                                                                                                                     |
| `7S20`  | dev Postgres                        | stable  | `docker-compose.dev.yml`, **host-owned**. Deliberately _not_ in the container's `appPort`.                                                                                                                                                                                                                                                                     |
| `7S30`  | artifacts server                    | stable  | `pnpm artifacts`. Published out of the dev container.                                                                                                                                                                                                                                                                                                          |
| `7S40`  | admin dev server                    | stable  | `pnpm dev:admin` (issue #281). Published out of the dev container, like `7S00`/`7S10`/`7S30`. The solo Compose stack publishes its admin here as well, for the same reason as `7S00`; `pnpm dev:up` bootstraps an administrator in it so this address can be signed in to.                                                                                     |
| `7S50`  | observability dashboard (dev tools) | stable  | Grafana UI from `grafana/otel-lgtm` in `docker-compose.dev-tools.yml`, which `pnpm dev:up` layers on. Opt-in overlay, never the shipped topology (ADR-20). Its OTLP ingest is **not** published: `admin`, `portal` and `api` reach it at `lgtm:4318` over the Compose network, so the viewer costs one slot rather than two.                                   |
| `7S60`  | database viewer (dev tools)         | stable  | pgweb from the same overlay (so also `pnpm dev:up`), read-only, bound to loopback. A credentialed database client exists here and nowhere else in the topology - see the note below.                                                                                                                                                                           |
| `17S00` | portal dev server (harness)         | harness | Playwright `webServer`. Also the portal **published** by the full-stack Compose stack (`pnpm up:e2e`) and by the scaffolding stack (`pnpm qcms:scaffold-e2e`, task 037), which is why those three cannot share a seat.                                                                                                                                         |
| `17S10` | composed API (harness)              | harness | Bound by the Playwright runner in `globalSetup`. Also the API **published** by `pnpm qcms:scaffold-e2e`, through an override file that harness writes: the shipped topology never publishes the API (ADR-20), and the override is deliberately separate from the `docker-compose.yml` the CLI stamps.                                                          |
| `17S20` | _(unused, deliberately)_            | harness | Mirrors `7S20`. A harness run boots a Testcontainers Postgres on a kernel-assigned port and never wants a fixed one. The slot stays empty so `17S{nn}` maps onto `7S{nn}` without a second table.                                                                                                                                                              |
| `17S30` | in-test OTLP receiver               | harness | Bound by the Playwright runner.                                                                                                                                                                                                                                                                                                                                |
| `17S40` | admin dev server (harness)          | harness | Playwright `webServer`. Also the admin **published** by the full-stack Compose stack and by the scaffolding stack, for the same reason as `17S00`.                                                                                                                                                                                                             |

**Three consumers share the harness block, so no two of them may run at one seat:**
`pnpm verify:browser`, `QCMS_PORT_SEAT=<0-9> pnpm up:e2e` (task 036), and
`QCMS_PORT_SEAT=<0-9> pnpm qcms:scaffold-e2e` (task 037). The last two each take
their own Compose **project name** from the seat and tear down with
`docker compose down --volumes`, which is why the seat is refused rather than
defaulted from a linked worktree: a silent fallback to seat 0 would delete another
lane's stack, not merely read it (issues #296 and #316).

### The one thing outside this allocation: the ingress

The optional Caddy overlay (`docker-compose.proxy.yml`, recipes in
`docs/deploy-ingress.md`) publishes the two standard web ports, and a cloud
load-balancer recipe terminates on the same two. They are deliberately **not** seat
allocated and never will be: they are the numbers a browser assumes, they belong to
one operator-facing deployment rather than to a developer's lane, and two seats of an
ingress cannot coexist on one host anyway. This note exists because this document
claims to be the only place ports are written down, and an operator reading the
overlay should find that claim honest.

Everything behind that ingress still follows the table: Caddy reaches portal and
admin over the Compose network, and the API and Postgres publish nothing at all
(ADR-20).

### The note the two dev-tools rows point at

`7S50` and `7S60` are published by `docker-compose.dev-tools.yml` and by nothing
else. Three properties come with them, and they are the reason those rows are
worth reading rather than merely looking up:

- **They are loopback-only, unconditionally.** The base file's two publishes follow
  `QCMS_BIND_ADDRESS` because an operator with a separate ingress host has a reason
  to widen them. These do not: `127.0.0.1` is written into the overlay. One is a
  dashboard with the image's default login and the other holds a database
  credential, and neither belongs on a network in any deployment.
- **`7S60` is the one credentialed database client in the topology.** After task 056
  the API is otherwise the only process holding a database credential at all
  (ADR-35), which `docker-compose.yml` calls "a control rather than an omission" in
  the admin service. The viewer therefore connects as `qcms_ro`, a role created by
  the overlay with PostgreSQL's predefined `pg_read_all_data` and nothing else, with
  `default_transaction_read_only` set on the role. Never the application credential.
- **The collector gets no slot.** `api` and `portal` reach it at `lgtm:4318` inside
  the Compose network. An unpublished container port is the image's business, not an
  allocation, which is what keeps the toolbox at two slots rather than three.

Concretely:

```
seat 0 (default, and CI)   7000 7010 7020 7030 7040 7050 7060   |   17000 17010 17030 17040
seat 1                     7100 7110 7120 7130 7140 7150 7160   |   17100 17110 17130 17140
seat 2                     7200 7210 7220 7230 7240 7250 7260   |   17200 17210 17230 17240
...
seat 9                     7900 7910 7920 7930 7940 7950 7960   |   17900 17910 17930 17940
```

**Seat 0 is exactly today's allocation.** An existing developer and CI set nothing and see 7000 / 7010 / 7020 / 7030 / 7040 unchanged. That is a compatibility contract, asserted in `apps/portal/e2e/support/port-seat.test.ts`, not just an intention.

## Where it lives in code

`scripts/ports.mjs` is the only place the arithmetic is written:

```js
import { stablePort, harnessPort, composeProjectName } from "./scripts/ports.mjs";
stablePort("portal"); // 7000 at seat 0, 7100 at seat 1
harnessPort("otlp", 2); // 17230
```

- Root dev scripts import it directly: `dev-stack.mjs` (behind `pnpm dev:portal` and `pnpm dev:admin`, whose entry points are two thin files), `dev-compose.mjs` (behind `pnpm dev:up` and `pnpm dev:down`, which takes its four published ports and its Compose project name from here), `dev-admin-reset.mjs` (behind `pnpm dev:admin:fresh`, which takes the seat's Compose project name and database port from here and refuses when the two disagree) and `serve-artifacts.mjs`.
- The Playwright harness reaches it through `apps/portal/e2e/support/port-seat.ts`, which adds the startup refusals below.
- `apps/*/e2e/support/harness-config.ts` derive every harness port from it; there are no port literals left in either.

## The `QCMS_PORT_SEAT` contract

- **Unset or empty** means seat `0`, except for teardown (`pnpm dev:down`) in the primary checkout, which refuses until the seat is named (`assertTeardownSeatChosen`, `scripts/ports.mjs`).
- **Otherwise it must be a single digit `0`-`9`.** Anything else throws immediately, naming the variable, the offending value and this document. It is never coerced and never silently falls back to 0: falling back to 0 is precisely how a run lands on another seat's ports without anyone noticing, which is the defect this whole scheme exists to remove.
- It is listed in `turbo.json`'s `globalPassThroughEnv`. turbo 2.x runs tasks in strict env mode, so without that entry the variable would reach `pnpm test` and never reach Vitest, leaving a seat on 0 inside the test run and on its real seat everywhere else.
- The Playwright suite prints its seat and its four ports on every run, so a run's own output says which seat produced it.

## Why these numbers

Worth recording, because each of these was got wrong at least once on the way here.

**Why `7xxx` for human-facing.** It is what the repo already used, it is memorable, and it is far from anything a developer's other tooling claims. Keeping it four digits is what makes the two blocks distinguishable at a glance.

**Why not `7xxxx` for the harness.** "Five digits, keep the 7" reads as `70000` and up. The maximum TCP port is **65535**, so that block is not merely unwise, it cannot bind at all. `17xxx` keeps the mnemonic (a `7` in the same place) and stays legal.

**Why a fixed port must stay out of the OS ephemeral range.** The kernel hands out auto-assigned source ports from `net.ipv4.ip_local_port_range` (32768-60999 on a stock Linux, and on the machine this was developed on). A _fixed_ listener inside that window binds successfully almost every time and then, rarely, loses the race to a socket the kernel already assigned. That is the worst possible failure class: unreproducible, and indistinguishable from a real startup failure. `17xxx` is comfortably below it. The safe fixed windows are `10000-32767` and `61000-65535`.

The range is **read at runtime**, not hard-coded: it is tunable, and CI runners differ, so one machine's measurement is not a fact about the next one. `assertSeatPortsOutsideEphemeralRange` fails at startup, naming the ports and the range, on a machine that moved the window under the block.

**Why the OTLP receiver is not on 4318.** 4318 is the OTLP/HTTP default. A developer running the documented local trace viewer (`docs/DEVELOPER_GUIDE.md`) holds it, and the suite must neither silently export into that viewer nor fail to bind because it is taken. The old harness picked 4319 to sidestep this by hand; the seat scheme satisfies the same intent by construction, since the whole allocation is elsewhere.

**Why 7S20 is host-owned and out of `appPort`.** The dev Postgres runs on the **host** via `docker-compose.dev.yml`, which publishes the port itself. If the dev container also claimed it in `appPort`, whichever started second would fail to bind: `docker compose up` with "port is already allocated", or container creation outright. The container reaches the database over the host gateway instead. It stays in `forwardPorts` only for the editor label, which is a no-op on the CLI route.

**Why one seat index and not two knobs.** Two indices (one per block) would need to be kept in step by hand, and the failure of forgetting is silent. One number is one thing to say and one thing to check.

**Why nine is the ceiling, deliberately.** A single digit is what keeps `7Sxx` four digits and `17Sxx` five. Ten concurrent dev stacks or browser suites already exceed what one workstation can honestly run: the browser suite alone drives a Testcontainers Postgres, a composed API and two Next dev servers. The limit is a design statement, not an oversight to be widened later.

## Startup refusals

Three in the browser harness, all at Playwright config load, which is before any `webServer` entry is evaluated and therefore before `reuseExistingServer` can adopt anything.

1. **A worktree must name its seat.** If `QCMS_PORT_SEAT` is unset and the repo root is a **linked git worktree** (its `.git` is a file, not a directory), the run refuses. See "the residual risk" below for why this specific tell. The primary checkout and CI keep the silent default, except that `pnpm dev:down` there must name its seat (see "Refusal 1 also guards" below).
2. **Ephemeral-range check** (above).
3. **Occupancy check.** If anything is already listening on this seat's harness ports, the run refuses and names the occupant's pid and `/proc/<pid>/cwd`. The one exception is a **portal or admin dev server whose cwd is this exact worktree and which answers a readiness request right now**. The composed API and the OTLP receiver are never adopted, whoever owns them: the runner binds both itself, once per run, so a live listener there is a leak or a concurrent run.

An occupant whose owner **cannot be determined** is refused, not adopted. "Cannot tell whose it is" and "it is mine" must never collapse into the same outcome; that collapse is exactly how a false green is produced.

**The readiness half of exception 3 is a third case, and it was learned the expensive way** (issue #295). "A dev server in my worktree" and "a dev server still owned by a live run" are not the same condition, and only the second makes adoption safe. A browser run killed mid-suite leaves its `next dev` servers reparented to pid 1, still bound to the seat and still reporting this worktree as their cwd, so they satisfied every structural test the check made while answering nothing useful. The next run adopted them and died on a two-minute timeout per test, seven red with hours more queued: exactly the outcome the seat scheme exists to replace with a named error. So adoption now also requires a live answer - a status below 400 on the same path the corresponding `webServer` entry polls (`/` for the portal, `/healthz` for the admin), within five seconds. The probe runs in a child process (`apps/portal/e2e/support/ready-probe.mjs`) because the preflight is synchronous by construction and Node has no synchronous HTTP client, and it runs only when something is already holding the port, which is never the ordinary case. A listener that fails it is named as an orphan and refused with the advice to kill it. The other half of the same problem is upstream: `scripts/dev-stack.mjs` now reaps its child tree on every exit path rather than only on a signal (issue #350), so the launcher stops producing orphans the harness would otherwise have to survive.

**Refusal 1 also guards the full-stack Compose harness** (`scripts/compose-e2e.mjs`, issue #296), before it dispatches a subcommand and therefore before it spawns anything. It is the more dangerous of the two callers: the seat selects that stack's Compose **project name**, and teardown runs `docker compose down --volumes --remove-orphans` under it, so a run that silently adopted seat 0 would not merely read another lane's stack, it would delete it. The rule itself lives once, in `scripts/ports.mjs` (`assertPortSeatChosen`); each caller supplies only the command to name in the message. `pnpm dev:down` (`scripts/dev-compose.mjs`) uses `assertTeardownSeatChosen`, which adds one rule: in the primary checkout too, an unset `QCMS_PORT_SEAT` is refused, because seat 0 holds the developer's own long-lived stack; `QCMS_PORT_SEAT=0 pnpm dev:down` is the explicit form. `dev:up` keeps the silent default. The other two refusals stay Playwright-only.

`pnpm dev:admin:fresh` (`scripts/dev-admin-reset.mjs`) is the third caller of that rule, and the one that adds to it. It removes the `qcms-dev` / `qcms-dev-s<N>` project behind `pnpm dev:admin` and `pnpm dev:portal` with its volume, so on top of naming the seat it refuses an explicit seat 0 without `--confirm-seat-0`, refuses a `COMPOSE_PROJECT_NAME` that is not that seat's dev:admin project, and refuses outright when `composeProjectName()` stops returning the name this command knows. The seat-0 flag is refused on any other seat, so it stays a deliberate answer rather than a habit. `--dry-run` prints the project, the volumes the compose file declares for it and the two `docker compose` invocations without running either; what `--volumes` removes is Compose's answer, not a reading of the daemon. It has no in-use check, by the Code Owner's ruling, and like `dev:down` it cannot tell whose stack a seat holds, so the rule outside the code is unchanged: stop `pnpm dev:admin` first, never name a seat another lane is on, and `docker compose ls` says which exist. `docs/DEVELOPER_GUIDE.md` has the operator's version.

For refusal 2 that is a clean reason: it is about `reuseExistingServer` and about processes bound in-runner, neither of which the Compose harness has. For refusal 3 it is a weaker one, and worth stating honestly (issue #335). A previous run's leaked forwarder holding this seat's harness ports gives the Compose harness a bare `EADDRINUSE`, where the browser harness would have named the pid and the owning checkout - and a leak poisoning the next run at a seat is exactly the failure #318 is open about, so it is the harness where naming the occupant would be worth the most. What stands in the way is not a reason but a boundary: `seatOccupants` / `assertSeatPortsUsable` live in `apps/portal/e2e/support/port-seat.ts`, TypeScript compiled by nothing, and `scripts/compose-e2e.mjs` is plain JavaScript that bare `node` runs with no build step. Sharing them means first moving the `/proc` reader down beside `scripts/ports.mjs`, where both callers can reach it. That move belongs with #318 rather than ahead of it.

Reading `/proc/<pid>/cwd` is not incidental: it is how the original collision was caught by hand (issue #255). The refusal automates that read so the next person gets the answer in the error message.

### The occupancy check is a diagnostic, not the safety property

**Say this plainly, because it is easy to mistake:** probing before binding cannot make concurrent binding safe. Between the probe and the bind there is a window, and another run can take the port inside it. A sibling lane demonstrated exactly that on 2026-08-02: it checked ownership, found the ports free, started, and lost the race to a _third_ lane that claimed them in the intervening seconds. It cost a wasted suite run and about fifteen minutes.

What that lane got in the end was an `EADDRINUSE`, and that was **luck**. Had `reuseExistingServer` won the race instead, it would have run its specs against the other lane's tree and reported green.

So the occupancy check earns its place as a fast, clear error for the common case (someone forgot to set a seat) and as a way to name the occupant instead of making the next person read `/proc` by hand. It is not the mechanism. **Per-seat isolation is the mechanism**: its job is to make sharing not happen, rather than to detect sharing after the fact. Two runs that share a seat number are still broken, and no amount of probing changes that.

### `reuseExistingServer` is the amplifier

Without it, a port collision is a noisy `EADDRINUSE`. With it, a port collision is a silent green run against somebody else's tree. That asymmetry is the entire reason issue #255 is a gate-integrity item rather than an inconvenience, and it is why the flag deserves its own treatment rather than being left at `!CI`.

It **does not** stay `!CI`. It is now computed per server, and is true only when a portal or admin dev server is **already listening, its `/proc/<pid>/cwd` is this exact worktree, and it answers a readiness request**: the case it was actually there for, where reuse tests the tree you are in. In every other state, including the ordinary one where the port is free at config load and the orphan case above, it is **false**. So a run that loses the bind race to a process arriving a second later fails loudly instead of adopting the winner. That is the direction a race has to fail in, and it is the part the probe on its own cannot give you.

CI is unaffected: it never reuses, as before.

### The residual risk is a seat collision, not a port collision

Once seats exist, the only remaining way this fails is **two runs picking the same seat**. What happens then is exactly what happened before seats: they contend for the same four ports, and the first startup refusal that notices wins. With `reuseExistingServer` now off for a free port, that contention surfaces as a refusal or an `EADDRINUSE`, not as a false green. It is still a broken run, and still a wasted one.

The default cannot simply be removed: seat 0 has to stay byte-identical for an existing developer and for CI, which is the compatibility contract that makes this change safe to land in one step. But the population that actually collides is neither of those. It is concurrent agent lanes, and by this repo's own rules every one of them runs in a `git worktree`.

So the default is **loud exactly where it is dangerous**: a linked worktree with no `QCMS_PORT_SEAT` set is refused at startup, naming the variable, before anything binds. A linked worktree is detectable at zero cost because its `.git` is a file (`gitdir: ...`) where a primary checkout has a directory. `QCMS_PORT_SEAT=0` remains a perfectly good answer when nothing else is running: what is refused is silence, not the value.

An orchestrator running N lanes should hand each lane its seat number explicitly, the same way it hands out worktrees. That is the claim step, and it is deliberately manual rather than discovered: an automatic "find a free seat" would reintroduce the ambiguity this replaces, where nothing in a run's output says which seat it actually got.

## What went wrong (issue #255), so the shape is not re-derived

The harness ports were compile-time constants: portal 3100, admin 3200, composed API 4010, OTLP receiver 4319. None was overridable. The root Playwright config sets `reuseExistingServer: !CI`.

So when a second agent lane started a browser run while a first lane's dev servers were still up, Playwright did not fail to bind and did not warn. It **reused** the first lane's servers, and the second lane's specs exercised the first lane's worktree. The second lane saw a full green run with nothing in the output to say otherwise, and the merge gate treats a green `verify:browser` as evidence. A false green there is indistinguishable from a real one.

The root cause was not carelessness: there was no mechanism by which two lanes _could_ avoid each other, so "do not collide" could only ever be a discipline. The best a careful lane could do was edit the four tracked constants to private values, verify ownership through `/proc/<pid>/cwd`, run, and remember to revert. Two lanes did versions of that dance on 2026-08-02 and were burned in two different ways. The seat is the mechanism that removes it, and the gate is what stops the rule decaying back into folklore.

## Multiple developers and multiple concurrent seats

**Status: partly proven, mostly design intent.** Marked per item below. Two concurrent _harness_ seats have been exercised end to end. The two-human-seat story has not been run, because it needs a dev-container rebuild.

### What is exclusive, and at what scope

- **The stable block is exclusive per machine, per seat.** Seat 0's 7000 / 7010 / 7020 / 7030 / 7040 are host binds. Two checkouts, two developers, or two dev containers on one host cannot all run seat 0's stable stack: the second one fails to bind.
- **The dev container name is exclusive too, and collides first.** `.devcontainer/devcontainer.json` pins `--name=qcms-dev-container`. Two seats would clash on that name before they ever clashed on a port. A seat-suffixed name is the obvious shape; see the devcontainer note below.
- **The harness block is exclusive per seat but cheap to move.** It is bound by whichever host runs the tests, for the duration of the run.
- **The Compose project name matters as much as the port, and the failure is worse than sharing.** Two Compose stacks with the same project name **are the same stack**. A second seat that moved only `QCMS_DB_PORT` would hand Compose the same project with a changed port mapping, so `docker compose up -d` **recreates** the running container on the new port against the same volume: seat 1 does not quietly join seat 0's database, it **takes it away mid-session**, leaving seat 0's processes dialling a port nothing serves. Nothing errors on either side. That is what makes the project name necessary rather than tidy. `composeProjectName()` returns `qcms-dev` at seat 0 and `qcms-dev-s<N>` otherwise; `scripts/dev-stack.mjs` exports it as `COMPOSE_PROJECT_NAME`, which outranks the `name:` in the compose file. Named volumes are namespaced by project, so a distinct name gives a seat its own data as well as its own container. _(Proven for seat 0 by the existing dev path; the seat-N branch is unit-tested, not yet run.)_

  There are two more project names on the same rule, both derived beside that one and neither ever equal to it or to each other at any seat: `${composeProjectName()}-full-stack-e2e` for the throwaway harness stack (`scripts/compose-e2e.mjs`), and `localStackProjectName()` for the full local stack `pnpm dev:up` brings up - `qcms-local-stack` at seat 0, `qcms-local-stack-s<N>` otherwise, spelled out rather than suffixed so `docker compose ls` and Docker Desktop show a group a person recognises. `pnpm dev:down` addresses that same name, computed once so the two cannot disagree; `COMPOSE_PROJECT_NAME` outranks it, as it does for the dev database.

### How a seat claims its number

**Explicit `QCMS_PORT_SEAT` is the contract**, and a linked worktree with no seat set is refused at startup rather than defaulted. The reasoning, and why probing is not a substitute, is in "the residual risk" above.

Practically: seat 0 for the single developer and for CI; seats 1-9 for concurrent agent lanes, assigned by whatever is orchestrating them.

### Container versus host: which layer actually collides

This is the part that is easy to get wrong, so state it precisely:

- **Inside a container, ports do not collide across containers.** Each has its own network namespace, so two dev containers can both have a process on 7000 internally with no conflict at all.
- **Publishing collides on the host.** `appPort` (and `docker run -p`) bind on the Docker host. Two containers publishing 7000 cannot both start.
- **Most of the harness block is never published**, and that is why `appPort` and `forwardPorts` need **no change** for this allocation. `17S10` (composed API) and `17S30` (OTLP receiver) are bound by the Playwright runner itself, and `17S00`/`17S40` are bound by the Next dev servers under `verify:browser`: all in one process tree on one host, reached only from there. _(Verified by inspection of `playwright.config.ts` and both server wrappers: every URL on that path is `localhost`/`127.0.0.1`.)_
- **The one exception is the full-stack Compose stack, and it is the exception that produced a bug.** `pnpm up:e2e` genuinely **publishes** `17S00` and `17S40` on the Docker host (task 036), bound to that host's **loopback** by `docker-compose.yml`. Inside the dev container that host is not this process: `docker compose` drives the mounted host socket (docker-outside-of-docker, ADR-29), so the stack comes up as sibling containers and no sibling can reach a host-loopback listener at **any** address. The suite died in `beforeAll` with `ECONNREFUSED` while every container reported healthy, which made `pnpm up:e2e` CI-only from the environment this repo calls canonical (issue #316).

  Two repairs were rejected before the one that landed, and the reasons are the useful part. **Widening the publish** (to `0.0.0.0`, or to the Docker bridge) trades away the property that bind exists to protect and is not available: `docker-compose.yml:12-17` keeps the authoring admin off every network the host can reach, and Docker's forwarding rules sit ahead of the host firewall. **Browsing the host gateway instead of `localhost`** fails for a subtler reason: a `Secure` cookie can only be stored by a **trustworthy origin**, and browsers count `http://localhost` as trustworthy but a bare IPv4 gateway as not. So the gateway drops better-auth's session and two-factor cookies, admin sign-in appears to succeed and bounce, and the only way to make it work is to turn `Secure` off locally, which would make the local run exercise a **different cookie configuration than CI**: the check would keep reporting green having quietly stopped covering the auth boundary it exists for.

  What landed keeps the browsed origin on `http://localhost:<harness port>` in **every** environment, and makes that address real inside the container: the harness joins the Compose network and forwards this container's own loopback to the service containers (`scripts/loopback-forward.mjs`). Publishing then plays no part in how the suite connects, which is exactly why the bind can be left alone. Measured before it was built: from the dev container a sibling's unpublished port times out (Docker's cross-bridge isolation drops it) and connects after `docker network connect`. A plain host checkout and CI never build any of it: `localhost` already reaches the published port there, so `isInDockerContainer` returns false and the forwarder does not exist.

- **The Testcontainers Postgres is a sibling on the host** with a kernel-assigned port, so it never enters this allocation at all.
- **`QCMS_DOCKER_PUBLISH_HOST` is the escape hatch for the host half of this question, and it is not a port.** This document owns which numbers we allocate; `scripts/docker-host.mjs` owns which _host_ a published number is reachable on from the process asking (`localhost` on a host checkout and on CI, the default-route gateway inside the dev container). Setting the variable takes that answer as given before anything is probed, for an unusual routing table, a rootless or remote daemon, or a gateway that is not the host. It is documented for use in [`DEVELOPER_GUIDE.md`](DEVELOPER_GUIDE.md), and noted here because the same value picks the database host `pnpm dev:portal` and `pnpm dev:admin` dial, so a wrong one reads as a dev server that cannot find Postgres. The full-stack Compose harness does not consult it at all (issue #335).

### The devcontainer, honestly

`appPort` is **static JSON**; it cannot read a runtime value the way a script can. The devcontainer specification does define `${localEnv:VAR}` substitution, and it is used for `runArgs`, `mounts` and `containerEnv` in practice, but **whether it applies to `appPort` has not been verified here** and could not be: testing it requires rebuilding the container, and a live session was running inside it. Treat it as unverified.

The honest alternatives for a second human seat, in preference order:

1. Run the second seat **outside** a dev container (a plain host checkout), which needs nothing but `QCMS_PORT_SEAT`.
2. Launch the second container by hand with explicit publishes (`docker run -p 7100:7100 -p 7110:7110 -p 7130:7130 ... --name qcms-dev-container-s1`).
3. Edit `appPort`, `forwardPorts`, `portsAttributes` and `--name` for that machine and rebuild. A local edit, not something to commit.

**The seat _scheme_ needed no devcontainer change, and got none.** What did need one is a different question, and issue #281 is the case: `7S40` was in the table from the start, but nothing published it, so the admin answered inside the container and a host browser got connection refused. Seat 0's `7040` is now in `appPort`, `forwardPorts` and `portsAttributes` alongside 7000 / 7010 / 7030. That is a change to the **published set**, not to the allocation, and it inherits the same limits as the rest of this list: static JSON, seat 0 only, and it does not reach a container that is already running.

**A devcontainer edit needs a rebuild.** `devcontainer up` reuses a running container and silently ignores a changed `appPort` (`docs/DEV_CONTAINER.md`), so an existing container keeps publishing what it published when it was created. `pnpm devcontainer status` warns when `devcontainer.json` is newer than the running container; `pnpm devcontainer rebuild`, run **from the host**, is the fix. Until then `pnpm dev:admin` still works inside the container and is reachable from a host browser only through the editor's port forwarding.

### Remote and Codespaces

Each Codespace is its own machine, so seats do not interact across them: a Codespace can stay on seat 0. `forwardPorts` drives the editor's tunnel there rather than a host bind, so the host-collision reasoning above does not apply. Nothing further is claimed; this has not been exercised.

## Runbook

### Day one, one developer

Do nothing. You are seat 0, on the ports every document already names.

### Running a second concurrent lane

```bash
QCMS_PORT_SEAT=1 pnpm verify:browser        # harness on 17100/17110/17130/17140
QCMS_PORT_SEAT=1 pnpm dev:portal            # stable stack on 7100/7110/7120, project qcms-dev-s1
QCMS_PORT_SEAT=2 pnpm dev:admin             # stable stack on 7240/7210/7220, project qcms-dev-s2
QCMS_PORT_SEAT=3 pnpm up:e2e                # harness on 17300/17340, project qcms-dev-s3-full-stack-e2e
QCMS_PORT_SEAT=4 pnpm qcms:scaffold-e2e     # harness on 17400/17410/17440, project qcms-dev-s4-scaffold-e2e
```

`dev:portal` and `dev:admin` each start their own API on `7S10`, so they need **different**
seats rather than different front-end ports. That is the price of the shared SEC-4 token
being in-memory only: neither can join an API it did not start, because nothing outside
that process can learn the token (issue #281). Only seat 0's stable block leaves the dev
container, so a second seat's admin is reachable from a host browser only on a host
checkout or a hand-published container.

Export it once per shell if a lane runs several commands. Every consumer reads the same variable.

### A port refuses to bind

1. Read the error. The Playwright refusal already names the port, the pid and the occupying process's working directory.
2. If the occupant is another seat's run, pick a free seat: `QCMS_PORT_SEAT=<n>`.
3. If you cannot tell what holds it: `ss -ltnp 'sport = :7000'`, or `readlink /proc/<pid>/cwd` on the listening process. That read is what caught issue #255 in the first place.
4. If the dev container will not create because 7000 or 7010 is taken, it is a host process or another qcms dev container: `pnpm devcontainer status`, then stop the other one. See `docs/DEV_CONTAINER.md`.

**Do not reach for a random free port.** That is how 3300/3301 happened (see below).

### An ad-hoc preview or spike

Take a seat, do not invent a number.

A worked example, from the night this allocation was written: a preview stack for the Code Owner was put on **3300 / 3301**, with its database on 7020 and a second artifacts server on 7031. Every one of those is outside the allocation, and 7031 in particular is inside the stable block but not on any grid line, which makes it invisible to anyone reading the table. Under this rule that stack is long-running and human-facing, so it is `7Sxx` shaped: it takes a free seat and runs on `7S00`/`7S10`/`7S20`/`7S30`. Nothing about it needed a new number.

## What the gate can and cannot see

`pnpm check:ports` matches a number only where the surrounding syntax says "this is a port": a URL authority, a `--port` flag, a `docker run -p` host side, an assignment or property named `port`/`*_PORT`/`*Port`, a devcontainer `appPort`/`forwardPorts` array, a `${VAR:-NNNN}` default, and the prose form `port NNNN`. It deliberately does **not** scan for bare four-digit numbers: years, byte caps, timeouts and pixel sizes are everywhere, and a gate that fired on those would be switched off within a week.

Coverage is tracked text: `.ts .tsx .js .jsx .mjs .cjs .md .yml .yaml .sh`, the container image definitions (`*.Dockerfile`), and the named JSON and env files where a port genuinely gets declared. Image definitions were added by issue #730: a `HEALTHCHECK` dials a URL authority, which is a shape the scanner already recognised, in a file it did not read, so `docker/api.Dockerfile`'s healthcheck port was unscanned rather than exempted. It is exempted now, along with the admin's and the portal's, for the reason under "What this does not cover" below: those are the containers' own listening ports.

The other half of that has to be written down too, because an unwritten limit is how a gate gets trusted beyond its reach - exactly how the #74 GHCR mirror stayed bypassed inside `verify` for weeks. These three evasions were **measured** against a clean tree and all three passed:

| Evasion                                | Why it slips through                                                                                                                                                                                                                   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `const PORT = 9998;`                   | a standalone all-caps `PORT` is not in the identifier alternation (which covers `port`, `Port`, `_PORT`, `xPort`)                                                                                                                      |
| a `--port NNNN` flag in `package.json` | a shape the scanner _does_ recognise, in a file it does not read. Broad `.json` is excluded on purpose: the append-only golden corpus (ADR-18) must never be something a gate can demand an edit to. A coverage gap, not a pattern gap |
| `- "9988:5432"` in a Compose file      | only the `${VAR:-NNNN}` default form is scanned, not a bare publish mapping - the form `docker-compose.dev.yml` uses for its own port                                                                                                  |

A port built by arithmetic or assembled in a template literal is inherently out of reach. That is not a defect to fix; it is why **R8 is a rule about derivation, not a rule about literals**. Deriving from `scripts/ports.mjs` is the only thing that makes those cases safe.

So: **a clean run means "no port is written in one of the recognised shapes", never "no port outside the allocation exists".**

Two more things the numbers can mislead about:

- **The `ALLOWED` list is not a map of what the gate reads.** It was written defensively while migrating and accumulated 8 entries the scan could never reach, so it overstated the gate's reach: an entry existing is not evidence the gate sees that file. Those 8 are gone, and `check-ports.test.ts` now fails on any exemption that stops firing, so the list stays exactly the set of findings the gate really suppresses. It still says nothing about the files or numbers no pattern matches in the first place, which is the whole point of the table above.
- **The startup occupancy check depends on `/proc`.** `occupantOfPort` returns `undefined` when `/proc/net/tcp` is unreadable, so on a platform without it (macOS, or a restricted container) the refusal is **silently inert** and a run proceeds as though the ports were free. It degrades safely rather than dangerously - per-seat isolation is untouched, and `reuseExistingServer` stays off for a port that looks free - but the refusal is not the absolute backstop the section above might read as. It is a Linux convenience on top of the seat, not a substitute for one.

## What this does not cover

- **Adopter-facing defaults.** The API's shipped default listen port (3000) is a product default for people deploying QCMS, not an allocation on a QCMS developer's machine (ADR-20: the API container is never published). Every QCMS dev path passes `7S10` explicitly. Likewise `5432` where it names Postgres's own well-known port inside a container.
- **Container-internal ports.** What a shipped image listens on is the image's business: the three application Dockerfiles' `HEALTHCHECK` dials the server inside the container, and Compose maps the seat's `7Sxx` slot onto it. The host side of every publish mapping is an allocation; the container side never is.
- **Third-party tools you run yourself.** The optional local trace viewer in `docs/DEVELOPER_GUIDE.md` uses Jaeger's and Aspire's own ports. Those are their allocation, not ours.
- **Kernel-assigned ports.** Testcontainers, and any test that binds port `0`, are outside this entirely and should stay that way.

Each exemption is pinned to a specific file, with its reason, in `scripts/check-ports.mjs`'s `ALLOWED` list. Adding one is a deliberate act with a written reason, which is the point.
