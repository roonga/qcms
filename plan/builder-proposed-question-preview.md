# Agent builder: preview proposed questions before the library Confirm

**Status:** ruled (Code Owner, 2026-11-29): option A, with every recommended answer in section 5 adopted and the pre-dispatch design gate waived. Built in task 122.
**Draft work order:** [`docs/features/122-builder-proposed-question-preview.md`](../docs/features/122-builder-proposed-question-preview.md).
**Read against:** `origin/main` at `2bcc1209`, plus the "Preview drafts" change on PR #1417 (`allowUnpublishedPins`, the Note on ADR-02), which is not merged yet and which every option here builds on.

## 1. Problem

- In the agent builder a draft edit applies with no card and shows in the preview at once (Q14, task 115).
- A new or changed library question is a Confirm card (Q22, SEC-17 guarantee 1), because an unpublished library version persists until deprecated and Undo cannot reverse it.
- So today, for each batch of new questions:
  - the card interrupts the design,
  - the preview cannot show a question until it is confirmed,
  - the question is placed on the form in a later turn, once it exists (`prompts/system/17-the-assistants-own-screen.md`),
  - and every wording change after that is another `question.saveDraft` card and another library write.
- The Code Owner's direction: preview the proposed questions so design is less disrupted. A switch that turns cards off was ruled out: it breaches Q22 and SEC-17.

## 2. What the code already gives us

- `validateDraft(deps, definition, pending, options)` in `apps/api/src/features/forms/handler.ts` already takes `pending: PendingQuestionVersion[]`: question versions the caller says will exist, resolved over the stored rows and treated as draft versions. `propose_plan` uses it to validate a `form.saveDraft` against the plan's own `question.create` steps.
- With PR #1417, `makePreviewDraftHandler` is the one caller that sets `allowUnpublishedPins`, compiles in memory and stores nothing.
- So "compile a draft that pins a question nobody has stored yet" is one argument away on the preview route. No compiler change is needed.
- Task 114 put `data-qcms-question-id` on the qcms-owned field wrapper, so the admin can mark a question in the preview without touching the compiled document.
- Token precedents: the proposal token (10 minutes), the edit token (10 minutes, revision bound), and the Undo token, which lives for the admin session's absolute lifetime (12 h by default) and adds no right.

## 3. Options

|                                                    | A. Held proposal, inline preview                  | B. Proposed questions stored in the draft                 | C. Batch only | D. Card-less library drafts, made deletable  |
| -------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------- | ------------- | -------------------------------------------- |
| Where the proposed definition lives before Confirm | The browser tab, sent inline to the preview route | The draft row                                             | On the card   | The question library                         |
| Preview before Confirm                             | Yes                                               | Yes                                                       | No            | Yes                                          |
| Rules may name a proposed question                 | No, until saved                                   | Yes                                                       | No            | Yes                                          |
| Survives closing the tab                           | No                                                | Yes                                                       | No            | Yes                                          |
| Migration                                          | None                                              | Yes, `form_drafts`                                        | None          | Yes, library delete and id tombstone         |
| Decision records changed                           | ADR-25 amendment, ADR-02 Note, SEC-17, Q23        | Those, plus ADR-02's Decision and `docs/DOMAIN_SCHEMA.md` | None          | Reverses Q22, changes ADR-02 and R6 handling |
| Size                                               | L                                                 | XL                                                        | S             | L                                            |
| Meets the goal                                     | Yes, with one limit                               | Yes                                                       | No            | Breaches the ruling                          |

### Option A: held proposal, inline preview (recommended)

