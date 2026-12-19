HANDOFF: AWAITING-HUMAN

Issue #1571 (Admin: agent builder and appearance editor UX) was put on hold by the Code Owner on
2026-12-19, mid-implementation. Everything after the first commit below is work in progress: it
does not typecheck and no gate has run on it. Do not resume without the Code Owner's word.

## Done (committed, tested)

- `feat(api,admin): turn the theme derive on by default`: `QCMS_FLAG_THEME_DERIVE` is on unless
  `off`, in the API config, the admin reader, env examples, compose, the env-reference generator,
  tests, SEC-18 S1, Q20 and A4 in `plan/agent-builder-decisions.md`, and the docs. Changeset
  `.changeset/theme-derive-on-by-default.md` (minor). API Vitest, `qcms-api` typecheck and the
  touched admin test passed at that commit. Templates are NOT regenerated: `check:templates` fails
  until `pnpm qcms:sync-templates` runs.

## Half done (in the WIP commit, file by file)

Builder shell and switch:

- `apps/admin/lib/forms/build-return.ts`: `builderExitHref` replaced by `editByHandHref`,
  `BUILDER_ACTIONS_SLOT_ID` added. `build-return.test.ts` and `shell-chrome.test.tsx` still use the
  old names.
- `apps/admin/components/forms/form-mode-switch.tsx`: new two-way switch. Its catalog keys
  (`forms.mode.*`) and CSS (`qcms-modeswitch*`) do not exist yet. Not yet placed on Form details,
  Rules, Preview or Versions.
- `apps/admin/components/shell/shell-chrome.tsx`: the builder group renders the switch and the
  actions slot. No CSS for the single-row top bar yet.
- `apps/admin/components/forms/builder-shell.tsx`: rewritten (preview left, assistant right,
  actions portalled into the top bar, dock-style header, shared remembered width). It uses names
  that may not exist yet: `BUILDER_PREVIEW_MIN_WIDTH`, `panelWidthLimit`, `PaneWidthMenu`,
  `ResizeEdge`, catalog keys `builder.pane.width` and `builder.notYetCreated`. The two build pages
  do not pass `appearancePane` yet. No CSS.
- `apps/admin/components/agent/assistant-dock.tsx`: the dock no longer holds the rail or measures
  a limit inside the builder.
- `apps/admin/lib/forms/appearance-pane.ts`: new cookie module (`qcms-builder-appearance`).

Appearance editor:

- `apps/admin/components/forms/builder-preview.tsx`: MID-EDIT and broken. The drawer block was
  moved out of the canvas and the pane state added, but `setDrawerOpen` is still referenced near
  line 726, the `qcms-builder-preview__main` wrapper is opened and not closed, `saveLook` is not
  defined, and `appearance-leave-guard.tsx` does not exist. No scroll hint yet.
- `apps/admin/components/forms/appearance-drawer.tsx`: rewritten (close button, deployment's look
  as the first Theme option, stepper only under Custom, footer status with Discard beside Done).
  New catalog keys are missing: `appearance.theme.deployment`, `appearance.theme.deployment.hint`,
  `appearance.theme.ownColours`, `appearance.drawer.close`, `appearance.status.unsaved`,
  `appearance.status.model`, `appearance.discard`, `appearance.respondent.note`. No CSS. Its tests
  are not updated.
- `apps/admin/components/forms/appearance-derive.tsx`, `appearance-image.tsx`: address and button
  in one form row, screenshot as the second way in, compact result, "Cancel" renamed. New keys
  missing: `appearance.image.headingAlone`, `appearance.image.alone`, `appearance.image.found`,
  `appearance.derive.discard`. No CSS, tests not updated.
- `apps/admin/components/forms/preview-toolbar.tsx`: appearance toggle moved first, short labels
  added (`builder.preview.rotate.short`, `builder.preview.inspect.short` missing). No CSS.
- `apps/admin/lib/forms/appearance-seed.ts`: `dirty` and `revert` added, untested.

Builder assistant pane (admin), nothing gated:

- `builder-held.tsx`, `builder-assistant.tsx`, `lib/agent/held-summary.ts`: the proposals tray is
  replaced by one confirmation card. `builder-held.test.tsx` still imports the removed `HeldList`
  and `SaveBar`; `e2e/workspace-held-questions.pw.ts` is not updated.
- `lib/forms/assist-markdown.ts`, `assist-markdown.tsx` and its test: nested list levels.
- `assistant-conversation.tsx`, `action-card.tsx`, `lib/agent/reason.ts`: Reason keyed by proposal,
  and omitted from the card when the reply is the reason. `assistant-reason.test.tsx` will fail on
  its first three cases.
- `builder-proposed-outline.tsx`, `lib/agent/proposed-form.ts`, `proposed-form-store.ts`: outline
  of a proposed new form. Nothing publishes to the store and it is not mounted.

