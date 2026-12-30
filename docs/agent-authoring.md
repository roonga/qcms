# Agent-assisted authoring

**Status:** shipped · flag-gated, **off by default** · governed by **ADR-25** and `docs/agent-principle.md` · the control is **SEC-17**

QCMS puts a chat panel beside any admin screen. On the form builder it drafts a form for you: describe what you want, get a proposal, look at the diff, accept it into your draft, then publish it yourself. On every other screen it reads what that screen is about and proposes the acts that screen offers, one card at a time or as one plan.

The whole feature rests on one sentence, and it is worth reading twice:

> **The agent proposes, the human confirms.**

The agent in QCMS is just another operator, with fewer rights than it looks: it emits the same domain JSON a person's clicks emit, through the same validation, and every act it proposes runs as **your** act, through the screen's own control, under your own permissions, only after you press Confirm. Nothing about serving a form ever involves a model: the respondent path (`evaluateRules`, the stored compiled snapshot, the portal) is untouched and always will be (Project Goal §8, R7).

---

## 1. Turning it on

Nothing is required for a default deployment. `QCMS_FLAG_AGENT_AUTHORING` defaults to `none`, which means the assist routes are **not mounted at all** (a request 404s), no assistant button and no chat panel render in the admin, and boot requires no provider key.

To enable it, set three environment variables on the **API** process, and the flag on the **admin** process:

| Variable                                  | Where             | Required                                             | Meaning                                                                                         |
| ----------------------------------------- | ----------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `QCMS_FLAG_AGENT_AUTHORING`               | API **and** admin | yes                                                  | Provider id. `none` (default), `anthropic`, `openai`, `google`, `openai-compatible`, or `fake`. |
| `QCMS_AGENT_MODEL`                        | API               | yes when enabled                                     | The provider's own model id. QCMS never interprets it.                                          |
| `QCMS_AGENT_API_KEY`                      | API               | yes when enabled, unless the base URL is local       | Your provider key. Bring your own; QCMS ships none and proxies nothing.                         |
| `QCMS_AGENT_BASE_URL`                     | API               | required for `openai-compatible`, optional otherwise | Endpoint override: a gateway, a proxy, or a local model runtime.                                |
| `QCMS_AGENT_MAX_STEPS`                    | API               | no (default 8)                                       | Hard ceiling on tool-loop steps per turn.                                                       |
| `QCMS_AGENT_THINKING`                     | API               | no (default `off`)                                   | `off` or `summary`. Under `summary` the panel shows the provider's reasoning summary.           |
| `QCMS_RL_AGENT_ASSIST_WINDOW_MS` / `_MAX` | API               | no (default 10 per minute)                           | Rate limit per admin principal on the assist endpoint.                                          |

The admin app only needs the flag, and only to decide whether to render the panel. The **key never goes near the browser**: it lives in the API process's configuration, and the browser talks to the admin's own BFF route, which talks to the API, which talks to the provider.

**On the Compose stack** (`docker compose up`, `pnpm dev:up`), put the variables in the `.env` file beside `docker-compose.yml` and recreate the two containers with `docker compose up -d api admin`. The `api` service forwards all of them and the `admin` service forwards only the flag, so the key never enters the admin container. `.env.compose.example` carries a commented block to copy.

**Boot fails fast on a half-configuration.** Setting the flag without `QCMS_AGENT_API_KEY` (where one is required) or without `QCMS_AGENT_MODEL` stops the process with a message naming the missing variables. The message never contains a value, so a key you did set is never echoed into a log or a crash report (SEC-8).

### Rolling it back

Set `QCMS_FLAG_AGENT_AUTHORING=none` and restart. The routes disappear, the panel disappears, and nothing in any stored draft or published version depends on the feature having existed. Provenance marks on drafts remain and simply stop being added to.

---

## 2. Provider and model switching matrix

Switching provider or model is an environment change plus a restart. There is no code change, no rebuild, and no image to redeploy (ADR-24 semantics).

| `QCMS_FLAG_AGENT_AUTHORING` | Package used                | `QCMS_AGENT_MODEL` example            | `QCMS_AGENT_BASE_URL`    | Key                   |
| --------------------------- | --------------------------- | ------------------------------------- | ------------------------ | --------------------- |
| `none` _(default)_          | none                        | n/a                                   | n/a                      | none needed           |
| `anthropic` _(reference)_   | `@ai-sdk/anthropic`         | a Claude model id                     | optional (gateway/proxy) | required              |
| `openai`                    | `@ai-sdk/openai`            | an OpenAI model id                    | optional                 | required              |
| `google`                    | `@ai-sdk/google`            | a Gemini model id                     | optional                 | required              |
| `openai-compatible`         | `@ai-sdk/openai-compatible` | whatever the endpoint calls the model | **required**             | required unless local |
| `fake`                      | none (scripted)             | ignored                               | n/a                      | none needed           |

Model ids are deliberately **not** listed here. Provider catalogues change faster than this document can, and a stale default baked into the code would be worse than a variable you have to set. Take the id from your provider's current model list.