- A builder turn that proposes library steps yields a **held proposal** instead of a card: the steps, where each question goes on the form, and a signed hold token.
- The browser keeps it with the builder conversation (Q17's tab storage) and sends the definitions inline with each preview request. The preview route passes them as `pending`, compiles and stores nothing.
- The questions show in the preview on their step, marked **Proposed**.
- When the person chooses **Save to library**, the server checks the hold token, mints an ordinary proposal token and returns the ordinary plan card. Confirm on that card runs the `question.*` steps exactly as today, then the placements are saved as ordinary draft edits with Undo.

Security:

- **Permanent write without a click:** no. The turn still holds no executor. The hold token is accepted by one route, which returns a card and writes nothing. Every library write still needs Confirm on a card bound to a signed proposal token. A fully injected model can change what is proposed, which the person sees in the preview and again in full on the card, as today.
- **Leaving the preview path:** no. Before Confirm the definitions exist in the tab's storage and in three request bodies (the preview, the next builder turn, and the save-card request). Nothing is stored server-side, the stored draft gains no pin, and publish, release, the portal and the library read stored state only. `allowUnpublishedPins` keeps its single caller. The same caller becomes the only one that takes `pending` from a request body.
- **Audit rows:** none for proposing, previewing, replacing or discarding, since nothing happened. At Confirm: one `question.*` row per step, as today, and one `draft.question` row per placement.
- **Undo and edit tokens:** a held proposal never touches the draft revision, so outstanding Undo tokens stay valid. Placements are ordinary edits with their own Undo. The library write is not part of Undo (Q22, unchanged).
- **SEC-18:** untouched. A question definition names nothing the server fetches, and a theme derive keeps its own card.
- **ADR-02:** R1 and R6 hold. No snapshot that is kept ever contains a proposed question, and a proposed `questionId` is written nowhere until `question.create` runs, which still refuses an id already used.
- **New surface to review:** one more token purpose (`agent-hold`), and one route that mints a proposal token and placement edit tokens outside a model turn. Both are bound to digests of what a turn proposed.

Limits:

- A rule, a repeating group or a copy edit cannot name a proposed question until it is saved. The assistant says so and points at Save to library.
- The proposal belongs to the tab. Closing the tab or signing out discards it, and nothing is left behind anywhere.
- Open preview (the separate page) shows the stored draft, without proposed questions.

### Option B: proposed questions stored in the draft

- The draft row gains a `proposedQuestions` set. Adding, changing or removing one is a new draft-scoped edit op through `PUT /admin/forms/{id}/draft`, card-less, token bound, with Undo and one audit row, inside Q14's reasoning.
- The stored draft pins them, so rules may name them and the whole design session can run before one **Save N questions to the library** card, built by the server from its own stored state.

Security:

- **Permanent write without a click:** no library write. But model-authored question definitions now persist in the shared draft without a click, readable by every Edit forms holder. That is true of step titles and rules today, and it is reversible, so it fits Q14's reasoning. It is still a wider class than Q14 ruled on.
- **Leaving the preview path:** yes, into the draft. Every draft reader must be shown to treat the set as proposals: the structured editor, the draft GET, `form.saveDraft`, move form, the wizard's read, backup and restore. Publish stays safe by construction, because the strict compile resolves pins from the library only, plus an explicit refusal while any proposed question remains. A later change that feeds the set into the strict resolver would break R1, so it needs a pinned test.
- **Audit rows:** one `draft.*` row per proposed-question edit and per Undo, then the `question.*` rows at Confirm.
- **Undo and edit tokens:** unchanged machinery, one new op.
- **SEC-18:** untouched.
- **ADR-02:** needs more than a Note. "Questions are governed, versioned entities" in the library gains a second home for a question definition.

Cost: a migration on `form_drafts` (gate D and a `@roonga/qcms-db` release), the draft schema in the API, `docs/DOMAIN_SCHEMA.md`, and structured editor work so the Editor tab does not meet a pin it cannot resolve.

### Option C: batch only

- Prompt and card changes only: one card per plan (a plan already carries up to 25 `question.create` steps under one Confirm), and placement in the same gesture.
- **Security:** identical to today on every count: SEC-17, SEC-18, ADR-02, audit rows, Undo.
- It does not meet the goal: nothing is previewed before Confirm, and each wording change is still a card and a library write.

### Option D: card-less library drafts, made deletable (rejected)

- Let `question.create` run card-less as a draft-scoped act, and make Undo delete the unpublished version.
- **Permanent write without a click:** yes, by intent. It reverses Q22 and SEC-17 guarantee 1 for library writes.
- **Leaving the preview path:** yes, into the library. Other editors see the draft question at once and may pin it, after which Undo cannot delete it. An injected model could fill a shared library, 25 questions a turn.
- R6 then needs an id tombstone for every deleted draft.
- Listed for completeness. It is the cards-off switch by another route.

### Recommendation

**Option A.** It delivers the preview with no server-side state before Confirm, which makes the security argument short: nothing can leak because nothing is stored. It also removes library writes, since wording is settled in the preview and written once. Its cost is the limit on rules.

If that limit proves disruptive in use, B is the upgrade, and A's preview body, marker, save card and tests carry over. B is not recommended first: it changes ADR-02's Decision, the draft's stored shape and every draft reader to buy durability the builder's tab-scoped conversation (Q17) does not have either.

## 4. Option A in detail

### 4.1 Terms

- **Proposed question:** a question the assistant has proposed for this form that is not in the question library yet. New glossary entry in `apps/site/src/content/docs/concepts/glossary.mdx`. "Proposed" is already the glossary's word for a card that has not been confirmed.
- **Held proposal:** the internal name for the set of library steps and placements a turn yields. Not user-facing.

### 4.2 User flow

1. The person asks for questions. The turn ends with no card. The conversation shows a compact list, "Proposed: 3 questions", each with its label, type and a Discard control.
2. The preview shows each proposed question on its step, at its position, rendered exactly as a library question would be. A **Proposed** badge sits on the field, drawn by the admin over the `data-qcms-question-id` wrapper, in words and not colour alone. The compiled document is the one publish would produce.
3. A proposed change to an existing question (`question.saveDraft`, `question.newVersion`) previews the same way: the question shows its proposed wording with the same badge.
4. A save bar stays visible above the composer while anything is proposed: "3 proposed questions are not in the question library yet", with **Save to library** and **Discard all**.
5. The person keeps designing. Asking for different wording, another option or another position replaces the held proposal, and the preview follows. No card, no library write.
6. **Save to library** opens the plan card in the existing card dialog: "Save 3 questions to the question library", every step and every definition in full, Confirm and Cancel. Confirm runs the steps in order. Each placement is then saved and appears in the conversation as an applied edit with Undo.
7. Points where the bar's choice is forced:
   - **Publish**, from the top bar or from the assistant's `open_publish_wizard`: a dialog offers Save to library, Discard all or Cancel before the wizard opens.
   - **Leaving the Assistant, the Editor tab, and any navigation out:** a dialog offers Save to library, Keep for later or Discard all. Keep for later leaves the proposal in the tab's storage with the conversation.
   - **Sign-out** clears it with the conversation (Q17).

### 4.3 Server design

- **The turn.** In the builder, `propose_plan` accepts an optional placement on each library step: step and position for `question.create`, the repin for `question.newVersion`, none for `question.saveDraft`. Propose-time checks are unchanged (`checkQuestionDefinition`, the unused id, the caller's cells) and one is added: the open draft with the placements applied validates with the steps as `pending`, where the only expected issue is the unpublished pin. The turn then emits a `held-proposal` event, not a card. At most 25 steps, one held proposal per form, a new one replaces the old.
- **The hold token.** A new purpose, `agent-hold`, derived by HKDF-SHA-256 from `QCMS_APP_KEY` under `qcms/agent-hold/v1`. It binds the user, the form, a hold id, and, per step, its kind, its argument digest (the proposal token's own digest) and its placement's digest, so a discarded step leaves the others verifiable. As built, the browser sends the held steps back with their index in the hold. It lives for the admin session's absolute lifetime, the Undo token's precedent. It authorises nothing and is read on three routes only: the builder's assist route, the draft preview and the save-card route. As built, it is also bound to the admin session it was made in.
- **Preview.** `PreviewDraftBody` gains optional `proposed`: as built, the held steps with their hold token, checked against the caller, the form and every byte of every step (so the browser cannot add a definition no turn proposed), at most 25, each definition through `checkQuestionDefinition`, with a body size cap. The versions are derived from the steps on the server. An entry for `question.create` is refused when the id already exists in the library, so inline content can only shadow a stored version where the proposal says it changes one. The handler passes the entries to `validateDraft` as `pending`. Route policy, the response and the compiler are unchanged. The body is never logged.
- **Save card.** `POST /admin/forms/{id}/draft/proposed/card` (`form: write`), body: the hold token and the held steps and placements. It verifies the token and the digests, runs the propose-time checks again against current state, and returns:
  - the ordinary plan card with an ordinary 10-minute proposal token over the `question.*` steps,
  - one edit token per placement, minted against the draft's current revision in order, under a fresh turn id per card (as built), counted against the 25-edit cap.
  - It writes nothing, and is rate limited with the turn limiter since it mints.
- **Confirm.** Unchanged. Each `question.*` step runs through its own route with the proposal token and writes its `control.agent_actions` row. The browser then saves the placements through `PUT /admin/forms/{id}/draft` with `x-qcms-agent-edit`, each returning its Undo token.
- **The next turn.** The browser sends the held proposal with its hold token as a builder fact. The API verifies the digests before the model reads it, so what the model reads is what a turn produced. It is author content, the class the read tools already return as an opaque blob, and it joins the vocabulary and sentinel walks.
- **Edit tools.** `edit_question`, `edit_step`, `edit_rule` and `edit_copy` refuse a reference to a proposed id with a reason the model relays.

### 4.4 Failure cases

| Case                                                                                                  | What happens                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cancel on the save card                                                                               | The card closes. The held proposal and the preview are unchanged.                                                                                                           |
| The save card request is refused (bad or expired hold token, another user or form, a digest mismatch) | Nothing is minted or written. The bar reports that the proposal can no longer be saved and offers Discard all; asking the assistant again is the way on.                    |
| A proposed id was taken in the library meanwhile                                                      | Refused at the save card with the route's own reason. The assistant proposes again under a new id.                                                                          |
| A `question.*` step fails at Confirm                                                                  | The plan stops there, as every plan does. Steps that ran are in the library and are dropped from the held proposal; the rest stay proposed.                                 |
| The steps ran, a placement edit is refused (`AGENT_EDIT_REVISION`, the draft moved)                   | The questions are in the library and the conversation says they were not placed. The assistant places them with an ordinary `edit_question` on the person's next request.   |
| The placement's step was removed from the draft                                                       | The preview shows the rest. The proposed row reads "Its step is gone", with Discard, and Save to library is off until it is fixed or discarded.                             |
| The draft changed under the proposal (a co-editor, an Undo)                                           | The overlay is recomputed on each preview. A position past the end is clamped.                                                                                              |
| The conversation is abandoned, the tab closed, or the session ends                                    | The proposal is gone. No library version, no draft change, no audit row.                                                                                                    |
| The card's proposal token expires while it is open                                                    | "Expired - ask again" as today; Save to library mints a fresh card from the hold token.                                                                                     |
| The hold token outlives the session                                                                   | It is inert without that user's live session, and expires at the session's absolute lifetime.                                                                               |
| Preview rejects the proposal (`PREVIEW_REJECTED`)                                                     | The preview falls back to the stored draft and the proposed rows show the reasons. Unreachable for a proposal that passed the turn's own validation unless the draft moved. |
| The agent flag is off                                                                                 | `proposed` on the preview body, the hold token and the save card route are each refused with `400` or `404`, as the edit header and the build routes are.                   |

### 4.5 Decision record text to amend

Dates are the day the Code Owner rules. Each change lands in the task's own PR.

**`plan/agent-builder-decisions.md`, a new row after Q22:**

> | Q23 | May the builder preview a library question before its Confirm? | Yes. A turn that proposes a library write yields a held proposal, not a card. The proposed questions render in the preview from the request body, marked Proposed, and are stored nowhere. The library write still runs only from a Confirm card bound to a signed proposal token, which the person opens when ready, or is asked for at Publish and on leaving the builder. One card saves every proposed question. Q22 is unchanged: no library write is card-less and none is part of Undo. | `docs/agent-principle.md`, ADR-25, ADR-02, SEC-17, task 122 |

**`docs/adr/admin.md`, ADR-25, a fourth bullet in the agent builder amendment:**

> - **A proposed library question may be previewed before its Confirm (Q23). Decided, not built.** In the builder a library proposal is held in the browser, not shown as a card at once. The preview renders it from the request body, marked Proposed, and nothing is stored: no library version, no draft change, no audit row. The Confirm is deferred, never removed. One card lists every held step with every argument in full, is bound to a signed proposal token minted when the person asks to save, and runs the same `question.create`, `question.saveDraft` and `question.newVersion` routes. The builder asks for that decision before the publish wizard opens and on leaving. A rule cannot name a proposed question until it is saved.

**`docs/adr/core.md`, ADR-02, appended to the "admin draft preview renders an unpublished pin" Note:**

> The same handler is the only caller that resolves a pin from a question definition in its own request body, a question the assistant has proposed and nobody has saved (agent-builder Q23). It passes them as `pending` to the same `validateDraft`. They are compiled in memory and never stored, so no snapshot that is kept ever names one, publish still reports such a pin as `DANGLING_QUESTION_REF`, and R6 is untouched because the `questionId` is written nowhere until `question.create` runs.

**`docs/agent-principle.md`, "Draft-scoped edits in the agent builder", a fifth point:**

> 5. **A proposed library question can be previewed before it is confirmed.** The preview shows it and nothing stores it. Saving it to the question library is still a Confirm card, opened when the person is ready.

**`docs/SECURITY_DESIGN.md`:**

- §8d, guarantee 1: no change to the sentence. A held proposal runs nothing.
- §8d, the agent builder, a new bullet after "A library write keeps its card (Q22)":

> - **A library proposal may be held and previewed before its card (Q23).** The builder's turn yields the library steps and their placements with a hold token, and no card. The hold token is signed under its own purpose key and binds the user, the admin session, the form, each step's kind and argument digest and its placement. It is read on three routes: the next builder turn, so the model reads only what a turn proposed; the draft preview, which compiles the held versions in memory; and the save-card route. It authorises nothing and writes nothing. The save-card route verifies it, repeats the propose-time checks against current state and returns an ordinary plan card with an ordinary proposal token, plus one edit token per placement. Confirm on that card is the only way a held step runs, through the routes and rows Q22 names. A proposal that is never confirmed leaves no library version, no draft change and no row.

- §8d, "What it adds to SEC-7", one more sentence: the fourth purpose, `agent-hold`, under `qcms/agent-hold/v1`, so a hold token verifies as none of the other three.
- §4 token inventory, one row: Agent hold token (flag-gated, SEC-17), HMAC compact, HKDF label `qcms/agent-hold/v1`, lifetime the admin session's absolute lifetime.
- "Draft previews never leave the admin", one more paragraph: the preview is also the one caller that compiles a question definition from its own request body; it stores nothing, the entries are checked by `checkQuestionDefinition`, capped at 25, and never logged.
- §8d "Verified by" and the §10 row: the new test files (section 4.7).

**Also:** the glossary entry for Proposed question, `docs/agent-authoring.md` section 4 ("The agent builder"), `prompts/system/17-the-assistants-own-screen.md` and the `propose_plan` tool text, with `pnpm prompts:generate`.

### 4.6 API and contract changes

- `PreviewDraftBody`: optional `proposed`. Additive; the OpenAPI document and its test follow.
- New route `POST /admin/forms/{id}/draft/proposed/card`, with a `ROUTE_POLICIES` row (`form: write`) and gate M's matrix files.
- New module `apps/api/src/features/agent/hold-token.ts`.
- Agent turn: the `held-proposal` event, the builder fact carrying a held proposal back, the placement argument on builder library steps, the edit tools' refusal.
- A second mint site for edit tokens, bound to the hold token's placements.
- No change to `@roonga/qcms-core`, the compiler, the database, the portal or any `question.*` route. No migration.
- `packages/create-qcms-app` templates through `pnpm qcms:sync-templates`. A changeset for `create-qcms-app`.

### 4.7 Tests

- **Vitest, API:**
  - `hold-token.test.ts`: tamper, expiry, another user, another form, a changed definition, a changed placement, a reordered step list.
  - Preview with `proposed`: renders a new question on its step; an entry that fails `checkQuestionDefinition` refused; more than 25 refused; a create entry whose id exists refused; nothing written to any table; the body absent from logs.
  - Strict paths: publish, `validateDraft` without the option and the propose tool's verdict never read a request's `proposed`, and a draft pinning an unsaved id still reports `DANGLING_QUESTION_REF`. A test pins that only `makePreviewDraftHandler` passes request-supplied `pending`.
  - Save-card route: a valid hold returns a card that runs nothing; each refusal writes and mints nothing; the rate limit; the flag off.
  - Injection script: a turn told to save, publish or skip the card yields a held proposal at most, and no row exists until Confirm.
  - Provenance: one `question.*` row per confirmed step, one `draft.question` row per placement, none for propose, preview, replace or discard.
  - Key-set and parity tests: the held proposal adds no action kind and widens none.
  - Vocabulary and sentinel walks cover the held-proposal fact.
- **Vitest, admin:** the overlay (placement, clamp, a missing step), the held-proposal store bound to the user and form and cleared at sign-out, the save bar's states, the marker's text.
- **Playwright (`apps/admin/e2e/`):**
  - Propose three questions: no card, all three in the preview with the badge, the library screen still empty.
  - Change one by asking again: the preview follows, no card, no library write.
  - Save to library: one card listing three steps, Confirm, three library drafts, three applied edits with Undo, badges gone.
  - Cancel on the card; Discard all; Publish with a held proposal; Exit with a held proposal; reload keeps it; a second tab does not see it.
  - axe over the badge, the bar, the card dialog and both leave dialogs, in light, dark and high contrast.
- **Forced run (D)** for the integration tests, and **M** for the new route.

### 4.8 UI checks

The "UI changes" rule as given in this assignment. It is not on `origin/main` at `2bcc1209`, so the work order restates it.

- **Local hot-reload dev server:** the admin and API dev servers on the lane's seat, with the agent flag on and the fake model, so each state is reachable without a provider key.
- **Hands-on browser check on the PR head:** the whole of 4.2 by hand, plus each row of 4.4 that has a screen state.
- **Design consistency:** the badge, the bar and the dialogs use existing tokens and components (the card dialog, the edit rows, the status badge), are checked against the design system showcase, and any ruling is mirrored into the design system in the same turn.
- **e2e:** the Playwright journeys in 4.7, through `verify:browser:detached`.
- **Responsive:** 375, 639 and 641, 1023 and 1025, and 1280. At each: the bar does not cover the composer, the badge does not overlap the field label, and the dialogs fit. The preview pane's own device presets are checked separately from the admin viewport.

## 5. Decisions for the Code Owner

1. Which option? Recommended: **A**.
2. Accept that a rule cannot name a proposed question until it is saved? Recommended: **yes**, and revisit with B if it disrupts.
3. Cover changes to existing library questions as well as new ones? Recommended: **yes**, all three library kinds, since the mechanism is the same.
4. Where is the decision asked for? Recommended: **a save bar at all times, a dialog before Publish and on leaving**.
5. May a proposal token be minted outside a model turn, from a hold token? Recommended: **yes**. Without it a deferred Confirm past 10 minutes needs a fresh turn and a provider call.
6. How long may a proposal be held? Recommended: **the admin session's absolute lifetime, in the tab only**.
7. Is a proposal that is never saved recorded anywhere? Recommended: **no row**, as for a card left alone.
8. Does Open preview show proposed questions? Recommended: **no**, the stored draft only.
9. One task or two? Recommended: **one**, 122, dispatched after PR #1417 merges. Splitting API and admin is possible if the lane runs long.
10. Human gate? Recommended: **the design gate** (badge, save bar, save card, leave dialogs on the Agent Builder canvas before dispatch) **and a hands-on walkthrough on the PR head before the merge queue**.

## 6. Sources

- No external documentation was relied on.
- Repository: `docs/adr/admin.md` (ADR-19, ADR-25), `docs/adr/core.md` (ADR-02), `docs/SECURITY_DESIGN.md` (§4, §8d, §8e, "Draft previews never leave the admin"), `docs/agent-principle.md`, `plan/agent-builder-decisions.md` (Q13 to Q22), tasks 111, 112, 114, 115 and 116, `apps/api/src/features/forms/handler.ts`, `apps/api/src/features/agent/`, `apps/admin/components/agent/`, `apps/admin/components/forms/builder-*.tsx`.
