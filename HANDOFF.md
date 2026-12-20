HANDOFF: BLOCKED the admin builder preview mirrors the portal rail; scope ruling needed

- `apps/admin/components/forms/preview-portal-chrome.test.ts` requires every class list in `apps/portal/components/portal-shell.tsx` and `step-rail.tsx` to appear in `apps/admin/components/forms/preview-portal-chrome.tsx`, with `sm:`/`lg:` mapped to `qcms-cq-*` container utilities declared in `apps/admin/app/globals.css`.
- The new rail (sticky column, head, scroll box, collapse strip, `rail-hidden:` variant, track and connector) fails it: `qcms-admin#test` is red at this head. `pnpm verify` passed only because turbo replayed the admin test from cache; `pnpm test:forced` caught it.
- Needs a ruling before the branch can go green: mirror the new rail in the builder preview (an admin screen change, with its own walkthrough, overlapping the admin lanes), or narrow what the mirror test pins.
- Portal work, docs, template sync and specs are complete; see the lane report.
