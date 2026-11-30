# 133 - Respondent text, phase 3: workspace text sets and deployment defaults

**Status:** ruled 2026-12-01; design canvas gate (decision 27) before dispatch. The Code Owner accepted section 10 of `plan/respondent-facing-content.md` as recommended and made the work higher priority, ahead of the remaining engine batch work.
**Stage:** 9 (Phase 4) · **Apps/packages:** `@roonga/qcms-core`, `@roonga/qcms-db`, `apps/api`, `apps/portal`, `apps/admin`, `apps/site`, `create-qcms-app` (templates) · **Depends on:** 132
**References:** `plan/respondent-facing-content.md` sections 3.4, 3.8, 6.3 to 6.5 · ADR-05 · ADR-24 · ADR-27 · ADR-30 (Q4, held by value) · ADR-41 · SEC-3 · SEC-15 · SEC-17

## Context

After phase 2 a form can override its own text, and a deployment can change the rest only by editing source. This task adds the two shared layers: a workspace's text sets, copied into a draft by value, and deployment defaults a Site administrator edits, which is the only layer the deployment-only strings have.

## Deliverables

- **Decision records, in this PR:** the ADR-27 Note (the layers, final), the SEC-3 matrix rows, the audit acts, `docs/WORKSPACE_ACCESS.md` where a cell is added.
- **Workspace text sets:**
  - A `workspace_text_sets` table: a name unique in the workspace and a registry-checked map of form-layer keys.
  - Routes to list, create, change and delete, under the cells workspace themes use.
  - "Apply a text set" on the Respondent text tab copies entries into the draft. Nothing references the set afterwards.
  - An Access tab settings row per act, naming the set and never its text.
- **Deployment defaults:**
  - A site-level store of registry-checked text for every key, form-layer and deployment-layer.
  - A Site configuration section to edit it; a Site audit row per change.
  - A portal read of the defaults, cached briefly, used by every page; a failed read or a failing key falls to `QCMS_PORTAL_BRAND_NAME` and the catalogue, so the portal never depends on it to render.
  - Order for one string: form version, deployment default, `QCMS_PORTAL_BRAND_NAME` for the header title, catalogue.
- **Import and export:** a text set or the deployment defaults as one JSON file of key to `LocalizedText`; import parsed by the registry and refused whole on any failing key, with the key named.
- **Assistant:** action kinds for saving and deleting a text set and for changing deployment defaults, each a Confirm card on its own screen listing every changed key and its text in full; offered only where the caller holds the cell.
- **Docs:** the docs site pages for workspace Settings and Site configuration, `docs/operations.md`, `docs/agent-authoring.md`. Glossary: **Text set**. Templates synced. Changesets.

## Exit criteria

Spec criteria owned: none.

- Applying a text set changes the draft only; changing or deleting the set afterwards changes no draft and no version.
- A deployment default shows on every page that has no form override, including pages with no form.
- With the defaults store unreachable the portal renders the catalogue text.
- Each change writes one audit row with no text in it.
- No write runs from the assistant without a Confirm on a card bound to a signed proposal token.

## Required tests

- Vitest, API: the routes and their refusals; the audit rows; import refusals; the action kinds' key-set, parity and grant-filter tests.
- Vitest, portal: the layer order; the cache; the failed-read fallback.
- Playwright, admin: create a set, apply it, change it and see the draft unchanged; edit a deployment default; export and import; the assistant's cards.
- Playwright, portal: a deployment default on a link error page and on a form without overrides.
- Gate M: every new route in `matrix-coverage.e2e.ts` and `01-authorization-matrix.e2e.ts`.

## UI checks

As 131, plus workspace Settings and Site configuration at the admin breakpoints.

## Files and areas

`packages/db/src/schema/control/`, `packages/db/migrations/`, `apps/api/src/features/{workspaces,site-admins,membership,agent}/`, `apps/api/e2e/security/`, `apps/portal/lib/`, `apps/admin/app/(shell)/`, `apps/admin/lib/i18n/en.ts`, `docs/`.

## Migration

One appended migration: the text set table and the site-level store.

## Gates

V, D, B, E, M.

## Review

Fable first round (security-sensitive: new routes, new action kinds); Sonnet delta.

## Human gates

- **Design gate (decision 27):** the two settings screens on the design canvas before dispatch.
- **Walkthrough** on the PR head.

## Out of scope

- A live workspace layer (decision 6 rejects it).
- A second locale.
- Environment variables or mounted files for text.
