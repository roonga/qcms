HANDOFF: AWAITING-HUMAN decide whether this branch may declare the `comparisons` prop in `@roonga/qcms-ui`, or whether the `v6` corpus golden waits for the second half

Task 128, comparisons between two answers (ADR-47). The kernel and compiler half is
written, committed and pushed. One decision is owed before `pnpm verify` can be green.

## The decision

`packages/ui/src/test-support/golden.ts` renders **every** `*.a2ui.json` in each
generation directory, so `golden/v6/comparisons.a2ui.json` is now rendered by
`required-marker.test.tsx` and `heading-demotion.test.tsx`. The renderer validates
against the vendored schemas, which are `.strict()`, so it refuses the QCMS-owned
`comparisons` prop and those two files fail (6 tests). Nothing else in `pnpm verify`
fails.

The fix is the established wrapper-prop pattern: a `comparisons.ts` in
`packages/ui/src` beside `date-bounds.ts` and `exclusive-option.ts`, and
`withQcmsProps` on `TextField`, `NumberField` and `DatePicker` in `registry.tsx`.
That is `packages/ui`, which this round was told to leave alone, and `registry.tsx`
is one of the files the unmerged `fix/1525-portal-admin-ui` also changes.

Either:

- allow the prop declaration here, accepting a conflict with that branch in
  `registry.tsx`; or
- revert the corpus fixture, the `v6` golden and the three log rows that name them
  (`golden/README.md`, the `CORPUS` table in `golden-corpus.test.ts`, the generation
  log in `docs/a2ui-mapping.md`), and append them in the second half, when the
  renderer learns the prop.

## Done and committed

- `packages/core`: `comparison.ts` (schema, operator matrix, `comparisonHolds`),
  `ComparisonId`, `FormDefinition.comparisons`, the parse refusal for a duplicate id,
  six publish refusals, the comparison pass in `prepareSubmission`, the index exports.
- Tests: `comparison.test.ts` (48), two self-contained submission fixtures, eight
  append-only validation corpus scenarios, and the corpus runner now reading
  `comparisonId`, `leftQuestionId` and `rightQuestionId`.
- `packages/a2ui-compiler`: `comparisons.ts`, the prop threaded through
  `step-resolver.ts`, `mapping.ts` and `repeat-group.ts`, `comparisons.test.ts`, the
  corpus form with nine questions and the hand-reviewed `v6` golden.
- Docs: `DOMAIN_SCHEMA.md` sections 2.3 and 4.3, `docs/a2ui-mapping.md`,
  `golden/README.md`, both `CORPUS.md` rows, `packages/core/fixtures/README.md`, and
  one changeset naming both packages.

## Gates

- `pnpm check:all`: green.
- `turbo run lint typecheck test --filter=@roonga/qcms-core`: green, 1081 tests.
- `turbo run lint typecheck test --filter=@roonga/qcms-a2ui-compiler`: green, 231 tests.
- `pnpm --filter @roonga/qcms-core coverage`: green.
- `pnpm check:golden-append-only`: green; no committed golden is modified.
- `pnpm verify`: red on the six `@roonga/qcms-ui` tests described above, and nothing
  else.

## The second half

It waits for `fix/1525-portal-admin-ui` to merge: the API serve and submit path,
the portal's Submit refusal on both the scripted and the no-JS path, the five
catalog defaults in the portal's `en.ts`, `packages/ui` (the renderer reading the
prop), the admin, the Playwright specs and the browser walkthrough, the OpenAPI
regeneration, and the glossary Check and Rule entries in `apps/site`.

Seat 4 and the worktree for `feat/128-comparisons-engine` were this lane's. No dev
server, container or browser gate was started for it.
