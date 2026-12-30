# Admin design contracts

**C1. One list of concepts, one order of authority.** The glossary governs words; the spec or
plan doc governs behaviour; the design system card illustrates it; canvases and POCs
(`plan/admin-shell-poc/`, `environment-navigation-poc.html` included) are drawings; shipped
code is evidence, not a ruling. ADR-27 and the SEC controls bind everything, and the admin aims
for WCAG 2.2 AA (`docs/admin-constraints.md`). A new ruling edits a concept in place; dated
amendment stacks stop.

The admin requires JavaScript: without it `apps/admin/app/layout.tsx` shows one message and
nothing else, and the auth screens stay plain forms posting to named server routes (ADR-35,
SEC-1).

The concepts are numbered C1 to C13. C2 to C7, C9, C11 and C12 are section 7; C8 is section 2,
C10 is section 5 and C13 is section 4. Sections 1 to 6 and 8 to 10 are otherwise component
specifications.

## Reading a multi-screen POC

A reading key for the drawings under `plan/admin-shell-poc/`, not a contract.

In a POC file that packs several screens behind a switcher, a shared `.main` is chrome, a
wrapper around the switcher, and a per-screen width is expressed with an inner class. Where a
file draws an inner class, that class is the screen's width; where it draws none, the shared
`.main` stands for every screen in the file. A screen is a sibling container the switcher shows
and hides, not a state of one container.

| POC file                        | Screens drawn                                                                                                                | Where the width lives                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `admin-shell-poc.html`          | 2 - form screen, step screen                                                                                                 | shared `.main` 1600px (chrome)                                    |
| `auth-poc.html`                 | 6 drawings of 5 screens - sign in, sign in (error), 2FA challenge, 2FA enrollment, recovery-code entry, recovery-code reveal | shared `.auth-main` 26rem (chrome)                                |
| `deployment-ops-poc.html`       | 3 - responses index, erasure log, webhooks queue                                                                             | per-screen inner classes, 900px / 1180px / 1820px                 |
| `library-lists-poc.html`        | 2 - question library, forms list                                                                                             | shared `.main` 1080px (chrome)                                    |
| `links-webhooks-poc.html`       | 2 - secure links, webhooks                                                                                                   | shared `.main` 1600px (chrome)                                    |
| `preview-versions-poc.html`     | 3 - preview, versions, version detail                                                                                        | shared `.main` 1600px (chrome)                                    |
| `responses-poc.html`            | 2 - responses list, response detail                                                                                          | shared `.main` 1600px (chrome)                                    |
| `settings-newquestion-poc.html` | 2 - settings, new question                                                                                                   | per-screen containers: `.settings-shell-body`, `.page-main` 40rem |

The other three files draw one screen each, and their switchers toggle a state of it:
`add-question-poc.html`, `question-editor-poc.html` and `rules-screen-poc.html`.

A multi-screen file also hides whole screens from a file-by-file scan, so the table is the
list to read from. When the POCs are regenerated, one file per screen removes the need for
this section.

## Demoing an overlay in a frozen card

A frozen design card under `plan/admin-theme/` that specifies an overlay (a menu, a popover,
anything absolutely positioned) carries at least one demo showing it composed inside the shell
it ships in, not only in an isolated box, so a clipping container is visible at freeze time.
Existing cards gain the composed demo when they are next touched.

## 1. Breakpoints

Two, tokenized, no others (C11):

- `--bp-compact: 640px` - below it, tables drop their droppable columns (the
  Version column never drops, `plan/admin-mobile-stance.md`), side-by-side panes
  stack, and dense chrome tightens.
- `--bp-sidebar: 1024px` - at and above it, the rail is a 240px grid column; below
  it, the rail collapses to a disclosure.

"Panes stack rather than shrink" keys to `--bp-compact` unless the panes are the rail itself.
Media queries cannot read custom properties, so the token is the single named constant
in the sheet header that every query cites by comment; the number appears nowhere
else.

## 2. Table

**C8. Lists first; a row opens a side sheet; create and edit are screens.** A list is one
table family. Selecting a row opens a side sheet (a bottom sheet below 640px) with its detail
and its row acts. Creating or editing is a screen of its own with its actions in the heading
row.

One family, `qcms-table`:

