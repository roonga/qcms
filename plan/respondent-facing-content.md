# Respondent-facing text and layout

**Status:** ruled (Code Owner, 2026-12-01): every recommendation in section 10 as written, except priority. The work is higher priority and is scheduled ahead of the remaining engine batch work, which replaces decision 28's "Phase 4 order set later" and decision 15's sequencing behind the batch.
**Requests (Code Owner, 2026-12-01):** a completion message per form; a portal header title per form; every text on the portal customisable; an alignment option in Appearance.
**Work orders, in the ledger, each behind the design canvas gate (decision 27):**

- [`131-respondent-text-phase-1.md`](../docs/features/131-respondent-text-phase-1.md): the text model, header title, completion message, the four buttons.
- [`132-respondent-text-phase-2.md`](../docs/features/132-respondent-text-phase-2.md): the rest of the per-form catalogue and the form-level validation defaults.
- [`133-respondent-text-defaults.md`](../docs/features/133-respondent-text-defaults.md): workspace text sets, deployment defaults, import and export.
- [`134-form-alignment.md`](../docs/features/134-form-alignment.md): alignment in Appearance.

**Read against:** `origin/main` at `ec18ea19`.

## 1. Problem

- After Submit every form shows the same text: "Thank you, your responses were received", "You may now close this page.", then the Submitted time and the Reference.
- The portal header shows one name for the whole deployment, `QCMS_PORTAL_BRAND_NAME`, or "Questionnaire".
- The portal has 81 catalogue strings and a few outside the catalogue (appendix A). An author can change none of them. An adopter can change them only by editing the scaffolded source.
- Every form is a centred 42rem column, whatever it contains.

## 2. What the code gives us

- **Catalogue.** `apps/portal/lib/i18n/en.ts`, one locale, `t(key, params)` with `{name}` placeholders. `create-qcms-app` copies it into the adopter's shell (ADR-05), so the catalogue is already a deployment's own file.
- **Header.** `portalBrand()` in `apps/portal/lib/server/theme.ts` feeds `BrandMark` and the root layout's `<title>`. The admin preview mirrors it in `preview-portal-chrome.tsx`.
- **The form title is not on the portal.** The entry page heading is the catalogue's "You are invited to complete this form"; `FormDefinition.title` shows in the admin only.
- **Two submit paths, one completion page.** Both routes store the response, write the receipt cookie (`qcms_receipt`, httpOnly, 10 minutes), pack the pinned version's appearance into `qcms_done_appearance`, clear the session cookie and load `/done`. `/done` holds no session.
- **Authored wording lives in the definition.** Titles and labels are `LocalizedText` (ADR-11), frozen at publish (R1), compiled for the default locale.
- **Validation wording has three sources today (ADR-32):** the question's authored message, then the kernel's built-in English sentence carried in the refusal, then `answer.invalid`.
- **Some respondent text is compiled into the stored document:** the yes and no labels (ADR-36) and the repeating group's Add and Remove labels, from the compiler's lexicon.
- **Form settings are a different thing.** `challengeRequired` and `minSubmitMs` sit on the mutable `forms` row and never pass through publish or release.
- **Workspace themes are copied, not referenced.** A form's appearance holds a theme by value so a later theme change never reaches a published form (ADR-30, Q4).
- **The assistant already edits wording and appearance** in the agent builder as draft-scoped edits with Undo (`edit_copy`, the appearance edit), and carries a whole draft on a `form.saveDraft` card with a Confirm elsewhere (SEC-17).
- **The previews stop short.** The builder preview ends on a not-stored note and shows no completion page.
- **Design system.** The artifact covers the admin. It has no card for a respondent text editor, the completion page or an alignment control.

## 3. The text model

### 3.1 Where per-form text lives

| Option                                                            | For                                                                                                                                                                                                                                           | Against                                                                                                                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. In `FormDefinition`, frozen with the version (recommended)** | Same family as the form title. Rides every carrier a definition has: draft save, Preview, publish, release, the two-person rule, the version view, `form.saveDraft`. No migration. A response's pinned version says what its respondent read. | Core schema change. `SNAPSHOT_SCHEMA_VERSION` moves as a constant (the ADR-18 batch Note precedent). A wording fix needs a publish and a release.                                                  |
| B. A sibling column on drafts and versions, like appearance       | Outside `FormDefinition`, so the snapshot version does not move.                                                                                                                                                                              | A migration, and every carrier built again by hand, as tasks 107 to 109 did for appearance. It is wording, not presentation.                                                                       |
| C. A mutable form setting                                         | A typo is fixed at once.                                                                                                                                                                                                                      | Respondent-facing text would change in `prod` without publish, release or second approval; one value for every environment; no record of what a respondent read without a history table. Rejected. |

### 3.2 Shape

- `FormDefinition.text`, optional and absent rather than defaulted: a strict map from a **closed set of keys** to `LocalizedText`.
- The key set and each key's rules live in one core registry: maximum length, one line or several, the placeholders it takes.
- The keys are the portal catalogue's own, so an override replaces exactly one catalogue string. The header title is a new key, `header.title`.
- The portal mirrors the key list by hand and a test proves the two agree, the ADR-32 key-set precedent, so the client bundle stays kernel-free.

### 3.3 Format and validation