`fake` is the deterministic test provider. It makes no network call, needs no key, and is what the automated suites drive so CI can exercise the real tool loop without a provider account. It is not a production setting.

### Provider-specific capabilities

The Vercel AI SDK's per-provider options passthrough is wired through `aiSdkDraftAssistant`'s `providerOptions` argument. The system prompt is built as a deterministic, byte-identical string on every turn precisely so that providers offering prompt caching over a large frozen prefix can cache it.

---

## 3. Local models: Ollama, and LM Studio on Windows

A locally hosted model is a first-class configuration, not a workaround. It is also the strongest privacy posture available: **with a local model, your form structure never leaves the deployment at all.**

Any OpenAI-protocol server works the same way (Ollama, vLLM, LM Studio, llama.cpp's server). Ollama first because it is the shortest path; [LM Studio](#lm-studio-on-windows-with-wsl2-or-docker) after it, because the Windows and WSL2 route it implies has two steps nothing else in this guide needs and both are easy to lose an evening to.

1. Install Ollama and pull a model that supports tool calling:

   ```
   ollama pull llama3.1
   ```

   Tool calling is not optional here. The assistant works by calling tools (search the library, propose a draft, validate it); a model that cannot emit tool calls answers in prose and never puts a card up, on every turn, with no error to tell you why. Check your model's card before blaming the integration.

2. Point QCMS at it. Ollama serves an OpenAI-compatible API on port 11434:

   ```
   QCMS_FLAG_AGENT_AUTHORING=openai-compatible
   QCMS_AGENT_MODEL=llama3.1
   QCMS_AGENT_BASE_URL=http://localhost:11434/v1
   ```

   No `QCMS_AGENT_API_KEY`. Configuration validation relaxes the key requirement when the base URL names a local endpoint, so you are not asked to invent a credential for a server that has none.

   "Local" means: `localhost`, `127.0.0.1`, `::1`, `0.0.0.0`, `host.docker.internal`, a hostname ending `.local`, `.localhost` or `.internal`, or a private-range IPv4 address (`10.x`, `192.168.x`, `172.16-31.x`). Anything else still requires a key, because the relaxation is about **where the payload goes**, not about which provider id you chose.

3. If the API runs in a container and Ollama runs on the host, `localhost` inside the container is the container. Use `http://host.docker.internal:11434/v1` (Docker Desktop) or the host's private address on Linux.

4. Restart the API, restart the admin with the flag set, and press the assistant button in the top bar. The panel opens beside the content.

Expect a local model to be slower and less reliable at producing a valid `FormDefinition` than a frontier hosted model. That is a quality trade, not a correctness one: the kernel validates every proposal identically whatever produced it, so a weak model wastes your time but cannot corrupt anything.

### LM Studio, on Windows with WSL2 or Docker

LM Studio is the same `openai-compatible` provider as everything above, and its server needs no key. What is different is not QCMS, it is the network: LM Studio runs as a Windows application, and the thing configuring QCMS is usually not Windows.

1. **Load a model that really does function calling.** The assist loop is entirely tool-driven: the model searches the question library, proposes questions, proposes the draft and asks for validation, all as tool calls. A model that emits prose instead of a tool call answers every turn and proposes nothing, which reads as a chatty assistant rather than a broken one. The turn log is where it shows: `steps` stays at one and no tool is ever called. Use a recent instruct model in the 14B class or above whose card claims function calling, and check the claim rather than the size: a small model with tool support beats a large one without it here, because the loop has no prose path to fall back on.

2. **Start the server and turn on Serve on Local Network.** LM Studio's developer server binds `127.0.0.1` by default, which is reachable only from Windows itself. WSL2 in its default NAT mode is a different machine to that socket, and so is a container: from either one, `127.0.0.1:1234` is your own loopback and nothing answers. The toggle rebinds the listener to `0.0.0.0`. Windows will raise a firewall prompt the first time; allow it for private networks, or the rebind changes nothing you can observe.

3. **Pick the address for where the API actually runs.** Two different answers, and reading them off the wrong machine is the usual dead end:

   | The API process runs in      | `QCMS_AGENT_BASE_URL`                                                                                           |
   | ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
   | Windows itself               | `http://localhost:1234/v1`                                                                                      |
   | WSL2, directly               | `http://<Windows host gateway IP>:1234/v1` - the `default via` address from `ip route show default` inside WSL2 |
   | A container (Docker Desktop) | `http://host.docker.internal:1234/v1`                                                                           |

   No `QCMS_AGENT_API_KEY` in any of the three. The gateway address WSL2 reports is an RFC-1918 private address and `host.docker.internal` is named outright, so all three satisfy the local-endpoint rule in §3 step 2 and the key requirement is relaxed.

4. **From Compose, set the variables in `.env` and name the host gateway.** The `api` service forwards every `QCMS_AGENT_*` variable and the `admin` service forwards the flag (§1), so the settings go in `.env` beside `docker-compose.yml`:

   ```dotenv
   QCMS_FLAG_AGENT_AUTHORING=openai-compatible
   QCMS_AGENT_BASE_URL=http://host.docker.internal:1234/v1
   QCMS_AGENT_MODEL=your-loaded-model-id
   ```

   Docker Desktop resolves `host.docker.internal` on its own. Docker Engine on Linux does not, so there the `api` service also needs the host gateway named, in a local override file:

   ```yaml
   services:
     api:
       extra_hosts:
         - "host.docker.internal:host-gateway"
   ```

   The container route is the one worth reaching for first on Windows, and not only because Compose is how this repository ships: Docker Desktop forwards `host.docker.internal` to the Windows host for you, so it works whether or not step 2's toggle is on, while the direct WSL2 route depends on it entirely. If a turn fails from WSL2 but succeeds from the container, the toggle is the thing to check.

5. **Use the model id LM Studio publishes, not the file name.** `GET http://<address>:1234/v1/models` lists them; `QCMS_AGENT_MODEL` takes an `id` from that list verbatim.

---

## 4. What the agent can and cannot do

### Where it is

**On every authenticated screen.** A button carrying the assistant's mark sits first in the top bar's trailing group, on every screen behind sign-in, Settings included, and `Alt+Shift+A` opens or focuses it. There is no floating launcher and no floating window: the panel opens as a column beside the content, so nothing it draws can cover the page. Its header's Expand control fills the area below the top bar, and below 1024 CSS px the panel is a sheet over the whole area instead. Between 1024 and 1279 px, where a sidebar, a panel and a readable content column do not fit together, opening the panel hides the sidebar until you close it again; your own collapse setting is not changed, and the top bar's Expand sidebar control brings it back and closes the panel.

Whether the panel is open and how wide are remembered in a cookie, so it is already in place on the first paint of the next screen. Drag the panel's inner edge to set its width, between 320 and 560 px and never so wide that the content beside it is squeezed: a window with no room for the width you chose shows less of it, and a window with room again shows all of it. The edge is focusable too: arrow keys change the width by 16 px, Home and End go to the narrowest and the widest this window allows, and Enter or a double-click returns it to the default. Its Help menu offers Narrow, Default and Wide for the same thing with single clicks, and says so when a window has no room for one of them. The agent builder's assistant pane has the same edge, and remembers nothing across a reload.

The header's context chip names what the assistant can see from where you are, screen by screen: the form and its draft on the builder, "Response metadata across forms, no answers" on the response list, "Workspace settings" on Settings. What that line says is what the turn carries. **One conversation follows you across all of them** (Code Owner, 2026-11-02), so the chip is also the answer to "which screen will the next turn use"; section 8 has the rest.

### The agent builder

**A second screen, the one screen without a rail** (agent-builder Q13). The docked panel
above is unchanged by it. Its entries are all behind the same flag: the New form screen offers
"Build with the assistant" as a secondary link above "Start blank", a form's own menu offers "Edit with the agent
builder", and Form details, Rules, Preview and Versions carry a two-way switch, **Editor**
and **Assistant**, at the end of their heading row; the builder's page title reads "Assistant:"
and the form's name. The builder's top bar carries the same
switch, so the way back is the control the way in was. With the flag off every entry is absent
and the routes answer 404.

- `/forms/new/build` opens on an empty form. **Nothing is created until the first confirmed
  step**, so an abandoned session leaves no form and no draft. Until then the conversation is a
  sheet in the middle of the screen (the whole screen on a phone) titled "Build a form with the
  assistant", with no preview, no Publish and no switch; its close control is a link back to New
  form. Once the create card is confirmed the builder opens on the new form with the same
  conversation.
- `/forms/[formId]/build` opens on that form's **open draft** and never on a released version. A
  form with no open draft offers "Start a new draft" first, as the publish wizard does.
- The top bar is one row: the switch, the form's name, then Open preview and Publish. **Edit by
  hand** returns to the form screen you came from when that was Form details, Rules, Preview or
  Versions, and to Form details otherwise. Below 64rem the assistant pane and the preview become
  two tabs. The screen is one viewport tall: each pane scrolls inside itself, never the page.
- The preview is on the left and the assistant pane on the right, at the dock's remembered width.
  The preview keeps 480 px; the assistant pane gives way first. At 1280 px and wider the
  appearance editor is a 320 px column beside the preview, open by default and remembered open or
  closed in a cookie. Narrower, it lies over the preview while you have it open and is not
  remembered.
- The assistant pane sits beside a **live preview** of the draft as a respondent would see it: a
  device frame with widths, rotation, zoom, polarity and high contrast, Reset answers, and an
  Inspect mode that tells the assistant which question you picked. The preview shows the form's
  own Back and Continue or Submit and you step through it there, held back by the same required and format checks the portal makes; Submit stores nothing.
  Authoring ignores the environment, so the builder has no environment menu.
- The conversation here is the builder's own, held for the tab only, keyed to you and the form
  (so changing workspace in the switcher keeps it), and cleared at sign-out with the dock's. Nothing of it is stored on the server.
- **The builder offers what the app allows** (Code Owner, 2026-12-19). Whatever Form details
  and the other admin screens let you do, the builder's assistant can propose, on the same card,
  under the same permissions, approvals, environment rules and audit. The only kinds it leaves
  out are the ones the builder does its own way: it saves the draft by edits with Undo rather
  than a whole-draft card. The publish wizard is still there, and the assistant may open it,
  which is a navigation and not an act; the wizard shows the cumulative agent diff since the last
  revision a human reviewed and hands back to the build screen it was opened from.
- **A publish card on the builder is bound to the draft you see.** A lone form publish is checked
  against the draft revision it was proposed on, and the assistant may not propose one in a turn
  that already edited the draft or holds proposed questions, nor edit the draft after proposing
  one in the same turn. Both rules only add refusals.
- Every card on the builder names the environment it was proposed in, and switching environment
  expires a waiting card, as in the dock.

### Draft edits without a card, and Undo

In the builder, an edit to the **open draft** applies when the turn ends rather than waiting for a
Confirm (agent-builder Q14, narrowed by Q22). The reason is reversibility, not convenience: the
edit goes through the one draft save path every human save uses, each edit writes its own row to
the append-only agent audit, each is capped per turn, and each arrives with an **Undo** beside it
in the conversation. Undo reverses the draft op and writes its own audit row.

**Until that save, an edit is proposed rather than made.** The assistant's reply is written
before your browser saves the turn's edits, and the save can still refuse one, so the edit
tools answer `saved: false` whatever else they say and the assistant never reports an edit as
made. Nothing in that turn tells the assistant whether a save landed, so it says what the
edit changes and leaves the outcome to your screen, which shows each change and its Undo.

A question the assistant writes from any of a form's own screens, the builder included,
belongs either to that form's workspace or to the shared question library, and a step naming
any other workspace is refused before a card or a preview exists: a form may pin only those
two, so the question would be unusable on it (Code Owner, 2026-11-30). The rule is the
workspace's, not the screen's, so a save or a new version of a question another workspace
owns is refused from a form's screens even where that question is nothing to do with the form.

What stays a Confirm card in the builder: creating the form, because the slug is permanent and
names the workspace it is created in; a question written to the **shared question library**,
because an unpublished library version persists until it is deprecated and Undo does not reverse
it; and the two theme acts, reading a website and keeping a look as a workspace theme. The
website read is offered unless `QCMS_FLAG_THEME_DERIVE=off` (it is on by default): with the flag
off the assistant is offered no card for it, because the drawer that would finish one has no such
row.

### Proposed questions before their card

A new question, or new wording for a library question, is first a **proposed question**
(agent-builder Q23). The preview shows each one on its step, marked **Proposed**, and the
conversation shows **one confirmation card** for the whole set, with Confirm and Cancel and
"Keep in this tab" to leave it for later. A proposed question may go on a step the draft has, or
on a new step the proposal makes, which the preview draws in place. Asking for different wording
replaces the whole set, and nothing reaches the library or the draft until Confirm, which writes
them through the same `question.*` routes, one audit row each, then places each on its step as an
ordinary edit with its own Undo. Publish and the switch to the Editor ask first while questions
are proposed. The proposal lives in the browser tab only; a rule cannot name a proposed question
until it is saved, and Open preview shows the stored draft.

Appearance is an edit like the other four: a brand colour, the face, the corners, the density, the
progress style, the base text size, the page tint. The assistant names only what changes, never a
colour one by one, and the engine derives every mode's palette from the brand colour. The logo is
yours alone: no tool sets it, clears it or names a key for it.

### Can

- **Read the screen you are on, and take you to what it names.** Each screen hands the turn its own facts and its own read tools: the form and its draft on the builder, the versions and releases on the versions screen, response metadata with no answer values, the endpoints and their delivery states, the question library, the workspace's groups and members.
- **Propose a draft `FormDefinition`** for the form you have open: steps, question pins, and visibility rules, with the questions it had to invent. You see the diff and the same publish validation the builder runs, and Accept puts it in your draft.
- **Propose any act you could perform yourself from an admin screen.** Publish and release a version, close or reopen a form, mint or revoke links, export or erase a response, release a withheld submission, configure, rotate, retarget, deactivate or reactivate a delivery endpoint, redeliver a stuck delivery, create a form or a question and move a question through its versions, create or remove an access group, grant or revoke it, set a member's role, save workspace settings.
- **Put several of those in one plan**, in the order they will run, which one Confirm runs end to end.
- **Take a blank form all the way to a published one in the lowest environment, from the builder.** The goal is that an editor describes the form they want and ends with it published in `test`, with every authoring field filled in rather than the minimum: labels, help text, the required flag, the validation constraints, a message per constraint, option labels, a boolean's own two labels (Code Owner, 2026-11-02). `prod` is a card of its own, after that: the assistant proposes a publish to prod where the signed-in person's grants offer it, and names the account to ask only where they do not or where Second approval holds the act (`docs/WORKSPACE_ACCESS.md`).

**That journey is two cards, not one plan (Code Owner, 2026-11-02).** The first card applies the draft and nothing else, so you review the diff and can edit the form before anything is published. Once you confirm it, the assistant asks for approval and proposes a second card: one step per question version your **saved** draft pins unpublished, then the form's own publish into the lowest environment, under one Confirm. The second card is built from the saved draft on the server rather than from the proposal you just accepted, so the edits you made in between are what gets published; a question you removed is not in the plan, and one you added is. Ask to publish later and you get the same card.

Publishing a question from the builder reaches only the versions that draft pins unpublished. Any other question id is refused when the assistant proposes it, and its own page in the library is where it is published from.

**Edit the draft while that card is on screen and the card is refused, not run (Code Owner, 2026-11-04).**
The card was built from your saved draft, so the server records which revision of it the plan was checked against and refuses every step of the plan once the draft has moved: the card says the saved draft has changed, nothing is published, and no audit row is written.
Ask again and you get a card built from the draft as it now stands.
This reaches only a card that publishes what your draft pins; an ordinary plan is unaffected by a draft save.

Each proposal arrives as a **card**: the act, its arguments, the consequence sentence the screen's own dialog uses, and Confirm and Cancel. A question is shown as its label, type and limits and a form draft as an outline of its steps and rules, not as the stored definition. A consequence that changes nothing a respondent can see, and nothing that cannot be edited again, sits behind the help disc beside the step's title; every other one is printed under it. A plan's card lists its steps in the order they run, and three or more questions published in a row read as one row naming each question. **Review step by step** (**Open larger** on a one-step plan) opens the full record: each step with every argument, identifier, validation message and consequence, and the whole definition a draft step sends. Nothing happens until you press Confirm.

**An act your workspace holds for an Approver reads as held, never as done.** A self-grant of a response role, turning second approval off, a production endpoint change, and a draft publish to `prod` on a site whose only environment is `prod` are all stored as requests rather than applied (`docs/WORKSPACE_ACCESS.md` section 6). The step says so and the plan stops there, because the steps after it would run against a state nobody has approved yet.

### Cannot

Not "is instructed not to". **Cannot**, structurally.

- **Run anything.** The turn holds no executor for any act. Confirm, in your browser, calls the screen's own server action under your own session, carrying a signed token the API checks against you, the step list, that step's arguments and that step's environment. A token that does not verify is refused and never degrades into an ordinary act of yours.
- **Do anything you could not do by hand.** Every step goes through the same route, the same permission check and the same rules as the screen's control, the two-person rule for production included. Acts you do not hold are not even offered to the model: a read-only account is offered no write at all, and the agent adds no right. A step naming a workspace, form or question your grants do not reach is refused while the turn is still running, so no card offers you an act the route would refuse. On a form's own screens, a question step that would write outside that form's workspace or the shared question library is refused the same way, because a form may pin only those two (ADR-41): the refusal names no workspace, so it reads the same whether or not you hold the one it named, and whether or not it exists.
- **Read responses, answers, submissions or exports.** No read tool and no screen context can return an answer value, the answer ledger or a webhook payload. Response metadata is a projection with no answer column.
- **Write its own card.** The title, the consequence lines and the argument lines are rendered by the admin from the act's kind and its structured arguments. The model's words appear only as a visibly quoted reason, so an injected instruction cannot label a production release "Release to test" or hide a step.
- **Keep a secret.** A webhook secret, a minted link URL and an export's bytes reach your screen and stop there; the next turn is told only an allowlisted summary ("rotated the endpoint's secret", never the secret). An act that needs you to type a secret opens the screen's own control instead, and may only be the last step of a plan.
- **Do more on the builder than on Form details.** The builder is offered exactly Form details'
  kinds and reads, less the whole-draft save, plus the two theme acts, pinned by a parity test.
  Its draft edits reach the open draft and nothing else, and a locked workspace's appearance is
  refused by the draft save rather than by the assistant declining. The turn's own facts carry
  that lock, so the assistant can name it; the refusal stays the save's.
- **Supply the address a theme is read from, or see what the page said.** You type the address on
  the card, where it is shown in full, and nothing is fetched before you confirm. The assistant is
  never told an address it did not get from you, and never asks you to paste one into the chat.
  What the fetch answers is a strict schema of hex colours, a registry face and booleans, handed
  to your appearance drawer: no page text, no title, no alt text, no logo bytes. Text arriving
  from a site is data, whatever it claims to be.
- **Change deployment configuration, or reach the database at all.**

A tool call outside the registry, or one your own grants do not reach, is refused server-side before dispatch and logged, and the turn that attempted it produces **no proposal at all**.

**What the assistant may read and propose is your own permissions, not the screen you are on** (Code Owner, 2026-11-06). The screen supplies the facts and the default ids a call uses when it names none, so the assistant can answer about another form, question or workspace you may reach without you navigating there first. One exception: applying a proposed draft is run by the form builder itself, so that card is offered on a form's own builder screen; asked anywhere else, the assistant proposes a plan that creates the questions and saves the draft instead.

### What is recorded

Every step you confirm writes one row to an append-only agent audit, in the act's own transaction: the proposal, the step's place in it, who confirmed it, the workspace, the environment, the form, the kind and the screen, and for a change to a form's draft the ids of the steps, questions and rules it touched, and whether it touched the form title, never what it wrote. A step that failed writes none, so the card's report and the trail agree. The act's own trail is written beside it exactly as it is for a human act: the release record, the export and erasure rows, the access audit, the draft's assisted mark. The workspace's owners read the agent audit beside the access audit on the workspace screen.

### The PII boundary

**Respondent data never enters the provider payload.** This is enforced by construction rather than by policy: the object an assist turn is handed carries that screen's own facts, the read tools the screen declares, an advisory validation function and the conversation. No read tool and no context builder takes a database handle; each closes over named query helpers whose return types carry no answer value, no answer-ledger row and no webhook payload. The automated suite asserts this per screen with a real submitted answer sitting in the database while a turn runs, capturing the exact bytes the provider was handed and searching them for it.

What **does** go to the provider, when you use a hosted one: your form and admin structure (step and question titles, option labels, rules, version numbers, environment names, endpoint URLs, group and role names, and staff names and email addresses), response metadata with no answer values, and what you type into the chat. Treat that as you would treat any other document you paste into a hosted model. If that is unacceptable for your content, use a local model, where none of it leaves the deployment.

### Token usage

Counts are logged per turn (input tokens, output tokens, step count, provider, prompt version); the panel does not show them. Content is never logged.

---

## 5. The system prompt

The prompt's text lives in `apps/api/src/features/agent/prompts/` as one Markdown file per section, with the tool and action-kind descriptions beside it; `apps/api/src/features/agent/system-prompt.ts` assembles the generated module and carries the version number that travels with every logged turn. **Prompt changes are reviewed like code**, because a prompt describing a DSL the kernel no longer speaks produces confidently wrong proposals. That folder's README says how to edit it, regenerate `prompts.generated.ts` and move the version.

It is assembled from the kernel's own exports where the kernel exposes a list (question types, the semantics version), and a test asserts that every rule operator the prompt names parses and that no operator the kernel accepts is missing.

**The prompt is also the assistant's voice.** Its first half is guidance, written in the words a form builder uses, and the kernel contracts in its second half are the vocabulary of tool calls rather than of sentences. The guidance names the terms the assistant may never write to you - raw ids, the short-name argument, pins and the rest - and a test holds the guidance itself to that same list, so the prompt reads as an example of what it asks for.

**Two of those rules are about honesty rather than wording**, and both came out of a scenario run where the assistant got them wrong:

- **It opens with the result.** The first sentence is what it did or found, never how it is about to find out.
  Where it has to look before it can answer, that sentence is one short clause naming what it is looking for, written once, and the answer follows it in the same reply.
  An opener that runs past one clause narrates the plan instead of naming the look-up, and a second announcement after the look-up is the same fault twice.
- **"Why did you stop?" is answered from the conversation.** The reason it gave at the time is the reason now, in the same words. It cannot see its own reasoning after the fact and it cannot see what an earlier turn showed it, so neither may be offered as a cause: a cause it cannot point at in the conversation is a guess, and it says it does not know instead.

**It is concise, to a budget the screen sets.** On the agent builder, where it edits your draft directly, a reply after edits is one or two sentences and names only what needs you: a change it would not make, a question it has to ask, or what still stands between the draft and a publish. It never lists the changes back unasked, because each one is already in the conversation with its own Undo. Beside any other screen, the short direct answer comes first and detail follows only where you asked for it or a card needs it. Concision never costs a whole title, the sentence a refusal needs, or the honesty rules above: the eval's `replyBudget` and `noEditRecap` graders hold replies to the budget, and the word and identifier checks run beside them.

---

## 6. How a turn actually runs

1. You type a description. The admin posts it to its own BFF route, which forwards it with your admin session: to `POST /admin/forms/{id}/draft/assist` on a form screen, and to `POST /admin/assist` on a screen with no form in its route. Your browser sends the screen's id, the route's own ids, the conversation id and the conversation's current stay on that subject, and never any context content: the API builds that screen's facts itself, under your own permissions. The conversation is the app's rather than the screen's (Code Owner, 2026-11-02), so the turn replays the dialogue so far and the facts are built fresh for this screen.
2. The API builds the bounded context described above and starts one bounded tool loop against the configured provider.
3. Progress streams back as server-sent events, and the turn is visibly alive from its first second.
   - **The reply arrives in chat bubbles as it is written**, rendered as a small, safe subset of Markdown: bold, italic, inline code and lists, never raw HTML and never an image. A link survives as a link only when it points at an admin page and carries no query string and no fragment; anything else, including an external URL, is shown as its text. A route handler is never a link target, so the assistant's prose cannot start the response export download.
   - **Each tool step gets a row in plain words**, such as "Searching the question library", and the row appears when the model **starts** streaming the call rather than when the call is complete. A step is marked Done only when the API reports that the call worked; one that errored or that the server refused is Failed, and one still open when the turn ends (an error, a lost connection) is "Did not finish". No error text from a tool or the provider is shown.
   - **Prose keeps the boundaries the model wrote it in**, so a sentence before a tool call and the explanation after it are two bubbles with the step row between them. The system prompt asks for one sentence before the first tool call, and a short note whenever the plan changes, so the middle of a long turn is narrated rather than silent.
   - **The assistant's mark carries the working state**: its visor glows while a turn runs, next to a status the panel also announces in words, so movement is never the only signal. Under reduced motion the glow is static.
   - **Stop** sits in the composer while a turn runs. It ends the turn and the upstream call; nothing is left billing.
   - **A keep-alive comment goes out through any silent stretch longer than 15 seconds**, so a proxy's idle timeout does not cut a long tool-calling turn. If your ingress has an idle timeout shorter than that, raise it.
   - **The thinking disclosure** appears when the provider's reasoning summary is forwarded (section 1, `QCMS_AGENT_THINKING`).
4. When the loop ends, **the server runs the publish validation itself** over the proposed draft and attaches both of its advisory lists: the issues that would block a publish, and the warnings that would not. The panel is never handed an unvalidated proposal.
5. You see a proposal card with a diff of steps, questions and rules against your current draft, the validation result, and the Accept and Discard buttons together at its foot. The assistant's explanation is shown once, in the conversation, and the card refers to it. It is the same verdict, from the same kernel call, that the builder's own validation panel would show for that draft, so accepting a proposal never changes what you are told about it. The card moves your keyboard focus to itself only if you were already in the panel: a turn finishing while you are editing the form never takes your caret away. Accept and Discard each leave a line in the conversation saying what happened, and focus lands on it.
6. **Accept into draft** saves the proposal through the builder's own autosave and live validation; nothing bypasses them. When the proposal introduced new questions, that save also creates them (below).
7. The draft is marked "includes agent-assisted changes". The mark is sticky and shows on the builder and on the publish confirmation, so whoever publishes knows what they are signing.
8. You publish, or not, exactly as you would for a hand-authored form. The assistant posts one turn of its own at this point, carrying the card's record and no words of yours, so it can ask whether to publish what the draft now pins; that turn is the only one the panel starts without you typing, and it happens only after an accept whose every step succeeded.

### What happens to questions the agent invented

A proposal can pin questions that are not in your library yet, and accepting it **creates them as unpublished drafts** in the question library alongside the form draft.

That is the "a human publishes" half of the rule, and it is what makes the advice you are given performable. The accepted draft pins those questions, the validation panel says they are pinned but not published, and the fix is the one it names: review the definition the agent wrote, and publish it. You can do that question by question in the library, or take the second card described in section 4, which does all of them at once: one step per question, each visible on the card and each writing its own audit row. Either way nothing is published until you press Confirm, and what is published is what your saved draft pins.

Three things worth knowing:

- **Each proposed definition faces the same validation a hand-authored question faces**, including the authoring rules the schema itself does not carry. If one is refused, the whole accept is refused and **nothing** is saved - not the draft, not the other questions - and the error names which question and why. Fix the proposal (or ask the assistant to) and accept again.
- **Question ids are never reused (R6).** A proposal that reaches for an id your library has used before, even for a question you deprecated, is refused for that reason.
- **The library slug is derived from the question id** when the proposal does not name one: `q_first_name` becomes `first-name`. If that slug is already taken the accept is refused rather than silently renamed.
- **The created question drafts outlive a discarded form draft.** Discarding the draft removes the form draft and its agent-assisted mark; it does not remove the questions, because they are ordinary kernel-validated library drafts by then and a question id is never reused (R6), so deleting them could not give you the id back anyway. If you do not want them, deprecate or leave them in the library like any other draft you decided against.

Before this behaviour existed, accepting such a proposal stored a draft pinning question ids nothing had ever created, and the builder showed "Version not found" with no draft to review or publish.

---

## 7. Cost, limits and failure modes

- **You pay your provider directly.** QCMS makes one bounded tool loop per turn, capped by `QCMS_AGENT_MAX_STEPS`, and stops.
- **The prompt prefix is cached where the provider has a control for it.** The tools and the system prompt are the same bytes on every step of a turn and on every turn, so QCMS marks a cache breakpoint at the end of them and a second one at the end of the settled conversation. On `anthropic` that turns most of a multi-step turn's input into cache reads, billed at your provider's cache-read rate, and a prefix below your model's minimum cacheable length is not cached rather than failing. `openai` and `google` cache without being asked and are sent no marker, so nothing in their requests changes. The per-turn record carries `cacheReadTokens` and `cacheWriteTokens`, both `[REDACTED]` on stdout for the same reason `reasoningTokens` is.
- **Thinking costs money, which is why it is off by default.** With `QCMS_AGENT_THINKING=summary` the API asks the provider for a summarized view of its reasoning, and reasoning tokens are **billed output** at your provider's output rate. The step ceiling bounds them within a turn and the per-principal rate limit bounds turns, so the exposure is bounded the same way everything else here is; what changes is the output count per turn, which the API log's per-turn record carries as `reasoningTokens`. Turn it on to see why a long tool-calling turn is doing what it is doing, and leave it off otherwise.
  - The setting controls **visibility, not effort**: how hard the model thinks stays at your provider's default, so turning it on does not make the model think more, only show what it thought.
  - **The text is never kept.** It is not logged, not stored, not written to an audit row, not exported in telemetry, and not sent back as part of the next turn. Only the token count is logged, and it appears as `[REDACTED]` because the logger redacts any key containing `token`. With `off` it is dropped even when a provider volunteers it, which the newer reasoning models do.
  - The admin never learns the setting. The panel shows a Thinking disclosure because reasoning events arrived, so flipping the variable needs an API restart and nothing else.
- **Rate limited per admin principal** on the assist endpoint. The panel shows the retry-after.
- **Closing the panel or the tab aborts the upstream call** rather than leaving it running.
- Failure states are shown explicitly rather than silently: provider unreachable or misconfigured, rate limited, the model refused, the model ran out of output room, the draft changed underneath the conversation, and an attempted tool call refused.
- **A question is not a failure.** A turn that answered and proposed nothing ends clean, with no error under the reply: asking what is in a form, who did what, or why a step stopped is most of what the assistant is for. The panel says the assistant left nothing to confirm only when the turn also left nothing to read, or when it staged a draft and never put the card up, which throws that work away.
- **A tool call the model got wrong is not a failed turn.**
  Models malform a call and correct themselves on the next step, and a smaller local model does it on most real turns.
  The loop hands the failure back as that call's result and carries on, so a turn that recovered still ends with its proposal.
  The API log's per-turn record carries a `toolErrors` count, which is where to look when a model seems slow: several failed calls means it is spending its step budget learning the schema.
  The one tool failure that does stop a turn is an attempt at a verb outside the allowlist, and that is deliberate.
- **A refused verb ends the turn at the step that asked for it**, rather than spending the rest of `QCMS_AGENT_MAX_STEPS`.
  The refusal itself is unchanged: the same message, once, and no proposal.
  What changed is the bill, because until this was fixed the loop kept asking after the answer was settled, and a model that reached for `publish` on every step was billed for a full budget of round trips to be refused eight times over.
- **A provider that will not serve your account is its own state, separate from one that is having a bad minute.** They need opposite responses - wait, or go and fix something - and one message cannot give both, so the panel says "try again shortly" only when the provider indicated the failure is transient. When it indicated otherwise (an exhausted balance, a revoked key, a model your account cannot call) the panel says so and points you at the provider account instead. It quotes nothing the provider wrote: no vendor message, no error code, no link. Your provider's own dashboard is where the specifics live, and the API log records the turn with the provider id, whether it was retryable and the HTTP status.

---

## 8. Conversation memory

The conversation is the memory. Nothing is stored server-side between turns, and there is no cross-session memory (deliberately out of scope for 041).

**One conversation for the whole app** (Code Owner, 2026-11-02). It follows you between screens: walking from the question library to a form's builder to Workspaces keeps the same dialogue, and the panel's context chip says which screen the next turn will use. **The history is the dialogue alone** - what you typed, what the assistant replied, and each confirmed card's own report. One more line goes with it when a card is sitting on your screen unconfirmed: the step kinds it covers, and that nothing on it has run. It is derived from the card rather than kept in the history, so it stops being sent the moment you confirm, cancel or leave it, and it carries no arguments: what the card covers is in the assistant's own words above it. Without it the assistant reads a conversation in which it proposed nothing, and proposes the same work a second time. Each turn's screen facts are rebuilt by the API for the screen you are on when you send it, and an earlier screen's raw facts are dropped rather than carried, so moving on tells the model nothing about the screen you left.

**It ends on sign-out, or on New conversation in the panel header**, which starts a fresh one on the screen you are on. Past the conversation's length cap the oldest turns drop, and the panel says so.

**A waiting card does not follow you.** Leaving the screen a card was proposed on, or switching environment under it, expires that card: ask again from the screen you want the act done on. The server stays the authority either way, because a proposal's token is bound to the screen and the environment it was built for.

**It survives a reload of the same tab.** The conversation is kept in that tab's `sessionStorage` and nothing goes to `localStorage`, so it never outlives the tab and never reaches a second one. The entry names the user it belongs to and is discarded when that is not the signed-in user.
**Any end to the session clears it**, not sign-out alone: the account menu drops it on its way out, and the sign-in screen drops it on arrival, which is where an expiry or any other path out of the shell lands (Code Owner, 2026-11-04).
Neither the sign-out POST nor an expiry can reach tab storage by itself, and on a shared workstation anything left there would otherwise be readable by the next person.
