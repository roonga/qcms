# QCMS operations guide

Running a QCMS deployment: what the processes expect from their environment, what
their health signals mean, how to upgrade one, and the runbooks for the things that
actually page someone.

This guide is topology-agnostic. The two deployment shapes it applies to are the
single-host Compose stack (`docker-compose.yml`, quickstart in `README.md`) and the
segmented multi-instance shape (`docs/deploy-enterprise.md`). Ingress and TLS are
operator infrastructure and live in `docs/deploy-ingress.md` (ADR-20). Backup policy
and the restore drill live in `docs/backup-restore.md`.

## Process model

| Process       | Image                      | Holds a database credential | Serves                                        |
| ------------- | -------------------------- | --------------------------- | --------------------------------------------- |
| `qcms-api`    | `docker/api.Dockerfile`    | yes, the only one (ADR-35)  | the API route groups its `QCMS_MOUNT` selects |
| `qcms-portal` | `docker/portal.Dockerfile` | no                          | the respondent surface, as a strict BFF       |
| `qcms-admin`  | `docker/admin.Dockerfile`  | no                          | the authoring surface, as a strict BFF        |
| `migrate`     | `docker/api.Dockerfile`    | yes                         | nothing; runs once and exits                  |

Both front ends reach the API over the internal network and hold no database
credential of their own. That is a control, not an accident: after task 056 the API
is the sole domain-data client, so a compromised BFF cannot read the database
directly. The admin's import-surface test refuses a database import outright.

### What is in the images

