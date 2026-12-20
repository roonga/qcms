# Publishing and navigating the admin

Workflow: build and preview a **draft**, publish and release it to **test** in one
confirmation, verify it, then run the wizard again on that same version to release it
to **prod**. Authoring belongs to no environment, so nothing has to be switched to
publish. See the [implementation plan](../plan/form-publishing-workflow.md).

```mermaid
flowchart TD
    A[Draft questions and publish their versions] --> B[Build form draft: steps, question versions and rules]
    B --> P[Preview the draft]
    P --> C[Publish wizard: freeze a version and release it to test in one confirmation]
    C --> E[Test the respondent journey, branches and submission]
    E --> F{Tests pass?}
    F -->|No| G[Revise a draft seeded from the latest published version]
    G --> P
    F -->|Yes| S[Publish wizard on that same version, with prod as the destination]
    S --> I[Share production form or secure links]
    I --> J[Respondents complete and submit the form]
    S -. Future changes .-> G
```

- Draft is the editable authoring state shared across environments. Only published
  versions can be released to test or prod; draft preview is available before release.
- Publishing freezes the draft as a version. Later edits start from the latest
  published version and leave released versions unchanged until a new release.
- Fixes produce a new form version, which goes through test again. If questions
  change, publish their new versions and update the form's pins before publishing.
- Promotion uses the exact tested version; it does not copy or republish the form.
- If production requires a second approver, someone other than the version's
  publisher performs the production release.
- Existing sessions finish on the version they started with. Rollback means
  releasing a previously published version to production.

Publishing a draft and publishing an existing version both run through the publish wizard
at `/forms/{formId}/publish`, reached from Publish in the form's heading
row. The wizard takes a source (the shared draft, or an existing version), the
destinations, and one confirmation; it writes nothing before that confirmation and then
publishes to every destination or to none of them. It lists only the environments the
operator may publish this form to, and says why an environment it cannot use is not
eligible. The screens call this one act Publish and never Release: `release` stays an API
path, a record name and a code, not a word the forms UI shows. An operator who holds Edit
forms but not Publish forms sees the Publish entry disabled with the reason beside it.

Where the site has a non-prod environment, production offers existing versions previously
released to any non-prod environment, plus previously deployed production versions for
rollback. A draft cannot be published straight into production, and this is a fixed floor
that no release-workflow configuration lifts. On a site whose only environment is
production, a draft publishes to production. The review step shows what freezes and, per
destination, the version that environment serves now and the version it will serve. A
test release does not itself prove that manual testing passed. The diagram assumes
the form is open in both environments. Draft editing belongs to no environment, so the
Operations environment menu never decides where a draft is released.

Publishing from the agent builder (`plan/agent-builder-decisions.md` Q14 and Q16, Q16 amended
for builder parity on 2026-12-19) goes through this wizard, or through the same publish card the
assistant offers on Form details, under the same permissions, approvals, environment rules and
audit.

- The wizard accepts a `returnTo` and goes back there when the operator leaves it. The
  server validates it against `/forms/<id>/build` for the same form only; an absolute or
  protocol-relative URL, another form's id, an encoded slash or any other path falls back
  to the form page.
- The builder's agent may open the wizard for a Publish forms holder, with no card since
  the wizard is the confirmation. A turn that edits and opens the wizard finishes every save
  first.
- A publish card proposed on the builder runs only on Confirm, like every card. A lone form
  publish there is bound to the draft revision it was proposed on, and is refused in a turn
  that already edited the draft or holds proposed questions; a draft edit after it in the same
  turn is refused too.
- The wizard names what blocks a publish on its first step, before the environment choice.
- The agent's draft edits take no card each. Entered from the builder, or for a draft the
  assistant has changed, the wizard shows every change since the last publish, by anyone,
  and marks **Assistant** each row whose element the assistant changed, from the element ids
  its audit rows record. A step that marks no row shown, an appearance edit, an undone edit or
  one recorded before migration 0021, is listed beside the comparison instead.

After a release, the Operations table is where a released form is operated, and it is the
only place those screens live. Its environment is the Operations group's own environment menu, and
each row offers the contexts the operator holds a read for on that form in that
environment: its Responses, its Links, its Webhooks and its Availability. A row offers no context
the operator's grants do not reach, so an account that may only read responses reaches the
response browser and nothing else about the form, and an account that may only erase
reaches no screen from the row at all. It offers no authoring screen either: the builder,
Rules, Preview, Versions and the publish wizard work on a draft that belongs to no
environment, while these screens are one environment's.