- One class family, one scroll wrapper, one positioning-region wrapper for row menus.
- 44px rows (`--admin-table-row-h`), header 0.72rem strong-border underline, cell
  padding 0.4rem 0.6rem, `tabular-nums` on numeric and stamp columns.
- No zebra striping, on any table. The 44px row and hairline dividers carry the row rhythm,
  and zebra fights the ownership-grid contrast where the two meet. The frozen card
  (`plan/admin-theme/ds-table.html`) and the two POCs that copy it stripe and are annotated as
  superseded by this section.
- The table wrapper carries no border and no radius; a table takes its border from the
  surrounding card.
- Sortable headers, a selection column and a skeleton state ship only where a screen
  needs them; when one does, it uses the frozen card's shape (`aria-sort` headers, leading
  checkbox column).
- Compact width: every table states which columns drop at `--bp-compact` and
  resets its `min-width` there so the scroll container is the fallback, not the
  default experience.

**Row action.**

- A row that goes somewhere carries a real anchor in its identifying cell, so open-in-new-tab
  and middle-click work. There is no whole-row click handler.
- A row that acts and has no address carries no anchor. It gets a `<button>` in a trailing
  action column whose accessible name carries the row's subject ("Add q_x version 2", never
  "Add" repeated down the column). The test is whether the row has an address; this is not a
  licence to prefer buttons.
- Rows with an author-controlled order get the grip menu; rows without one get a plain
  trailing menu or inline actions, never a grip.

**Identifying columns.** The rule turns on how the id is minted, not on its type.

- **Opaque ids** (`ses_`, `lnk_`, `whk_`: random bytes, uniformly long) render the type prefix
  plus 8 characters (`ses_45cf6345`), monospace, tabular, with a copy control. A stated prefix
  cannot be mistaken for a whole id.
- **Derived ids** (`frm_`, `q_`, `opt_`: minted from author-written text) render whole, never
  cut to a prefix. A truncation of a derived id is itself a valid-looking id of the same kind.
  A copy control is welcome.
- **Ellipsis truncation of an id is forbidden.** A truncation that looks like data invites
  someone to copy a value that is not one.
- The copy control's accessible name carries the entity and the value ("Copy session id
  ses_45cf6345"), not a bare "Copy".
- The whole id is in the markup either way: the characters an abbreviated column does not show
  are rendered inside `.qcms-visually-hidden` in the same cell, so assistive technology reads
  the whole id, a selection copies the value, and the browser's in-page search finds it.

**Timestamp columns.**

- A timestamp renders date, a clock without seconds, and the zone. The shape is
  `QCMS_LOCALE`'s through `Intl` (ADR-27; default en-GB, `2 Aug 2026, 23:45 UTC`); this
  contract governs precision only, and `apps/admin/lib/i18n/format.test.ts` asserts no seconds
  and no milliseconds.
- Every time is in the operator's own zone, named, through `components/operator-time.tsx` and
  nothing else. The server render paints no time.
- A day-only column derives its day in the operator's zone through the same path. It has no
  clock.
- The response filters and the export range read their days in the applied filter's zone,
  carried as `tz` in the address.
- One thing stays UTC on purpose: the mint dialog's expiry promise, named in its hint, because
  it states what the API enforces for a respondent who may be anywhere. The links table shows
  that instant on the operator's clock with the zone named.

**List controls (C7).** Search, filters, sort and paging sit in one row in the content column,
between the heading row and the list, in the order Search, status, type or other, sort. The
URL carries the state, so a filtered list can be bookmarked and reloaded. Below
`--bp-compact` the row collapses to a disclosure named "Filters".
The filter form is a `<form role="search">` with the accessible name "Filters", and the row
carries the count of active filters.

Forms and Questions are the exception: their list filters are the area's primary,
always-present controls, so they sit in the rail instead, in the same order, in the same
`<form role="search">` named "Filters" and with no visible title. Below `--bp-sidebar` they
collapse with the rail's own disclosure. Every other list keeps the content-column row.

## 3. Empty state

