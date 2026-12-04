# QCMS project instructions

QCMS is an MIT-licensed TypeScript engine for questionnaires, surveys, and registration flows with conditional logic.

## Authoritative documents

- `docs/PROJECT_GOAL.md`: vision and launch scope
- `docs/adr/`: the decision record (ADRs), split by surface
- `docs/PORTS.md`: port allocation and seat usage
- `docs/ARCHITECTURE.md`: system and repository design
- `docs/DOMAIN_SCHEMA.md`: domain model, rule semantics, and invariants
- `docs/SECURITY_DESIGN.md`: security controls and traceability
- `docs/IMPLEMENTATION_PLAN.md`: delivery stages and exit criteria
- `docs/AGENTIC_DEVELOPMENT.md`: agent workflow
- `CONTRIBUTING.md`: coding, testing, git, PR, and merge rules
- `docs/COMPONENT_GUIDELINES.md`: rules for input controls
- `docs/features/`: numbered work orders and the progress ledger

Read the relevant documents before changing code. Trust the live repository over memory. If current requirements conflict, flag the conflict and update the affected documents when the Code Owner decides it.

## Fixed stack

Node LTS, pnpm, Turborepo, Zod, Hono, Next.js, Postgres, Drizzle, better-auth, `a2-react-aria`, Vitest, Playwright, and Docker. Do not introduce a competing framework or component library without an ADR.

## Core rules

- **R1:** Published versions are immutable. A new session resolves the newest published version by default or an exact published version when its public or secure link pins one. The session stays pinned to that starting version. See ADR-45 for the one external input.
- **R2:** BFF handlers manage sessions, credentials, and proxying only. Business logic belongs elsewhere.
- **R3:** `@roonga/qcms-core` never imports the database. Answers are append-only. Erasure and retention purge are the only whole-session delete paths.
- **R4:** API handlers remain Fetch API pure. Use WebCrypto, not Node-only APIs.
- **R5:** Put multi-field or multi-row invariants in core functions. Otherwise use plain transaction scripts. Do not add repository interfaces, a mediator, or NestJS.
- **R6:** `questionId` and `optionId` are stable and never reused with a different meaning.
- **R7:** Respect the launch cut-line. Defer impact analysis, `/api/v1`, a second locale, multi-tenancy, version-targeted links, and a visual rule builder to Phase 4.
- **R8:** Use the allocation in `docs/PORTS.md`. Never invent a port.

## Architecture constraints

- Rule evaluation is one forward pass, never a fixpoint. The portal serves stored compiled A2UI.
- The golden corpus is append-only. Multi-choice comparison uses set equality; containment uses `contains` or `containsAny`.
- TLS and ingress are operator infrastructure. The API container is not published.
- Both frontends use the `a2-react-aria` stack. A2UI is for compiled form steps; admin screens use ordinary React.
- Feature flags use the typed environment registry. Form settings are not feature flags.
- The admin agent is governed by `docs/agent-principle.md` (ADR-25 as amended, SEC-17). The kernel validates, and no LLM enters the serving path or respondent data path.
- No CORS headers. Never log answer values or expose secrets.
- User-facing strings are localized. The portal uses an explicit Continue, Back, and Submit cursor.
- User-facing text uses the terms in `apps/site/src/content/docs/concepts/glossary.mdx`: admin and portal strings, assistant prompts and recipes, the docs site, and error messages. A new term, or a change to what an existing one means, updates the glossary in the same PR.
- Retraction is a tombstone append. The API is the sole domain-data client; both frontends proxy through BFF handlers.
- Observability follows the OTel baseline and security redaction allowlist.

## Code comments

Applies to every comment an agent writes or touches.

- The default is no comment. Write one only when a reader needs something the code itself cannot say: a non-obvious why, a safety or security constraint, or a workaround for an external bug.
- License headers and lint-disable or `as` justifications stay.
- JSDoc on exported package APIs stays, concise: one short line, a few at most, saying what the name and types do not. No examples or history unless essential.
- Never restate what the code does.
- Keep dependency versions in manifests, lockfiles and live documentation, not explanatory code comments. Preserve machine-read annotations, including the same-line version on SHA-pinned third-party GitHub Actions required by `CONTRIBUTING.md`.
- No history: no ticket narratives, no "was X, now Y", no dates, no record of who ruled what, and no issue or PR numbers unless one is the only pointer to a non-obvious constraint.
- `pnpm check:comments` enforces the limits: a comment over 3 lines, export JSDoc over 4 lines (tag lines excluded), and history markers fail.
  Authored JS/TS/CSS/JSON source and configuration, including the whole admin tree, is checked.
  Vendored and generated sources retain their source of truth; `check-comments: allow <reason>` marks a justified exception.

