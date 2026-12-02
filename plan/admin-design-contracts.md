# Admin design contracts (Wave 3 gate)

**Scoped exception: environment-navigation exploration (2026-10-28).** The Code
Owner explicitly requires `admin-shell-poc/environment-navigation-poc.html` to guide
flow, navigation and interaction only. It is **not a source of truth for look and
feel**, and the general “POCs win” wording below does not give this particular POC
visual authority. Use existing application components, approved screen contracts
and design tokens. Its persona permissions and simulated backend behavior are not
policy. See the [implementation handover](environment-navigation-implementation.md)
for the agreed flows, audited access rules and implementation gaps. This exception
does not change the authority of the other screen POCs.

**A ninth contract was added 2026-08-21** (§9, author-authored text of unbounded
length). It is **not** covered by the confirmation below, which was given over
eight: it was found by shipping Wave 3 rather than by the POC audit, and it is
flagged for the Code Owner as a new answer rather than a restatement of a
confirmed one.

**Status: CONFIRMED by the Code Owner, 2026-08-20.** All eight contracts are now
normative. C1 is closed at §7a (Settings keeps a rail as a written exception) and
§8 is closed in the Code Owner's framing (portal and admin are different apps);
contracts 1-6 were confirmed in the same ruling ("all agree").

**§7 was re-ruled 2026-10-24 (Code Owner): every screen has a rail.** §7.0 states
the eight rulings and governs the rail; §7a's exception is superseded by it.

**ALL DESIGN AND TECHNICAL LIMITS ON THE ADMIN ARE REMOVED, 2026-08-22 (Code Owner):**
_"remove all limits on the admin portal."_

Taken together with the ruling below, this means the admin is built to its POCs and to
nothing else. **No contract in this document constrains an admin screen against its own
POC.** Where a POC draws it, that is the design: buttons where it draws buttons, JavaScript
where it needs JavaScript, per-screen widths where it sets them, and whatever rail each
screen's POC gives it.

The clauses below are retained as **description and rationale**, not as constraints. They
remain useful for a screen no POC covers, and for explaining why shipped code looks as it
does. They no longer overrule a drawing.

**Three things this seat has NOT removed, because they are not design limits and removing
them is a product decision rather than a workstream one.** Named here so the omission is
visible rather than assumed, and awaiting an explicit word either way:

- **WCAG 2.2 AA.** A standing non-negotiable in this seat's charter, a Code Owner human gate
  at task 030, and §8's own ruling says "different apps" never licensed a different
  accessibility standard.
- **ADR-27** (no hardcoded user-facing strings, locale-aware formatting).
- **SEC-1 to SEC-13.** Security controls, verified as a system by task 040, whose sign-off
  is a launch gate.

If "all limits" is meant to include any of those three, say so plainly and it is recorded
the same way. This seat will not infer it from a design instruction.

**AUTHORITY REVERSED, 2026-08-22 (Code Owner): the POCs win. "This is the approved
design."**

This document was written on the opposite premise, stated twice below: _"Anything a POC
draws that contradicts a contract here is wrong by definition; the contract does not bend
to the drawing."_ **That is no longer the rule.** Where `plan/admin-shell-poc/*.html` and a
contract here disagree, the POC is the approved design and this document is what changes.

The Code Owner's example, and the case that prompted the ruling: `question-editor-poc.html`
draws a rail carrying a `.rail-lifecycle` **action block** (`:589-598`), which §7 then
forbade. That clause was overruled during the POC work, the ruling stands generally rather
than only for that screen, and §7 no longer carries it.

**A blocker this seat raised and then withdrew.** I first recorded that "the POC wins" was
underdetermined because the eleven POCs contradict each other, citing four rail contracts and
five main caps from `plan/admin-poc-consistency-audit.md` §4. **That was wrong, and the Code
Owner corrected it: there is one POC per screen.** Checked rather than argued -

- `admin-shell-poc` draws the step screens (`<h1 class="step-heading">Life insurance`,
  `Step 2:`); `rules-screen-poc` draws the Rules screen (`<h1 class="rules-h1">Rules`).
  Different screens.
- All eleven carry distinct titles: the shell, the rules screen, the question editor,
  library lists, links and webhooks, preview and versions, responses, deployment ops,
  settings and new question, the add-question dialog, and auth. **No two draw the same
  screen.**

So the four "rail contracts" were four **screens** each drawing its own rail, and the five
"main caps" were per-screen caps. Neither is a contradiction. They read as one only under the
assumption that a single component must serve every screen - which is the assumption this
document imposed, and which the ruling above removes.

The consistency audit's framing needs reading in that light: what it recorded as _"the same
eight questions answered two to seven different ways"_ is, under this ruling, **per-screen
specification** rather than inconsistency.

**Wave 3 is unblocked.** Anything a POC draws that contradicts a contract here is
wrong by definition, and that is now a statement about shipped work rather than
about proposals: `plan/admin-shell-poc/*.html` remains eleven inconsistent
proposals, and this document is the tiebreak whenever they disagree.

Original header follows.

**Status:** draft for Code Owner confirmation, 2026-08-19. This is the
document `plan/admin-redesign-implementation-plan.md` §3 gates Wave 3 on: the
eight questions `plan/admin-poc-consistency-audit.md` §4 found the eleven POCs
answering two to seven different ways, each answered exactly once. Every contract
below is a recommendation with its source named; the two marked **[Code Owner
decision]** are genuinely open and block only their own items, not the rest.

Once confirmed, these contracts are normative for Wave 3 implementation and for
the Wave 4 POC regeneration. Anything a POC draws that contradicts a contract is
wrong by definition; the contract does not bend to the drawing.

**Standing correction, 2026-08-22 (Code Owner): there is NO no-JS requirement in the admin.**

Several arguments in this document, and at least one instruction this seat gave a lane,
treated "works without JavaScript" as an admin constraint. **It is not one.**
`docs/PROJECT_GOAL.md:339` scopes it: the no-JS path exists for _"the browsers an
institutional or government **respondent** runs"_ - the portal. The admin's auth screens
keep named no-JS route handlers for a different reason entirely (ADR-35 / SEC-1: not moving
the flow into client JavaScript and republishing the endpoint set), which is an architecture
constraint on that flow rather than a general rule.

What this invalidates, named so it is not re-derived:

- **§7's "rail items are anchors, not buttons" loses its no-JS justification.** An anchor is
  still the right element for a row that _navigates_ to another route, because that is what
  an anchor means and it is what makes open-in-new-tab work. That half stands. The no-JS
  half does not, and it was never the admin's requirement.
- **§7a's Settings rail was built on the wrong constraint.** #562 chose fragment anchors and
  `:target` over the POC's panel-switching buttons, and this seat told that lane the rail
  "must remain usable without JS" as a floor. **That instruction was wrong.** The POC draws
  `<button>` elements calling `showSettingsPanel()`, and under the POC-wins ruling above,
  that is the approved design.
  **Superseded 2026-10-24 by §7.0 ruling 2:** rail items are anchors, never buttons, on
  every rail; Settings items are `#fragment` anchors that select the panel. The no-JS
  point above still stands: no rail needs a no-JS path.
- **#570's anchor work is unaffected.** Its argument had two halves - a whole-row click
  handler is a control only a mouse understands, and it cannot be opened in a new tab.
  Neither depends on scripting being off.

**Carried further, 2026-09-27 (Code Owner): the admin now REQUIRES JavaScript, and stops at
a message without it.** The 2026-08-22 correction said no-JS is not a requirement here; this
says the opposite thing is, which is the stronger statement and settles every question the
correction left open by removing the case rather than arguing about it.
`apps/admin/app/layout.tsx` is where it is enforced, because every admin route renders
through that layout, sign-in included. With scripting disabled an operator gets one
catalogued message (`requiresJs.title` / `requiresJs.body`, ADR-27) saying the admin needs
JavaScript and to enable it and reload; nothing else is visible or focusable, including the
sign-in form and the whole shell. The mechanism is a `<noscript><style>` block, which needs
no CSP change: `apps/admin/lib/server/csp.ts` already grants `style-src 'unsafe-inline'` for
Tailwind, and nothing script-shaped is introduced.

Four consequences, named so they are not re-derived:

- **No-JS is still a portal requirement and is untouched.** The scope in
  `docs/PROJECT_GOAL.md` is the browsers a **respondent** runs, and `apps/portal` and
  `@roonga/qcms-ui` are unchanged by this.
- **The auth route handlers stay exactly as they are** (Code Owner, 2026-09-27). ADR-35 /
  SEC-1 keep sign-in, the 2FA challenge and enrollment, and both recovery screens as plain
  forms posting to named server routes, and the reason is that a credential, a TOTP code and
  a recovery code never pass through client JavaScript - not no-JS support. That reason is
  untouched by this ruling, so the handlers are untouched too. What changes is that nothing
  reaches them with scripting off.
- **The no-JS sign-out decision of 2026-07-31 is SUPERSEDED** (Code Owner, 2026-09-27). That
  decision kept a plain POST sign-out button rendered on every page, revealed by a
  `<noscript>` rule while the two topbar menu triggers were hidden, so a scriptless operator
  could still end a session. It is deleted: the shell it sat in is never on screen without
  scripting, so it was a control nothing could show. What remains in
  `apps/admin/components/account-menu.tsx` is the `hidden` POST form itself, because
  `requestSubmit()` on it is how the scripted menu item signs out, and the `/sign-out` route
  behind it is unchanged. Sign-out stays a POST rather than a GET for the reason SEC-1 always
  gave; only the scriptless affordance is gone.

  **The pairing this depends on is asserted rather than assumed.** A scriptless operator with
  no way to sign out would be a defect, so the reason it cannot arise -
  that they cannot sign IN either - is a named claim in `apps/admin/e2e/requires-js.pw.ts`:
  the sign-in form, the 2FA challenge and enrollment screens, and both recovery screens are
  each hidden and unsubmittable with scripting off.

- **§2's row-action and identifying-column clauses lose their no-JS halves**, and each says
  so where it stands rather than only here. The row-action clause read "a real anchor
  (open-in-new-tab and no-JS work)" and now reads "(open-in-new-tab and middle-click work)";
  the element is unchanged and so is the argument for it, because both of those are the
  browser acting on an `href` and a row that merely reacts to a click has none. The
  identifying column still requires the whole id in the markup, for selection, screen-reader
  announcement and in-page search rather than for a scriptless reader. The comments that
  quote either clause verbatim were corrected with them.

## Reading a multi-screen POC

