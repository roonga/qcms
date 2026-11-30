HANDOFF: INTERRUPTED

PR #1468, branch `fix/access-group-form-design`, seat 6, worktree `~/src/qcms-wt/access-group-form`.

## Done and green

- The access group form's design work (the Code Owner's "new access group ui does not look
  good"): form width and no reflow, Help disc beside each label, the environment multi-select
  with chips and a wrapping menu, the Preview block, the danger row, the conditional
  "every environment" sentence.
- The assistant dock names a workspace screen by its own title instead of a raw workspace id.
- Issue #1460, the Workspace and Site configuration half: both rails drop their create rows, a
  creating screen marks the section it was reached from, and the Audit screen gained a Requests
  tab. `plan/admin-design-contracts.md` 7.02 and `docs/WORKSPACE_ACCESS.md` section 12 record it.
- `pnpm verify` green. `pnpm exec turbo run test --force --filter=qcms-admin` green, 0 cached.

## Left to do

1. **Two browser specs are red on this branch**, both from this lane's own test edits:
   - `apps/admin/e2e/membership.pw.ts:222` "a group is created, granted by address, ...". It now
     picks the environment through `chooseEnvironment`; the earlier tests in the same file pass,
     so read the failure before changing the component.
   - `apps/admin/e2e/site-configuration.pw.ts:269` "New workspace names its refusals, ...". It was
     rewritten to reach New workspace from the Workspaces heading row instead of the removed rail
     row; `/workspaces/all` may not be the right landing screen for that account.
     Re-run with `QCMS_PORT_SEAT=6 pnpm verify:browser:detached -- <specs>` then
     `pnpm verify:browser:wait /tmp/qcms-agent-scratch/access-group-form` in slices.
2. **The Operations rail half of #1460 is not started.** The rail keeps Delivery failures, the
   Erasure log, the workspace's forms and Filters; a form's own screens (Responses, Links,
   Webhooks, Availability, Erase) move out of `apps/admin/components/ops/operations-form-rail.tsx`
   into a tab row at the top of each Operations screen, with the form's row current in the rail and
   the Erase tab only for an Erase responses holder. `docs/form-publishing-flow.md` "Navigating the
   admin" and contract 7.02 need the same treatment the other two rails got.
3. **The browser walkthrough at 375 to 1440 was not run.** `pnpm dev:admin` comes up on this seat
   (`QCMS_PORT_SEAT=6`, admin on 7640), but its database has no administrator, and this lane will
   not mint one.
4. The PR body says "Part of #1460" rather than "Fixes": the issue covers the Operations rail too.
   Commit `3f5e25304` carries a `Fixes #1460` trailer that a squash message could pick up; drop it
   at merge time unless the Operations rail has landed by then.