## Written text

Applies to PR descriptions, PR and issue comments, review verdicts, issues and commit bodies.

- Concise, in short bullet points. No narrative, no restating the diff, no history.
- A PR body is `## Summary` (a few bullets, plus any `Fixes #NN` line) and `## Test plan` (the gates run, one line each). Add nothing else unless the change needs a ruling or a risk called out.
- A review comment is the bullet findings followed by one `AGENT-REVIEW` verdict line: `APPROVE @<full-head-sha>`, `CHANGES-REQUESTED @<full-head-sha>`, or `STALE @<given-sha>` when the PR moved under the reviewer.

## UI changes

**No UI PR is opened until the change has been tested in a browser.** Applies to every diff touching `apps/admin`, `apps/portal` or `@roonga/qcms-ui`. Green CI and reviews do not replace it.

- Develop against the local dev servers, not the Docker stack: `QCMS_PORT_SEAT=<1-9> pnpm dev:admin` or `QCMS_PORT_SEAT=<1-9> pnpm dev:portal` (`docs/DEVELOPER_GUIDE.md`), so changes hot-reload and you fix them as you go.
- The executor walks every changed screen by hand in a browser at 375, 639, 641, 1023, 1025 and 1280 px wide and saves a screenshot of each. Passing tests are not a walkthrough.
- The executor then stops and reports `ready for walkthrough`, or `ready for walkthrough: no screen changed` when the diff changes no screen.
- The conductor walks the same screens in a browser, or confirms from the diff that no screen changed. The executor opens the PR only after the conductor says the walkthrough passed.
- Record it as lines in the PR body's `## Test plan`: what was checked, against which design, and at which widths. No extra section.
- An admin change follows the design concepts, C1 to C13 in `plan/admin-design-contracts.md`; section 7 holds the navigation concepts and the rail rows of each area.
- Where a planned design exists, check the result against it: the screen's POC (`plan/admin-shell-poc/`), the design system artifact's cards, and the task's canvas. C1 sets the order where they disagree: the glossary for words, the plan or spec doc for behaviour, then the card; canvases and POCs are drawings. State any deviation in the PR body.
- Add or update Playwright e2e tests that exercise the feature end to end, not only its parts.
- Meet the responsive rules: `plan/admin-design-contracts.md` section 1 and C11 (`--bp-compact` 640px, `--bp-sidebar` 1024px) and `plan/admin-mobile-stance.md` for the admin, `docs/portal-constraints.md` for the portal. The six walkthrough widths are a phone, either side of each breakpoint, and desktop.

## Work protocol

1. Read this file, the work order, and its references. Check the ledger, open work, and `git log`.
2. Stay within deliverables and exit criteria. Ask the Code Owner when a real decision is required.
3. Ship tests and named documentation with the code.
4. Leave the repository green or park incomplete work on its branch with `HANDOFF.md`.
5. Use one branch per task or issue and follow `CONTRIBUTING.md` for commits, changesets, PRs, and gates. Small same-area issues may share one PR, each closed by its own `Fixes #NN` line; small untracked chores are batched into one PR. Never force-push; to take `main`, merge it in and push plainly.
6. A pushed branch is the claim. Change a task ledger row only in its completing PR.
7. The executor opens the PR. An independent reviewer subagent reviews the exact PR head. The root conductor records the head-bound `AGENT-REVIEW` verdict and merges through the merge queue (`gh pr merge <n>`).

Accessibility is part of implementation. Prefer simple defaults, preserve established seams, and record substantive architectural changes as ADRs.

The Code Owner is a solo full-stack developer with deep ASP.NET experience and less familiarity with TypeScript backend patterns. Briefly map unfamiliar patterns to .NET concepts when useful.