Availability is where a form is closed to new responses and reopened. Both the reading and the two
acts are the selected environment's, because the closed state is per form and environment:
closing production leaves a test run serving, and the confirmation names the environment it
is about before anything happens. The reading has three values, Open, Closed and Not live,
the same three the Operations table and the Forms list use. A form with nothing live in the
selected environment reads Not live and is offered neither verb, because there is nothing
there to close or reopen.

For Docker, set `QCMS_PORTAL_ENVIRONMENTS=test` in `.env` and recreate the portal
container to serve test links under `/test/`. The portal serves only prod when this
setting is empty. Compose gives the admin the same setting, so a publish to a non-prod
environment the list leaves out, test included while the setting is empty, says that
environment's secure links do not open yet. Only an admin process started without the setting
at all says nothing.

## Navigating the admin

The top bar is the same in every area. It offers Questions, Forms, Workspace and Operations,
plus Site configuration for a Site administrator, and shows only the areas your grants reach.
My account and My access are in the avatar menu; opening either from inside Operations keeps
you in Operations.

**The workspace switcher in the top bar sets the workspace** that Questions, Forms, Workspace
and Operations show. It is the only way to change it. A Site administrator creates and lists
workspaces under Site configuration.

**Operations is the one area that has an environment.** It carries the environment
menu and an Exit control, and it is where a released form is operated. Every other
area works on shared authoring content and shows no environment. A link that leaves
Operations asks first, naming where it goes and saying the selected environment does not
apply there; Stay keeps you where you are and Exit Operations returns to the last place
outside Operations this tab visited. Moving inside Operations, including to its
Delivery failures and Erasure log screens, asks nothing.

**Where you land depends on what you hold.** An account with only operational grants
lands in Operations and is offered no authoring menu; an account that only administers a
workspace lands in Workspace. An address you may not open says so and offers a
permitted way on without naming the form or workspace behind it.

**Each area has one left rail, and it does not change.** It lists the area's screens, the
same rows on every screen of the area, and only the mark on the current row moves. Choosing a
row changes the content beside it and nothing else. The rail holds no actions: New form, New
question and the rest sit in the heading row of the screen they act on. A list's search and
filters sit in a row above it, except in Forms and Questions, where they are the area's
primary controls and the rail holds them instead. Those two lists have no rail rows, so the
top bar and the breadcrumb are the way to them, and New form draws no rail at all.

**Inside one form in Forms, the rail is the form's own.** It lists Form details, Rules, Preview
and Versions, then the form's steps. On Form details the steps are a navigator, with Add step
and each step's menu, and choosing one edits it in place; on the other screens each step is a
link to its place on Form details. A question's rail lists its editor panels, then its
versions. In Operations a form's screens are tabs at the top of the content instead: Responses,
Links, Webhooks and Availability. Publish is in the form's heading row and Move form is under
its More actions.

**A breadcrumb line heads every screen** with the area, the section and the item, and it is
the way back to a list. The page heading below it is the screen's only title.

The Operations rail is Forms, Delivery failures and Erasure log. The forms table is where you
pick a form to operate.

The icon button at the start of the top bar, or `Alt+Shift+S` outside a text field,
collapses the rail to a narrow strip. The choice is remembered per browser. Below 1024px the
rail is a disclosure named Menu instead, and the toggle steps aside.

The agent builder also draws no rail: its top bar is one row holding the two-way switch (Editor,
Assistant), the form's name, Open preview and Publish.

## Sources

- [Playwright draft-to-test-to-prod journey](../apps/admin/e2e/forms-promotion.pw.ts)
- [Playwright publishing journey](../apps/admin/e2e/forms-publish.pw.ts)
- [A form's rail rows and step navigator](../apps/admin/e2e/form-tabs.pw.ts)
- [Production approval tests](../apps/admin/e2e/two-person-rule.pw.ts)
- [Shell areas, landing and exits](../apps/admin/e2e/shell-modes.pw.ts)
- [Leaving Operations](../apps/admin/e2e/operations-leave.pw.ts)
- [One top bar, the rail toggle and the breadcrumb](../apps/admin/e2e/shell-frame.pw.ts)
- [Deployment-origin links over the Docker stack](../apps/e2e/full-stack-conditional-form.pw.ts)
- [Publishing implementation](../apps/api/src/features/forms/README.md)
- [Releases and session versioning](../apps/api/src/features/releases/README.md)
- [Submission E2E test](../apps/api/e2e/01-full-loop.e2e.ts)