- **Plain text only.** No Markdown, no HTML, no auto-linked URL. Rendered as React text nodes.
- **Named placeholders only**, in the catalogue's `{name}` form. A key accepts only its own names, and a name the default uses must appear in the override. Any other brace is refused.
- **Plural pairs travel together:** setting `announce.branchAdded.one` without `.other` is refused.
- **Characters:** control characters refused, except a line break in a multi-line key; the bidirectional override and isolate characters refused.
- **Lengths** per key, in the registry. Header title 60, buttons 30, headings 120, sentences 300, the completion body 500.
- **Publish** checks the default locale is present for every key set (invariant I3).
- **Safe fallback.** At serve time each key is checked again against the registry. One that fails, or that a later registry no longer has, is dropped and the next layer answers. A bad override never blanks a string or fails a page.

### 3.4 Layers

The order for one string, first hit wins:

1. The form version's override.
2. The deployment's value.
3. The built-in catalogue.

- **Deployment layer today:** the adopter's own catalogue file and `QCMS_PORTAL_BRAND_NAME`. Phase 3 adds a Site configuration screen for operators who run the stock images (3.8).
- **Workspace layer, recommended by value, not live.** A workspace keeps named **text sets**. Applying one copies its entries into the draft, exactly as picking a theme copies an appearance. A later change to the set never reaches a published form, and no page needs a workspace read.
- **The alternative, a live workspace layer** between 1 and 2, gives one edit that reaches every form, and costs what ADR-30 refused for themes: published forms changing without a publish, and a workspace read on every portal page.
- **Pages with no form** (a bad link, the root page, a lost session) can only take layers 2 and 3.

### 3.5 What an author may override

Everything is customisable at some layer. Per form is narrower, for these reasons:

| Class                         | Strings                                                                                                                         | Lowest layer | Why                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Voice                         | Header title, buttons, entry page, completion page, closed-form screen, final-step sentence                                     | Form         | The author's own words.                                                                                                                         |
| Structural, with placeholders | Progress, step list, error summary templates, repeating-group notices, live-region announcements, skip link                     | Form         | Allowed, with placeholders enforced. The editor marks the ones only a screen reader speaks.                                                     |
| What happened to your answers | `step.notSaved`, `repeat.staleStep.*`, `formSuperseded.*`, `expired.*`, `session.lost.*`, `recovery.*`                          | Deployment   | A respondent acts on these to avoid losing work. An author gains nothing by rewording one, and several show when no version can be read at all. |
| No form known                 | `home.body`, `link.*`, `formUnavailable.*`, `app.description`                                                                   | Deployment   | There is no version to read an override from.                                                                                                   |
| The respondent's own menu     | `appearance.*`, the face names                                                                                                  | Deployment   | One menu a respondent learns once; per-form wording would move it under them.                                                                   |
| Not text                      | Error codes, the Reference value, the Submitted time's format                                                                   | None         | Codes are a contract; the time is formatted by `Intl` for the locale.                                                                           |
| Not QCMS's                    | The browser's own validation bubbles without JavaScript, react-aria's built-in control strings, the challenge provider's widget | None         | Supplied and localised by the browser or the library.                                                                                           |

### 3.6 Validation messages