All three are two-stage builds on one digest-pinned `node:26-bookworm-slim` base. The
build stage installs the whole workspace and compiles it; the runtime stage receives
only what the process needs, runs as the unprivileged `node` user, and listens on 3000
inside the container. **The base is what the digest says, with no exception**, which is
worth stating because for two weeks it was not: between 2026-10-10 and 2026-10-24 each
runtime stage upgraded `perl-base` from `bookworm-security` at build time, because
Debian had fixed five criticals against it and no published base digest carried the
fixed package (issue #1047). The published digest pinned today installs
`5.36.0-7+deb12u4`, which was that layer's own removal condition, so the layer is gone
and two builds of one commit on different days install the same packages again (issue
#969). Every image carries `org.opencontainers.image.title`, `.version`
and `.source`; `pnpm qcms:build-images` stamps a real version (the workspace version
plus the short commit, marked when the tree was dirty) and attaches an SBOM and SLSA
provenance attestation, which is what the `Images` workflow runs before it publishes
`ghcr.io/<owner>/qcms-<app>` under the full commit SHA and `latest` from `main`.

The two Next front ends ship **Next's standalone output** (issue #291,
[`output: "standalone"`](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)).
`next build` traces the modules the server actually loads and writes them, with a
minimal `server.js`, under `apps/<app>/.next/standalone`; the runtime stage copies that
tree and the `.next/static` directory Next deliberately leaves out of it, and nothing
else. There is no dependency install in the runtime stage, no second copy of the
workspace, and no copy of the build's `.next/cache`. Two things follow that an operator
can see from outside:

- **The command is `node apps/portal/server.js`** (or `apps/admin/server.js`), not
  `next start`. The minimal server takes no flags, so the bind address and the port
  are read from `HOSTNAME` and `PORT`, which the images set to `0.0.0.0` and `3000`.
  Overriding `PORT` moves the listener, and the image's own `HEALTHCHECK` still dials
  3000, so move the published port instead (`QCMS_PORTAL_PORT`, `QCMS_ADMIN_PORT`).
- **The front-end images are roughly a third of their previous size** - 0.31 for the
  portal and 0.28 for the admin, as #291 measured them - because what used to reach the
  runtime stage was a pruned production install of the whole app plus every byte of
  `.next`, cache included.

Nothing else about the contract moved: the same variables, the same port, the same
non-root user, the same healthcheck paths in the table below.

The API image has no standalone tracer to lean on, so it ships a **pruned production
install**: the build stage runs `pnpm --filter qcms-api deploy --legacy --prod
--no-optional /opt/qcms` and the runtime stage copies that directory and nothing else.
`--no-optional` is the half that is easy to lose and was missing until issue #877. The
image's SBOM listed 680 npm packages, among them `vitest`, `@playwright/test`,
`testcontainers`, `drizzle-kit`, `tsx`, `jsdom`, `next` and `react`. None of it ran.
`--prod` was not at fault: the tooling arrived as resolved **optional peer**
dependencies (`better-auth` declares optional peers on `vitest`, `next`, `react` and
`drizzle-kit`; `@roonga/qcms-db` declares them on `testcontainers`), pnpm records each
satisfied optional peer under that snapshot's `optionalDependencies`, and `--prod`
prunes `devDependencies` only. Pruning them took the SBOM from **680 npm packages to
287** and the image from **202 MB to 90 MB** of compressed layers, 125 MB of which was
the one `node_modules` layer, now 13 MB.

That is now a property the build **asserts** rather than a state of affairs.
`scripts/image-dev-deps.mjs` derives the set of names this workspace declares only as a
`devDependency`, reads the SBOM the build just generated, and fails
`pnpm qcms:build-images` if any image lists one - before the `Images` workflow pushes
anything. The front-end images were already clean, and they are held to the same line.
The exception it allows is `@types/*`, because production packages upstream declare
those as real dependencies (`@opentelemetry/instrumentation-pg` declares `@types/pg`)
and they ship declaration files and no code.

One local-only trap if you run that deploy command by hand in a checkout: `pnpm deploy
--prod` rewrites `node_modules/.pnpm-workspace-state-v1.json` to say the last install
was production-only, after which every `pnpm <script>` in that checkout tries to
reinstall and, with no TTY, aborts with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`.
`pnpm install --frozen-lockfile` puts it back. Nothing inside the image is affected,
because the build stage runs no script after the deploy.

### What is known to be wrong with them, and how to find out

The same SBOM is scanned for vulnerabilities (issue #894). The `scan` job in
`.github/workflows/images.yml` runs grype over the SPDX document each image's build
attached, on every push that builds an image and again every Monday on a schedule. It
pulls no image and holds no registry credential: the SBOM is a workflow artifact, and
`grype sbom:<file>` reads one directly.

**Where to read it.** The `image-scan-report` artifact on the run, kept 90 days. It
carries the full grype JSON per image, the SPDX document each report was produced from,
and a Markdown summary. That summary is also rendered on the run's own page as the job
summary, and printed in the job log. It has three sections: what is blocking, what is
reported **with** a fix available, and what is reported **without** one. All three name
each finding by id, package, version and fix state, and a finding present in all three
images is one row naming them rather than three.

**The weekly issue.** On the scheduled run, everything at or above `high` - fixable or
not - also lands in a `security`-labeled issue titled "Image vulnerability scan findings
(scheduled run)", updated by comment rather than duplicated, as the `pnpm audit` run
does. Two things about it are worth knowing before you wait on one. A week in which the
reported set has not moved posts **nothing**: the job compares a digest of that set
against the last digest **it** posted, which it finds by reading the marker out of the
issue body and every comment **written by `github-actions[bot]`**, and taking the last
one. The author check is the load-bearing half and not a tidiness one: this
repository is public, the reported set is computed from public inputs, so a marker read
from anybody's comment would let a third party suppress one week's reminder by posting
next week's digest. So a comment from the job means the answer changed rather than that a
Monday passed, and your own notes on the thread in between do not disturb that. And a
week in which the scan failed outright posts that fact, so silence never means "the scan
broke".

**The trixie line in that issue.** Below the finding tables the same issue carries one
section answering whether a move to the trixie base would clear the findings this
distribution has no fix for: per advisory id, whether that base is free of it, carries it
with a published fix, or carries it unfixed too. It is the `base-watch` job,
scheduled only, reading the base straight from the registry; `pnpm qcms:watch-base-image
-- --report ./dist-image-scan` runs the same comparison locally after a scan. Its verdict
is part of the digest the silence turns on, so a week in which only that answer moved
still posts, and a week in which the watch failed says so and keeps saying so every week
it fails. It blocks nothing and is in no required check.

It reports two things, and the difference between them matters. **The condition the
standing instruction of 2026-09-19 names** is about the ids that instruction accepted:
whether a published trixie image clears those. **The wider count** is whether any watched
id at all is left unfixed in that base, which the instruction does not state and which is
the stricter reading. When the named condition reads as met, opening a base-move lane is
a decision owed rather than a step the watch has authorised. Findings on packages the base
does not provide are set aside and counted separately: no Dockerfile here installs an apt
package, so every `deb` row is the base's, while an application-tree `npm` row would
otherwise count as "absent from that base" and read as progress a base move cannot buy.

**What turns the job red.** A finding at or above `critical` **that has a published
fix**, and the job exits `2` when that happens against `1` when the scan could not be
performed at all. Every finding is counted, kept and named either way; the published-fix
rule decides only what can fail a job. The reason is in `docs/SECURITY_DESIGN.md`
section 9, and the short form has to be stated carefully: the pinned base image carried
seven criticals for which **Debian 12** had no fixed version, so a floor counting them
would be permanently red and permanently ignored. `wont-fix` and `not-fixed` in the
report are **grype's** labels for that, not a statement that upstream refuses to fix; all
of them are fixed in Debian 13. What Debian itself has said about them differs per id and
is tabulated in that section rather than summarised, because the difference matters.

**Five of those seven are no longer in that position (2026-10-10, issue #1047).** Debian
published `perl 5.36.0-7+deb12u4` in `bookworm-security`, which fixes `perl-base` and so
all five perl criticals (`CVE-2026-8376`, `CVE-2026-12087`, `CVE-2026-13221`,
`CVE-2026-42496`, `CVE-2026-57433`). They became findings **with a published fix**, which
is the one thing the blocking rule is sensitive to, and the job went red repository-wide
with nothing in the tree having changed. No published `node:24-bookworm-slim` carried the
fixed package then, so each runtime stage in `docker/*.Dockerfile` upgraded that one
package at build time; the Dockerfile comment carried the reasoning, the cost to
reproducibility and the condition for deleting the layer again. The same upgrade also
clears **five reported `perl-base` highs** that had a published fix in the same revision
(`CVE-2026-42497`, `CVE-2026-48959`, `CVE-2026-48962`, `CVE-2026-57432`,
`CVE-2026-7017`), so a weekly issue compared against one from before 2026-10-10 is ten
named findings shorter with nothing added; section 9 counts it from both runs.

**And the layer is gone again as of 2026-10-24 (issue #969), because a published digest
finally carries the package.** The `node:26-bookworm-slim` digest pinned today installs
`perl-base 5.36.0-7+deb12u4` itself, which is the removal condition the layer named, and
`apt-cache policy perl-base` after an `apt-get update` in that base reports the same
revision as both installed and candidate, so nothing is given up by deleting it. The
ten findings above stay cleared, and the digest-reproducibility property the pin exists
for comes back. Nothing about the triage shape below changed: the `--only-upgrade` row
is still the remedy for a `deb` package Debian has fixed ahead of the base, it is simply
not in use today.

**Two criticals remain unfixed in Debian 12**, `CVE-2026-5450` against `libc6` and `libc-bin`, tagged
`<no-dsa> (Minor issue)` on the `glibc` source in the image. They are **accepted**, per
id, by the Code Owner ruling of 2026-09-19, and section 9 now carries the acceptance
ledger that says so: the reason, Debian's state as the ruling read it, the tracker link
and the condition that removes the acceptance (a bookworm fix, or a base move that clears
it). The job is not a required check, so a red scan never blocks a merge.

**Triage, in the order the causes actually occur.**

| The finding is against                                                    | It is cleared by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a `deb` package                                                           | a base-image digest bump. Dependabot's `docker` ecosystem opens it; the digest sits beside the tag in each `docker/*.Dockerfile`, and all three move together. Check first that there is one to make: `docker buildx imagetools inspect node:26-bookworm-slim` resolves the tag, and when it resolves to the digest already pinned, a bump is not an available remedy that week (measured so on 2026-12-14, issue #969).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| a `deb` package Debian has fixed and no published base digest carries yet | an `--only-upgrade` of that one package in each runtime stage. **No such layer is in the tree today** (issue #969): `perl-base` carried one between 2026-10-10 and 2026-10-24 under the Code Owner ruling of 2026-10-10 (issue #1047), which covered that package only, and it was deleted when a published digest brought the fix in. A second package needs its own ruling. Check the position first, in one command, with `docker run --rm node:26-bookworm-slim sh -c 'apt-get update -qq && dpkg -l <package> && apt-cache policy <package>'`. **The `apt-get update` is load-bearing**: the image ships no apt lists, so `apt-cache policy` alone reports the installed version as the candidate and names no `bookworm-security` source, which reads as the opposite of the finding. Such a layer is only justified while the candidate is above the installed version, and it is deleted once a digest bump brings the fix in. |
| an `npm` package under `/usr/local/lib/node_modules/npm`                  | the same base-image bump. That is npm's own bundled tree, shipped by the Node image, and no change to this workspace's dependencies can reach it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| an `npm` package in the application tree                                  | a dependency bump, or a targeted entry in CONTRIBUTING > Security overrides, which is the removal-condition ledger for one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| nothing with a fix available in this distribution                         | nothing in this repository, yet. It is reported and not silenced, and `wont-fix` is the scanner's label rather than upstream's verdict; check the Debian security tracker before repeating it. An id the Code Owner has accepted has a row in section 9's acceptance ledger naming the condition that removes the acceptance; an id with no row there has not been accepted, only reported.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

**Reproducing a finding locally.** Build the images with their attestations, then scan
them. grype is not a workspace dependency; install it yourself and point the script at
it, or leave it on `PATH` and drop the flag.

```sh
pnpm qcms:build-images -- --output ./dist-images --attestations ./dist-attestations
pnpm qcms:scan-images -- --attestations ./dist-attestations --report ./dist-image-scan
pnpm qcms:watch-base-image -- --report ./dist-image-scan --out ./dist-image-base-watch
```

`--fail-on <severity>` moves the blocking floor and `--notify-on <severity>` the
reporting floor; `--fail-on-unfixed` widens the **blocking** floor to findings with no
published fix (it does not change reporting, which always covers both); and
`--scanner <path>` names a grype binary that is not on `PATH`. The base watch takes
`--report`, `--out`, `--scanner` and `--notify-on`, and derives the base it compares
against from `docker/api.Dockerfile` unless `--base <ref>` names one. All three output
directories are in `.gitignore`. The scan refuses to pass
vacuously: an SBOM listing no packages, a report with no vulnerability database behind
it, or deb packages in the SBOM with no distro in the report each fail the run rather
than reading as clean.

### Outbound network the API needs

Three destinations, all from `qcms-api` only, and all worth knowing before you write
an egress firewall rule:

| Destination                                    | When                                                                                                                                                                                                            | If it is blocked                                                                                                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your webhook consumers                         | Whenever a submission is delivered (SEC-6, SSRF-guarded)                                                                                                                                                        | Deliveries retry and eventually park in the outbox; nothing else is affected.                                                                                                                           |
| `api.pwnedpasswords.com` (HTTPS)               | Only while an **admin password is being set**: `qcms:create-admin`, change-password, and the claim of a new account (SEC-1). A lookup that has not answered in three seconds counts as unreachable.             | **The password is refused, by design.** A first admin cannot be created at all. Set `QCMS_ADMIN_PASSWORD_BREACH_CHECK=false` for a deployment that is genuinely offline; see the variable's row below.  |
| A website somebody typed, for a theme (SEC-18) | Unless `QCMS_FLAG_THEME_DERIVE=off`, and only while an author asks the appearance drawer to read one site: that page, up to two of its own stylesheets and one PNG or JPEG logo. Never on a respondent request. | The derive answers one refusal and saves nothing; authoring a theme by hand is unaffected. The flag is `on` by default: set it to `off` for a deployment that must make no request of this kind at all. |

Nothing else in the API reaches the internet. The portal and the admin reach only the
API.

**The theme derive is on until you turn it off, and only narrows from there** (SEC-18,
agent-builder Q20; on by default by a Code Owner ruling of 2026-12-19). `QCMS_FLAG_THEME_DERIVE`
is its own flag: `QCMS_FLAG_AGENT_AUTHORING` neither enables nor disables it, and the webhook
`QCMS_WEBHOOK_ALLOW_PRIVATE` switch is never inherited. Unset or empty is `on`; `on` and `off`
are the only values, and the API refuses to boot on any other. A deployment that wants no
fetch to an address an author typed sets `QCMS_FLAG_THEME_DERIVE=off`: leaving it unset no
longer does that. With it off the route is the router's 404, so no policy, rate limiter or
socket runs, and the admin's appearance drawer offers no "From your website" row at all; set
the same value on the `api` and the `admin` services so the two agree. Two further knobs narrow the fetch
and neither widens it. `QCMS_THEME_DERIVE_ALLOWED_HOSTS` is a comma-separated list of host
names a derive may read, each matching itself and its subdomains, and
`QCMS_THEME_DERIVE_PROXY` is an `http://host:port` CONNECT proxy, without credentials,
handed the already-checked address rather than the host name, with TLS still verified for
the host. A listed host that resolves to a private address is refused anyway, as is every
private, loopback, link-local, mapped or NAT64 answer, every port but 443, a URL carrying
userinfo, a cross-site redirect, a second redirect, an oversize or slow body and a content
type outside the allowed list. Every refusal is the same uniform error, so the route is no
port scanner. One `derive` row is written to the workspace audit for each host contacted,
before it is: the typed host, a redirect target, a stylesheet's host and the logo's.

**Do not put a credential in a webhook endpoint URL.** Not a bearer token in a query
parameter, not an API key, not `https://user:pass@host/`. Authenticate the delivery with
the per-endpoint **signing secret**, which is what it is for: QCMS signs every delivery
with it and the consumer verifies the signature
([`docs/webhooks.md`](webhooks.md)). A credential in the URL is a credential in the
database, in your egress firewall's logs, in your consumer's access logs, and on every
screen that lists the endpoint.

The product mitigates the mistake and does not fix it. A staff account holding only
`forms.viewer` reads the endpoint URL with its **query string masked** (Q58), masked by the
API in its own response rather than by a client, so every consumer of that route sees the
same thing. A `forms.editor` and above sees the whole URL, because they are the roles that
set it. **The URL is not treated as a secret and the signing secret is**, so masking a
query string is a mitigation rather than a control, and this paragraph is the control.

The role names in this guide are the identifiers the policy code uses. The workspace
access model they belong to is [`docs/WORKSPACE_ACCESS.md`](WORKSPACE_ACCESS.md) and is
built; its [status table](WORKSPACE_ACCESS.md#1-status-and-authority) says what remains.

**Webhook egress is per environment** (ADR-40, SEC-14). `webhooks`, `outbox` and
`webhook_deliveries` live in each environment's own schema, so a deliverer running under
`data_test`'s search path cannot read a `prod` endpoint row: "a test submission can never
fire a production endpoint" is a property of the layout rather than a filter. Write the
same rule a second time in the only vocabulary a firewall has - the segment serving `test`
permits outbound HTTPS to the **test** endpoint hosts and nothing else - because a defect
that let a test deliverer claim a prod outbox row would be invisible to the schema and the
egress rule would refuse the request anyway. SEC-14's firewall rule table in
[`docs/SECURITY_DESIGN.md`](SECURITY_DESIGN.md) is the table to copy from.

**What that second refusal looks like**, so it is not mistaken for a broken sign-in
(issue #436). A blocked corpus lookup answers `503` with the code
`BREACH_CORPUS_UNREACHABLE`, and `qcms:create-admin` prints one line naming the host,
saying in as many words that this is a network failure rather than an authentication
failure, and pointing at `QCMS_ADMIN_PASSWORD_BREACH_CHECK`. A password that really is
in the corpus is a different answer entirely: `400` with `PASSWORD_COMPROMISED`, and a
line that says the password appears in the corpus. Telling the two apart never requires
reading the source.

**Where to read the variable, and where you will not (issue #910).** The `503` body
names the host and the cause and **no environment variable at all**: ADR-24 allows no
environment identifier in a response body, so a knob a client cannot set is not offered
to one. The variable is named on the two channels you actually read - the API logs one
`warn` line carrying it at the moment the lookup fails, and `qcms:create-admin` writes
the same guidance to stderr - plus the row below. If you are holding a `503` and not a
log, that is the order to look in. `pnpm check:security-hygiene` fails the build if the
name creeps back into a body.

### Rate limits are per-process, so replicas multiply them

**Every rate limit in QCMS is counted inside one API process. Run N API processes and
the effective allowance is N times the configured one** (SEC-8 in `docs/SECURITY_DESIGN.md`
§8, issue #488). Nothing warns you about this, and no setting changes when you scale, so
it is a thing to decide before you add the second replica rather than after.

It applies to both per-address controls, including the one whose multiplication was not
written down anywhere before:

| Control                                                                  | Where the tally lives                                | Two replicas mean                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------ |
| Respondent limiters (start a session, answer, submit - task 026)         | `InMemoryRateLimitStore` in the API process          | Twice the configured maximum per client address  |
| Admin sign-in throttle (`/sign-in`, `/change-password`, `/two-factor/*`) | better-auth's in-memory limiter, one map per process | Six password attempts per ten seconds, not three |

Three ways to get the number you actually configured, cheapest first:

1. **Divide the configured maxima by the replica count.** Costs nothing but arithmetic,
   and is exact only while every replica is up.
2. **Enforce the outer limit at the ingress.** It is the one hop that sees all of the
   traffic, and both recipes in `docs/deploy-ingress.md` are the place to put it. This
   is the answer for absorption-scale abuse in any case.
3. **Implement a shared store.** The API's `RateLimitStore` interface (task 017) is the
   documented swap for a Redis-backed one; better-auth's limiter is a separate store
   with its own configuration. QCMS ships neither.

If you run exactly one API process, which the single-host Compose stack does, there is
nothing to do here. `docs/deploy-enterprise.md` §5 carries the same fact for the
segmented topology.

## Health and readiness

The API mounts two unauthenticated ops endpoints in **every** process shape, because
an orchestrator has to reach them before any credential exists:

| Endpoint      | Meaning                                                                                 | Failure mode                                                        |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `GET /health` | Liveness. The process is up and serving. Static, touches nothing.                       | Only fails when the process is gone.                                |
| `GET /ready`  | Readiness. Probes the database with a bounded timeout (`QCMS_READINESS_DB_TIMEOUT_MS`). | Database down or slow: **503 with a clean JSON body**, never a 500. |

The 503 is deliberate. A failing dependency is an expected state, not a crash, so it
reports `{ status: "unavailable", checks: { db: "down" } }` and stays up. Point
load-balancer health checks at `/ready` and restart policies at `/health`: a database
blip should take an instance out of rotation, not into a restart loop.

The container healthchecks already encode this, and they differ per image because the
front ends have no database of their own to probe:

| Image         | Healthcheck target |
| ------------- | ------------------ |
| `qcms-api`    | `/ready`           |
| `qcms-portal` | `/healthz`         |
| `qcms-admin`  | `/healthz`         |

Both front ends answer `GET /healthz` with a bare `ok`: no credential, no database read, and no
version, build id or environment in the body. The portal gained
one in issue #876; before that its healthcheck dialled `/`, which is a rendered page and so a
larger surface than the question "is this process serving HTTP" needs. `/` still answers, so an
operator's existing probe keeps working.

One case to know about: `healthz` is now a reserved environment name, but the refusal applies
when an environment is created, so a deployment that already lists `healthz` in
`QCMS_PORTAL_ENVIRONMENTS` keeps it. The portal resolves a listed environment before the route
tree, so there a probe of `/healthz` is rewritten to that environment's `/` and renders the
landing page. It answers 200 and the environment goes on working, so nothing breaks; the probe
is just measuring a rendered page again. Rename the environment to get the route back.

## Logs

Every process writes **JSON lines to stdout**. There is no log file, log-shipping
sidecar or bundled production observability stack: collection and retention remain
the operator's. When the standard OTLP endpoint is configured, the same application
events also produce privacy-reduced OTLP log records alongside traces.

The line shape is `{ level, time, msg, ...fields }`, with `level` as a word
(`debug`/`info`/`warn`/`error`) and `time` as an ISO instant. When the OpenTelemetry
SDK is enabled the shared server logger adds `trace_id` and `span_id` to every line,
so logs correlate to traces with no call-site change (ADR-34). OTel is configured
through the standard `OTEL_*` variables in the reference below; leave them unset and
the SDK stays off.

**Export timing is configurable through the standard batch variables, and since issue
#901 they are actually read.**
`OTEL_BLRP_SCHEDULE_DELAY` and `OTEL_BLRP_EXPORT_TIMEOUT` govern the log pipeline,
`OTEL_BSP_SCHEDULE_DELAY` and `OTEL_BSP_EXPORT_TIMEOUT` the span pipeline,
all four in milliseconds, defaulting to the OpenTelemetry specification's 1000, 30000,
5000 and 30000 respectively.
Lower the delay to see records sooner at the cost of more, smaller export requests;
leave all four unset and each pipeline keeps the SDK default, which is what the shipped
topology does.
The reason this is worth a paragraph is that setting one of them used to do nothing for
most of the pipelines:
OpenTelemetry JS 2.x reads the batch variables only in the compatibility shims these
services do not construct, so a deployment that tuned the log pipelines, or the API's
spans, got the library default and no warning.
(The Portal's and the Admin's span batches were the exception, since those come from
`@vercel/otel`, which reads `OTEL_BSP_*` for itself.)
QCMS resolves all four itself now, and a value it cannot parse falls back to the default
rather than refusing to start, because telemetry configuration must never be able to stop
a process from serving.
**The accepted range is whole milliseconds of 1 or more, so `0` is refused and the
default applies.**
Zero does not export sooner, it stops batching: the exporter would send a request per
record, which is a different component rather than a faster setting of this one, and no
QCMS process constructs that component.
A delay of `1` is accepted and is as prompt as this pipeline gets.

**Answer values, direct identifiers and secrets are never logged.**
Handlers use route templates and opaque ids, while the stdout redactor masks
sensitive-looking fields before serialization. OTLP applies a stricter independent
allowlist: unknown event names are normalized and unknown attributes are discarded
before batching. Treat `[REDACTED]` as the control working, not as missing data; use
`requestId`, `errorId`, `trace_id` and `span_id` for diagnosis (SEC-13).

**Exception text is the deliberate exception, so treat application logs as
potentially answer-bearing (issue #489).** This paragraph used to say free-text errors
were never logged, and that was not true of stdout: the redactor masks by field name,
and an `Error` is written out as `{ name, message, stack }` before that test, so an
exception's message and stack reach the log line intact. Nothing in QCMS logs an answer
value on purpose - a CI gate refuses a call site that would - but an error raised
further down can carry the offending value inside its own message, and a database
driver or a validator is exactly the kind of thing that does. So give application logs
the retention window, access control and shipping policy you give the database, and do
not paste a raw log into a ticket without reading it first. The exported OTLP records
are not affected: they carry allowlisted scalar attributes only, and no exception text
crosses that boundary at all.

### Checking that sign-in throttling is running

The admin sign-in surface is brute-force throttled by better-auth: three attempts per
ten seconds per client address on `/sign-in`, `/change-password` and `/two-factor/*`
(SEC-1). It is **on by default in every environment**, and the only thing that turns it
off is `QCMS_ADMIN_SIGNIN_THROTTLE` set to a false value. A deployment that configures
nothing is throttled.

**The three attempts are per process, not per deployment** (issue #488). better-auth's
limiter keeps its counts in memory and QCMS gives it no shared store, so a second API
process that mounts the admin surface brings a second empty tally with it. See "Rate
limits are per-process" above before you scale the admin surface out.

`NODE_ENV` does not decide this, and that is worth knowing if you have read
better-auth's own documentation: the library defaults its limiter to on only under
`NODE_ENV=production`, reading the value once at startup, and QCMS deliberately does not
inherit that (issue #390). A general-purpose variable that gets set, and left unset, for
a dozen unrelated reasons is the wrong switch for a security control, and a process
started outside the shipped images used to run unthrottled because of it.

An API process that mounts the admin surface says which it is, once, at boot:

```json
{
  "level": "info",
  "time": "2026-08-15T08:32:40.128Z",
  "service": "qcms-api",
  "enabled": true,
  "addressHeaders": "x-qcms-client-address",
  "msg": "sign-in throttling active"
}
```

or, when it is not running,

```json
{
  "level": "warn",
  "time": "2026-08-15T08:32:40.128Z",
  "service": "qcms-api",
  "enabled": false,
  "addressHeaders": "x-qcms-client-address",
  "msg": "sign-in throttling is NOT running in this process: ..."
}
```

Both examples are real emitted lines and parse as JSON, so you can pipe them straight
into `jq` while building a filter. Two things to expect from the shape: `msg` comes
**last**, after the fields, because the logger appends it there, so match on the fields
rather than on position. And the second example abbreviates the `msg` value, which in a
real line continues past the colon with what is switched off and what decides it; the
ellipsis is inside the string, so the line still parses.

Grep the first boot lines for `sign-in throttling`. The state is read back from the
limiter's own resolved configuration rather than from what this deployment asked for,
so the line reports what is true even when the two differ. `addressHeaders` names the
header the limiter keys buckets on, never an address (SEC-8, SEC-13); make sure your
ingress feeds it, per `docs/deploy-ingress.md`, or every caller shares one bucket.

The warn line is what an image carrying a development value looks like from outside, and
it is the reason the switch is a QCMS-owned variable rather than an inference: the only
way to reach that line is for something to have set `QCMS_ADMIN_SIGNIN_THROTTLE` false,
and the line names it. If you see it in a deployment, unset the variable and restart. The
repository's own `pnpm dev:portal` and `pnpm dev:admin` set it false, so this warn line
is expected there and nowhere else.

#### A running throttle with nothing to key on: one bucket for every administrator

There is a **second** warn line, and it fires while the throttle is on rather than off
(issue #482):

```json
{
  "level": "warn",
  "time": "2026-09-02T08:32:40.128Z",
  "service": "qcms-api",
  "enabled": true,
  "addressHeaders": "x-qcms-client-address",
  "msg": "sign-in throttling is running, but no proxy is declared in front of the admin ..."
}
```

It says the throttle is enforcing and has nothing to key on. Without a proxy the admin
BFF sees no inbound `X-Forwarded-For`, resolves no client address, and vouches for none,
so better-auth puts **every** caller in one bucket. The three attempts per ten seconds
then belong to the whole deployment: three attempts from anybody lock every administrator
out of sign-in until the window rolls, and a caller repeating them holds it closed for as
long as they care to. `/two-factor/*` behaves the same way.

That is a refusal rather than an admission, so it costs availability and not
confidentiality - but it is the property of the **default Compose stack**, which ships no
proxy, so a first deployment has it and nothing used to say so.

**The remedy is a proxy, not a variable.** Put an ingress in front of the admin hostname
(`docs/deploy-ingress.md` has two recipes), then set `QCMS_ADMIN_TRUSTED_PROXY_HOPS` on
**both** the `admin` and the `api` services, to the count that recipe calls for. The
`admin` service is the one that acts on it; the `api` service reads only whether it is
set, and that is all this line reports. It is a declaration, not an observation: the API
never faces the internet, so setting the variable there without a real proxy silences the
line and leaves the shared bucket in place. `0` counts as no proxy, because `0` means
exactly "trust no forwarded entry".

If you are running the admin somewhere it is genuinely reached without a proxy - over a
tunnel or a private network, which the `docs/deploy/fly.md` recipe does deliberately -
this line is expected and the shared bucket is the accepted cost. Note the tension it
sits in with the paragraphs above: outside production better-auth's own default would
have the limiter off entirely, and in the default production shape it is on but keyed on
a constant. Both are warned about; neither is the intended posture for a deployment
serving real administrators.

### Ingress access logs hold live sign-in links

An account-creation email carries its single-use token in the link's query string, which
is where an emailed link has to put it. QCMS keeps it out of referrers and telemetry, but
an ingress or reverse proxy in front of the admin that logs full request lines records a
live token until the claim spends it. Treat such a log as credential material for the
72 hours a link lives, or log the admin's paths without their query strings. The
reasoning is in [`docs/SECURITY_DESIGN.md`](SECURITY_DESIGN.md) section 2.1.

## Environment reference

Generated from the code that reads each variable, and asserted against it by
`scripts/env-reference.test.ts`: a variable added to a composition root fails that
test until it is documented here, and a deleted one fails until its row goes. Do not
hand-edit the block below. Change the table in `scripts/env-reference.mjs` and run:

```bash
node scripts/env-reference.mjs --write
```

Sample values for the Compose topology are in `.env.compose.example`. Secret values
are never echoed by any process, and no value appears in this document.

<!-- BEGIN GENERATED: env-reference (node scripts/env-reference.mjs --write) -->

#### API (`qcms-api`)

Validated at boot by `apps/api/src/config.ts`, which collects every problem and fails fast naming the variables, never the values (SEC-8).

| Variable                                   | Required     | Default                                          | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------ | ------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` (secret)                    | **required** | -                                                | Postgres connection string held only by the API. Compose builds it from `QCMS_DB_*` values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `QCMS_MOUNT`                               | **required** | -                                                | Comma-separated route groups: `public`, `internal`, `admin`, non-prod names from `QCMS_ENVIRONMENTS`, or `all`. `public` serves unprefixed prod; environment names serve `/<env>`; `prod` itself is refused. `all` mounts every group and configured environment. Unmounted routes return 404. Outbox delivery and retention run where `internal` is mounted.                                                                                                                                                                                                                                                                                                                                                                                                                |
| `QCMS_LINK_KEYS` (secret)                  | **required** | -                                                | Secure-link signing keys, at least 32 characters each. Comma-separated: the first signs, all verify. Rotation runbook: `docs/secure-links.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `QCMS_SESSION_KEYS` (secret)               | **required** | -                                                | Respondent session-token signing keys, at least 32 characters each. Same first-signs-all-verify rotation model as `QCMS_LINK_KEYS`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `QCMS_INTERNAL_TOKEN` (secret)             | **required** | -                                                | BFF service tokens, at least 32 characters each. Any listed token is accepted; retain both during a two-deploy rotation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_APP_KEY` (secret)                    | **required** | -                                                | AES-256-GCM key, at least 32 characters, for stored webhook HMAC secrets. Set once and back up: no in-place rotation exists, and replacement makes deliveries dead-letter. Recover by reissuing each webhook secret, coordinating consumers and redelivering. Two-factor keys use `QCMS_ADMIN_AUTH_SECRET`. See the App encryption key runbook in `docs/operations.md`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `QCMS_PORTAL_BASE_URL`                     | **required** | -                                                | Public origin of the respondent portal, used to build the secure-link URLs authors copy. Absolute http(s); a trailing slash is stripped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_ADMIN_AUTH_SECRET` (secret)          | conditional  | -                                                | better-auth signing and encryption secret, at least 32 characters; required when `admin` is mounted. Back up with the database: replacing it makes stored TOTP secrets and recovery codes unreadable. Rotate through `QCMS_ADMIN_AUTH_SECRETS`; see Admin auth secret rotation in `docs/operations.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `QCMS_ADMIN_AUTH_SECRETS` (secret)         | optional     | `unset - version 1 holds QCMS_ADMIN_AUTH_SECRET` | Comma-separated `<version>:<secret>` keys, strictly descending, newest first, for example `2:<new>,1:<old>`. Each needs at least 32 characters. The first encrypts new material; retain older keys to read existing factors. Leave unset unless rotating. See Admin auth secret rotation in `docs/operations.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `QCMS_ADMIN_BASE_URL`                      | conditional  | -                                                | Browser-facing admin origin, required when `admin` is mounted. Must exactly match the origin seen by the browser and configured in the admin service; better-auth scopes cookies and trusted origins to it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `QCMS_TURNSTILE_SITE_KEY`                  | conditional  | -                                                | Public Turnstile site key, required when `QCMS_FLAG_CHALLENGE_PROVIDER=turnstile`, ignored otherwise. Set the same value on API and portal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TURNSTILE_SITE_KEY`                       | optional     | (none)                                           | Deprecated fallback for `QCMS_TURNSTILE_SITE_KEY`; setting it produces a boot warning. The prefixed name wins when both are set. Migrate to the prefixed name and remove this one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TURNSTILE_SECRET_KEY` (secret)            | conditional  | -                                                | Turnstile verification secret. Required when `QCMS_FLAG_CHALLENGE_PROVIDER=turnstile`, ignored otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PORT`                                     | optional     | `3000`                                           | TCP port the API listens on inside its container. `QCMS_PORT` is accepted as a fallback spelling. The images expose 3000 and Compose never republishes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `QCMS_PORT`                                | optional     | `3000`                                           | Prefixed alias for `PORT`, read only when `PORT` is unset.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `NODE_ENV`                                 | optional     | `production (set by the image)`                  | Sets the default for `QCMS_ADMIN_SECURE_COOKIES`; keep the production Dockerfile value in deployment. Sign-in throttling is independently controlled by `QCMS_ADMIN_SIGNIN_THROTTLE` in every environment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `QCMS_FLAG_CHALLENGE_PROVIDER`             | optional     | `none`                                           | Challenge provider: `none` or `turnstile`. Unknown `QCMS_FLAG_*` names refuse boot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `QCMS_ADMIN_2FA`                           | optional     | `required`                                       | TOTP policy: `required` for production; `optional` skips enrollment for development only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `QCMS_ADMIN_SECURE_COOKIES`                | optional     | `true when NODE_ENV=production`                  | Secure-cookie policy for the browser-facing admin origin. Match the admin service or different cookie families can cause sign-in loops. The admin refuses false on non-loopback origins; use TLS or a loopback tunnel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_ADMIN_TRUSTED_PROXY_HOPS`            | optional     | `unset`                                          | Declares whether admin ingress has a proxy; the admin service resolves addresses. Unset or 0 warns that all callers share one throttle bucket: three attempts can block everyone for ten seconds. Set the same actual hop count in both services only after installing the proxy; declaring one here alone does not resolve addresses.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_ADMIN_PASSWORD_BREACH_CHECK`         | optional     | `true`                                           | Checks passwords through `api.pwnedpasswords.com/range/{prefix}`, sending only five SHA-1 hex characters. Unreachable service refuses passwords, including first-admin creation. Disable only for offline operation or emergency rotation during an outage; API and CLI startup warn of the security downgrade.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `QCMS_ADMIN_SIGNIN_THROTTLE`               | optional     | `true`                                           | Enabled in every environment: three attempts per client address per ten seconds across `/sign-in`, `/sign-up`, `/change-password`, `/change-email` and `/two-factor/*`; further attempts return 429. False permits unlimited attempts and logs a startup warning. Use that escape hatch only for local development. See the sign-in throttling runbook in `docs/operations.md`.                                                                                                                                                                                                                                                                                                                                                                                              |
| `QCMS_ADMIN_SESSION_IDLE_MS`               | optional     | `3600000 (1h)`                                   | Idle window before an administrator session expires.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `QCMS_ADMIN_SESSION_MAX_AGE_MS`            | optional     | `43200000 (12h)`                                 | Absolute administrator lifetime from session issue. Beyond it every admin call returns 401 regardless of activity.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `QCMS_SESSION_TTL_MS`                      | optional     | `86400000 (24h)`                                 | Lifetime of an anonymous respondent session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `QCMS_WEBHOOK_ALLOW_PRIVATE`               | optional     | `false`                                          | SSRF override. False requires HTTPS and rejects private, reserved, loopback and link-local targets. Enable only for an on-prem deployment that legitimately delivers to internal systems.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `QCMS_WEBHOOK_TIMEOUT_MS`                  | optional     | `10000`                                          | Per-attempt webhook delivery timeout. A slower response is a failed attempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `QCMS_WEBHOOK_BATCH_SIZE`                  | optional     | `20`                                             | Deliveries one outbox pass processes. Bounds the row locks held per tick; the interval drains the rest.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `QCMS_OUTBOX_INTERVAL_MS`                  | optional     | `5000`                                           | How often the outbox deliverer runs, in the process that mounts `internal`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `QCMS_OUTBOX_JITTER_MS`                    | optional     | `1000`                                           | Random jitter added to the outbox interval, so several API instances do not tick in lockstep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `QCMS_RETENTION_SWEEP_INTERVAL_MS`         | optional     | `3600000 (1h)`                                   | How often the retention sweep runs: expired anonymous sessions, aged webhook response snippets, and aged outbox payloads.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `QCMS_DELIVERY_SNIPPET_TTL_MS`             | optional     | `604800000 (7d)`                                 | Retention from each delivery attempt for the stored consumer-response prefix, which may echo answers. Other attempt fields remain. 0 removes it at the next sweep. An environment row overrides this with `delivery_snippet_ttl_ms`; configure through `pnpm qcms:environment create --delivery-snippet-ttl-ms`.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `QCMS_OUTBOX_PAYLOAD_TTL_MS`               | optional     | `2592000000 (30d)`                               | Retention from settlement of an event and its full fan-out for the answer-bearing payload used in redelivery. The envelope and delivery records remain; 0 removes the payload on settlement. An environment row overrides this with `outbox_payload_ttl_ms`; configure through `pnpm qcms:environment create --outbox-payload-ttl-ms`.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_READY_DB_TIMEOUT_MS`                 | optional     | `2000`                                           | Timeout for the `/ready` database probe. Exceeding it makes `/ready` answer 503, never 500.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `QCMS_BODY_LIMIT_BYTES`                    | optional     | `1000000 (1MB)`                                  | Maximum accepted request body. Keep the ingress ceiling aligned; both ingress recipes configure one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `QCMS_ANTIABUSE_MIN_SUBMIT_MS`             | optional     | `0 (off)`                                        | Global floor on the gap between session start and submit. A faster submit is silently flagged; a form may set its own floor that overrides this.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `QCMS_ANTIABUSE_HONEYPOT_FIELD`            | optional     | `website`                                        | Name of the decoy submit field. It is a contract between the compiler and the API, so override it only if you also change the compiler constant `HONEYPOT_FIELD_NAME`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_RL_SESSION_CREATE_WINDOW_MS`         | optional     | `3600000 (1h)`                                   | Rate-limit window for `POST /sessions`. Keyed by the client address the portal BFF vouched for: see `QCMS_RL_SESSION_CREATE_MAX`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `QCMS_RL_SESSION_CREATE_MAX`               | optional     | `20`                                             | Session starts per vouched client address per window. The portal resolves `X-Forwarded-For` using `QCMS_PORTAL_TRUSTED_PROXY_HOPS`. Without ingress or its forwarded header, everyone shares `unknown-ip`: the default becomes 20 starts per hour deployment-wide. Configure ingress with `docs/deploy-ingress.md`, or raise this for expected peak traffic.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `QCMS_RL_ANSWERS_SESSION_WINDOW_MS`        | optional     | `5000`                                           | Rate-limit window for answer submission, keyed by session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `QCMS_RL_ANSWERS_SESSION_MAX`              | optional     | `10`                                             | Answer entries per session per window, about 2/s sustained. A batch spends one unit per entry; its allowance is at least the step bound so every valid step fits. A larger configured allowance remains in force.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `QCMS_RL_ANSWERS_IP_WINDOW_MS`             | optional     | `60000`                                          | Rate-limit window for answer submission, keyed the same way as `QCMS_RL_SESSION_CREATE_MAX` and subject to the same no-ingress caveat.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_RL_ANSWERS_IP_MAX`                   | optional     | `300`                                            | Answers that may be submitted per window across every session sharing one client address: the wide backstop against many-session floods from one source. Keyed and caveated exactly as `QCMS_RL_SESSION_CREATE_MAX`; the per-session limits above are unaffected either way, because a session id is always visible.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `QCMS_RL_SUBMIT_SESSION_WINDOW_MS`         | optional     | `60000`                                          | Rate-limit window for `POST /sessions/{id}/submit`, keyed by session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `QCMS_RL_SUBMIT_SESSION_MAX`               | optional     | `5`                                              | Submit attempts one session may make per window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `QCMS_RL_ROSTER_SESSION_WINDOW_MS`         | optional     | `5000`                                           | Session-keyed window for repeating-group Add/Remove at `POST /sessions/{id}/roster`. This separately limits operation frequency; the authored group `max` bounds size.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_RL_ROSTER_SESSION_MAX`               | optional     | `10`                                             | Roster operations per session per window. Sized for repeated Add presses while completing a multi-instance form.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `QCMS_RL_ROSTER_IP_WINDOW_MS`              | optional     | `60000`                                          | Rate-limit window for `POST /sessions/{id}/roster`, keyed by the vouched client address.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_RL_ROSTER_IP_MAX`                    | optional     | `300`                                            | Roster operations that may be made per window across every session sharing one client address, caveated exactly as `QCMS_RL_ANSWERS_IP_MAX`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `QCMS_FLAG_AGENT_AUTHORING`                | optional     | `none`                                           | Provider: `none`, `anthropic`, `openai`, `google`, `openai-compatible`, or deterministic test provider `fake`. `none` leaves assist routes unmounted (404) and hides the panel. Match the admin setting. Setup: `docs/agent-authoring.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `QCMS_AGENT_MODEL`                         | conditional  | -                                                | The model provider's own model id, never interpreted here. Required when `QCMS_FLAG_AGENT_AUTHORING` names a real provider, ignored otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `QCMS_AGENT_API_KEY` (secret)              | conditional  | -                                                | Required for real model providers except local endpoints: loopback, private IP ranges, `host.docker.internal`, or `.local`, `.localhost` and `.internal` hosts. Never logged or echoed in boot errors.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_AGENT_BASE_URL`                      | conditional  | -                                                | Model endpoint override; required for `openai-compatible`, including Ollama, vLLM, LM Studio and llama.cpp-server. Hosted providers may use it for a gateway or proxy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_AGENT_MAX_STEPS`                     | optional     | `8`                                              | Maximum tool-loop steps per agent turn.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `QCMS_AGENT_THINKING`                      | optional     | `off`                                            | `off` drops reasoning, including unsolicited parts; `summary` requests the provider summary for a collapsed Thinking disclosure. Text is never logged, stored, exported or replayed; only token counts are logged. Reasoning is billed output within the turn-step cap. API-only configuration; admin receives events, never this value.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_RL_AGENT_ASSIST_WINDOW_MS`           | optional     | `60000`                                          | Rate-limit window for `POST /admin/forms/{id}/draft/assist`, keyed by admin principal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_RL_AGENT_ASSIST_MAX`                 | optional     | `10`                                             | Agent turns one administrator may request per window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `QCMS_FLAG_THEME_DERIVE`                   | optional     | `on`                                             | `on`, the default, mounts `POST /admin/workspaces/{id}/themes/derive`, the one outbound fetch to an address a user types (SEC-18): the page, up to two of its own stylesheets and one PNG or JPEG logo. Set `off` for a deployment that wants no such fetch. Separate from `QCMS_FLAG_AGENT_AUTHORING`; `off` leaves the route 404 whatever that says, and withholds the `theme.derive` kind from the agent builder, so no card is offered for an act that has no route. It does not gate the other way into a look, a screenshot the author pastes in the appearance drawer: the browser reads its colours, nothing is uploaded, and `POST /admin/workspaces/{id}/themes/palette` turns the colours they chose into readable palettes with no outbound request of any kind. |
| `QCMS_THEME_DERIVE_ALLOWED_HOSTS`          | optional     | (none)                                           | Comma-separated host names a derive may fetch from, each matching itself and its subdomains. Empty allows any public host. Only narrows: a listed host resolving to a private address is still refused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `QCMS_THEME_DERIVE_PROXY`                  | optional     | (none)                                           | An `http://host:port` CONNECT proxy for derive fetches, without credentials. The proxy is handed the checked address, never the host name, and TLS is still verified for the host.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `QCMS_RL_THEME_DERIVE_USER_WINDOW_MS`      | optional     | `600000`                                         | Rate-limit window for theme derives, keyed by admin principal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `QCMS_RL_THEME_DERIVE_USER_MAX`            | optional     | `10`                                             | Theme derives one administrator may request per window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `QCMS_RL_THEME_DERIVE_WORKSPACE_WINDOW_MS` | optional     | `3600000`                                        | Rate-limit window for theme derives, keyed by workspace.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_RL_THEME_DERIVE_WORKSPACE_MAX`       | optional     | `30`                                             | Theme derives one workspace may take per window, across all its editors.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_SMTP_HOST`                           | optional     | (none)                                           | Outbound mail relay. Unset leaves mail unconfigured, which features that email a sign-in link read before acting. Mail is configured only where `admin` is mounted, since every link points at `QCMS_ADMIN_BASE_URL`. See Outbound email in `docs/DEVELOPER_GUIDE.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_SMTP_PORT`                           | optional     | `587, 465 for tls, 25 for none`                  | Relay port.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `QCMS_SMTP_SECURITY`                       | optional     | `starttls`                                       | `starttls` requires the STARTTLS upgrade and refuses a relay that does not offer it; `tls` is implicit TLS. Certificates are always verified. `none` is plaintext and refused at boot unless `QCMS_SMTP_ALLOW_INSECURE=true`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `QCMS_SMTP_ALLOW_INSECURE`                 | optional     | `false`                                          | Development opt-in that admits `QCMS_SMTP_SECURITY=none` for a local relay such as Mailpit. Never set it in a deployment: links would cross the network unencrypted. Credentials are refused over plaintext even with it set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `QCMS_SMTP_USER`                           | conditional  | -                                                | Relay user name; set together with `QCMS_SMTP_PASSWORD`, or neither.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `QCMS_SMTP_PASSWORD` (secret)              | conditional  | -                                                | Relay password; set together with `QCMS_SMTP_USER`. Never logged or echoed in boot errors; example-file placeholders refuse boot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `QCMS_SMTP_FROM`                           | conditional  | -                                                | Sender, required when `QCMS_SMTP_HOST` is set: an address or `Name <address>` on one line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `QCMS_SMTP_TIMEOUT_MS`                     | optional     | `10000`                                          | Per-phase limit for the relay: connecting, waiting for the greeting, and socket inactivity. It does not cap total send time; a phase that exceeds it fails the send as undeliverable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `OTEL_EXPORTER_OTLP_ENDPOINT`              | optional     | (none)                                           | OTLP collector endpoint. Unset disables telemetry; set exports traces and allowlisted logs and adds `trace_id`/`span_id` to stdout records.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `OTEL_SERVICE_NAME`                        | optional     | `qcms-api`                                       | Service name reported on exported traces and logs. Read only when telemetry is on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `QCMS_ADMIN_EMAIL`                         | conditional  | -                                                | First-run bootstrap only. Read by `node dist/create-admin.js` to create the first administrator; never read by the serving process.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `QCMS_ADMIN_PASSWORD` (secret)             | conditional  | -                                                | Bootstrap-only provisional password alongside `QCMS_ADMIN_EMAIL`. Pass through the command environment, never `.env` or CLI argv: use `docker compose exec --env QCMS_ADMIN_PASSWORD ...` without a value. First sign-in requires password replacement, then TOTP enrollment and recovery-code display; admin routes remain blocked until replacement.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `QCMS_ADMIN_NAME`                          | optional     | `Administrator`                                  | Display name for the bootstrapped administrator. The CLI omits it when unset and the bootstrap helper supplies the fallback.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `QCMS_TIME_ZONE`                           | optional     | `UTC`                                            | IANA zone id whose calendar day resolves a date bound set relative to today, for example `Europe/London`. One installation-wide day: respondents in other zones are judged against it. Boot is refused if the id is unknown. Changing it moves every relative bound by at most a day; stored answers and locked submissions are untouched.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `QCMS_ENVIRONMENTS`                        | optional     | `test,prod`                                      | Comma-separated live environments, including `prod`. Each needs `QCMS_DATABASE_URL_<ENV>`; the API refuses boot unless the set exactly matches `control.environments`. Requests without an environment use prod. Admin `x-qcms-environment` selections must belong to this set or return 400.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `QCMS_DATABASE_URL_TEST` (secret)          | **required** | -                                                | Test pool credential for `qcms_app_test`. Add one upper-cased `QCMS_DATABASE_URL_<ENV>` per configured environment. Credentials come from configuration, never from database rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `QCMS_DATABASE_URL_PROD` (secret)          | **required** | -                                                | Prod pool credential for `qcms_app_prod`; follows the `QCMS_DATABASE_URL_<ENV>` naming rule.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

#### Portal BFF (`qcms-portal`)

Read on the server only. The portal holds no database credential and reaches the API over the internal network.

| Variable                         | Required     | Default                               | Meaning                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ------------ | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QCMS_API_BASE_URL`              | **required** | -                                     | Internal origin of the API. On the Compose network this is `http://api:3000`; it is never a public URL.                                                                                                                                                                                                                                                                                       |
| `QCMS_INTERNAL_TOKEN` (secret)   | **required** | -                                     | BFF service token; must match an accepted API token. Example-file placeholders refuse boot without echoing the value.                                                                                                                                                                                                                                                                         |
| `QCMS_PORTAL_BASE_URL`           | **required** | -                                     | This app's own public origin, used to build the redirects a browser follows. Getting it wrong emits a container-internal address a browser cannot reach.                                                                                                                                                                                                                                      |
| `QCMS_PORTAL_ENVIRONMENTS`       | optional     | (none)                                | Comma-separated non-prod environments served under `/<env>/`, for example `https://forms.example.com/test/l/<token>`. Prod is always unprefixed; listing it is ignored. Absent lists none, so other environment paths return 404. Set `test` to open secure links to a version published to test. Names must match `^[a-z][a-z0-9]*$`; invalid names are ignored. Match the API `QCMS_MOUNT`. |
| `QCMS_PORTAL_ENVIRONMENT_HOSTS`  | optional     | (none)                                | `<env>=<host>` pairs, for example `test=test-forms.example.com`. Listed hosts disable anonymous `/f/{slug}` access; they do not confine `/<env>/` paths to that hostname. Host and path restrictions work independently. Enforce network, VPN or identity access at ingress; see Restricting the test environment in `docs/deploy-ingress.md`.                                                |
| `QCMS_PORTAL_TRUSTED_PROXY_HOPS` | optional     | `1`                                   | Actual trusted hops counted from the right of `X-Forwarded-For`; 1 fits both ingress recipes in `docs/deploy-ingress.md`. Too many trusts client text and bypasses limits; too few merges buckets at a proxy. 0 trusts no forwarded address and shares one bucket. Invalid counts refuse boot.                                                                                                |
| `QCMS_SECURE_COOKIES`            | optional     | `true when NODE_ENV=production`       | Secure respondent cookies; leave unset behind TLS. False is allowed only on loopback such as `http://localhost:7000`; other origins refuse boot. Accepts trimmed, case-insensitive `true/1/yes/on` or `false/0/no/off`; invalid values refuse boot. Unset or blank uses `NODE_ENV`.                                                                                                           |
| `NODE_ENV`                       | optional     | `production (set by the image)`       | Decides the default for `QCMS_SECURE_COOKIES` when that is unset.                                                                                                                                                                                                                                                                                                                             |
| `QCMS_FLAG_CHALLENGE_PROVIDER`   | optional     | `none`                                | Must match the API's value. `turnstile` makes the portal render the widget; anything else renders none.                                                                                                                                                                                                                                                                                       |
| `QCMS_TURNSTILE_SITE_KEY`        | conditional  | -                                     | Public site key for the Turnstile widget; required with that challenge provider. Match the API value. The API accepts deprecated `TURNSTILE_SITE_KEY` with a boot warning; use this prefixed name.                                                                                                                                                                                            |
| `QCMS_LOCALE`                    | optional     | `en-GB`                               | BCP 47 formatting tag, for example `en-GB`, `en-US` or `de-DE`; copy stays English. Controls scripted and scriptless date order, dates, times, numbers and lists. Match admin for preview fidelity. Blank defaults to `en-GB`; invalid tags or unavailable `Intl` data refuse boot without echoing the value.                                                                                 |
| `QCMS_PORTAL_THEME`              | optional     | `slate`                               | Respondent theme; unknown values fall back to the default.                                                                                                                                                                                                                                                                                                                                    |
| `QCMS_PORTAL_MODE`               | optional     | `auto`                                | Default mode: `light`, `dark`, `auto` or `hc` (high contrast).                                                                                                                                                                                                                                                                                                                                |
| `QCMS_PORTAL_CORNERS`            | optional     | `subtle`                              | Corner-radius token group.                                                                                                                                                                                                                                                                                                                                                                    |
| `QCMS_PORTAL_DENSITY`            | optional     | `the @roonga/qcms-ui default density` | Spacing token group.                                                                                                                                                                                                                                                                                                                                                                          |
| `QCMS_PORTAL_FONTS`              | optional     | (none)                                | Offered font registry keys from `apps/portal/lib/server/theme.ts`, separated by commas or spaces. Blank offers all; unknown keys are ignored and system is always offered.                                                                                                                                                                                                                    |
| `QCMS_PORTAL_FONT`               | optional     | `the system font stack`               | Default font registry key. Unknown or excluded keys use the system stack.                                                                                                                                                                                                                                                                                                                     |
| `QCMS_PORTAL_BRAND_NAME`         | optional     | (none)                                | Brand name shown in the portal header. Empty renders no brand.                                                                                                                                                                                                                                                                                                                                |
| `QCMS_PORTAL_BRAND_LOGO`         | optional     | (none)                                | URL of the brand logo shown in the portal header.                                                                                                                                                                                                                                                                                                                                             |
| `OTEL_EXPORTER_OTLP_ENDPOINT`    | optional     | (none)                                | OTLP collector endpoint. Unset disables the SDK; set exports traces and allowlisted logs.                                                                                                                                                                                                                                                                                                     |
| `OTEL_SERVICE_NAME`              | optional     | `qcms-portal`                         | Service name reported on exported traces and logs.                                                                                                                                                                                                                                                                                                                                            |

#### Admin BFF (`qcms-admin`)

Read on the server only. Since task 056 the admin holds no database credential either (ADR-35).

| Variable                        | Required     | Default                         | Meaning                                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `QCMS_DEV_LOGIN_PREFILL`        | optional     | `disabled`                      | Only exact `true` enables password query-string prefill. The local `docker-compose.dev-tools.yml` credential link uses it; leave unset outside development. Email prefill needs no flag.                                                                                                                                             |
| `QCMS_FLAG_AGENT_AUTHORING`     | optional     | `none`                          | Match the API provider setting to mount the panel and streaming proxy. Browser code receives enabled behavior; provider keys stay in the API.                                                                                                                                                                                        |
| `QCMS_FLAG_THEME_DERIVE`        | optional     | `on`                            | Match the API's `QCMS_FLAG_THEME_DERIVE`. Only `off` leaves out the appearance drawer's "From your website" row, because the derive route that row calls is then unmounted. The allowlist, proxy and rate limits stay API-only.                                                                                                      |
| `QCMS_API_BASE_URL`             | **required** | -                               | Internal API origin; the admin reaches all domain data through it and holds no database credential.                                                                                                                                                                                                                                  |
| `QCMS_INTERNAL_TOKEN` (secret)  | **required** | -                               | BFF service token; must match an accepted API token. Example-file placeholders refuse boot without echoing the value.                                                                                                                                                                                                                |
| `QCMS_ADMIN_BASE_URL`           | **required** | -                               | Browser-facing admin origin for state-changing origin checks. Match the API configuration exactly.                                                                                                                                                                                                                                   |
| `QCMS_ADMIN_SECURE_COOKIES`     | optional     | `true when NODE_ENV=production` | Match the API Secure-cookie policy or different cookie families can cause sign-in loops. False is allowed only on loopback such as `http://localhost:7040`; other origins refuse boot.                                                                                                                                               |
| `QCMS_ADMIN_2FA`                | optional     | `required`                      | Must match the API's value; it decides whether enrollment can be skipped.                                                                                                                                                                                                                                                            |
| `QCMS_ADMIN_TRUSTED_PROXY_HOPS` | optional     | `1`                             | Actual trusted hops counted from the right of `X-Forwarded-For` for sign-in throttling; 1 fits the ingress recipes. Too many trusts client text and bypasses throttling; too few merges proxy buckets. 0 shares one bucket. Invalid counts refuse boot. Match the portal count unless ingress differs; see `docs/deploy-ingress.md`. |
| `QCMS_ADMIN_SESSION_MAX_AGE_MS` | optional     | `43200000 (12h)`                | Must match the API's value; used for the app's own session bookkeeping.                                                                                                                                                                                                                                                              |
| `QCMS_PORTAL_BASE_URL`          | optional     | (none)                          | Match the public portal origin used by API and portal, for example `${QCMS_PORTAL_BASE_URL}/f/<slug>`. The builder writes a shareable link and makes no portal request. Unset hides the link.                                                                                                                                        |
| `QCMS_LOCALE`                   | optional     | `en-GB`                         | BCP 47 formatting tag, for example `en-GB`, `en-US` or `de-DE`; copy stays English. Match portal for preview dates, field order, numbers and lists. Blank defaults to `en-GB`; invalid tags or unavailable `Intl` data refuse boot without echoing the value. Operator timestamps use the browser zone.                              |
| `QCMS_PORTAL_ENVIRONMENTS`      | optional     | (none)                          | Give the admin the portal's value: a publish to a non-prod environment the list leaves out then says its secure links do not open yet. Blank means Production only, so every non-prod publish says so; Compose passes blank when the variable is unset. Only an admin started without the variable at all says nothing.              |
| `QCMS_PORTAL_THEME`             | optional     | `slate`                         | Match the portal theme so previews show respondent appearance, with the same fallback. Admin chrome keeps its own theme.                                                                                                                                                                                                             |
| `QCMS_PORTAL_BRAND_NAME`        | optional     | (none)                          | The admin builder preview header shows the same name, so match the portal. Blank shows the portal default.                                                                                                                                                                                                                           |
| `QCMS_PORTAL_BRAND_LOGO`        | optional     | (none)                          | The admin builder preview header shows the logo only for a `data:image/...` value: a root-relative path, which works in the portal, does not load from the admin origin.                                                                                                                                                             |
| `NODE_ENV`                      | optional     | `production (set by the image)` | Decides the default for `QCMS_ADMIN_SECURE_COOKIES` when that is unset.                                                                                                                                                                                                                                                              |
| `OTEL_EXPORTER_OTLP_ENDPOINT`   | optional     | (none)                          | OTLP collector endpoint. Unset disables the SDK; set exports traces and allowlisted logs.                                                                                                                                                                                                                                            |
| `OTEL_SERVICE_NAME`             | optional     | `qcms-admin`                    | Service name reported on exported traces and logs.                                                                                                                                                                                                                                                                                   |

#### Compose-level (`docker-compose.yml`, `docker-compose.proxy.yml`)

Consumed by the Compose files themselves to build the topology; the containers never see them under these names.

| Variable                                      | Required     | Default                                              | Meaning                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------- | ------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QCMS_DB_PASSWORD` (secret)                   | **required** | -                                                    | Bootstrap superuser password, required by Compose. Only `db-roles` uses it to create migration, control and environment roles; traffic-serving processes must not hold it.                                                                                                                                                                                                                      |
| `QCMS_DB_MIGRATE_PASSWORD` (secret)           | **required** | -                                                    | Schema-owner password for the one-shot `qcms_migrate` role, held only by the migration service. See Least-privilege database roles in `docs/operations.md`.                                                                                                                                                                                                                                     |
| `QCMS_DB_APP_CONTROL_PASSWORD` (secret)       | **required** | -                                                    | Control-pool password for `qcms_app_control`: control DML excluding break-glass audit, and INSERT-only environment outboxes. Use distinct application-role passwords. See Least-privilege database roles in `docs/operations.md`.                                                                                                                                                               |
| `QCMS_DB_APP_TEST_PASSWORD` (secret)          | **required** | -                                                    | Test-pool password for `qcms_app_test`: DML only on `data_test` and named control reads. Use distinct application-role passwords. See Least-privilege database roles in `docs/operations.md`.                                                                                                                                                                                                   |
| `QCMS_DB_APP_PROD_PASSWORD` (secret)          | **required** | -                                                    | Prod-pool password for `qcms_app_prod`: DML only on `data_prod` and named control reads. Use distinct application-role passwords. See Least-privilege database roles in `docs/operations.md`.                                                                                                                                                                                                   |
| `QCMS_DB_NAME`                                | optional     | `qcms`                                               | Database name created on first boot of the Postgres volume.                                                                                                                                                                                                                                                                                                                                     |
| `QCMS_DB_USER`                                | optional     | `qcms`                                               | Bootstrap superuser created with the Postgres volume; used only to create least-privilege roles.                                                                                                                                                                                                                                                                                                |
| `QCMS_POSTGRES_IMAGE`                         | optional     | `postgres:16-alpine`                                 | Postgres image; override to use an image mirror instead of Docker Hub.                                                                                                                                                                                                                                                                                                                          |
| `QCMS_PORTAL_PORT`                            | optional     | `7000`                                               | Published portal host port from `docs/PORTS.md`; choose another allocated slot when running beside a dev server.                                                                                                                                                                                                                                                                                |
| `QCMS_ADMIN_PORT`                             | optional     | `7040`                                               | Host port the admin app is published on. Same allocation rules as the portal.                                                                                                                                                                                                                                                                                                                   |
| `QCMS_BIND_ADDRESS`                           | optional     | `127.0.0.1`                                          | Interface the two published apps bind to. The loopback default is a control: a bare publish would listen on every interface, ahead of the host firewall. Widen it only when a separate ingress host must reach these containers.                                                                                                                                                                |
| `QCMS_IMAGE_VERSION`                          | optional     | `dev`                                                | Version stamped into the images at build time (`org.opencontainers.image.version`). `pnpm qcms:build-images` derives a real one; a bare `docker compose build` leaves it `dev`.                                                                                                                                                                                                                 |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (secret) | optional     | `unset - Next generates a fresh key for every build` | Portal-image build secret passed to `docker/portal.Dockerfile`: 32 bytes base64. Pinning preserves action ids across deploys, avoiding 409 and loss of unsaved values on held scriptless Add/Remove requests. Keys are readable in image manifests; pinning shares that exposure across builds. Published `ghcr.io/roonga/qcms-portal` images have no shared key. See `docs/deploy-ingress.md`. |
| `QCMS_CADDY_IMAGE`                            | optional     | `caddy:2-alpine`                                     | Ingress image, used only by the `docker-compose.proxy.yml` overlay.                                                                                                                                                                                                                                                                                                                             |
| `QCMS_PORTAL_DOMAIN`                          | conditional  | -                                                    | Public hostname Caddy serves the portal on. Required by the proxy overlay; unused without it.                                                                                                                                                                                                                                                                                                   |
| `QCMS_ADMIN_DOMAIN`                           | conditional  | -                                                    | Public hostname Caddy serves the admin app on. Required by the proxy overlay; unused without it.                                                                                                                                                                                                                                                                                                |
| `QCMS_ACME_EMAIL`                             | conditional  | -                                                    | Contact address for the Let's Encrypt account. Required by the proxy overlay; unused without it.                                                                                                                                                                                                                                                                                                |

<!-- END GENERATED: env-reference -->

## Least-privilege database roles

**SEC-10, and the shipped default since issue #492, widened by ADR-40 (Code Owner, 2026-09-29, issue #995).**
QCMS talks to Postgres as several roles, never one. The credential the API process holds
cannot change the schema; the credential that changes the schema is held only by the
one-shot migration step and never by a process serving traffic. And since ADR-40 the
runtime half is split again, so an author never reads a production answer and the
anonymous respondent path holds no privilege on the tables that decide who may read one.

| Role                               | Held by                                                                  | What it gets                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qcms_migrate`                     | the migration step, and nothing else                                     | Owns `control`, every `data_<env>` and every `reporting_<env>`, plus `CREATE` on the database so it can add them. The DDL rights `drizzle-kit migrate` needs, for the length of one run. It is also what the environment command and `qcms:reset-2fa` run as.                                                                                                                                              |
| `qcms_app_control`                 | the API's **control** pool                                               | DML on `control`, with **three tables carved out**: **nothing at all** on `two_factor_resets`, and **`SELECT` and `INSERT` only** on the SEC-15 `access_audit` and on `site_audit`. **`INSERT` on each `data_<env>.outbox` and no other privilege of any kind in any data schema**; nothing on any `reporting_<env>`. It serves better-auth, authoring, grants, releases, closes and the audit read.       |
| `qcms_app_<env>`                   | the API's pool for that environment                                      | DML on its **own** `data_<env>`; `USAGE` and `SELECT` on its **own** `reporting_<env>`; on `control`, `SELECT` on a named list, `UPDATE` on `secure_links` and **`INSERT`, and nothing else, on the SEC-15 `access_audit`**. **No privilege of any kind** on `user`, `session`, `account`, `verification`, `twoFactor`, `two_factor_resets`, `site_audit`, `invitation`, `member`, `team` or `teamMember`. |
| `qcms_reporting_<env>_<workspace>` | BI/ETL consumers (optional, separate, one per workspace and environment) | `USAGE` on **one** `reporting_<env>` and `SELECT` on **exactly that workspace's two views** in it - not the schema, not the application's unfiltered pair, and nothing in any other environment (Q26). Its own recipe is in `docs/reporting-view.md`.                                                                                                                                                      |

The second row is the point, and the third and fourth are what ADR-40 added to it.
Before the first split one credential did both jobs, so the process serving respondent
and authoring traffic could `DROP TABLE`.
Before ADR-40 one runtime credential held DML on everything, so a defect on the
anonymous respondent path could rewrite a grant row or a staff session.
Neither is true now, and both are properties an operator can check rather than policies
to remember: `apps/api/e2e/security/03-db-least-privilege.e2e.ts` runs the recipe below
against a real Postgres and asserts **the table list per role, per schema**.

**Each role needs its own password.** Distinct roles are the boundary; distinct
credentials are what make it hold. A shared password would let a process holding the
control credential connect as an environment role, and the whole separation would be a
convention rather than a control.

The role names are fixed rather than configurable, except for the environment suffix,
which is the environment's own name. Only the passwords vary per deployment.

### The recipe

Run once, as a superuser or the database owner, **before the first migration**.
Replace the passwords with values from your secret store; never commit a real one.
Add one `CREATE ROLE` for every environment you run.

```sql
CREATE ROLE qcms_migrate LOGIN PASSWORD '<from-secret-store>';
CREATE ROLE qcms_app_control LOGIN PASSWORD '<from-secret-store>';
CREATE ROLE qcms_app_test LOGIN PASSWORD '<from-secret-store>';
CREATE ROLE qcms_app_prod LOGIN PASSWORD '<from-secret-store>';

-- The migration role owns the schemas the migrations create (`control`, each
-- `data_<env>`, each `reporting_<env>`, and drizzle's own bookkeeping schema). CREATE on
-- the database rather than ownership of it: owning the database would also allow DROP
-- DATABASE, which is past what "owns the schema" has to mean.
ALTER SCHEMA public OWNER TO qcms_migrate;

-- Named from the connection rather than written out, so this is correct whatever
-- QCMS_DB_NAME (or your own provisioning) called the database. Run it connected to
-- the QCMS database.
DO $$ BEGIN
  EXECUTE format('GRANT CREATE ON DATABASE %I TO qcms_migrate', current_database());
END $$;

-- `public` holds no QCMS object at all and is on no search path (ADR-40, Q20), so
-- CREATE on it belongs to nobody. PostgreSQL 15 already does this; stated so an older
-- cluster gets it too.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
```

**And nothing else. The grants are the migration's.**
That is the change ADR-40 makes to this recipe and it is worth reading twice, because
the previous version of it granted `IN SCHEMA public` here.
Every grant and revoke now lives in the **baseline migration**, guarded on each role
existing, for the reason migration 0021 already gave: the migration that creates a table
is the only place that runs as the table's owner in the same step that creates it.
So the ordering is what this recipe is for - the roles have to exist by the time the
migration reaches its grant block - and re-running it after an upgrade re-applies
nothing, because there is nothing here to re-apply.

If you create an environment later, use the command rather than SQL:

```
DATABASE_URL=postgres://qcms_migrate:...@host:5432/qcms \
  pnpm qcms:environment create dev --password "$DEV_APP_PASSWORD"
```

It creates the schema set, emits the per-environment objects **and every existing
workspace's reporting view set inside them**, creates `qcms_app_dev` with that password,
applies its grants and the migrate-only revokes, and writes the row in
`control.environments`.
`--password` needs a connection holding `CREATEROLE`; the shipped `qcms_migrate` has none,
so provision the role as a superuser first and run this without the flag, or run this as a
superuser. Either way the credential never reaches a logged statement.

It also takes the per-environment settings of ADR-24's amendment:
`--challenge-provider`, `--delivery-snippet-ttl-ms` and `--outbox-payload-ttl-ms` end up
as columns on that row, and leaving any of them out leaves the installation-wide typed
value in force.
Then set `QCMS_DATABASE_URL_DEV`, add `dev` to `QCMS_ENVIRONMENTS`, and **restart the
API**: it validated its environment set at boot and will not pick a new one up on its
own (ADR-24).

**`two_factor_resets` is migrate-only, and the revoke is in two places on purpose**
(issue #432, Code Owner decision 2026-09-09).
That table records that somebody cleared an administrator's second factor out of band
with `qcms:reset-2fa`.
The credential that performs a reset is the migration role, and the whole point of the
split is that the credential serving traffic is not that one, so an audit row the API's
own credential can `UPDATE` or `DELETE` proves nothing against the attacker this section
is drawn against.

It has to be a revoke rather than a narrower grant.
Neither the migration's `GRANT ... ON ALL TABLES IN SCHEMA control` nor an
`ALTER DEFAULT PRIVILEGES` can name an exception: the latter is keyed on
(role, schema, object type) and has no per-table filter, so "every table this role
creates except that one" is not expressible in Postgres.
The grant lands and is taken back.

**It lives in the baseline migration, and it names a prefix rather than a role.**
The migration that creates the table is the only place that runs as its owner in the same
step, so a fresh deployment (or a fresh `create-qcms-app` scaffold) is correct with no
post-migrate step for anyone to forget.
Migration 0021 revoked from the literal `qcms_app`; there are now as many application
roles as there are environments plus one, and an operator may create more, so the
baseline loops over **every `qcms_app%` role** instead (Code Owner, 2026-09-29, Q40).
An installation that creates `qcms_app_staging` next week is therefore covered by a
migration written today, and
`apps/api/e2e/security/03-db-least-privilege.e2e.ts` creates a role under a name this
project does not ship purely so that claim is executed rather than believed.

The environment-create command applies the same revoke whenever it creates a role, for
the same reason. Neither is guarded on the table existing, and neither needs to be: the
baseline creates `control.two_factor_resets` before any environment can be created, so
the table is always there by the time either statement runs. The guard that does exist
is on `form_releases`, whose grant is written by the migration that creates it (task 065)
and whose clause here and in the environment-create command is guarded on the table
existing - because the baseline runs before that migration and the command runs after it,
and one emission has to be correct in both positions.

**The SEC-15 access audit is the other carve-out, and its privilege set is different
because its writer is** (Q40 with Q56, task 069).
`control.access_audit` records every response read, export and erasure, every grant and
every revoke, and every change to the per-workspace test-data setting.
Unlike the break-glass table above it is written by the **application**, on an ordinary
request, so it cannot be migrate-only.

What it holds instead:

- **`qcms_app_control`: `SELECT` and `INSERT`.** The read is the audit a workspace's
  owners and the installation administrator see through the authoring surface; the insert
  is there because a grant write and its audit row are both control-pool acts.
- **Every `qcms_app_<env>`: `INSERT`, and nothing else on the table.** A response read
  runs on the environment's pool, and its audit row commits in the **same transaction** as
  the read: a row written on a second connection would be a second transaction, so a read
  that succeeded while its audit write failed would leave no record of itself. That role
  may add a row and may not read, change or remove one.
- **No application role holds `UPDATE` or `DELETE`**, the control role included. Only
  `qcms_migrate` can alter an audit row, which is the part that makes a row worth
  something against an attacker holding the serving credential.

Both inserts are **plain inserts with no `RETURNING`**, and the reason is the helper
rather than either role: one helper writes the rows for both pools, and the environment
role - holding `INSERT` alone - is the one a `RETURNING`, being a read, is refused for.

**Its grants and its revoke live in the migration that creates the table** (task 069's),
for the rule the break-glass revoke already follows, and **the grant is owed twice**: that
migration covers the environments that exist when it runs, and the environment-create
command covers every environment created afterwards. The command's clause is **guarded on
the table existing**, like `form_releases`', because the baseline runs before that
migration and the command runs after it, and one emission has to be correct in both
positions. Task 064 set **no `ALTER DEFAULT PRIVILEGES`**, so a control-plane table's
grants are explicit or absent.

**The site audit is the same carve-out with one statement fewer** (task 088).
`control.site_audit` records every account act, every Site administrator act and every
change to the shared question library. `qcms_app_control` holds `SELECT` and `INSERT`;
**no environment role holds anything at all**, because a site-level act is never performed
on an environment pool; and `UPDATE` and `DELETE` are revoked from every `qcms_app%` role,
the control role included. The grant is therefore **owed once** rather than twice: the
environment-create command needs no clause for a table no role it creates reaches. The
statements live in migration 0011, which is the migration that creates the table.

**The pending `prod` endpoint change is the ordinary case, and the absence in it is the
decision** (Q30 with Q51, task 070). `control.webhook_endpoint_proposals` holds an endpoint
change that is waiting for a second approver in a workspace that requires one. Its grants
are what `grantControlTableStatements` emits for any new control-plane table and
nothing more: **`qcms_app_control` gets DML, and no environment role gets anything at all**.
The table is not on the environment roles' read list, so the credential that serves
anonymous respondent traffic can neither read a proposed production URL nor write one -
proposing and confirming are an administrator's acts on configuration, so they run on the
control pool exactly as **minting** a secure link does while **redeeming** one does not. The
statement lives in migration 0005, which is the migration that creates the table, and the
environment-create command needs no clause for it because no role it creates holds anything
there. There is **no append-only trigger** either, unlike `form_releases`: these rows have a
lifecycle and are updated in place, and the append-only record of what happened is the
SEC-15 audit above.

**If you renamed the application roles entirely, this revoke is still yours to check.**
The prefix is `qcms_app`, so a deployment that calls its roles something else keeps all
four privileges on the audit table. That is a real limit and not an oversight: a
migration cannot know a name you chose. Note the asymmetry with the reset command itself,
which is deliberate: `qcms:reset-2fa` refuses the application credential by testing
**schema ownership** rather than a role name, so that guard survives a rename and this
one does not.

The **SEC-15 access audit** is a different case and does not arrive with this one.
It is written by the application on an ordinary request, so it cannot be migrate-only:
each environment role holds `INSERT`, the control role holds `SELECT` **and `INSERT`**
(Q56), and no application role holds `UPDATE` or `DELETE`.
Those grants and that revoke live in **task 069's migration**, which is the migration
that creates that table, and the section above is what they say.
This baseline has nothing to act on there.

**What each role is granted (Code Owner, Q40 as amended by Q48, Q49, Q52, Q54 and Q56).**
The grants are per named schema, never `IN SCHEMA public`, and `public` holds nothing to
grant on.

`qcms_app_<env>`, one per environment, holds `USAGE` on its own `data_<env>` with DML in
it; `USAGE` on its
own `reporting_<env>` with `SELECT` on that schema's views and nothing on any other
environment's; `USAGE` on `control` with `SELECT` on
exactly six tables, `forms`, `form_versions`, `question_versions`, `secure_links`,
`environments` and `form_releases`, plus a **column** `SELECT` on `control.appearance_logos`
narrowed to `key`, `content_type` and `bytes`, plus `UPDATE` on `secure_links` for one-time
link
consumption, **no `INSERT` on `secure_links`** and `INSERT` on the SEC-15 audit; and no
privilege of any kind on `user`,
`session`, `account`, `verification`, `twoFactor`, `two_factor_resets`, `invitation`,
`member`, `team` or `teamMember`.
`question_versions` is on the list because the respondent path reads the pinned question
version on every step served and every submission; without it every respondent request
fails on permission.
`form_releases` is on it from task 065, which is the migration that creates that table and
therefore the one that grants `SELECT` on it - to **every** environment role in the live
set, by enumerating `control.environments` rather than naming the two shipped environments,
so a role an operator created last week comes out of that migration holding all six.
This recipe and the environment-create command carry the sixth clause guarded on the table
existing, the way the SEC-15 audit's clauses are, because the baseline runs before that
migration.
**The logo store's clause is a COLUMN grant, and a takedown is the only delete (Code
Owner, 2026-11-15, revised 2026-11-16).**
`control.appearance_logos` arrives with task 108's migration, which grants every
environment role in the live set `SELECT` on `key`, `content_type` and `bytes` and on no
other column, by the same enumeration of `control.environments`, because the logo route
answers an unauthenticated respondent off the serving pool and needs the bytes it serves
rather than `created_by` or `created_at`.
That clause is guarded on the table existing in both places too.
The control role holds `SELECT` and `INSERT` there and nothing more, `UPDATE` and `DELETE`
are revoked from every `qcms_app%` role by prefix, and two triggers reject both against
every role including the migration credential: the key is the SHA-256 of the bytes, pinned
by a CHECK, so a key a draft, a theme or a published version carries resolves to the same
image for as long as it is stored (ADR-07).
**An `UPDATE` is still impossible for every role, and the one sanctioned delete is a
takedown**, which `DELETE /admin/logos/{key}` performs and a **Site administrator alone**
may call: the store is site-wide, so a takedown removes the image from every workspace at
once and is not reversible: the digest is recorded as a tombstone in
`control.appearance_logo_tombstones`, and an insert trigger refuses those bytes from then on.
It is an operation rather than a migration-level decision, and it writes one `logo` row in
the site audit, mirrored into each workspace whose themes lost the logo.
Migration 0012 adds the mechanism: a `SECURITY DEFINER` function owned by the migration
credential, `EXECUTE` revoked from `PUBLIC` and granted to `qcms_app_control` alone, which
sets a key-scoped flag, deletes that one key, clears the flag and writes the tombstone.
The delete trigger admits a row only when the flag names it and `current_user` is the table
owner, which the function runs as, so a role later granted `DELETE` that sets the flag by
hand, calls a same-named function of its own, or shadows `pg_class` with a temporary table,
is still refused: every 0012 function schema-qualifies its catalog reads and pins
`search_path` to `pg_catalog, pg_temp`. The table owner (the
migration credential) is not bound: it can disable the trigger, so guard that credential.
No application role holds any privilege on the tombstone table.
No application role gains `DELETE` on the table, so a direct `DELETE FROM
control.appearance_logos` is still refused on every application pool; the least-privilege
and restore-drill e2e suites assert exactly that.
A draft or a published version that still carries a taken-down key keeps it and is served
the same uniform 404 an unknown key is served; a theme that named it stops naming one.
That migration also makes the release history **append-only** at the database: two triggers
in `control` reject an `UPDATE` and a `DELETE` on `form_releases`, the same division
`control.form_versions` already uses, so the grant stays the DML this role has on `control`
and the immutability is a guard with an error message.
**No type or function grant is written for any role.**
`USAGE` on `control`'s `access_mode` and `session_status` and `EXECUTE` on the trigger
functions come from the `PUBLIC` defaults, so every role already holds them, and a
catalogue read that reports them is reporting a default rather than a grant this recipe
made.

`qcms_app_control` holds `USAGE` on `control` and DML in it, with `two_factor_resets`
carved out entirely
and the SEC-15 audit carved down to `SELECT` **and `INSERT`**, never `UPDATE` or
`DELETE`, because a grant write and its audit row are both control-pool acts (Q56). Those
clauses are **task 069's migration's**, which is the migration that creates that table.
In the data schemas it holds **`USAGE` on each `data_<env>` and `INSERT` on its `outbox`,
and no other table privilege there**: no `SELECT`, no `UPDATE`, no `DELETE` on `outbox`,
and nothing of any kind on any other data-plane table.
The schema `USAGE` is not an extra: without it the insert fails on the schema before it
reaches the table, and it conveys no access to any table the role has no grant on.
That grant exists so a release record and its `form.released` event commit in one
transaction, and it does not weaken the boundary the three roles exist for, because an
insert into an event queue is not a read of a response.
Both of this role's event and audit writes are plain inserts with **no `RETURNING`**, and
only the release event is `INSERT`-only: on an `outbox` this role holds `INSERT` alone, so
`RETURNING`, which is a read, gets a permission error there.
On the audit table it holds `SELECT` as well, so a `RETURNING` would succeed for it; the
insert is plain anyway, because one helper writes audit rows for both roles and
`qcms_app_<env>`, holding `INSERT` on that table and nothing else, is the one it would be
refused for.
It holds **nothing on any reporting schema** either, so the connection the authoring
routes run on cannot reach a production response through a view any more than through a
table.

**`INSERT` without `SELECT` means no `RETURNING`.**
`INSERT ... RETURNING` reads the row it wrote, so Postgres requires `SELECT` for it and
the statement would be refused under that grant.
The control-pool insert is therefore a plain insert.
Widening the grant is not available: an outbox payload carries respondent answers, and an
authoring credential that can read them is the property Q40 exists to remove.

The reporting grants above are the **application** role's own, and they are all of what
that role needs to serve a staff response read.
The per-workspace view sets, and the read-only roles an analyst or a BI tool is granted,
are a different matter and live in `docs/reporting-view.md`.
Two things about them belong here, because they are operator acts:

- **After creating a workspace, run `pnpm qcms:environment reporting`** under the migration
  credential. It creates or replaces one view set per (workspace, environment) pair and
  grants each pair's role exactly its own two views. It is idempotent, so running it after
  every workspace, and after any upgrade, is the whole of the procedure. Creating a view is
  DDL and no application role holds any, which is why `POST /admin/workspaces` cannot do
  it - the same boundary the environment command lives on.
- **The consumer roles are yours to create**, like every other role in this section, as a
  superuser or another role holding `CREATEROLE`. The shipped `qcms_migrate` holds
  **no `CREATEROLE`** (deliberately, and `03-db-least-privilege.e2e.ts` asserts it), so
  `qcms:environment create --password` and `qcms:environment reporting --password` are a
  superuser's commands, not the migration credential's; run under `qcms_migrate` the server
  refuses them with `permission denied to create role`. When a password is given, the
  command computes the role's SCRAM verifier itself and sends that rather than the
  password, so the credential appears in no statement, no error line and no server log.
  The grants are guarded on each role existing. A pair whose role you have not created gets
  its views and no grant, and the command's output names the roles that are missing, so a
  grant that silently did not land is reported rather than discovered by a consumer.

`qcms_migrate` is unchanged: owner and DDL, in every schema.

`apps/api/e2e/security/03-db-least-privilege.e2e.ts` asserts all of it against a real
Postgres, per role and per schema, as an **exact** table list rather than a presence
check - which is the form that fails when somebody widens a grant, rather than the form
that passes because nobody looked.

No application role gets `TRUNCATE`, `REFERENCES` or `TRIGGER`. The two
sanctioned whole-session delete paths (erasure and the retention purge) are ordinary
`DELETE` statements passing the `answers_reject_delete` trigger door (ADR-17, migration
0004), so plain `DELETE` is the right and sufficient grant.

### Re-applying the grants: `qcms-db-environment regrant`

**The grants themselves are the migrations', not this recipe's.** The recipe above creates
the roles and hands the schemas to `qcms_migrate`; every `GRANT` and `REVOKE` lives in a
migration, guarded on the role existing, because the migration that creates a table is the
only place that runs as its owner in the same step. A second copy here would be a second
copy to keep in step with Q40, Q48, Q49 and Q52.

That has one consequence an operator meets exactly once, during a **restore**. A
`pg_dump --no-privileges` carries no grant, and the drizzle journal rides inside the dump,
so a restored database reports every migration applied and re-running `migrate` grants
nothing: before issue #1094 a restored database held no application grant at all and the
first respondent write answered 500. One command re-applies the model:

```bash
# Under the MIGRATION credential - the role that owns `control`.
DATABASE_URL=postgres://qcms_migrate:...@host:5432/qcms pnpm qcms:environment regrant

# Or, on the Compose stack, through the image that already carries the credential.
docker compose run --rm --no-deps migrate qcms-db-environment regrant
```

It re-applies, for **every** environment in `control.environments` and in the order a
migrated database applied them: the baseline's guarded grants, each environment's grants
(`grantEnvironmentStatements`), the control-schema grants including the
`control.access_audit` grants and the `qcms_app%` `UPDATE`/`DELETE` revokes from task 069's
migration, the migrate-only revoke on `control.two_factor_resets`, and task 067's
per-workspace reporting grants. It takes no environment name and no workspace, because both
sets are rows it reads: an installation that created `staging` or a new workspace after the
last release has to get them back too. **It grants and revokes and never creates or drops
an object**: the reporting views come back in the dump, and reconciling a missing one is
`qcms-db-environment reporting`'s job.

One thing it applies that no migration carries, and the reason is ordering rather than
policy. `GRANT SELECT ON ALL TABLES IN SCHEMA reporting_<env>` hands the application role
the views that exist **at that moment**, and in every live path it runs before any
per-workspace view does. A restore inverts that - the views come back inside the dump - so
the re-grant takes the per-workspace pair back from the application role, which ADR-40's
Q52 puts on the analysts' role. It is a `REVOKE` over names task 067's own generator
derives, so it can only ever narrow.

What to know before running it:

| Property                   | What it means                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Credential**             | `qcms_migrate`, the migration role. It is refused by an ownership test rather than a role name, so a deployment that renamed its roles is still held to the property rather than to the spelling.                                                                                                                                                                                                                                                                        |
| **Privileges it needs**    | Ownership of `control`, every `data_<env>` and every `reporting_<env>`, because only an owner may `GRANT`. And **nothing else**: no `CREATEROLE`, no `SUPERUSER`, no ownership of the database.                                                                                                                                                                                                                                                                          |
| **Idempotent**             | Every statement is a `GRANT` or a `REVOKE`, which set a privilege rather than adding one, and there is no DDL in the set at all. Running it twice, or running it on a database that is already correct, changes nothing. Run it if you are unsure whether you have.                                                                                                                                                                                                      |
| **Cannot widen privilege** | The statements are the migrations' and the environment command's own bytes from one registry (`packages/db/src/environment/grants.ts`). A test fails if a `GRANT` appears anywhere in the migration tree that the registry does not produce, and `apps/api/e2e/security/04-db-restore-regrant.e2e.ts` compares the complete grant map - relations, columns, functions, types, schemas, default ACLs and large objects - before a dump and after a re-grant for equality. |
| **No restart needed**      | A grant takes effect on the next statement, including on a pool that is already connected. Unlike `qcms:environment create`, which needs one because a new environment's credential arrives through the process environment.                                                                                                                                                                                                                                             |
| **Prints no statement**    | Not even on a failure, and on no path: **every** database call it makes, the reads as well as the grants, names the grant source or the read that failed and repeats the **driver's** own reason, never drizzle's wrapper, whose message is the statement. So no error path can carry a credential (SEC-8). It shares that one wrapper with `CREATE ROLE`, which is the path where a credential really is at stake.                                                      |

One statement in the model it does **not** re-apply, and the command says so: `REVOKE
CREATE ON SCHEMA public FROM PUBLIC`. A `REVOKE` on a schema requires owning it, and a
freshly created database owns `public` as `pg_database_owner`, which the migration role is
not a member of. PostgreSQL 15 and later grant `PUBLIC` no `CREATE` on a new `public`
anyway; the command reports a warning if it finds otherwise, and the `db-roles` one-shot
re-applies the statement as the superuser on the next `up`.

Nothing else needs this command. An ordinary migration grants as it goes, and
`qcms:environment create` grants the environment it creates. The full restore procedure,
with the step in place, is in `docs/backup-restore.md`.

### There is no upgrade path, and that is a ruling

**Code Owner, 2026-09-29, Q22 and Q41.**
This section used to carry a hand-over recipe for a database migrated under one
credential. It is gone, and its absence is a decision rather than an omission.

ADR-40 **re-baselines the migration chain**: one migration replaces every migration
there was, creating `control` and each `data_<env>` in final shape, with no `DROP` and no
`SET SCHEMA` anywhere. Applying it to a database created from an earlier release is not
supported and no path is written, because there is no installation to break: QCMS is
pre-1.0 and green field.

**Every existing database is deleted and recreated by hand** - the development database,
the Docker stack, CI, and any adopter who has applied the published `@roonga/qcms-db`
migrations. Drop it, create it, run the recipe above, then `migrate`. The
`create-qcms-app` scaffold is the supported path onto the new baseline.

This exception to the append-only migration rule (ADR-18) is available **exactly once**,
for exactly that reason. A later re-baseline would be a new Code Owner decision.

### Where each credential is set

- **Compose.** The `migrate` service's `DATABASE_URL` names `qcms_migrate`; the `api`
  service's `DATABASE_URL` is its **control** pool and names `qcms_app_control`, and its
  `QCMS_DATABASE_URL_TEST` and `QCMS_DATABASE_URL_PROD` name `qcms_app_test` and
  `qcms_app_prod`. The passwords are `QCMS_DB_MIGRATE_PASSWORD`,
  `QCMS_DB_APP_CONTROL_PASSWORD`, `QCMS_DB_APP_TEST_PASSWORD` and
  `QCMS_DB_APP_PROD_PASSWORD` in `.env`, and they must be **distinct**:
  `scripts/compose-config.test.ts` asserts that too, because a shared password would let
  a process holding the control credential connect as an environment role. `QCMS_DB_USER`
  and `QCMS_DB_PASSWORD` stay the **bootstrap** superuser: it creates the roles and is
  then held by nothing that serves traffic. That test asserts every resolved username, so
  a future edit cannot quietly point the API back at the migration credential.
- **Enterprise and platform recipes.** One secret per role, which is one per environment
  plus two. The migration task or pre-deploy command gets the `qcms_migrate` URL; every
  API instance gets the `qcms_app_control` URL as `DATABASE_URL` and one
  `QCMS_DATABASE_URL_<ENV>` per environment in `QCMS_ENVIRONMENTS`.
  `docs/deploy-enterprise.md` §4 carries the ordering.
- **Adding an environment later.** `pnpm qcms:environment create <name> --password ...`
  under the migration credential, then a new `QCMS_DATABASE_URL_<NAME>` and a new entry
  in `QCMS_ENVIRONMENTS`, then **restart** every API instance. A running process
  validated its environment set at boot and refuses to serve one it has no credential
  for; it also refuses to start when the configured set and `control.environments`
  disagree, so the two cannot drift apart silently.

### Bootstrap ordering, and why Compose runs this as a service

The roles have to exist and own the schema **before** the migration runs, so Compose
adds a `db-roles` one-shot that runs the recipe and that `migrate` depends on with
`service_completed_successfully`. The chain is
`postgres (healthy) -> db-roles -> migrate -> api`.

It is a service rather than a script in the Postgres image's
`/docker-entrypoint-initdb.d`, and that choice is load-bearing: an init script runs
**only when the data directory is empty**. Every stack that already has data would
never get the roles, and `migrate` would fail to connect with no clue why. This is the
same reasoning `docker-compose.dev-tools.yml` records for its `dev-tools-role`
one-shot. A service that runs on every `up` is idempotent instead, which is what makes
the upgrade path above work at all, and what lets a password change take effect on the
next `up`.

### What deliberately keeps a single credential

Two places, both development-only, and neither one a deployment:

- **The Testcontainers harness** (`packages/db/src/testing/harness.ts`) and every suite
  built on it connect as the container's superuser. Each container is created,
  migrated and destroyed by one process inside one test file, so there is no
  long-lived process on the other side of a role boundary for that boundary to
  protect. The one suite that does need the split creates the roles itself from the
  recipe above, which is what makes it a test of the recipe rather than of a fixture.
- **`pnpm dev:portal` / `pnpm dev:admin`** (`scripts/dev-stack.mjs`) and the
  `docker-compose.dev-tools.yml` toolbox reach the throwaway dev database as its
  superuser. That launcher migrates and serves from one process by design; splitting
  the credential there would add a boot step that protects nothing.

## Upgrading

### Why migration is a separate step

The images do **not** migrate on boot, and the Compose file runs migration as a
one-shot `migrate` service with `restart: "no"`. Two reasons, both operational:

1. **Multi-instance safety.** Migrate-on-boot means every instance races to migrate
   during a rolling deploy. The winner is arbitrary, the losers either block on a
   lock or fail their own boot, and a long migration turns a rolling restart into an
   outage. One explicit step has one runner by construction.
2. **Adopter control.** A schema change is the part of an upgrade an operator wants
   to schedule, rehearse against a restored backup, and be able to stop before it
   starts. Coupling it to process start takes that decision away and hides it inside
   a container's first second.

The cost is one more command in the upgrade, which is the right trade.

### Procedure

```bash
# 1. Read the release notes for migration warnings before anything is stopped.
# 2. Take a backup and confirm it restores (docs/backup-restore.md).
pnpm qcms:drill-restore   # or your own verified restore path

# 3. Pull the new images.
docker compose pull

# 4. Migrate. Nothing else is running the new code yet. Compose runs `db-roles`
#    first (see "Least-privilege database roles"), so the migration connects as
#    qcms_migrate whether or not the roles already existed.
docker compose run --rm migrate

# 5. Restart the services, API first so the BFFs never call an older API.
docker compose up --detach --wait
```

Order matters at step 5: the portal and admin call the API, so the API must be
serving the new contract before they do. `--wait` holds until the healthchecks pass,
so a failure surfaces there rather than as a user-visible error a minute later.

**Rolling back** is a redeploy of the previous image tag, plus a database restore if
the migration was not backward compatible. Migrations are not reversed automatically,
which is the other reason step 2 is not optional. Check the release notes: a
backward-compatible migration lets you roll back images alone.

### Giving existing workspaces their starter groups

An installation that predates the four starter groups of
[`docs/WORKSPACE_ACCESS.md` section 4](WORKSPACE_ACCESS.md#4-starter-groups) has workspaces
with none. One command gives every active workspace the Authors, Publishers, Response
viewers and Response erasers groups, over the environments the site has when it runs:

```bash
DATABASE_URL=postgres://qcms_migrate:...@host/qcms pnpm qcms:starter-groups

# On the composed stack, through the one service holding the migration credential.
docker compose run --rm --no-deps migrate qcms-db-starter-groups
```

It **adds nobody**, so each group is empty until an administrator grants somebody a place
in it on the workspace's Members screen; response access stays a deliberate grant (SEC-3).
It **skips a group whose name, or whose role and environment set, the workspace already
holds**, so running it twice creates nothing twice. A starter group renamed with its roles and
environments unchanged is left as the administrator named it; one renamed and also edited
matches neither rule, so a new empty starter group is created beside it. It is an upgrade step rather than a standing job: a starter
group somebody deleted is created again by a later run, because nothing stores that it was
deleted. An archived workspace is left alone. Each group it creates writes one `group` row in that workspace's audit with actor
`system`. No restart is needed: every grant is read per request.

## Runbooks

### A respondent reports that the form will not submit

**Symptom.** One of two reports, depending on how the respondent was invited:

- They **cannot get past the entry page**: pressing Begin returns them to it under the
  heading "This form is not available". This is the anonymous `/f/{formSlug}` entry path.
- They **already have a session** (which means they arrived by secure link, the only entry
  path that still works for them) and **have JavaScript unavailable or disabled**, and
  pressing Continue on a step lands them back on the same step with no message and their
  typed answers gone.

In both cases the form is published and other respondents are completing it normally, and
**nothing in the portal's logs looks like an error**: the request was refused before it
reached the API, so there is no failed `api.call` and no exception anywhere. There is a
line for it, though, and it is the first thing to look for:

```
grep 'origin.belt.refused' <portal stdout>
```

The respondent is on an old browser in both cases.

**Cause.** The portal's state-changing entry points carry a CSRF belt (SEC-9,
`isSameOriginPost` in `apps/portal/lib/server/route-helpers.ts`): six BFF route handlers
and, since task 073, one Next Server Action, the no-JS Add and Remove of a repeating
group. It admits a request that either declares `Sec-Fetch-Site: same-origin` or `none`,
or carries an `Origin` header matching the portal's own base URL.

**This narrowed on 2026-10-01 and the runbook's own premise moved with it.** The portal
used to send `Referrer-Policy: no-referrer`, under which a form navigation serializes its
`Origin` as the literal string `null`, so a browser sending no Fetch Metadata could prove
neither thing and was always refused. The portal now sends `same-origin` (SEC-9 as
amended, for the Server Action above, whose own framework check refuses a null origin), so
a form navigation from a portal page carries the real origin and **a Fetch-Metadata-less
browser is admitted by the `Origin` leg**. What is still refused is a request carrying
`Origin: null` or no `Origin` at all, because an attacker's page can produce either.

So the symptom below now reaches only browsers that send neither signal: about 0.18% of
global traffic, a figure derived for issue #1024 rather than measured (see "What is left"
below).

**Which requests this actually affects.** Only the endpoints a browser reaches by
submitting an HTML form, and only when that browser sends neither Fetch Metadata nor a
matching `Origin`:

| Endpoint                      | Reached by                                                         | The refusal looks like                                                              |
| ----------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `POST /f/{formSlug}/start`    | the Begin button on the entry page, **with or without JavaScript** | 303 back to `/f/{formSlug}?state=error`, which renders "This form is not available" |
| `POST /l/{token}/start-again` | the Start again button on a reusable link's choice page            | 303 back to the same choice, no message, nothing started                            |
| `POST /s/{sessionId}/step`    | the no-JS whole-step form (Continue / Back / Submit)               | 303 back to the same step, no message, answers not re-populated                     |
| `POST /appearance`            | the no-JS appearance form's Apply button (issue #195)              | 303 to the site root, appearance unchanged, no message                              |
| the `__qop` Server Action     | the no-JS Add and Remove of a repeating group (task 073)           | the same step re-rendered with "We could not make that change", nothing applied     |

The appearance row is the one refusal that moves a respondent off the page they were
reading. A refused request cannot be sent back to the page it named, because a request
that could not prove its origin does not get to choose the redirect, so the browser lands
at the site root with no message and the respondent has to navigate back. It costs no
answer and no session, but it costs their place as well as the colour mode or legibility
face they were reaching for, so a burst of `beltOutcome: "redirect-to-root"` beside
`beltFetchSite: "absent"` is the same old-browser population as the rows above it.

The other three state-changing routes, `POST /s/{sessionId}/answers`,
`POST /s/{sessionId}/roster` and `POST /s/{sessionId}/submit`, are called only by the
hydrated page through `fetch()`. That
is a CORS-mode request, which carries a real `Origin` whatever the referrer policy says,
so those two are unaffected.

**How badly a respondent is stuck depends on which entry path they arrived by**, and the
difference is large enough to establish first:

- **Anonymous entry (`/f/{formSlug}`) is a hard block.** The Begin button is a real form
  POST on **every** path, hydrated or not, so an affected browser cannot start at all. JavaScript
  makes no difference here.
- **Secure-link entry (`/l/{token}`) starts fine.** That route is a **GET** (a silent
  verify-and-redirect that exchanges the token for a session), and the belt covers
  state-changing POSTs only, so it never applies. An affected browser arriving by secure
  link gets a session and, **with JavaScript, completes the whole questionnaire normally**:
  the rest of the hydrated flow is `fetch()`, which is unaffected.

So the only respondent who reaches a step and then cannot get past it is one who arrived by
**secure link with JavaScript unavailable**. That is the second symptom at the top of this
runbook, and it is the only way an affected browser ever reaches a step at all. Since
secure links are the primary distribution path for most deployments, the population fully
locked out is smaller than the raw browser share below suggests: anonymous-entry
respondents are blocked outright, secure-link respondents only if they also have no
JavaScript.

**Which browsers.** `Sec-Fetch-Site` shipped in Chrome 76 (July 2019), Edge 79, Opera 63,
Samsung Internet 12.0, Firefox 90 (13 July 2021) and Safari 16.4 (27 March 2023). The
version numbers are MDN's browser-compat data (only Chrome, Firefox and Safari are stated
there; Edge, Opera, Samsung and the Android engines are mirrored from Chrome). The release
dates are caniuse-db's `version_list`. Anything older sends nothing. Two consequences worth
having in front of you when you take the call:

- **On iOS the browser is irrelevant, the iOS version decides.** Every browser on iOS and
  iPadOS uses the system WebKit, so Chrome, Edge, Firefox and any in-app browser on
  iOS 16.3 all send nothing. The fix there is an iOS update, not a different browser app.
- **Internet Explorer 11 never sends it** and never will.

**The share without Fetch Metadata, before the `Origin` leg.** About **1.6% of global web
traffic** came from browser versions that send no Fetch Metadata, derived rather than measured,
and most of it is now admitted by the `Origin` leg; what is still refused is the 0.18% below. That is computed from caniuse's per-version usage data
(caniuse-db snapshot dated 2026-08-07, measuring **July 2026**) by summing the usage of
every tracked version below the thresholds above. Treat it as a **floor, not a point
estimate**, for three reasons:

- Do not quote the 4.94% that caniuse's own method yields for this feature. That figure is
  `100 - supported`, and it folds in the 3.31 percentage points of traffic caniuse
  attributes to no tracked browser at all (unknown user agents, bots): its version tables
  account for only 96.69% of traffic in the first place. Of the 4.94, only 1.63 points are
  identifiably old browsers.
- caniuse collapses every Android-side browser to a single current version. Chrome for
  Android is 46% of global usage and is assumed entirely up to date, so any real tail of
  old Android WebViews is invisible in the number rather than absent from the world.
- Both caniuse and StatCounter beneath it are pageview-weighted rather than user-weighted,
  and neither is a sample of **your** respondents. A questionnaire's population is set by
  who was invited. Global share is a starting point, not a measurement of your deployment.

A realistic band is 1.6% to 5%. The identified 1.63 points split about **40/60 between
mobile and desktop**, which matters because the two age out at different speeds: 0.61
points are iOS below 16.4 (38%), which Apple's own upgrade curve retires steadily, against
0.98 points of old desktop (60%: Chrome below 76 at 0.60, IE 11 at 0.27, macOS Safari below
16.4 at 0.12), which does not retire on anyone's curve. The remaining 0.04 points are old
Firefox and assorted mobile.

**It is concentrated, and not where you might guess.** Per region, from the same source's
`region-usage-json` tables (month 2026-07, accessed 2026-08-07): China 7.07% (5.40 of it IE
11 alone, an enterprise-desktop effect), Japan 5.28% and Germany 4.35% (old desktop Chrome
in both), Oceania 4.11%, Europe 2.33%, against 2.05% for the United States and 1.87% for
the United Kingdom. The low figures the source reports for India (0.17%) and Africa (0.61%)
should **not** be read as measurements: those regions are overwhelmingly Chrome for
Android, which is exactly the population the source cannot version-split. Russia and Korea
carry an unusually large unattributed share (33% and 15% of their traffic respectively,
against 3.6% worldwide), mostly Yandex and Whale, so their apparent 1.78% and 0.89% rest on
a much smaller measured base than the other rows.

**This is deliberate.** A request carrying `Origin: null`, or no `Origin` at all, is
refused because any attacker's page can produce both: `null` by declaring
`Referrer-Policy: no-referrer` on itself, and an absent origin by being a client that sends
neither signal. Admitting either would admit the forged request alongside the honest one,
so the belt would stop protecting exactly the clients that cannot prove themselves.
Refusing is the safe direction: a respondent who cannot submit can be helped, while a
submission forged under a respondent's session cannot be unmade.

**What changed on 2026-10-01 is which honest requests still land here.** The portal's move
to `Referrer-Policy: same-origin` means a Fetch-Metadata-less browser posting from a portal
page now sends the portal's **real** origin, which an attacker's page cannot forge, so the
belt admits it. The rule above is unchanged and only its population narrowed (ruling R-B1).

**What is left: about 0.18% of global traffic.** Derived for issue #1024 from caniuse-lite
1.0.30001826 usage data and MDN's browser-compat entry for `Origin`. No deployment's
`origin.belt.refused` lines were available, so it is not a measurement of any population.

| Browser versions without Fetch Metadata                     | Share (%)  | `Origin` on a same-origin form POST |
| ----------------------------------------------------------- | ---------- | ----------------------------------- |
| iOS and macOS Safari below 16.4                             | 0.46       | sent, admitted                      |
| Chrome below 76, and Opera and Samsung Internet of that age | 0.04       | sent, admitted                      |
| Firefox 70 to 89                                            | under 0.01 | sent, admitted                      |
| Internet Explorer 11                                        | 0.17       | not sent, refused                   |
| Firefox below 70                                            | 0.01       | not sent on a POST, refused         |
| EdgeHTML (Edge below 79)                                    | under 0.01 | not sent on a POST, refused         |

caniuse's figures move between snapshots: the same method gave 1.6% in July 2026, mostly
because Chrome below 76 was then counted at 0.60. The caveats above about untracked and
pageview-weighted traffic still apply.

**What you can do about it.**

1. **Confirm it is this before anything else.** Ask the respondent for their browser and
   version, and on an iPhone or iPad for their iOS version, then compare against the list
   above. A modern browser hitting the same symptom is a different fault.
2. **Tell the two entry-page failures apart in your logs.** `/f/{slug}?state=error` is also
   where a genuine API failure lands, and the two are distinguishable by which line the
   portal wrote: an API failure writes an `api.call` line carrying a non-2xx `status`, a
   belt refusal writes an `origin.belt.refused` line and never calls the API at all. Read
   the refusal line's fields (below) to tell the old browser from the forged request.
3. **Send them a secure link.** This is the one workaround that needs nothing from the
   respondent, and it works because `/l/{token}` is a GET the belt does not cover. A
   respondent blocked at anonymous entry will start fine from a secure link, and unless
   they also have JavaScript unavailable they will complete the questionnaire normally.
   Issue the link from the admin as you would for any invited respondent
   (`docs/secure-links.md`). It does **not** help a respondent who has no JavaScript: they
   will start, then stop at the first Continue.
4. **Advise an upgrade.** There is no configuration switch: the belt is unconditional and
   QCMS ships no variable that relaxes it. On desktop, any current browser works. On iOS,
   it takes an iOS update, because the browser app makes no difference.
5. **Tell us if it matters for your population.** The trade-off is tracked in issue #504.
   **Part of it has already moved**: since 2026-10-01 the portal sends
   `Referrer-Policy: same-origin`, so a browser that sends no Fetch Metadata but does send
   a real `Origin` from a portal page is now admitted, and the refused set is browsers
   sending neither, mostly Internet Explorer 11. A same-origin form token on the no-JS
   path, which depends on neither header, stays on file as the alternative if a
   deployment's own refusal rate shows the need.

#### What an ingress must not override

**Two things an ingress in front of the portal must leave alone, or the no-JS Add and Remove of a
repeating group stops working** (task 073, SEC-9 as amended 2026-10-01).

1. **The portal's `Referrer-Policy: same-origin`.** The no-JS Add and Remove is a Next Server
   Action, and Next refuses an action request whose `Origin` is the literal `null`, which is what
   a stricter `no-referrer` makes a form navigation send. An ingress that sets the header itself
   overwrites the app's value (an AWS ALB response-header attribute does exactly that), so leave
   that attribute empty. The **admin and the API** keep `no-referrer` and may be overridden to it
   harmlessly.
2. **The real `Host`.** Next compares the action request's `Origin` to `Host` or
   `X-Forwarded-Host`, so an ingress that rewrites the host without passing the real one through
   refuses the same posts. Caddy's `reverse_proxy` preserves it; a hand-rolled proxy may not.

**It fails closed, and that is worth knowing before you go looking for data loss.** A refused
operation re-renders the step with "We could not make that change" and writes nothing: no answer
is lost, no roster row is written, and nothing is silently accepted. What a respondent cannot do
is add or remove an instance, so a form whose group has `min: 1` still completes and one that
needs a second instance does not. The symptom in the logs is an `origin.belt.refused` line with
`beltRoute: "/s/{sessionId}"`, or, when Next refuses before the belt runs, a **`409`** on a POST to
the flow page with no belt line at all. That second shape is also what a **stale action id** looks
like after a deploy, and it is not a misconfiguration. Before next 16.4.0 that shape was a bare
`500`, so a log search over a window that straddles the upgrade wants both.

**What the respondent gets in that case, measured against a production build rather than inferred**
(Code Owner, 2026-10-02, amended 2026-10-10 for next 16.4.0; ADR-43's amendment carries the
measurements, and issue #1035 tracks giving them a page of our own):

- **a `409` with `Content-Type: text/plain`, the body `Server Action unavailable.` and the header
  `x-nextjs-action-not-found: 1`.** No page of the portal renders. A page held across a deploy can
  post an id the new build does not know, and
  Next's action handler refuses it before the flow segment renders. An App Router error boundary
  catches what its own subtree throws while rendering, so it is never reached; an App Router
  `app/500/page.tsx` and a Pages Router `pages/_error.tsx` were both tried against a production
  build and neither is consulted. **The header and the status together are the signal to search on**: Next
  sends `x-nextjs-action-not-found` on an action-id refusal and on nothing the app itself answers,
  which separates this from any other 409 the stack can produce, and the 409 rather than the 400 is
  what makes it skew.
- **a _malformed_ action id gets `400` and `Invalid Server Action request.` instead**, on the same
  path and **carrying the same header**. That one is not deploy skew: a real stale id is well
  formed, so a `400` here means the request was shaped by something other than a browser holding
  one of our pages. Do not read the header on its own as a deploy signal.
- **before next 16.4.0 both of those were a bare `500` with the body `Internal Server Error`**, with
  no distinguishing header at all. The reachability has not changed, only the status, so a runbook
  entry or log filter written against the 500 needs moving rather than reinterpreting.
- **the framework's own wording stays in the server log**, not on the page, so nothing about the
  deployment is disclosed.
- **the recovery is a reload**, and the respondent has to find it themselves: a GET of the step
  still serves it. Every answer they had already pressed Continue on is in the ledger and the
  roster is server state, so neither is at risk.
- **the values they had typed into that step since their last Continue are lost**, because those
  were in the refused request's body and nowhere else. An Add or Remove commits no answer, so
  nothing already saved is affected, but do not tell a respondent on a support call that they lost
  nothing.

So a lone `409` carrying `x-nextjs-action-not-found: 1` on a POST to a flow page, with no belt line
beside it and a deploy in the window, is this and needs no action beyond knowing a respondent may
have retyped a step. On a build older than next 16.4.0, read a lone `500` the same way.

**You can stop this happening on your own deploys, and whether it happens at all is a deployment
choice** (Code Owner, 2026-10-10, issue #1035). The bullets above used to say Next recalculates
action ids between builds, as though it were a law. What Next does is salt every Server Action id
with a key it generates **per build**, cache it under `<distDir>/cache/.rscinfo` for fourteen days
and reuse it for later builds **in the same tree**. Three things follow, and they are what to check
when you see this:

- **Deploying the same image again cannot cause it.** Identical image, identical ids. If you see
  this `409` without having rolled a newly built image, look for a replica running a different
  image rather than for a framework fault.
- **A newly built portal image causes it, unless you pinned the salt.** An image build is never the
  same tree, so it rotates every id. Set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` as a build arg on
  `docker/portal.Dockerfile` and the ids survive your deploys, so a held step's Add keeps working.
  `docs/deploy-ingress.md` has the how and the cost, the operator reference above has the row, and
  it is a secret: `docs/SECURITY_DESIGN.md` section 4 says why pinning puts it nowhere it was not
  already, and why the published `ghcr.io/roonga/qcms-portal` images deliberately carry no shared
  one.
- **If you run the published images, this is scoped to a QCMS version upgrade.** Repeated deploys
  of the same published image keep the ids, so the only window is an upgrade landing while a
  scripting-disabled respondent holds a repeating step. Issue #1035 stays open for giving that case
  a page the portal owns.

Reproducing or re-measuring any of this takes clean production builds, which is what
`scripts/probe-action-id-stability.mjs` does. Do not try it with an in-place rebuild: the cached key
survives, the ids look stable and you will conclude there is no problem.

`docs/deploy-ingress.md` carries the same caution beside the ALB header recipe.

#### The refusal line

Every belt refusal writes exactly one `warn` line to the portal's stdout, and an admitted
request writes none, so a count of these lines is a count of refused requests. One line per
refusal is a property of the belt itself rather than of the route handlers, so an entry
point added later is covered without anyone remembering to instrument it - including a Next
Server Action, which is not a route handler at all and which the portal acquired in task
073 (ruling R-B2).

```json
{
  "level": "warn",
  "time": "...",
  "service": "qcms-portal",
  "beltRoute": "/f/{formSlug}/start",
  "beltFetchSite": "absent",
  "beltOrigin": "null",
  "beltOutcome": "redirect-to-entry",
  "msg": "origin.belt.refused"
}
```

| Field           | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `beltRoute`     | Which entry point refused, as a path template: `/appearance`, `/f/{formSlug}/start`, `/l/{token}/start-again`, `/s/{sessionId}` (the `__qop` Server Action, which runs against the flow page), `/s/{sessionId}/answers`, `/s/{sessionId}/roster`, `/s/{sessionId}/step` or `/s/{sessionId}/submit`                                                                                                                                                          |
| `beltFetchSite` | How `Sec-Fetch-Site` read: `absent`, `same-site`, `cross-site`, or `other` for a token that is not one of the spec's four                                                                                                                                                                                                                                                                                                                                   |
| `beltOrigin`    | How `Origin` read against the portal's own base URL: `absent`, `null`, `mismatch`, or `unverifiable` if `QCMS_PORTAL_BASE_URL` could not be read                                                                                                                                                                                                                                                                                                            |
| `beltOutcome`   | What the respondent got: `redirect-to-entry` (the "This form is not available" page, or a reusable link's Continue or Start again choice), `redirect-to-step` (bounced back to the same step), `redirect-to-root` (dropped at the site root with their appearance unchanged), `rendered-unchanged` (the step re-rendered with a message and nothing applied, which is what a refused Server Action produces) or `forbidden` (a 403 to a hydrated `fetch()`) |

**Reading the two signals together is the point.** They separate the old browser from the
forged request, which is the distinction the absence of a log line could never make:

- `beltFetchSite: "absent"` with `beltOrigin: "absent"` is a **browser that sends no
  Fetch Metadata and no origin either**: the population this whole runbook is about. On
  `/f/{formSlug}/start` or `/s/{sessionId}/step` that is almost certainly a real
  respondent who is now stuck.
- `beltFetchSite: "absent"` with `beltOrigin: "null"` meant the same thing until
  2026-10-01 and now means something else. The portal sends
  `Referrer-Policy: same-origin`, so its own pages send a real origin and classify as
  `match`; a `null` origin now indicates a post from a page that suppressed its own
  referrer or from a **sandboxed** context, which is what an attacker's page looks like.
  Treat a burst of it as the forged-request case below rather than as stuck respondents.
- `beltFetchSite: "cross-site"` or `beltOrigin: "mismatch"` is a request that **named a
  foreign origin**. That is a forged POST or a misconfigured embed, and the belt did
  exactly its job.

**Measuring your own rate.** The derived global figure is about 0.18% (see the estimate
above), but it is a global figure and not a measurement of your respondents. Count
`origin.belt.refused` lines with `beltFetchSite: "absent"` on `/f/{formSlug}/start`
against successful starts over the same window, and you have your deployment's actual
rate. That number is the evidence that would move the trade-off recorded in issue #504.

**What the line deliberately does not carry** (SEC-13). Every field above is a value from
a closed vocabulary chosen by the request, never a value written by it: no session id, no
form slug, no address, no answer, and no header value copied verbatim. `Origin` in
particular is attacker-controlled, so it is classified into the four outcomes in the table
and never recorded. A refusal line is therefore safe to ship to a log aggregator, and it
survives the OTLP export allowlist intact rather than collapsing to `application.event`.

**The admin writes this event too**, with the same name and the same four field names but
a different route vocabulary and a different meaning. If your grep is running over more
than one app's output, read the next runbook before drawing any conclusion from a count:
a refusal on the portal is usually an old browser, and a refusal on the admin usually is
not.

### Admin belt refusals: a stuck sign-in, or something probing the auth routes

**Symptom, in the case anyone reports.** A member of staff cannot sign in, cannot get past
the two-factor screen, or cannot change their password, and the screen shows the one
generic failure sentence with no further detail. Nothing in the admin's logs looks like an
error: the request was refused before it reached the API, so there is no failed
`auth.api.call` and no exception.

**The case nobody reports, which is why this runbook exists.** A cross-origin caller
posting at the admin's authentication routes is refused by the same belt and says nothing
to anyone. It is the same mechanism as the portal's and a different problem: the portal's
line makes an accepted loss countable, this one is the only trace an attempt against
sign-in, the two-factor challenge or the password change leaves anywhere.

Either way the first thing to look for is the same:

```
grep 'origin.belt.refused' <admin stdout>
```

**Cause.** All eight of the admin's state-changing BFF routes carry a CSRF belt (SEC-9,
`isSameOriginPost` in `apps/admin/lib/server/route-helpers.ts`). It admits a request that
either declares `Sec-Fetch-Site: same-origin` or `none`, or carries an `Origin` header
matching `QCMS_ADMIN_BASE_URL`. A request that can do neither is refused. As on the portal
this is unconditional and there is no variable that relaxes it.

**The refusal line.** Every belt refusal writes exactly one `warn` line to the admin's
stdout, and an admitted request writes none, so a count of these lines is a count of
refused requests. One line per refusal is a property of the belt itself rather than of the
eight route handlers, so a route added later is covered without anyone remembering to
instrument it.

```json
{
  "level": "warn",
  "time": "...",
  "service": "qcms-admin",
  "beltRoute": "/two-factor/challenge/verify",
  "beltFetchSite": "cross-site",
  "beltOrigin": "mismatch",
  "beltOutcome": "redirect-with-failure",
  "msg": "origin.belt.refused"
}
```

| Field           | What it holds                                                                                                                                                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `beltRoute`     | Which route refused, as a path template: `/sign-in/submit`, `/sign-out`, `/two-factor/challenge/verify`, `/two-factor/enroll/verify`, `/two-factor/recovery/verify`, `/two-factor/recovery-codes/confirm`, `/settings/password` or `/settings/recovery-codes`                                                                |
| `beltFetchSite` | How `Sec-Fetch-Site` read: `absent`, `same-site`, `cross-site`, or `other` for a token that is not one of the spec's four                                                                                                                                                                                                    |
| `beltOrigin`    | How `Origin` read against the admin's own base URL: `absent`, `null`, `mismatch`, or `unverifiable` if `QCMS_ADMIN_BASE_URL` could not be read                                                                                                                                                                               |
| `beltOutcome`   | `redirect-with-failure` (bounced back to the screen they were on, which renders its one generic sentence) or `redirect-without-message` (moved elsewhere with nothing said: a refused sign-out lands on the sign-in screen **while the session is still live**, and a refused recovery-code confirmation lands in the shell) |

#### Telling an admin refusal from a portal one

Both apps emit `origin.belt.refused` with the same four field names, so a grep across
aggregated logs returns them mixed together. Three ways to separate them, in the order you
should reach for them:

1. **The stdout line carries `service`.** `"service":"qcms-admin"` or
   `"service":"qcms-portal"`. This is the direct answer whenever you are reading raw
   lines, including `docker compose logs admin`, which separates them anyway.
2. **An exported record carries the resource, not the field.** `service` is a logger
   binding rather than an allowlisted attribute, so it is deleted on the way out under
   SEC-13. In an OTLP backend the app is the record's resource `service.name`, which is
   `OTEL_SERVICE_NAME` if you set it and otherwise `qcms-admin` or `qcms-portal`. Filtering
   an exported stream on a `service` **attribute** returns nothing at all, which reads
   exactly like "no refusals".
3. **`beltRoute` is disjoint between the two.** The portal's templates all begin `/f/` or
   `/s/`; the admin's are the eight auth and settings paths in the table above. This is the
   fallback when you have the line but not its provenance.

#### Reading an admin refusal

The fields read the same as the portal's. What is different is the base rate underneath
them, and that changes the conclusion rather than shading it:

- **On the portal there is an accepted population.** About 0.18% of browsers send neither
  Fetch Metadata nor a matching `Origin`, that cost was accepted deliberately (issue #504),
  and on the portal `beltFetchSite: "absent"` with `beltOrigin: "absent"` is very likely one
  of them. `beltOrigin: "null"` there now
  points at a sandboxed or `no-referrer` page rather than an old browser (issue #1024).
  **None of that applies to the admin**, which keeps `Referrer-Policy: no-referrer`, so its
  own form posts still arrive with `Origin: null` and that pair is the ordinary shape here.
- **On the admin there is no accepted population.** The admin is not a public surface: it
  is reached by a known, small set of staff. The same old-browser shape can occur here, but
  it is one identifiable person you can call rather than a rate you have to live with, and
  it is a one-off rather than a stream.

So:

- `beltFetchSite: "cross-site"` or `beltOrigin: "mismatch"` on **any** admin route is a
  request that named a foreign origin. Nothing legitimate produces that. One is a
  misconfigured embed or a stray bookmarklet; a **burst** is something probing you.
- A burst on `/sign-in/submit`, `/two-factor/challenge/verify` or
  `/two-factor/recovery/verify` in particular is an attempt against authentication, and it
  is the shape to act on. Read it beside the sign-in throttle (see "Checking that sign-in
  throttling is running" above), which counts attempts that got **past** the belt: the two
  together are the credential-attack picture, and neither half sees the other's requests.
- `beltFetchSite: "absent"` with `beltOrigin: "null"` or `"absent"` on
  `/sign-in/submit` is the old-browser shape. Ask that person their browser and version
  against the list in the previous runbook; the remedy is the same and there is no
  workaround equivalent to the portal's secure link.
- `beltOutcome: "redirect-without-message"` deserves a second look for what it is: nobody
  will ever report one, because nothing was said. A refused sign-out in particular leaves
  the session alive, so a staff member may believe they signed out on a shared machine when
  they did not.

**What you can do about it.** There is no configuration switch, by design: the belt is
unconditional and QCMS ships no variable that relaxes it. What the line supports is
detection and evidence. Count refusals per `beltRoute` over a window, keep the counts you
already have from before an incident, and if the source is reachable from your edge, block
it there. A refusal costs the caller nothing, so the belt will keep refusing for as long as
they keep asking; the line is what lets you know they are.

**What the line deliberately does not carry** (SEC-13). Every field above is a value from a
closed vocabulary chosen by the request, never a value written by it: no session token, no
email address, no TOTP code, no recovery code, no address, and no header value copied
verbatim. `Origin` in particular is attacker-controlled, so it is classified and never
recorded. That is what makes the line safe to ship to a log aggregator even though the
requests it describes are the ones carrying credentials, and it survives the OTLP export
allowlist intact rather than collapsing to `application.event`.

### Webhook dead-letters

Domain events (`response.submitted`, `form.released`) are written to the `outbox`
table in the same transaction as the state change they describe, then delivered by
the background deliverer with exponential backoff. Delivery is at-least-once, never
best-effort. After retries are exhausted a row is **dead-lettered**: `dead_lettered_at`
is set, `last_error` holds the reason, and the deliverer's claim query skips it
permanently (its partial index is `where dead_lettered_at is null`).

Dead-lettering is therefore a stable state that waits for a human, not a data loss
event. The payload is still there.

**Triage.**

1. List them: `GET /outbox/dead-letters` on the admin API returns dead-lettered
   deliveries with their attempt history. A form's recent delivery detail is at
   `GET /forms/{id}/deliveries`.
2. Read `last_error` and `attempts`. The common causes are a receiver that was down
   for longer than the backoff window, a receiver rejecting the HMAC signature
   (a rotated shared secret on their side), and a URL that has moved.
3. Fix the receiver first. Redelivery to a still-broken endpoint just dead-letters
   again, more slowly.
4. Redeliver: `POST /forms/{formId}/deliveries/{deliveryId}/redeliver` resets the row
   for immediate delivery. The form is required and enforced by the query (#305), and
   each dead-letter row carries its own `formId` for exactly this call, because the
   worklist spans forms.

**Which process delivers.** The deliverer runs only where the `internal` mount flag
is set. In the solo topology that is the single API process (`QCMS_MOUNT=all`). In
the segmented topology it is the internal instance only, and **running two copies of
the internal mount means two deliverers**: they claim with `FOR UPDATE SKIP LOCKED`
so they will not double-send a single row, but see `docs/deploy-enterprise.md` before
scaling that instance. If nothing is being delivered at all, check that some process
actually mounts `internal` before looking at the table.

### Erasure

Erasure is whole-session and is the **only** DELETE door in the system (ADR-17 as
amended). Answers are append-only everywhere else, so there is no partial-erasure
path to reach for and no UPDATE to fall back on.

1. Erase: `POST /forms/{formId}/responses/{sessionId}/erase` on the admin API, with a
   reason. The form is required and is enforced by the query, so naming the wrong one
   is refused exactly as an unknown session is (issue #305). It is
   **idempotent** and returns the tombstone, so a retry after a timeout is safe and
   does not need a "did it work" check first.
2. The tombstone is the compliance evidence, and it is what remains: `GET /erasures`
   lists them. A tombstone records that a session was erased, by whom and why, and
   never the content that was erased.
3. Confirm with `GET /erasures` rather than by looking for an absence.

Retention-driven expiry is separate and automatic: the retention sweep runs in the
process that mounts `internal`, on `QCMS_RETENTION_SWEEP_INTERVAL_MS`, and logs an
`expiredCount` each pass. A sweep that reports nothing over a long window when data
should be expiring is a sign the internal mount is not running anywhere.

**One sweep, every environment** (ADR-40, Q2). It starts **once per process** and iterates
the live environment set, so the scheduler-singleton rule of
[`docs/deploy-enterprise.md`](deploy-enterprise.md) section 5 holds unchanged rather than
multiplying: there is still exactly one process carrying `internal`, and it now does N
passes per tick instead of one. Every line it logs carries the `environment` it is about,
which is what makes "which environment is not being swept" a question a log can answer.

**Two of its three windows are per environment** (Q11, ADR-24's amendment). The sweep reads
`delivery_snippet_ttl_ms` and `outbox_payload_ttl_ms` off each environment's
`control.environments` row and falls back to the installation-wide typed value where a
column is `NULL`, which is what every row is created with. The **session TTL is not** in
that set: it stays installation-wide with the rate limits and the anti-abuse thresholds,
for the reason in
[Rate limits are per-process, so replicas multiply them](#rate-limits-are-per-process-so-replicas-multiply-them).

Set them when you create the environment:

```
DATABASE_URL=postgres://qcms_migrate:...@host:5432/qcms \
  pnpm qcms:environment create dev --password "$DEV_APP_PASSWORD" \
    --delivery-snippet-ttl-ms 0 --outbox-payload-ttl-ms 86400000
```

Change them on an environment that already exists with `update`, under the same migration
credential (Code Owner, 2026-12-19, issue #1095):

```
DATABASE_URL=postgres://qcms_migrate:...@host:5432/qcms \
  pnpm qcms:environment update dev --outbox-payload-ttl-ms 3600000
```

- It takes the three settings flags `create` takes, parsed the same way, and no `--password`. The challenge provider must be one the respondent path recognises, `none` or `turnstile`; an unknown name is refused (Code Owner, 2026-12-20).
- `--reset <setting>[,<setting>...]` puts `challenge-provider`, `delivery-snippet-ttl-ms` or `outbox-payload-ttl-ms` back to the installation-wide value (`NULL`). It needs at least one settings flag or `--reset`, and refuses a setting that is both set and reset.
- Each value it changes writes one SEC-15 `setting` row to every active workspace's access audit (none to an archived one), with the environment, actor `system` and the detail `setting=environment.<setting> value=<new value>`, where `default` is the installation-wide value. An unchanged value writes no row.
- There is no admin route for it. No restart is needed: the sweep and the challenge check read the row when they use it.

**An erasure acts in one environment only** (ADR-17's Note, Q7), and the response screen
offers to repeat it where the same subject identifier has sessions elsewhere. Each
repetition is its own confirmed act in its own environment, so completing a data subject's
request across three environments is three acts and leaves three tombstones.
[`docs/erasure.md`](erasure.md) carries the whole of it.

The same pass also ages out webhook delivery **response snippets** and logs a
`redactedCount` when it removes any (a count only - logging one would defeat the
point of removing it). That column is the consumer's response body verbatim and can
carry a respondent's answers echoed back in a validation error, so it is the one part
of the attempt record with a lifetime: `QCMS_DELIVERY_SNIPPET_TTL_MS`, default 7 days.
`docs/erasure.md` has the rationale and the erasure-time behaviour.

The same pass also drops the **answers** an outbox event carries, logging its own
`redactedCount` (again a count only). `outbox.payload` for a `response.submitted`
event is a second full copy of the respondent's locked answers, kept so a delivery
can be re-sent, so it is kept exactly as long as re-sending is possible: once the
event and every delivery of it have settled for `QCMS_OUTBOX_PAYLOAD_TTL_MS`
(default 30 days), the answers go and the envelope stays. A delivery whose payload
has aged out can no longer be redelivered, and the endpoint answers `409
DELIVERY_NOT_REDELIVERABLE` if an operator tries. Set it to `0` to drop the answers
as soon as the fan-out settles, at the cost of ever redelivering.

### Secure-link key rotation

`QCMS_LINK_KEYS` is a **list**, and the list is the rotation mechanism: the first
entry signs every new link, and every entry verifies. `QCMS_SESSION_KEYS` works the
same way for session tokens. That is what makes rotation a zero-downtime change
rather than a mass invalidation.

To rotate without breaking links already in the wild:

1. **Prepend** the new key. The list becomes `new,current`. New links are signed with
   the new key; links signed with the old one still verify.
2. Restart the API instances so they pick up the new list. Both keys are live.
3. Wait out the longest link lifetime you have issued. Until that point, dropping the
   old key invalidates links respondents still hold.
4. **Remove** the trailing old key and restart again. The list becomes `new`.

Never reorder in place or replace the list in one step: replacing `current` with
`new` in a single edit invalidates every outstanding secure link at once, and the
symptom is respondents getting a rejection on a link that worked minutes earlier.

Key material is validated at boot for minimum length and the process refuses to start
on a short or empty key rather than starting with weak signing. The values are never
logged and never echoed in an error (SEC-8): a boot failure names the variable.

### Admin auth secret rotation

`QCMS_ADMIN_AUTH_SECRET` is not a list, and it is one of the two keys that protect data
at rest (the other is `QCMS_APP_KEY`, below): both stored second factors, the TOTP
secret and the recovery codes, are encrypted under it. So editing that variable in place is not a rotation - it makes
every enrolled authenticator unreadable, permanently, with no screen to re-enrol from.
**Never change it in place.**

Rotate through `QCMS_ADMIN_AUTH_SECRETS` instead. It is a list of
`<version>:<secret>` entries, newest first: the first entry encrypts everything
written from now on, and every entry can still read what it wrote. Stored material
carries the version that wrote it, and moves forward as it is used.

1. Generate a new secret (`openssl rand -base64 32`) and set
   `QCMS_ADMIN_AUTH_SECRETS=2:<new>,1:<current>`. Leave `QCMS_ADMIN_AUTH_SECRET` set
   to `<current>`: it stays the fallback for material written before this list existed.
2. Restart the API. **Every administrator is signed out** - the session cookie is
   signed with the current version - and they sign in again as normal, second factor
   included. That is the whole visible impact.
3. Recovery codes migrate on their own: each redemption re-encodes the remaining set
   under the current version. TOTP secrets do **not** - they are written once at
   enrolment and only read afterwards.
4. Because of step 3, **keep the old version in the list**. A TOTP secret written
   under version 1 stays readable only while version 1 is listed, and the admin surface
   exposes no way to re-enrol an account that already has a live factor
   (`two-factor/disable` is deliberately unmounted). So the default answer is still
   "add versions, do not remove them". What has changed is that dropping a trailing
   entry is now _possible_ rather than impossible (issue #432): `qcms:reset-2fa` clears
   an account's factor, so an administrator still holding a version-1 enrolment can be
   reset and re-enrol under the current version, after which that entry reads nothing.
   That is a deliberate operation with a cost - every such administrator re-enrols, and
   each reset is a break-glass with an audit row - so it is a planned key retirement,
   not a tidy-up. Confirm no `two_factor` row predates the version you intend to drop
   before you drop it.

A fourth limit is not conditional on rotating at all: **the deploy that introduced this
list is a one-way door.** From that release onward every piece of stored two-factor
material is written in the versioned `$ba$<version>$<hex>` envelope, whether or not
`QCMS_ADMIN_AUTH_SECRETS` is ever set, because the default is a version-1 list rather
than no list. A build from before the change knows nothing about that envelope: it hands
the whole string to a raw hex decode (`rawDecrypt` -> `hexToBytes`), which throws rather
than returning wrong plaintext. So rolling the API image back past this change leaves
every account enrolled since the deploy unverifiable on both factors, while accounts
enrolled before it keep working through the same code path they always used. Roll
forward from a fault here rather than back, and if a rollback has to stay available,
take the database snapshot before the upgrade and treat restoring it as part of the
rollback.

Numbering: versions are integers, unique, and are **not** positional - they identify
the key inside the stored ciphertext, so never renumber an existing key. Add a higher
number at the head of the list and leave the older ones alone.

If the secret is lost outright, both stored factors are gone with it: nothing can decrypt
a TOTP secret or a recovery code without the key that wrote them. The break-glass is
"Recovering an administrator locked out of two-factor" below, which clears the unreadable
enrolment rather than recovering it. That is a recovery of _access_, not of the material,
so it still costs every enrolled administrator a fresh enrolment: treat this secret with
the same care as the database it protects, and back the two up together.

### Recovering an administrator locked out of two-factor

Two ways in, and neither has a screen: an authenticator that is gone, and a
`QCMS_ADMIN_AUTH_SECRET` that changed or was lost, which leaves an enrolment nothing can
verify because the stored secret and the recovery codes are ciphertext under that key.
`qcms:reset-2fa` clears that account's second factor and recovery codes so it can sign in
on its password and enrol again (issue #432, `docs/SECURITY_DESIGN.md` §2.1).

On the Compose stack, run it on the **`migrate`** service:

```sh
# Report only. Writes nothing, so a mistyped address costs a line of output.
docker compose run --rm migrate node dist/reset-2fa.js --email locked.out@example.com

# Apply.
docker compose run --rm migrate node dist/reset-2fa.js --email locked.out@example.com --yes
```

`migrate` rather than `api`, and that is the control rather than a detail. That service is
the one place in `docker-compose.yml` holding the migration credential, and the command
**refuses every application role**, which is what `api` connects as (SEC-10). It tests ownership of the
schema rather than the role's name, so it holds if you have renamed the roles. Nothing else
guards it: whoever holds the credential that owns your schema can clear any administrator's
second factor, which is the same person who can already `DROP TABLE`.

Four things to expect:

- **Nothing happens without `--yes`.** A bare run resolves the account and reports what it
  would clear.
- **An address matching zero or more than one account is refused**, not guessed at. The
  match ignores case, and Postgres compares `user.email` case-sensitively, so two accounts
  can share one address as you read it.
- **Every applied run appends a `two_factor_resets` row** naming the account, the time and
  the database role, and logs one `admin two-factor reset` event. The row is written even
  when there was nothing to clear, so a mistargeted run is visible. Read it back with
  `select email, performed_at, database_role, cleared_factors from two_factor_resets order
by performed_at desc;`.
- **Existing sessions are not revoked.** Any session that exists passed the second factor
  when it was issued. If you are resetting because you suspect a compromise rather than a
  lockout, change the password too: better-auth invalidates sessions on that.

It reads only `DATABASE_URL` - deliberately not `QCMS_ADMIN_AUTH_SECRET`, because a lost
auth secret is one of the two cases it exists for, and requiring that variable would gate
the recovery on the thing that broke.

### App encryption key: there is no in-place rotation

`QCMS_APP_KEY` is neither a list like `QCMS_LINK_KEYS` nor a versioned set like
`QCMS_ADMIN_AUTH_SECRETS`. It is a single scalar, there is no re-encrypt job, and the
stored envelope carries a scheme version (`v1.`) but no key id, so nothing in the
database records which key encrypted a given row. **Set it once and back it up with the
database** (`docs/backup-restore.md`). There is no procedure below for rotating it on a
schedule, because none exists.

What it protects is one column, `webhooks.secret_encrypted`, holding the per-webhook
HMAC signing secret. So changing the value makes every stored webhook secret
undecryptable at once. The failure is visible rather than silent: the delivery
scheduler records `secret_decrypt_failed`, and those deliveries dead-letter where the
Webhooks page lists them.

**What separates this from the admin auth secret above is that it is recoverable
without the old key.** The webhook secret is server-generated and can be replaced
without ever reading the old one. So if the key has already changed, or has to change
because it was exposed, the way back is:

1. Roll the new `QCMS_APP_KEY` out to every service that carries it
   (`docs/deploy-enterprise.md` lists them) and restart. Deliveries dead-letter from
   here until each endpoint has been through step 2.
2. For each form, open its **Webhooks** page in the admin and press **Rotate secret**
   on every endpoint listed. That mints a fresh secret under the current key without
   reading the old ciphertext. Include endpoints showing as inactive: the button is
   offered for those too, and reactivating one later would otherwise bring back an
   undecryptable secret.
3. Hand each consumer its new secret, out of band, and wait for them to deploy it.
   This is the step that costs real time, and it is the reason to treat the key as
   set-once rather than as something to rotate on a schedule.
4. Redeliver the dead-lettered deliveries once the consumers are verifying again. That
   is **not** on the per-form page from step 2: the dead-letter queue is
   deployment-wide, so it lives on Operations' **Delivery failures** screen.

The cost of a key change is therefore re-coordinating a shared secret with every
webhook consumer, plus the deliveries that dead-lettered in between, which are
redeliverable. **It is not data loss**, and a restore that comes up on a different key
is not an unrecoverable restore. Making this an accepted-list key, so that a re-encrypt
pass could run online and skip the dead-letter window entirely, is Phase 4 work
(issue #466).

## Backups

Policy, schedule guidance, the restore procedure and the automated restore drill are
in `docs/backup-restore.md`. The one line that belongs here: a backup nobody has
restored is not a backup, which is why the drill is a script (`pnpm qcms:drill-restore`)
and runs in CI rather than living in a document as an instruction.

Two steps of that procedure are database-role work and belong to this document's model, so
they are named here as well as there: the restore runs **as `qcms_migrate`**, because
`pg_dump --no-owner` gives every restored object to whoever runs the restore and the
schemas have to come back owned by the role SEC-10 says owns them; and it is followed by
`qcms-db-environment regrant`, because `--no-privileges` means the dump carries no grant
at all. See "Re-applying the grants" above.
