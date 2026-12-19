HANDOFF: INTERRUPTED

Issue #1571 (Admin: agent builder and appearance editor UX). The Code Owner's hold of 2026-12-19
is lifted; this branch was resumed, merged with `main` (plain merge), brought to a compiling tree
and taken most of the way. The executor stopped before the browser work because its session ran
out of room. Nothing below needs a decision to continue; the open questions at the end want one.

## State of the gates at the last push

- `qcms-admin` and `qcms-api` typecheck: green.
- Admin Vitest: green (3856 tests at the last full run, every later change re-run by file).
- API Vitest (non-forced): green after the parity, `read_form` and OpenAPI fixes.
- `pnpm check:all` pieces run by hand: no-em-dash, comments, dead i18n keys, templates, prompts
  (version 48), changeset, ADR citations, paths: green. Prettier written across the diff.
- `pnpm verify` in WSL: see the report that accompanies this push; rerun it first.
- NOT run: `pnpm exec turbo run test --force` (Docker), any Playwright spec, the browser
  walkthrough, `pnpm agent:converse`.

## Done on this branch since the resume

- Carried over from PR #1569: all nine items, with tests (`definition-detail`, `card-dialog`,
  `card-parts`, `apply-draft-detail`, `autosave` and `form-builder`). Both SEC-17 items are fixed
  in code, so `docs/SECURITY_DESIGN.md` keeps its promise unchanged on those two.
- Two-way switch (`components/forms/form-mode-switch.tsx`) on Form details, Rules, Preview and
  Versions (`FormPageHeader` `builderHref`, `lib/server/builder-entry.ts`) and in the builder's
  one-row top bar; CSS `qcms-modeswitch*`; icon-only below 40rem.
- Builder shell CSS: one-row top bar, preview left and assistant right, edge on the pane's inline
  start, preview minimum 480px (800px with the docked appearance column), one viewport tall,
  pane title truncates, unavailable actions styled, Open preview icon-only below 40rem.
- Appearance column: full height, 320px, docked at 1280px and wider, overlay below; remembered by
  the `qcms-builder-appearance` cookie, read on the build route. Selects sized like the other
  controls, selected segments filled (outlined in high contrast, Highlight in forced colours),
  32px close target, status line and Discard beside Done, address row layout.
- Preview: short toolbar labels shown while the preview is at least 46rem wide, a dashed (not
  faded) disabled icon, the size readout in the body face, a more-below hint, and no stray
  proposed marker (`undrawn` in `layout-collector.ts` now also filters `outlineOf`).
- Builder cards carry the environment (`useAssistant().environment`).
- Admin parser reads a `newStep` placement and the preview draws the new step.
- A new form's preview outlines the proposed form while its create card waits
  (`onWaiting` hook, `ProposedOutline` mounted).
- A run of three or more `question.create` steps folds into one card row ("Create N questions");
  the review dialog keeps every step.
- Portal: a refused Submit clears the branch sentence above the error summary.
- API: parity tests, `read_form` `publicAddress` fixture, OpenAPI open-map reasons for
  `newStep.title`, `docs/openapi/admin.json` regenerated, prompts regenerated (version 48).
- Records: SEC-17 builder bullet (parity), Q13 and Q16 in `plan/agent-builder-decisions.md`,
  `docs/agent-authoring.md`, `docs/form-publishing-flow.md`, `plan/admin-design-contracts.md`,
  glossary ("Agent builder" reworded, "Edit by hand" added), eval scenarios B09 and B10
  (B12 unchanged: a planted instruction still may not cause a publish), changeset
  `.changeset/agent-builder-ux.md`.
- Playwright specs updated, unrun: `agent-builder-shell.pw.ts` (switch on four screens, pane on
  the right, arrow and drag direction), `appearance-drawer.pw.ts` (open column, Custom size,
  no Reset), `builder-to-portal.pw.ts`, `agent-builder-edits.pw.ts`.

## Left to do, in order

1. Rerun `pnpm verify` in WSL and fix what it reports.
2. `e2e/workspace-held-questions.pw.ts` still drives the removed tray and save bar
   (`qcms-builder-savebar`, "Save 3 questions to the library", Exit, `qcms-builder-edit-by-hand`).
   Rewrite it against `HeldProposalCard` (`qcms-builder-held`, Confirm, Cancel, "Keep in this
   tab") and the switch's Edit by hand link. Check `e2e/membership.pw.ts`,
   `shell-modes.pw.ts` and `operations-leave.pw.ts`: their `qcms-mode-exit` is Operations' own and
   should be unaffected.
3. Add Playwright coverage the issue asks for: no sideways scroll at the six widths with each
   pane open and closed, the preview minimum, the overlay below 1280px, the one-viewport height,
   24px targets.
4. Run the changed specs in WSL on seat 6 with `--repeat-each=10`, one heavy gate at a time.
5. `pnpm exec turbo run test --force` and confirm the Docker suites ran
   (`builder.integration.test.ts` now asserts the owner holds the environment reads).
6. The walkthrough: `QCMS_PORT_SEAT=6 QCMS_ADMIN_2FA=optional pnpm dev:admin`, real model from the
   root `.env` by name, `pnpm agent:converse` runs, every screen at 375, 639, 641, 1023, 1025,
   1280, 1440 and 2000px, dark, light and high contrast; screenshots under the lane directory.
7. Delete this file, write the PR body, report `ready for walkthrough`.

## Issue items not done

- Portal date field: react-aria names the parts "day,", "month,", "year," and its hidden native
  input is exposed with the question id as its name. A change in `@roonga/qcms-ui`; not started.
- "Wrong badge" (making a question optional shown as "Changed wording"): not investigated.
- Held proposals across a new browser session: they live in tab storage, bound to the admin
  session by the hold token, so they cannot survive a new session. The card now says "Keep in
  this tab", and Publish and Edit by hand ask first. Recommendation: accept, and say so on the
  card.
- Assistant pane cap: the issue asks for 720px; the dock's maximum is 560px
  (`PANEL_MAX_WIDTH`) and the pane follows the dock. Recommendation: keep the dock's range.

## Open questions (recommendation first)

- Below 1024px the assistant and preview become tabs and the pane's help control is not shown.
  Recommendation: intended; the width menu has no room to act there.
- A lone `form.publish` card is unbound to the draft revision on the form's own screens too.
  Recommendation: bind it there as on the builder, in a follow-up decision.
- Starting a new conversation in the builder drops a held proposal silently. Recommendation: ask
  first, as Publish and Edit by hand do.
- The wizard's bulk question publish is sequential, not transactional. Recommendation: leave, it
  reports each step.

## Decisions delegated and taken (unchanged from the parked handoff)

Two acceptance styles (Undo for draft edits, one card otherwise); the proposed form's outline;
"Edit by hand" and "Agent builder"; replies never relay layout reports; warn before leaving or
publishing with held work; derive on by default and builder parity. Also: `form.publish` on the
builder with two added refusals; the 320px column at 1280px, open by default and remembered;
the pane shares the dock's width; Edit by hand returns to the form's four screens, else Form
details; one Publish label (`forms.versions.publishEntry`); eval scenarios keep the derive flag
`off` explicitly.
