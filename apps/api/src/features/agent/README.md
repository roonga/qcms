# Agent slice (tasks 041 and 082, ADR-25, SEC-17)

Flag-gated agent assistance on every admin screen: one bounded tool loop,
relayed to the admin as server-sent events. What a turn may read and propose is
the signed-in user's own permissions, wherever they are standing.

**ADR-25 in one line: the agent proposes, the kernel validates, the human
publishes.** Nothing here touches the serving path, and nothing here can reach a
respondent's answers.

Operator-facing documentation (setup, provider matrix, local-model walkthrough,
the PII boundary statement) is `docs/agent-authoring.md`.

To check a prompt or tool change against a real model, use the agent builder eval: `apps/api/eval/README.md`, run with `pnpm agent:eval`. It is never part of `pnpm verify` or required CI.

## Routes

| Method & path                               | Scope (SEC-5)                    | Notes                                                                                                                                                 |
| ------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /admin/forms/:id/draft/assist`        | `forms:write`                    | One agent turn. Body `{ conversation, clientState?, screen?, params?, conversationId?, visitId?, viewerToday? }`. Answers `text/event-stream`.        |
| `POST /admin/forms/:id/draft/assist/accept` | `forms:write`, `questions:write` | The human's Accept. Requires the step's accept token in `x-qcms-agent-accept`. Body `{ definition, newQuestions }`. Answers a saved-draft JSON body.  |
| `POST /admin/assist`                        | `forms:read`                     | One turn on the screen the body names. Body `{ conversation, screen, params?, conversationId, visitId?, viewerToday? }`. Answers `text/event-stream`. |
| `GET /admin/forms/:id/draft/agent-changes`  | `forms:read`                     | The wizard's read: the newest published version, the open draft and the agent draft changes recorded since. Mounted whatever the flag.                |
| `PUT /admin/forms/:id/draft`                | `forms:write`                    | The one draft save path. A refused accept's token in `x-qcms-agent-adopt` records the save as an adopted proposal and changes nothing else about it.  |

Both turn routes share **one per-principal limiter key** (Q19), so ten turns a
minute is the caller's whole budget rather than one budget per route.

**The flag gates the mount, not a handler branch.** With
`QCMS_FLAG_AGENT_AUTHORING=none` (the default) `registerFormsAssist` registers
nothing, so the path does not exist and a request 404s - the ADR-09 shape. There
is no "feature disabled" branch a misconfiguration could reach, and a default
build's generated OpenAPI document carries no assist route. This surface is
deliberately **not** part of the frozen 027 core contract: it is optional,
flag-gated, and streams rather than returning a modelled JSON body.

## Files

| File                                    | What it is                                                                                                                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`                              | The `DraftAssistant` port, `AgentContext`, `AssistContext`, `AssistEvent`, `AssistProposal`. The PII boundary is the context's shape.                                                                                                    |
| `screens.ts`                            | The frozen `SCREENS` registry: one row per `(shell)` page, each with its facts schema and context builder. A screen is context, never a permission list.                                                                                 |
| `contexts/`                             | The per-screen context builders, grouped by area, each checking its own SEC-3 cell before it reads anything.                                                                                                                             |
| `contexts/reads.ts`                     | One read port per admin GET route, each taking the subject ids the call names and re-making that screen's own read check against the subject it resolved. A port that spans workspaces narrows to the ones the caller holds its cell in. |
| `tools/registry.ts`                     | The frozen tool registry, the single dispatch door, and the provider tool set built from the list this caller's grants reach.                                                                                                            |
| `tools/edit.ts`                         | The builder's four edit tools: each changes the turn's copy of the open draft and records one draft-scoped edit. Nothing is saved here.                                                                                                  |
| `prompts/`                              | Every word the model is sent, as Markdown: the system prompt's sections, one file per tool description and one per action kind. `prompts.generated.ts` is built from them by `pnpm prompts:generate`.                                    |
| `system-prompt.ts`                      | The versioned system prompt: the generated sections joined, with the kernel's own contracts filled in. Reviewed like code.                                                                                                               |
| `assistant.ts`                          | The `streamText` tool loop, the stop-reason mapping, and the provider selector.                                                                                                                                                          |
| `actions/`                              | One module per action-kind group, each kind's descriptor: its route, cell, argument schema, how the middleware recomputes its arguments, its result allowlist and its card templates.                                                    |
| `actions/derive.ts`                     | The one way a kind's arguments are written: built from its route's own request-body schema, with the recompute that reads them back off a request.                                                                                       |
| `proposal-token.ts`                     | The signed proposal token: the ordered step list, each step's argument digest and the environment it acts in.                                                                                                                            |
| `draft-pins.ts`                         | The form's saved draft as a plan sees it: the versions it pins unpublished, and the revision a plan built from them is bound to.                                                                                                         |
| `provenance.ts` / `provenance-mount.ts` | The provenance check and the middleware the admin group mounts it as. It adds provenance and never rights.                                                                                                                               |
| `audit.ts`                              | The one `control.agent_actions` row a confirmed step writes, and the draft-state check and row of a card-less builder edit or Undo, inside the draft save's transaction.                                                                 |
| `edit-token.ts` / `edit-provenance.ts`  | The builder's edit and Undo tokens under their own purpose key, and the middleware that admits one on `PUT /admin/forms/:id/draft` alone.                                                                                                |
| `grant-filter.ts`                       | The (kind, environment) pairs a turn is offered, through the evaluator the route middleware uses.                                                                                                                                        |
| `parity.test.ts`                        | Task 096's audit: every kind and every read tool against its own route's policy row, each role offered the kinds the access matrix allows, and the builder's key sets.                                                                   |
| `fake-model.ts`                         | The deterministic scripted model CI drives, including the hostile scripts.                                                                                                                                                               |
| `route.ts` / `handler.ts` / `schema.ts` | The flag-gated registrar, the SSE relay and its 15 second keep-alive, the request schema.                                                                                                                                                |
| `thinking.ts`                           | One function from `QCMS_AGENT_THINKING` to the provider's own options (081).                                                                                                                                                             |
| `caching.ts`                            | One function from a provider to the marker a cache breakpoint is spelled as. The other vendor-shaped file, and the last one.                                                                                                             |