- ADR-32 stays: a question's own message wins.
- New, phase 2: **form-level defaults per constraint**, the same key set as `ValidationMessageKey`, with the bound as a placeholder (`{min}`, `{max}`).
- They are **compiled**: at publish the compiler writes the form default into a control's `messages` where the question has none, with the bound filled in. The portal and the kernel do not change, and both portal paths read one source.
- The order becomes: the question's message, the form default, the kernel's sentence, `answer.invalid`.
- The same route serves the compiled lexicon: form-level yes and no labels and Add and Remove labels are compiler inputs. Existing corpus forms compile byte-identically; one corpus form is appended.
- The kernel's English sentences (appendix B) stay the last fallback and are not themselves overridable. A second locale for them is the locale switcher's work (issue #732).

### 3.7 Serving

- `SessionStatusResponse` gains `text`: the pinned version's overrides for its default locale, checked against the registry. No rule evaluation, no step serve.
- The root layout already reads the status for the appearance on a session page. It hands the map to a text provider, and `t` resolves form, then catalogue.
- Phase 1 threads the provider to the header, the four buttons and the completion page only. Phase 2 moves every remaining call site, and adds a guard that fails on a respondent-facing literal outside the catalogue.
- **Before a session exists** (the entry page, the closed-form screen) phase 2 adds one public read of the released version's text by form slug.

### 3.8 Deployment defaults (phase 3)

| Option                                        | For                                                       | Against                                                                                          |
| --------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| The owned catalogue only (today)              | Nothing to build.                                         | Needs a rebuild; no use to an operator of the stock images.                                      |
| **A Site configuration screen (recommended)** | A Site administrator edits it; the Site audit records it. | Stored in the database, so the portal needs one cached read for pages that have no session.      |
| An environment variable or a mounted file     | Operator infrastructure, like the brand name.             | Eighty strings in an environment are unreadable, and a bad file must never take the portal down. |

## 4. The header title

- **Key:** `header.title`, at most 60 characters, one line.
- **Order:** the form version's value, then `QCMS_PORTAL_BRAND_NAME` (and the Site configuration value above it once phase 3 exists), then "Questionnaire".
- **Not the form title, automatically.** Form titles are often internal names, and switching every published form's header on upgrade would surprise authors. The editor offers the form title as a one-press fill.
- **Logo.** Unchanged rule: a form with an appearance shows its own logo or none. The name stays beside it as text, so the logo keeps `alt=""`. Hiding the name behind a logo is out of scope.
- **Tab title.** A session page and `/done` use the form's header title in `<title>`; `/done` puts the completion title first. Pages with no form keep the deployment's.
- **On `/done`** it rides the same cookie as the completion message (section 5.2).

## 5. The completion message

### 5.1 Content

- Keys `completion.title` (120, one line) and `completion.body` (500, line breaks allowed). Each optional; an absent one shows the catalogue text.
- The Submitted time and the Reference stay on every form. Their two labels become overridable in phase 2; the values never.
- **No link and no redirect.**
  - An automatic redirect makes the portal a redirector any member with Edit forms can aim, hides the receipt, and invites answers in a query string. Rejected.
  - A clickable link beside somebody's just-typed personal data is the phishing shape. A URL in the body stays plain text.
  - A structured link (label, `https` URL, host shown, a deployment host allowlist that is empty by default) is sound and is its own follow-up.
- **No answers, no merge fields.** `/done` holds no session; an echoed answer would sit in a cookie on a device that may be shared. A firm rule, not a deferral.

### 5.2 Carrying it to `/done`

| Option                                                    | For                                                             | Against                                                                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **A short-lived cookie beside the receipt (recommended)** | The appearance carrier's pattern. No new route, token or store. | About 4,096 bytes per cookie caps the text.                                                                            |
| A reference in the cookie and an API read                 | No cap.                                                         | The cookie is forgeable, so the read leaks any version's text unless the API mints a ticket: a new credential (SEC-7). |
| Keep the session cookie until `/done`                     | The page reads the status itself.                               | A Server Component cannot clear a cookie while rendering, so the token would outlive Submit on a shared device.        |

- Cookie `qcms_done_text`: httpOnly, `SameSite=Lax`, `Secure` as configured, the receipt's 10 minutes, deleted when the form sets none of its keys.
- It holds the header title, the completion title and body, and from phase 2 the two receipt labels. Worst case about 3,200 bytes as base64url of UTF-8, which is what sets the 500-character body.
- `/done` validates on read with the registry. A failure, or no cookie, shows the catalogue text. `/done` reads nothing from the URL.
- The `SESSION_SUBMITTED` screen keeps the catalogue text: it has no token.

### 5.3 Page, no JavaScript, accessibility, theming

- Heading, then one `<p>` per paragraph, then the receipt `<dl>`. Rendered by a presentational component in `@roonga/qcms-ui`, shared with the admin previews.
- Without JavaScript nothing changes: a POST, a 303, a server-rendered page.
- Both paths arrive as a full page load, so the announcement is the page title and reading starts at the top. No live region and no `role="alert"` (WCAG 4.1.3 covers changes without a change of context).
- One `<h1>`. Long unbroken text wraps. Reflow holds at 320 CSS px at 200 percent text size. The body takes `--color-text`.
- No new token. Checked in light, dark and both high-contrast palettes with maximum-length text.

## 6. Admin, previews, assistant, audit

### 6.1 Authoring

- **A "Respondent text" screen per form**, a tab beside the form's other sections. Grouped rows: Header, Buttons, Entry, Progress and steps, Messages, Completion, Screen reader announcements.
- Each row: the default, the override field, a character count, the placeholders as chips, Reset. A row a screen reader alone speaks says so.
- It edits the draft, so it shares the revision counter, the unsaved-changes guard and publish.
- Phase 1 ships the screen with Header, Buttons and Completion. Phase 2 fills it.
- **Not in Form settings**, which holds abuse controls on the mutable row.
- **Workspace text sets** (phase 3) in workspace Settings beside Themes; **deployment defaults** (phase 3) in Site configuration.

### 6.2 Previews

- The agent builder preview and the Preview screen take the draft's text: the header, the buttons, and after the final Submit the completion page with the not-stored note and a placeholder receipt.
- The version view and the publish review list the overrides and show a change in the diff.

### 6.3 Assistant

- **Agent builder:** a new `edit_text` tool, one key and its text per call, a draft-scoped edit with an edit token, Undo and its `control.agent_actions` row, as `edit_copy` is today. No card, under SEC-17's existing rule for draft edits.
- **Every other screen:** the text is part of the draft a `form.saveDraft` card carries, behind its Confirm, and the card lists each override in full.
- **Workspace text sets and deployment defaults** (phase 3) are not draft edits. Each gets an action kind and a Confirm card on its own screen.
- The registry checks every edit. The prompt says the text takes no links and no answers.
- Model-written text reaches a respondent only after a person publishes and releases.

### 6.4 Audit

- Per-form text: no new audit row. The version, its release record and the assisted-edit rows are the record, and an audit row never carries subject matter.
- A workspace text set: an Access tab settings row. Deployment defaults: a Site audit row. Each names the act and never the text.

### 6.5 Import and export

- Per-form text travels wherever a definition travels.
- Phase 3: a text set exports and imports as one JSON file of key to `LocalizedText`, parsed by the same registry, so a translator can work outside the admin. It is not response data, so SEC-15 does not apply.

## 7. Alignment

Separate from the text work; it belongs to Appearance.

### 7.1 Options

| Value              | Column                                                                                          | With the side rail                                         |
| ------------------ | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `centre` (default) | 42rem, centred. Today's layout.                                                                 | Rail and column centred as a group, as today.              |
| `start`            | 42rem, at the inline start, with the page gutter.                                               | Rail at the start, column directly after it.               |
| `wide`             | Up to 72rem, centred. Text and single fields stay within 42rem; tables and grids use the width. | Column fills the space beside the rail, to the same limit. |

- **No unbounded width.** A line of text across an ultrawide screen fails readable line length (WCAG 1.4.8), so "Full width" is a wider cap, and prose inside it keeps its measure. Its real use is the table presentation of a repeating group.
- The header row and the completion page follow the same box, in all three progress modes.
- **Below 640px** every option is the full width with the 16px gutter. Alignment changes nothing there.
- **Right to left.** The value is logical: `start` is the right edge in a right-to-left locale, done with logical CSS properties. No such locale ships; the admin labels the option "Left" until one does.

### 7.2 Storage and serving

- `Appearance.alignment`, optional; absent means `centre`, so every stored appearance and version is unchanged and no migration is written.
- A form-level axis like the progress mode. A workspace theme does not carry it.
- The workspace appearance lock covers it like any appearance change.
- The portal adds one root class on `<html>` beside the face, density and corners classes, in the first byte, so there is no layout shift and nothing needs JavaScript. The completion page reads it from the packed appearance cookie.
- A form with no appearance keeps `centre`. A deployment-wide alignment variable is not proposed.

### 7.3 Admin and assistant

- A segmented control in the Appearance drawer, like Corners: Left, Centre, Wide.
- The builder preview and the Preview screen honour it at the previewed width.
- The assistant's appearance edit gains the same value: a draft edit with Undo in the agent builder, the `form.saveDraft` card elsewhere, refused under the lock.

## 8. Security analysis

| Concern                                 | Position                                                                                                                                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Output encoding                         | Text nodes only. No `dangerouslySetInnerHTML`, Markdown or URL parsing. A test renders markup, a script tag and a `javascript:` URL as literal text for every key.                                                                       |
| Placeholders                            | Substitution is the catalogue's own `{name}` replace over a closed name list, never a template language. Values substituted are counts and labels the page already shows.                                                                |
| Open redirect                           | None possible: no redirect, no link, `/done` ignores the query string.                                                                                                                                                                   |
| Phishing and impersonation by an author | The author holds Edit forms, and the text passes publish, release and the two-person rule where it is on. That is the trust question labels already carry. The header title lets a form name another organisation; so does a logo today. |
| Misleading system text                  | The strings that tell a respondent what happened to their answers are not per-form (3.5).                                                                                                                                                |
| Text spoofing                           | Control, bidirectional override and isolate characters refused at parse.                                                                                                                                                                 |
| The text cookie                         | Author text only, never respondent data. httpOnly, `SameSite=Lax`, short-lived, validated on read. Forging one's own changes one's own screen.                                                                                           |
| Cookie set from a sibling host          | A host sharing the portal's parent domain could plant it and put plain text on `/done`. The step-context cookie's notice has the same exposure today. A `__Host-` name closes it where cookies are `Secure` (decision 12).               |
| CSP (SEC-9)                             | Unchanged. No inline script or style, no new origin. Alignment is a class, not an inline style.                                                                                                                                          |
| Logging and telemetry (SEC-13)          | Override text is never logged and is in no span attribute.                                                                                                                                                                               |
| Privacy                                 | No answer, respondent identifier or merge field reaches any override, the cookie or `/done`.                                                                                                                                             |
| Agent (SEC-17)                          | No new executor. Draft text is a draft edit or a `form.saveDraft` card; workspace and deployment text are Confirm cards. Text another member wrote is draft wording the model already reads.                                             |
| The public text read (phase 2)          | Returns only what the entry page of that released form already shows a visitor. Rate limited with the entry path. A secure-link form's text is read after the link is accepted, not by slug.                                             |
| Environments and pins (ADR-39, ADR-40)  | Text and alignment are the pinned version's; a release moves them.                                                                                                                                                                       |
| Size                                    | Registry limits at parse and again at read. The cookie header total is pinned by an e2e test with maximum-length text in a three-byte script.                                                                                            |

## 9. Phases and records

| Phase | Draft | Scope                                                                                                                                                              |
| ----- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | 131   | The registry and `FormDefinition.text`; header title; completion title and body; Start, Back, Continue, Submit; the Respondent text screen; previews; `edit_text`. |
| 2     | 132   | Every other form-layer key; the pre-session read; form-level validation and lexicon defaults through the compiler; the literal guard.                              |
| 3     | 133   | Workspace text sets; Site configuration defaults for the deployment-layer keys; import and export; their action kinds and audit rows.                              |
| -     | 134   | Alignment. Independent of the three above.                                                                                                                         |

Decision records to amend if ruled as recommended:

- `docs/adr/core.md`: Notes on ADR-11 (per-form text is `LocalizedText` on the definition), ADR-18 (the constant moves; the compiler reads form defaults in phase 2), ADR-27 (the layers) and ADR-32 (the form default in the order).
- `docs/adr/portal.md`: an ADR-30 amendment for alignment.
- `docs/DOMAIN_SCHEMA.md`, `docs/SECURITY_DESIGN.md` (the cookie's inventory row, a "Respondent text" paragraph), `docs/theming.md`, `docs/portal-constraints.md`, `docs/a11y-manual-pass-checklist.md`, `docs/agent-authoring.md`, `docs/a2ui-mapping.md` (phase 2).
- Glossary: new **Respondent text**, **Completion message**, **Header title**, **Text set**, **Alignment**; **Reference** reworded from "the thank-you page"; **Appearance** names alignment.

## 10. Decisions for the Code Owner

| #   | Decision                                | Recommendation                                                                                                                                                                           | Ruling                                                                                                                        |
| --- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Where per-form text lives               | In `FormDefinition.text`, frozen with the version. Not a mutable form setting.                                                                                                           | Ruled 2026-12-01: as recommended                                                                                              |
| 2   | Shape                                   | A closed key set in a core registry, keys equal to the portal catalogue's; one mechanism for the header title, the completion message and every other string.                            | Ruled 2026-12-01: as recommended                                                                                              |
| 3   | Format                                  | Plain text with named placeholders only. No Markdown, HTML or links.                                                                                                                     | Ruled 2026-12-01: as recommended                                                                                              |
| 4   | Validation and fallback                 | Length, characters, placeholders preserved, plural pairs together; a failing key drops to the next layer and never blanks a page.                                                        | Ruled 2026-12-01: as recommended                                                                                              |
| 5   | Layer order                             | Form version, then deployment, then the built-in catalogue.                                                                                                                              | Ruled 2026-12-01: as recommended                                                                                              |
| 6   | Workspace defaults                      | Text sets copied into the draft by value, like themes. Not a live layer.                                                                                                                 | Ruled 2026-12-01: as recommended                                                                                              |
| 7   | Deployment defaults                     | A Site configuration screen in phase 3; the owned catalogue and `QCMS_PORTAL_BRAND_NAME` stay beneath it.                                                                                | Ruled 2026-12-01: as recommended                                                                                              |
| 8   | What is not per-form                    | The "what happened to your answers" strings, pages with no form, and the respondent's Appearance menu: deployment layer only (3.5).                                                      | Ruled 2026-12-01: as recommended                                                                                              |
| 9   | Header title                            | Its own key, 60 characters; never the form title automatically; shown beside the logo and in the tab title; no workspace brand layer.                                                    | Ruled 2026-12-01: as recommended                                                                                              |
| 10  | Completion message                      | Title 120 and body 500 characters, each optional; the Submitted time and the Reference always shown.                                                                                     | Ruled 2026-12-01: as recommended                                                                                              |
| 11  | Link, redirect, answers                 | No link in these tasks (a structured, allowlisted link is a follow-up); redirect rejected; answers and merge fields never.                                                               | Ruled 2026-12-01: as recommended                                                                                              |
| 12  | Carrier to `/done`                      | A 10-minute httpOnly cookie beside the receipt. Accept the sibling-host exposure the step-context cookie already has, and track a `__Host-` rename of the portal's cookies as one issue. | Ruled 2026-12-01: as recommended                                                                                              |
| 13  | Validation messages                     | Form-level defaults per constraint, compiled where the question has none; the order is question, form, kernel, `answer.invalid` (3.6).                                                   | Ruled 2026-12-01: as recommended                                                                                              |
| 14  | Compiled lexicon                        | Form-level yes, no, Add and Remove labels through the compiler in phase 2, existing corpus byte-identical.                                                                               | Ruled 2026-12-01: as recommended                                                                                              |
| 15  | Snapshot version and sequencing         | `SNAPSHOT_SCHEMA_VERSION` moves by one as a constant only; phase 1 dispatches after task 123, phase 2 after 130.                                                                         | Ruled 2026-12-01: the constant as recommended. Sequencing: higher priority; schedule ahead of the remaining engine batch work |
| 16  | Locales                                 | Store `LocalizedText`; edit and serve the default locale only until the runtime locale switcher (issue #732).                                                                            | Ruled 2026-12-01: as recommended                                                                                              |
| 17  | Authoring surface                       | A "Respondent text" tab per form, editing the draft. Not Form settings.                                                                                                                  | Ruled 2026-12-01: as recommended                                                                                              |
| 18  | Previews                                | The builder preview and the Preview screen show the header, buttons and the completion page; the version view and publish review list the overrides.                                     | Ruled 2026-12-01: as recommended                                                                                              |
| 19  | Assistant                               | `edit_text` in the agent builder (draft edit, Undo, no card); the `form.saveDraft` Confirm elsewhere; Confirm cards for workspace and deployment text.                                   | Ruled 2026-12-01: as recommended                                                                                              |
| 20  | Audit                                   | No row for per-form text; a settings row for a text set; a Site audit row for deployment defaults. Never the text itself.                                                                | Ruled 2026-12-01: as recommended                                                                                              |
| 21  | Import and export                       | With the definition for a form; a JSON file per text set in phase 3.                                                                                                                     | Ruled 2026-12-01: as recommended                                                                                              |
| 22  | Phasing                                 | Three text phases as in section 9, each its own task.                                                                                                                                    | Ruled 2026-12-01: as recommended                                                                                              |
| 23  | Alignment options                       | `centre` (default), `start`, `wide`. "Full width" is a 72rem cap with prose held to 42rem, never unbounded.                                                                              | Ruled 2026-12-01: as recommended                                                                                              |
| 24  | Alignment storage                       | Optional `Appearance.alignment`, absent means `centre`; form-level, not on workspace themes; no deployment variable.                                                                     | Ruled 2026-12-01: as recommended                                                                                              |
| 25  | Alignment below 640px and right to left | Full width below 640px for every option; the value is logical and mirrors; the label reads "Left" until a right-to-left locale ships.                                                    | Ruled 2026-12-01: as recommended                                                                                              |
| 26  | Names                                   | **Respondent text**, **Header title**, **Completion message**, **Text set**, **Alignment** in the admin, docs and glossary.                                                              | Ruled 2026-12-01: as recommended                                                                                              |
| 27  | Design gates                            | The Respondent text screen, the preview end state and the alignment control go on the design canvas before 131 and 134 dispatch.                                                         | Ruled 2026-12-01: as recommended                                                                                              |
| 28  | Scheduling and numbers                  | Phase 4, not gating launch. 131 to 134 are provisional numbers; the Code Owner sets the order against the engine batch.                                                                  | Ruled 2026-12-01: higher priority; schedule ahead of the remaining engine batch work. The numbers 131 to 134 stand.           |
| 29  | Hard-coded strings found (appendix B)   | Move "Select an option" and "System default" into the catalogue in phase 2 rather than as a separate fix.                                                                                | Ruled 2026-12-01: as recommended                                                                                              |

## 11. Sources

- RFC 6265, section 6.1: at least 4,096 bytes per cookie. The budget in 5.2 is measured again by the task's e2e test, not taken from this figure alone.
- WCAG 2.2: 1.4.4 Resize Text, 1.4.8 Visual Presentation, 1.4.10 Reflow, 2.4.2 Page Titled, 3.3.1 Error Identification, 4.1.3 Status Messages.
- OWASP Unvalidated Redirects and Forwards Cheat Sheet, for 5.1.
- Repository: ADR-05, ADR-07, ADR-11, ADR-18, ADR-27, ADR-30, ADR-32, ADR-36, SEC-9, SEC-13, SEC-17, `docs/theming.md`, `docs/portal-constraints.md`.

## Appendix A: the portal catalogue

Every key of `apps/portal/lib/i18n/en.ts` at `ec18ea19`, generated from the file. `packages/create-qcms-app/templates/common/apps/portal/lib/i18n/en.ts` mirrors it. "Lowest layer" is the recommendation of 3.5; a phase 3 key is deployment-only.

| Key                                 | Current text                                                                                                                                                                   | Where it shows               | Variables                       | Lowest layer | Phase |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------- | ------------ | ----- |
| `brand.defaultName`                 | Questionnaire                                                                                                                                                                  | Header, tab title            | none                            | form         | 1     |
| `app.description`                   | Complete your questionnaire.                                                                                                                                                   | Page meta description        | none                            | deployment   | 3     |
| `action.skipToContent`              | Skip to content                                                                                                                                                                | Skip link, every page        | none                            | form         | 2     |
| `action.start`                      | Start                                                                                                                                                                          | Entry page button            | none                            | form         | 1     |
| `action.back`                       | Back                                                                                                                                                                           | Step buttons                 | none                            | form         | 1     |
| `action.continue`                   | Continue                                                                                                                                                                       | Step buttons                 | none                            | form         | 1     |
| `action.submit`                     | Submit                                                                                                                                                                         | Step buttons                 | none                            | form         | 1     |
| `action.retry`                      | Try again                                                                                                                                                                      | Failure notice button        | none                            | form         | 2     |
| `progress.step`                     | Step {current} of {total}                                                                                                                                                      | Header indicator, rail fold  | `{current}` `{total}`           | form         | 2     |
| `progress.stepNamed`                | Step {current} of {total}: {label}                                                                                                                                             | Header indicator, rail fold  | `{current}` `{total}` `{label}` | form         | 2     |
| `rail.label`                        | Steps                                                                                                                                                                          | Step list                    | none                            | form         | 2     |
| `rail.done`                         | Done                                                                                                                                                                           | Step list                    | none                            | form         | 2     |
| `rail.notNeeded`                    | Not needed                                                                                                                                                                     | Step list                    | none                            | form         | 2     |
| `rail.hint`                         | You can go back to any finished step. Later steps open as you reach them.                                                                                                      | Step list                    | none                            | form         | 2     |
| `rail.toggle`                       | All steps                                                                                                                                                                      | Step list                    | none                            | form         | 2     |
| `home.body`                         | Open your questionnaire from the link you were sent.                                                                                                                           | Portal root page             | none                            | deployment   | 3     |
| `entry.title`                       | You are invited to complete this form                                                                                                                                          | Entry page                   | none                            | form         | 2     |
| `entry.startHint`                   | This should take a few minutes. Your answers are saved as you go.                                                                                                              | Entry page                   | none                            | form         | 2     |
| `errorSummary.title`                | Please fix the following before continuing                                                                                                                                     | Step error summary           | none                            | form         | 2     |
| `errorSummary.missingRequiredNamed` | {label} needs an answer.                                                                                                                                                       | Step error summary           | `{label}`                       | form         | 2     |
| `errorSummary.missingRequired`      | This question needs an answer.                                                                                                                                                 | Step error summary           | none                            | form         | 2     |
| `errorSummary.positional`           | Question {position}: {message}                                                                                                                                                 | Step error summary           | `{position}` `{message}`        | form         | 2     |
| `errorSummary.namedCustom`          | {label}: {message}                                                                                                                                                             | Step error summary           | `{label}` `{message}`           | form         | 2     |
| `answer.invalid`                    | That answer is not valid.                                                                                                                                                      | Field error                  | none                            | form         | 2     |
| `errorSummary.inInstance`           | {instance}: {message}                                                                                                                                                          | Step error summary           | `{instance}` `{message}`        | form         | 2     |
| `repeat.maxReached`                 | You have added as many as this form allows.                                                                                                                                    | Repeating group notice       | none                            | form         | 2     |
| `repeat.notAddable`                 | This part of the form is not one you can add to.                                                                                                                               | Repeating group notice       | none                            | form         | 2     |
| `repeat.failed`                     | We could not make that change. Please try again.                                                                                                                               | Repeating group notice       | none                            | form         | 2     |
| `repeat.countOutOfRange`            | One of the repeated sections does not have enough entries to submit. Add the entries it needs and try again.                                                                   | Repeating group notice       | none                            | form         | 2     |
| `repeat.added`                      | {label} added.                                                                                                                                                                 | Live region, repeating group | `{label}`                       | form         | 2     |
| `repeat.removed`                    | {label} removed, {count} remaining.                                                                                                                                            | Live region, repeating group | `{label}` `{count}`             | form         | 2     |
| `repeat.removedLast`                | {label} removed, none remaining.                                                                                                                                               | Live region, repeating group | `{label}`                       | form         | 2     |
| `repeat.staleStep.title`            | This page was out of date                                                                                                                                                      | Flow error page              | none                            | deployment   | 3     |
| `repeat.staleStep.body`             | We could not show that step. Every answer you had already saved is kept. Anything you typed on this step without saving will need typing again.                                | Flow error page              | none                            | deployment   | 3     |
| `step.countOutOfRange`              | One of the repeated sections does not have enough entries to submit. Add the entries it needs and try again.                                                                   | Step notice                  | none                            | form         | 2     |
| `step.notSaved`                     | We could not save your answers just now. Nothing was saved, and everything you typed is still here. Please press Continue again.                                               | Step notice                  | none                            | deployment   | 3     |
| `flow.submitReady`                  | You have answered everything. Submit your responses when you are ready.                                                                                                        | Final step                   | none                            | form         | 2     |
| `session.lost.title`                | Something went wrong                                                                                                                                                           | Error screen                 | none                            | deployment   | 3     |
| `session.lost.body`                 | We could not reach the server. Please try again.                                                                                                                               | Error screen                 | none                            | deployment   | 3     |
| `announce.stepChange`               | Step {current} of {total}: {title}                                                                                                                                             | Live region                  | `{current}` `{total}` `{title}` | form         | 2     |
| `announce.stepChangeNoTitle`        | Step {current} of {total}                                                                                                                                                      | Live region                  | `{current}` `{total}`           | form         | 2     |
| `announce.branchAdded.one`          | 1 question was added below.                                                                                                                                                    | Live region                  | none                            | form         | 2     |
| `announce.branchAdded.other`        | {count} questions were added below.                                                                                                                                            | Live region                  | `{count}`                       | form         | 2     |
| `announce.branchRemoved.one`        | 1 question was removed.                                                                                                                                                        | Live region                  | none                            | form         | 2     |
| `announce.branchRemoved.other`      | {count} questions were removed.                                                                                                                                                | Live region                  | `{count}`                       | form         | 2     |
| `announce.ready`                    | You have answered everything. You can now submit.                                                                                                                              | Live region                  | none                            | form         | 2     |
| `link.expired.title`                | This link has expired                                                                                                                                                          | Link error page              | none                            | deployment   | 3     |
| `link.expired.body`                 | The secure link is no longer valid. Please request a new one.                                                                                                                  | Link error page              | none                            | deployment   | 3     |
| `link.consumed.title`               | This link has already been used                                                                                                                                                | Link error page              | none                            | deployment   | 3     |
| `link.consumed.body`                | Each secure link can be opened once. Please request a new link to continue.                                                                                                    | Link error page              | none                            | deployment   | 3     |
| `link.revoked.title`                | This link is no longer active                                                                                                                                                  | Link error page              | none                            | deployment   | 3     |
| `link.revoked.body`                 | The secure link was withdrawn. Please contact whoever sent it to you.                                                                                                          | Link error page              | none                            | deployment   | 3     |
| `link.invalid.title`                | This link is not valid                                                                                                                                                         | Link error page              | none                            | deployment   | 3     |
| `link.invalid.body`                 | The secure link could not be read. Please check the link or request a new one.                                                                                                 | Link error page              | none                            | deployment   | 3     |
| `formClosed.title`                  | This form is not accepting responses                                                                                                                                           | Form state screen            | none                            | form         | 2     |
| `formClosed.body`                   | The questionnaire is closed. Please check back later or contact the sender.                                                                                                    | Form state screen            | none                            | form         | 2     |
| `formUnavailable.title`             | This form is not available                                                                                                                                                     | Form state screen            | none                            | deployment   | 3     |
| `formUnavailable.body`              | We could not open the questionnaire. Please try again later or contact the sender.                                                                                             | Form state screen            | none                            | deployment   | 3     |
| `formSuperseded.title`              | This form needs to be republished                                                                                                                                              | Form state screen            | none                            | deployment   | 3     |
| `formSuperseded.body`               | This questionnaire was published by an earlier version of the service and can no longer be filled in. Your answers so far are safe. Please contact whoever sent you this form. | Form state screen            | none                            | deployment   | 3     |
| `recovery.title`                    | We could not resume your session                                                                                                                                               | Error screen                 | none                            | deployment   | 3     |
| `recovery.body`                     | Your session may have ended. You can start again from the form link.                                                                                                           | Error screen                 | none                            | deployment   | 3     |
| `expired.title`                     | Your session has expired                                                                                                                                                       | Expired page                 | none                            | deployment   | 3     |
| `expired.body`                      | For your privacy, sessions end after a period of inactivity.                                                                                                                   | Expired page                 | none                            | deployment   | 3     |
| `completion.title`                  | Thank you, your responses were received                                                                                                                                        | Completion page              | none                            | form         | 1     |
| `completion.body`                   | You may now close this page.                                                                                                                                                   | Completion page              | none                            | form         | 1     |
| `completion.submittedAt`            | Submitted                                                                                                                                                                      | Completion page              | none                            | form         | 2     |
| `completion.reference`              | Reference                                                                                                                                                                      | Completion page              | none                            | form         | 2     |
| `appearance.title`                  | Appearance                                                                                                                                                                     | Appearance menu              | none                            | deployment   | 3     |
| `appearance.mode.legend`            | Colour mode                                                                                                                                                                    | Appearance menu              | none                            | deployment   | 3     |
| `appearance.mode.light`             | Light                                                                                                                                                                          | Appearance menu              | none                            | deployment   | 3     |
| `appearance.mode.dark`              | Dark                                                                                                                                                                           | Appearance menu              | none                            | deployment   | 3     |
| `appearance.mode.hc`                | High contrast                                                                                                                                                                  | Appearance menu              | none                            | deployment   | 3     |
| `appearance.font.legend`            | Font                                                                                                                                                                           | Appearance menu              | none                            | deployment   | 3     |
| `appearance.textSize.legend`        | Text size                                                                                                                                                                      | Appearance menu              | none                            | deployment   | 3     |
| `appearance.textSize.100`           | Default                                                                                                                                                                        | Appearance menu              | none                            | deployment   | 3     |
| `appearance.textSize.125`           | Large                                                                                                                                                                          | Appearance menu              | none                            | deployment   | 3     |
| `appearance.textSize.150`           | Larger                                                                                                                                                                         | Appearance menu              | none                            | deployment   | 3     |
| `appearance.textSize.200`           | Largest                                                                                                                                                                        | Appearance menu              | none                            | deployment   | 3     |
| `appearance.note`                   | These choices are saved on this device.                                                                                                                                        | Appearance menu              | none                            | deployment   | 3     |
| `appearance.apply`                  | Apply appearance                                                                                                                                                               | Appearance menu              | none                            | deployment   | 3     |

## Appendix B: respondent text outside the catalogue

Found by search at `ec18ea19`. Phase 2 opens with a guard that keeps this list complete.

| Location                                                                | Text                                                                                                                                                                                                   | Where it shows                               | Variables          | Proposal                                                     |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------ | ------------------------------------------------------------ |
| `QCMS_PORTAL_BRAND_NAME` (`apps/portal/lib/server/theme.ts`)            | Operator's value                                                                                                                                                                                       | Header, tab title                            | none               | Stays the deployment layer of `header.title`.                |
| `packages/ui/src/native-select-field.tsx`, vendored `select/Select.tsx` | Select an option                                                                                                                                                                                       | Empty choice in a select                     | none               | Into the catalogue; form layer, phase 2. Hard-coded today.   |
| `packages/ui/src/font-registry.ts`                                      | System default, and each face's family name                                                                                                                                                            | Font menu                                    | none               | "System default" into the catalogue; face names stay names.  |
| `packages/a2ui-compiler/src/mapping.ts`                                 | Yes, No                                                                                                                                                                                                | Yes or no question, compiled                 | none               | Form-level default through the compiler; ADR-36 still wins.  |
| `packages/a2ui-compiler/src/repeat-group.ts`                            | Add {item}, Remove {label}                                                                                                                                                                             | Repeating group buttons, compiled            | `{item}` `{label}` | Form-level default through the compiler, phase 2.            |
| `packages/core/src/validate-answer.ts`                                  | Answer must be at least N characters; at most N characters; does not match the required format; at least N; at most N; must be a whole number; Select at least N option(s); Select at most N option(s) | Field error when the question has no message | the bound          | Stay the fallback beneath the form-level default (3.6).      |
| `packages/core/src/validate-answer.ts`                                  | Answer must be text; a finite number; a real calendar date in YYYY-MM-DD form; a boolean; a single option id; an array of option ids; not one of the question's options                                | Field error on a malformed value             | none               | Not overridable: a client fault, not a respondent's mistake. |
| `apps/portal/app/logo/[key]/route.ts`                                   | Not found                                                                                                                                                                                              | Plain body of a missing logo                 | none               | Not respondent text in practice; leave.                      |
| Browser                                                                 | Native validation bubbles                                                                                                                                                                              | Without JavaScript                           | browser's          | Not QCMS's.                                                  |
| react-aria                                                              | Built-in control strings (date segments, number steppers)                                                                                                                                              | Scripted controls                            | library's          | Not QCMS's; localised by the library.                        |
| Challenge provider                                                      | Widget text                                                                                                                                                                                            | Entry, when a challenge is required          | provider's         | Not QCMS's.                                                  |
| API error envelope                                                      | A code and typed details, no sentence other than the kernel's above                                                                                                                                    | Mapped to catalogue keys by the portal       | none               | Codes stay a contract.                                       |
