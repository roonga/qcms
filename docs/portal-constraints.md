# What binds the portal

**Status:** authoritative. Check this document before citing a portal rule. The decisions it
cites live in `docs/adr/portal.md` and `docs/adr/core.md`.

**Audience:** respondents, on browsers nobody chose, often reached by a link they were sent.

---

## Operation without JavaScript

**The no-JS path is required.** Every respondent flow completes with scripting disabled,
including submission (task 044). The claim is unqualified: there is no question shape a
respondent without scripting cannot answer. `docs/COMPONENT_GUIDELINES.md` makes no-JS
coverage binding for any input control, and the claim is pinned by named specs rather
than by the suite in general: `apps/portal/e2e/no-js-submit.pw.ts` (start to receipt),
`apps/portal/e2e/no-js-required.pw.ts` (a step holding a required date, and what happens
to a submission that skips the browser), `apps/portal/e2e/no-js-multi-choice.pw.ts` (a
required multiChoice group), `apps/portal/e2e/no-js-number.pw.ts` (a number question),
`apps/portal/e2e/no-js-select.pw.ts` (a singleChoice question above the compiler's option
threshold), `apps/portal/e2e/no-js-retraction.pw.ts` (clearing an answer),
`apps/portal/e2e/no-js-appearance.pw.ts` (issue #195),
`apps/portal/e2e/no-js-exclusive-option.pw.ts` (an option that stands alone, sent in
combination and refused by the server),
`apps/portal/e2e/no-js-repeat.pw.ts` (a repeating group: adding an instance, removing one,
and the whole walk to the receipt), the no-JS block of
`apps/portal/e2e/repeat-table.pw.ts` (the same group presented as a table, at a width
above the card reflow, which is the layout the phone project never sees) and
`apps/portal/e2e/no-js-per-instance.pw.ts` (a group whose presentation paginates a step
into one page per instance: three views, one button, no Back), and the no-JS block of
`apps/portal/e2e/step-rail.pw.ts` (the side rail's completed steps as plain links, a refused
post returning to the step it came from, the narrow fold as a native disclosure, and the
rail's collapse as a form post back to the same step). Read
those twelve as the definition of the claim.

**All four of its qualifiers are gone, and each one was a control whose form value the
respondent could not reach.** A form with a required date completed only from issue #920
onward; one with a required multiChoice or a required number only from issues #974 and
#18; and one with a singleChoice question of more than seven options only from issue
#988. Each of the four was invisible to every gate until a fixture carried the shape: the
`Select` in particular was green everywhere because no fixture form or golden document
compiled one, every single-choice question anywhere having four options. The vehicle
kitchen sink now carries a required/optional `Select` pair (`q_body_type`,
`q_overnight_parking`).

**A repeating group does not qualify the claim, and the one thing worth stating is what its
Add and Remove post is** (task 073, ADR-43 as amended, Code Owner 2026-10-01). From the
browser's point of view it is an ordinary HTML form submit: the Add and Remove controls are
`<button type="submit" name="__qop" value="...">` on the step's own form, carrying
`formnovalidate`, and a button contributes its name and value only when it is the submitter.
No scripting is involved on the way out. What is different is the response: it is a **200
carrying the step again** rather than a 303, because the values that have to survive the
press are the whole step and the whole step at nine instances does not fit a 4 KB cookie.
Next's own Server Action mechanism is what produces that response, and it is the only one
in this framework that can.

**Two properties of that post are what keep this document's own rules intact.** It applies
the roster operation and **commits no answer**, so `formnovalidate` gives up nothing the
2026-09-13 ruling was protecting; and because no answer write happens at all, the "a
required question cannot be CLEARED without scripting" bullet below is unchanged rather
than amended. An emptied required field on an Add post is neither stored nor retracted, and
`apps/portal/e2e/no-js-repeat.pw.ts` asserts exactly that against the ledger.

**Removing an instance that holds answers asks first, on both paths** (issue #1083). With
scripting an `alertdialog` asks; without it the Remove post re-renders the step with the
question and a Cancel and Remove pair in place of the Remove, both `__qop` submits with
`formnovalidate`. The asking post and the Cancel post read the step but apply no roster operation and commit no answer; the
confirm post is the ordinary remove. "Holds answers" is read from the posted values, so an
instance filled in the same visit counts. An empty instance is removed at once
(`apps/portal/e2e/repeat-remove-confirm.pw.ts`).

**The table presentation rides the same mechanism, unchanged** (task 077, ADR-43). A
`table`-presented group draws its instances as rows of a native `<table>` and its member
questions as columns, and a row's Remove is the same `__qop` submit button on the same form:
the landing is the row's `<th scope="row">` rather than an instance card's heading, reached
by `autofocus` for the same reason (a 200 answering a POST carries no fragment). It is a
native `<table>` and never `role="grid"`, and the no-JS path is why that is not a
preference: APG states as a defining property of the grid pattern that it "Requires the
author to provide code that manages focus movement inside it", so with scripting off a grid
is a tab-trap-shaped nothing. The spec that asserts it, `apps/portal/e2e/repeat-table.pw.ts`,
is in the list above rather than only here, because that list is what a reader is told to
read.

The one new thing the layout needs is a horizontal scroll box: **above the card reflow the
table's own `overflow-x: auto` box is the only element on a portal page permitted to scroll
horizontally**, and the page itself still may not, at any width, which that spec measures at
390px. **Nothing in the table is pinned** (Code Owner, 2026-10-03): a `position: sticky`
header inside that box would need the box's own block size constrained before it did
anything at all, and a pinned header is the geometry that creates a 2.4.11 obscuring risk,
so the criterion is satisfied by having no pin rather than by discharging one.
**The per-instance step presentation is the one place this path has a different SHAPE
rather than a different response** (task 076, ADR-28 as amended 2026-08-31 and
2026-09-29). A `perInstanceStep` group paginates one step into one page per live instance,
and the hydrated path walks those pages with Back and Continue. This path has no Back, by
the 2026-08-31 amendment, so it cannot walk them the same way and does not pretend to:

- the server serves **the first view whose instance is incomplete** (Code Owner,
  2026-09-29), so each press of the single readiness-labelled button moves one instance
  forward and the respondent never lands again on a page they have finished;
- when every instance is complete and the step is still current for a reason outside the
  group, the **last** view is served. That is a reading rather than a ruling and is
  recorded as one beside the code (`servedView` in
  `apps/api/src/features/responses/serve-step/handler.ts`): the walk is forward-only here,
  so its end is the honest place to stand, and the end is the one page carrying the Add
  control;
- the group's **Add control is on the last view** and on no earlier one, so an open-ended
  group can still grow. It is the same `__qop` button on the same form as above;
- an earlier instance is reached through the review step, never through a Back control this
  path does not have.

Nothing here is an exception to the claim. Every question of every instance is answerable,
and `apps/portal/e2e/no-js-per-instance.pw.ts` walks three of them to the receipt and reads
the three answers back out of the ledger under three instance ids.

**The principle the no-JS rules follow** (Code Owner ruling, 2026-09-19, issue #974).
**JavaScript is assumed, and the no-JS form is a fallback that must work FUNCTIONALLY,
without rapid feedback.** A respondent without scripting must be able to enter, submit
and complete every flow; they do not have to be told about a problem before they submit,
because the API is authoritative and the step reports the API's answer after the round
trip (issue #964). Every decision below follows from that: browser validation is kept
where HTML can carry the rule, because it costs the respondent nothing; it is dropped
where HTML cannot, because keeping it there stops the flow instead of guiding it.

**Three questions render a different control on this path, on purpose**, and for one
reason in three shapes: the vendored control keeps its form value somewhere a respondent
without scripting cannot reach. In every case the scripted render is unchanged, no
vendored byte moved (ADR-22), and hydration is unaffected because the SSR and the first
client render both paint native mode before `ProgressiveStep` swaps the whole form
(issue #121).

- **A date** (issue #920). The vendored DatePicker is a row of JS-driven spinbutton
  segments nobody can type into without scripting, and its form value rode on an
  `<input type="text" hidden required>` - `hidden`, not `type="hidden"`, so the browser
  tried to report its validity, could not focus it, and abandoned the whole step's
  submission. Native-submit mode emits `@roonga/qcms-ui`'s `NativeDateField` instead. It
  was one `<input type="date">` until the Code Owner ruling of 2026-10-19 (ADR-27
  amendment): a native date input draws its parts in the browser's locale, so the server
  render and the hydrated DateField (drawn in `QCMS_LOCALE`) disagreed about the order. It
  is now a fieldset of day, month and year boxes in the `QCMS_LOCALE` order, each required
  when the question is, posting under per-part names beside a `date` kind tag; the
  whole-step decoder joins them into the same ISO day the scripted path posts. Both renders use
  the Gregorian calendar and Latin digits whatever the tag's default (`isoDateLocale`), so a
  `th-TH` or `fa-IR` deployment shows and accepts the stored ISO day rather than a Buddhist or
  Persian date. The ISO
  bounds are not native attributes any more (three boxes cannot carry them), so an
  out-of-range day is reported after the round trip, per the principle above.
- **A number** (issue #18, Code Owner ruling 2026-09-19). The vendored NumberField's
  visible box is `<input type="text" inputmode="numeric">` with **no `name`**, and the
  form value rides a separate `<input type="hidden">` that only JavaScript writes - so
  typing `3` filled the visible box, left the named field `""`, satisfied the browser
  (the visible box carries `required` and was non-empty), and the step submitted with the
  answer discarded. Native-submit mode emits `NativeNumberField`: one real
  `<input type="number">` under the question's own name, with the compiled `minValue`,
  `maxValue` and `step` as `min`, `max` and `step`. A question that admits fractions
  renders `step="any"`, because HTML's default for an omitted `step` is `1` and would
  refuse them; an integer question renders `step="1"`, so the browser refuses a fraction
  and the kernel's `NOT_AN_INTEGER` refuses one that reaches it anyway.
- **A single choice of more than seven options** (issue #988). A `singleChoice` question
  compiles to a RadioGroup at seven options or fewer and to a `Select` above that
  (`SINGLE_CHOICE_SELECT_THRESHOLD`, `packages/a2ui-compiler/src/mapping.ts`), so the
  threshold is what decides whether a form meets this control at all. The vendored
  `Select` is the subtlest of the three, because nothing was missing from the wire: it
  does render a real `<select>` carrying the real options under the question's own name.
  It renders it inside a clipped, visually-hidden container that is `aria-hidden="true"`
  and `tabindex="-1"`, as an autofill and validation mirror, behind a visible trigger
  that is a JavaScript-driven `<button aria-haspopup="listbox">`. So a respondent with
  scripting off could neither see nor operate the question, and a required one made the
  browser try to report validity on an unfocusable control and abandon the whole step's
  submission - the same `An invalid form control ... is not focusable` dead end the
  DatePicker had. Native-submit mode emits `NativeSelectField`: one real, visible,
  focusable `<select>` under the question's own name, carrying the compiled options in
  authored order, with an empty-valued placeholder option first. Browser validation
  STAYS here, unlike the multiChoice group below, because HTML can express this rule - a
  `required` select whose selected option has an empty value is invalid - so an
  untouched required single choice is refused on the page with no POST.

**Browser validation is kept, and the API validates the same constraints** (Code Owner
ruling, 2026-09-13, issue #920). Two consequences follow, and the first reads as a
limitation only until the second is read with it:

- **A required question cannot be CLEARED without scripting, except a multiChoice
  group and a consent question.** HTML `required` refuses the empty submit before the form leaves the page, so
  emptying a required text field, date, number or single-choice select is blocked by the
  browser and only an optional one is clearable on this path. That is the ruling's intended behaviour, not a
  residue of it - the alternative was dropping `required` from the no-JS form and leaving
  the respondent to discover the gap after a round trip. Those two are the exceptions
  because neither carries a browser constraint; see the next two bullets.
- **A required multiChoice group is one of the two places browser validation is dropped**
  (**issue #974**, Code Owner ruling 2026-09-19). HTML has no "at least one of these"
  constraint. react-aria encodes the rule by putting native `required` on every checkbox
  in the group and taking it off the moment something is selected
  (`packages/ui/src/components/a2ui/checkbox/Checkbox.tsx`, and the comment there says
  so). Taking it off is a re-render, which is JavaScript, so the server-rendered HTML
  froze `required` on all of them - and native `required` on a checkbox means _that_ box
  must be checked. Observed on the kitchen sink's "Which optional cover do you want?":
  with one of three checked the browser refused the submit and no POST left the page;
  with all three checked it submitted. So the step was impassable, and every step behind
  it unreachable. In native-submit mode the group's boxes now carry react-aria's ARIA
  encoding of the rule (`aria-required`) rather than the native one, reached through the
  `validationBehavior` seam for that group's subtree alone, so the group still marks
  itself required in its label, in `data-required` and to assistive technology while
  nothing blocks the submit. A blank group is refused by the API and reported on the step
  through the missing-required path below. Every other control on the step keeps
  validating natively, which `packages/ui/src/native-multi-choice.test.tsx` asserts
  directly. **A required group is therefore also one of the two required questions that
  can be CLEARED without scripting**, which the bullet above does not cover: unchecking
  every box submits, and the `__qa__` marker makes it an ADR-33 retraction the API accepts
  and then reports as missing (`no-js-multi-choice.pw.ts`).
- **A consent question is the other place, and here HTML could carry the rule** (ADR-36).
  A consent question is a lone checkbox that must be ticked, which native `required`
  expresses exactly, so this one is a choice about what the refusal would cost rather
  than a gap in HTML. An unticked box is also how a respondent retracts an agreement they
  have already given, so a browser that refused the submit would leave somebody who
  agreed and then changed their mind with no way to post the retraction (ADR-33). The box
  therefore carries `aria-required` rather than `required`, through the same
  `validationBehavior` seam the group above uses, and the API is the authority: a blank
  consent is refused and reported on the step through the missing-required path below.
  **A required consent is therefore the other required question that can be CLEARED
  without scripting**: unticking submits, and the `__qa__` marker makes it a retraction
  that records no `false` (`consent.pw.ts`).
- **An option that stands alone is not cleared without scripting; the server refuses the
  combination instead** (ADR-46). HTML has no "this box excludes the others" constraint,
  and the clearing is a re-render, which is JavaScript, so the boxes behave as plain
  checkboxes and the browser sends the combination. The whole-step POST is then refused
  with `EXCLUSIVE_OPTION_COMBINED` on the group, and the step comes back with every tick
  the respondent made still ticked, so what has to be undone is on the page rather than
  remembered. The message lands both under the group and in the error summary
  (`apps/portal/e2e/no-js-exclusive-option.pw.ts`). Both count bounds read the ordinary
  options, so the standalone option on its own passes a minimum its ordinary neighbours
  could not, and nothing on this path has to count for the respondent.
- **A submission that gets past the browser is still refused, and now says so.** The API
  is authoritative either way: its answer endpoint refuses `""` and `[]` outright
  (`EMPTY_ANSWER_NOT_ALLOWED`) and its submission sweep refuses a session with a visible
  required gap (`MISSING_REQUIRED`, invariant I9). What #920 added is the report: the
  whole-step route carries the API's own `flowState.missingRequired` into the re-render,
  narrowed to the questions the posted form asked, and the step comes back with the same
  summary the hydrated flow draws plus a message in each field's own slot, with every
  answer the API accepted still in place. Before that, a crafted post and an honest blank
  field produced the same silent reload.

**The two paths report a gap differently, and only one of them marks the field.** Without
scripting the respondent gets the summary AND a message in the field's own slot, because
they get one render per POST and nothing re-validates under them as they type. The hydrated
flow draws the summary alone. That asymmetry is deliberate on this side and open on the
other: **issue #967** asks whether the hydrated path should mark the field too.

**Only a press on Submit submits without scripting** (issues #1080 and #1487). The one
button's label is fixed when the page renders, so the native form posts that label as a
hidden `__qintent` field, and the whole-step route submits only on `submit`; a post with no
intent is a Continue. A Continue that answers the last required question saves and moves one
view on, where the button now reads Submit, so a later step holding only optional questions
is shown rather than skipped. The form's action always carries the rendered view's cursor,
so a post the API refuses returns to the step it was posted from rather than to whichever
step the cursor-less serve picks (`apps/portal/e2e/no-js-step-intent.pw.ts`).

**Clearing an answer works without scripting too** (issue #127). A native form cannot say
"I emptied this": it posts an emptied text box exactly as it posts a never-touched one,
and posts an all-unchecked checkbox group as nothing at all, so the BFF - which holds no
answer state and may not ask for any (R2) - used to read both as "never answered" and
leave the stale answer standing, while the scripted path had retracted it since issue
#98. The renderer now emits a hidden `__qa__<questionId>` companion for each question
that currently holds an answer, and the whole-step route reads a marked field arriving
empty as an ADR-33 retraction, posted to the same answer endpoint with the same `null`
body the scripted path posts for the same gesture. An unmarked empty field stays silence,
so nothing is tombstoned for a question nobody answered.

**No control is exempt from that any more.** Three were, and for the same reason all
three now render a native control on this path (see above). The DatePicker left the list
with issue #920, the NumberField with issue #18 and the Select with issue #988, so an
OPTIONAL date, number or single choice can be emptied and cleared without scripting, and
a required one is refused by the browser like every other required question - except a
multiChoice group, which carries no browser constraint at all (issue #974) and can
therefore be cleared while required. The number's clear is asserted in a browser on
`q_annual_km`, the fixture's optional number (`apps/portal/e2e/no-js-number.pw.ts`), and
the single choice's on `q_overnight_parking`, the fixture's optional Select
(`apps/portal/e2e/no-js-select.pw.ts`); no fixture form carries an optional date, so that
one is pinned at the transport instead: `packages/ui/src/clear-paths.test.tsx` for the
bytes the emptied control posts, `apps/portal/lib/server/step-form.test.ts` for the
`null` they decode to.

**The single choice clears on both paths, and only when optional** (Code Owner ruling,
issue #993). The native fallback's empty-valued placeholder option can be returned to;
with scripting on, an answered optional `Select` shows a Clear button beside the vendored
control, which cannot deselect. Both reach the API as the same ADR-33 retraction
(`apps/portal/e2e/clear-paths.pw.ts`, `apps/portal/e2e/no-js-select.pw.ts`). A required
single choice offers no clear with scripting, because the fallback's browser refuses a blank
required select and the two paths agree. A chosen radio still has no clear gesture on
either path. The placeholder and the button's words come from the portal catalog.

## Rule evaluation

**R2.** The browser never talks to the API directly, and the portal never evaluates rules. It
renders projections the API computed. This is a correctness boundary.

## Navigation and answers

**ADR-28.** Explicit Continue, Back and Submit. No collapse-on-answer and no derived cursor.
A progress mode from the pinned version's appearance (side rail, top indicator, none) shows
where the respondent is; the rail links completed steps only, and the API refuses a forward
jump. The rail lists steps and nothing else: no question links under the current step (Code
Owner, 2026-11-30). Browser Back and Forward are the flow's own Back and Continue: each view
is a history entry at `?step=N`, Forward takes the Continue gate and never submits, and a
refused move is undone so the press can be tried again (ADR-28, 2026-10-21 and 2026-12-19).

**The side rail scrolls in its own box and collapses** (ADR-28, 2026-12-20, issue #1586).
At the wide layout it stays in view beside the step, with the current step kept in view
inside the box and the page left where it is, and it adds no page height of its own; a list with no link in it is a tab stop in the server render and, once scripted, only while it overflows; collapsed, it is a strip with the expand
control and a compact count, and the step stays centred. The choice is the `qcms-rail`
cookie (`shown` or `hidden`), read by the layout so the server render matches, and a form
post to `/appearance/rail` without scripting. Below the breakpoint the fold's list is capped and
scrolls on its own.

**ADR-31.** Answer commitment semantics: each control commits at its decided moment, and an
emptied control reports **absence** rather than an empty string or an empty array.

**Every answer whose save failed is re-posted before the page moves, and the press is
blocked while one is still owed** (issue #1079). The notice a failed save draws is retired
by the next successful round trip, so Continue, Back and a rail jump used to advance over
an answer the server never had, taking the notice with them. Each of the three now re-posts
what is owed first, oldest first and through the same dedupe and rollback rules as any
commit, and stands where it is with the notice in view when the server is still
unreachable. One outage can leave several answers owed and the notice names only the last,
so the list is kept beside it rather than read off it. An answer the API refuses on that
post is an ordinary refusal and lands in the step's error summary.

**A value the API reports as unanswered is dropped from the page** (issue #1478). The
hydrated flow holds the answers it believes the server has, and a second tab's retraction -
or a bound measured against today - makes a Submit refusal name a field this page still
shows a value for. The refusal's missing set clears both the displayed value and the record
of having posted it, so the field is blank beside its own "needs an answer" message and
re-entering the same value posts it rather than being deduped away as already sent.

**An address a client component builds carries the environment's prefix** (issue #1079).
The environment is served behind a rewrite, so the router's own path has no prefix in it
and an address built from that path alone leaves the environment. The flow segment's error
boundary puts the prefix back from the appearance state, the rule the appearance form's
`returnTo` already followed (`apps/portal/lib/session-path.ts`).

**A refused Submit lands focus on what the respondent has to read.** That is the error
summary for every refusal naming a field, and the count notice (ADR-42) for the one refusal
that names none; both are drawn as the same card the no-JS path draws, and the notice is
scrolled into view with the buttons it is about rather than on its own, which pushed Submit
off a phone's screen.

## Appearance

**ADR-30.** Managed themes. Appearance is operator-configurable, and the portal's tokens live
in `packages/ui/src/theme.css`.

A session renders the appearance frozen with the version it is pinned to, on `<html>`, and
the deployment configuration when the version carries none (`docs/theming.md`, "Per-form
appearance"). The respondent's own mode, face and text size still apply over it; density is the form's or
the deployment's alone (Q6).

## Accessibility

**WCAG 2.2 AA is a floor.** Task **030**'s manual screen-reader pass is a Code Owner human
gate on this app.

## Internationalization

**ADR-27.** No hardcoded user-facing strings. Copy lives in the message catalogue and
formatting is locale-aware.

## Security

**SEC-1 to SEC-13**, verified as a system by task 040, whose sign-off is a launch gate. Two
that shape portal work directly:

- **The origin belt** refuses cross-origin state-changing requests, and every refusal writes
  one structured log line so a locked-out respondent is countable. It covers every
  state-changing entry point and not only route handlers: the no-JS Add and Remove of a
  repeating group is a Next **Server Action**, and it calls the belt itself rather than
  relying on Next's own origin check, which admits a request carrying no `Origin` at all,
  ignores the scheme and never reads `Sec-Fetch-Site` (Code Owner, 2026-10-01, ruling
  R-B2). The portal serves `Referrer-Policy: same-origin` for that action's sake, which is
  what also made the belt's `Origin` leg live on the no-JS path (SEC-9 as amended).
- **SEC-13** is a strict allowlist on anything logged or exported: no answers, no PII, no
  secrets.
- **SEC-2's session cookie lives as long as the session and no longer** (issue #1079). The
  API fixes expiry from the session's start and returns it, and both entry routes set the
  cookie's max age from what is left of it rather than from a fixed day. A session whose
  expiry has already passed has no lifetime to grant, so the max age is zero: the cookie is
  written expired, the flow page finds none and serves the recovery screen, which is the
  truth of it, and the API would refuse that token in any case (Code Owner ruling,
  2026-12-14). The respondent copy says the same as the rule: a session ends a fixed time
  after it starts, not after a period of inactivity.
- **A secure link the portal could not check is reported as unchecked** (issue #1079). A
  5xx, a 429 or a network failure during redemption is `unavailable` and never `invalid`,
  because the portal has no verdict to forward; `CHALLENGE_REQUIRED` has its own screen while
  the Turnstile verifier is a stub (ADR-12). The code-to-kind map is
  `apps/portal/lib/link-error.ts`.

## Input controls

**`docs/COMPONENT_GUIDELINES.md` is binding** for adding or changing any input control:
vendoring fidelity, the registry and adapter contract, the ADR-31 commit moment, and
conformance, keyboard, no-JS and focus coverage.
