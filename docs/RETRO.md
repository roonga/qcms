# Workflow improvement backlog

Keep only unresolved, recurring workflow friction here. Once an item is fixed, moved to an issue, or no longer relevant, delete it. Git history is the audit trail.

## Open items

- A docs-only lane on a native Windows checkout cannot run `pnpm check:plan` to the end: `vendor-cite` stops first because it cannot read `@better-auth/drizzle-adapter` from `node_modules`, so the prettier and eslint halves have to be run by hand (#1120). A `check:plan:docs` script that skips the vendor and schema steps would close it.
- `check:changeset` names one package at a time: a change that reaches the kernel, the UI package and the scaffolding templates costs three sequential `check:all` runs, each about four minutes, to learn the three names. Listing every unnamed package in one report would make it one run.
- A new wrapper prop has to be added in two places that nothing links: the compiler writes it and `packages/ui` has to admit it, and the only thing that says so is a golden-corpus render failing in a different package. A line in `docs/a2ui-mapping.md`, or a test naming the two sides, would say it where the first edit is made.