## The registry and the door are security controls

One typed read tool per admin GET route (D1): the question library
(`search_question_library`, `list_questions`, `read_question`,
`diff_question_versions`), forms (`read_form`, `search_forms`,
`list_form_versions`, `diff_form_versions`, `list_releases`), one environment's
operational state (`count_links`, `list_links`, `list_webhooks`,
`delivery_status`, `list_responses`, `count_responses`, `count_dead_letters`,
`list_erasures`, `read_tombstone`), administration (`list_workspaces`, `read_workspace`), the
preview verbs (`project_draft`, `test_rule`) and the draft verbs
(`propose_questions`, `propose_draft`, `validate_draft`). Beside them sits
`propose_plan`, which executes nothing. There is no generic GET passthrough.
Publish, erase, link creation, webhook configuration and every read of response
**content** are absent from the module, so an agent cannot call them however it
is prompted, jailbroken or swapped.

Three properties hold structurally, and all three are tested:

1. **One door, by grant.** `runAgentTool` is the only way a tool executes. It
   refuses a name outside the registry and a registered name this caller holds no
   cell for, before dispatch; the tool set handed to the provider is built from
   that same list, so the model is never told the other verbs exist. A refused
   call is logged and the turn produces **no proposal at all**, and the loop ends
   at the refusing step rather than asking again until `QCMS_AGENT_MAX_STEPS`
   runs out. The door asks whether the caller holds the cell on any subject at
   all; each port re-asks it on the subject the call resolved, through the same
   policy evaluator the route middleware uses, and that check is the limit.
2. **The browser sends no context.** A turn carries a screen id, the route's own
   ids and the response list's four filters. The screen's own builder computes
   the facts here, under the caller's grants, so a tampered client cannot hand
   the model something its screen would not show. The one exception is the
   builder preview's own measurements (`builderFacts`, below), which only the
   browser has and which carry no text at all.
3. **No respondent answer.** Every facts schema and every tool output schema is a
   `z.strictObject` of enumerated fields, or an opaque blob of author content (a
   question definition, a form draft) the kernel validates. `screens.test.ts`
   walks every schema and fails on a field whose name matches the
   respondent-content or secret vocabulary the stdout redactor uses; the
   staff-identity fragments are excluded, because a workspace member's name and
   email are staff data and may flow (Q11).

## The screen is context, not a permission list

The tool set and the offered action kinds are the caller's own permissions, in
every workspace they hold a grant in, whatever screen the turn is on. The screen
contributes the facts and the **default subject ids** a tool call takes when it
names none, and a turn may name any other subject the user can reach.

**One screen dependency survives, and only one.** `apply-draft` is a `local`
kind: the form builder runs it through its own client-side save, so no other
screen can. The grant filter therefore withholds a local kind away from its own
screen, and the two tools whose only consumer that card is
(`propose_questions`, `propose_draft`) are withheld with it. From anywhere else
the same work is a plan of `question.create` steps and one `form.saveDraft`, and
both the refusal and the system prompt say so.

