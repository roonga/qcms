HANDOFF: AWAITING-HUMAN Code Owner ruling on sourceless style reports from axe-core copying Next's dev tools CSS (issue 1575 PR 1, review blocker)

## State

- Head carries the review fixes: the guard no longer passes a sourceless `#document` report; CodeMirror gets the nonce once per document; SEC-9 notes; `pageMetadata` in the admin 404.
- Under `next dev`, two specs now fail every run on sourceless `style-src-elem` reports targeting `#document`:
  - `apps/portal/e2e/form-appearance.pw.ts:230` (48 reports per run, page `/s/<session>`)
  - `apps/admin/e2e/appearance-drawer.pw.ts:137` (16 reports per run, page `/forms/<id>/build`)
- With `'report-sample'` added for a diagnostic run, every sample is Next dev tools CSS. The un-nonced elements are created, detached, by axe-core's `getStylesheetsFromDocumentFragment` (injected by `@axe-core/playwright`) as it copies the `nextjs-portal` shadow root's stylesheets. Neither the application nor the dev tools bundle inserts them.

## Left to do after the ruling

- Apply the ruling, then rerun the guarded specs at `--repeat-each=10` on a free seat.
- `pnpm qcms:sync-templates`, `pnpm check:templates`, `pnpm verify` on the final head.
- Finalise the PR body (draft in the lane scratch directory), push plainly, `pnpm ci:wait <full sha>`.
- Delete this file in the same push.