**Added 2026-09-06 under the Code Owner decision of 2026-09-05 (issue #678).** This is a
reading key for drawings that already exist, not a tenth contract: it constrains no design,
it says what the files are already saying. It is written down because the same misreading
produced four wrong route caps and two mid-lane corrections during the #648/#657 work, and
nothing in the repository warned the next reader.

**The key, in one line.** In a POC file that packs several screens behind a switcher, a
shared `.main` is **chrome** - a wrapper around the switcher, an artefact of packing several
screens into one page - and a **per-screen width is expressed with an inner class**. A
shared `.main` is **not** each packed screen's width answer.

The convention is only visible by comparing two files, which is why it needs stating.
`plan/admin-shell-poc/deployment-ops-poc.html` gives each of its three screens its own inner
class (`.ops-inner--responses` 900px, `.ops-inner--erasures` 1180px, `.ops-inner--webhooks`
1820px), and its wrapper says nothing per screen.
`plan/admin-shell-poc/preview-versions-poc.html` puts all three of its screens inside one
`.main` at 1600px and draws no inner class at all. So where the author wanted a per-screen
width, they said so with an inner class; a shared cap is the packing wrapper, and the
screen's own answer is one level in.

**Which files this applies to.** Eight of the eleven POC files under
`plan/admin-shell-poc/` pack more than one screen behind a switcher. Verified 2026-09-06 by
opening each file and counting the sibling screen containers its switcher toggles:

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

The other three files draw one screen each. Their switchers toggle a **state** of that
screen rather than a sibling screen, which is why they are not on the list:
`add-question-poc.html` (a dialog variant), `question-editor-poc.html` (draft versus
published version state) and `rules-screen-poc.html` (populated versus empty rules state).

**Issue #678 said six of eleven; inspection finds eight.** The two its own list missed are
`admin-shell-poc.html` and `auth-poc.html`. That is the failure the issue is about,
happening one level up: a scan that under-counts. The table above is the verified set, and
the counting rule is stated with it so the next reader can re-derive it rather than trust
it - a screen is a sibling container the switcher shows and hides, not a state of one
container.

**The list is the load-bearing half, not the key.** A multi-screen file does not only make a
cap ambiguous; it hides whole screens from anyone scanning file-by-file.
`settings-newquestion-poc.html` draws **two** screens, and the second one, `/questions/new`,
was missed entirely on a file-by-file pass - it turned out to be the second-largest width
move in the set. A misread `.main` costs a wrong number, which review can catch. A screen
nobody knew was drawn costs the screen.

**Wave 4 removes the need for both, and that is the durable fix.** When the POCs are
regenerated, regenerate them **one file per screen**. That resolves the ambiguity at the
source instead of documenting it: no packing wrapper to misread, no hidden second screen,
and a file name that answers "which screen is this" without a switcher. This section becomes
obsolete on that day and should be deleted with the old files. Until then it stands.

## Demoing an overlay in a frozen card

**Added 2026-09-07 under the Code Owner decision of the same day (issue #414).** A frozen
design card under `plan/admin-theme/` that specifies an overlay - a menu, a popover, anything
absolutely positioned - carries at least one demo showing it composed inside the shell it
ships in, not only in an isolated box, so a composition defect is visible at freeze time
rather than vendored faithfully into an implementation. `ds-option-grid.html` demoed the row
menu in a 230x180 box it would never live in, and `.qcms-opt-grid { overflow: hidden }`
clipped that menu in the real composition until PR #399 found "Remove option" unreachable by
mouse on a two-option list. Existing cards gain the composed demo when they are next touched,
not in a sweep.

## 1. Breakpoints

Two, tokenized, no others:

- `--bp-compact: 640px` - below it, tables drop their droppable columns (the
  Version column never drops, `plan/admin-mobile-stance.md`), side-by-side panes
  stack, and dense chrome tightens.
- `--bp-sidebar: 1024px` - at and above it, the rail is a 240px grid column; below
  it, the rail collapses to a disclosure.

Everything the POCs key to 420, 480, 639, 900, 999 or 1023 moves to whichever of
the two it is really expressing (639/1023 are the same boundaries written as
max-width; 420/480/900/999 are ad hoc and retire). "Panes stack rather than
shrink" keys to `--bp-compact` unless the panes are the rail itself. Media
queries cannot read custom properties, so the token is the single named constant
in the sheet header that every query cites by comment; the number appears nowhere
else.

## 2. Table

One family, reconciled with the frozen card (`plan/admin-theme/ds-table.html`):

- One class family (working name `qcms-table`), one scroll wrapper, one
  positioning-region wrapper for row menus. The three POC families (`.qgrid`,
  `.ops-table`, `.lib-table`) and the shipped trio (`plan/admin-ux-audit.md`
  §4.1) all converge on it.
- 44px rows (`--admin-table-row-h`), header 0.72rem strong-border underline, cell
  padding 0.4rem 0.6rem, `tabular-nums` on numeric and stamp columns.
- No zebra striping. Rationale: the 44px row and hairline dividers carry the row
  rhythm, and zebra fights the ownership-grid contrast (element 4) where the two
  meet.

  **Corrected 2026-09-06 (issue #831): a third clause of this rationale was false and is
  removed.** It read _"and the frozen card does not stripe"_. The card stripes.
  `plan/admin-theme/ds-table.html` sets
  `tbody tr:nth-child(even) { background: var(--color-background-muted); }`, which is what
  the dev seat's #681 found: the rule cited the frozen card as support for the opposite of
  what the card says, and nothing checked it until that sweep. Nothing about the rule moves
  when the clause goes, because the two surviving clauses are the ones the decision rests
  on.

  **The rule is not narrowed, and that is the half worth reading.** PR #664 drafted a
  narrowing of this bullet to _"no zebra on a table that carries the ownership grid"_, and
  the #681 comment of 2026-08-22 recorded it as _"Landed on #664 at `a16e867`"_. It did not
  land. **PR #664 was closed unmerged on 2026-08-23**, so none of its nine commits reach
  `origin/main` and `a16e867` is an object on an abandoned branch rather than history. The
  narrowing was a draft that read as a ruling because a comment said so.

  **The ruling is the Code Owner decision of 2026-09-05 on #681**, made a fortnight later
  and against this bullet as it stands rather than as #664 wanted it. No zebra, unqualified.
  The frozen card and the two POCs that copy it (`library-lists-poc.html` and
  `deployment-ops-poc.html`, both under `plan/admin-shell-poc/`) are **annotated as
  superseded by this section**, which PR #830 landed on 2026-09-06; the drawings are not
  amended and this section is not narrowed to fit them. The shipped family is already
  correct - the comment in `apps/admin/app/globals.css` reads _"NO ZEBRA (§2) ... nothing
  else may add one"_ - so **no code change follows from this correction.** The #681
  disposition of 2026-08-22 that called that comment "too broad" and wanted an issue for it
  was downstream of the narrowing, and lapses with it.

  **Two error shapes here, and the second is the new one.** The first is the familiar one:
  a rule stated more broadly than its reason supports, resting on a fact nobody re-read.
  The second is a claim of landing that nothing checked against `main`. That is the failure
  `CONTRIBUTING.md`'s "record a ruling at the artifact it changes" rule exists for, taken
  one step further on: a comment recording a pending amendment is a handoff to whoever
  picks the work up, and it turns into a false record the moment the amendment does not
  merge. So a comment that says a change landed names the commit **on `main`**, not the
  commit on the branch that proposed it.

- Row action: the row's identifying cell carries a real anchor (open-in-new-tab
  and middle-click work); whole-row `onRowAction` click is retired with the
  kit-table migration. Rows with an author-controlled order get the grip menu; rows
  without one get a plain trailing menu or inline actions, never a grip.

  The clause read "open-in-new-tab and no-JS work" until the 2026-08-22 standing
  correction above, which removed the no-JS half's justification, and the 2026-09-27
  ruling above settles it outright: there is no scriptless operator to make the claim
  to. The anchor's other two reasons are the ones that carried the clause, and they
  carry it unchanged.

- Sortable headers, selection column and skeleton state ship only where a screen
  needs them (none does today); when one does, it uses the frozen card's shape
  (`aria-sort` headers, leading checkbox column) rather than inventing its own.
  The card remains the spec for those parts even while nothing exercises them.
- Compact width: every table states which columns drop at `--bp-compact` and
  resets its `min-width` there so the scroll container is the fallback, not the
  default experience.

**Amendment, 2026-08-20 (Code Owner ruling): identifying columns, timestamps and
the wrapper's border.** All three were silent clauses that PR #571 hit in
practice - the first two escalated as ungoverned, the third decided under silence
and flagged. They are governed now.

- **An identifying column renders a prefix plus a copy affordance, never the full
  id and never an ellipsis.** Render the type prefix plus 8 characters
  (`ses_45cf6345`), monospace, tabular. The column has exactly two jobs -
  recognise a row against a ticket, and get the exact value into a search box -
  and a prefix serves the first while a copy control serves the second better
  than any width can. Nobody reads 32 hex characters.
  - **Ellipsis truncation of an id is forbidden.** A truncation that looks like
    data invites someone to copy a value that is not one. A stated prefix cannot
    be mistaken for a whole id; `ses_45cf6345…` can.
  - The copy control's accessible name carries the entity and the value ("Copy
    session id ses_45cf6345"), not a bare "Copy" repeated down the column.
  - The control is a convenience, and that is acceptable **because** the full id is
    in the markup either way: in the identifying cell, and in the detail route's
    heading since #510 headed those routes with their own entity. So it can be
    selected and copied by hand, read out by a screen reader, and found by the
    browser's own in-page search. If a future table's detail route does not carry
    it, the prefix rule still holds and the full id goes somewhere a reader can
    still reach it.
  - This prevents long identifiers from breaking into one-character columns and
    clipping row actions on compact screens.
- **A timestamp column renders date, a clock without seconds, and the zone.** Seconds
  cost width in every row to answer a question the detail route already answers.

  **The clause was written as `HH:MM` and the shape is the locale's, not the contract's**
  (reconciled 2026-09-11, issue #582). ADR-27 puts every date through `Intl` against
  `ADMIN_LOCALE`, and `en` renders a 12-hour clock, so what ships is `Aug 2, 2026, 11:45 PM
UTC` rather than `23:45`. That is the rule being followed rather than bent: a 24-hour
  string would be a hand-cut format, which is the thing ADR-27 exists to prevent, and a
  second locale would render its own shape with no contract amendment. What this clause
  actually governs is PRECISION, and that half is asserted rather than described -
  `apps/admin/lib/i18n/format.test.ts` renders an instant at 23:45:59.999 and requires no
  `hh:mm:ss` and no milliseconds in the output.
  Admin renders the operator's own zone with that zone named (issue #279,
  against the Code Owner's 2026-08-02 acceptance; task 034 shipped UTC and queued
  this). It goes through `components/operator-time.tsx` and nothing else, which
  is what keeps it from varying per table: that component renders the pinned UTC
  string for the server render and the first client render, then swaps after
  hydration, so there is no mismatch to report and no second formatting path to
  drift. One thing stays UTC on purpose: the mint dialog's expiry promise, which
  states what the API will enforce for a respondent who may be anywhere.

  **Amendment, 2026-09-11 (Code Owner, issue #582): a day-only column takes the
  operator's zone as well.** The 2026-08-20 text kept a bare calendar-day column in
  UTC on the ground that it has no clock in its output to name a zone on. That is true
  about the OUTPUT and beside the point about the VALUE: the three day-only columns
  (the forms list's Published, the question library's Created, the version history's
  Published) render an INSTANT, and naming its UTC day tells an operator east or west
  of UTC that something happened on a day their own clock never agreed with. One zone
  across every table is what the #794 zone-only ruling settled, and a column that
  opts out of it is a second answer to the same question. So a day-only column derives
  its day in the operator's zone, through the same hydration-safe path the timestamp
  columns use (`components/operator-time.tsx`, pinned UTC for the server render and
  the first client render, the operator's own zone after). What does not change: there
  is still no clock in a day column, and no seconds anywhere.

  **Amendment, 2026-10-19 (Code Owner, ADR-27 amendment, local UX list A9).** Two
  sentences above are superseded. The shape is `QCMS_LOCALE`'s (default en-GB, so
  `2 Aug 2026, 23:45 UTC` rather than the `en` 12-hour string), and
  `components/operator-time.tsx` no longer renders a pinned UTC string first: the server
  render paints no time and the operator's zone is the only one ever shown, on every
  surface, rails and detail routes included. The response filters and the export range
  read their days in the applied filter's zone, carried as `tz` in the address. **The
  mint dialog's expiry promise is unchanged and still UTC**, named in its hint; the links
  table shows that same instant on the operator's clock with the zone named.

- **The table wrapper carries no border and no radius.** Six of the nine shipped
  tables had none, the frozen card's table takes its border from the surrounding
  card, and restoring it on the four kit tables would rebuild the two-treatment
  split this contract exists to remove. Three kit tables lose a border at #514;
  that is convergence, and it is now written down rather than inferred.

**Amendment, 2026-08-21 (escalated by PR #584): the prefix rule holds
for opaque ids and inverts for derived ones.**

The 2026-08-20 amendment was written against `ses_` and `lnk_` columns and reads
as though every id were like them. They are not. #584 escalated the case rather
than applying the clause to it, which was right.

- **Opaque ids** (`ses_`, `lnk_`, `whk_` - minted as random bytes, uniformly long)
  keep the 2026-08-20 rule exactly: prefix plus 8, monospace, tabular, a copy
  control, no ellipsis.
- **Derived ids** (`frm_`, `q_`, `opt_` - minted from author-written text)
  **render whole.** Never truncated to a prefix, never ellipsized. A copy control
  is still welcome; it is no longer the thing that makes the column usable.

**The two sets are settled by the Code Owner, 2026-09-11 (issue #582):
`ses_`, `lnk_` and `whk_` are opaque; `frm_` and `q_` are derived.**
`whk_` was named in neither list before and is minted as 16 random hex bytes, which
is the opaque convention exactly. `frm_` had been named as opaque and is not: it is
minted from the slug the author typed. **A derived id is readable and stable, so
truncating it hides information for no gain** - the reader loses the word that told
them which form or question the row is, and gains eight characters of width they did
not need.

**The distinguishing property is minting convention, not type, and it matters
that the type cannot carry it.** `packages/core/src/ids.ts:15` mints every brand
from one `idPattern` factory, so `^q_[a-z0-9_]+$` and `^ses_[a-z0-9_]+$` are the
same grammar - `ses_45cf6345` is an equally valid whole `SessionId`. What differs
is length convention. An opaque id is uniformly long, so a shorter one is
self-evidently a prefix. A derived id has no length convention at all, so **a
truncation of one is itself a syntactically valid id of the same kind, and
nothing on the screen distinguishes it from a whole one.** `q_accident_count` cut
to prefix-plus-8 is `q_accident`, a string that could perfectly well be another
question in the same form. That is the harm the anti-ellipsis clause already
names, arriving by a different route: a truncation that looks like data.

**A correction to the record, because this ruling was nearly built on a false
premise.** The PO review of #584 asserted that `q_accident` and `q_accident_count`
both exist in the golden corpus, making the collision demonstrable in-repo. **That
is wrong.** The corpus holds `q_accident_count` and `q_at_fault_accident`; there
is no `q_accident`, and no two ids in it share a prefix-plus-8. The argument above
is stated so that it needs no collision to exist today - it is about what a reader
can tell from the rendered string, which is the stronger form of the claim and the
one that survives someone checking it. The false claim is corrected on the PR as
well as here.

**Known deviation, named rather than shipped silently: the option grid ellipsizes
`opt_` ids today.** `.qcms-opt-cell--id` (`apps/admin/app/globals.css:929-938`)
sets `white-space: nowrap` with `text-overflow: ellipsis` inside the frozen card's
140px column, putting the whole id in a `title` tooltip and shipping no copy
control. Task 057 landed that on 2026-08-09 (`15a3ba7`), twelve days before this
amendment existed, so it cannot have rejected a clause that did not exist. Its own
comment records both the cause and the deferral: the Code Owner's minting ruling
keeps option ids label-derived, so a real `opt_roadside_assistance` overflows a
column sized for the mock's opaque `opt_8f2ka91m`, and the width is left as "the
card's call to revisit, not this task's to change".

So this amendment makes shipped code non-compliant on the day it lands. That is
stated here with an issue attached rather than left for a future reader to
discover as a silent contradiction. It also moves the column width out of the
card's hands and into this contract's: rendering a derived id whole is now what
the width has to accommodate, and the frozen card's 140px is evidence of an intent
formed before the rule existed, not an authority against it.

**Applied, 2026-09-11 (issue #582): the evidence the two set memberships were settled on,
and where the whole value lives when a column may not show it.**

The migration that carried both rulings into the shipped tables had to place two prefixes
the amendment's examples were silent or wrong about, and it placed them by the property the
amendment states rather than by the list it illustrates it with. The Code Owner ruled the
same way on the same day; this is the evidence, which is in the repository rather than in a
recollection:

- **`whk_` is opaque.** `apps/api/src/features/webhooks/handler.ts` mints it as 16 random
  hex bytes, which is the `ses_`/`lnk_` convention exactly. It takes prefix plus 8.
- **`frm_` is derived**, although issue #582's body and the 2026-08-20 amendment's own
  example both placed it with the opaque ids. `apps/admin/lib/forms/draft.ts`'s
  `formIdFromSlug` builds a form id out of the slug the author typed, exactly as a question
  id is built out of a question's, and the API's OpenAPI examples are `frm_intake` and
  `frm_signup`. So `frm_intake_2026` cut to prefix-plus-8 is `frm_inta`, a string that could
  perfectly well be another form in the same deployment: the harm the anti-truncation clause
  exists to prevent, reached from the other direction. The form library renders it whole.

**Where an abbreviated id's remainder goes.** The clause "the full id goes somewhere a
reader can still reach it" had no answer for the two tables with no detail route at all -
secure links and webhooks. It has one now, and it is in the cell rather than beside it: the
characters the column does not show are rendered inside `.qcms-visually-hidden`, in the
server HTML. They cost no width, assistive technology reads the row by its whole id rather
than by a prefix that identifies nothing, and a selection copies the value rather than the
abbreviation. The copy control stays what §2 makes it - the convenience - instead of being
the only route to the value.

**The known deviation above is closed.** The option grid stopped ellipsizing `opt_` ids when
issue #595 landed on `main` in `8bc48299`; `.qcms-opt-cell--id` wraps rather than truncating
and the column is measured for a real label-derived id. The paragraph above is left as
written, because it is the record of a rule that knowingly outran its code for three weeks,
and that is worth keeping legible.

**Amendment, 2026-08-22 (from PR #624): a row that acts rather than navigates
takes a button, not an anchor.**

§2's row-action clause was written for tables whose rows go somewhere. `library-picker.tsx`
is a table whose rows **do** something: choosing one pins a question into the draft the
author is already editing, changes the page they are on, and closes the dialog they are in.

> Where a row has no destination, the identifying cell carries **no anchor**. The row gets a
> **`<button>` in a trailing action column**, whose accessible name carries the row's subject
> ("Add q_x version 2", never "Add" repeated down the column).

**Applying the anchor clause literally here would produce a link that lies.** There is no URL
meaning "having added q_x at v2", so an invented `href` would open, on a middle click, a tab
that does not do what the row said. That is worse than the whole-row handler it replaced, not
better.

The clause is satisfied by its **reasons** rather than its wording, and it is worth recording
which reason survives:

- **"A control only a mouse understands"** - the reason that applies. A button is a real,
  announced control reachable by Tab, and it takes **Enter and Space** where an anchor takes
  Enter alone. #624 presses Space in its e2e test deliberately, so a regression back to a
  link-shaped thing fails on a keystroke rather than on review.
- **"Open in a new tab"** - does not apply. There is nothing to open.
- **"Works without JS"** - not one of the clause's reasons at all: there is no no-JS
  requirement in the admin (standing correction, 2026-08-22, above). It would not have
  applied here in any case. A modal dialog inside the builder, opened by a scripted control,
  over a draft held in client state, does not survive scripting being off by construction.

**This is not a general licence to prefer buttons.** The test is whether the row has an
address. If it does, §2's anchor clause applies unchanged, and the two shipped tables that
navigate are the reason that clause exists.

The frozen card's shape, everywhere: centred panel, `1.5px dashed
var(--color-border-strong)`, surface background, an `h2`, one sentence, and a
primary CTA when a creating action exists on that screen. Variations:

- Filtered-empty keeps the panel, swaps the heading to "no matches", keeps the
  clear-filters action as the CTA, drops the explanatory sentence.
- Error states are not empty states: a failed read renders the error alert and
  nothing else (no empty `<ul>`, no "no items" claim - issue #513's rule).
- The bare muted paragraph and the "reassuring" green variant retire.

**Amendment, 2026-08-20 (Code Owner ruling): what the panel does when the creating
action is already on the screen.** The CTA clause as written assumed the creating
action lives somewhere else and needs pointing at. On `/forms` it does not: the
creating action is a two-field fieldset on the same screen, and there is no
`/forms/new` route. PR #571 escalated this rather than inventing an answer, which
was right.

**The rule: when the creating action is already present on the screen, the panel
names it rather than duplicating it.** "Use the form above to create your first
form." No CTA button.

**The case that produced it is no longer a case (issue 685).** The rule above stands
and is the answer for any screen that meets its condition. `/forms` no longer does:
`plan/admin-shell-poc/library-lists-poc.html` chooses a separate creation route for
BOTH library screens and names the forms list's inline card as the one that should
change, so the card is gone, `/forms/new` exists, and the panel takes §3's ordinary
primary CTA pointing at it. The POC is the authority for that (`docs/admin-constraints.md`),
and both of the premises this amendment reasoned from - "the creating action is a
two-field fieldset on the same screen" and "there is no `/forms/new` route" - were
retired by it rather than argued with. The exemption has no member left; the rule
kept its teeth for the next screen that has one.

The two alternatives were both worse, and it is worth recording why so neither
gets reinvented:

- **Putting the fieldset inside the panel** yields two controls with identical
  accessible names on one screen. Accessibility checks must reject that duplicate
  control structure.
- **A scroll-to control** is a new interactive pattern with focus-management
  obligations, invented to satisfy a clause rather than to serve a user. Under
  §7a's lesson, a new pattern arriving to fill a contract gap is exactly the thing
  to refuse.

**Amendment, 2026-08-21: "and nothing else" means nothing that makes
a claim about the failed read, not nothing at all.**

Two PRs have now read the clause broadly - #571 (#514) and #593 (#543) - and both
were right to. The wording invites the narrow reading anyway, so it is restated
here rather than re-litigated a third time.

**The rule: on a failed read, the screen renders the error alert and nothing that
states or implies anything about the collection that failed to load.** That
forbids the empty `<ul>`, the empty-state panel, a "no items" sentence, a zero
count, and - since #514 made the panel loud - a creating CTA presented as the
answer to an empty collection.

**What it does not forbid is chrome that remains true.** A page heading, a filter
control, a rail, and a creating action that genuinely still works are not claims
about the failed read. `forms/[formId]/webhooks/page.tsx` carries the case in its
own comment: an operator who cannot load the existing endpoints may still
legitimately need to add one, and suppressing the whole component to satisfy
"nothing else" would remove a working capability because a different read failed.

The distinction to hold onto is **claim versus capability**. A failed read costs
the screen its right to describe the collection; it does not cost the screen its
controls. #572 and #544 apply this across the remaining sites, and #572's
conclusion is the shape this contract expects: pass an explicit failed-versus-empty
distinction into the client components rather than collapsing both into `[]` at the
page boundary, with one answer for all of them instead of a third invented per
component.

## 4. Status badges

One family (`.qcms-tag`, the name the shipped app already uses), one metric
(0.75rem / 600 / 1px border / `--radius-sm`), and one colour-per-state map held
in one place in the sheet:

- draft = neutral, published/current = success, deprecated/superseded = muted,
  active = **success** (an active webhook endpoint is a healthy one; info-blue
  reads as "informational", which "active" is not), inactive = muted,
  dead-lettered = danger (one label: "Dead-lettered"), flagged = warning.
- One label per state. A state never has two names on two screens.
- Counts (issue badges) are the same family with a numeric body; they are not a
  second component.

## 5. Dialogs

- `role="alertdialog"` for every confirm whose action is destructive or carries a
  stated consequence (erase, revoke, rotate, deactivate, publish, close, reopen,
  step removal, retarget, redeliver-all); plain `role="dialog"` only for neutral
  input surfaces (mint, add, edit). This is the shipped app's own §4.5
  convention with its one stray (retarget) corrected, and it makes the POCs'
  plain-dialog erasure confirm wrong by rule.
- One overlay implementation: fixed-position backdrop, one dialog surface with
  `1px solid var(--color-border)`, one shadow recipe.
- One button order: primary or danger action first, Cancel last, left-aligned.
- Destructive confirms use `.btn-danger`; a destructive action never carries a
  primary-styled confirm button. Type-to-confirm stays reserved for erasure.
- No inline `<details>` confirms for anything consequence-bearing.

**Amendment, 2026-08-22 (Code Owner, from the running app): the content column and the top
nav are LEFT-ANCHORED, not centred.**

Nothing in these contracts ever said which, and everyone assumed. The shipped app centres
both: at 1280 the Settings body sits with equal margins either side of its cap, and the top
nav's items are centred within theirs. **The rail is what made it visible** - a fixed 240px
column on the left with a centred body beside it reads as two unrelated layouts on one
screen.

> The capped content column is **anchored to the left** of its available space, not centred
> within it. Where a rail is present the column begins at the rail's edge. **The top nav is
> anchored the same way**, so the product mark, the nav items and the page content share one
> left edge down the screen.

**This is not a new preference, it is the design language the campaign adopted.**
`plan/admin-ux-audit.md` §1 names element 2 as the **"wide left-anchored column"**. That is
what the audit assessed, what the POCs drew, and what these contracts were written to
settle - and the one word doing the work never made it into a clause, so the implementation
centred the column and no gate could tell.

The width caps #558 assigned per route are unchanged: a cap sets **how wide** the column may
be, and this says **where** it sits. The two were conflated only because a centred column
makes the question invisible.

**Follow-on, from the lane that implemented the above (#648 with #657).** Two corrections to
the paragraphs before this one, both found by reading the drawings rather than by a new
decision.

- **The top nav is not a centred bar to left-anchor. It is a capped bar, and no POC caps
  it.** Every POC that draws the shell writes `.topbar__inner { display: flex;
flex-wrap: wrap; align-items: center; gap: 1.25rem; padding: 0 1.25rem; min-height:
56px; }` with no `max-width` and no auto margin - ten of the eleven files, the eleventh
  being `auth-poc.html`, which drops the shell deliberately and so has no bar to cap. So `mx-auto` **and** `max-w-5xl` came off the bar, and off the footer with
  it. Removing the auto margin alone would have left a 1024px bar sitting at the left of a
  wider viewport, which is not a screen any POC draws.
- **The caps did move after all, and by a different issue.** #657 re-sourced all sixteen
  from each screen's own POC, which is the authority as of 2026-08-22; #558 had sourced them
  from `plan/admin-ux-audit.md` §6, correctly for its date. Eight of the sixteen changed. The
  sentence above is still true of #648 in isolation - anchoring moved no cap - and is no
  longer a description of the shipped table. `apps/admin/lib/measure.ts` names the POC and
  the selector behind every row.
- **Reading a multi-screen POC needs a rule, and this is it.** Six of the eleven files pack
  two or three screens behind a switcher, so a shared `.main` cap in one of them is ambiguous
  by construction: it may be that file's chrome or it may be every screen's answer, and the
  markup cannot say which. **An inner class is what disambiguates it.** Where the author
  wanted a per-screen width they wrote one - `deployment-ops-poc.html` gives its three
  screens `.ops-inner--responses` 900, `--erasures` 1180 and `--webhooks` 1820 over a `.main`
  with no cap at all (`:229`); `preview-versions-poc.html` gives two of its three screens a
  640px `.respondent-frame`. Where they did not, the shared `.main` stands for every screen
  in the file, which is how that same file's version-history screen takes its 1600. The rule
  is "inner class wins where present", not "a shared cap means nothing".
- **One drawn number has no token, and it is left open rather than guessed.**
  `.ops-inner--webhooks` is 1820px, wider than the widest cap the app has (100rem). `/webhooks`
  therefore keeps the cap it had and is the one route whose value does not match its drawing.
  Reaching it means adding a value to the vocabulary, which is a change to the scheme rather
  than an assignment inside it. Worth noticing for the Wave 4 POC regeneration: 900, 1180 and
  1820 match none of the app's caps, which reads as three screens drawn before the token
  scheme existed rather than against it.

**Follow-on, 2026-09-11 (#675 and #668): the app now has both of the layers the drawings
have, and one padding token instead of a repeated step.** Both were raised by the #648 /
#657 lane against its own work rather than found later, and both were released from the
admin-redesign tier by the ruling of 2026-09-03.

- **The section padding is one token spent twice, and it is the POC's 1.25rem.** Every POC
  that draws the shell declares `--admin-section-pad: 1.25rem` and spends it on
  `.topbar__inner` and on `.main` alike, and that single value is _how_ the drawings get the
  shared left edge the bullet above is about. #648 landed the shared edge at 24px on both,
  matching this app's own `p-6` column rather than the drawing, and recorded the 4px as a
  deviation. #675 is that 4px: the bar and the column both spend
  `var(--admin-section-pad)` now, so the edge is still one edge and it is the drawn one.
  There is no third call site - the footer that carried one went on 2026-08-23.
- **Width has two layers here because it has two layers in the drawings.** #657 collapsed
  them into the route table, giving each screen the number a reader sees, which is the inner
  one where there is one. That is right about what is on screen and wrong by the column's own
  padding: a cap on `<main>` sits outside a padding the drawn element sits inside, so a
  drawn 640 frame and a drawn 720 editor column both rendered the same 672px column, 32px
  over one and 48px under the other. Three screens now
  take their POC's **outer** number in `apps/admin/lib/measure.ts` and carry the inner one on
  the element itself - `.qcms-editor-column` and `.qcms-respondent-frame` in
  `apps/admin/app/globals.css`. Each drawn number renders at the size it is drawn.
- **The respondent frame is a drawn element, not a width.**
  `preview-versions-poc.html:446` gives the draft preview and the stored version a bordered,
  rounded, shadowed inset with a bar above it, and says the 640 is chosen so the boundary
  reads "as a device-like inset rather than as 'the page just got narrower here'". Carried as
  a cap it was exactly the second of those. It wraps the theme island's carrier rather than
  replacing it, so the bar sits outside `data-qcms-theme-scope` and is painted in this app's
  own tokens: the admin labels the inset, and a respondent is never shown that label.
- **Where a POC's outer layer is `none`, one layer is still the whole answer.**
  `deployment-ops-poc.html` caps `.main` at nothing, so `/responses` and `/responses/erasures`
  have no outer number to take and keep the per-screen cap #657 gave them. #668's own closing
  list names three screens for that reason, and `/webhooks` stays the open row the bullet
  above describes.

## 6. Save model

Every screen states its model exactly once:

- Autosaving screens (today: the builder alone) carry the ambient save strip -
  persistent chrome, `aria-live="polite"`, and it is the only save statement on
  the screen.
- Manual screens with a Save button carry a visible statement of the manual
  model near the button, and never an ambient "Saved" strip beside it.
- Read-only screens say nothing (absence of chrome is the statement; no "live
  data" strips reusing the save-status styling for identity metadata).

Issue #518 implements the two shipped screens; this contract is what stops the
POCs' third and fourth variants returning.

**Amendment, 2026-08-26 (Code Owner): the autosaving screen states its model
on demand, not permanently.**

"Persistent chrome" was the letter; the reason was that an author must not be
able to assume the wrong save model. Both survive here, and neither is
weakened by the change - what moved is how the sentence is said.

The strip now shows the state alone (`Last saved <date time>`, or `Not saved
yet` before the first save) with the model sentence one press away behind a
`?` beside it. It is on the screen it describes and next to the state it
explains; it is not a `title` attribute, a tooltip or a link to
documentation, all of which put it out of reach of touch, keyboard or a
screen reader. §6's "exactly one" is untouched: one statement, one screen.

Two things drove it. The sentence never changes, so it occupied a row
permanently to say something an author reads once; and the strip was
composed of the model, the state, and a third span that appeared while a
save was in flight, so it changed width three times per save and visibly
moved. It is one slot now, anchored to the end of its row, so the control
beside it holds still.

The step screen is the other half of the same ruling: it carries
`AutosaveFlash` - one save, confirmed, then gone - and never the strip, so
neither of the builder's two screens shows two save statements. The notices
that INTERRUPT, autosave paused and save failed, are on both, which is what
makes the quiet path safe to be quiet.

**Amendment, 2026-08-21 (escalated by PR #585): one model per scope,
not per screen.**

"Every screen states its model exactly once" was true while a screen was one save
model. The builder is not: it autosaves, and it embeds panels of its own. #585
escalated two of them. Both are real, and they are **not the same category** -
written as one rule about embedded statements, the amendment would license an
arbitrary second Save button anywhere, which is the opposite of what §6 is for.

**The rule: a screen states one model per scope.**

- **A nested scope that persists states its own model.** `FormSettingsPanel` has
  its own persistence, its own control and its own live region. That is a genuine
  second save model, and it states itself where its control is, exactly as a
  manual screen would.
- **A nested scope that does not persist may disclaim that it does not.**
  `QuestionPreview` has no save control, no action, no submit and no persistence -
  local `useState` feeding the renderer. Its sentence is a sandbox disclaimer, and
  it is allowed on that basis alone.
- **A scope with no persistence never acquires a save control to justify its
  sentence**, and a disclaimer is never written in the save vocabulary: no
  "Saved", no timestamp, no reuse of the ambient strip's styling. The two
  vocabularies stay apart for the same reason the strip carries no issue count.

**The screen-level clause still binds at screen level.** The builder's ambient
strip remains the only _screen-scope_ save statement. A nested scope's statement
is not a second one, provided it is visibly bound to its own scope rather than
floating in the page chrome.

**Consequence to accept knowingly, and it ships today:** pressing "Save settings"
in the builder renders "Saved <time>" and "Settings saved." at once. Under this
amendment both are legitimate - they belong to different scopes - but together
they read as one screen contradicting itself about how many things just happened.
Separating them is a wording and placement job rather than a licence question, and
it belongs with #518's implementation, not here.

**Amendment, 2026-08-29 (Code Owner): the builder's settings autosave, so the
builder has one save model again.**

The 2026-08-21 amendment above stands as written: a nested scope that persists
states its own model, and it was the right ruling on the question it was asked.
This amends the fact it was ruling about rather than the rule. `FormSettingsPanel`
no longer persists on its own, so there is no second model left for the rule to
license, and the consequence that amendment accepted knowingly - "Saved <time>"
and "Settings saved." on one screen - is resolved by removing the second model
rather than by rewording it.

What changed:

- **The settings save on the builder's own debounce**, the same 600ms and the same
  effect shape as the draft, with no "Save settings" button and no "Settings
  saved."
- **The builder holds them**, beside the draft, not the panel. The form screen is
  unmounted whenever the reader selects a step, and a debounce owned by the panel
  would be cancelled by that with an edit still waiting on it. This is the
  correction that made autosave safe here rather than merely tidier.
- **A settings save feeds the ambient strip** - its in-flight state, its failed
  state, and its one timestamp. §6's "exactly one save statement per screen" is
  kept by the strip covering everything the screen stores, which is what it says
  it does.
- **A refused settings write is still stated**, in the panel's own live region,
  beside the two controls it is about. That sentence is not a save model and not a
  second "Saved": it is an error in the vocabulary this app already uses for
  errors, and it is the only thing left between an author and the belief that a
  deployment switch took when it did not.

Why the failure sentence stayed in the panel rather than joining the builder's
standing notices, since that was the live question: `aria-live` announces a change
inside a region that was **already** in the tree, and the standing notices render
nothing at all when they are quiet, so a settings failure appearing there would
usually announce nothing. The panel's region is mounted for as long as the
controls are.

**Costs to accept knowingly, both of them:**

- **A failed settings save is not visible from the step screen.** The sentence is
  beside the controls, and the controls are on the form's screen; a reader who
  changes a setting and immediately opens a step sees no failure until they come
  back. The edit itself is not lost - the builder still holds it, and the controls
  still show what the author asked for - but for that interval the screen is quiet
  about a write that did not land. This was judged the better half of the trade
  against a notice that is on both screens and announces on neither.
- **Two deployment-facing switches now change on a keystroke's own timing**, which
  is exactly what the panel's original note refused: "an accidental keystroke in
  the milliseconds field should not quietly change what a live form demands of a
  respondent." Two things answer it. The settings apply at the next publish rather
  than to a running form, so the window is an authoring one; and the number field
  commits on blur rather than per keystroke, so a figure in the middle of being
  typed is not saved on its way to being finished. The checkbox has no such
  cushion, and that is the accepted part.

**Amendment, 2026-08-30 (Code Owner): the rule editor BUFFERS, and that is a stated
exception to this screen's autosave.**

The rule editor is a three-phase wizard in a wide dialog now, and the Code Owner asked
for explicit Cancel and Save. Those two words are a save model, not two buttons: a Cancel
that discards nothing is a lie, so the dialog holds the rule it is editing and only Save
puts it into the draft. The screen around it still autosaves; the dialog does not.

This is the exception the 2026-08-21 amendment above already has a rule for, applied the
other way round. That amendment licensed a nested scope that PERSISTS to state its own
model where its control is, and the settings then stopped persisting on their own
(2026-08-29), which left the builder with one model again. The rule dialog is a nested
scope that persists, by the same test.

**It states nothing, and that is a Code Owner ruling (2026-08-30).** The footer carried
"This rule is saved when you press Save." with the longer explanation behind a `?`, and
all three were removed: "it is obvious". They are right about this shape. The 2026-08-21
amendment is a LICENCE rather than an obligation, and what it exists to prevent is a
nested scope whose saving would be a surprise - a control that persists on its own while
the screen around it says something different. A modal whose footer is Save beside Cancel
is the one case where the model is legible from the controls themselves, so the sentence
was restating the two buttons underneath it.

The clause this does NOT weaken: a nested scope with no such pair of buttons still owes a
statement. What made the sentence redundant here was the explicit Cancel, not the fact of
being a dialog.

The screen-level clause is untouched either way, because the ambient strip is still the
only screen-scope save statement.

**Why it could not simply keep autosaving.** The previous dialog wrote every keystroke
into the draft and its one button said "Done", which was honest about what it did. Adding
a Cancel to that shape would have offered a discard the screen could not perform: the
condition, the targets and the JSON pane had all already been stored, several debounces
ago. The choice is between the button and the model, and the Code Owner chose the button.

**Three costs, all accepted knowingly:**

- **While the dialog is open the screen's autosave has nothing to save**, so a long edit
  is unsaved work. A rule is a small document and the dialog is a deliberate stop rather
  than somewhere an author lives, but the window is real: an author who builds a
  four-branch condition, walks away, and loses the tab loses that condition. Nothing on
  the screen behind the dialog is at risk, because nothing there changed.
- **The ambient strip is quiet about it, and correctly so.** The strip states when the
  FORM was last stored, and while the dialog is open that fact has not changed. It would
  be worse for the strip to say something about the dialog: two save statements on one
  screen is exactly what §6 exists to prevent, and the dialog's own sentence is already on
  screen beside the button it is about.
- **The engine's verdict on the rule goes stale while the dialog is open**, and this one
  was not anticipated when the button was asked for. Validation runs on the draft, the
  draft is what the dialog is withholding, so `RULE_BACKWARD_TARGET` and its siblings are
  the verdict on the last SAVED rule until Save is pressed. What covers the gap is the
  feedback the dialog can compute for itself: `eligibleTargets` is pure draft geometry, so
  the ordering rule is taught at the moment of authoring exactly as it was before, and the
  kernel's own finding lands on the same rule a debounce after Save. Everything else - a
  dangling option id typed into the JSON pane, for instance - now surfaces one press later
  than it did. Closing that would mean validating from inside the dialog, which is a
  server round trip per keystroke against a draft nobody asked to store, and it was judged
  the worse trade. Worth revisiting if a second surface ever needs the same thing.

**A consequence that removed a bug rather than adding one.** "Add rule" used to put a
rule into the draft immediately, and a new rule has no target, which `unsaveableReason`
reads as an unsaveable draft: adding a rule and closing the editor left the whole screen's
autosave paused until somebody picked a target. The rule is now MINTED on Add and ADDED on
Save, so cancelling out of a rule just started leaves nothing behind and the pause window
closes with it.

## 7. The rail

### 7.00 Amendments, 2026-11-02 and 2026-11-04 (Code Owner, #1204 and #1208)

These win over §7.0 where they disagree; the as-built record is phase 6 slice 5 in
`plan/environment-navigation-implementation.md`.

- **One persistent rail per area, a tree of two levels at most.** An area's rail never swaps
  for a back link and a new list, and every row is a screen. Ruling 2.1's back link survives
  only inside one item, as "‹ All forms" or "‹ All questions" above the item's name.
- **One title per screen.** The rail never repeats the page heading, so an area rail's Header
  carries no subject; below `--bp-sidebar` its disclosure reads "Menu".
- **Ruling 3 is reversed: a breadcrumb row heads every screen**, area then section then item,
  in one position and one line high.
- **Ruling 8 is replaced.** An icon button at the top bar's start, also `Alt+Shift+S`,
  collapses the rail to a 56px strip over 200ms (none under reduced motion), remembered per
  viewer. The content column carries no rail control of its own.
- **One top bar in every area**, where Operations becomes one group of its title, the
  environment dropdown and Exit rather than filling separate reserved slots (§7.01), so nothing
  moves between Questions, Forms, Workspaces and Operations.

### 7.02 Amendment, 2026-12-01 (Code Owner, #1460): a rail lists an area's own screens

A sub-menu row goes to the body. This narrows §7.0 ruling 2.5's Actions part for the Workspace
and Site configuration rails: a creating action there is a heading-row button, never a rail row.

- **The level-2 creation rows are removed:** Grant under Members and New under Access groups on
  the Workspace rail, New under Workspaces and New under Accounts on the Site configuration rail.
- **Each create action is its screen's heading-row action**, primary under one-primary-per-region.
  Grant, New access group, New workspace and New account were already there.
- **On a creating screen the rail marks the section it was reached from** as the one current row,
  and the breadcrumb still names the creating screen. Routes and accessible names are unchanged.
- **The Audit screen's held approvals are a tab**, Requests, beside Access and Assistant, rather
  than a panel above the rows.

### 7.01 Amendments, 2026-11-07 (Code Owner, #1208)

The build is right and these records follow it. Each line wins over the passage it names.

- **The current-row accent edge is 3px**, not the 2px at §7.0 ruling 2's current-row mark.
- **The Filters part carries no visible title.** The `<form role="search">` keeps "Filters" as
  its accessible name only, which replaces the styled paragraph in the §7.0 clarifications.
- **A question's facts live in the page body**, not in the rail Header, which reverses the
  first §7.0 clarification. The rail names versions and panels.
- **An Operations trail starts below the area**, because the top bar's Operations group already
  names it. Elsewhere §7.00's area-then-section-then-item order stands.
- **The environment tints the Operations group**, which is the indicator now, and the bar draws
  no edge of its own. §10's 3px bar edge and the chip's `5.5rem` inline floor are retired, and
  §10's anatomy follows. The as-built record is `plan/environment-navigation-implementation.md`.

### 7.03 Amendment, 2026-12-01 (Code Owner, #1460): no sub-menus in the Operations rail

The Operations half of the ruling that sends a sub-menu row to the body; the Workspace and Site
configuration half is recorded in its own amendment.

- **The rail lists Delivery failures, Erasure log and the current workspace's forms**, plus
  Filters. A form's own screens are no longer rows beneath it, so the Operations rail is one
  level throughout.
- **Responses, Links, Webhooks, Availability and Erase are tabs** at the top of that form's
  Operations screens, carrying the horizontal selected-row mark (`.qcms-selrow--h`). Erase shows
  only to a holder of Erase responses, and the screen being served is always offered, so a
  refused cell read cannot leave the strip empty.
- **The form's row stays marked current in the rail** and is the screen's one current row. The
  rail keeps no "‹ All forms" back row, because it lists the forms already; the top bar's
  Operations group is the way back to the list.
- The rail's filters select the area's rows, so Apply lands on the list from any Operations
  screen, as Clear filters already did. Routes and accessible names are unchanged.

### 7.0 Ruling, 2026-10-24 (Code Owner): one rail on every screen

**This subsection governs the rail.** Where anything else in this document disagrees with it about the rail (the preamble, the rest of §7 and §7a included), this subsection wins; those passages are kept as history and rationale, and the sentences it reverses are marked "Superseded 2026-10-24" where they stand. The analysis and the screen-by-screen evidence are in `plan/left-rail-proposal.md`. Work: #1115 (this record), #1116 (frame), #1117 (every screen and list filters), #1118 (section filters), #1119 (hide toggle).

**Premise.** The topbar is the app-level navigation. The left rail belongs to the page: it holds what the current screen needs beside its content, and it looks and behaves the same everywhere.

The eight rulings:

1. **Every screen has a rail by default.** A screen goes without one only by a per-screen ruling recorded in the table below. Only the agent build screen is ruled (last row), as a mode with a top bar group and Exit (Q13 in `plan/agent-builder-decisions.md`); New form gets a rail too. This replaces §7a's "written exception" and its "no third screen" clause, and the reasoning that eight screens get no rail.
2. **One anatomy.** One frame (`apps/admin/components/rail-frame.tsx`) with five parts, always in this order. A screen fills only the parts it has.
   1. **Header:** a back link to the parent screen (none on a top-level screen), the subject's name, and at most one status tag. Below `--bp-sidebar` the Header is the disclosure's summary, shut by default. Above it, it is a visible plain header on every rail. It is one element at both widths, as the 2026-08-22 amendment below requires.
   2. **Sections:** anchors to the subject's routes or same-page panels, inside `<nav aria-label="<subject> sections">`. Never buttons.
   3. **Children:** nested under the current section only.
   4. **Filters:** the screen's filters in `<form role="search">`, named "Filters" and carrying an active count (a visible title until §7.01). They are ordered Search, status, type or other, then sort. "Apply" submits the filter form and the URL carries the state, so a filtered list can be bookmarked and reloaded. This is not a no-JS path: the admin requires JavaScript (the 2026-09-27 ruling above).
   5. **Actions:** structural actions only ("New question", "New form", "Add step", "New version").
   - The root is `<aside aria-label="<subject>">`.
   - **One current-row mark:** tinted fill, weight 600 and a 3px inline-start accent edge (2px until §7.01). A parent of the current row gets the same weight and no fill, so exactly one row reads as selected. (The mark was weight 700 until the foundations ruling of 2026-10-24 made 600 the app's ceiling, issue #1121; the fill is what carries the distinction now.)
   - 240px wide, under the topbar, sticky, viewport height, scrolling on its own. Its background runs to the bottom of the window.
3. **The way back is the Header's back link.** It replaces the content-column breadcrumb on every screen.
4. **Filters live in the rail.** List filters (Questions, Forms, Responses index, Webhooks) and section filters (a form's Responses and Version history) move out of the content column.
5. **Lifecycle actions live in the content heading row only:** Publish, Release, Close, Deprecate, Save and Erase. The rail never holds a lifecycle or destructive action. This reverses the question rail's lifecycle block (amendment of 2026-09-27 below); "New version" stays in the rail as a structural action.
6. **New form has a rail.** It is not an exception.
7. **The rail stays under the topbar.** It is not full height. The topbar and rail form one fixed frame, and only the rail's contents change between screens.
8. **Collapse.** Below `--bp-sidebar`, the shut disclosure stays. Above it, an operator "Hide sidebar" toggle hides the rail entirely (no icon strip) and is remembered per operator, as Appearance is. While the rail is hidden, a "Show sidebar" button carries the active filter count. **Amended 2026-10-30 (Code Owner, #1119): that button is the content column's own first row, above the screen's heading, rather than inside each screen's heading flex.** This app has no shared heading-row element - every screen composes its own - so a button on the heading's line would be a per-screen change on every screen, and the rail is the one place the active filter count is known. Auto-hiding the rail while the Assistant is expanded is optional and would need its own ruling.

**Every screen's rail.** The Exception column is where a "no rail" ruling would be written.

| Screen                        | Header                                 | Sections                                                                                           | Filters                                                                                                     | Actions      | Exception                                                                  |
| ----------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------- |
| Questions (list)              | Questions                              | -                                                                                                  | Search, Status, Type                                                                                        | New question | none                                                                       |
| New question                  | back to Questions, New question        | Content, Constraints (Options for choice types)                                                    | -                                                                                                           | -            | none                                                                       |
| Question detail               | back to Questions, question id, status | versions, with the selected version's panels nested                                                | -                                                                                                           | New version  | none                                                                       |
| Forms (list)                  | Forms                                  | -                                                                                                  | Search, Status, Sort                                                                                        | New form     | none                                                                       |
| New form                      | back to Forms, New form                | -                                                                                                  | -                                                                                                           | -            | none                                                                       |
| Form builder and its sections | back to Forms, form title, status      | Form details (steps nested), Rules, Preview, Version history, Releases, Links, Responses, Webhooks | the section's own: Responses (version, dates, flagged), Version history (every version / released anywhere) | Add step     | none                                                                       |
| Response detail               | the form's rail, Responses current     | as above                                                                                           | -                                                                                                           | -            | none                                                                       |
| Responses (index)             | Responses                              | Erasure log                                                                                        | Search forms                                                                                                | -            | none                                                                       |
| Erasure log                   | back to Responses, Erasure log         | -                                                                                                  | when the log has filters                                                                                    | -            | none                                                                       |
| Webhooks (operations)         | Webhooks                               | Dead-letter queue, one link per form                                                               | form                                                                                                        | -            | none                                                                       |
| Workspaces (list)             | Workspaces                             | the workspace list, Your own access                                                                | -                                                                                                           | -            | none                                                                       |
| Workspace detail              | back to Workspaces, workspace name     | Members, Access groups, Workspace settings, Access audit                                           | -                                                                                                           | -            | none                                                                       |
| Settings                      | Settings                               | Account, Change password, Two-factor authentication                                                | -                                                                                                           | -            | none                                                                       |
| Agent build screen            | -                                      | -                                                                                                  | -                                                                                                           | -            | Mode, like Operations: top bar group with Exit; no rail, no breadcrumb row |

**Clarifications of the rulings (conductor drafting, 2026-10-24, from the review of #1120; the Code Owner corrects on request):**

- **The question rail's details group** (Slug, Created, Type) sat in the Header under the subject as secondary lines until §7.01 moved it to the page body. **Per-row digests and issue badges** (per step, per panel) stay as row content in Sections and Children.
- **The collapsed summary** (below `--bp-sidebar`) shows the subject plus at most one count: the issue total on the form and question rails, or the active filter count on a list screen. It truncates with an ellipsis, and the count never truncates. The back link stays visible through the collapse, as the question rail's already does.
- **The form's sections are eight, not seven:** Releases joined the sibling list after it was written (§7.1 below lists seven). The routes `/export` and `/assist` are endpoints, not screens, and get no row.
- **The Filters part's "Filters" heading was a styled paragraph, not a heading element** (Code Owner, issue #1117), and §7.01 drops the visible text entirely. The rail renders before `<main>`, so a heading element in it sits above the screen's own `<h1>` and `heading-order` reports it on every railed screen at once. The `<form role="search">` takes the same word as its accessible name, so nothing is lost to a screen reader. The filtered-empty panel keeps §3's own "Clear filters" beside the rail's.

**What still holds from the passages below:**

- A step is a fragment on the builder, never a route.
- The rail is a sibling of the capped content column, through the `@rail` parallel slot.
- A row carries the name its screen carries.
- Validation stays a selection on the builder; rule editing has its own route.
- Panel rows are derived from `apps/admin/lib/questions/panels.ts`.

### 7.1 The form-subtree rail, as ruled before 2026-10-24

- The rail carries **navigation within one form's subtree**: the form's children
  (its steps, with per-step issue badges) and the form's sibling screens
  (Builder, **Rules**, Preview, Versions, Links, Responses, Webhooks). A question's
  version list counts as children on the question detail screen.

  **Rules is the seventh, added 2026-09-06 with the build below (issue #669).** It
  sits directly after the Builder row and the steps nested under it, which is where
  `rules-screen-poc.html` draws it: the rules are form-level WORK, so they sit beside
  the work rather than among the screens that report on a published form.

  **Amended 2026-08-25 (Code Owner): one tree, not two groups.** The steps are
  nested inside the Form row rather than stacked above the sections, so there is
  one list and no divider between them. A form's steps belong to the form's own
  screen; a flat group above six sibling routes said they were a seventh peer of
  them, and the drawing never did.

  **Amended 2026-08-26 (Code Owner): the builder's rail also carries a Form
  details row.** It sits above the Steps group and outside it, because the form is
  the sibling of the whole list rather than one of its members, and it selects the
  form's own details - title, settings, rules, test bench and validation - as a
  screen of their own. Those five are properties of the FORM and used to be stacked
  under whichever step was selected, so they followed the reader from step to step
  as though each step carried its own copy of them.

  This is what `admin-shell-poc.html` has drawn since the shell work began; its own
  card subtitle reads "left rail navigating a form screen and a step screen", and
  its Form row ships carrying `aria-current="page"`. The row exists on the builder
  alone: it is a same-page view switch, and on the other seven form screens the
  Builder row is already the link that reaches those panels.

  **Amended 2026-09-27 (Code Owner): the QUESTION detail rail also carries
  same-page panel switches, and a details group.** Its version rows are `?v=` on
  the route the reader is already standing on, and nested under the selected one
  are rows that choose which panel of that version's editor the column shows -
  Content, Options, Constraints, Validation messages, Yes and no labels, each
  present only when the document has fields for it. Which rows exist is derived
  from the same functions the editor renders from
  (`apps/admin/lib/questions/panels.ts`), so the rail cannot offer a row the
  editor has nothing to open, and each row carries a short digest plus a
  per-panel issue badge after a refused save - the builder's step-badge device on
  a second screen.

  **Preview is the last of those rows.** It was a card standing above the editor,
  on screen whatever the author was doing, so it held the top of the column
  permanently for a question that is only asked at the end. It is a panel like the
  others now, opened on the same screen rather than at a route of its own, and it
  is the one panel that shows the STORED version rather than the document being
  typed - which the panel says out loud, and only while the two differ.

  The same amendment moves the question's own details into that rail (slug,
  created day, and the **type stated once** with its locked status) and the "Back
  to questions" link to the top of it, above the disclosure so it survives the
  collapse. What does NOT move into the rail is Save: it stays in the content
  column, because the rail collapses to a shut disclosure below `--bp-sidebar` and
  a save an author has to expand a navigation to reach is worse than one they have
  to scroll to.

  **Amended 2026-09-28 (Code Owner): Save sits in the screen's one heading row,
  and §6's statement sits with it.** It was the last thing in the editor's column,
  then a sticky bar at the column's foot, then the version card's own header. The
  first two put the control where the selected PANEL left it - measured at 1440,
  y=481 on Validation messages, 565 on Content, 848 on Options, and no control at
  all on Preview - and 367px of travel between panels is a button a reader has to
  find again each time. The third stopped it moving and said "Version 2" a third
  time, under a rail row and a collapsed rail summary that had each said it
  already.

  So the screen has **one** heading row. It reads `{questionId} · Version {n}`,
  carries the version's status tag once, and ends with Save; the version card
  opens directly on its panel and carries no heading of its own. The row holds one
  control's height whether or not a control is in it, so the heading does not move
  as a reader walks from a draft to a frozen version, and Save's box is identical
  on every panel at 1440 and at 390 (`apps/admin/e2e/questions-rail.pw.ts`).

  **The rail's collapsed summary shows the question id and nothing else, from
  2026-09-29 (Code Owner).** Issue 650 gave it a collapsed-only "/ Version 2"
  beside the id, shown below `--bp-sidebar` while the disclosure was shut, on the
  reasoning that in that state this line IS the whole rail and the selected
  version was the one thing a reader could not otherwise get. The heading above
  names the version now, one row up, so at 390 the two sat stacked saying the
  same thing. The indicator is retired with its two CSS rules and their
  `@variant sidebar` override, and the summary reads like the form rail's: the
  thing the rail belongs to. The pair is a single decision rather than two, so it
  is written here as one: the version is named ONCE per width, by the `<h1>`.

  Two consequences worth recording, because both are the kind of thing a later
  pass would undo. The button is **outside** the form it submits - the heading row
  is not in the card - so it finds the form by id and calls `requestSubmit()`, and
  reads the action's pending state across the same module seam the rail's rows use;
  the vendored `Button` forwards no `form` attribute and ADR-22 keeps it that way.
  And a sticky control was tried and withdrawn: pinning it to the viewport put it
  under the option grid's own stacking band, under the corner `next dev` paints its
  badge in, and - because the §6 note wrapped to four lines inside it at 390 - over
  the control a reader had just tabbed to, which is WCAG 2.2 SC 2.4.11. A control in
  normal flow needs none of the machinery those three cost.

  **This rail is STYLED like the form builder's** (Code Owner, 2026-09-27). It
  takes the same `qcms-rail*` and `qcms-rail-steps*` classes: the same row
  geometry and typography, the same current-row mark, the same nesting of children
  inside their parent's row, the same issue badge, and the same full-track control
  block for its lifecycle buttons that the builder's Add step control wears
  (**Superseded 2026-10-24, §7.0 ruling 5:** the lifecycle buttons leave the rail
  for the heading row; "New version" stays as a structural action). Six
  classes of a look of its own went with that: a labelled header row and its
  right-aligned digest, the lifecycle block's dashed rule, and two bespoke
  two-line row treatments. Four remain, for the four things this rail has and the
  builder does not - the mono question id in its summary, the digest line above
  the version list, the details group, and the back link above the disclosure.
  (There were five until 2026-09-29, when the collapsed-only version indicator was
  retired; the amendment below records it.)

  So three rails now answer "what does a rail carry" three ways: routes (§7),
  same-page panels (§7a), and both at once here. They remain three components for
  the reason §7a gives - a flag would be the seam along which the three contracts
  get unified - and they now look like one family, which is what the styling
  ruling settles. (**Superseded 2026-10-24, §7.0:** one frame on every screen; each
  screen supplies the contents of the five parts.)

- The rail **may carry actions and same-page switches** (Code Owner, 2026-08-25).
  It never carries a route the audit rejected (Validation stays on the builder page,
  `plan/admin-ux-audit.md` §5.5).

  **Narrowed 2026-10-24, §7.0 ruling 5:** the actions a rail carries are
  structural only (add, new); lifecycle and destructive actions live in the heading
  row.

  Two rails already carry actions and both are the approved design: the question
  detail rail's lifecycle block (`question-editor-poc.html`), and the form
  builder's step rows, which `admin-shell-poc.html` draws with a rename, move and
  remove menu on each and an add-step control under them. The question detail
  rail's panel rows joined the same-page half on 2026-09-27, amended above.

  Same-page switches are what the builder's rail is for: its step rows select a
  step, and its Form details row selects the form's own panels, on the screen the
  reader is already on. That is what the drawing has always shown.

  **Rule editing DOES move to its own route, unlike Validation. Ruled 2026-09-05
  (Code Owner), issue #669.** The clause above rejects one route, and that
  rejection stands: Validation stayed a **selection on the builder page** (issue
  #659, built as #719), because its entries are focus-moving anchors into the
  builder's own controls and the same list is reused verbatim for a refused
  publish. Rule editing is the other half of the same drawing and was decided the
  other way. `rules-screen-poc.html` is built as drawn: rule editing moves to its
  own `/rules` route and the builder keeps a compact read-only rules lens. So the
  two halves of one POC screen use different mechanisms. That is deliberate and
  priced - `plan/admin-ux-audit.md` §5.5 costed the rules move as a two-hop path
  for rule-scoped issues, "a real degradation to accept knowingly rather than
  discover", and it is accepted. This note exists so the pair reads as a decision
  rather than as a contradiction between two lines of the same section.

  The ruling carries a **mandatory constraint on that build**, which is what makes
  the split safe: every behaviour that today resolves against ids on the builder
  page must survive the move. Audit every rule-editing affordance and every
  focus-moving anchor the builder offers for rules; any link that must survive
  carries the route as well as the fragment (`/forms/:formId/rules#anchor`, the
  handler switching route and then focusing) rather than a bare fragment that
  resolves to nothing off-page; and re-confirm the refused-publish path that reuses
  the validation list is not collaterally broken by the new route (it should be
  unaffected, since Validation stays a builder selection). Nothing may disappear
  silently in the move, which was the audit's whole objection.

  **Built, 2026-09-06.** `/forms/[formId]/rules` exists and carries the editing
  surface `rules-screen-poc.html` draws; the builder's Rules card is
  `apps/admin/components/forms/rules-lens.tsx`, the compact read-only list
  `admin-shell-poc.html` draws in its place. Three consequences of the constraint
  are worth reading here rather than only in the code, because each is the kind of
  thing a later pass would "tidy" without knowing what it was for.

  - **Every rule address is a route plus a fragment**, minted in one place
    (`ruleHref`, `apps/admin/lib/forms/issues.ts`). The lens's rule lines, its
    "Edit rules" and "Add rule" footer, the validation panel's rule entries and the
    refused publish's work list all read it, so a bare `#rule-...` cannot be
    reintroduced one caller at a time. The fragment is deliberately left unescaped
    while the form id is escaped: a fragment's only job is to equal the DOM id at
    the far end, and escaping one side of that equality is how a link stops
    matching its own destination.
  - **The focus half happens at the far end.**
    `apps/admin/components/forms/rules-screen.tsx` reads the fragment on arrival
    and focuses the row. That is the behaviour §5.5 said a route split would lose,
    so it is what the browser coverage asserts across the boundary
    (`apps/admin/e2e/forms-publish.pw.ts` checks the href, the navigation and the
    focused element in one pass).
  - **Two pre-split addresses are forwarded rather than dropped.**
    `/forms/:formId#rules` and `/forms/:formId#rule-...` were how the rail row and
    the publish rejection reached the selection. Nothing emits either now, but a
    bookmark can still carry one, so the builder redirects it onto the route with
    its fragment intact. "No behaviour disappears silently" reaches a saved URL too.

  The refused-publish path was re-checked and is unaffected, as the ruling
  expected: it renders the same `IssueEntry` component, whose step and
  pinned-question entries keep their bare fragments because those controls are
  still on the builder page. Validation itself did not move.

  One simplification the split paid for, recorded because it removes a defect
  class: the Rules row is an ordinary member of the rail's sibling list now rather
  than a row the builder drew for itself. The two-branch row it replaced - a button
  on the builder, an anchor on the other seven screens - is what produced the
  geometry defects `apps/admin/e2e/rail-screens.pw.ts` exists for.

- (**Narrowed 2026-10-24, §7.0 clarifications:** the summary is the Header with at most
  one count.) Collapsed (below `--bp-sidebar`), the summary names the ~~active item~~ **form**
  and the **form's** issue total (`plan/admin-mobile-stance.md`, amended
  2026-08-23; issue #693). The summary text truncates with an ellipsis; the markup
  is one shared component, not per-screen copies.

  **Amended 2026-08-23.** "The active item" made one line mean three things - a
  step label, a section label, or the slug only when neither was current - and put
  this rail out of step with the other two, both of which name their scope. The
  drawing puts the form's name there on every screen of this rail. The disclosure
  also opens **shut** below the boundary now, rather than expanded.

- Rail items are anchors, not buttons.

**Amendment, 2026-08-22: the rail shows each screen's own name,
which for the version list is "History".**

§7's sibling list writes **"Versions"**; the shipped copy catalog calls that screen
**"History"**. #559 reported the mismatch, it reached #561 still unruled, and **two lanes
wrote the same paragraph of reasoning and each decided alone**. A third should not have to.

> The rail row carries **the name the screen carries**. Where §7's list and the shipped
> copy disagree, the copy wins and §7's wording is the loser.

The reason is #561's and it is adopted verbatim because it is better than a preference:
**the rail must not give a screen a second name for a place the breadcrumb and the screen's
own copy already name.** §7's normative content is _which_ siblings appear and _in what
order_; both are honoured either way, so the wording was never the part doing work.

So the rail reads the version list's own name, and §7's "Versions" above should be read as
identifying the route (`/versions`), not prescribing a label. The same rule applies to any
future rename: change the copy, and the rail follows without a contract amendment.

That rename arrived the same week. Issue 679 gave the five section screens an `<h1>` that
names the section before the form, which is what the approved drawing for this one carries
("Version history: Life insurance", `plan/admin-shell-poc/preview-versions-poc.html`), and
composing "History" into that heading would have read as the form's edit history rather than
its published versions. So `forms.tab.versions` is **"Version history"**, and the rail reads
Builder / Preview / **Version history** / Links / Responses / Webhooks. That is this
amendment being applied rather than revisited: the copy moved and the rail followed it.

**Amendment, 2026-08-22 (from PR #621): the disclosure is one element at
every width, and its summary stays visible when expanded.**

§7 described the collapsed state and said nothing about the expanded one, which left
the reference implementation free to answer a question the contract had not asked.
It answered it well, and this records the answer **before #561 and #562 inherit it as
precedent** rather than as a decision. A silent contract plus shipped code is exactly
how an unexamined choice becomes the house pattern.

- **One native `<details open>` at both widths**, not a rail plus a separate collapsed
  variant. Two components would mean **two copies of the same navigation in the DOM**,
  which is a real accessibility defect rather than a tidiness question, and a native
  disclosure is keyboard-operable by construction and announces its own expanded state
  more reliably than any hand-written `aria-expanded`.
- **The `<summary>` is not a visible label above `--bp-sidebar`.** It remains in the
  markup, because it is the disclosure's control and removing it takes the semantics with
  it, but it is not _shown_ as a heading on a wide screen.

  **Superseded 2026-10-24, §7.0 ruling 2:** above `--bp-sidebar` the summary is the
  rail's visible Header (back link, subject, status) on every rail. The duplication
  the correction below removed was a summary repeating the first row. The Header
  names the subject rather than repeating a row, and the builder's title row is
  folded into it.

  **Corrected 2026-08-22 by the Code Owner, overruling this seat.** The earlier text
  accepted the redundancy - the active item named once as the summary and again as the
  marked row - on the grounds that hiding it at one width reintroduces a second code path.
  Reviewing #621 I flagged the duplication and cleared it anyway. Seen in the running app
  it reads as a stray page title above the rail, and the Code Owner's call is to remove it.
  The disclosure semantics are kept by hiding the summary visually rather than by dropping
  it, which costs no second code path.

- (**Superseded 2026-10-24, §7.0 ruling 2:** one frame for every rail; the rails differ in
  contents only.) **The Settings rail (§7a) follows the same mechanism**, being a different component with
  the same collapse behaviour. It does not get to answer this differently.

`components/rail-frame.tsx` is the shared chrome and `components/forms/form-subtree-rail.tsx`
is §7's contents (**superseded 2026-10-24:** §7.0 makes `rail-frame.tsx` the one frame and every rail a set of contents for it); the split is what keeps §7a a distinct component that shares the column,
the width and the collapse behaviour and nothing else.

**Amendment, 2026-08-22 (escalated by PR #621): a step item is a fragment on
the builder, not a route.**

§7 says the rail carries the form's steps and never said what a step item points at. The
answer is:

> `/forms/{formId}#step-{stepId}` - the builder route plus the step's existing anchor.
> **A step is never given a route of its own.**

**This is not a preference, it is the audit's own negative result.** `plan/admin-ux-audit.md`
records that the POC "created the mismatch by moving to a step-scoped route and then had to
split it back out", and concludes: _"the mismatch is a consequence of the rail's
step-per-route model, not a pre-existing defect."_ Step-per-route is the thing that produced
the scope bug D1 belongs to. A contract that adopts the rail while leaving its link target
open invites the defect back through the one door it was known to come through.

The mechanism already exists and was minted for a neighbouring purpose: `stepAnchorId`
(`apps/admin/lib/forms/issues.ts:33`) gives every step a stable, focus-targetable DOM id, and
`components/forms/steps-rail.tsx:273` is what the validation panel's issue links resolve
against. §5.5 of the audit is the reason those anchors must keep working. So the rail reuses
the app's established focus-anchor rather than inventing navigation, and the two features now
depend on the same id, which is a property to preserve rather than an accident.

**Amendment, 2026-08-22 (escalated by PR #621 and issue #623): the rail sits
outside the capped content column.**

Three rules met for the first time in #559 and none of them composed: §7 makes the rail a
240px grid column, §6-as-implemented caps the **content** column per route, and N2 requires
the rail to reach the bottom. Nothing said **which of the two the cap governs**.

> The rail is a **sibling** of the capped content column, not a child of it. A route's width
> cap governs the content column alone, and the rail's 240px is additional to it.

Nesting the rail inside the capped column would silently subtract 240px from the measure
every route was assigned in `plan/admin-ux-audit.md` §6, and stand the rail on the content
column's padding. The failure mode is the reason this is worth writing down: **the symptom is
a slightly narrow screen, which nobody attributes to a contract silence.** It would be
absorbed as a styling nit rather than diagnosed.

The consequence is accepted rather than discovered: because a layout is never told which
child route rendered, a sibling rail needs a **parallel route slot**, and the shared tooling
has to understand one. #559 taught four files about it rather than filtering it out, which is
the standard for the next two rails as well.

### 7a. Settings keeps a rail, as a written exception

**Superseded 2026-10-24 by §7.0.** Every screen has a rail now, so Settings is no exception and the "no third screen" clause below is void. Settings rail items become anchors under the shared frame and current-row mark. The text below is kept as history.

**[Code Owner ruling, 2026-08-20 - decision C1 closed]** Settings keeps its rail.
This overrides the audit's row-16 verdict and this document's own recommendation,
both of which said no rail.

The condition attached to that option was that the exception be **written as
such** rather than left to become a silent third rail contract, so it is written
here, with its boundary defined. Two honest notes before the contract:

1. **The ruling is the Code Owner's; the boundary below is this seat's drafting.**
   No cause was stated for the override, and none is invented here. If the
   boundary as drawn is not what was intended, it is corrected on request - but
   something had to be drawn, because "Settings has a rail" without a scope is
   precisely the silent third contract the condition forbids.
2. **This is a genuinely different pattern, not the same rail on another screen.**
   The form-subtree rail (§7) carries navigation between _routes_, plus same-page
   switches on a screen that has panels to select. A Settings rail can only carry same-page section
   links, because Settings is one route. So the exception is
   not "the rail also appears on Settings" - it is a second, narrower component
   that happens to occupy the same grid column.

**The Settings rail contract:**

- It carries **same-page section links for one route** (anchors to the sections
  of the Settings page), and nothing else. No routes, no actions, no counts.
- It is a **distinct component** from the form-subtree rail, named distinctly in
  the code, so no future reader can mistake one for the other or "unify" them.
  They share the grid column, the 240px width, the `--bp-sidebar` collapse
  behaviour and the anchors-not-buttons rule - and nothing else.
- Collapsed below `--bp-sidebar`, it follows the same disclosure treatment as §7,
  with the summary naming the active section.
- **The exception does not generalise.** No third screen gets a rail without its
  own ruling recorded here. Sixteen authenticated screens exist; eight are
  form-scoped, and the other eight would get an empty rail or one duplicating
  their own body. Settings is now the single named exception, not the first of a
  series.

**Consequence to accept knowingly:** with this ruling the app ships two rail
patterns that look identical and behave differently, so the burden moves onto
naming and onto the Wave 4 POC regeneration to draw them as two things. That is
the cost of the option; it is affordable, and it is the reason the boundary above
is drawn tightly rather than loosely.

### 7b. The agent builder has no rail, as a written exception

**[Code Owner rulings, 2026-11-08 and 2026-11-12, agent-builder Q13 in `plan/agent-builder-decisions.md`.]** §7.0 ruling 1 lets a screen go without a rail only by a per-screen ruling, and its table's last row is that ruling for the agent build screen. This subsection writes the exception's boundary, as §7a once did for Settings, so it does not become a silent second frame. Built by task 113.

**The exception:**

- It covers **the two build routes only**, `/forms/[formId]/build` and `/forms/new/build`. Every other form screen, New form included, keeps its rail.
- The builder is **a mode, like Operations**. The top bar shows one group: the title "Agent builder", the form name (or "New form") and Exit. There is no rail, no breadcrumb row and no environment selector, because authoring ignores the environment.
- **The heading row** holds Edit by hand, Open preview and Publish, which is where §7.0 ruling 5 puts lifecycle actions anyway.
- **Exit returns to where the user entered**, the form or the New form screen. Edit by hand goes to `/forms/<id>`.
- **Below 64rem** the assistant pane and the preview are two tabs.
- **The exception does not generalise.** No other screen goes without a rail by pointing at this one; it needs its own row in §7.0's table.

**The assistant pane is not the dock, and the dock's own ceiling does not bind it.** The docked assistant does not render in the mode; the builder's assistant pane is one of the mode's two columns, beside the preview. It takes the panel's ruled range, 320 to 560 px with 400 px the default, and the same resize edge (Code Owner, 2026-11-29, roonga/qcms#1417), which `apps/admin/lib/agent/panel.ts` holds as `PANEL_MIN_WIDTH`, `PANEL_DEFAULT_WIDTH` and `PANEL_MAX_WIDTH`. What does not carry over is what the dock reserves beside itself: the dock leaves a rail and a 640 px content column (`plan/agent-everywhere.md`, issue #1133) and takes 400 px at 1024 to 1279 px, and the builder has neither a rail nor that column. The pane leaves the preview `BUILDER_PREVIEW_MIN_WIDTH`, 480 px, measured from the two-pane row. The pane's width is not remembered across a reload.

## 8. Spacing and typography reconciliation

The POC/`plan/admin-theme/tokens.css` vocabulary (`--admin-*`, `--font-admin`,
raw rem headings) and the shipped `packages/ui/src/theme.css` vocabulary
(`--space-*`, `--type-*`, `--font-portal`) are disjoint and their values differ
(control height 40 vs 44, section pad 1.25rem vs 2.25rem).

Recommendation: **deliberate divergence, aliased where values genuinely differ.**
The admin app is a dense operator tool and the portal is a respondent surface;
identical spacing is not a goal (ADR-30's managed-theme reasoning already
separates the two). But the divergence becomes explicit: the admin sheet keeps
its `--admin-*` names, gains an `--admin-type-*` heading scale (h1 1.4rem/700,
h2 0.95rem/700, replacing every raw literal), and a comment block in each sheet
names the counterpart token and why the value differs. What retires is the
_unstated_ difference, not the difference.

**[Code Owner ruling, 2026-08-20 - closed]** Divergence confirmed, in the Code
Owner's own framing: **"we are to treat portal and admin as different apps."**

That is a stronger statement than the recommendation asked for, and it settles
more than the token question, so the contract is written to match it rather than
to the narrower draft:

- **The two token vocabularies are separate systems by decision, not by
  accident.** Admin keeps `--admin-*` and `--font-admin`; the portal keeps
  `--space-*`, `--type-*` and `--font-portal`. Neither is the other's fallback,
  and a value differing between them needs no justification - difference is the
  default, not the exception.
- **The cross-referencing comment blocks in the original recommendation are
  dropped.** Their purpose was to explain a divergence that read as accidental.
  Under this ruling the divergence is the stated position, so naming a
  counterpart token in each sheet would only re-couple two systems the ruling
  just separated, and would invite a future contributor to "reconcile" them.
- **What survives from the recommendation, because it is a real defect
  independent of the ruling:** admin gains an `--admin-type-*` heading scale
  (h1 1.4rem/700, h2 0.95rem/700) replacing every raw rem literal. Raw literals
  are a problem whether or not the two apps share a vocabulary.
- **Where they must still agree, and this is not a token question:** ADR-27
  (i18n) and the WCAG 2.2 AA floor bind both apps. "Different apps" governs
  spacing, type scale and visual density; it does not license a different
  accessibility standard or a second way of handling user-facing strings.

Nothing in `packages/ui/src/theme.css` changes as a result of this ruling. The
portal's managed themes (ADR-30) are untouched.

**Amendment, 2026-08-22 (Code Owner): "different apps" governs CONSTRAINTS, not only
tokens.** The ruling above was written as a token decision and this seat read it that way,
which is how a **portal** requirement ended up justifying an **admin** design (see the no-JS
correction at the top of this document). The Code Owner has restated it twice: _"admin and
end user portal have different constraints. This work stream is purely admin."_

> **A constraint proven for the portal does not transfer to the admin, and must not be cited
> in an admin decision without being established for the admin on its own terms.** The
> portal's audience is respondents on unknown browsers; the admin's is authenticated staff.
> Those differ in device, network, scripting, session and threat model, and the burden is on
> whoever imports a rule to say why it applies here.

**The two floors that do bind both, unchanged from the ruling above:** **WCAG 2.2 AA** and
**ADR-27** (i18n). "Different apps" has never licensed a different accessibility standard or
a second way of handling user-facing strings, and does not now.

**The practical test**, since this seat failed it once: before citing a rule in an admin
decision, find where it is _stated_ and check what it is scoped to. `docs/PROJECT_GOAL.md`
scopes the no-JS path to _"the browsers an institutional or government respondent runs"_.
That sentence names its own audience, and reading it would have prevented the error.

---

## 9. Author-authored text of unbounded length

**A ninth contract, and it was not one of the eight.** The POC audit asked eight
questions about how components should look, and this document answered each once.
This one was never asked, because it is not visible in a drawing: every POC draws
an id that fits. It was found by shipping - **five sightings across four PRs in
three days**, each in a component that was fully compliant with the clause
pointed at it.

**The gap is structural rather than any component's fault.** Contracts 1 to 8
govern each container separately. So a component can satisfy the rule aimed at it
while the app as a whole has no answer to "what if an author names a question
`q_at_fault_accident_followup`". Nothing owns that question, so each container
answers it locally and differently: one ellipsizes, one wraps mid-token, one
chops at a container edge, one sits flush against it. Five components, five
answers, no rule. That is the defect, and it is why this is one contract rather
than five issues.

The sightings, verified against `origin/main` at `c9a5219` rather than recalled:

**Tier 1, characters are lost.** Forbidden for an id, anywhere, by any mechanism.

- **Ellipsis truncation.** §2 already forbids this, and it is restated here
  because §2 reads as being about _tables_ and the live instance is not one. The
  app has exactly four `text-overflow: ellipsis` sites
  (`apps/admin/app/globals.css:540, 1007, 1152, 1736`) and **only one truncates an
  id**: `.qcms-opt-cell--id` at `:1007`, the option grid (**#595**). The other
  three are a nav-menu email, a drag state, and the answer preview.
- **Chopping at a container edge**, with no ellipsis and no indication anything
  was cut (**#596**, the rule card between 640 and 767).
- **Table identifying columns** (**#582**) are the same rule reaching the case §2
  was actually written for.

**Tier 2, nothing is lost but the rendering still reads as a whole value.**
Permitted, with a condition, because it is materially better than tier 1 and
banning it would force tier 1 in narrow containers.

- A wrap that breaks mid-token loses no characters. `.qcms-pinrow__idvalue`
  (`:1394`) sets `overflow-wrap: anywhere` and no ellipsis, so
  `q_accident_count_2nqps` renders as `q_accident_count_2nq` / `ps` with every
  character present (**#584**'s frame). A heading sitting flush against a card
  edge is the same category (**#585**, reported during implementation; not
  independently verified here).
- **The harm is real anyway, and it is the harm §2's anti-ellipsis clause
  names:** the first line alone reads as a plausible complete id. Nothing on
  screen says otherwise.

**The rule, covering both tiers with one requirement:**

> Wherever an id is rendered, **the exact value must be obtainable without
> reading it off the screen**. A container that cannot guarantee the whole id
> renders unbroken provides a copy control, and never truncates.

That is not a new mechanism. It is §2's copy control, which exists for exactly
this reason, applied wherever ids appear rather than only in tables. It also
means a narrow container is no longer a design emergency: wrapping is acceptable
_because_ the value is recoverable, and truncation stays forbidden _because_ it
is not.

**The positive precedent, so the rule is not read as "never truncate anything".**
`.qcms-answer-preview` (`:1736`) is how a bounded field should behave: a cap
chosen by measurement against the 1280px gate frame, the measurement written into
the sheet beside it, and an ellipsis that means "there is more". It is legitimate
there **because the content is respondent prose rather than an identifier** - no
reader will mistake a truncated sentence for a complete one, and the exact value
is not something anyone needs to copy into a search box. Identifiers are the
special case, not the general one.

**What this contract does not decide.** It does not set the option grid's column
width (#595), the rule card's narrow-container behaviour (#596), or the table
columns' treatment (#582). Those remain their issues' work. What changes is that
all three are now answers to one question under one rule, instead of three
components each deciding locally and correctly-by-their-own-clause.

---

## 10. The environment indicator

Ruled 2026-10-24 (Code Owner, #1122); re-scoped 2026-10-28 so the environment context
lives in the Operations header only, Normal mode having none.

**Environments never use status colours.** Not success, not warning, not danger. An
environment is a **place**, and a warning hue on it says "something is wrong" about
an ordinary test environment while leaving the app no colour for a real warning
beside it. The families are `--color-env-prod` with `--color-env-prod-foreground`, and one
border, subtle and foreground triple per non-prod slot: `--color-env-test` for slot 1 and
`--color-env-2` to `--color-env-6` after it. All are generated by `plan/admin-theme/build.mjs`
with the same contrast gate as every other token and present in all four fields (light, dark,
and both high-contrast fields).

**The anatomy.** Since §7.01 the **Operations group** is the indicator: it takes the 2px
border and the fill, and the chip inside it is transparent and writes the environment's
name. Outside that group, in the menu's own rows, the chip still carries the colour itself.

- `prod`: **solid** `--color-env-prod` with `--color-env-prod-foreground`.
- any non-prod environment: **outlined**, in the tint its list slot was given: slot 1 is
  `--color-env-test` on `--color-env-test-subtle` with `--color-env-test-fg`, and slots 2 to 6
  take the `--color-env-2` to `--color-env-6` families in list order, then repeat.
- the set could not be read: the group stays neutral on `--color-border-strong`, static, with
  nothing to press, and the chip's own border goes **dashed** where it draws one.

The topbar itself carried a **3px environment edge** in the matching colour until §7.01 retired
it. The tint is read from the switcher's own kind and slot rather than from a second attribute,
so the group and the name it holds cannot disagree.

**Zero layout shift between environments.** The group keeps its 2px border in every state and
the chip is 24px inside a 32px trigger (the chip's `5.5rem` inline floor went with §7.01, since
the group sets the width now), so switching environments changes neither the topbar's height nor
the content column's position. That is the property the retired banner could not have: it was the bar's
second line under a non-prod environment only, so every switch moved every screen.

**Colour is never the only carrier** (WCAG 1.4.1): the name is written, the three
states differ in fill as well as hue, the trigger's accessible name states the
environment in words, and a visually hidden `role="status"` line announces the
change after a switch rather than on every render.

---

## What confirmation unblocks

Wave 3 (`plan/admin-redesign-implementation-plan.md` §3): the form-subtree rail,
the per-screen width caps, and the scope rule in the screen contract format spec - all
implemented against these contracts rather than against whichever POC an
implementer opens first. The Wave 4 regeneration then brings all eleven POCs into
line with the same answers in one pass - now nine of them, since §9 binds any POC
that draws an id, which is most of them.