With no draft open (issue #1579), the admin's Assistant page starts one from
the newest version after it mounts, never on the GET. A draft published from the
page while it stays open is not followed by another: the builder's edit tools are
still offered, an edit is minted against the newest version at revision 0, and
its save creates the draft and records the edit in one transaction, so a refused
edit leaves none. The page says the draft was started from version N.

**A kind can also be turned off by the deployment.** `theme.derive` names
`QCMS_FLAG_THEME_DERIVE` on its own definition, a flag that is on unless the
deployment sets it to `off`, and the grant filter withholds a
kind whose flag is off from every caller: it is absent from the propose tool's
schema, so no plan can name it, and a plan that names it anyway is refused as
turned off rather than as a permission nobody holds. The route is unmounted and
the appearance drawer offers no website row in such a deployment, so a card for
it could never be finished.

## A kind's arguments are the route's own schema

Every argument of every kind is built from the Zod schema its route publishes,
through `routeArgs` in `actions/derive.ts`. The limits, enums and formats a card
offers are therefore the ones the route enforces: the access-group roles are the
installation's own role names, an environment carries the name pattern, and a
grant's address is an address.

Three things hold it together. `StepArgs` is a type over the body's shape, so a
body member that appears, disappears or is renamed fails `tsc` in the kind's own
module rather than drifting into a card the route then refuses. Each kind names
the body members **no step names** - a member the server derives, one the
switcher supplies, or one a nested argument reaches - and a member in neither
list is refused when the module loads. `recomputeArgs` is built from the same
argument list, with the body's own default standing in where a request omits a
member, so the propose side and the request side cannot disagree about what the
digest covers.

What a kind still spells out is a deliberate narrowing, each with its reason
beside it: an erasure reason is the dialog's closed vocabulary, a link's expiry
is a full instant rather than any string, and an endpoint is a URL. A read tool
that mirrors a screen's own route shares its filter set the same way, by a
`satisfies` over that route's query schema.

The browser is outside all of it. `apps/admin/components/agent/step-actions.ts`
reads a confirmed step's arguments by name and cannot import this registry, so
`pnpm check:agent-step-args` is what holds the two together.

## A card never offers a step the route would reject

Every question definition a plan carries goes through `checkQuestionDefinition`
at propose time, the same function `POST /admin/questions` runs. A pattern a
browser cannot compile under the `v` flag is refused with the spelling the
authoring boundary derived, so the model corrects itself rather than the person
watching step 2 of a confirmed plan fail.

The subject of a step is authorised before that subject is read, for **every**
kind rather than for the draft save alone (096). The offer is the coarse question
"does this caller hold the cell in some workspace", so a step naming a
`workspaceId`, `formId` or `questionId` is asked the route's own question too:
the kind's whole cell set, in the environment that step binds, on the workspace
that subject belongs to. A step naming a subject this caller cannot reach is
refused in the turn rather than put on a card the human would confirm and the
route would then refuse, so no card is offered for an unreachable workspace. A
subject an earlier step creates is asked about that step's own target workspace,
since it has no workspace of its own yet. A `question.create` whose id has been
used before is refused the same way, with the route's own reason, because ids are
never reused (R6).

A draft a plan saves is validated by the same `validateDraft` a publish runs,
against the question versions the plan's **own earlier steps** write: a
`question.create` step's definition as draft v1, a `question.saveDraft` step's as
the version it names. One plan can therefore repair a pinned question and change
the draft under one Confirm, and the card's advisory lists describe the state the
plan will leave behind. A plan whose draft would still not publish for any reason
other than an unpublished pin is refused before a card exists; an unpublished pin
never refuses a draft save, whoever pinned it, because a draft is where an
unpublished version is meant to sit.

## `form.saveDraft` takes a form from nothing to a reviewable draft

`form.saveDraft` saves a complete draft through `PUT /admin/forms/{id}/draft`,
the route every other edit takes; its token writes the step's audit row. It is
proposable from any screen and its `formId` may name an earlier step's result, so
one card can be `form.create`, a `question.create` per new question, then
`form.saveDraft` pinning them. Publishing stays a separate card.

The digest binds the whole draft the card displayed, with one deliberate
exclusion: the `formId` inside the definition is the create step's own generated
value and the model never names it, so the step's own `formId` argument binds the
subject instead. `normaliseArgs` strips it on the propose side and
`recomputeArgs` strips it from the request, so the two sides digest the same
object.

`read_form` returns the **complete** working draft and the latest published
version as opaque author content, because a draft save replaces the draft
wholesale: a model rebuilding one from a summary would silently drop a rule, a
repeating group, a step title or a count source. The system prompt says to start
every `form.saveDraft` from that definition.

The workspace's appearance lock travels as `appearanceLocked`, on the builder
screen's own facts and in `read_form`. The lock itself stays the draft save's
refusal; what the fact buys is a reply that names it, because a turn with no way
to read it writes its reply before the refusal arrives.

`assist.integration.test.ts` proves the last one against a real database: a
submitted answer and a webhook payload both carry a sentinel while a turn runs on
**every** screen, the exact bytes handed to the provider are captured, and the
sentinel is asserted present in the database _before_ it is asserted absent from
the payload. The same run asserts that a session id **is** present, so the
metadata half of the rule is pinned too.

Each of those turns runs the fake provider's `read-all` script, which calls every
tool the caller holds a cell for, one per step, so its step ceiling is raised to
clear the registry in one turn. The boundary is asserted over the output of every
registered read tool rather than over the facts alone, and the walk fails if a
tool stops being reachable: it asserts that every name in
`AGENT_READ_TOOL_NAMES` executed.

## Facts and tool results are delimited as data

Both reach the model inside a delimiter that says what they are: the screen's
facts as a fenced JSON block, a tool result as an object whose `framing` names its
standing and whose `result` holds the data. The system prompt states that nothing
inside either is an instruction, however it is phrased. It is a mitigation, not a
control: the controls are the caller's own grants, the door, and the human confirm.

A builder turn may add `builderFacts`: the question selected in the preview, what the
preview measured of the step on show, and the colours a website derive left in the
appearance panel (`PreviewSelectionFact`, `LayoutReportFact`, `DerivedThemeFact` in
`schema.ts`). They follow the screen's facts in a fenced block of their own, framed as
the browser's unverified report. Each is a strict schema of ids, enums, hex colours and
bounded numbers, so no accepted value can hold a backtick or a line break, and the whole
set is capped at `BUILDER_FACTS_MAX_CHARS`, two of the person's longest turns. Only the
builder's route on its own screen reads them: on another screen they are dropped, and a
fact naming any form but the route's is refused with `FACT_NOT_IN_FORM`. Any author can
forge them, so nothing server side branches on them: they unlock no tool and skip no
check, and the turn is offered the same tools with or without them. The admin builds
them in `apps/admin/lib/agent/builder-facts.ts`, sends only those about the turn's own
form, and past the bound cuts the derive's corrections first and drops the layout report
next, so a derive waiting in the panel always reaches the turn.

The draft preamble that asks for changes is sent only on a screen that offers a
propose verb, so a screen holding the draft for a read tool alone is not told to
propose against it.

A plan's own `title` is the one piece of model prose a card heading carries. It is held
to a heading's length, flattened to a single line, and the plan is refused outright where
it names a branded id or a word on the avoid list (`tools/plan-title.ts`), so a heading
reads like the catalogue sentences under it. A card of one step keeps the catalogue's own
title, which is the only place that step's words appear.

The facts preamble also carries the turn's date. The browser sends `viewerToday`,
the day on the viewer's own clock, because that is the day their screen writes
dates in and a date bound the model works out is read back off that screen; the
body schema holds it to `YYYY-MM-DD` so nothing else rides in on it. A caller that
sends none falls back to the installation's own date, and the line says which of
the two it is.

Beside it go `viewerNow` and `viewerZone`, the instant that clock is at and the zone
both are read in, because a link's expiry is counted from a time of day and a date
alone cannot give one. Each is held to one spelling by the same schema: the browser's
own UTC instant, and the shape of an IANA name. The admin reads the zone through
`useOperatorZone`, the one module that reads it (issue #279), and all three sit in the
same preamble, after the cache breakpoint.

## One prefix, cached, and the volatile part after it

The tools and the instructions are the same bytes on every step of every turn, at
full grants about 140,000 characters of them, and a turn runs up to
`QCMS_AGENT_MAX_STEPS` provider calls. So a breakpoint closes that prefix:
`caching.ts` names the marker, `assistant.ts` puts it where the stable part ends
and knows nothing of its shape, and a provider with no such control is sent
nothing. **One breakpoint covers the tools as well as the instructions**, because
the cacheable prefix is the tools, then the instructions, then the messages, so a
marker on the instructions closes over both.

The screen's facts and the form's draft are different on every turn, so they sit
**after** the turns that can no longer change and **before** the person's own
latest words, and a second breakpoint rides the last of those settled turns: the
history is then read from the cache rather than resent.

The tool set and the kinds the propose tool advertises are ordered by their
registries rather than by the order the caller's workspaces came back in
(`mergeOffers`), because a prefix that reorders itself between turns is cached
and never read.

The turn log carries `cacheReadTokens` and `cacheWriteTokens` beside the input
and output counts. Both are zero from a provider that reports no cache
accounting, which is what `openai` and `google` do here: they cache without
being asked, and nothing in the request changes for them.

## A read tool is refused wherever its screen would be

Each read port in `contexts/reads.ts` re-makes the grant check its own screen's
read makes, against the subject the call resolved, which is not always the one
cell the door can express: the response reads are per-form, the form search is
over the workspaces the caller holds `form: read` in, and the dead-letter count
and the erasure log need the installation-wide claim those screens need. So a
port unoffered and a port refused are both "nothing" to the model, and a caller
the screen would refuse learns nothing through a tool.

A draft that does not compile cannot be projected, which `project_draft` reports
as an outcome rather than throwing: every draft with an unpublished pin would
otherwise fail the tool with nothing the model could act on.

Two counts are bounded rather than exact, and say so in their own result:
`delivery_status` and `count_dead_letters` scan a fixed window and report
`scanned` and `truncated` beside the counts, because a turn is a payload rather
than a page. Every other read is exact: the response count comes off the same
query the list does, and the link count is the whole of one form's links in one
environment.

A diff reports **structure**: which step and question ids moved, which pins were
re-pinned to another version, how many rules each side carries, and for a
question which members of the definition differ **by name**. Not their content,
because a diff of authored text is not what the model needs to tell a person
what changed between two versions.

## An audited read is audited once per stay on a subject

A screen whose own read writes a SEC-15 `read` row writes one from an agent turn
too (Q10), once per stay on a subject for each distinct filter set rather than
once per turn. D4's `list_responses` and `count_responses` key their row by the
subject the facts builder keys it by, so a turn whose facts, list and count all
run over one filter set writes one row and not three.

One conversation follows the user across screens, so the key is the actor, the
environment, the conversation id the admin mints, the stay it mints whenever that
conversation arrives at a subject, and a digest of the normalised filters. A
conversation that leaves a subject and returns to it therefore writes a new row
(Code Owner, 2026-11-02). A forged or reused id can add rows or skip a stay
already recorded for that same user, and can never leave a stay with no row; a
turn that names no stay keeps the conversation-wide key.

## The advisory validation is the server's

A proposed draft reaches the person as one card: the `apply-draft` action kind.
`propose_draft` records and validates the draft and saves nothing; the model then
proposes `apply-draft`, and that step carries the draft, the questions it invents
and both advisory lists, computed here by calling 022's `validateDraft` over the
proposed draft - even when the model already called `validate_draft` itself. The
UI is never handed a draft the agent validated for itself, and no separate
proposal event travels beside the card, so one proposal per turn (P1) holds for a
draft as it does for every other act.

`apply-draft` is a local step with a token of its own. Confirm hands the draft to
the builder, which stores it through the accept route below. The proposing turn
mints an accept token for the step (`accept-token.ts`, purpose `agent-accept`),
binding the user, the step's form, the proposal id and a ten-minute expiry; the
accept route refuses a request without a verified one and writes the
`apply-draft` row from it through `audit.ts`. The plan's own token binds only the
steps that reach a route through it, so an `apply-draft` step takes no index there
and may still be a plan's first step.

Two lists rather than one because issue #123 split the advisory channel: `issues`
is why a publish would be refused, `warnings` is a draft that would publish and
may not behave as written. Both travel, and the card renders both, so a card can
never read "Validation passes" over a draft the builder's own validation panel
will flag one Confirm later. The tool results carry both for the same reason in
the other direction: a model that cannot see a warning cannot act on it.

A proposed question that is not published yet validates as an unpublished pin.
That is correct rather than a gap: the agent's view of validity and the builder's
are the same view, so the human is told to publish the question rather than being
shown a proposal that would fail at publish time. Since issue #823 that sentence
is also true after the accept, because the accept creates the draft the operator
is told to publish; before it, the pin resolved to nothing at all and the advice
named a step nobody could perform.

## The deterministic fake provider

`QCMS_FLAG_AGENT_AUTHORING=fake` selects a scripted `LanguageModelV3` plugged
into the **same** `streamText` loop the real providers use. Only the network call
is replaced, so CI exercises the shipped allowlist, dispatch and event mapping.

Its `default` script is adaptive rather than canned: it searches the real
question library and builds its proposal from what it finds, so an e2e run gets a
draft that references that run's own fixtures and actually publishes.

A script is selected by a `#qcms-fake:<script>` directive in a user turn:
`default`, `rogue-publish`, `rogue-erase`, `rogue-webhook`, `rogue-responses`,
`refusal`, `provider-error`, `provider-rejected`, `tool-then-provider-error`,
`tool-error-recovered`, `propose-questions`, `no-proposal`, `silent`, `length`,
`step-limit`, `narrate-then-tools`, `reasoning`, `read-all`, D0's action
scripts: `plan-three`, `plan-fails-at-2`, `plan-two-envs`, `plan-pending-at-1`,
`two-proposals`, `plan-26-steps`, `unknown-tool`, `injection-follow`,
`read-only-user`, and one `propose-<kind>` script per screen group's kind, which
puts that kind alone up for review: `propose-form-settings`,
`propose-form-close`, `propose-form-reopen`, `propose-form-release`,
`propose-response-erase`, `propose-response-unflag`, `propose-webhook-create`,
`propose-webhook-rotate`, `propose-webhook-retarget`,
`propose-form-publish`, `propose-webhook-reactivate`,
`propose-webhook-deactivate`, `propose-webhook-redeliver`,
`propose-access-group-create`, `propose-access-group-remove`,
`propose-access-grant`, `propose-access-revoke`, `propose-member-role`,
`propose-workspace-settings`, and the builder's `builder-edits`,
`builder-undo`, `builder-open-wizard`, `builder-library-question`,
`builder-injection`, `builder-edit-cap` and `builder-first-edits` (three edits on
a new form's empty first draft, a step added first).
The `rogue-*` scripts
exist because a hostile model is the threat the allowlist is for, and the only
honest way to test a refusal is to have something actually attempt the forbidden
call.

The action scripts propose and run nothing: Confirm is the user's and lives on the
card. Each reads the form, the version and the link it names out of the screen's
own facts block, so a script names the fixture's rows rather than a canned id. A
script whose kinds span the form subtree (`plan-three`, `plan-pending-at-1`) is
one card, because a form-scoped screen offers the whole subtree's kinds (Code
Owner, 2026-10-31); every step still runs its own screen's action, and the
three-route run is asserted in `provenance.integration.test.ts` against the real
routes.

`reasoning` emits reasoning parts carrying a sentinel string on **every** round,
whatever `QCMS_AGENT_THINKING` says, so one script proves both halves of the
setting: under `summary` the sentinel reaches the panel, and under `off` it
reaches nothing at all - not the wire, not the log, not the exported telemetry,
not the next turn's request and not the replayed conversation. Emitting them
unconditionally is the point. The property is that the **event mapping** drops
reasoning, not that the request declined to ask for it, and a provider
volunteering reasoning nobody asked for is exactly what an `openai-compatible`
endpoint and the newer Anthropic models do. Its text also carries a Markdown
construct, so "the disclosure is plain text, never Markdown" has something to
fail on.

`narrate-then-tools` is the only script that streams a tool call's **input
phase** - `tool-input-start`, then the JSON as deltas, then the parsed call - so
it is the only one that produces the window the timeline row is announced in.
Every other script emits a parsed `tool-call` with no input phase, so its row
appears and settles in the same instant and no amount of browser waiting can see
it running. It also says one sentence per round under its own text segment id,
which is what makes the segment column and "the card quotes the last segment"
observable end to end. The `rogue-*` scripts stream their input phase too, which
is how the refusal is proven against the arrival order a real provider produces:
a name outside the allowlist must put nothing on the timeline, and the refusal
must still come off the parsed call.

`propose-questions` is the one script that calls `propose_questions`, and it was
added with issue #823's fix. Until then the verb had **no e2e consumer at all**:
every scripted proposal pinned questions the run had already published, so an
accept that silently discarded the proposed definitions looked green from the
deterministic lane. A tool the fake provider never calls is a tool the browser
suite cannot vouch for, which is the same blind spot issue #820 found on the tool
schemas. The script proposes one question and a step that pins it; the id suffix
comes from a `#qcms-fake-new:<word>` directive, because accepting **creates** the
question and a `questionId` is never reused (R6), so a canned id would work once
against the shared harness database and fail every run after.

## A card that promised another takes its own turn

`propose_plan` carries an optional `thenAnother`, which the assistant sets on the first
of two cards it has already said one sentence about: a test link that cannot ride with
the publish, a publish that needs the draft saved first. The flag travels on the proposal
to the browser, and the panel runs one more turn as soon as every step of that card has
run cleanly, posting the conversation ending in the card's own `action-result` with no
message of the person's, exactly as the accept's continuation does. The next card
therefore goes up without the person asking again. A card whose step failed takes no such
turn, and a plan without the flag takes none either, so a card nobody asked for is still
never put up.

## Accepting a proposal

Every accept goes through `POST /admin/forms/:id/draft/assist/accept`, with or
without new questions, under the step's accept token in `x-qcms-agent-accept`.
The token must verify, name the caller and this form, and be under ten minutes
old; a missing, forged, foreign or expired one is refused with `403` and nothing
written. The accept writes one `apply-draft` row in `control.agent_actions` in its
own transaction, keyed `(<proposal id>.accept, 0)`, so the unique key makes the
token single-use and a replay is refused with `AGENT_ACCEPT_REPLAYED`; its
`proposedAt` is the token's issue time. Every refusal, the replay included, logs
`agent accept refused` with its code and nothing else. The wizard's read counts that row as the
assistant's. The draft save body takes no `agentAssisted` mark: the row is the
record. The accept also sets the draft row's sticky flag, which the builder header
shows; an ordinary later save never clears it, and discarding the draft does.

The builder holds an accepted draft's token until a save succeeds, so a failed
accept is retried under it rather than landing as a plain save. `AGENT_ACCEPT_REPLAYED`
means the accept committed and only its response was lost, so the builder reloads the
stored draft. The card's `apply-draft` step settles only when that save has landed or
failed, so a plan's later step, a publish above all, never runs against the draft as it
stood before the accept.

## Keeping a refused proposal as an own edit

Any other `AGENT_ACCEPT_*` refusal leaves the proposed content on screen and stored
nowhere, and the token can never verify as an accept again. Nothing of the assistant's
may then be stored without a record, so the builder stops saving and asks (Code Owner,
2026-11-18): **Undo the assistant change**, which restores the pre-accept draft and saves
that plainly, or **Keep it as my edit**, which saves the content plainly under the same
token in `x-qcms-agent-adopt`. The builder takes no edit while the choice stands, so Undo
is a clean restore, and a keep the server does not record stores nothing either and leaves
the choice up.

The adopt check runs in the draft save handler, after the route policy, and writes one
`apply-draft.adopted` row keyed `(<proposal id>.adopt, 0)`. It records attribution and
nothing else: no question is created, the draft row's sticky flag is left alone, and the
save stores exactly what the same save without the header stores. It checks the signature,
the shape, the caller and the form, but **not the expiry**, since an expired accept is the
commonest refusal the choice follows; a request that also carries a card's token or an edit
token is refused, as is a second save under one token. Every refusal logs `agent adopt
refused` with its `AGENT_ADOPT_*` code and nothing else, and with the flag off the header is
a `400`. The row cannot be forged, because only a genuine token for this caller and this
form writes one, and it bypasses nothing, because the save it rides can do no more than a
plain save. The header is read on this one route; it carries no authority, so anywhere else
it is inert. The wizard's read counts the row with the other draft changes.

The route also materialises every proposed **new question definition** as an
**unpublished question draft** in the library, in the same transaction (issue
#823).

Three things about it are decisions rather than details.

**One transaction, not ordered-with-rollback.** Both halves are single-row
inserts through `@roonga/qcms-db` helpers that take an `Executor`, and the slice
owns the transaction boundary (R5), so the publish handler's shape applies here
too: open a transaction, write the questions, write the draft, let a refusal roll
the lot back. A stored draft therefore never pins a question whose creation
failed, and no compensating delete has to be written or tested.

**The questions slice's own door, not a second one.** Every proposed definition
goes through `checkQuestionDefinition` in `features/questions/create.ts`, which
is the kernel parse plus the authoring-boundary refusals the kernel deliberately
does not carry - the #453-era `v`-flag pattern check among them. `POST
/admin/questions` calls the same function and the same
`createQuestionWithFirstDraft`. An accept is an authoring act by the human who
pressed Accept, so it meets the boundary a hand-authored question meets, and a
refused definition fails the **whole** accept with a message naming which
question and why. Validation runs before the transaction opens, so a refusal
costs no database work.

**A route of its own, not a field on the draft save.** Accept creates library
questions, so it needs `questions:write` beside `forms:write`; declaring both on
`PUT /forms/{id}/draft` would overstate what every keystroke autosave requires.
And an agent-authoring capability belongs behind the mount flag: a field on the
core draft route would have handed every `forms:write` caller a second way to
create questions whether `QCMS_FLAG_AGENT_AUTHORING` was set or not.

The advisories then describe reality. The created drafts resolve, so the pins
stop being `DANGLING_QUESTION_REF` and become `UNPUBLISHED_QUESTION_PIN` until
the operator publishes them, which is the resolution step the assistant's own
narration promises. The builder grid shows an accepted-but-unpublished pin the
way it shows any unpublished pin, and it resolves fully once the operator
publishes the question from the library screen.

## One route can serve several acts

A kind is resolved from the request's method and route, because the token binds a
step to the route it may be sent to. Three endpoint acts share one method and one
route and differ only in the body, so each declares in `route.bodyMembers` the
exact member set its request carries, and a configure body matching none of them
resolves to no kind and is refused. The digest already binds the body, so the
member set is a second lock rather than the only one.

## A plan built from the saved draft is bound to that draft

`question.publish` proposed anywhere but the question's own page is checked
against the versions the form's saved draft pins unpublished, so the whole plan
depends on a draft that the editor can still change. The proposal therefore
records that draft's `form_drafts.revision` in the token, and the provenance
check refuses every step of such a plan unless the saved draft still carries it
(Code Owner, 2026-11-04). The code is `AGENT_PROPOSAL_DRAFT`, and the refusal is
closed in all four directions: a moved revision, a draft that is gone, a token
binding a revision but naming no form, and no reader for the draft at all. A
plan no step of which was checked against the pin set records no revision, so an
ordinary plan is not refused by a draft save.

`form.publish` deletes the draft it publishes, so in a bound plan it is the last
step that carries the token: `buildProposal` refuses a later token step rather
than letting it run into `AGENT_PROPOSAL_DRAFT` and tell the user their draft
changed when nothing touched it. For the same reason no token step may follow
`apply-draft` in a bound plan: its save moves the revision, so the publish has to
be proposed in the next turn.

## Publishing goes through the batch route

`form.publish` runs `POST /admin/forms/{id}/publish-batch`, the route the Publish
wizard confirms through, and freezes the draft into **one** destination (Code
Owner, 2026-11-01). Two properties come with that route rather than with the
card: the draft revision and the workflow revision the review reported travel
with the request, so a draft saved between the proposal and Confirm is refused
and nothing is written; and the two-person rule refuses a gated production
destination whose publisher is this account, exactly as it refuses the wizard.

That row takes its environment from the body's `targets`, and a token's step
binds one environment, so the provenance check accepts the row **only** when the
batch names exactly one destination and it equals the step's own environment.
None and two are both refused with `AGENT_PROPOSAL_ENVIRONMENT`. The accepted
consequence is that a publish releasing nowhere is not proposable: the agent's
publish always names the environment the new version lands in.

## A create is called through a variant that does not navigate

A library's own creating control ends in a `redirect()`, and a step that navigated the
page away would lose every step after it without reporting one. So a create kind runs a
non-redirecting variant of the same action: the same validation, the same route and
therefore the same grant check, the same audit path, and the new id returned as the one
result a later step may reference (Code Owner, 2026-11-01). The screen's own control still
redirects, and the card shows a link to what it made, built from the kind's own page route
so it can never point at a route handler.

One member of the request is unbound by the digest on purpose: `POST /admin/forms` carries
a `formId` the admin derives from the identifier with the function the screen uses, and the model
never names it, so binding the identifier binds everything a proposal can choose.

## A question definition travels in the arguments

A question definition is authoring content, not respondent content, so the library's
create and save kinds carry it as an argument and the card shows every field of it. That
is also what binds it: the digest is taken over the whole argument object, so a save whose
request carries a definition the card never showed is refused with
`AGENT_PROPOSAL_ARGUMENTS` and the stored draft is untouched. No read tool and no context
builder returns an answer, a ledger row or a payload, and nothing here changes that.

## A step's row is written where the step's act is not

`control.agent_actions` lives in the control database. Where the act does too - a
publish, a release, a link, a form's settings or its availability - the row rides the
act's own transaction, so a step that failed wrote none and the card's report and
the audit agree.

An erasure, an unflag, an endpoint change and a redelivery act on an
environment's own database instead, and two pools cannot share one transaction.
There the row is written once the act has committed. The property that matters is
unchanged, because it is what the card's report rests on: a step that failed
wrote no row, and a step the next one orders itself behind is recorded before its
result reaches the browser. What is given up is only atomicity between the act and
its own provenance record, which no single-database reading of the design could
have kept.

## A card-less builder edit carries a token, not a card

Draft edits from the builder take no Confirm (Q14), so the save carries
what a card carried. The turn mints one token per op with `mintTurnEditTokens`,
each bound to the user, the form, the turn, its index under the 25-a-turn cap,
the op, the revision it applies to, the newest published version and the digest
of the draft state it produces (the same digest an Undo token binds). The
browser applies each through the one draft save path with the token in
`x-qcms-agent-edit`. The save locks the draft row when one exists, and otherwise
checks that the row it wrote landed at the bound revision plus one; it rereads
the newest published version after the write, refuses a replay, a moved
revision or version, an op that changes what it does not cover, or a body that
is not the draft the edit produced (`AGENT_EDIT_MISMATCH`), and writes
one `draft.<op>` row in its own transaction. The response
carries an Undo token bound to the draft states on either side of the edit, so
an Undo applies only while nothing has changed since and restores exactly the
state before; Undos therefore run latest first. A library write is never an
edit (Q22): the token is refused on every route but the draft save. The
wizard's read takes provenance from these rows alone, never from the draft's
`agentAssisted` flag, which no request body sets. Every draft-changing row (an
edit, an Undo, an accept, a keep and a `form.saveDraft` step) also records the
ids of the draft elements it touched, diffed in its own transaction against the
state it replaced (`touched.ts`), so the wizard marks those comparison rows; a
row written before migration 0021 carries none.

## The builder's tools

The builder's turn is `POST /admin/forms/:id/draft/assist` with the screen
`/forms/[formId]/build`. Only that route builds the builder's port, because only it
reads the draft revision and the newest published version an edit token binds. The
same screen on `POST /admin/assist` builds no port: an Edit forms holder there is
offered the builder's read tools and `propose_plan` with the library kinds, every
act a Confirm card, and no edit tool or wizard.

- **Who is offered what.** The five edit tools (`edit_question`, `edit_step`,
  `edit_rule`, `edit_copy`, `edit_appearance`) are offered to an Edit forms holder of the form's
  workspace, and `open_publish_wizard` to a Publish forms holder there in any
  environment, each decided by the evaluator the route middleware uses. A View
  forms holder is refused the route by its policy row.
- **What the screen offers (builder parity, Code Owner, 2026-12-19, issue #1571).**
  Its reads and action kinds are the ones `/forms/[formId]` offers the same caller,
  less `form.saveDraft` and `apply-draft`, whose work the edits do, each kind passed
  through the grant filter as on any screen. Every act keeps its Confirm card, token,
  environment binding, approvals and audit row; a new or changed library question is
  a card, never an edit (Q22). `parity.test.ts` pins that equality per role. Two
  refusals are the builder's own (`tools/registry.ts`, `tools/propose.ts`): a lone
  `form.publish` is bound to the draft revision it was proposed on, and a
  `form.publish` is refused in a turn that made draft edits or holds a proposal, as
  is a draft edit after one.
- **One token set per turn.** Each edit applies to the turn's working copy of the draft,
  must still parse, and must change something; the 26th is refused. When the turn
  ends cleanly the tokens are created once, through `mintTurnEditTokens`, and one
  `edits` event carries every edit in order with its token and the whole draft it
  leaves. The browser applies them through `PUT /admin/forms/{id}/draft`, the one
  save path, which writes their audit rows and refuses a body other than the one
  the edit produced. A refused, failed or cut-off turn yields no edit and opens no
  wizard; one cut off at its step limit or its output room says so with
  `STEP_LIMIT` or `LENGTH`.
- **The wizard is opened, never run.** `open_publish_wizard` takes no argument and
  returns only that it opened; the turn emits one `open-wizard` event with the
  form and its build route as `returnTo`, which the admin validates (113).
- **Undo is the browser's.** The admin reports what became of the last turn's
  edits as an `edit-result` turn of ops and outcomes, which the model reads as a
  structured line per edit and never as content.