The frozen card's shape, everywhere: centred panel, `1.5px dashed
var(--color-border-strong)`, surface background, an `h2`, one sentence, and a
primary CTA when a creating action exists on that screen. Variations:

- Filtered-empty keeps the panel, swaps the heading to "no matches", keeps
  "Clear filters" as the CTA, drops the explanatory sentence.
- When the creating action is already present on the screen, the panel names it and carries no
  CTA button. A second copy of the control would duplicate an accessible name, and a
  scroll-to control is a new pattern invented to fill a gap.
- The bare muted paragraph and the "reassuring" green variant are not used.

**A failed read is not an empty state.** On a failed read the screen renders the error alert
and nothing that states or implies anything about the collection that failed to load: no
empty `<ul>`, no empty-state panel, no "no items" sentence, no zero count, no creating CTA
presented as the answer to an empty collection. Chrome that remains true stays: the page
heading, a filter control, the rail, and a creating action that still works. The distinction
is claim versus capability, so a page passes an explicit failed-versus-empty distinction into
its client components instead of collapsing both into `[]`.

## 4. Status badges

**C13. Words come from the glossary, and people pick rather than type.** One name per thing
and per state, sentence case, plain names with a one-line meaning. Values from a known set
(roles, environments, forms) are chosen from a list. Names are shown, not ids; where an id is
shown it is monospaced. Colour never carries meaning alone, and environment colours are never
status colours.

One family (`.qcms-tag`), one metric (0.75rem / 600 / 1px border / `--radius-sm`), and one
colour-per-state map held in one place in the sheet:

- draft = neutral, published/current = success, deprecated/superseded = muted,
  active = **success** (an active webhook endpoint is a healthy one; info-blue
  reads as "informational", which "active" is not), inactive = muted,
  dead-lettered = danger (one label: "Dead-lettered"), flagged = warning.
- One label per state. A state never has two names on two screens.
- Counts (issue badges) are the same family with a numeric body; they are not a
  second component.

## 5. Dialogs

**C10. Confirmation scales with consequence.** Plain confirm for reversible acts, preview for
acts that change who can do what, typed name for irreversible acts, step-up for Site
administrator acts. The button names the act. The assistant acts only through a card, except
reversible edits to the open draft in the agent builder.

- `role="alertdialog"` for every confirm whose action is destructive or carries a
  stated consequence (erase, revoke, rotate, deactivate, publish, close, reopen,
  step removal, retarget, redeliver-all); plain `role="dialog"` only for neutral
  input surfaces (mint, add, edit).
- One overlay implementation: fixed-position backdrop, one dialog surface with
  `1px solid var(--color-border)`, one shadow recipe.
- One button order: the act first, Cancel last, left-aligned.
- Destructive confirms use `.btn-danger`; a destructive action never carries a
  primary-styled confirm button.
- No inline `<details>` confirms for anything consequence-bearing.
- Every destructive confirm names the environment it acts in, in its title and on its button
  ("Erase permanently from Production").
- The erasure's typed confirmation is the last 8 characters of the session id, highlighted in
  the dialog.

## 6. Save model

A screen states one save model per scope:

- Autosaving screens (the form builder) carry the ambient save strip, `aria-live="polite"`,
  and it is the only screen-scope save statement.
- Manual screens with a Save button carry a visible statement of the manual
  model near the button, and never an ambient "Saved" strip beside it.
- Read-only screens say nothing. No strip reuses the save-status styling for identity
  metadata.

**The strip.** It shows the state alone (`Last saved <date time>`, or `Not saved yet` before
the first save) in one slot anchored to the end of its row, with the model sentence one press
away behind a `?` beside it. The sentence is on the screen it describes, never a `title`
attribute, a tooltip or a link to documentation. The step screen carries `AutosaveFlash` (one
save, confirmed, then gone) and never the strip. The notices that interrupt, autosave paused
and save failed, are on both screens.

**Nested scopes.**

- A nested scope that persists on its own states its own model where its control is, visibly
  bound to that scope.
- A nested scope that does not persist may disclaim that it does not (the question preview's
  sandbox sentence), never in the save vocabulary: no "Saved", no timestamp, no reuse of the
  strip's styling. It never acquires a save control to justify the sentence.

**The builder's form settings autosave.** They save on the builder's own debounce, held by the
builder beside the draft so that selecting a step cannot cancel a pending save, and they feed
the ambient strip. A refused settings write is stated in the settings panel's own live region,
beside the controls, because a live region must already be mounted to announce. Accepted
costs: a failed settings save is not visible from the step screen until the reader returns,
and two deployment-facing switches save on edit (the number field commits on blur; the
settings apply at the next publish, not to a running form).

**The rule editor buffers.** It is a wizard in a dialog with Cancel and Save: the dialog holds
the rule and only Save puts it into the draft. A new rule is minted on Add and added on Save,
so cancelling leaves nothing behind. The dialog states no model, because Save beside Cancel
makes it legible; a nested scope without that pair still owes a statement. Accepted costs:
work in an open dialog is unsaved, the strip says nothing about it, and the engine's verdict
on the rule is the verdict on the last saved rule until Save. The dialog's own feedback
(`eligibleTargets`) covers the ordering rule while it is open.

## 7. Navigation concepts

**7.00 One function per screen, navigation through the left rail, no nested screens.** A
screen does one function; moving between screens is the rail, the tabs, the top bar and the
breadcrumb; and no screen is drawn inside another. Tabs are allowed for alternative views of
one function (Audit: Access, Assistant, Requests). A create or edit flow is a screen of its
own, entered from its parent's content and keeping the parent's rail row or tab current
(C7), not a screen within a screen.

**C2. The top bar is the app.** One bar, identical in every area, no layout shift: rail
toggle, wordmark, workspace switcher, the areas the caller's grants reach, assistant, avatar.
Personal things (My account, My access, Appearance, Sign out) live in the avatar menu.

**C3. Three scopes, each with one chooser.**

- **Site:** Site configuration, Site administrators only: Workspaces list, New workspace,
  Accounts, Site administrators, Approval requests, Site audit, Shared question library.
- **Workspace:** Questions, Forms, Workspace and Operations show the current workspace only;
  the top bar switcher is the only way to change it. The area is always named "Workspace".
- **Environment:** Operations only: the Operations group with the environment menu and Exit,
  and the leave guard. Outside Operations a per-environment fact is a read-only chip and an
  action names its environment in its own step.

**C4. The rail is the area's list of screens, and it is fixed.** Every screen of an area shows
the same rail with the same rows; only the current-row mark moves. A row is a link to a screen
of this area: clicking it changes the content column and nothing else. The rail holds no
title, no actions, no sub-menus and no per-screen content. A row the caller cannot open is
absent, never disabled. It holds no filters either, except on Forms and Questions, where the
list filters are the area's own primary controls: the lists of those two areas have no rail
rows at all, and the filters are all their rails hold. Inside one form or one question the
rail is the item's instead (C5).

- The rail is one frame (`apps/admin/components/rail-frame.tsx`): `<aside>` holding one
  `<nav>`, every row an anchor, 240px wide, under the top bar, sticky, viewport height,
  scrolling on its own. It is a sibling of the capped content column: a width cap governs the
  content, and the rail is additional to it.
- Every row leads with an icon.
- The rail is one element at both widths, a disclosure below `--bp-sidebar` and the open
  column above it, never two copies.
- A row carries the name its screen carries.
- No rail row leaves its area, and none is a back row. The breadcrumb is the way back.

**C5. Inside one item, its screens are rail rows in Forms and Questions, and tabs elsewhere.**
There is never a second rail.

- **A form, in Forms.** The rail is the form's: a group headed "Form" with the rows Form
  details, Rules, Preview and Versions, each a route, then a group headed "Steps". The same
  rail stands beside every screen of the form, Publish, Move form and one version included,
  and the current-row mark is on the screen being served.
- **A form's steps are positions on Form details, not screens.** On Form details the Steps
  group is the step navigator: it selects a step in place and carries the issue counts, the
  step menus and "Add step". While a step is selected the Form details row is marked open
  rather than current, and choosing it returns to the form's own settings. On the form's
  other screens the same group lists the steps as links to their fragment on Form details. A
  step is a fragment, never a route, and Validation is a selection on Form details, not a
  route.
- **A question.** The rail is the question's: a group headed "Question" with one row per
  editor panel, then its versions. Panels and versions are positions on the one screen. The
  panel rows are derived from `apps/admin/lib/questions/panels.ts`, and New question carries
  the same panel rows as a jump list.
- **Tabs** sit at the top of the content column, carry the horizontal selection mark
  (`.qcms-selrow--h`), and are routes. They are for an item inside an area whose rail is
  fixed (a form in Operations), where the rail keeps the row the item was reached from as
  current, and for alternative views of one screen (Audit: Access, Assistant, Requests).
- A row or tab the caller cannot open is absent, and the screen being served is always
  offered.
- Tabs or filter: tabs when the views differ in columns or acts; a control that only narrows
  one list is a filter.

The drawings put a form's screens and a question's panels in different places from one POC to
the next; the rail rows above are the Code Owner's ruling and the screens deviate from the
drawings where they differ.

**C6. One page header on every screen.** Breadcrumb row (area, section, item; names, not ids;
last crumb is not a link), then the one heading with a one-line description, with actions at
its end. The heading is the only title, and it sits at the same height on every screen. An
Operations trail starts below the area, because the top bar's Operations group already names
it.

**C7. Sub-actions live with the content they act on.** Navigation takes you to another screen
or scope and changes nothing; it lives in the top bar, rail, tabs and breadcrumb. A sub-action
does something to what is already on the screen: it creates, saves, changes, removes, or
narrows it (create, save, lifecycle, destructive, search, filter, sort, paging, add step, new
version, per-row acts). A sub-action sits in the content column at the level it acts on, never
in the rail or top bar.

- **The test:** "does it take me somewhere, or does it do something to what is here?" A
  control that starts a create or edit flow is a sub-action even when the flow has its own
  URL; that screen is entered from its parent's content and keeps the parent's rail row or
  tab current.
- **Placement by level:**
  - the screen (create, save, cancel, lifecycle, destructive): in the heading row, one primary
    per region, destructive and rare acts in "More actions", last, after a separator;
  - a list (search, filter, sort, paging): in a row directly above or in the list (section 2);
  - a row or part (row acts, step menu, add step): in the row, its menu or its side sheet.
- No bottom action bars. A control does one thing and is named by its verb.
- **Not sub-actions:** scope choosers (workspace switcher, environment menu) apply to every
  screen of an area and persist across navigation, so they are C3 and stay in the top bar;
  shell controls (rail toggle, assistant button, Appearance, Sign out) act on the shell, not
  on content, so they are C2. Exit is navigation.

**C9. One selection mark.** Every list that marks a current or chosen row (rail, tabs, top bar
menu, menus, pickers) uses the same mark: a 3px accent edge, tinted fill, accent text; never
colour alone; exactly one current row per list.

**C11. Two breakpoints, one collapse.** 640px and 1024px, no others (section 1). Above 1024px
the top bar toggle (or `Alt+Shift+S`) collapses the rail to a 56px strip over 200ms (none
under reduced motion), remembered per browser. Below it the rail is a disclosure named "Menu".
The assistant docks beside the content and may hold the rail collapsed from 1024 to 1279px
without changing the saved choice. The content column grows to its own cap (section 8) and the
dock takes the width left over: never less than the width the operator chose (320 to 560px,
400px the default, `apps/admin/lib/agent/panel.ts`) and never more than 720px. The page body
never scrolls sideways.

**C12. A screen goes without a rail only by a named exception.** There are two. The agent
builder's top bar is one row: the two-way switch (Editor, Assistant), its subject, and
its actions; Editor returns to the form screen the user entered
from. New form draws no rail because the Forms
list has no rail rows and a creating screen filters nothing; it keeps the breadcrumb row, the
heading and the actions every other screen has.

### Areas and their rails

Every screen of an area shows these rows and no others.

| Area               | Reached from                                   | Rail rows                                                                                                                     |
| ------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Questions          | top bar                                        | none; the rail holds the question library's filters                                                                           |
| Forms              | top bar                                        | none; the rail holds the form library's filters                                                                               |
| Workspace          | top bar                                        | Members, Access groups, Settings, Audit                                                                                       |
| Operations         | top bar                                        | Forms, Delivery failures, Erasure log                                                                                         |
| Site configuration | top bar, Site administrators only              | Workspaces, Accounts, Site administrators, Approval requests, Site audit, Shared question library (at two or more workspaces) |
| Account            | avatar menu                                    | My account, My access                                                                                                         |
| Agent builder      | a form screen's switch, or the New form screen | none (C12)                                                                                                                    |

Screens inside one item (C5):

| Item                  | Its screens or positions                           | Drawn as                                   | Rail row current           |
| --------------------- | -------------------------------------------------- | ------------------------------------------ | -------------------------- |
| A form, in Forms      | Form details, Rules, Preview, Versions; then Steps | rail rows; steps as the navigator or links | the screen being served    |
| A question            | its editor panels; then its versions               | rail rows                                  | the open panel and version |
| A form, in Operations | Responses, Links, Webhooks, Availability           | tabs                                       | Forms                      |
| Audit, in Workspace   | Access, Assistant, Requests                        | tabs                                       | Audit                      |

Where the named sub-actions sit (C7):

| Sub-action                                          | Sits in                                           |
| --------------------------------------------------- | ------------------------------------------------- |
| New question, New form                              | the list's heading row                            |
| New version                                         | the question's heading row                        |
| Add step                                            | the step navigator in the rail on Form details    |
| Publish                                             | the form's heading row                            |
| Move form                                           | "More actions" in the heading row on Form details |
| Grant, New access group, New workspace, New account | the section's heading row                         |
| Archive workspace                                   | "More actions" on Workspace Settings              |
| Erase responses                                     | "More actions" on a form's Responses tab          |

- The Workspaces list and New workspace are Site configuration screens and keep its rail.
  There is no "All workspaces" row; everyone else changes workspace with the top bar switcher.
- In Operations the forms table is the form picker. Inside a form the Forms row is current and
  the tabs and breadcrumb name the form.
- My account and My access share the Account rail. Their sections are headings in the page.
- A question has one screen; its editor panels and versions are the rail rows of C5.

### The agent builder

The agent builder draws no rail and no breadcrumb row (C12). The exception covers the two
build routes only, `/forms/[formId]/build` and `/forms/new/build`; New form draws no rail
either, but keeps its breadcrumb row. The top bar shows one group: the title "Assistant:" with the
form name (or "New form"), and the screen's actions. There is no heading row, no breadcrumb row
and no environment menu. The top bar is one row at every width: the switch is a pair of links
drawn as one segmented control, the side shown filled, each side its icon alone below 40rem.
Form details, Rules, Preview and Versions carry the same switch at the end of their heading row.
Editor returns to the form screen the tab entered from when that is one of those four,
else Form details. Below 64rem the assistant pane and the
preview are two tabs. The screen is one viewport tall: only the panes scroll. The preview is the
left column and keeps `BUILDER_PREVIEW_MIN_WIDTH` (480px); the assistant pane is the right column
and gives way first, with the dock's range of 320 to 560px, its 400px default, its resize edge on
the pane's inline start and its remembered width (`apps/admin/lib/agent/panel.ts`). The docked
assistant does not render here. At 1280px and wider the appearance editor is a 320px full-height
column on the preview's leading edge, open by default and remembered open or closed in the
`qcms-builder-appearance` cookie, and the preview's minimum then holds both (800px); narrower, it
lies over the preview while asked for and is not remembered. Its toggle is the first control of
the preview toolbar, on the edge it opens from. A selected segment is filled with the primary
colour, outlined in high contrast and drawn as Highlight in forced colours.

Before a new form exists, `/forms/new/build` draws neither pane, Publish nor the switch: the
conversation is one sheet centred under the top bar, at most 45rem wide, edge to edge below the
compact width (C11). Its header names it, "Build a form with the assistant", and holds New
conversation and a close link back to New form. It is a page drawn as a sheet rather than a modal
dialog: nothing sits behind it, and Escape stays with the composer and the cards. A pending create
card's outline folds into the sheet as a disclosure. Once the card is confirmed the builder opens
on the new form as above, with the same conversation.

## 8. Spacing and typography

**Portal and admin are different apps.**

- The two token vocabularies are separate systems by decision. Admin keeps `--admin-*` and
  `--font-admin`; the portal keeps `--space-*`, `--type-*` and `--font-portal`. Neither is the
  other's fallback, a value differing between them needs no justification, and neither sheet
  names a counterpart token.
- The admin runs Tailwind's default type scale, not the portal's `--type-*` floors
  (`docs/admin-constraints.md`).
- A constraint proven for the portal does not transfer to the admin, and is not cited in an
  admin decision without being established for the admin on its own terms. Before citing a
  rule, find where it is stated and check what it is scoped to.
- ADR-27 binds both apps. "Different apps" licenses no second accessibility standard: the
  admin aims for WCAG 2.2 AA (`docs/admin-constraints.md`).

**The content column and the top bar are left-anchored, not centred.** The capped content
column is anchored to the left of its available space; where a rail is present the column
begins at the rail's edge. The top bar is uncapped and anchored the same way, so the wordmark,
the navigation and the page content share one left edge.

- The bar and the column both spend one token, `--admin-section-pad` (1.25rem), which is what
  makes the shared edge.
- A width cap sets how wide the column may be, and there are two: 1600px (`wide`) for every
  screen, and 640px (`prose`) where the screen is one short form. `apps/admin/lib/measure.ts`
  holds the cap per route. The agent builder alone is uncapped (`full`). Several POCs draw a
  list, a log or an Operations screen at a width of its own (900px, 1080px, 1180px); the two
  caps are the Code Owner's ruling and those screens deviate from their drawings.
- Width has two layers where the drawing has two. A screen whose POC draws an inner element
  takes its cap in `measure.ts` and carries the inner width on the element itself
  (`.qcms-editor-column`, `.qcms-respondent-frame`), so the inner element renders at its drawn
  size.
- The respondent frame is a drawn element, not a width: a bordered inset with a bar above it,
  wrapping the theme island's carrier, with the bar outside `data-qcms-theme-scope` and
  painted in the admin's own tokens.
- `/webhooks` takes the 1600px cap, narrower than its drawing (1820px), because no token is that wide.

## 9. Author-authored text of unbounded length

An author can name a question `q_at_fault_accident_followup`, and no single container owns
what happens then. One rule covers every container:

> Wherever an id is rendered, **the exact value must be obtainable without
> reading it off the screen**. A container that cannot guarantee the whole id
> renders unbroken provides a copy control, and never truncates.

- **Characters lost: forbidden for an id, anywhere, by any mechanism.** That covers ellipsis
  truncation, chopping at a container edge, and a table's identifying column (section 2).
- **Nothing lost, but a line reads as a whole value: permitted with the copy control.** A wrap
  that breaks mid-token loses no characters, but its first line reads as a plausible complete
  id, so the value must be recoverable.
- **Prose may truncate.** `.qcms-answer-preview` is how a bounded field behaves: a cap chosen
  by measurement, the measurement written into the sheet beside it, and an ellipsis that means
  "there is more". Identifiers are the special case, not the general one.

## 10. The environment indicator

The environment context lives in the top bar's Operations group only (C3).

**Environments never use status colours.** Not success, not warning, not danger. An
environment is a **place**, and a warning hue on it says "something is wrong" about
an ordinary test environment while leaving the app no colour for a real warning
beside it. The families are `--color-env-prod` with `--color-env-prod-foreground`, and one
border, subtle and foreground triple per non-prod slot: `--color-env-test` for slot 1 and
`--color-env-2` to `--color-env-6` after it. All are generated by `plan/admin-theme/build.mjs`
with the same contrast gate as every other token and present in all four fields (light, dark,
and both high-contrast fields).

**The anatomy.** The Operations group is the indicator: it takes the 2px border and the fill,
and the chip inside it is transparent and writes the environment's name. Outside that group,
in the menu's own rows, the chip carries the colour itself.

- `prod`: **solid** `--color-env-prod` with `--color-env-prod-foreground`.
- any non-prod environment: **outlined**, in the tint its list slot was given: slot 1 is
  `--color-env-test` on `--color-env-test-subtle` with `--color-env-test-fg`, and slots 2 to 6
  take the `--color-env-2` to `--color-env-6` families in list order, then repeat.
- the set could not be read: the group stays neutral on `--color-border-strong`, static, with
  nothing to press, and the chip's own border goes **dashed** where it draws one.

The tint is read from the switcher's own kind and slot, so the group and the name it holds
cannot disagree.

**Zero layout shift between environments.** The group keeps its 2px border in every state and
the chip is 24px inside a 32px trigger, so switching environments changes neither the top
bar's height nor the content column's position.

**Colour is never the only carrier** (WCAG 1.4.1): the name is written, the three
states differ in fill as well as hue, the trigger's accessible name states the
environment in words, and a visually hidden `role="status"` line announces the
change after a switch, not on every render.