Publish wizard, Operations, layout collector (admin): code complete, 253 Vitest tests passed, no
typecheck, eslint or prettier:

- `publish-wizard.tsx`, `publish-blockers.tsx`, `lib/forms/publish-blockers.ts`, the publish page
  and `forms/actions.ts`: blockers named on step one.
- `lib/ops/answers.ts`, `lib/server/response-previews.ts`, `response-browser.tsx`, the responses
  page: answer previews labelled from the row's own form version.
- `lib/forms/layout-collector.ts`: skips boxes that are not displayed, invisible or clipped to a
  pixel (the date-field false positive).
- e2e edits written and unrun: `e2e/support/publish.ts`, `forms-publish.pw.ts`,
  `responses-preview.pw.ts`.

Builder parity (API), nothing compiled or tested:

- `actions/registry.ts`, `tools/registry.ts`, `grant-filter.ts`, `handler.ts`:
  `BUILDER_ACTION_KINDS` and `BUILDER_READ_TOOLS` are deleted. Four test files still import them:
  `builder.test.ts`, `parity.test.ts`, `builder-sentinel.test.ts`, `builder.integration.test.ts`.
- `tools/propose.ts`, `tools/registry.ts`: a lone `form.publish` on the builder is bound to the
  draft revision; `form.publish` is refused after edits or a hold in the same turn, and an edit
  after a publish card in the same turn is refused too.
- `held-proposal.ts`, `tools/propose-schema.ts`, `types.ts`: a `newStep` placement. The admin
  parser (`apps/admin/lib/agent/held-proposal.ts`) does not read it yet.
- `contexts/reads.ts`: `read_form` gains `publicAddress`.
- `prompts/system/17-the-assistants-own-screen.md`, `assistant.ts`: reworded. `prompts:generate`,
  the version and hash bump are not done, so `check:prompts` fails.

## Not started

- CSS and catalog keys for all of the shell, switch, toolbar and appearance editor work.
- The switch on the form screens, the unsaved-appearance leave guard, the scroll hint.
- Environment for builder cards (one line in `builder-assistant.tsx`: the assistant context's
  `environment`).
- Decision-record amendments for parity (SEC-17, Q13, Q16, `docs/agent-authoring.md`): none made.
- Review scenarios (`apps/api/eval/scenarios/B09`, `B10`, `B12` forbid what parity now allows).
- The shorter summary create card, the stray marker rectangle (suspect: `outlineOf` in
  `builder-preview.tsx` unions the date field's hidden input), the respondents' address in
  replies, both portal items.
- All Vitest updates, Playwright specs, `plan/admin-design-contracts.md`, the main changeset,
  `pnpm qcms:sync-templates`, the six-width walkthrough.

## Rulings received (Code Owner, 2026-12-19)

- `QCMS_FLAG_THEME_DERIVE` is on by default everywhere; `off` opts out; every other SEC-18
  property stays. Done.
- Builder parity: whatever the app lets the user do, the agent builder can get done, with the
  same card, permissions, approvals, environment rules and audit. Stop only on an act that would
  need one of those checks weakened. Half done, decision records not amended.

## Decisions delegated to the executor

1. Two acceptance styles: undoable draft changes are applied with Undo; everything else is a
   confirmation card. The proposals tray goes, replaced by one card.
2. A new form's preview shows an outline of the proposed form before the first confirm.
3. The switch reads "Edit by hand" and "Agent builder".
4. Replies never mention internal layout reports; fix the date field or the collector.
5. Warn and offer to keep held or unsaved work when leaving or publishing.
6. Derive default on, and builder parity.

Taken under that delegation so far:

- `form.publish` is offered on the builder with two added refusals (bound to the draft revision;
  refused in a turn that already made edits or holds a proposal). Both only tighten.
- The appearance editor is a 320px column at 1280px and wider, open by default and remembered by
  cookie; below that it overlays the preview and is never remembered.
- The assistant pane shares the dock's remembered width.
- "Edit by hand" returns only to the form's own four screens, else Form details.
- One Publish label: `forms.versions.publishEntry`.
- Eval scenarios keep the derive flag `off` explicitly, so their tool surface is unchanged.

## Open questions found on the way

- A lone `form.publish` card is unbound on the form's own screens too (`resolvedPins` in
  `tools/propose.ts`). Left alone; binding it there is a recommendation.
- Starting a new conversation in the builder drops a held proposal silently (`restart` in
  `builder-shell.tsx`).
- The bulk question publish in the wizard is sequential, not transactional.

## Gates not yet run on the WIP

`pnpm verify`, admin Vitest as a whole, `qcms-admin` and `qcms-api` typecheck, eslint, prettier,
`pnpm check:all` (`check:templates` and `check:prompts` are known to fail), the `qcms-api` tests,
the browser gate, `up:e2e`, the agent review scenarios. No browser walkthrough was done.
