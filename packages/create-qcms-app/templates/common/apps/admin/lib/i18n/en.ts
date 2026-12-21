/** Auth refusals must stay opaque across every screen to prevent enumeration. Recovery copy must never promise redisplay: only regeneration can produce another set. */

export const messages = {
  /** Name the rail subject without repeating the navigation role a screen reader already announces. */
  "rail.sections": "{subject} sections",

  "filters.title": "Filters",
  "filters.activeOne": "1 active",
  "filters.active": "{count} active",
  "filters.apply": "Apply",
  "filters.clear": "Clear filters",

  "rail.collapse": "Collapse sidebar",
  "rail.expand": "Expand sidebar",
  "rail.toggle.title": "{action} (Alt+Shift+S)",
  /** The narrow-width disclosure's name on an area rail, which carries no title of its own. */
  "rail.menu": "Menu",
  "help.label": "More information",
  "help.named": "Help: {label}",

  "breadcrumb.label": "Breadcrumb",

  "app.title": "QCMS",
  "app.description": "Author questionnaires, publish forms, and review responses.",

  /** Put the page name first because tab strips truncate the right; keep the product name for bookmarks and history. */
  "app.pageTitle": "{page} - QCMS",
  /** Name the form, not its id: the read behind the name is the one the screen already makes. */
  "title.formSection": "{section}: {subject}",
  "title.workspaceSection": "{section}: {workspace}",
  "title.builder": "Assistant: {subject}",

  /** The admin requires JavaScript; name enabling it and reloading as the actionable remedy. */
  "requiresJs.title": "JavaScript is required",
  "requiresJs.body":
    "QCMS needs JavaScript to run. Turn on JavaScript in your browser settings, then reload this page.",

  /** Offer the reload rather than taking it: a replacement worker must not interrupt an edit in progress. */
  "appUpdate.available": "A new version of QCMS is available.",
  "appUpdate.reload": "Reload",

  "action.skipToContent": "Skip to content",
  "action.signIn": "Sign in",
  "action.signOut": "Sign out",
  "action.moreActions": "More actions",
  "action.verify": "Verify",
  "action.savePassword": "Change password",
  "action.changePassword": "Change password",

  /** Keep per-entity full sentence templates so translation can inflect nouns and accessible names identify both entity and value. */
  "ids.copy.session": "Copy session id {id}",
  "ids.copy.link": "Copy link id {id}",
  "ids.copy.webhook": "Copy webhook id {id}",
  "ids.copy.form": "Copy form id {id}",
  "ids.copy.question": "Copy question id {id}",

  "ids.copy.group": "Copy group id {id}",
  "ids.copied.session": "Copied session id {id}",
  "ids.copied.link": "Copied link id {id}",
  "ids.copied.webhook": "Copied webhook id {id}",
  "ids.copied.form": "Copied form id {id}",
  "ids.copied.question": "Copied question id {id}",
  "ids.copied.group": "Copied group id {id}",

  "appearance.title": "Appearance",
  "appearance.theme.legend": "Mode",
  "appearance.polarity.auto": "Auto",
  "appearance.polarity.light": "Light",
  "appearance.polarity.dark": "Dark",
  /** The icon-only trigger must announce both appearance axes because no visible text states them. */
  "appearance.trigger": "Appearance: {state}",
  "appearance.state.auto": "Auto, {resolved} now",
  "appearance.state.withContrast": "{polarity}, high contrast",

  "appearance.hint.following": "Following your system: {resolved} now.",
  "appearance.hint.fixed": "Fixed.",
  "appearance.contrast.legend": "High contrast",
  "appearance.contrast.on": "On",
  "appearance.contrast.off": "Off",

  /** Environment names are API data, never a closed catalog vocabulary. */
  "environment.legend": "Environment",
  /** The glossary's own word for production; every other environment is named by the site. */
  "environment.production": "Production",
  /** The trigger's own visible text has to appear in its name, in order and unbroken (WCAG 2.5.3). */
  "environment.trigger": "Environment {environment}",
  /** Announce switches only; first render already names the environment. */
  "environment.nowWorking": "Now working in {environment}.",
  /** Destructive confirmations must restate the environment because targeting the wrong one cannot be undone. */
  "environment.inThis": "In {environment}.",
  /** Unknown discovery must never look like confirmed prod. */
  "environment.unknown": "Environment unknown",
  /** Refuse stale page-bound environments instead of retargeting an action after another tab switches. */
  "environment.switched":
    "This tab was showing {shown}; you have since switched to {current}. Nothing was changed. Reload to continue.",
  "environment.unconfirmed":
    "QCMS could not confirm which environment this tab is showing, so nothing was changed. Reload to try again.",

  /** Include the visible initials in the accessible name for speech input, with email to distinguish the acting account. */
  "account.trigger": "{initials}, account menu for {email}",
  "account.menuLabel": "Account",
  "account.signedInAs": "Signed in as",

  "nav.label": "Primary",
  "nav.questions": "Questions",
  "nav.forms": "Forms",
  "nav.settings": "My account",

  "nav.operations": "Operations",

  "workspace.switcher.legend": "Workspace",
  /** The trigger's own visible text has to appear in its name, in order and unbroken (WCAG 2.5.3). */
  "workspace.switcher.trigger": "Workspace {name}",
  /** Announce switches only; the first render already names the workspace. */
  "workspace.switcher.nowIn": "Now in {name}.",

  "sheet.close": "Close",

  "shell.mode.operations.name": "Operations",
  "shell.mode.operations.exit": "Exit Operations",
  "shell.mode.operations.exitText": "Exit",
  "shell.mode.operations.announce": "Operations. Links out of it ask before leaving.",
  "shell.mode.builder.name": "Assistant",
  /** Starts with the visible "Exit" so speech input reaches it by what it shows (WCAG 2.5.3). */
  "shell.mode.builder.exit": "Exit the agent builder",
  "shell.mode.builder.exitText": "Exit",
  "shell.mode.builder.announce": "Assistant.",
  "shell.leave.title": "Leave Operations?",
  "shell.leave.goes": "This link opens {area}, outside Operations.",
  "shell.leave.environment":
    "The {environment} environment you selected in Operations does not apply there.",
  "shell.leave.environmentUnknown":
    "The environment you selected in Operations does not apply there.",
  "shell.leave.area.elsewhere": "another part of QCMS",
  "shell.leave.stay": "Stay in Operations",
  "shell.leave.leave": "Leave",
  "unsaved.title": "Leave without saving?",
  "unsaved.body.question":
    "This question has changes that are not saved. Leaving this page discards them.",
  "unsaved.body.draft":
    "Some changes to this draft are not saved yet. Leaving this page discards them.",
  "unsaved.body.appearance":
    "The form's look has changes that are not saved. Leaving this page discards them; Done keeps them.",
  "unsaved.stay": "Stay on this page",
  "unsaved.leave": "Leave without saving",

  /** Do not resolve refused IDs to titles: that would disclose their existence. */
  "shell.denied.title": "You do not have access to this area",
  "shell.denied.body":
    "Your access may have changed, or the address may belong to an area you were never " +
    "granted. Nothing about it is shown here.",
  "shell.denied.recover": "Go to an area you can use",
  "shell.denied.myAccess": "See what you can access",

  /** The boundary's own copy: name no cause the screen cannot know, and offer the one act that clears it. */
  "shell.error.title": "This screen could not be loaded",
  "shell.error.body": "QCMS could not be reached, or it answered with an error.",
  "shell.error.retry": "Try again",

  "notFound.title": "This page could not be found",
  "notFound.body": "The address may be mistyped, or the page may have moved.",
  "notFound.home": "Go to the start page",

  /** Missing grants and missing data must remain indistinguishable in table cells. */
  "operations.table": "Forms you can operate",
  "operations.column.form": "Form",
  "operations.column.workspace": "Workspace",
  "operations.column.released": "Version",
  "operations.column.intake": "Availability",
  "operations.column.lastRelease": "Last published",
  "operations.column.submitted": "Submitted",
  "operations.column.inProgress": "In progress",
  "operations.context.named": "{context} for {form}",

  "operations.intake.open": "Open",
  "operations.intake.closed": "Closed",
  "operations.intake.unreleased": "Not live",
  "operations.release.none": "None",
  "operations.loading": "Loading the forms you can operate.",

  "operations.environmentUnknown":
    "QCMS could not read the environment list, so it cannot say which environment to show " +
    "these forms for. Reload to try again.",
  "operations.loadFailed": "The forms could not be loaded: {message}",
  "operations.empty.title": "No forms to operate here",
  "operations.empty.body":
    "You hold no operational grant on a form in this environment. Ask a Workspace " +
    "administrator of the workspace you need to add you to one of its access groups.",
  "operations.empty.filtered": "No forms match these filters.",
  "operations.filter.search": "Search",
  "operations.filter.searchHint": "Matches a form's name or identifier.",
  "operations.filter.intake": "Availability",
  "operations.filter.intakeAll": "Any",
  "operations.filter.sort": "Sort",
  "operations.filter.sort.slug-asc": "Identifier A to Z",
  "operations.filter.sort.slug-desc": "Identifier Z to A",
  "operations.filter.sort.released-desc": "Published, newest first",
  "operations.filter.sort.released-asc": "Published, oldest first",
  "operations.filter.sort.submitted-desc": "Submitted, most first",
  "operations.filter.sort.submitted-asc": "Submitted, fewest first",
  "operations.pagination": "Pages",
  "operations.page.next": "Next page",
  "operations.page.first": "First page",

  "operations.queue.deliveryFailures": "Delivery failures",
  "operations.queue.erasureLog": "Erasure log",
  "operations.rail.queues": "Queues",
  /** The strip of tabs at the top of one form's operational screens. */
  "operations.form.tabs": "Form sections",

  "access.title": "My access",

  "signIn.title": "Sign in to QCMS",
  "signIn.email": "Email",
  "signIn.password": "Password",
  /** Wrong password, unknown email, wrong TOTP and wrong recovery code must share one failure message. */
  "signIn.error": "Those details did not match. Please try again.",
  "signIn.throttled": "Too many attempts. Please try again later.",
  "signIn.expired": "Your session expired. Please sign in again.",

  /** Explain why a provisioning password must change without exposing operator commands or variable names to the administrator. */
  "forcedPassword.title": "Choose your own password",
  "forcedPassword.intro":
    "The password this account was created with was set for you, so it is temporary. Choose one only you know before you continue.",
  "forcedPassword.current": "Temporary password",
  "forcedPassword.new": "New password",
  "forcedPassword.confirm": "Confirm new password",
  /** Specific mismatch feedback discloses only submitted values, not account state. */
  "forcedPassword.mismatch": "The two new passwords did not match. Please type them again.",

  /** The emailed single-use link lands here; the person has no password yet, only the link. */
  "claim.title": "Set up your sign-in",
  "claim.intro":
    "You opened your emailed sign-in link. It can be used once and lasts 72 hours. Set your password, then enrol a second factor.",
  /** One screen, four states: the link says which act sent it, and the copy follows that. */
  "claim.resetTitle": "Set a new password",
  "claim.resetIntro":
    "Your password was reset. Choose a new one, then enrol a second factor. This link can be used once and lasts 72 hours.",
  "claim.factorTitle": "Set up your second factor again",
  "claim.factorIntro":
    "Your second factor was reset. Confirm the password you already have, then set up a new authenticator app. This link can be used once and lasts 72 hours.",
  "claim.reactivatedTitle": "Set up your sign-in again",
  "claim.reactivatedIntro":
    "Your account has been reactivated. Set a new password, then enrol a second factor. This link can be used once and lasts 72 hours.",
  "claim.new": "Password",
  "claim.current": "Your current password",
  "claim.confirm": "Confirm password",
  "claim.action": "Continue",
  /** The link is spent whether or not the password was right, so the remedy is a resend. */
  "claim.passwordIncorrect":
    "That was not this account's password, and the link has now been used. Ask a Site administrator to send you a new one.",
  "claim.mismatch": "The two passwords did not match. Please type them again.",
  "claim.weakPassword":
    "That password was refused. Choose a longer one you have not used elsewhere.",
  "claim.refusedTitle": "This link cannot be used",
  /** One answer for unknown, used and expired, so a link tells a stranger nothing. */
  "claim.linkRefused": "This link has expired or was used. Ask a Site administrator to resend it.",
  /** Shown whenever the screen has no token, so it never offers a form that cannot work. */
  "claim.useLinkAgain":
    "Open the sign-in link in your email again. If it no longer works, ask a Site administrator to send you a new one.",

  "enroll.title": "Set up your second factor",
  "enroll.intro":
    "Scan this code with your authenticator app, then enter the six-digit code it shows.",
  "enroll.manualLabel": "Setup key (use this if you cannot scan the code)",
  "enroll.codeLabel": "Six-digit code from your app",
  "enroll.copyKey": "Copy setup key",
  "enroll.keyCopied": "Setup key copied.",
  "enroll.keyCopyFailed": "Could not copy automatically. Select the key above and copy manually.",
  "enroll.replaceTitle": "Set up your new authenticator app",
  "enroll.replaceIntro":
    "Scan this code with the app you want to use from now on, then enter the six-digit code it shows along with your password. The app you use now keeps working until you do, so nothing is lost if you stop here.",
  "enroll.replacePasswordLabel": "Your password",
  "enroll.replacePasswordDescription":
    "Needed only to issue your new recovery codes. The code above is what replaces the app, so getting the password wrong costs you the new codes and nothing else: the ones you saved before keep working, and you can ask for a new set from My account.",

  "recovery.title": "Save your recovery codes",
  "recovery.intro":
    "Each code signs you in once if you lose your authenticator. This is the only time they are shown.",
  "recovery.listLabel": "Recovery codes",
  /** Both absent and denied clipboard access require the same manual-copy remedy; do not expose browser jargon. */
  "recovery.copy": "Copy codes",
  "recovery.copied": "Codes copied.",
  "recovery.copyFailed": "Could not copy automatically. Select the codes above and copy manually.",
  "recovery.confirm": "I have saved these codes",

  "challenge.title": "Second factor",
  "challenge.intro": "Enter the six-digit code from your authenticator app.",
  "challenge.codeLabel": "Six-digit code",
  "challenge.useRecovery": "Use a recovery code instead",

  "recoveryEntry.title": "Use a recovery code",
  "recoveryEntry.intro": "Enter one of the recovery codes you saved during setup.",
  "recoveryEntry.codeLabel": "Recovery code",
  "recoveryEntry.useApp": "Use your authenticator app instead",

  "settings.title": "My account",
  "settings.account": "Account",
  "settings.signedInAs": "Signed in as {email}.",
  "settings.lostFactor": "Lost your second factor? A Site administrator can reset your sign-in.",
  "settings.passwordTitle": "Change password",
  "settings.passwordIntro": "Changing your password signs out every other session on every device.",
  "settings.currentPassword": "Current password",
  "settings.newPassword": "New password",
  "settings.passwordChanged": "Your password was changed and other sessions were signed out.",
  /** Breach-corpus feedback may be specific because it says nothing about the account. */
  "settings.passwordCompromised":
    "That new password appears in public breach data, so it was not accepted. Choose a different password.",
  "settings.twoFactorTitle": "Second factor",
  "settings.twoFactorOn": "A second factor is set up for this account.",
  "settings.twoFactorOff": "No second factor is set up for this account.",
  "settings.recoveryCodesTitle": "Recovery codes",
  "settings.recoveryCodesIntro":
    "Your saved codes cannot be shown again. If you have lost them, generate a new set: the codes you have now will stop working.",
  "settings.recoveryCodesPassword": "Your password",
  /** The same, where the codes call was throttled rather than refused. */
  "settings.recoveryCodesAfterReplaceThrottled":
    "Your new authenticator app is in place. Too many requests came in just then, so no new " +
    "recovery codes were issued: the codes you saved before still work, and you can generate a " +
    "new set here in a moment.",
  /** After a replacement whose password was wrong: the factor did change, only the codes did not. */
  "settings.recoveryCodesAfterReplace":
    "Your new authenticator app is in place. Your password did not match, so no new recovery codes were issued: the codes you saved before still work, and you can generate a new set here.",
  "settings.recoveryCodesAction": "Generate new recovery codes",
  /** The rule is stated where a password is chosen, so a refusal is never the first the operator hears of it. */
  "settings.passwordRules":
    "Use at least {min} characters and a password you have not used elsewhere. Passwords found in public breach data are refused.",
  "settings.twoFactorReplaceIntro":
    "Replace this account's authenticator app, for a new phone or a new app. The app you use now keeps working until you enter a code from the new one, and you are then given a new set of recovery codes.",
  "settings.twoFactorReplaceAction": "Replace second factor",
  "settings.goToPassword": "Change your password",
  "settings.goToTwoFactor": "Manage your second factor",
  "settings.sessionsTitle": "Sessions",
  "settings.sessionsIntro": "Ends every other session of this account.",
  "settings.sessionsAction": "Sign out other sessions",
  "settings.sessionsSignedOut": "Every other session of this account was signed out.",

  /** Confirmations teach immutable versions and permanent IDs; refusal copy names the rule and remedy without blaming the author. */
  "questions.title": "Questions",
  "questions.new": "New question",

  "questions.filter.search": "Search",
  "questions.filter.searchHint": "Matches the identifier and the label text.",
  "questions.filter.status": "Status",
  "questions.filter.statusAll": "Any status",
  "questions.filter.type": "Type",
  "questions.filter.typeAll": "Any type",
  "questions.filter.clear": "Clear filters",

  "questions.table.label": "Question library",
  "questions.paging": "Question library pages",
  "questions.total.one": "1 question",
  "questions.total.other": "{count} questions",
  "questions.open": "Open question {questionId}",
  "questions.column.id": "Question ID",
  "questions.column.label": "Label",
  "questions.column.type": "Type",
  "questions.column.typeUnknown": "Unknown",
  "questions.column.version": "Latest",
  "questions.column.status": "Status",
  "questions.column.created": "Created",

  "questions.empty.title": "Nothing in the library yet",
  "questions.empty.body": "Create the first question, then publish it so a form can use it.",
  "questions.empty.filtered": "No question matches this search.",

  "questions.status.draft": "Draft",
  "questions.status.published": "Published",
  "questions.status.deprecated": "Deprecated",

  "questions.type.shortText": "Short answer",
  "questions.type.longText": "Longer answer",
  "questions.type.number": "Number",
  "questions.type.date": "Date",
  "questions.type.boolean": "Yes or no",
  "questions.type.singleChoice": "Choose one",
  "questions.type.multiChoice": "Choose several",

  "questions.create.title": "New question",
  "questions.create.slug": "Identifier",
  "questions.create.slugHint":
    "Lower-case words separated by hyphens, for example at-fault-accident.",
  "questions.create.id": "Question ID",
  "questions.create.idPending": "Enter an identifier to see the ID this question will carry.",
  "questions.create.idNote":
    "Generated from the identifier and permanent from the moment you create it. An ID is never reused for a different meaning, so a question with the wrong ID is replaced by a new one, never renamed (R6).",
  "questions.create.type": "Type",
  "questions.create.typeNote":
    "Locked once the question exists. A different type is a different answer shape, so changing it means creating a new question rather than editing this one (R6).",
  "questions.create.submit": "Create draft",
  "questions.create.submitting": "Creating the draft...",
  "questions.create.publish": "Create and publish",
  "questions.create.publishing": "Creating and publishing...",
  "questions.create.publishTitle": "Create and publish version 1?",
  "questions.create.publishBody":
    "Publishing freezes this version's content for good, so a form can use it straight away. To change anything afterwards you create version 2, which leaves every form already using version 1 untouched.",
  "questions.create.publishConfirm": "Create and publish",
  "questions.create.publishRefused":
    "The question was created as a draft but was not published. Publish version 1 from here when it is ready.",

  "questions.create.manualModel":
    "This editor does not save automatically. Leaving this page discards what you have written.",

  "questions.editor.label": "Label",
  "questions.editor.help": "Help text",
  "questions.editor.required": "An answer is required",
  "questions.editor.consent": "Must be agreed to",
  "questions.editor.consentNote":
    "The respondent sees one checkbox instead of Yes and No, and they cannot continue until they tick it. Put the respondent's own words in the Agreement, and any notice in the help text, which describes the group. Only agreement is recorded: a refusal is never stored, so use an ordinary yes-or-no question where you need to record a No.",
  "questions.editor.save": "Save draft",
  "questions.editor.saving": "Saving...",
  "questions.editor.manualModel":
    "This editor does not save automatically. Leaving this page discards unsaved changes.",
  "questions.editor.saved": "Draft saved.",
  "questions.editor.constraints": "Constraints",
  "questions.editor.frozen":
    "This version is frozen: its content can never change again. Create a new version to make an edit.",

  "questions.constraint.minLength": "Fewest characters",
  "questions.constraint.maxLength": "Most characters",
  "questions.constraint.pattern": "Pattern",
  "questions.constraint.patternHint":
    "A regular expression the answer must match. The engine accepts a safe subset and has the final say on save.",
  "questions.constraint.patternSample": "Sample answer to try",
  "questions.constraint.patternMatch": "The sample matches this pattern.",
  "questions.constraint.patternNoMatch": "The sample does not match this pattern.",
  "questions.constraint.patternUnreadable": "This is not a readable expression yet.",
  /** HTML pattern compilation has stricter syntax; offer equivalent normalized text before persistence. */
  "questions.constraint.patternVSuggestion":
    "A browser reads the pattern attribute more strictly than this and would ignore this expression. The same rule written as {suggestion} works everywhere.",
  "questions.constraint.patternVUnsafe":
    "A browser reads the pattern attribute more strictly than this and would ignore this expression. Answers are still checked by the engine, but the in-page hint is lost.",
  "questions.constraint.format": "Checked format",
  "questions.constraint.formatHint":
    "Fills the pattern and Most characters with tested values, and writes a matching message. All three stay editable afterwards.",
  "questions.constraint.formatPlaceholder": "Choose a format",
  "questions.constraint.formatExample": "Accepts values like {example}.",
  "questions.constraint.formatApply": "Use this format",
  "questions.constraint.formatApplied":
    "{label} applied to the pattern and Most characters. Its wording is on the validation messages panel.",
  "questions.format.email": "Email address",
  "questions.format.phone": "Phone number, any country",
  "questions.format.postcode-au": "Postcode, Australia",
  "questions.format.postcode-ca": "Postal code, Canada",
  "questions.format.postcode-gb": "Postcode, United Kingdom",
  "questions.format.postcode-nz": "Postcode, New Zealand",
  "questions.format.postcode-us": "ZIP Code, United States",

  "questions.constraint.min": "Smallest value",
  "questions.constraint.max": "Largest value",
  "questions.constraint.integer": "Whole numbers only",
  "questions.constraint.decimalPlaces": "Decimal places",
  "questions.constraint.decimalPlacesHint":
    "How many digits an answer may have after the decimal point, up to six. An alternative to Whole numbers only: setting one clears the other.",
  "questions.constraint.earliest": "Earliest date",
  "questions.constraint.latest": "Latest date",
  /** Each bound's controls repeat, so every name carries the end it belongs to or the two ends are indistinguishable. */
  "questions.constraint.boundControl": "{bound}: {control}",
  "questions.constraint.boundMode": "How it is set",
  "questions.constraint.boundModeNone": "No bound",
  "questions.constraint.boundModeFixed": "A fixed date",
  "questions.constraint.boundModeToday": "Today",
  "questions.constraint.boundModeOffset": "An interval from today",
  "questions.constraint.boundFixedDate": "The fixed date",
  "questions.constraint.boundAmount": "How many",
  "questions.constraint.boundUnit": "Unit",
  "questions.constraint.boundUnitDays": "Days",
  "questions.constraint.boundUnitMonths": "Months",
  "questions.constraint.boundUnitYears": "Years",
  "questions.constraint.boundDirection": "Before or after today",
  "questions.constraint.boundDirectionBefore": "Before today",
  "questions.constraint.boundDirectionAfter": "After today",
  "questions.constraint.boundResolves": "Today this means {value}.",
  "questions.constraint.boundHint":
    "A bound set from today moves with the day, so the saved question never needs republishing to stay current. The day is the installation's own, so every respondent is judged against the same one.",
  /** Engine refusals that land on a constraint field. One code reads differently per question type. */
  "questions.issue.dateMinAboveMax": "The earliest date must not be after the latest date.",
  "questions.issue.numberMinAboveMax": "The smallest value must not be above the largest value.",
  "questions.issue.dateOffsetZero":
    "An interval needs a number other than zero. For today itself, set this bound to Today.",
  "questions.issue.dateOffsetAboveCap":
    "That interval is further from today than a bound may reach.",
  "questions.issue.boundExceedsDecimalPlaces":
    "This value has more digits after the decimal point than Decimal places allows.",
  "questions.issue.decimalPlacesWithInteger":
    "Decimal places cannot be combined with Whole numbers only. Clear one of them.",
  "questions.issue.minLengthAboveMaxLength": "Fewest characters must not be above Most characters.",
  "questions.issue.minSelectedAboveMaxSelected":
    "Fewest selections must not be above Most selections.",
  "questions.issue.minSelectedAboveOptionCount":
    "Fewest selections must not be above the number of options that can be selected together.",
  "questions.issue.maxSelectedAboveOptionCount":
    "Most selections must not be above the number of options that can be selected together.",
  "questions.constraint.minSelected": "Fewest selections",
  "questions.constraint.maxSelected": "Most selections",

  /** Default constraint messages and boolean labels mirror respondent copy across the BFF boundary. Change both copies together or the placeholder promises wording respondents never see. */
  "questions.editor.messages": "Validation messages",
  "questions.message.note":
    "Optional. Leave a field blank and the respondent sees the default shown inside it. A field appears only for a constraint this question carries, so clearing the constraint clears its message too.",

  "questions.message.label.required": "Message when no answer is given",
  "questions.message.label.requiredTrue": "Message when the respondent has not agreed",
  "questions.message.label.minLength": "Message when the answer is too short",
  "questions.message.label.maxLength": "Message when the answer is too long",
  "questions.message.label.pattern": "Message when the answer does not match the pattern",
  "questions.message.label.min": "Message when the value is too small",
  "questions.message.label.max": "Message when the value is too large",
  "questions.message.label.integer": "Message when the answer is not a whole number",
  "questions.message.label.decimalPlaces": "Message when the answer has too many decimal places",
  "questions.message.label.minSelected": "Message when too few options are selected",
  "questions.message.label.maxSelected": "Message when too many options are selected",
  "questions.message.label.exclusive":
    "Message when the option that stands alone is picked with another",

  "questions.message.label.date.min": "Message when the date is too early",
  "questions.message.label.date.max": "Message when the date is too late",

  "questions.message.default.required": "This question needs an answer.",
  "questions.message.default.requiredTrue": "You must agree to continue.",
  "questions.message.default.minLength": "Answer must be at least {n} characters",
  "questions.message.default.minLength.one": "Answer must be at least {n} character",
  "questions.message.default.maxLength": "Answer must be at most {n} characters",
  "questions.message.default.maxLength.one": "Answer must be at most {n} character",
  "questions.message.default.pattern": "Answer does not match the required format",
  "questions.message.default.min": "Answer must be at least {bound}",
  "questions.message.default.max": "Answer must be at most {bound}",
  "questions.message.default.date.min": "Answer must be no earlier than {bound}",
  "questions.message.default.date.max": "Answer must be no later than {bound}",
  "questions.message.default.integer": "Answer must be a whole number",
  "questions.message.default.decimalPlaces": "Answer must have at most {n} decimal places",
  "questions.message.default.decimalPlaces.one": "Answer must have at most {n} decimal place",
  "questions.message.default.minSelected": "Select at least {n} options",
  "questions.message.default.minSelected.one": "Select at least {n} option",
  "questions.message.default.maxSelected": "Select at most {n} options",
  "questions.message.default.maxSelected.one": "Select at most {n} option",
  "questions.message.default.exclusive": "That option has to be selected on its own",
  "questions.message.default.exclusiveNamed": '"{label}" has to be selected on its own',

  "questions.editor.booleanLabels": "Yes and no labels",
  "questions.editor.consentLabel": "Agreement",
  "questions.consentLabel.note":
    'Required. This is the wording beside the checkbox, so write it as the respondent\'s own words: "I agree to the terms of service". The question label names the group around it and is not the agreement.',
  "questions.consentLabel.yes": "Wording beside the checkbox",
  "questions.booleanLabel.note":
    "Optional. Leave a field blank and the respondent sees the default shown inside it. Each label falls back on its own, so renaming one leaves the other alone. The answer is still recorded as Yes or No, so no rule, export or report changes meaning.",
  "questions.booleanLabel.yes": "Label for the affirmative choice",
  "questions.booleanLabel.no": "Label for the negative choice",
  "questions.booleanLabel.defaultYes": "Yes",
  "questions.booleanLabel.defaultNo": "No",

  /** Rail labels must reuse their panel names; digests are catalog phrases so translations can reorder bounds. */
  "questions.panel.content": "Content",
  "questions.panel.contentRequired": "Required",
  "questions.panel.contentConsent": "Must be agreed to",
  "questions.panel.contentOptional": "Optional",
  "questions.panel.optionsDigestOne": "{count} option",
  "questions.panel.optionsDigest": "{count} options",
  "questions.panel.messagesDigestOne": "{count} message",
  "questions.panel.messagesDigest": "{count} messages",
  "questions.panel.constraintsNone": "None set",
  "questions.panel.consentLabelNone": "Not written yet",
  "questions.panel.constraintMin": "min {value}",
  "questions.panel.constraintMax": "max {value}",

  "questions.panel.constraintFrom": "from {value}",
  "questions.panel.constraintTo": "to {value}",
  "questions.panel.constraintBoundToday": "today",
  "questions.panel.constraintBoundBefore": "{interval} before today",
  "questions.panel.constraintBoundAfter": "{interval} after today",
  "questions.panel.constraintUnitDays.one": "1 day",
  "questions.panel.constraintUnitDays.other": "{count} days",
  "questions.panel.constraintUnitMonths.one": "1 month",
  "questions.panel.constraintUnitMonths.other": "{count} months",
  "questions.panel.constraintUnitYears.one": "1 year",
  "questions.panel.constraintUnitYears.other": "{count} years",
  "questions.panel.constraintPattern": "pattern",
  "questions.panel.constraintInteger": "whole numbers",
  "questions.panel.constraintDecimalPlacesOne": "{count} decimal place",
  "questions.panel.constraintDecimalPlaces": "{count} decimal places",

  "questions.panel.previewDigest": "As a respondent sees it",

  "questions.options.legend": "Options",
  "questions.options.note":
    "An option ID is generated once, when the option is first named, and never changes again. Relabelling and reordering leave it alone, which is what keeps a rule matching the same answer years later (R6). Paste a list into a label, one option per line, to add several at once.",
  "questions.options.headLabel": "Label",
  "questions.options.headId": "ID",
  "questions.options.idPending": "Pending",
  "questions.options.idPendingTitle":
    "This row has no ID yet. One is generated from the label, once the row is named.",

  "questions.options.label": "Option {position} label",
  "questions.options.rowFallback": "option {position}",
  "questions.options.reorder": "Reorder {row}",
  "questions.options.rowActions": "{row} row actions",
  "questions.options.insertAbove": "Insert option above {row}",
  "questions.options.insertBelow": "Insert option below {row}",
  /** Name the row in the non-drag reorder alternative so repeated controls remain distinguishable. */
  "questions.options.moveUp": "Move {row} up",
  "questions.options.moveDown": "Move {row} down",
  "questions.options.remove": "Remove option {row}",
  "questions.options.add": "Add option",
  "questions.options.moved": "{row} moved to position {position} of {total}.",
  "questions.options.pasted.one": "1 option added from the pasted list.",
  "questions.options.pasted.other": "{count} options added from the pasted list.",
  "questions.options.errorFor": "Option {position}: {message}",

  "questions.options.headStandsAlone": "Stands alone",
  "questions.options.standsAlone": "{row} stands alone",
  "questions.options.standsAloneNote":
    "One option may stand alone, such as None of these: picking it clears the others, and the selection counts leave it out. Marking an option moves it last.",
  "questions.options.standsAloneMoved": "{row} stands alone, and moved to the last position.",
  "questions.options.standsAloneCleared": "{row} no longer stands alone.",

  "questions.preview.title": "Preview",
  "questions.preview.note":
    "Rendered by the same engine that serves a respondent, so this is exactly what they will see. Nothing typed here is saved.",
  "questions.preview.unavailable": "This version could not be rendered. {message}",
  /** Preview compiles stored content and cannot show unsaved edits. */
  "questions.preview.stale":
    "This preview is the version that was last saved. Save the draft to see your latest changes here.",

  /** Palette names are product identity; preserve them while permitting transliteration. Mode names are ordinary translated prose. */
  "preview.island.theme": "Preview palette",
  "preview.island.theme.slate": "Slate",
  "preview.island.theme.harbor": "Harbor",
  "preview.island.theme.sand": "Sand",
  "preview.island.theme.plum": "Plum",
  "preview.island.mode": "Preview mode",
  "preview.island.mode.light": "Light",
  "preview.island.mode.dark": "Dark",
  "preview.island.mode.hc": "High contrast",
  // The respondent's own control chrome inside a preview, kept word for word with the portal.
  "preview.respondent.selectPlaceholder": "Select an option",
  "preview.respondent.selectClear": "Clear answer",
  "preview.respondent.selectClearNamed": "Clear answer: {label}",
  "preview.respondent.removeConfirm": "Remove {label} and its answers?",
  "preview.respondent.removeConfirmAction": "Remove",
  "preview.respondent.removeCancel": "Cancel",
  "preview.respondent.decimalComma": "Use a full stop for the decimal point",

  "questions.detail.versions": "Versions",
  "questions.detail.version": "Version {version}",
  "questions.detail.publishedAt": "Published {date}",
  "questions.detail.unpublished": "Never published",
  "questions.detail.slug": "Identifier",
  "questions.detail.type": "Type",
  "questions.detail.created": "Created",

  "questions.detail.deprecatedNote":
    "This version is deprecated: no form can start using it. Forms that already use it keep working exactly as they are, and no answer already collected changes.",

  "questions.rail.digestOne": "{count} version, v{version} published",
  "questions.rail.digest": "{count} versions, v{version} published",
  "questions.rail.digestNoneOne": "{count} version, none published",
  "questions.rail.digestNone": "{count} versions, none published",

  "questions.rail.panels": "Editor panels",
  "questions.rail.question": "Question",
  "questions.rail.issuesOne": "1 issue",
  "questions.rail.issues": "{count} issues",

  "questions.action.publish": "Publish version {version}",
  "questions.action.newVersion": "New version",
  "questions.action.deprecate": "Deprecate version {version}",
  "questions.action.cancel": "Cancel",
  "questions.confirm.publishTitle": "Publish version {version}?",
  "questions.confirm.publishBody":
    "Publishing freezes this version's content for good, so a form can use it. To change anything afterwards you create version {next}, which leaves every form already using this one untouched.",
  "questions.confirm.publishConfirm": "Publish",
  "questions.confirm.newVersionTitle": "Create version {next}?",
  "questions.confirm.newVersionBody":
    "Version {next} starts as a draft copied from version {version}. A version never changes, so forms using this one are unaffected until someone moves a form to the new one.",
  "questions.confirm.newVersionConfirm": "Create draft",
  "questions.confirm.deprecateTitle": "Deprecate version {version}?",
  "questions.confirm.deprecateBody":
    "Deprecating stops any form starting to use this version. Forms already using it keep working exactly as they are, no collected answer changes, and nothing is deleted: a question is retired, never removed (R6).",
  "questions.confirm.deprecateConfirm": "Deprecate",

  "questions.error.invalidId": "That is not a valid question ID.",
  "questions.error.invalidDefinition":
    "The engine rejected this draft. The details are on the fields below.",
  "questions.error.idMismatch": "This draft names a different question than the one being edited.",
  "questions.error.idReused":
    "That ID has been used before. IDs are never reused for a different meaning, so choose a different identifier (R6).",
  "questions.error.slugTaken": "Another question already uses that identifier.",
  "questions.error.notFound": "That question does not exist.",
  "questions.error.versionNotFound": "That version does not exist.",
  "questions.error.versionImmutable":
    "Published and deprecated versions are frozen. Create a new version to change the content.",
  "questions.error.invalidVersionState": "That action does not apply to this version's status.",
  "questions.error.unauthorized": "Your session is no longer valid. Sign in again.",
  "questions.error.rateLimited": "Too many requests just now. Try again shortly.",
  "questions.error.internal": "Something went wrong on the server. Try again.",
  "questions.error.unknown": "The request failed ({code}).",
  "questions.error.listFailed": "The library could not be loaded. {message}",

  /** Copy must teach manual frozen pins, forward-only targets, set equality versus containment, and deployment-dependent challenges; none may imply protection or upgrades the API does not provide. */
  "forms.title": "Forms",
  "forms.mode.label": "How to edit this form",
  "forms.mode.hand": "Editor",
  "forms.mode.builder": "Assistant",
  "forms.new": "New form",

  "builder.newForm": "New form",
  "builder.heading": "Assistant: {name}",
  "builder.publish": "Publish",
  "builder.notYetCreated": "Open preview and Publish open once the form is created.",
  "builder.panes": "Builder panes",
  "builder.pane.assistant": "Assistant",
  "builder.pane.preview": "Preview",
  "builder.pane.width": "Pane width",
  "builder.assistant.subject": "Editing {name}",
  "builder.assistant.subjectNew": "Creating a new form",
  "builder.assistant.empty":
    "Say what this form should ask. The assistant edits the draft, and a card asks you to confirm anything it cannot undo.",
  "builder.assistant.emptyNoDraft":
    "No draft is open. Ask about version {version} or to publish it. A change you ask for starts a new draft from version {version}.",
  "builder.preview.empty": "The draft's preview appears here.",
  "builder.preview.newForm": "There is nothing to preview until the form is created.",
  "builder.edit.op.question": "Changed a question",
  "builder.edit.op.questionAdded": "Added a question to its step",
  "builder.edit.op.step": "Changed a step",
  "builder.edit.op.rule": "Changed a rule",
  "builder.edit.op.copy": "Changed the wording",
  "builder.edit.op.appearance": "Changed how it looks",
  "builder.edit.state.applying": "Applying",
  "builder.edit.state.applied": "Applied",
  "builder.edit.state.failed": "Not applied",
  "builder.edit.state.notRun": "Not run",
  "builder.edit.state.undoing": "Undoing",
  "builder.edit.state.undone": "Undone",
  "builder.edit.undo": "Undo",
  "builder.edit.undoName": "{edit}, edit {number}",
  "builder.edit.undoFailed": "This edit could not be undone: {message}",
  "builder.edit.failed": "This edit was not applied: {message}",
  "builder.edit.notRun": "An earlier edit was not applied, so this one was not tried.",
  "builder.edit.listLabel": "Edits the assistant applied",
  "builder.edit.announce.applied": "The assistant's edits are in the draft.",
  "builder.edit.announce.failed": "An edit was not applied.",
  "builder.edit.announce.undone": "The edit is undone.",
  "builder.held.badge": "Proposed",
  "builder.held.listLabel": "Proposed questions",
  "builder.held.card.place.one":
    "Add 1 question to the question library and place it in step {step}",
  "builder.held.card.place.other":
    "Add {count} questions to the question library and place them in step {step}",
  "builder.held.card.placeSteps.one":
    "Add 1 question to the question library and place it on its step",
  "builder.held.card.placeSteps.other":
    "Add {count} questions to the question library and place them on their steps",
  "builder.held.card.note":
    "Nothing is saved until you confirm. The preview shows each one marked Proposed.",
  "builder.held.row.step": "Goes in step {step}",
  "builder.held.row.repin": "Replaces the version the form uses",
  "builder.held.kind.create": "New question",
  "builder.held.kind.saveDraft": "Changed question",
  "builder.held.kind.newVersion": "New version",
  "builder.held.kind.optional": "Made optional",
  "builder.held.kind.required": "Made required",
  "builder.held.kind.wording": "Changed wording",
  "builder.held.stepGone": "Its step is gone",
  "builder.held.discard": "Discard",
  "builder.held.discardName": "Discard {label}",
  "builder.held.bar.stepGone":
    "A proposed question's step is no longer in the draft. Discard it to save the rest.",
  "builder.held.refused":
    "These proposed questions can no longer be saved. Discard them and ask the assistant again.",
  "builder.held.save.one": "Save 1 question to the library",
  "builder.held.save.other": "Save {count} questions to the library",
  "builder.held.preparing": "Preparing the card",
  "builder.held.discardAll": "Discard all",
  "builder.held.keep": "Keep in this tab",
  "builder.held.cancel": "Cancel",
  "builder.held.cardTitle.one": "Save 1 question to the question library",
  "builder.held.cardTitle.other": "Save {count} questions to the question library",
  "builder.held.notPlaced.one":
    "1 question is in the question library but was not placed on the form. Ask the assistant to place it.",
  "builder.held.notPlaced.other":
    "{count} questions are in the question library but were not placed on the form. Ask the assistant to place them.",
  "builder.held.publish.title": "Save the proposed questions first?",
  "builder.held.publish.body":
    "Proposed questions are not in the question library, so the publish screen does not include them. Save them first, or discard them and publish the draft as it is.",
  "builder.held.leave.title": "Leave with proposed questions?",
  "builder.held.leave.body":
    "Proposed questions are kept in this browser tab only, until you close the tab or sign out. Save them to the question library, keep them here for when you come back in this tab, or discard them.",
  "builder.held.announce.held": "Proposed questions are in the preview.",
  "builder.held.announce.discarded": "The proposed question is discarded.",
  "builder.held.announce.discardedAll": "The proposed questions are discarded.",
  "builder.held.previewFailed": "The proposed questions could not be previewed: {message}",
  "builder.held.onStep": "Proposed on this step: {labels}",
  "builder.outline.note":
    "This form does not exist yet. Nothing is created until you confirm the card.",
  "builder.outline.untitled": "Untitled form",
  "builder.outline.noSteps": "The proposed form has no steps yet.",
  "builder.outline.step": "Step {number}: {title}",
  "builder.outline.stepUntitled": "Step {number}",
  "builder.outline.stepEmpty": "No questions on this step.",
  "builder.outline.group": "Repeating group: {label}",
  "builder.outline.groupUnnamed": "Repeating group",
  "builder.outline.fromLibrary": "Already in the question library",
  "builder.preview.controls": "Preview controls",
  "builder.preview.device": "Device",
  "builder.preview.device.named": "Device: {name}",
  "builder.preview.device.responsive": "Responsive",
  "builder.preview.device.preset": "{name}, {width} × {height}",
  "builder.preview.device.iphone-se": "iPhone SE",
  "builder.preview.device.iphone-16": "iPhone 16",
  "builder.preview.device.iphone-16-pro-max": "iPhone 16 Pro Max",
  "builder.preview.device.pixel-9": "Pixel 9",
  "builder.preview.device.pixel-9-pro": "Pixel 9 Pro",
  "builder.preview.device.pixel-10": "Pixel 10",
  "builder.preview.device.galaxy-a55": "Samsung Galaxy A55",
  "builder.preview.device.ipad-mini": "iPad Mini",
  "builder.preview.device.ipad-pro-13": "iPad Pro 13",
  "builder.preview.device.surface-pro-10": "Surface Pro 10",
  "builder.preview.device.narrow-window": "Narrow window",
  "builder.preview.device.small-window": "Small window",
  "builder.preview.device.laptop": "Laptop",
  "builder.preview.device.laptop-large": "Large laptop",
  "builder.preview.device.desktop": "Desktop",
  "builder.preview.device.desktop-large": "Large desktop",
  "builder.preview.size": "{width} × {height}",
  "builder.preview.rotate": "Rotate device",
  "builder.preview.rotate.short": "Rotate",
  "builder.preview.zoom": "Zoom",
  "builder.preview.zoom.named": "Zoom: {level}",
  "builder.preview.zoom.fit": "Fit, {percent}%",
  "builder.preview.zoom.percent": "{percent}%",
  "builder.preview.polarity": "Polarity",
  "builder.preview.light": "Light",
  "builder.preview.dark": "Dark",
  "builder.preview.highContrast": "High contrast",
  "builder.preview.inspect": "Inspect: select a question in the preview",
  "builder.preview.inspect.short": "Inspect",
  "builder.preview.inspectHint":
    "Inspect is on: choose a question in the preview, or press Enter inside one, to select it.",
  "builder.preview.stepOf": "Step {index} of {total}",
  "builder.preview.reset": "Reset answers",
  "builder.preview.loading": "Loading the preview...",
  "builder.preview.unavailable": "The preview is unavailable until these are fixed:",
  "builder.preview.noSteps": "Add a step to preview this form.",
  "builder.preview.failed": "The preview did not load. {message}",
  "builder.preview.emptyStep": "No question on this step is shown for the answers given.",
  "builder.preview.frame": "Respondent view",
  "builder.preview.validation.title": "Please fix the following before continuing",
  "builder.preview.validation.titleSubmit": "Please fix the following before submitting",
  "builder.preview.validation.missingRequired": "This question needs an answer.",
  "builder.preview.validation.missingRequiredNamed": "{label} needs an answer.",
  "builder.preview.validation.consentRequired": "You must agree to continue.",
  "builder.preview.validation.positional": "Question {position}: {message}",
  "builder.preview.validation.namedCustom": "{label}: {message}",
  "builder.preview.validation.inInstance": "{instance}: {message}",
  "builder.preview.validation.invalid": "That answer is not valid.",
  "builder.preview.notStored": "This is a preview: nothing was submitted and no answer is stored.",
  "builder.preview.portal.step": "Step {current} of {total}",
  "builder.preview.portal.stepNamed": "Step {current} of {total}: {label}",
  "builder.preview.portal.rail": "Steps",
  "builder.preview.portal.done": "Done",
  "builder.preview.portal.notNeeded": "Not needed",
  "builder.preview.portal.toggle": "All steps",
  "builder.preview.portal.back": "Back",
  "builder.preview.portal.continue": "Continue",
  "builder.preview.portal.submit": "Submit",
  "builder.selection.heading": "Selected in preview",
  "builder.selection.clear": "Clear the selection",
  "builder.selection.announce": "Selected {label}.",
  "builder.noDraft.banner": "No open draft. Showing version {version}.",
  "builder.noDraft.starting": "Starting a new draft from version {version}.",
  "builder.noDraft.started": "Started a new draft from version {version}.",
  "builder.newDraft.heading": "This form has no open draft",
  "builder.newDraft.body":
    "The assistant edits an open draft only. Start a new draft from the newest version to continue.",
  "builder.newDraft.start": "Start a new draft",
  "builder.newDraft.starting": "Starting the draft...",
  "builder.newDraft.failed": "The draft was not started. {message}",

  "forms.table.label": "Form library",
  "forms.paging": "Form library pages",
  "forms.total.one": "1 form",
  "forms.total.other": "{count} forms",
  /** Built from the painted name so speech input can activate the text the operator sees. */
  "forms.open": "Open form {name}",
  /** Name the row's own form: a column of triggers is otherwise a column of identical names. */
  "forms.rowActions": "Actions for form {name}",
  "forms.menu.agentBuilder": "Edit with the agent builder",
  "forms.column.form": "Form",
  "forms.column.locale": "Locale",
  "forms.column.status": "Availability",
  "forms.column.draft": "Draft",
  "forms.column.version": "Newest version",
  "forms.column.actions": "Row actions",
  "forms.status.open": "Open",
  "forms.status.closed": "Closed",
  "forms.status.unreleased": "Not live",
  /** Open or Closed with the version it applies to. */
  "forms.status.withLiveVersion": "{status}, v{version} live",
  "forms.draft.present": "Unpublished draft",
  "forms.draft.none": "No draft",
  "forms.version.none": "Never published",
  "forms.version.value": "v{version}",
  "list.separator": " · ",
  "forms.version.valueAt": "v{version} on {date}",

  "forms.filter.search": "Search",
  "forms.filter.searchHint": "Matches the identifier and the form title.",
  "forms.filter.status": "Availability",
  "forms.filter.statusAll": "Any",
  "forms.filter.sort": "Sort by",
  "forms.filter.sort.slug-asc": "Identifier (A to Z)",
  "forms.filter.sort.slug-desc": "Identifier (Z to A)",
  "forms.filter.sort.published-desc": "Newest published",
  "forms.filter.sort.published-asc": "Oldest published",
  "forms.filter.clear": "Clear filters",
  /** Keep counted phrases in catalog plural forms; do not append an English s in code. */

  "forms.empty.title": "No forms yet",
  "forms.empty.body":
    "Create the first form, then pin published questions into its steps. A question has to be published before a form can pin it.",
  "forms.empty.filtered": "No form matches this search.",
  "forms.empty.noAccess": "No forms you can see in {workspace}",
  "forms.empty.noAccessBody": "A Workspace administrator adds you to a group.",
  "forms.empty.suspended": "Your access in {workspace} is suspended",
  "forms.empty.suspendedBody":
    "It grants nothing until a Workspace administrator re-confirms it. My access says which groups.",
  "forms.empty.myAccess": "My access",
  "forms.unavailable.create": "Creating a form needs Edit forms in {workspace}. {group} gives it.",
  "forms.unavailable.readOnlyTag": "Read only",
  "forms.unavailable.readOnly": "You have View forms. Edit forms comes from {group}.",
  "forms.unavailable.readOnlyIn": "Read only: you have View forms in {workspace}.",
  "forms.unavailable.thisWorkspace": "this workspace",
  /** The starter group that carries a role in a new workspace (docs/WORKSPACE_ACCESS.md section 4). */
  "forms.unavailable.group.authors": "Authors",
  "forms.unavailable.group.publishers": "Publishers",
  "forms.unavailable.group.responseViewers": "Response viewers",
  "forms.unavailable.group.responseErasers": "Response erasers",

  "forms.create.title": "New form",
  "forms.create.blank": "Start blank",
  "forms.create.assistant": "Build with the assistant",
  "forms.create.assistantOpen": "Open the agent builder",
  "forms.create.assistantHint":
    "Describe the form and the assistant drafts it. Nothing is created until you confirm the first step.",
  "forms.create.slug": "Identifier",
  "forms.create.slugHint": "Lower-case words separated by hyphens, for example vehicle-insurance.",
  "forms.create.id": "Form ID",
  "forms.create.idPending": "Enter an identifier to see the ID this form will carry.",
  "forms.create.idNote":
    "Generated from the identifier and permanent from the moment you create it. An ID is never reused for a different meaning, so a form with the wrong ID is replaced by a new one, never renamed (R6).",
  "forms.create.formTitle": "Title",
  "forms.create.locale": "Default locale",
  "forms.create.localeHint": "The locale every step and question must have text for.",
  "forms.create.submit": "Create form",
  "forms.create.submitting": "Creating the form...",

  "forms.builder.status": "Availability",
  "forms.builder.draftSource.open": "Editing the saved draft.",
  "forms.builder.draftSource.seeded":
    "Started from the newest version. Nothing is stored until the first save.",
  "forms.builder.draftSource.none": "Nothing has been drafted or published for this form yet.",
  "forms.builder.formTitle": "Form title",
  "forms.builder.concurrent":
    "Autosave replaces the stored draft outright: if another author has this form open, whichever of you saves last wins and the other's change is gone. There is no locking at launch, so coordinate before editing the same form.",
  "forms.save.flash": "Saved",
  "forms.builder.concurrentDismiss": "Got it",
  "forms.builder.saveFailed": "This draft could not be saved. {message}",
  "forms.builder.assistantChangeRefused":
    "The assistant's change could not be applied, so none of it is saved and this draft has stopped saving. Undo it to get your own draft back, or keep it as your own edit.",
  "forms.builder.assistantChangeUndo": "Undo the assistant change",
  "forms.builder.assistantChangeKeep": "Keep it as my edit",
  "forms.builder.closed":
    "This form is closed to new responses. Editing the draft is still allowed; publishing is what makes a change live.",

  "forms.save.model": "This draft saves automatically as you edit.",
  "forms.save.modelLabel": "How does this screen save?",
  "forms.save.idle": "Not saved yet",
  "forms.save.saving": "Saving...",
  "forms.save.saved": "Last saved {time}",
  "forms.save.failed": "The last save failed.",
  "forms.save.pausedNoSteps":
    "Autosave is paused: a form needs at least one step before it can be stored.",
  "forms.save.pausedEmptyStep":
    "Autosave is paused: every step needs at least one question before the draft can be stored.",
  /** An empty new group is temporarily unparseable, not merely inconsistent. */
  "forms.save.pausedEmptyGroup":
    "Autosave is paused: every repeating group needs at least one question before the draft can be stored.",
  "forms.save.pausedNoTarget":
    "Autosave is paused: every rule needs at least one question or step to show before the draft can be stored.",

  "forms.validation.title": "Validation",
  "forms.validation.none": "No issues. Everything here would pass a publish.",
  "forms.validation.countOne": "1 issue would block a publish.",
  "forms.validation.count": "{count} issues would block a publish.",
  "forms.validation.checking": "Checking the draft...",
  /** A failed check must not fall through to an all-clear. */
  "forms.validation.unchecked":
    "The draft could not be checked, so this is not a current count of what would block a publish.",
  /** Unchecked is distinct from failed and from an empty successful verdict. */
  "forms.validation.notChecked":
    "Not checked yet. The check runs on your first change, and again when you publish.",

  "forms.steps.add": "Add step",
  "forms.steps.newTitle": "New step title",
  "forms.steps.addDone": "Add",
  "forms.steps.select": "{position} {title}",
  "forms.steps.menu": "Actions for step {title}",
  "forms.steps.rename": "Rename",
  "forms.steps.renameLabel": "Title for step {title}",
  "forms.steps.renameDone": "Done",
  "forms.steps.moveUp": "Move up",
  "forms.steps.moveDown": "Move down",
  "forms.steps.remove": "Remove",
  "forms.steps.issuesOne": "1 issue",
  "forms.steps.issues": "{count} issues",
  "forms.steps.untitled": "Untitled step",
  "forms.steps.confirmRemoveTitle": "Remove step {title}?",
  "forms.steps.confirmRemoveBody":
    "The step and its pins go with it. Rules that named the step are left exactly as they are, so a rule pointing at it will be reported as a dangling reference rather than being rewritten for you.",
  "forms.steps.confirmRemove": "Remove step",

  "forms.step.heading": "Step: {title}",
  "forms.step.pins": "Questions in this step",
  "forms.step.empty": "No questions pinned yet.",
  "forms.step.addQuestion": "Add question from library",
  "forms.step.pinNote":
    "A pin names one frozen version. Publishing a newer version of a question changes nothing here until someone moves this pin by hand (R7).",
  /** Accessible names must contain the painted version label for speech input and identify the pin among repeated controls. */
  "forms.step.movePin": "{versionLabel}, move pin for {questionId}",
  "forms.step.movePinTo": "Move to v{version}",
  "forms.step.movePinNone": "No other version",
  "forms.step.movePinUnknown": "Other versions are not known: the question library did not load",
  "forms.step.removePin": "Remove {questionId}",
  "forms.step.pinUp": "Move {questionId} up",
  "forms.step.pinDown": "Move {questionId} down",
  "forms.step.pinDeprecated": "Deprecated version",
  "forms.step.pinDraft": "Unpublished version",
  "forms.step.pinMissing": "Version not found",
  "forms.step.pinVersion": "v{version}",
  "forms.step.rowActions": "Row actions for {questionId}",
  "forms.step.insertAbove": "Insert a question above {questionId}",
  "forms.step.insertBelow": "Insert a question below {questionId}",
  "forms.step.pinMoved": "{questionId} moved to position {position} of {total}",
  "forms.step.pinRemoved": "{questionId} removed from this step",
  "forms.step.column.reorder": "Row actions",
  "forms.step.column.question": "Question",
  "forms.step.column.type": "Type",
  "forms.step.column.version": "Version",
  "forms.step.column.issues": "Issues",
  "forms.step.noIssues": "None",
  /** No verdict is distinct from a successful empty verdict. */
  "forms.step.issuesUnchecked": "Not checked",
  "forms.step.labelMissing": "No label in the library",
  "forms.step.labelUnknown": "Label not known",

  /** One repeating-group primitive has three layouts; wording must not imply separate data models. */
  "forms.group.add": "Add repeating group",
  "forms.group.newName": "New group name",
  "forms.group.addDone": "Add",
  "forms.group.select": "Open repeating group {label}",
  "forms.group.menu": "Actions for repeating group {label}",
  "forms.group.remove": "Remove",
  "forms.group.moveUp": "Move up",
  "forms.group.moveDown": "Move down",
  "forms.group.confirmRemoveTitle": "Remove repeating group {label}?",
  "forms.group.confirmRemoveBody":
    "The group and the questions pinned inside it go with it. Rules that read the group are left exactly as they are, so a rule pointing at it will be reported as a dangling reference rather than being rewritten for you.",
  "forms.group.confirmRemove": "Remove group",
  "forms.group.heading": "Repeating group: {label}",
  "forms.group.note":
    "The questions in a group are answered once per instance. The questions themselves do not change: the same library question can be repeated in this form and asked once in another.",
  "forms.group.name": "Group name",
  "forms.group.nameHint":
    "What this set of questions is, in the plural: Passengers, Income sources.",
  "forms.group.idLabel": "Group ID",
  "forms.group.members": "Questions in this group",
  "forms.group.membersEmpty": "No questions in this group yet.",
  "forms.group.membersEmptyBody":
    "A group has to hold at least one question. Pin one from the library and it will appear here.",
  "forms.group.addQuestion": "Add question from library",
  "forms.group.memberCountOne": "1 question",
  "forms.group.memberCount": "{count} questions",

  "forms.group.countLegend": "How many instances",
  "forms.group.count.fixed": "Always the same number",
  "forms.group.count.fixedHint":
    "Every respondent answers this group exactly this many times. The number is its own limit, so there is no maximum to set.",
  "forms.group.count.fromAnswer": "From an earlier answer",
  "forms.group.count.fromAnswerHint":
    "A number question earlier in the form decides how many instances appear. It has to come before this group and must not itself be inside a group.",
  "forms.group.count.open": "The respondent adds and removes",
  "forms.group.count.openHint":
    "The respondent presses Add to create an instance and Remove to drop one.",
  "forms.group.fixedCount": "Number of instances",
  "forms.group.countQuestion": "Count question",
  "forms.group.countQuestionNone":
    "No number question is pinned before this group yet. Pin one earlier in the form and it will be offered here.",
  "forms.group.min": "Minimum instances",
  "forms.group.max": "Maximum instances",
  /** A bounded group maximum is security-relevant: no installation-wide ceiling bounds respondent-created instances. */
  "forms.group.maxRequired":
    "Required. This is the only limit on how many instances a respondent can create.",
  "forms.group.maxMissing": "Set a maximum. Until you do, this form cannot be published.",
  "forms.group.instanceLabel": "Heading for each instance",
  "forms.group.instanceLabelHint":
    "Use {n} where the instance's position should go: Passenger {n}. A heading with no {n} is allowed, which suits a group of one.",
  "forms.group.instanceLabelPreview": "A respondent reads",
  "forms.group.instanceLabelPreviewEmpty": "Nothing yet: type a heading above.",

  "forms.group.presentationLegend": "How the instances are laid out",
  "forms.group.presentation.stacked": "All instances on one page",
  "forms.group.presentation.stackedHint":
    "Each instance is a card, one after another, with Add and Remove beside them.",
  "forms.group.presentation.perInstanceStep": "One page per instance",
  "forms.group.presentation.perInstanceStepHint":
    "The step repeats: the respondent answers one instance, continues, and answers the next. The step's other questions repeat on every instance page, and only the first group in a step set this way gets a page per instance.",
  "forms.group.paginationTaken":
    "{group} comes earlier in this step and already gets a page per instance. Only the first such group in a step does, so this one does not.",
  "forms.group.countRequired": "Enter a number.",
  "forms.group.countWhole": "Enter a whole number, such as 3.",
  "forms.group.countAtLeast": "Enter {floor} or more.",
  "forms.group.presentation.table": "A table",
  "forms.group.presentation.tableHint":
    "Instances become rows and the group's questions become columns. Only some question types can be a column.",
  "forms.group.issues": "Issues with this group",

  "forms.group.boundary": "Repeating group: {label}",
  "forms.group.boundaryEnd": "End of repeating group {label}",
  "forms.group.boundarySummary": "{members}, {count}",
  "forms.group.open": "Open group settings",
  "forms.group.countSummary.fixed": "always {count}",
  "forms.group.countSummary.fromAnswer": "from {questionId}, {min} to {max}",
  "forms.group.countSummary.open": "respondent adds, {min} to {max}",
  /** Name an unset required maximum instead of showing a range that looks accidentally truncated. */
  "forms.group.countSummary.fromAnswerNoMax": "from {questionId}, no maximum set",
  "forms.group.countSummary.openNoMax": "respondent adds, no maximum set",
  "forms.group.railGroups": "Repeating groups",
  "forms.group.untitled": "Untitled group",

  "forms.picker.title": "Add questions to {title}",
  "forms.picker.search": "Search",
  "forms.picker.tableLabel": "Question versions",
  "forms.picker.hint":
    "Each version chosen here becomes a pin frozen at that version. Nothing upgrades it afterwards, and every pin stays changeable in the step's grid.",
  "forms.picker.column.choose": "Choose",
  /** Checkbox and removal names must identify the exact question version among repeated rows. */
  "forms.picker.addNamed": "Add {questionId} version {version}",
  "forms.picker.removeNamed": "Remove {questionId} version {version} from the chosen list",
  "forms.picker.column.questionId": "Question ID",
  "forms.picker.column.label": "Label",
  "forms.picker.column.type": "Type",
  "forms.picker.column.version": "Version",
  "forms.picker.column.state": "State",
  /** A shared-library question is pinnable into any workspace's form but editable only where it lives. */
  "forms.picker.shared": "Shared",
  "forms.picker.statePinnable": "Pinnable",
  "forms.picker.stateDeprecated": "Deprecated",
  "forms.picker.statePinned": "Already in this form",
  "forms.picker.stateChosen": "Chosen to add",
  /** Explain the selected sibling version because the hidden checkbox no longer explains itself. */
  "forms.picker.stateOtherVersionChosen": "Version {version} of this question is chosen",

  "forms.picker.chosenHeading": "Chosen ({count})",
  "forms.picker.chosenEmpty": "Nothing chosen yet. Check a version to add it.",
  /** Choose a plural form with substitution; zero has its own disabled-action message. */
  "forms.picker.commitNone": "Add questions to step",
  "forms.picker.commit.one": "Add 1 question to step",
  "forms.picker.commit.other": "Add {count} questions to step",
  "forms.picker.empty": "No published question version matches this search.",
  "forms.picker.loadFailed":
    "The question library could not be loaded, so there is nothing to choose from. Close this dialog and reload the page to try again.",
  "forms.picker.cancel": "Cancel",
  /** Table columns are group members; their type comes from the pinned question and is never edited here. */
  "forms.columns.title": "Columns",
  "forms.columns.tableLabel": "Table columns",
  "forms.columns.column.ordinal": "#",
  "forms.columns.column.label": "Column",
  "forms.columns.column.question": "Question",
  "forms.columns.column.type": "Type",
  "forms.columns.add": "Add column",
  "forms.columns.empty": "No columns yet. Add a question to this group and it becomes a column.",

  "forms.columns.typeNote":
    "A table column holds one of {types}. Longer answer and Choose several do not fit a cell, and they are worse again on the phone, where the table becomes one card per row. Lay this group out as All instances on one page or One page per instance instead: both allow every question type.",
  /** Keep unsupported existing members visible so authors can repair the publish refusal. */
  "forms.columns.refused": "Not allowed as a column",
  "forms.columns.refusedHint":
    "This question's type cannot be a table column, so this form cannot be published while it is one. Remove it from the group, or lay the group out as All instances on one page or One page per instance.",

  "forms.rules.title": "Rules",
  "forms.rules.add": "Add rule",
  "forms.rules.empty": "No rules yet. A rule shows questions or steps when its condition matches.",

  "forms.rules.lensNote":
    "Lists rules whose conditions read, or whose targets include, questions in this form.",
  "forms.rules.lensCountOne": "1 rule",
  "forms.rules.lensCount": "{count} rules",

  "forms.rules.editAll": "Edit rules",
  "forms.rules.needPin": "Pin a question first: a condition has to read one.",
  "forms.rules.column.rule": "Rule",
  "forms.rules.column.issues": "Issues",
  "forms.rules.edit": "Edit",
  "forms.rules.remove": "Remove",
  "forms.rules.editRow": "Edit rule: {rule}",
  "forms.rules.removeRow": "Remove rule: {rule}",
  "forms.rules.confirmRemoveTitle": "Remove this rule? {rule}",
  "forms.rules.confirmRemoveBody":
    "The draft stops applying it. A version that is already published keeps its own rules.",
  "forms.rules.confirmRemove": "Remove rule",
  "forms.rules.emptyTitle": "No rules yet",
  "forms.rules.emptyBody": "A rule shows questions or steps when its condition matches.",

  "forms.rules.editTitle": "Edit rule {ruleId}",

  "forms.rules.phases": "Rule editing phases",

  "forms.rules.phaseWhen": "1. When",
  "forms.rules.phaseThen": "2. Then show",
  "forms.rules.phaseTest": "3. Test",
  /** Accessible phase-navigation names must contain the visible Back or Next word and state the destination. */
  "forms.rules.phaseBack": "Back",
  "forms.rules.phaseNext": "Next",
  "forms.rules.phaseBackTo": "Back to {phase}",
  "forms.rules.phaseNextTo": "Next, {phase}",
  "forms.rules.save": "Save",
  "forms.rules.cancel": "Cancel",
  "forms.rule.heading": "Rule {ruleId}",
  "forms.rule.when": "When",
  "forms.rule.show": "Show",
  /** Name each combobox by its field so repeated condition controls remain distinguishable. */
  "forms.combobox.toggle": "Show all options for {label}",
  "forms.combobox.noMatch": "No match.",
  "forms.rule.op": "Operator",
  "forms.rule.question": "Question",
  "forms.rule.value": "Value",
  "forms.rule.branchAdd": "Add branch",
  "forms.rule.branchRemove": "Remove branch {position}",
  "forms.rule.branchHeading": "Branch {position}",
  "forms.rule.depthReached": "Nesting is capped at {max} levels, which this condition has reached.",
  "forms.rule.targetsEligible": "Comes after this condition",
  "forms.rule.targetsIneligible": "Comes before this condition",
  "forms.rule.targetsNone":
    "Nothing in this form comes after the questions this condition reads, so the rule has nowhere to point yet.",
  "forms.rule.targetStep": "Step {stepId}",

  "forms.rule.targetsFilter": "Filter targets",
  "forms.rule.targetsFilterHint": "Matches a question id, a step id, or a step's name.",
  "forms.rule.targetsShowing": "Showing {shown} of {total} targets.",
  "forms.rule.targetsNoMatch": "No target matches that filter.",
  /** Never narrow the selected-target summary with the search filter or selected choices become invisible. */
  "forms.rule.targetsSelected": "Selected: {targets}",
  "forms.rule.targetsSelectedNone": "Nothing selected yet. This rule would show nothing.",

  "forms.rule.targetsHelpLabel": "Why these cannot be shown",
  "forms.rule.targetsHelpDetail":
    "A rule can only show something the respondent has not reached yet, so it cannot point at anything at or before the last question its condition reads. Those targets are listed here rather than hidden, and cannot be selected. A whole step appears here when any one of its questions does, because showing a step shows every question in it. A rule that points backwards cannot be published.",
  "forms.rule.backwardWarning":
    "{targets} comes before a question this condition reads. A rule can only show something the respondent has not reached yet, so this rule cannot be published until that target is cleared.",
  "forms.rule.issues": "Issues with this rule",

  /** Scope is derived, not authored; show the instance scope because condition syntax alone does not reveal it. */
  "forms.rule.scopePerInstance": "evaluated per {noun}",
  "forms.rule.scopeNote":
    "This rule shows something inside {group}, so it is evaluated once for each {noun}. A question it reads from the same group reads that {noun}'s own answer.",

  "forms.rule.scopeSpanning":
    "This rule shows things in more than one scope, which it cannot do: one rule is evaluated in one scope. Split it into two rules, one per scope - the condition is the same in both.",

  "forms.rule.group": "Group",
  "forms.rule.instanceCompare": "Comparison",
  /** Distinguish the condition comparison from the group count field so speech input can address each one. */
  "forms.rule.instanceValue": "Instance count",
  "forms.rule.compare.equals": "is exactly",
  "forms.rule.compare.gt": "is more than",
  "forms.rule.compare.gte": "is at least",
  "forms.rule.compare.lt": "is fewer than",
  "forms.rule.compare.lte": "is at most",

  "forms.rule.groupBranch": "For one instance of {group}",
  /** State the non-vacuous empty-group reading where the operator is chosen. */
  "forms.rule.everyInstanceReading":
    "With no instances at all this is false, not true. Negating it therefore matches a response with no instances, which is worth checking if you are writing a warning.",

  "forms.op.answered": "has been answered",
  "forms.op.equals": "equals (the whole answer)",
  "forms.op.notEquals": "does not equal (the whole answer)",
  "forms.op.in": "is one of",
  "forms.op.contains": "includes the option",
  "forms.op.containsAny": "includes any of",
  "forms.op.gt": "is greater than",
  "forms.op.gte": "is at least",
  "forms.op.lt": "is less than",
  "forms.op.lte": "is at most",
  "forms.op.and": "all of",
  "forms.op.or": "any of",
  "forms.op.not": "not",

  "forms.op.anyInstance": "at least one instance of a group matches",
  "forms.op.everyInstance": "every instance of a group matches",
  "forms.op.instanceCount": "how many instances a group has",

  "forms.op.needsGroup": "Add a repeating group to a step before a rule can read one.",

  /** Keep whole sentence frames and placeholders in the catalog so clause order remains translatable. */
  "forms.sentence.frame": "When {condition}, show {targets}",

  "forms.sentence.frameNoTargets": "When {condition}, show nothing",

  "forms.sentence.group": "({condition})",
  "forms.sentence.not": "not ({condition})",
  "forms.sentence.listComma": "{left}, {right}",
  "forms.sentence.listAnd": "{left} and {right}",
  "forms.sentence.listOr": "{left} or {right}",
  /** Malformed empty branches must render an explicit admission rather than disappear into an apparently complete sentence. */
  "forms.sentence.noBranches": "a group with no branches",

  "forms.sentence.emptyValue": "an empty value",

  "forms.sentence.stepTarget": "the step {name}",
  "forms.sentence.op.answered": "{question} is answered",
  "forms.sentence.op.equals": "{question} is exactly {value}",
  "forms.sentence.op.notEquals": "{question} is not exactly {value}",
  "forms.sentence.op.in": "{question} is one of {value}",
  "forms.sentence.op.contains": "{question} includes {value}",
  "forms.sentence.op.containsAny": "{question} includes any of {value}",
  "forms.sentence.op.gt": "{question} is greater than {value}",
  "forms.sentence.op.gte": "{question} is at least {value}",
  "forms.sentence.op.lt": "{question} is less than {value}",
  "forms.sentence.op.lte": "{question} is at most {value}",
  /** Use the authored singular instance template for quantification; group labels name plural sets. */
  "forms.sentence.op.anyInstance": "at least one {noun} where {condition}",
  /** everyInstance is false over an empty group; the sentence must state that non-classical reading. */
  "forms.sentence.op.everyInstance":
    "every {noun} where {condition}, and there is at least one {noun}",
  /** Negating everyInstance is true over an empty group, so warning copy must expose that consequence. */
  "forms.sentence.op.notEveryInstance":
    "not every {noun} is one where {condition}, which includes there being no {noun} at all",

  "forms.sentence.count.equals": "the number of {group} is exactly {value}",
  "forms.sentence.count.gt": "the number of {group} is more than {value}",
  "forms.sentence.count.gte": "the number of {group} is at least {value}",
  "forms.sentence.count.lt": "the number of {group} is fewer than {value}",
  "forms.sentence.count.lte": "the number of {group} is at most {value}",
  /** Unknown operators must render an admission, never an internal token dressed as prose. */
  "forms.sentence.op.unknown": "a condition this build cannot describe ({op})",

  "forms.operand.true": "Yes",
  "forms.operand.false": "No",
  "forms.operand.item": "Value {position}",
  "forms.operand.add": "Add value",
  "forms.operand.remove": "Remove value {position}",
  "forms.operand.noOptions": "The pinned version of this question declares no options.",
  "forms.operand.unsupported": "This operator does not apply to this question's type.",

  "forms.json.label": "Condition JSON for rule {ruleId}",
  "forms.json.parseError":
    "Not valid JSON yet, so the condition above is unchanged. The pickers still hold the last version that parsed.",
  "forms.json.shapeError": "Valid JSON, but not a condition this editor can render.",

  "forms.bench.title": "Rule test bench",
  "forms.bench.rule": "Rule",
  "forms.bench.noRules": "Add a rule to try it here.",
  "forms.bench.note":
    "A read-only preview. Answers typed here are evaluated against the draft on your screen and are never saved, never logged, and never seen by a respondent.",
  "forms.bench.answers": "Hypothetical answers",
  /** The bench must vary group rosters as well as answers and make the zero-instance case discoverable. */
  "forms.bench.instances": "Hypothetical instances",
  "forms.bench.instancesNote":
    "Set how many instances each repeating group has. Zero is worth trying: a rule that reads a whole group behaves differently when the group is empty.",
  "forms.bench.instanceCount": "Instances of {group}",
  "forms.bench.instanceSuffix": " (instance {position})",
  "forms.bench.instanceMatch": "Instance {position}: matches",
  "forms.bench.instanceNoMatch": "Instance {position}: does not match",
  "forms.bench.noInstances":
    "This rule is evaluated once per instance, and there are no instances, so it matches nothing.",
  "forms.bench.run": "Run preview",
  "forms.bench.noReferences": "This condition reads no question yet.",
  "forms.bench.unpinned":
    "{questionId} is not pinned in this form, so there is no version to answer it against and it counts as unanswered.",
  "forms.bench.match": "Matches. The rule's targets would be shown.",
  "forms.bench.noMatch": "Does not match. The rule's targets would stay hidden.",
  "forms.bench.unavailable": "Could not be evaluated, which is not the same as not matching.",
  "forms.bench.reason.unparseableDraft":
    "The draft is not a form the engine can compile yet, so no rule in it can be evaluated.",
  "forms.bench.reason.ruleNotFound": "That rule is not in the draft that was sent.",
  "forms.bench.reason.noTarget": "This rule shows nothing, so there is no outcome to preview.",
  "forms.bench.reason.unresolvedAnswers":
    "One of the questions this condition reads has no answer the engine could resolve.",
  "forms.bench.failed": "The preview could not be run. {message}",

  "forms.bench.digest.noRules": "No rules to try",
  "forms.bench.digest": "{rule}, reads {questions}",
  "forms.bench.digest.questionOne": "1 question",
  "forms.bench.digest.questionOther": "{count} questions",

  "forms.settings.title": "Form settings",
  "forms.settings.note": "Abuse controls for this form. They apply the next time it is published.",
  "forms.settings.challengeRequired": "Require a challenge before answering",
  "forms.settings.challengeHint":
    "Starting a session has to pass this deployment's challenge check first.",
  /** Describe deployment behavior without exposing provider flags. */
  "forms.settings.challengeUnenforceable":
    "This deployment cannot check a challenge, so requiring one here enforces nothing until an operator configures a challenge provider.",
  "forms.settings.minSubmitDefault": "Use the deployment's minimum time",
  "forms.settings.minSubmit": "Minimum time before a submit is accepted (milliseconds)",
  "forms.settings.minSubmitHint":
    "A submit that arrives faster than this is refused. It exists to make an instant automated post fail, so keep it well under the time a person needs.",

  "forms.settings.failed": "The settings could not be saved. {message}",

  "forms.settings.digest": "{challenge}, {minSubmit}",
  "forms.settings.digest.challengeOn": "Challenge required",
  "forms.settings.digest.challengeOff": "No challenge",
  "forms.settings.digest.minSubmitDefault": "deployment minimum time",
  "forms.settings.digest.minSubmitValue": "minimum time {ms} ms",

  "forms.action.cancel": "Cancel",

  "forms.issue.danglingQuestion":
    "This names a question the form does not pin. Pin it, or change the reference.",
  "forms.issue.danglingOption":
    "This names an option the pinned version of that question does not declare. Moving a pin can do this: option IDs belong to a version.",
  "forms.issue.danglingStep": "This names a step the form does not have.",
  "forms.issue.unpublishedPin":
    "A form can only pin a version that is published. Publish that version, or pin one that already is.",
  "forms.issue.localeIncomplete": "This has no text for the form's default locale.",

  "forms.issue.backwardTarget":
    "A rule can only show something that comes after every question its condition reads, so a target earlier in the form could never fire.",
  "forms.issue.cycle":
    "These rules depend on each other in a loop, so no order of evaluation resolves them.",
  "forms.issue.depthExceeded": "This condition is nested deeper than the engine evaluates.",
  "forms.issue.typeMismatch":
    "This operator does not apply to the type of the question it reads. On a Choose several question, equals compares the whole answer and contains tests membership (ADR-21).",
  "forms.issue.duplicateQuestion":
    "A question can appear in a form once. Remove one of the two pins.",
  "forms.issue.duplicateStep": "Two steps share an ID, so a rule targeting it would be ambiguous.",
  "forms.issue.deprecatedPin":
    "This pin points at a deprecated version. It keeps working exactly as it is, and a new pin cannot be made to it.",
  /** Existing pins keep working; only new pins are subject to the workspace rule. */
  "forms.issue.foreignWorkspacePin":
    "This pin points at a question another workspace owns. Pins that were already published keep working; a new one needs a question in this form's own workspace or in the shared library.",
  "forms.issue.onStep": "On {step}",
  "forms.issue.invalidDefinition": "The engine could not read part of this draft.",
  "forms.issue.unknown": "The engine reported an issue this screen has no wording for ({code}).",

  "forms.issue.blankText":
    "This text is only whitespace, so it would reach a respondent as no text at all. Type something, or remove the entry.",

  "forms.issue.duplicateGroup":
    "Two repeating groups share an ID, so a rule reading one of them would be ambiguous.",
  "forms.issue.danglingGroup":
    "This rule reads a repeating group the form does not have, so it would publish and never fire. Point it at a group this form declares, or remove the condition.",
  /** A bounded group maximum is required because it is the only declared respondent instance ceiling. */
  "forms.issue.repeatMaxMissing":
    "This group needs a maximum. Its count is not fixed, so the maximum is the only limit on how many instances a respondent can add.",
  "forms.issue.repeatMinAboveMax":
    "This group's minimum is above its maximum, which no instance count can satisfy.",
  "forms.issue.repeatNesting": "A repeating group cannot sit inside another repeating group.",
  "forms.issue.repeatCountBackward":
    "The question this group takes its count from has to come before the whole group, because rules are evaluated in one forward pass. Move the count question earlier, or move the group later.",
  "forms.issue.repeatCountNotANumber":
    "A group can only take its instance count from a number question.",
  "forms.issue.repeatCountInsideGroup":
    "The question this group takes its count from sits inside a repeating group, so it is answered once per instance and has no single value. Move the count question out of every group.",
  "forms.issue.instanceLabelPlaceholder":
    "The instance heading carries a placeholder nothing fills in, so a respondent would read the braces. The only placeholder is {n}, the instance's position in the list.",
  "forms.issue.repeatOperatorNesting":
    "One group read sits inside another, which costs the product of the two groups' maxima however small the rule looks. Put the two reads side by side under all of / any of instead of inside one another.",
  "forms.issue.readsGroupWithoutOperator":
    'This condition reads a question inside a repeating group, which has one answer per instance rather than one value. Wrap the condition in "at least one instance" or "every instance" over that group, or point the rule at a target inside the same group.',
  /** Split scope-spanning rules into separate rules with the same condition; each retains its meaning. */
  "forms.issue.targetsSpanScopes":
    "This rule shows things in more than one scope ({scopes}). One rule is evaluated in one scope, so split it into two: copy the condition into a second rule, and give each rule the targets from one scope. Neither rule's meaning changes.",
  "forms.issue.targetsSpanScopesBare":
    "This rule shows things in more than one scope. One rule is evaluated in one scope, so split it into two: copy the condition into a second rule, and give each rule the targets from one scope. Neither rule's meaning changes.",

  "forms.issue.scopeForm": "outside every repeating group",
  /** The evaluation budget limits cross-group work, not either group maximum; copy must not prescribe shrinking unrelated groups. */
  "forms.issue.budgetExceeded":
    "This rule is shown once per {targetGroup} (up to {targetMax}) and reads all of {readGroup} (up to {readMax}) each time, which is {product} combinations every time anything is answered - above the engine's limit of {budget}. This is about this one rule's cost, not about either group's size: neither maximum is too large, and both groups publish fine without a rule that reads across them. Narrow the rule, or show it somewhere outside {targetGroup}.",
  "forms.issue.tableColumnType":
    "A table column cannot be this question's type. Lay the group out as All instances on one page or One page per instance, or use a question of an allowed type.",
  "forms.issue.consentLabelMissing":
    "This question must be agreed to and has no wording beside its checkbox. Write the question's Agreement.",
  "forms.issue.consentColumn":
    "A question that must be agreed to cannot be a table column: a cell has no room for the notice or the agreement. Lay the group out as All instances on one page or One page per instance.",

  /** Warnings do not block publication; keep that distinction from refusal issues. */
  "forms.warning.heading": "Worth a look",
  "forms.warning.countOne": "1 thing would publish but may not behave as written.",
  "forms.warning.count": "{count} things would publish but may not behave as written.",
  "forms.warning.multiChoiceSameStep":
    "A Choose several answer is only counted once the respondent leaves the group, so a question revealed on the same step appears after they move on rather than as they tick. A target on a later step reveals when they continue.",
  "forms.warning.patternClassSet":
    "This pattern uses a character class the browser and the engine read differently, so it can accept different answers in each. Rewrite the class if the two characters were meant literally.",
  "forms.warning.dateBoundsNotComparable":
    "This question's earliest and latest dates cannot be compared until the day they are judged on is known, so whether one sits above the other was not checked here. Set both to fixed dates, or to intervals in the same unit, if you want that checked before publishing.",
  "forms.warning.consentConditionNeverMatches":
    "This rule fires when a question that must be agreed to is answered No, which can never happen: such a question stores agreement or nothing at all. Read it as not answered yet instead.",

  "forms.error.invalidId": "That is not a valid form ID.",
  "forms.error.invalidLocale": "That is not a locale the engine recognises.",
  "forms.error.idTaken":
    "A form already uses that ID. IDs are never reused for a different meaning, so choose a different identifier (R6).",
  "forms.error.notFound": "That form does not exist.",
  "forms.error.idMismatch": "This draft names a different form than the one being edited.",
  "forms.error.invalidDefinition":
    "The engine could not read this draft. The details are in the validation panel.",
  "forms.error.ruleNotFound": "That rule is not in the draft that was sent.",
  "forms.error.invalidSettings": "Those settings were not accepted.",
  "forms.error.unauthorized": "Your session is no longer valid. Sign in again.",
  "forms.error.rateLimited": "Too many requests just now. Try again shortly.",
  "forms.error.internal": "Something went wrong on the server. Try again.",
  /** A refused accept stores nothing; name the offending question so a multi-question card can be repaired. */
  "forms.error.proposedQuestionRefused":
    "Nothing was saved. The question \u201c{question}\u201d that the assistant proposed was refused: {reason}",
  "forms.error.proposedQuestionIdReused":
    "Nothing was saved. The question ID \u201c{question}\u201d has been used before, and an ID is never reused for a different meaning (R6). Ask the assistant for a different ID.",
  "forms.error.proposedQuestionSlugTaken":
    "Nothing was saved. The library identifier for the proposed question \u201c{question}\u201d is already in use. Rename the existing question, or ask the assistant for a different ID.",
  "forms.error.unknownEnvironment":
    "This deployment serves no such environment. Pick one from the environment switcher.",
  "forms.error.unknown": "The request failed ({code}).",
  "forms.error.proposedRefused":
    "A proposed question no longer fits the question library, so the preview shows the saved draft. Ask the assistant to propose it again.",
  "forms.error.heldRefused":
    "The proposed questions no longer fit the question library or the draft, so nothing was saved. Ask the assistant to propose them again.",

  "forms.error.sourceNotServing":
    "This version is no longer live in the environment named as where it came from. Review again and publish from where it is live now.",
  "forms.error.alreadyLive": "This version is already live there. Nothing changed.",
  "forms.error.approverIsAuthor":
    "You froze this version, so another person with Publish forms in production publishes it.",
  "forms.error.approverUnknownAuthor":
    "Who froze this version was not recorded, so Second approval cannot be checked against it. Publish the draft again and use that version.",
  "forms.error.unknownCreate": "The form could not be created. Try again.",
  "forms.error.listFailed": "The form library could not be loaded. {message}",
  "forms.error.libraryFailed": "The question library could not be loaded. {message}",

  /** Lifecycle controls affect new sessions, never already-pinned sessions. Secure-link URLs are revealed only once because the API does not store bearer tokens. */
  "forms.tab.builder": "Form details",

  "forms.tab.rules": "Rules",
  "forms.tab.preview": "Preview",
  "forms.tab.versions": "Versions",
  "forms.tab.links": "Links",

  "forms.tab.publish": "Publish",
  "forms.tab.move": "Move form",

  "forms.move.intro":
    "Moving a form hands it to another workspace with its versions and its responses. The destination's access groups then decide who reads them.",
  "forms.move.destination": "Destination workspace",
  "forms.move.destinationHelp": "Only workspaces where you hold Edit forms are listed.",
  "forms.move.preview": "Show who gains access",
  "forms.move.choose": "Choose a destination workspace to see who gains and who loses access.",
  "forms.move.nowhere":
    "There is no other workspace you hold Edit forms in, so there is nowhere to move this form.",
  "forms.move.summary":
    "This form moves from {source} to {destination} with its versions and its responses. {destination}'s access groups will apply.",
  "forms.move.appearance":
    "The form keeps the appearance it has now, on its draft and on every version. If {destination} has set an appearance lock, later changes to that appearance are refused there.",
  "forms.move.gainsOne": "Gains access: 1 person",
  "forms.move.gains": "Gains access: {count} people",
  "forms.move.losesOne": "Loses access: 1 person",
  "forms.move.loses": "Loses access: {count} people",
  "forms.move.more": "and {count} more",
  "forms.move.showAll": "Show all",
  "forms.move.showAllGains": "Show all {count} people who gain access",
  "forms.move.showAllLosses": "Show all {count} people who lose access",
  "forms.move.person": "{person}: {acts}",
  "forms.move.noChange": "Nobody gains or loses access.",
  "forms.move.actIn": "{act} in {environments}",
  "forms.move.heldByRole":
    "You are not a Workspace administrator of {source}, so this move waits for one.",
  "forms.move.heldBySetting":
    "Second approval is on in {source}, so every move waits for someone other than the person moving it.",
  "forms.move.approvers": "a Workspace administrator of {source} or a Site administrator",
  "forms.move.confirm": "Move to {destination}",
  "forms.move.request": "Request move",
  "forms.move.moved": "This form moved to {destination}. Recorded in both workspaces' audit.",
  "forms.move.held":
    "Waiting for an approver. The request expires in 7 days; the approver acts from the workspace's Requests row.",
  "forms.move.failed": "The form was not moved. {message}",
  "forms.move.error.sameWorkspace":
    "This form is already in that workspace, so there is nothing to move.",
  "forms.move.error.leftSource":
    "The form had already moved out of the workspace this move was asked from, so nothing was applied. It can be moved again from where it is now.",
  "forms.move.error.moverLostEditForms":
    "The person who asked no longer holds Edit forms in both workspaces, so nothing was applied and the request has ended.",
  "forms.move.error.destinationArchived":
    "The destination workspace was archived after this was requested, so nothing was applied and the request has ended.",
  // The per-form Operations screen, named for what it carries rather than for the acts on
  // it: what the selected environment serves, and whether it is taking responses.
  "forms.tab.availability": "Availability",
  "forms.tab.erase": "Erase",

  /** Pluralize each count separately; a single sentence cannot choose the correct form for three independent numbers. */
  "forms.publish.freezes": "Freezes {steps}, {pins}, {rules}.",
  "forms.publish.changes.heading": "Every change since the last publish",
  "forms.publish.changes.none": "The draft matches the last publish.",
  "forms.publish.changes.added": "Added",
  "forms.publish.changes.changed": "Changed",
  "forms.publish.changes.removed": "Removed",
  "forms.publish.changes.kind.title": "Form title",
  "forms.publish.changes.kind.step": "Step",
  "forms.publish.changes.kind.question": "Question",
  "forms.publish.changes.kind.rule": "Rule",
  "forms.publish.changes.mark": "Assistant",
  "forms.publish.changes.markNote":
    "The comparison covers every change, by anyone. Assistant marks the rows whose element the assistant changed.",
  "forms.publish.changes.assistant": "Other steps the assistant made",
  "forms.publish.changes.assistantNote":
    "No row above is marked for these steps: they changed nothing the comparison lists, such as the appearance, or were recorded before marks existed.",
  "forms.publish.changes.atRevision": "{kind}, draft revision {revision}",
  "forms.publish.changes.unread": "The changes since the last publish could not be read.",
  "forms.publish.changes.step.draft.question": "Changed a question",
  "forms.publish.changes.step.draft.step": "Changed a step",
  "forms.publish.changes.step.draft.rule": "Changed a rule",
  "forms.publish.changes.step.draft.copy": "Changed the wording",
  "forms.publish.changes.step.draft.appearance": "Changed the appearance",
  "forms.publish.changes.step.draft.undo": "Undid an edit",
  "forms.publish.changes.step.form.saveDraft": "Saved a whole draft from a card",
  "forms.publish.changes.step.apply-draft": "Applied a proposed draft",
  "forms.publish.changes.step.apply-draft.adopted": "Kept a proposed draft as an own edit",
  "forms.publish.changes.step.other": "Changed the draft",
  "forms.publish.freezes.steps.one": "1 step",
  "forms.publish.freezes.steps.other": "{count} steps",
  "forms.publish.freezes.pins.one": "1 pinned question",
  "forms.publish.freezes.pins.other": "{count} pinned questions",
  "forms.publish.freezes.rules.one": "1 rule",
  "forms.publish.freezes.rules.other": "{count} rules",
  "forms.publish.immutable":
    "A version is never edited. Your next change starts a fresh draft, seeded from this one.",
  "forms.publish.blocked": "This draft cannot be published yet.",
  "forms.publish.blockedCount": "{count} issues block publishing. Each one links to its cause.",

  "forms.publish.blockedAnnounce.one": "Publish blocked: 1 issue to fix, listed below.",
  "forms.publish.blockedAnnounce.other": "Publish blocked: {count} issues to fix, listed below.",

  /** Closing targets one environment; title, body and confirm control must not imply a global stop. */
  "forms.lifecycle.close": "Close to new responses in {environment}",
  "forms.lifecycle.reopen": "Reopen in {environment}",
  "forms.lifecycle.closeTitle": "Close {slug} to new responses in {environment}?",
  "forms.lifecycle.closeBody":
    "No one can start a new response to this form in {environment} after it closes. Every other environment is unaffected: a test run keeps going if one is under way. Responses already in progress here keep going too and finish on the version they started on; their answers are unaffected.",
  "forms.lifecycle.reopenTitle": "Reopen {slug} in {environment}?",
  "forms.lifecycle.reopenBody":
    "New responses can start in {environment} again, on the version live there.",
  "forms.lifecycle.confirmClose": "Close it in {environment}",
  "forms.lifecycle.confirmReopen": "Reopen it in {environment}",
  "forms.lifecycle.cancel": "Cancel",
  "forms.lifecycle.pending": "Working...",
  "forms.lifecycle.failed": "The availability did not change. {message}",
  "forms.lifecycle.closedNote":
    "This form is closed in {environment}. It is not accepting new responses there; responses already in progress finish normally, and other environments are unaffected.",
  "forms.lifecycle.notReleasedHere":
    "Nothing is live in this environment, so there is nothing to close or reopen there. Publish a version here first.",
  "forms.lifecycle.alreadyClosedHere":
    "This form is already closed in this environment. Nothing changed, and nothing was recorded.",
  "forms.lifecycle.alreadyOpenHere":
    "This form is already open in this environment. Nothing changed, and nothing was recorded.",

  "forms.releases.currentHeading": "Live now",
  "forms.releases.currentTable": "The version live in each environment",
  "forms.releases.column.environment": "Environment",
  "forms.releases.column.version": "Version",
  "forms.releases.column.releasedAt": "Published",
  "forms.releases.column.releasedBy": "Published by",
  "forms.releases.column.fromEnvironment": "Published from",
  "forms.releases.column.approvedBy": "Approved by",
  "forms.releases.column.actions": "Actions",
  "forms.releases.unread": "Could not be read",
  "forms.releases.historyUnread":
    "The publish history could not be read, so what is live where is not shown. Reload to try again.",
  "forms.releases.none": "None",
  "forms.releases.noSource": "Published directly",
  "forms.releases.noApproval": "No approval recorded",
  "forms.releases.historyHeading": "Publish history",
  "forms.releases.historyTable": "Every publish of this form",
  "forms.releases.emptyTitle": "Not live anywhere",
  "forms.releases.empty":
    "This form is not live anywhere yet. Publish it to an environment to put it in front of respondents.",
  "forms.releases.notPublished":
    "There is no frozen version yet. Publish the draft, and that version can then go to another environment.",

  "forms.releases.rollback": "Earlier version",
  "forms.releases.rollbackFrom": "Back from v{replaced}",
  "forms.releases.replaced": "Replaced v{replaced}",
  "forms.releases.first": "First here",
  "forms.releases.action": "Publish a version…",
  "forms.releases.dialogTitle": "Publish v{version} to {environment}?",
  "forms.releases.dialogBody":
    "Respondents starting in {environment} from now get this version. Sessions already under way stay on the version they pinned, and every earlier publish stays in the history.",
  "forms.releases.rollbackWarning":
    "This goes back: {environment} was on v{version} before and is on v{current} now.",
  /** Second approval compares two accounts, not job titles. */
  "forms.releases.twoPersonSelf":
    "You froze v{version}, so another person with Publish forms in {environment} publishes it.",
  "forms.releases.twoPersonSecond":
    "Second approval is on for {environment}. You did not freeze this version, so you can publish it, and you are recorded as the Approver.",
  "forms.releases.twoPersonUnknown":
    "Who froze v{version} was not recorded, so Second approval cannot be checked against it. Publish the draft again and use that version.",
  "forms.releases.version": "Version to publish",
  "forms.releases.fromEnvironment": "Published from (optional)",
  "forms.releases.fromNone": "Nowhere: publish it directly",
  "forms.releases.confirm": "Publish to {environment}",
  "forms.releases.cancel": "Cancel",
  "forms.releases.pending": "Publishing...",
  "forms.releases.released": "v{version} is now live in {environment}.",
  "forms.releases.failed": "Nothing was published. {message}",
  "forms.releases.rollbackDone": "v{version} is live in {environment} again.",

  /** Live in means serving now; historical destinations must not appear live. */
  "forms.versions.availableIn": "Live in",
  "forms.versions.availableNowhere": "Nowhere",
  "forms.versions.publishedBy": "Frozen by",
  "forms.versions.publisherUnknown": "Not recorded",
  "forms.versions.review": "Review",

  "forms.versions.reviewVersion": "Review version {version}",
  "forms.versions.summaryHeading": "What each environment is serving",
  "forms.versions.column.intake": "Availability",
  "forms.versions.publishEntry": "Publish…",

  "forms.publish.intro":
    "Choose what to publish and where it goes. Nothing is written until you confirm, and a " +
    "confirmation publishes to every destination or to none of them.",
  "forms.publish.step.source": "What to publish",
  "forms.publish.step.destinations": "Where it goes",
  "forms.publish.step.review": "Review and confirm",
  "forms.publish.step.announce": "Step: {step}",
  "forms.publish.source.draft": "The shared draft",
  "forms.publish.source.draftHint":
    "Freezes the draft as the next version and makes it live, in one act.",
  "forms.publish.source.version": "An existing version",
  "forms.publish.source.versionLabel": "Version to publish",
  "forms.publish.source.noDraft": "There is no saved draft to publish.",
  "forms.publish.source.noVersions": "No version of this form has been published yet.",
  "forms.publish.source.publishedBy": "Frozen by {publisher}.",
  "forms.publish.destinations.hint":
    "Only the environments you may publish this form to are listed.",
  "forms.publish.destinations.none": "You hold Publish forms for this form in no environment.",
  "forms.publish.destinations.serving": "Live: v{version}",
  "forms.publish.destinations.unreleased": "Nothing live here",
  "forms.publish.destinations.closedNote":
    "This form is closed here, and publishing leaves it closed.",
  "forms.publish.destinations.protected": "Production",
  "forms.publish.destinations.prodFloor":
    "Production accepts only a version already live in a non-production environment. This is fixed, not a setting.",
  "forms.publish.destinations.prodOnly":
    "Production is the only environment this deployment serves, so a draft is published straight to production.",
  "forms.publish.destinations.rollbackNote": "This moves {environment} back from v{current}.",
  "forms.publish.destinations.evidence":
    "Satisfied by v{version} having been live in {environment}.",
  "forms.publish.review.source":
    "Recorded as published from {environment}, where v{version} is live now.",
  "forms.publish.review.otherEnvironment":
    "You are working in {current}, and this publishes to {environments}.",
  "forms.publish.destinations.pickOne": "Choose at least one destination.",
  "forms.publish.workflow.default":
    "No publishing workflow is configured, so this deployment's default rules apply.",
  "forms.publish.workflow.configured": "Publishing workflow revision {revision}.",
  "forms.publish.blocked.priorRelease":
    "Not yet: this version has to be live in {environments} first.",
  "forms.publish.blocked.draftNotAllowedProd":
    "A draft is never published straight to {environment}. Publish it to a non-production environment first, then publish that version here.",
  "forms.publish.blocked.draftNotAllowed":
    "The publishing workflow does not let a draft go straight to {environment}. Publish it to another environment first, then publish that version here.",
  "forms.publish.blocked.draftNotAllowedOnly":
    "The publishing workflow does not let a draft go straight to {environment}, and this deployment serves no other environment. Ask a Site administrator to change the publishing workflow.",
  "forms.publish.blocked.alreadyReleased": "Already live here.",
  "forms.publish.blocked.approverIsAuthor":
    "You froze this version, so another person with Publish forms in {environment} publishes it.",
  /** Only where a draft publish to production is refused under second approval; on a production-only site it is held instead. */
  "forms.publish.blocked.draftSecondApproval":
    "Second approval is on for production, so a draft cannot be published there: publish an existing version instead.",
  "forms.publish.blocked.approverUnknownAuthor":
    "Who froze this version was not recorded, so Second approval cannot be checked against it.",
  "forms.publish.blocked.other": "Not eligible here: {code}.",
  "forms.publish.review.sourceDraft": "The shared draft becomes a new immutable version.",
  "forms.publish.review.sourceVersion": "v{version} goes live, and nothing is frozen.",
  "forms.publish.review.transition": "{environment}: v{current} becomes v{version}",
  "forms.publish.review.transitionFirst": "{environment}: nothing live becomes v{version}",
  "forms.publish.review.transitionDraft": "{environment}: v{current} becomes the new version",
  "forms.publish.review.transitionDraftFirst":
    "{environment}: nothing live becomes the new version",
  "forms.publish.review.secondPerson":
    "Second approval is on for {environment}: you are recorded as the Approver.",
  "forms.publish.wizardConfirm": "Publish to {environments}",
  "forms.publish.wizardPending": "Publishing...",
  "forms.publish.next": "Continue",
  "forms.publish.back": "Back",
  "forms.publish.wizardCancel": "Cancel",
  "forms.publish.refresh": "Read the review again",
  "forms.publish.reviewing": "Reading the review...",
  "forms.publish.reviewFailed":
    "The review could not be read, so nothing can be confirmed. Try again.",
  "forms.publish.stale":
    "Nothing was written: this form changed while you were reviewing. Read the review again " +
    "and confirm the new one.",
  "forms.publish.uncertain":
    "The confirmation was sent and no answer arrived, so it may or may not have committed. " +
    "Look the result up before trying anything else: retrying would never create a second " +
    "version, but the answer is already recorded if it committed.",
  "forms.publish.held": "Nothing is frozen until it is approved.",
  "forms.publish.held.waiting": "Waiting for an Approver",
  "forms.publish.held.expiresIn.one": "Expires in 1 day.",
  "forms.publish.held.expiresIn.other": "Expires in {count} days.",
  "forms.publish.held.expiresToday": "Expires today.",
  "forms.publish.held.requestHeading": "Publish draft to {environment}",
  "forms.publish.held.requestNote":
    "Another person with Publish forms in {environment} approves. Nothing is frozen until it is approved.",
  "forms.publish.held.request": "Request publish to {environment}",
  "forms.publish.held.requesting": "Requesting...",
  "forms.publish.requests.label": "Draft publish to {environment}",
  "forms.publish.requests.approver": "Approver",
  "forms.publish.requests.summary": "{subject}, requested {time}",
  "forms.publish.requests.subject": "{form}, {questions}, {changes}",
  "forms.publish.requests.subjectFirst": "{form}, {questions}",
  "forms.publish.requests.changes.one": "1 change since v{version}",
  "forms.publish.requests.changes.other": "{count} changes since v{version}",
  "forms.publish.requests.questions.one": "1 question",
  "forms.publish.requests.questions.other": "{count} questions",
  "forms.publish.requests.summaryUnread": "Requested {time}",
  "forms.publish.requests.own":
    "You asked for this, so another person with Publish forms in {environment} approves.",
  "forms.publish.requests.approve": "Approve and publish",
  "forms.publish.requests.reject": "Reject",
  "forms.publish.requests.approving": "Approving...",
  "forms.publish.requests.rejecting": "Rejecting...",
  "forms.publish.requests.changed":
    "This draft has changed since publishing was requested. Request publishing again.",
  "forms.publish.requests.expired": "This request expired and can no longer be approved.",
  "forms.publish.requests.requesterCannot":
    "Not applied: {person} no longer holds Edit forms and Publish forms for {environment} in {workspace}.",
  "forms.publish.requests.someone": "the person who asked",
  "forms.publish.requests.badDecision":
    "Nothing was published: that is not a decision this screen offers.",
  "forms.publish.requests.you": "you",
  "forms.publish.requests.leftWorkspace":
    "Not applied: the form is no longer in the workspace this publish was asked in.",
  "forms.publish.requests.decided":
    "That request has already been decided. Reload the screen to see where it stands.",
  "forms.publish.requests.failed": "Nothing was published. {message}",
  "forms.publish.requests.approved":
    "v{version} frozen by {requester}, approved by {approver}, live in {environment}.",
  "forms.publish.requests.approvedUnread": "Approved: frozen and live in {environment}.",
  "forms.publish.requests.rejected": "Rejected. Nothing was frozen or published.",
  "forms.publish.lookup": "Look the result up",
  "forms.publish.lookupNothing":
    "Nothing was committed under that confirmation. You can confirm again.",
  "forms.publish.result.heading": "Recorded",
  "forms.publish.result.version": "Version {version} is published.",
  "forms.publish.result.released": "Version {version} is live.",
  "forms.publish.result.replayed":
    "This is the recorded result of the confirmation you already sent, not a second one.",
  "forms.publish.result.releasedIn": "Live in {environment}",
  "forms.publish.result.rolledBackIn": "Live in {environment} again",
  "forms.publish.result.noRelease": "Live nowhere.",
  "forms.publish.result.unserved":
    "Secure links in {environment} do not open yet: the portal is not set to serve {environment}. An operator can add it to the environments the portal serves.",
  "forms.publish.result.operations": "Open {environment} operations",
  "forms.publish.result.versions": "Back to versions",
  "forms.publish.result.backToBuilder": "Back to the assistant",
  "forms.publish.result.backToForm": "Back to the form",
  "forms.publish.wizardFailed": "Nothing was published. {message}",
  "forms.publish.wizardBlockedCount.one":
    "1 issue blocks publishing. It is listed in the builder, linking to its cause.",
  "forms.publish.wizardBlockedCount.other":
    "{count} issues block publishing. They are listed in the builder, each one linking to " +
    "its cause.",
  "forms.publish.wizardBlockedLink": "Open the builder",
  "forms.publish.blockers.heading.one": "1 issue blocks publishing the draft",
  "forms.publish.blockers.heading.other": "{count} issues block publishing the draft",
  "forms.publish.blockers.questions.one":
    "The draft pins 1 question version that is not published. A form can only pin a version that is published.",
  "forms.publish.blockers.questions.other":
    "The draft pins {count} question versions that are not published. A form can only pin a version that is published.",
  "forms.publish.blockers.question": "{label}, v{version}",
  "forms.publish.blockers.publishQuestions.one": "Publish this question",
  "forms.publish.blockers.publishQuestions.other": "Publish these {count} questions",
  "forms.publish.blockers.publishing": "Publishing...",
  "forms.publish.blockers.confirmTitle.one": "Publish 1 question?",
  "forms.publish.blockers.confirmTitle.other": "Publish {count} questions?",
  "forms.publish.blockers.confirmBody":
    "Publishing freezes each version's content for good, so a form can use it. To change a question afterwards you create a new version of it.",
  "forms.publish.blockers.failed": "{published} published before one was refused. {message}",
  "forms.publish.blockers.builderLink": "Fix these in the builder",
  "forms.publish.blockers.next":
    "The draft can be published once nothing blocks it. An existing version can still be published now.",

  "forms.workflow.release": "Publish v{version} to {environment}",
  "forms.workflow.publishedForm": "Published form",
  "forms.workflow.sourceCandidate":
    "Recorded as published from {environment}, where v{version} is live now.",
  "forms.workflow.firstRelease": "v{version} will be the first version live in {environment}.",
  "forms.workflow.replacesVersion": "v{version} will replace v{current} in {environment}.",
  "forms.workflow.reviewLoading": "Loading the stored content of v{version}...",
  "forms.workflow.reviewFailed":
    "The version could not be loaded. Close this confirmation and try again.",
  "forms.workflow.alreadyReleased": "v{version} is already live in {environment}.",
  "forms.workflow.noPublishPermission":
    "Publishing a draft needs Edit forms and Publish forms in this workspace.",
  "forms.workflow.noReleasePermission":
    "Needs Publish forms in {environment}. The Publishers group carries it; ask a Workspace administrator.",
  "forms.workflow.noCandidate":
    "No version can go to {environment} yet. Publish a version to a non-production environment first.",
  "forms.workflow.reviewVersion": "Review v{version}",
  "forms.workflow.testRequired":
    "Publish this version to a non-production environment first, then switch to production and publish that version.",
  "forms.workflow.noEditPermission":
    "You do not have permission to edit form drafts in this workspace.",
  "forms.workflow.noReleasedVersion":
    "Nothing is live in this environment yet. Pick a frozen version on Versions to review and publish it.",
  "forms.workflow.reviewCurrent": "Live now: v{version}",

  "forms.preview.heading": "Preview",
  "forms.preview.banner": "Draft preview",

  "forms.preview.frame": "Respondent view",
  "forms.preview.explain":
    "This is your draft compiled and rendered through the same renderer a respondent uses. Answer the questions to walk your own branches. Nothing here is saved.",
  "forms.preview.stepOf": "Step {index} of {total}: {title}",

  "forms.preview.stepOfInstance": "Step {index} of {total}: {title}, {instance}",
  "forms.preview.previous": "Previous step",
  "forms.preview.next": "Next step",

  "forms.preview.instances": "Instances of {group}",
  "forms.preview.reset": "Reset answers",
  "forms.preview.loading": "Compiling the draft...",
  "forms.preview.unavailable": "This draft cannot be previewed yet.",
  "forms.preview.unavailableHint":
    "These stop the draft from compiling, so there is nothing to render yet. Fix them and the preview returns.",

  "forms.preview.unavailableAnnounce.one": "Preview unavailable: 1 issue to fix, listed below.",
  "forms.preview.unavailableAnnounce.other":
    "Preview unavailable: {count} issues to fix, listed below.",
  "forms.preview.failed": "The preview could not be loaded. {message}",
  "forms.preview.emptyStep": "Nothing on this step is visible for the answers so far.",
  "forms.preview.noSteps": "This draft has no steps to preview yet.",
  "forms.preview.complete": "Every required question on every visible step is answered.",
  "forms.preview.stamps": "Compiler {compilerVersion} · A2UI spec {a2uiSpecVersion}",

  "forms.history.intro":
    "Every version, frozen exactly as it was. Viewing one renders the compiled documents stored at publish time, which is what respondents on that version saw (ADR-18).",
  "forms.history.emptyTitle": "Not published yet",
  "forms.history.empty": "This form has never been published.",
  "forms.history.table": "Versions",
  /** Default history shows every immutable version; hiding iterations must be an explicit presentation filter. */
  "forms.history.filter.all": "Every version",
  "forms.history.filter.released": "Published somewhere",
  "forms.history.filter.legend": "Show",
  "forms.history.filter.hidden":
    "{count} versions are hidden because they were never published anywhere.",
  "forms.history.column.released": "Ever published to",
  "forms.history.releasedIn": "{environments}",
  "forms.history.releasedNowhere": "Nowhere",
  "forms.history.column.version": "Version",
  "forms.history.column.publishedAt": "Published",
  "forms.history.column.build": "Built with",
  "forms.history.build":
    "Compiler {compilerVersion} · A2UI spec {a2uiSpecVersion} · semantics {semanticsVersion}",
  "forms.history.view": "View v{version}",
  "forms.history.versionHeading": "Version {version}",
  "forms.history.stored":
    "Rendered from the compiled documents stored with v{version}. Nothing was recompiled.",
  "forms.history.readOnly": "Read only: a version is never edited (R1).",

  "forms.history.frame": "Respondent view, as stored at publish",
  "forms.history.backToHistory": "Back to version history",
  "forms.history.stepOf": "Step {index} of {total}: {title}",
  "forms.history.dateBoundsAsWritten": "Allowed dates, as written: {bounds}.",
  "forms.history.failed": "That version could not be loaded. {message}",
  "forms.history.compare": "Compare",
  "forms.history.clearCompare": "Clear comparison",
  "forms.history.olderLabel": "Older version",
  "forms.history.newerLabel": "Newer version",
  "forms.history.compareNone": "Pick two versions to compare their definitions.",
  "forms.history.compareHeading": "v{older} compared with v{newer}",
  "forms.history.compareIdentical": "These two definitions are identical.",
  "forms.history.compareCounts": "{added} lines added, {removed} lines removed.",
  "forms.history.compareTooLarge":
    "These definitions are too large to compare line by line on screen.",
  "forms.history.compareRowAdded": "Added",
  "forms.history.compareRowRemoved": "Removed",
  "forms.history.compareRowSame": "Unchanged",

  "forms.links.heading": "Secure links",
  "forms.links.needsPublish":
    "Publish this form before creating links: a link opens the version live in its environment, and there is none yet.",
  /** Also the screen and card copy for the API's FORM_NOT_RELEASED, so it has to stand alone. */
  "forms.links.notLiveHere":
    "This form is not live in this environment, so a link here would lead nowhere. Publish a version to this environment first.",
  "forms.links.mint": "Create links",
  /** Restate the environment in title and confirmation because links determine where respondent answers land. */
  "forms.links.mintTitle": "Create secure links for {environment}",
  "forms.links.mintEnvironment":
    "These links will start sessions in {environment}, and nowhere else. A non-production link carries the environment's name in its address.",
  "forms.links.expiresAt": "Expires",
  /** Link expiry is end-of-day UTC; operator-local table display must not change that promise. */
  "forms.links.expiresAtHint": "The link stops working at the end of this day, UTC, used or not.",
  "forms.links.oneTime": "One-time (stops working after the first use)",
  "forms.links.count": "How many",
  "forms.links.countHint": "Up to {max} at a time.",
  "forms.links.confirmMint": "Create for {environment}",
  "forms.links.pending": "Creating...",
  "forms.links.cancel": "Cancel",
  "forms.links.mintFailed": "No links were created. {message}",
  "forms.links.mintedTitle.one": "1 link created",
  "forms.links.mintedTitle.other": "{count} links created",
  "forms.links.mintedOnce":
    "Copy these now. The server stores a link's state, never its token, so these URLs cannot be shown again.",
  "forms.links.mintedEnvironment": "These links are for {environment}.",
  /** Never announce bearer URLs aloud; announce success and the one-time opportunity to copy them. */
  "forms.links.mintedAnnounce.one":
    "1 secure link created. It is listed below and cannot be shown again.",
  "forms.links.mintedAnnounce.other":
    "{count} secure links created. They are listed below and cannot be shown again.",
  "forms.links.copy": "Copy link",
  "forms.links.copyNumbered": "Copy link {number}",
  "forms.publicLink.heading": "Public form link",
  "forms.publicLink.copy": "Copy link",
  "forms.publicLink.opensNewTab": "(opens in a new tab)",
  "forms.publicLink.helpLabel": "What is this link?",

  "forms.publicLink.hintOpen":
    "Anyone with this link can start a response while this form stays published and open. It never expires and it is never used up, which is what makes it different from the secure links below.",
  "forms.publicLink.hintClosed":
    "This form is closed, so anyone opening this link is told so rather than starting a response. The address never changes and works again if the form is reopened, which is what makes it different from the secure links below.",
  "forms.links.copied": "Link copied to the clipboard.",
  "forms.links.copyFailed": "The link could not be copied. Select the text and copy it manually.",
  "forms.links.exportCsv": "Download as CSV",
  "forms.links.dismissMinted": "Done",
  "forms.links.table": "Secure links",
  "forms.links.column.linkId": "Link",
  "forms.links.column.state": "State",
  "forms.links.column.oneTime": "One-time",
  "forms.links.column.expiresAt": "Expires",
  "forms.links.column.createdAt": "Created",
  "forms.links.column.usedAt": "Used",
  "forms.links.emptyTitle": "No links yet",
  "forms.links.empty": "No links have been created for this form.",
  "forms.links.yes": "Yes",
  "forms.links.no": "No",
  "forms.links.none": "-",
  "forms.links.state.active": "Active",
  "forms.links.state.consumed": "Used",
  "forms.links.state.expired": "Expired",
  "forms.links.state.revoked": "Revoked",
  "forms.links.revoke": "Revoke",
  "forms.links.revokeTitle": "Revoke link {linkId} in {environment}?",
  "forms.links.revokeRow": "Revoke link {linkId}",
  "forms.links.revokeBody":
    "The link stops working immediately and cannot be restored. A session already started with it finishes normally (R1).",
  "forms.links.confirmRevoke": "Revoke it in {environment}",
  "forms.links.revoked": "That link is revoked.",
  "forms.links.revokeFailed": "The link was not revoked. {message}",
  "forms.links.noPublicAddress":
    "{environment} has no public form address. A non-production environment is reached through secure links only, which is what keeps a non-production version off the open internet.",
  "forms.links.environmentScope":
    "This table lists {environment}'s links. A link created for another environment is listed, and revocable, under that environment.",
  "forms.links.listFailed": "The links could not be loaded. {message}",

  "forms.error.invalidLinkId": "That is not a valid link.",
  "forms.error.linkNotFound": "That link no longer exists, or it is already revoked.",
  "forms.error.linkExpiryInvalid": "Pick an expiry in the future.",
  "forms.error.invalidLinkBatch": "Ask for between 1 and {max} links.",
  "forms.error.noDraft": "There is no draft to publish.",
  "forms.error.publishRejected": "The draft cannot be published yet. The reasons are listed below.",
  "forms.error.previewRejected": "The draft cannot be previewed yet. The reasons are listed below.",

  "forms.error.previewUnavailable":
    "This draft compiled, but its rules could not be evaluated for the answers entered. Reset the answers to start again.",
  "forms.error.versionNotFound": "That version does not exist.",

  /** Accept updates only the working draft and never publishes. Diff meaning must not depend on plus signs or color alone. */
  "agent.title": "Assistant",
  "forms.assist.working": "The assistant is working.",
  "forms.assist.thinking": "Thinking",
  "forms.assist.thoughtFor": "Thought for {seconds} s",

  "forms.assist.stepsLabel": "Steps the assistant took",
  "forms.assist.stepRunning": "In progress",
  "forms.assist.stepDone": "Done",
  /** Only the API can mark a step done; a stream ending without an outcome means interrupted. */
  "forms.assist.stepFailed": "Failed",
  /** A step the assistant went on to get right is not a failure of the turn. */
  "forms.assist.stepRetried": "Tried again",
  /** A run of identical rows reads as one line of progress, because that is what it is. */
  "forms.assist.stepTimes": "{label}, {count} times",
  "forms.assist.stepInterrupted": "Did not finish",
  "forms.assist.step.search_question_library": "Searching the question library",
  "forms.assist.step.propose_questions": "Drafting questions",
  "forms.assist.step.propose_draft": "Drafting the form",
  "forms.assist.step.validate_draft": "Checking the draft",
  "agent.open": "Open the assistant",
  "agent.open.tooltip": "Open the assistant (Alt+Shift+A)",
  "agent.working": "Working",
  "agent.stillWorking": "Still working",
  "agent.jumpToNewest": "Go to the newest message",
  "agent.followUp.label": "Suggested next steps",
  "agent.followUp.publishQuestions": "Publish the new questions",
  "agent.followUp.publishAllToTest": "Publish the new questions and the form to test",
  "agent.followUp.publishToTest": "Publish this form to test",
  "agent.followUp.testLink": "Create a test link",
  "agent.followUp.publishToProduction": "Publish this form to production",
  "agent.new": "New conversation",
  "agent.new.announce": "Started a new conversation.",
  "agent.expand": "Expand the assistant",
  "agent.collapse": "Collapse the assistant",
  "agent.help": "Assistant help",
  "agent.help.shortcut": "Alt+Shift+A opens or focuses the assistant.",
  "agent.close": "Close the assistant",
  "agent.width.separator": "Resize assistant panel",
  "agent.width.legend": "Panel width",
  "agent.width.320": "Narrow",
  "agent.width.400": "Default",
  "agent.width.560": "Wide",
  /** A width this window has no room for: the row stays, so the choice is visible and explained. */
  "agent.width.tooWide": "{label} (needs a wider window)",
  "agent.context.none": "Nothing on this screen",
  "agent.context.forms": "Forms you can read",
  "agent.context.forms.new": "A new form, nothing saved yet",
  "agent.context.form.draft": "Form: {subject}, draft",
  "agent.context.form.rules": "Form {subject}: draft rules",
  "agent.context.form.preview": "Form {subject}: draft preview",
  "agent.context.form.versions": "Form {subject}: versions",
  "agent.context.form.version": "Form {subject}: version {version}",
  "agent.context.form.publish": "Form {subject}: publish",
  "agent.context.form.move": "Move form: {subject}",
  "agent.context.form.links": "Form {subject}: links",
  "agent.context.form.webhooks": "Form {subject}: webhooks, no payloads",
  "agent.context.form.responses": "Form {subject}: response metadata, no answers",
  "agent.context.form.response": "Form {subject}: session {session}, metadata only",
  "agent.context.form.availability": "Form {subject}: availability in this environment",
  "agent.context.form.erase": "Form {subject}: erasure by session id, no answers",
  "agent.context.questions": "The question library",
  "agent.context.questions.new": "A new question, nothing saved yet",
  "agent.context.question": "Question {subject}",
  "agent.context.access": "Your own access",
  "agent.context.operations": "Forms and their state",
  "agent.context.responses": "Response metadata across forms, no answers",
  "agent.context.erasures": "Erasure requests and their state",
  "agent.context.settings": "Workspace settings",
  "agent.context.site.library": "Shared question library",
  "agent.context.webhooks": "Endpoints and delivery state, no payloads",
  "agent.context.workspaces": "Workspaces you can read",
  "agent.context.workspaces.all": "Every workspace you can open",
  "agent.context.site.accounts": "The account directory",
  "agent.context.site.newAccount": "A new account",
  "agent.context.site.account": "One account",
  "agent.context.site.administrators": "The Site administrators",
  "agent.context.site.approvalRequests": "Approval requests across the site",
  "agent.context.site.audit": "The Site audit",
  "agent.context.workspaces.new": "A new workspace",
  "agent.context.workspace.members": "Workspace {subject}: members",
  "agent.context.workspace.accessGroups": "Workspace {subject}: access groups",
  "agent.context.workspace.settings": "Workspace {subject}: settings",
  "agent.context.workspace.audit": "Workspace {subject}: access audit",
  "agent.context.workspace.assistantActions": "Workspace {subject}: assistant actions",
  "agent.context.workspace.archive": "Workspace {subject}: archive",
  "agent.empty": "Ask about this screen. The assistant explains what is here and takes you to it.",
  "agent.composer": "Ask the assistant",
  "agent.composer.hint": "Enter to send, Shift+Enter for a new line",
  "agent.conversationLabel": "Conversation with the assistant",
  "agent.speaker.you": "You",
  "agent.speaker.assistant": "Assistant",
  "agent.send": "Send",
  "agent.stop": "Stop",
  "agent.announce.working": "The assistant is working.",
  "agent.announce.done": "The assistant finished.",
  "agent.announce.stopped": "The assistant stopped.",
  "agent.announce.failed": "The assistant could not finish that turn.",
  "agent.announce.cardExpired": "The waiting card expired because you left the screen it was for.",
  "agent.trimmed": "This conversation reached its length limit, so the oldest turns were dropped.",
  "agent.sidebar.shown": "Showed the sidebar and closed the assistant.",
  "forms.assist.step.project_draft": "Trying the draft out",
  "forms.assist.step.other": "Working on your request",
  "forms.assist.step.test_rule": "Trying a rule out",
  "forms.assist.step.diff_form_versions": "Comparing two versions",
  "forms.assist.step.count_links": "Counting the links",
  "forms.assist.step.list_responses": "Listing the responses",
  "forms.assist.step.count_responses": "Counting the responses",
  "forms.assist.step.delivery_status": "Checking the deliveries",
  "forms.assist.step.count_dead_letters": "Counting the dead letters",
  "forms.assist.step.diff_question_versions": "Comparing two question versions",
  "forms.assist.step.search_forms": "Searching the forms",
  "forms.assist.step.list_questions": "Listing the question library",
  "forms.assist.step.read_question": "Reading a question",
  "forms.assist.step.read_form": "Reading a form",
  "forms.assist.step.list_form_versions": "Listing the versions",
  "forms.assist.step.list_releases": "Checking where this form is live",
  "forms.assist.step.list_links": "Listing the links",
  "forms.assist.step.list_webhooks": "Listing the endpoints",
  "forms.assist.step.list_erasures": "Reading the erasure log",
  "forms.assist.step.read_tombstone": "Checking whether a response was erased",
  "forms.assist.step.list_workspaces": "Listing the workspaces",
  "forms.assist.step.read_workspace": "Reading a workspace",
  "forms.assist.step.question_recipes": "Checking how to set up these questions",
  "forms.assist.step.propose_plan": "Preparing a plan for you to confirm",
  "forms.assist.step.edit_question": "Placing a question on the draft",
  "forms.assist.step.edit_step": "Changing a step of the draft",
  "forms.assist.step.edit_rule": "Changing a rule of the draft",
  "forms.assist.step.edit_copy": "Rewording the draft",
  "forms.assist.step.edit_appearance": "Changing how the draft looks",
  "forms.assist.step.open_publish_wizard": "Opening the publish screen",

  "forms.assist.validationClean": "Validation passes.",
  "forms.assist.outline.added": "New",
  "forms.assist.outline.changed": "Changed",
  "forms.assist.diffGroup": "{group}: {questions}",
  "forms.assist.diffStepEmpty": "No questions in this step yet.",
  "forms.assist.diffEmpty": "This proposal makes no changes to the current draft.",
  "forms.assist.kind.rule": "Rule",
  "forms.assist.newQuestionPending":
    "{question} is a new question. Accepting adds it to the question library, not published yet. Publish it there before you publish this form.",
  "forms.assist.beforePublish": "Before you publish:",
  "forms.assist.newQuestionsGroup.one":
    "publish the question that is not published yet, from the question library.",
  "forms.assist.newQuestionsGroup.other":
    "publish the {count} questions that are not published yet, from the question library.",
  "forms.assist.definition.type": "Type",
  "forms.assist.definition.label": "Label",
  "forms.assist.definition.help": "Help text",
  /** The question editor's own sentence, so the card and the editor read the same. */
  "forms.assist.definition.requiredYes": "An answer is required",
  "forms.assist.definition.requiredNo": "An answer is optional",
  "forms.assist.definition.constraints": "Constraints",
  "forms.assist.definition.messages": "Validation messages",
  "forms.assist.definition.options": "Options",
  "forms.assist.definition.other": "Other fields",
  /** A constraint and the message beside it are named for the reader, never by their field. */
  "forms.assist.definition.field.minLength": "Min length",
  "forms.assist.definition.field.maxLength": "Max length",
  "forms.assist.definition.field.pattern": "Format",
  /** The shape itself is a regular expression, which is not a thing to read and confirm, so the card only says one is set. */
  "forms.assist.definition.patternSet": "Checked against a set format",
  "forms.assist.definition.field.integer": "Whole numbers only",
  "forms.assist.definition.field.decimalPlaces": "Decimal places",
  "forms.assist.definition.field.min": "Lowest number",
  "forms.assist.definition.field.max": "Highest number",
  "forms.assist.definition.field.dateMin": "Earliest date",
  "forms.assist.definition.field.dateMax": "Latest date",
  "forms.assist.definition.field.minSelected": "Fewest answers to tick",
  "forms.assist.definition.field.maxSelected": "Most answers to tick",
  "forms.assist.definition.field.exclusive":
    "Wording when the standalone option is picked with another",
  "forms.assist.definition.optionStandsAlone": "stands alone",
  "forms.assist.definition.field.required": "Has to be answered",
  "forms.assist.definition.field.yesLabel": "Wording of the yes answer",
  "forms.assist.definition.field.noLabel": "Wording of the no answer",
  "forms.assist.newQuestionFromStep":
    "{question} is a new question, added to the library by step {step} of this plan and not published yet. Publish it from the question library before you publish this form.",

  /** Action-card consequences must mirror ordinary dialog consequences and come only from registered catalog templates, never model prose. */
  "agent.card.planTitle.one": "{subject}: 1 step",
  "agent.card.planTitle.other": "{subject}: {count} steps",
  "agent.card.stepsLabel": "The steps this plan runs, in order",
  /** A step naming no title of its own still has to read as a sentence about something. */
  "agent.card.subject.form": "this form",
  "agent.card.subject.question": "this question",
  "agent.card.subject.group": "this access group",
  /** The tail of an id, when nothing the screen can read names the subject. */
  "agent.card.subject.ending": "\u2026{suffix}",
  /** The screen's own title stands; a plan writing another one is proposing a rename. */
  "agent.card.renamedTo": "{from}, renamed to {to}",

  "agent.card.reasonLabel": "Reason",

  "agent.card.question.create.title": "Add the question {question} to the library",
  "agent.card.question.create.consequence": "Added to the library as version 1, not published yet.",
  "agent.card.question.saveDraft.title": "Save version {version} of the question {question}",
  "agent.card.question.saveDraft.consequence":
    "Replaces this version's wording with the wording on this card.",
  "agent.card.question.publish.title": "Publish version {version} of the question {question}",
  "agent.card.question.publishMany.title": "Publish {count} questions",
  "agent.card.question.createMany.title": "Create {count} questions",
  "agent.card.exact": "Exactly what this step sends",
  "forms.assist.definition.questionId": "Id",
  "agent.card.question.publishMany.version": "{question} (version {version})",
  "agent.card.question.publish.consequence":
    "Freezes this version's wording for good, so forms can use it.",
  "agent.card.question.deprecate.title": "Deprecate version {version} of the question {question}",
  "agent.card.question.deprecate.consequence":
    "No form can start using this version. Forms already using it keep working.",
  "agent.card.question.newVersion.title": "Start a new version of the question {question}",
  "agent.card.question.newVersion.consequence":
    "Starts a new version copied from the latest one, not published yet.",
  "agent.card.form.create.title": "Create the {form} form",
  "agent.card.form.create.consequence":
    "Creates the form with an empty draft. Its identifier cannot be changed afterwards.",
  "agent.card.form.publish.title": "Publish {form} to {environment}",
  "agent.card.form.publish.consequence":
    "Freezes the draft as a new version and makes it live in {environment} for anyone starting from now.",
  "agent.card.form.release.title": "Publish version {version} of {form} to {environment}",
  "agent.card.form.release.consequence":
    "Anyone starting from now gets this version in {environment}.",
  "agent.card.apply-draft.title": "Put the proposed changes into the {form} draft",
  "agent.card.apply-draft.consequence":
    "Replaces the working draft with the one below. Nothing is published.",
  "agent.card.apply-draft.provenance":
    "The draft is marked as assistant-written until it is published.",
  "agent.card.form.saveDraft.title": "Save the draft of {form}",
  "agent.card.form.saveDraft.consequence":
    "Replaces the form's working draft. Nothing is published.",
  "agent.card.form.settings.title": "Change the settings of {form}",
  "agent.card.form.settings.consequence":
    "Abuse controls for this form. They take effect at its next publish.",
  "agent.card.form.close.title": "Close {form} to new responses in {environment}",
  "agent.card.form.close.consequence":
    "No new responses can start in {environment}. Responses already in progress carry on.",
  "agent.card.form.reopen.title": "Reopen {form} in {environment}",
  "agent.card.form.reopen.consequence":
    "New responses can start in {environment} again, on the version live there.",
  "agent.card.webhook.create.title": "Add a delivery endpoint at {url}",
  "agent.card.webhook.create.consequence":
    "This form's events are delivered to that URL in {environment}, signed with a secret.",
  "agent.card.webhook.create.secret":
    "The signing secret is shown here once and never reaches the assistant.",
  "agent.card.webhook.rotate.title": "Rotate the signing secret of endpoint {webhookId}",
  "agent.card.webhook.rotate.consequence":
    "Every consumer verifying with the old secret starts rejecting the moment the next delivery is signed.",
  "agent.card.webhook.retarget.title": "Point endpoint {webhookId} at {url}",
  "agent.card.webhook.retarget.consequence":
    "Deliveries go to the new URL from now on. Nothing already in flight is re-aimed.",
  "agent.card.webhook.reactivate.title": "Put endpoint {webhookId} back in service",
  "agent.card.webhook.reactivate.consequence":
    "Deliveries to that endpoint resume in {environment}.",
  "agent.card.webhook.deactivate.title": "Stop delivering to endpoint {webhookId}",
  "agent.card.webhook.deactivate.consequence":
    "The endpoint and its delivery history stay. A delivery already in flight keeps its own retry state.",
  "agent.card.webhook.redeliver.title": "Redeliver {deliveryId}",
  "agent.card.webhook.redeliver.consequence":
    "The delivery is reset to due-now and the worker attempts it again.",
  "agent.card.link.mint.title": "Create test links for {form}",
  "agent.card.link.mint.title.one": "Create 1 test link for {form}",
  "agent.card.link.mint.title.other": "Create {count} test links for {form}",
  "agent.card.link.mint.title.prod": "Create respondent links for {form}",
  "agent.card.link.mint.title.prod.one": "Create 1 respondent link for {form}",
  "agent.card.link.mint.title.prod.other": "Create {count} respondent links for {form}",
  "agent.card.link.mint.consequence":
    "Anyone holding a link can open this form and answer it. The addresses are shown once, on this card.",
  "agent.card.response.erase.title": "Erase the respondent data for {sessionId}",
  "agent.card.response.erase.consequence":
    "The answers and the submission are deleted. There is no undo, no archive and no restore.",
  "agent.card.response.erase.tombstone":
    "A tombstone records that the session existed, who erased it, when and why. It carries no answer.",
  "agent.card.response.unflag.title": "Send on the withheld submission for {sessionId}",
  "agent.card.response.unflag.consequence":
    "The withheld submission event is sent to this form's consumers. The response itself is unchanged.",
  "agent.card.response.export.title": "Export this form's responses as {format}",
  "agent.card.response.export.consequence":
    "The file is built from the responses these filters match and downloads in your browser.",
  "agent.card.response.export.handOff":
    "Confirm opens the export dialog with these filters. You press Export, and no part of the file is returned to the assistant.",
  "agent.card.theme.derive.title": "Read a website for a theme",
  "agent.card.theme.derive.consequence":
    "QCMS reads that one page once and takes its colours, heading font and logo. No theme is saved and the form does not change.",
  "agent.card.theme.derive.stored":
    "Only those values and the logo are kept. Colours too faint to read are adjusted, and you are told which.",
  "agent.card.theme.derive.handOff":
    "Confirm reads the address above. The assistant gets the colours and the font, nothing else from the page.",
  "agent.card.theme.save.title": "Save this look as the workspace theme {name}",
  "agent.card.theme.save.consequence":
    "The look in the appearance panel is kept under this name. The form itself does not change.",
  "agent.card.theme.save.reuse":
    "Every form in this workspace can then pick it. Forms already using a copy of it keep what they have.",
  "agent.card.typedInput.url": "Website address",
  "agent.card.typedInput.url.hint":
    "The address QCMS will read, in full. It must start with https://",
  "agent.card.typedInput.echo": "Confirm reads this address:",
  "agent.card.access.groupCreate.title": "Create the access group {name} with the roles {roles}",
  "agent.card.access.groupCreate.consequence":
    "Creates the group with nobody in it, so nobody's access changes yet.",
  "agent.card.access.groupRemove.title": "Remove the access group {group}",
  "agent.card.access.groupRemove.consequence":
    "Everybody in this group loses the access it carried, at once.",
  "agent.card.access.grant.title": "Put {email} in the access group {group}",
  "agent.card.access.grant.consequence":
    "That person gains everything the group's role, environments and forms allow, from now on.",
  "agent.card.access.revoke.title": "Revoke {userId} from the access group {group}",
  "agent.card.access.revoke.consequence":
    "That person loses the access this group carried. Everybody else in it keeps theirs.",
  "agent.card.member.role.title": "Set {userId} to {role} in this workspace",
  "agent.card.member.role.consequence":
    "Workspace administrators manage this workspace's access groups, members and settings.",
  "agent.card.workspace.settings.title": "Change this workspace's settings",
  "agent.card.workspace.settings.consequence":
    "This switch decides whether a publish to production, a production endpoint change and a response self-grant need a second account.",
  "agent.card.link.revoke.title": "Revoke link {linkId}",
  "agent.card.link.revoke.consequence":
    "The link stops working from now on. A session already in progress is unaffected.",

  "agent.card.environment.production":
    "This is production. Real respondents get this from the moment you confirm, and what they have already sent is untouched.",
  /** Every other production step: the environment is worth naming, a warning about the form is not. */
  "agent.card.environment.prodNote": "This is production, where real respondents answer.",
  "agent.card.environmentLabel": "Environment",
  "agent.card.usesStep": "Uses what step {step} makes",

  "agent.card.fromStepShort": "step {step}'s {field}",

  "agent.card.openCreated": "Open what this created",
  "agent.card.arg.formId": "Form",
  "agent.card.arg.slug": "Identifier",
  "agent.card.arg.title": "Title",
  "agent.card.arg.questionId": "Question",
  "agent.card.arg.definition": "Definition",
  "agent.card.arg.defaultLocale": "Language you write in",
  "agent.card.arg.label": "Label",
  "agent.card.arg.count": "How many",
  "agent.card.arg.expiresAt": "Stops working",
  "agent.card.arg.oneTime": "Used up when opened",
  "agent.card.arg.version": "Version",
  "agent.card.arg.environment": "Environment",
  "agent.card.arg.fromEnvironment": "Published from",
  "agent.card.arg.linkId": "Link",
  "agent.card.arg.url": "URL",
  "agent.card.arg.active": "Delivering",
  "agent.card.arg.webhookId": "Endpoint",
  "agent.card.arg.deliveryId": "Delivery",
  "agent.card.arg.sessionId": "Session",
  "agent.card.arg.reason": "Reason",
  "agent.card.arg.format": "File format",
  "agent.card.arg.shape": "Rows",
  "agent.card.arg.from": "From day",
  "agent.card.arg.to": "To day",
  "agent.card.arg.challengeRequired": "Require a challenge before answering",
  "agent.card.arg.minSubmitMs": "Minimum time before a submit is accepted (milliseconds)",
  "agent.card.arg.workspaceId": "Workspace",
  "agent.card.arg.teamId": "Access group",
  "agent.card.arg.userId": "Person",
  "agent.card.arg.email": "Address",
  "agent.card.arg.name": "Name",
  "agent.card.arg.role": "Role",
  "agent.card.arg.roles": "Roles",
  "agent.card.arg.environments": "Environments",
  "agent.card.arg.forms": "Forms",
  "agent.card.arg.requireSecondApprover": "Second approval",
  "agent.card.arg.unset": "The deployment's own setting",
  "agent.card.arg.yes": "Yes",
  "agent.card.arg.no": "No",

  /** Each state needs words and an icon; color alone cannot communicate it. */
  "agent.card.state.proposed": "Proposed",
  "agent.card.state.running": "Running",
  "agent.card.state.done": "Done",
  "agent.card.state.failed": "Failed",
  "agent.card.state.pendingApproval": "Pending approval",
  "agent.card.state.notRun": "Not run",
  "agent.card.state.cancelled": "Cancelled",
  "agent.card.state.expired": "Expired",

  "agent.card.chip.proposed": "Proposed",
  "agent.card.chip.running": "Running {step} of {count}",
  "agent.card.chip.done": "Done",
  "agent.card.chip.stopped": "Stopped at step {step}",
  "agent.card.chip.stoppedByYou": "Stopped",
  "agent.card.chip.pending": "Pending approval",
  "agent.card.chip.cancelled": "Cancelled",
  "agent.card.chip.expired": "Expired",

  "agent.card.band.irreversible":
    "This cannot be undone. Nothing here is archived and nothing can be restored.",
  "agent.card.revealOnce": "Shown once, here only:",
  "agent.card.reveal.links.one": "1 address, shown once",
  "agent.card.reveal.links.other": "{count} addresses, shown once",
  "agent.card.reveal.links.note":
    "Copy or download these now. The server keeps a link's state, never its address, so they cannot be shown again.",
  /** Number the control, never name the address: this label is read aloud and a bearer address must not be. */
  "agent.card.reveal.copy": "Copy link",
  "agent.card.reveal.copyNumbered": "Copy link {number}",
  "agent.card.reveal.csv.one": "Download the link as CSV",
  "agent.card.reveal.csv.other": "Download all as CSV",
  "agent.card.reveal.dismiss": "Hide",
  "agent.card.reveal.dismissHint.one":
    "Hiding this clears it from the card, and it cannot be shown again.",
  "agent.card.reveal.dismissHint.other":
    "Hiding these clears them from the card, and they cannot be shown again.",
  "agent.card.reveal.dismissAsk.one": "Hide this? It cannot be shown again.",
  "agent.card.reveal.dismissAsk.other": "Hide these? They cannot be shown again.",
  "agent.card.reveal.dismissKeep": "Keep showing",
  "agent.card.reveal.dismissFinal": "Hide for good",
  "agent.card.typed.label": "Type the last 8 characters of the session id to confirm",
  "agent.card.typed.hint": "Type {token} exactly, the end of {value}.",
  "agent.card.typed.wholeLabel": "Type the value to confirm",
  "agent.card.typed.wholeHint": "Type {value} exactly.",
  "agent.card.confirm": "Confirm",
  "agent.card.confirmAll": "Confirm all {count} steps",
  "agent.card.cancel": "Cancel",
  "agent.card.stop": "Stop after this step",
  "agent.card.stopping": "Stopping after this step",
  "agent.card.openScreen": "Open the screen",
  "agent.card.open": "Review step by step",
  "agent.card.openOne": "Open larger",
  "agent.card.wizard.progress": "Step {step} of {count}",
  "agent.card.wizard.reviewTitle": "Review all {count} steps",
  "agent.card.wizard.back": "Back",
  "agent.card.wizard.next": "Next",
  "agent.card.expiresIn.one": "This card expires in 1 minute",
  "agent.card.expiresIn.other": "This card expires in {count} minutes",
  "agent.card.expiredAsk": "This card expired - ask again",
  "agent.card.handOffHint":
    "This step finishes on the screen itself. Confirm opens that control with these values filled in.",

  "agent.card.result.done.one": "Done. The step ran, confirmed by you.",
  "agent.card.result.done.other": "Done. All {count} steps ran, confirmed by you.",
  "agent.card.result.stopped": "Stopped at step {step}. {ran} of {count} ran; nothing was retried.",
  "agent.card.result.stoppedByYou": "Stopped by you. {ran} of {count} ran.",
  "agent.card.result.held": "Held at step {step} for an Approver. {ran} of {count} ran.",
  "agent.card.result.cancelled": "Cancelled by you. Nothing was sent.",
  "agent.card.result.expired": "Expired. Ask again for a fresh proposal.",
  "agent.card.live.running": "Step {step} of {count} running",

  "agent.card.note.unresolvedReference": "This step needed a value an earlier step did not report.",
  "agent.card.note.unreachable": "The request did not reach the server.",
  "agent.card.note.acceptUndecided":
    "The builder is waiting for a decision about the assistant's last change.",
  "agent.card.note.stale": "This proposal is more than ten minutes old.",
  "agent.card.note.heldForApprover":
    "Nothing has changed yet. An Approver has to approve this before it takes effect.",
  "agent.card.note.draftMoved":
    "This form's saved draft has changed since the plan was proposed. Ask the assistant again.",
  "agent.card.note.notWired": "This screen's control is not wired to the assistant yet.",
  "agent.card.note.noBuilder":
    "This draft can only be applied from the form's own screen, with the builder open.",
  "agent.card.note.unknownRole": "That is not a role this workspace's member rows can carry.",
  "agent.card.note.noDraftToPublish":
    "There is no draft to publish into that environment any more. Read the form again and ask for a fresh proposal.",
  "agent.card.note.noVersionToPublish":
    "That version cannot be published into that environment any more. Read the form again and ask for a fresh proposal.",

  /** The marker links to the existing card and must never become another Confirm action. */
  "agent.marker.text": "proposed · Review",
  "agent.marker.description":
    "Moves focus to the assistant's card for {summary}. Nothing runs from here.",

  "agent.launcher.toReview": "1 action to review",

  /** Never expose provider messages, error codes, URLs or keys; retry guidance comes from the upstream retryability classification. */
  "forms.assist.error.PROVIDER_ERROR": "The assistant is unavailable right now. Try again shortly.",
  "forms.assist.error.PROVIDER_REJECTED":
    "The model provider refused this request, and trying again will not help. Check the provider account and the assistant settings for this deployment.",

  "forms.assist.error.NO_PROPOSAL":
    "The assistant left you nothing to confirm and nothing to read. Try describing what you want changed.",
  "forms.assist.error.REFUSED": "The assistant declined that request. {message}",
  "forms.assist.error.LENGTH":
    "The assistant's reply was cut off before it could finish. Try again.",
  "forms.assist.error.STEP_LIMIT":
    "The assistant reached its step limit for this turn without finishing. Try a smaller change.",
  "forms.assist.error.TOOL_REJECTED":
    "The assistant tried an action it is not allowed to take, and it was refused. {tool}",
  "forms.assist.error.RATE_LIMITED": "Too many requests. Try again in a moment.",
  "forms.assist.error.RATE_LIMITED_RETRY": "Too many requests. Try again in {seconds}s.",
  "forms.assist.error.STALE_DRAFT":
    "This draft changed since the conversation started. Reload the builder and try again.",
  "forms.assist.error.HTTP": "That request did not reach the assistant. {message}",

  "forms.assist.provenance": "draft includes changes from the assistant",

  /** Erasure copy states irreversible answer deletion and retained tombstones without claiming recall from consumers. Webhook secrets are revealed only once and cannot be recovered. */

  "forms.tab.responses": "Responses",
  "forms.tab.webhooks": "Webhooks",

  "ops.common.none": "-",

  "ops.common.yourZone": "your time zone",
  "ops.common.cancel": "Cancel",
  "ops.common.working": "Working…",
  "ops.common.copy": "Copy",
  "ops.common.copied": "Copied to the clipboard.",
  "ops.common.copyFailed": "That could not be copied. Select the text and copy it manually.",

  "ops.area.webhooks.title": "Delivery failures",

  "ops.area.webhooks.filter.form": "Form",
  "ops.area.webhooks.filter.formAll": "Any form",

  "ops.responses.heading": "Responses",
  "paging.pageOf": "Page {page} of {pages}",
  "paging.previous": "Previous page",
  "paging.next": "Next page",
  "ops.responses.filters": "Filters",
  "ops.responses.filter.version": "Version",
  "ops.responses.filter.anyVersion": "Any version",
  "ops.responses.filter.from": "Submitted from",
  "ops.responses.filter.to": "Submitted to",
  "ops.responses.filter.flagged": "Flagged",
  "ops.responses.filter.anyFlag": "Any",
  "ops.responses.filter.onlyFlagged": "Flagged only",
  "ops.responses.filter.onlyClean": "Not flagged",
  "ops.responses.filter.apply": "Apply filters",
  "ops.responses.filter.clear": "Clear filters",

  "ops.responses.filter.dayHint": "Whole days, in {zone}.",
  /** Name ignored malformed filters so an unfiltered total cannot masquerade as the requested date range. */
  "ops.responses.filter.ignored.one":
    "One filter was not applied: the address set {fields} to a value it does not accept.",
  "ops.responses.filter.ignored.other":
    "{count} filters were not applied: the address set {fields} to values they do not accept.",
  "ops.responses.table": "Submitted responses",
  "ops.responses.column.sessionId": "Session",
  "ops.responses.column.version": "Version",
  "ops.responses.column.submittedAt": "Submitted",
  "ops.responses.column.access": "Access",
  "ops.responses.column.flag": "Flag",
  /** Clipped values and omitted answers need separate translation keys even when English renders the same marker. */
  "ops.responses.column.preview": "Answer preview",
  "ops.responses.preview.pair": "{question}: {value}",
  "ops.responses.preview.separator": " · ",
  "ops.responses.preview.clipped": "{value}…",
  "ops.responses.preview.more": "…",
  "ops.responses.preview.none": "No answers",
  "ops.responses.access.anonymous": "Anonymous",
  "ops.responses.access.secure_link": "Secure link",
  "ops.responses.flag.clean": "Not flagged",
  "ops.responses.flag.flagged": "Flagged",
  "ops.responses.reason.HONEYPOT": "Honeypot field was filled",
  "ops.responses.reason.MIN_TIME": "Submitted faster than the minimum time",
  "ops.responses.reason.RATE_ANOMALY": "Unusual submission rate",
  "ops.responses.reason.unknown": "Flagged as {reason}",

  "ops.responses.emptyTitle": "No responses yet",
  "ops.responses.empty": "Nothing has been submitted to this form in {environment} yet.",
  "ops.responses.environmentScope":
    "This table lists {environment}'s responses. A response submitted in another environment is listed under that environment.",
  "ops.responses.filteredEmpty": "No response matches these filters.",
  "ops.responses.total.one": "1 response",
  "ops.responses.total.other": "{count} responses",
  /** The accessible name must include the painted abbreviation for speech input and the complete ID for unambiguous identification. */
  "ops.responses.open": "{shownId}, open response {sessionId}",
  "ops.responses.listFailed": "The responses could not be loaded. {message}",

  "ops.export.open": "Export",
  "ops.export.title": "Export responses",
  "ops.export.format": "Format",
  "ops.export.csv": "CSV",
  "ops.export.json": "JSON",
  "ops.export.version": "Version",
  "ops.export.pickVersion": "Choose a version",
  "ops.export.versionRequired":
    "CSV has one column per question of a single version, so a version is required.",
  "ops.export.versionIgnored": "JSON records carry their own version, so no version is needed.",
  /** Wide CSV headers depend on the frozen version maximum; consumers need a pinned version. Long shape avoids that changing-width contract. */
  "ops.export.shape": "CSV shape",
  "ops.export.shapeLong": "Long (default)",
  "ops.export.shapeWide": "Wide",
  "ops.export.shapeLongHint":
    "One file per repeating group beside the main file, downloaded together as a zip when this form has a group. The columns are the questions, so the header does not change when a later version allows more instances.",
  "ops.export.shapeWideHint":
    "One flat file, with a repeating group's answers in numbered columns such as q_passport__1. The number of columns is the maximum this version allows, not the number anybody answered, so a later version that raises that maximum has more columns. Pin the version your pipeline reads.",
  "ops.export.shapeIgnored":
    "JSON carries repeated answers inside each record, so it has one shape.",
  "ops.export.from": "Submitted from",
  "ops.export.to": "Submitted to",
  "ops.export.dayHint": "Whole days, in {zone}.",
  "ops.export.download": "Download",
  "ops.export.environmentChanged":
    "Nothing was exported, because the export was asked for in another environment than the one you are working in now, {environment}. Export again from this page.",
  "ops.export.environmentUnconfirmed":
    "Nothing was exported, because this page could not confirm which environment to export from. Reload the page and export again.",
  "ops.export.noVersions": "This form has no version to export from.",
  "ops.export.versionsUnknown":
    "This form's versions could not be read, so no version can be chosen. A JSON export " +
    "carries each response's own version.",
  /** Empty CSV contains a header; empty JSON is an empty array. State the selected format rather than promising one shape for both. */
  "ops.export.emptyNote.csv":
    "A CSV export that matches nothing downloads as a file with only its header row.",
  "ops.export.emptyNote.json": "A JSON export that matches nothing downloads as an empty list.",

  "ops.detail.heading": "Response {sessionId}",
  "ops.detail.moreActions": "More actions",
  "ops.detail.back": "Back to responses",
  "ops.detail.optionValue": "{label} ({optionId})",
  "ops.detail.answers": "Locked answers",
  "ops.detail.answersIntro":
    "The answers as submitted, captioned with the wording of the question version this form version pinned.",
  "ops.detail.ledger": "Answer ledger",
  "ops.detail.ledgerIntro":
    "Every revision, oldest first. Answers are append-only, so a change adds an entry and never rewrites one.",
  "ops.detail.ledgerEmpty": "This session has no recorded revisions.",
  "ops.detail.ledgerRetracted": "cleared",
  "ops.detail.ledgerAnswered": "answered",
  "ops.detail.submittedAt": "Submitted",
  "ops.detail.version": "Form version",
  "ops.detail.access": "Access",
  "ops.detail.contentHash": "Content hash",
  "ops.detail.contentHashHint":
    "The audit anchor: re-deriving it from the locked answers proves they have not changed.",
  "ops.detail.noAnswer": "Not answered",
  "ops.detail.emptyAnswer": "Answered with an empty value",

  "ops.detail.secureLinkNote":
    "This response came in through a secure link. Link lifecycle is on the form's Links screen.",
  "ops.detail.secureLinkGo": "Open the Links screen",
  "ops.detail.flagged": "Flagged: {reason}",
  "ops.detail.flaggedNote":
    "The response is stored, and its webhook event is withheld until somebody sends it on.",
  "ops.detail.unflag": "Send on the withheld event",
  "ops.detail.unflagTitle": "Send this response on to webhook consumers?",
  "ops.detail.unflagBody":
    "The withheld response.submitted event is queued for delivery. Once a consumer has it, it cannot be recalled.",
  "ops.detail.confirmUnflag": "Send it on",
  "ops.detail.unflagged": "The withheld event is queued for delivery.",
  "ops.detail.unflagNoop": "There was no withheld event to send on.",
  "ops.detail.unflagFailed": "The event was not sent on. {message}",
  "ops.detail.loadFailed": "This response could not be loaded. {message}",
  "ops.detail.labelsFailed":
    "Question wording could not be loaded, so answers are captioned with their question ids.",

  "ops.erase.button": "Erase respondent data…",
  "ops.erase.moreAction": "Erase responses",
  "ops.erase.title": "Erase this respondent's data from {environment}?",
  "ops.erase.irreversible":
    "This deletes every answer and the submission for this session. There is no undo: no soft delete, and nothing this screen can restore from.",
  "ops.erase.tombstoneStays":
    "A tombstone remains - the session id, the form, the version, when it was erased and why. That is the compliance record, and it holds no answers.",
  /** Delivered events belong to the consumer. Erasure cancels undelivered events and redacts retained outbox answers; copy must not imply they may still send. */
  "ops.erase.consumersUnaffected":
    "An event already delivered stays delivered: that copy is the consumer's to erase, as an independent data controller. An event for this session that has not been delivered is cancelled and will never be sent. QCMS's own stored copy of the answers, in the queued event, is redacted.",
  "ops.erase.reason": "Reason",
  "ops.erase.reason.subject_request": "Data subject request",
  "ops.erase.reason.retention_policy": "Retention policy",
  "ops.erase.reason.operator_error": "Entered in error",
  "ops.erase.confirmLabel": "Type the last 8 characters of the session id to confirm",
  "ops.erase.token": "Session id {sessionId}, ending {token}",
  "ops.erase.confirmHint": "Type {token} exactly, the highlighted end of the session id.",
  "ops.erase.mismatch":
    "That does not match the end of the session id, so erasure is still blocked.",
  "ops.erase.confirm": "Erase permanently from {environment}",
  "ops.erase.done": "The respondent data for {sessionId} has been erased.",
  "ops.erase.alreadyErased": "That session was already erased. Nothing changed.",
  "ops.erase.failed": "Nothing was erased. {message}",
  "ops.bulkErase.select": "Select {sessionId}",
  "ops.bulkErase.selectPage": "Select every response on this page",
  "ops.bulkErase.selected.one": "1 response selected",
  "ops.bulkErase.selected.other": "{count} responses selected",
  "ops.bulkErase.open": "Erase responses…",
  "ops.bulkErase.clear": "Clear selection",
  "ops.bulkErase.title.one": "Erase 1 response from {environment}?",
  "ops.bulkErase.title.other": "Erase {count} responses from {environment}?",
  "ops.bulkErase.irreversible":
    "This deletes every answer and the submission for each selected session. There is no undo: no soft delete, and nothing this screen can restore from.",
  "ops.bulkErase.tombstonesStay":
    "A tombstone remains for each one - the session id, the form, the version, when it was erased and why. That is the compliance record, and it holds no answers.",
  "ops.bulkErase.consumersUnaffected":
    "An event already delivered stays delivered: that copy is the consumer's to erase, as an independent data controller. An event for these sessions that has not been delivered is cancelled and will never be sent.",
  "ops.bulkErase.confirmLabel": "Type the form's identifier, {name}, to confirm",
  "ops.bulkErase.mismatch":
    "That does not match the form's identifier, so erasure is still blocked.",
  "ops.bulkErase.confirm.one": "Erase 1 response permanently from {environment}",
  "ops.bulkErase.confirm.other": "Erase {count} responses permanently from {environment}",
  "ops.bulkErase.done.one": "1 response was erased.",
  "ops.bulkErase.done.other": "{count} responses were erased.",

  /** Cross-environment erasure is a navigation offer, never an automatic action or a claim that erasure already occurred. */
  "ops.erase.elsewhere.title": "This session id also exists in another environment",
  "ops.erase.elsewhere.body":
    "An erasure acts in the environment you are looking at and in no other, so nothing here has been erased anywhere else. To finish a data subject's request, go to each environment below and erase there. Each one asks you to confirm again, and names its own environment when it does.",
  "ops.erase.elsewhere.go": "Go to {environment}",
  "ops.erase.elsewhere.done": "{environment}: already erased there",
  "ops.erase.elsewhere.pending": "{environment}: not erased there yet",

  "ops.erase.known.intro":
    "Erase one respondent's data in {environment} by its session id. Nothing here lists responses, so the id comes from the data subject's request.",
  "ops.erase.known.denied":
    "Erasing responses in {environment} needs Erase responses there. {group} gives it; erasing does not need View responses.",
  "ops.erase.known.deniedNoGroup":
    "Erasing responses in {environment} needs Erase responses there. Ask a Workspace administrator; erasing does not need View responses.",
  "ops.unavailable.availability": "Needs Publish forms in {environment}.",
  "ops.unavailable.responsesHeading": "Responses are not available in {environment}",
  "ops.unavailable.responsesElsewhere":
    "You have View responses in {environments} only. {group} gives it in {environment}.",
  "ops.unavailable.responsesSuspended":
    "Your View responses in {environment} is suspended until a Workspace administrator re-confirms it.",
  "ops.unavailable.myAccess": "My access",
  "ops.unavailable.responsesNone":
    "View responses in {environment} comes from {group}. Ask a Workspace administrator.",
  "ops.erase.known.sessionLabel": "Session id",
  "ops.erase.known.find": "Find this session",
  "ops.erase.known.required": "Enter a session id.",
  "ops.erase.known.missing": "No session {sessionId} exists for this form in {environment}.",
  "ops.erase.known.found": "Session {sessionId} exists in {environment}.",
  "ops.erase.known.lookupFailed": "The session could not be looked up. {message}",

  "ops.tombstone.title": "Erased",
  "ops.tombstone.body":
    "This session's answers were erased. What remains is the tombstone below (ADR-17).",
  "ops.tombstone.sessionId": "Session",
  "ops.tombstone.formVersion": "Form version",
  "ops.tombstone.erasedAt": "Erased",
  "ops.tombstone.reason": "Reason",
  /** Quote unfamiliar stored reasons inside catalog prose; never present raw database tokens as authored sentences. */
  "ops.erase.reason.unknown": "Recorded as {reason}",

  "ops.erasures.title": "Erasure log",
  "ops.erasures.table": "Erasure tombstones",
  "ops.erasures.column.sessionId": "Session",
  "ops.erasures.column.formId": "Form",
  "ops.erasures.column.formVersion": "Version",
  "ops.erasures.column.erasedAt": "Erased",
  "ops.erasures.column.reason": "Reason",
  "ops.erasures.emptyTitle": "No erasures recorded",
  "ops.erasures.empty": "Nothing has been erased in {environment}.",
  "ops.erasures.environmentScope":
    "This log lists the erasures made in {environment}. An erasure made in another environment is listed under that environment.",
  "ops.erasures.total.one": "1 erasure",
  "ops.erasures.total.other": "{count} erasures",
  "ops.erasures.loadFailed": "The erasure log could not be loaded. {message}",

  "ops.webhooks.heading": "Webhook endpoints",
  /** Flagged submissions withhold webhook events until an operator sends them on; never promise delivery for every submission. */
  "ops.webhooks.intro":
    "Each active endpoint receives a signed response.submitted request for every submission except a flagged one, whose event is withheld until an operator sends it on from the response.",
  "ops.webhooks.add": "Add endpoint",
  "ops.webhooks.addTitle": "Add a webhook endpoint",
  "ops.webhooks.url": "Endpoint URL",
  "ops.webhooks.urlHint": "https, unless this deployment allows private targets.",
  "ops.webhooks.maskedNote":
    "The query string is hidden. Edit forms and Publish forms see the whole address.",
  "ops.webhooks.activeNow": "Deliver to it straight away",
  "ops.webhooks.create": "Create endpoint",
  "ops.webhooks.table": "Configured endpoints",
  "ops.webhooks.column.webhookId": "Endpoint",
  "ops.webhooks.column.url": "URL",
  "ops.webhooks.column.state": "State",
  "ops.webhooks.column.secret": "Secret",
  "ops.webhooks.column.createdAt": "Created",
  "ops.webhooks.column.actions": "Actions",
  "ops.webhooks.state.active": "Active",
  "ops.webhooks.state.inactive": "Inactive",
  "ops.webhooks.secretStored": "Stored, not retrievable",
  "ops.webhooks.emptyTitle": "No endpoint yet",
  "ops.webhooks.empty": "This form has no webhook endpoint configured in {environment}.",
  "ops.webhooks.environmentScope":
    "This table lists {environment}'s endpoints. An endpoint configured for another environment is listed, and managed, under that environment.",
  "ops.webhooks.createFailed": "The endpoint was not created. {message}",
  "ops.webhooks.listFailed": "The endpoints could not be loaded. {message}",
  "ops.webhooks.secretTitle": "Copy this secret now",
  "ops.webhooks.secretOnce":
    "This is the only time this secret is shown. The server keeps it encrypted and has no way to show it again; if it is lost, rotate to a new one.",
  "ops.webhooks.secretLabel": "Signing secret for {webhookId}",
  /** Missing create/rotate secrets indicate a contract failure; show the recovery rather than an empty reveal. */
  "ops.webhooks.secretMissing":
    "The server returned no secret for this endpoint. Rotate the secret to get one.",
  "ops.webhooks.secretDismiss": "I have copied it",
  "ops.webhooks.rotate": "Rotate secret",
  "ops.webhooks.rotateTitle": "Rotate the secret for {url} in {environment}?",
  "ops.webhooks.rotateRow": "Rotate secret for {url}",
  "ops.webhooks.rotateBody":
    "The next delivery is signed with the new secret, so a consumer still verifying with the old one starts rejecting. The new secret is shown once.",
  "ops.webhooks.confirmRotate": "Rotate it in {environment}",
  "ops.webhooks.rotateFailed": "The secret was not rotated. {message}",
  "ops.webhooks.deactivate": "Deactivate",
  "ops.webhooks.deactivateTitle": "Stop delivering to {url} in {environment}?",
  "ops.webhooks.deactivateRow": "Deactivate {url}",
  "ops.webhooks.deactivateBody":
    "New submissions stop fanning out to it. Its history stays readable, and deliveries already queued keep their own retry state.",
  "ops.webhooks.confirmDeactivate": "Deactivate it in {environment}",
  "ops.webhooks.deactivateFailed": "The endpoint was not deactivated. {message}",
  "ops.webhooks.reactivate": "Reactivate",
  "ops.webhooks.reactivateRow": "Reactivate {url}",
  "ops.webhooks.reactivateFailed": "The endpoint was not reactivated. {message}",
  "ops.webhooks.retarget": "Change URL",
  "ops.webhooks.retargetTitle": "Point {url} somewhere else in {environment}",
  "ops.webhooks.retargetRow": "Change URL of {url}",
  "ops.webhooks.retargetBody":
    "Deliveries already queued for this endpoint go to the new URL on their next attempt, including redelivered ones.",
  "ops.webhooks.confirmRetarget": "Save the URL in {environment}",
  "ops.webhooks.retargetFailed": "The URL was not changed. {message}",

  /** Distinguish applied production changes from changes waiting for a second account; retrying alone cannot clear approval refusals. */
  "ops.error.proposerCannotConfirm":
    "You proposed this change, so you cannot confirm it. Another Approver who holds production in scope has to.",
  "ops.error.endpointChangePending":
    "This endpoint already has a change waiting for approval. Confirm or withdraw that one first.",
  "ops.error.endpointProposalNotFound":
    "That change is no longer waiting in this environment. Reload the screen to see what is pending.",
  "ops.error.endpointProposalNotPending":
    "That change has already been confirmed or withdrawn. Reload the screen to see where it got to.",
  "ops.proposals.stored":
    "Saved as a change waiting for approval. Nothing has changed in {environment} yet: a different Approver has to confirm it before the endpoint moves.",
  "ops.proposals.heading": "Changes waiting for approval",
  "ops.proposals.intro":
    "This workspace has Second approval on for production. Each change below has taken effect on nothing: the endpoint still delivers exactly as it did. An Approver other than the one who proposed it can confirm it, and either of them can withdraw it.",
  "ops.proposals.table": "Endpoint changes waiting for approval",
  "ops.proposals.column.endpoint": "Endpoint",
  "ops.proposals.column.change": "Proposed change",
  "ops.proposals.column.proposedBy": "Proposed by",
  "ops.proposals.column.state": "State",
  "ops.proposals.column.actions": "Actions",
  "ops.proposals.kind.create": "Add this endpoint",
  "ops.proposals.kind.update": "Change this endpoint",
  "ops.proposals.kind.deactivate": "Stop delivering to this endpoint",
  "ops.proposals.rotates": "Confirming this also rotates the signing secret.",
  "ops.proposals.state.waiting": "Waiting for an Approver",
  /** Confirmed with no applied write is not live. Retrying completes application without another confirmation. */
  "ops.proposals.state.unapplied": "Confirmed, not yet applied. Confirm again to finish it.",
  "ops.proposals.confirm": "Confirm",
  "ops.proposals.confirmTitle": "Confirm this endpoint change in {environment}?",
  "ops.proposals.confirmIn": "Confirm it in {environment}",
  /** Consequences depend on change kind: deactivation stops delivery, while secret-only updates name no new URL. */
  "ops.proposals.confirmBody.create":
    "A new endpoint in {environment} starts receiving deliveries at {url} as soon as this is confirmed.",
  "ops.proposals.confirmBody.retarget":
    "The endpoint in {environment} starts delivering to {url} as soon as this is confirmed, and stops delivering to its current URL.",
  "ops.proposals.confirmBody.update":
    "The endpoint in {environment} keeps its current URL and takes the rest of this change as soon as it is confirmed.",
  "ops.proposals.confirmBody.deactivate":
    "The endpoint in {environment} stops receiving deliveries as soon as this is confirmed. Its row and its delivery history are kept.",
  "ops.proposals.confirmWarning":
    "You cannot confirm a change you proposed yourself. If this is yours, ask another Approver.",
  "ops.proposals.confirmFailed": "That change was not confirmed. {message}",
  "ops.proposals.withdraw": "Withdraw",
  "ops.proposals.withdrawTitle": "Withdraw this endpoint change?",
  "ops.proposals.withdrawBody":
    "The change is discarded and the endpoint in {environment} is left exactly as it is. Proposing it again starts over.",
  /** Withdrawing an unapplied confirmed proposal releases the endpoint for a fresh change; nothing live needs undoing. */
  "ops.proposals.withdrawBodyConfirmed":
    "This change was confirmed and never reached the endpoint, so there is nothing live to undo. Withdrawing it releases the endpoint in {environment} so a new change can be proposed for it.",
  "ops.proposals.withdrawFailed": "That change was not withdrawn. {message}",

  "ops.deliveries.heading": "Recent deliveries",
  "ops.deliveries.intro":
    "One row per event and endpoint. Each row records the most recent attempt made for it.",
  "ops.deliveries.table": "Recent webhook deliveries",
  "ops.deliveries.column.event": "Event",
  "ops.deliveries.column.target": "Endpoint",
  "ops.deliveries.column.status": "Status",
  "ops.deliveries.column.attempts": "Failed attempts",
  "ops.deliveries.column.latency": "Latency",
  "ops.deliveries.column.lastAttempt": "Last attempt",
  "ops.deliveries.status.delivered": "Delivered",
  "ops.deliveries.status.deadLettered": "Dead-lettered",
  "ops.deliveries.status.pending": "Pending",
  "ops.deliveries.status.cancelled": "Cancelled",
  /** Keep cancelled deliveries visible with a reason so disappearance cannot hide their outcome. */
  "ops.deliveries.cancelled.session_erased":
    "Cancelled: the respondent's data was erased, so this event was never sent and its stored copy of the answers has been redacted.",
  "ops.deliveries.cancelled.unknown": "Cancelled. Recorded reason: {reason}.",
  "ops.deliveries.cancelledAt": "Cancelled",
  "ops.deliveries.attemptsHint":
    "Attempts that failed. A delivery that succeeded first time shows zero.",
  "ops.deliveries.latency": "{ms} ms",
  /** Redelivery clears the whole last-attempt record; absence does not prove a delivery was never tried. */
  "ops.deliveries.noAttempt":
    "No attempt on record: nothing has been sent since this delivery was queued. Redelivering clears the previous attempt, so a row queued again reads the same as one never tried.",
  "ops.deliveries.showDetail": "Show request and response for {event}",
  "ops.deliveries.hideDetail": "Hide request and response for {event}",

  "ops.deliveries.digest": "{status}, {attempts}",
  "ops.deliveries.digest.withLatency": "{status}, {attempts}, {latency}",
  "ops.deliveries.digest.attemptOne": "1 failed attempt",
  "ops.deliveries.digest.attemptOther": "{count} failed attempts",
  "ops.deliveries.attemptSummary": "This delivery",
  "ops.deliveries.requestHeaders": "Request headers",
  "ops.deliveries.signatureMasked":
    "The signature is masked before it is stored, so this record never held the HMAC.",
  "ops.deliveries.responseCode": "Response code",
  /** The API exposes only a bounded stored prefix; do not promise a length this app cannot verify. */
  "ops.deliveries.responseBody": "Response body (stored prefix)",
  "ops.deliveries.noResponse": "No response arrived: {error}",
  "ops.deliveries.emptyBody": "The response body was empty.",
  /** Erasure and retention both remove snippets; cause-free wording remains true for both. */
  "ops.deliveries.redactedBody": "The stored response body was removed on {when}.",
  "ops.deliveries.lastError": "Last error",
  "ops.deliveries.emptyTitle": "No deliveries yet",
  "ops.deliveries.empty": "Nothing has been delivered for this form yet.",
  "ops.deliveries.loadFailed": "The deliveries could not be loaded. {message}",

  "ops.deadLetters.heading": "Dead-letter queue",
  "ops.deadLetters.intro":
    "Deliveries that exhausted their retries. Fix the target, then redeliver: a redelivered item is queued for the next delivery pass.",
  "ops.deadLetters.table": "Dead-lettered deliveries",
  "ops.deadLetters.column.event": "Event",
  "ops.deadLetters.column.form": "Form",
  "ops.deadLetters.column.target": "Endpoint",
  "ops.deadLetters.column.attempts": "Attempts",
  "ops.deadLetters.column.lastError": "Last error",
  "ops.deadLetters.column.deadLetteredAt": "Dead-lettered",
  "ops.deadLetters.emptyTitle": "Nothing dead-lettered",
  "ops.deadLetters.empty": "The dead-letter queue in {environment} is empty.",
  "ops.deadLetters.environmentScope":
    "This queue holds {environment}'s dead-lettered deliveries. A delivery that failed in another environment is listed under that environment.",
  "ops.deadLetters.total.one": "1 dead-lettered delivery",
  "ops.deadLetters.total.other": "{count} dead-lettered deliveries",
  "ops.deadLetters.redeliver": "Redeliver",
  "ops.deadLetters.redeliverOne": "Redeliver {event} to {target}",
  "ops.deadLetters.redeliverAll": "Redeliver all",
  "ops.deadLetters.redeliverAllTitle": "Redeliver every dead-lettered delivery in {environment}?",
  "ops.deadLetters.redeliverAllBody":
    "Each one is reset to due now and re-attempted on the next delivery pass. A target that is still broken dead-letters again.",
  "ops.deadLetters.confirmRedeliverAll": "Redeliver all of them in {environment}",
  "ops.deadLetters.queued.one": "1 delivery is queued for the next pass.",
  "ops.deadLetters.queued.other": "{count} deliveries are queued for the next pass.",
  "ops.deadLetters.redeliverFailed": "Nothing was redelivered. {message}",
  "ops.deadLetters.redeliverPartial":
    "{queued} queued, {failed} refused. The refused ones are still in the queue below.",
  "ops.deadLetters.loadFailed": "The dead-letter queue could not be loaded. {message}",

  "ops.error.invalidQuery": "One of those filters is not a value the server accepts.",
  "ops.error.invalidSessionId": "That is not a valid session id.",
  "ops.error.responseNotFound": "There is no such response for this form. It may have been erased.",
  "ops.error.sessionNotFound": "There is no such session.",
  "ops.error.submissionNotFound": "That session has not been submitted.",
  "ops.error.webhookNotFound": "That endpoint no longer exists for this form.",
  /** Describe the deployment target policy without naming flags: private targets may be allowed by operator configuration. */
  "ops.error.webhookUrlRejected":
    "That URL was refused. A webhook target must be an absolute URL, and unless this deployment allows private targets it must also use https and must not point at a private or reserved address.",
  /** Select catalog copy only from closed SSRF reason codes. Never echo API error messages or expose deployment flag values; unknown reasons use general copy. */
  "ops.error.webhookUrlNotAbsolute":
    "That URL was refused. A webhook target must be a complete, absolute URL with a scheme and a host.",
  "ops.error.webhookUrlScheme": "That URL was refused. A webhook target must use http or https.",
  "ops.error.webhookUrlHttpsRequired":
    "That URL was refused. This deployment delivers to https targets only.",
  "ops.error.webhookUrlPrivateHost":
    "That URL was refused. It points at a private or reserved address, which this deployment does not deliver to.",
  "ops.error.deliveryNotFound": "That delivery no longer exists.",
  /** Never render thrown values: transport errors can carry URLs, headers or body fragments. */
  "ops.error.unexpected":
    "That did not reach the server, so nothing changed. Check the connection and try again.",
  /** Missing retained payload can result from erasure races or ordinary retention expiry. Both must refuse redelivery; do not narrow the message to erasure. */
  "ops.error.deliveryNotRedeliverable":
    "The response that delivery carries is no longer held, so it will not be re-sent.",
  /** Validate closed erasure reasons before recording them on tombstones that outlive respondent data. */
  "ops.error.invalidErasureReason":
    "That erasure reason is not one this build records, so nothing was erased.",

  "forms.rail.steps": "Steps",
  "forms.rail.screens": "Form",
  "forms.rail.noSteps": "No steps yet",

  "forms.rail.stepPosition": "{position}.",

  /** Test response grants are grants on personal data, including real respondents. Access-group names are labels; role and scope fields alone authorize. */
  /** One workspace is the common installation, and the plural promises a choice it does not have. */
  "membership.area.titleOne": "Workspace",
  "membership.area.noWorkspaces":
    "You manage no workspace. Your own grants are on My access, in the account menu.",
  "membership.area.loadFailed": "The workspaces could not be read: {message}",
  "membership.workspace.notFound": "No such workspace, or you do not manage it.",
  "membership.workspace.goToYours": "Go to your workspace",
  "membership.allWorkspaces.table": "Every workspace you can open, by name",
  "membership.allWorkspaces.column.name": "Workspace",
  "membership.allWorkspaces.column.forms": "Forms",
  "membership.allWorkspaces.column.questions": "Questions",
  "membership.allWorkspaces.column.administrators": "Workspace administrators",
  "membership.allWorkspaces.noAdministrator": "None",
  "membership.allWorkspaces.administratorNotActive": "{person} (not active)",
  "membership.allWorkspaces.archived": "Archived",
  "membership.allWorkspaces.shared": "Shared question library",
  "membership.allWorkspaces.none": "No workspace you can open.",

  /** Plain role names, each with one line on what it allows; the wire id never reaches the screen. */
  "membership.role.formsViewer.name": "View forms",
  "membership.role.formsViewer.description":
    "Reads the workspace's questions, forms, publish history, links and webhook settings. Changes nothing.",
  "membership.role.formsEditor.name": "Edit forms",
  "membership.role.formsEditor.description":
    "Drafts and edits forms and questions, pins shared questions and previews them. Publishing a draft also needs Publish forms.",
  "membership.role.formsPublisher.name": "Publish forms",
  "membership.role.formsPublisher.description":
    "Publishes to the group's environments, closes and reopens forms, and changes links and webhooks there.",
  "membership.role.formsOwner.name": "Workspace administrator",
  "membership.role.formsOwner.description":
    "Manages this workspace's people, access groups, settings, audit and archive. Sees no form or response unless a group gives that.",
  "membership.role.responsesViewer.name": "View responses",
  "membership.role.responsesViewer.description":
    "Reads and exports responses in the group's environments.",
  "membership.role.responsesEraser.name": "Erase responses",
  "membership.role.responsesEraser.description":
    "Erases responses and clears their flags in the group's environments. Reads none.",

  "membership.members.heading": "Members",
  "membership.members.intro":
    "Who is a member of this workspace, and which access groups each one holds. Only this workspace's Workspace administrators and a Site administrator can read this list.",
  "membership.members.loadFailed": "The membership list could not be read: {message}",

  "membership.members.table": "Members of this workspace and the access groups each holds",
  "membership.audit.table": "The access audit for this workspace, newest first",
  "membership.members.columnGroups": "Access groups",
  "membership.members.noGroups": "None",

  "membership.members.roleFailed": "The member row was not changed: {message}",
  "membership.members.none": "Nobody has access yet.",
  "membership.members.noneHint":
    "Add a person by exact email address. Accounts are created by a Site administrator.",
  "membership.members.noMatch": "No member matches these filters.",
  "membership.members.columnPerson": "Person",
  "membership.members.columnAdministrator": "Workspace administrator",
  "membership.members.columnStatus": "Status",
  "membership.members.administratorYes": "Yes",
  "membership.members.administratorNo": "No",
  "membership.members.open": "Open {person}",
  "membership.members.appointed": "Appointed as Workspace administrator.",
  "membership.members.administratorRemoved":
    "Removed as Workspace administrator. Their access groups stay.",
  "membership.suspended.tag": "Suspended",
  "membership.mine.suspended":
    "Suspended until a Workspace administrator re-confirms it, and granting nothing until then: {groups}.",
  "membership.suspended.more": ", needs re-confirmation",
  "membership.suspended.afterReset": "After a sign-in reset",
  "membership.suspended.afterReactivation": "After a reactivation",
  "membership.person.administrator": "Workspace administrator",
  "membership.person.appoint": "Appoint",
  "membership.person.appointFor": "Appoint {person} as Workspace administrator",
  "membership.person.appointTitle": "Appoint {person} as Workspace administrator?",
  "membership.person.appointBody":
    "They can manage people, groups, settings, audit and archive. They still read no forms or responses unless a group gives that.",
  "membership.person.appointAct": "Appoint {person}",
  "membership.person.removeAdminTitle": "Remove {person} as Workspace administrator?",
  "membership.person.removeAdminBody": "Their access groups stay.",
  "membership.person.groups": "Access groups",
  "membership.person.noGroups": "Not in any access group.",
  "membership.person.addToGroup": "Add to group",
  "membership.person.reconfirm": "Re-confirm",
  "membership.person.reconfirmFor": "Re-confirm {person} in {group}",
  "membership.person.reconfirmTitle": "Re-confirm {person} in {group}?",
  "membership.person.reconfirmOwn":
    "A Workspace administrator re-confirms this. You cannot re-confirm your own membership.",
  "membership.person.reconfirmed": "Re-confirmed {person} in {group}.",
  "membership.person.reconfirmFailed": "The membership was not re-confirmed: {message}",
  "membership.person.revokeFor": "Revoke {group} from {person}",
  "membership.person.revokeTitle": "Revoke {group} from {person}?",
  "membership.person.revokeAct": "Revoke {group}",
  "membership.person.removeFromWorkspace": "Remove from workspace",
  "membership.person.removeNote":
    "Removes {person} from every group in {workspace}. The last Workspace administrator cannot be removed.",
  "membership.person.removeTitle": "Remove {person} from {workspace}?",
  "membership.person.removeAct": "Remove {person}",
  "membership.person.adminLoses": "Also ends their Workspace administrator role.",
  "membership.person.removed": "{person} was removed from this workspace.",
  "membership.person.removeFailed": "{message}",
  "membership.grant.heading": "Grant",
  "membership.grant.railName": "Grant access",
  "membership.grant.intro":
    "Add a person to an access group by their exact email address. Workspace administrators cannot browse the account directory.",
  "membership.grant.email": "Email address",
  "membership.grant.emailHint": "Exact address only.",
  "membership.grant.emailInvalid": "Enter an email address.",
  "membership.grant.group": "Access group",
  "membership.grant.groupChoose": "Choose an access group",
  "membership.grant.groupMissing": "Choose an access group.",
  "membership.grant.noGroups": "This workspace has no access groups yet.",
  "membership.grant.submit": "Grant",
  "membership.grant.working": "Granting",
  "membership.grant.selfApproval":
    "This gives you a response role. With Second approval on, it needs an Approver: another Workspace administrator or a Site administrator. The request lasts 7 days.",
  "membership.held.requested":
    "Request sent. It waits for an Approver: another Workspace administrator or a Site administrator. The request lasts 7 days.",
  "membership.held.refused":
    "This gives you a response role while Second approval is on, so it needs an Approver: another Workspace administrator, or a Site administrator, makes this change.",
  "membership.refusal.notAddable":
    "No active account can be added with that address. Check it or ask a Site administrator.",
  "membership.refusal.lastAdministrator":
    "This is the last Workspace administrator of this workspace. Appoint another one first. A Site administrator cannot remove the last one either.",
  "membership.refusal.reconfirmOwn":
    "Nobody re-confirms their own membership. Another Workspace administrator or a Site administrator does.",
  "membership.refusal.reconfirmByPerformer":
    "You reset or reactivated this account, so another administrator re-confirms its memberships.",
  "membership.refusal.notSuspended": "That membership is not suspended any more.",
  "membership.refusal.nameTaken": "This workspace already has an access group with that name.",
  "membership.refusal.alreadyGranted": "That person is already in this group.",
  "membership.refusal.accountBusy":
    "Another change to this account is in progress. Try again in a moment.",

  "membership.groups.heading": "Access groups",
  "membership.groups.intro":
    "Being in a group is the grant, so a group with nobody in it grants nobody anything.",
  "membership.groups.loadFailed": "The access groups could not be read: {message}",
  "membership.groups.scope": "{roles}, in {environments}",
  "membership.groups.everyEnvironment": "every environment",
  "membership.groups.columnRoles": "Roles",
  "membership.groups.columnEnvironments": "Environments",
  "membership.groups.columnHolders": "People in this group",
  "membership.groups.createName": "Name",
  "membership.groups.createEnvironments": "Environments",
  "membership.groups.environmentsHelp":
    "Name every environment this group applies in. There is no value meaning all of them, so an environment added later is covered by no group until somebody adds it to one.",
  "membership.groups.environmentsEmpty": "Choose environments",
  /** The trigger draws chips, so its accessible name repeats their text (WCAG 2.5.3). */
  "membership.groups.environmentsChosen": "Environments: {environments}",
  "membership.groups.environmentsNone": "Choose environments, none chosen",
  "membership.groups.environmentsMenu": "Environments this group applies in",
  "membership.groups.noEnvironmentPicker": "This group applies in every environment.",
  "membership.groups.createSubmit": "Create group",
  "membership.groups.created":
    "The access group {name} was created. It grants nobody anything until somebody is in it.",
  "membership.groups.createFailed": "The access group was not created: {message}",
  "membership.groups.removed":
    "The group and every grant it carried were removed, and each removal is on the access audit.",
  "membership.groups.removeFailed": "The group was not removed: {message}",
  "membership.groups.holderAdded": "{email} is now in {name}.",
  "membership.groups.holderFailed": "The grant was not written: {message}",
  "membership.groups.removeHolder": "Revoke",
  /** The accessible revoke name includes its visible word and the person's email; keep the email out of the painted button to preserve narrow layouts. */
  "membership.groups.removeHolderFor": "Revoke this access group from {email}",
  "membership.groups.holderRemoved":
    "The grant was revoked, and the revoke is on the access audit.",
  "membership.groups.noHolders": "Nobody",
  "membership.groups.none": "No access groups",
  "membership.groups.noneHint": "Create a group to give people roles in chosen environments.",
  "membership.groups.table": "The access groups of this workspace, their roles and their people",
  "membership.groups.columnGroup": "Access group",
  "membership.groups.open": "Open {name}",
  "membership.groups.new": "New access group",
  "membership.groups.openCreated": "Open it",
  "membership.groups.editTitle": "Change {name}",
  "membership.groups.change": "Change",
  "membership.groups.addPerson": "Add person",
  "membership.groups.delete": "Delete group",
  "membership.groups.more": "More actions for {name}",
  "membership.groups.starter": "Starter",
  "membership.groups.save": "Save group",
  "membership.groups.saved": "Saved {name}.",
  "membership.groups.updateFailed": "The access group was not changed: {message}",
  "membership.groups.formForms": "Forms",
  "membership.groups.formResponses": "Responses",
  "membership.groups.needsName": "Enter a name.",
  "membership.groups.needsRole": "Choose at least one role.",
  "membership.groups.needsEnvironment":
    "Choose at least one environment for Publish forms, View responses or Erase responses.",
  "membership.groups.previewHeading": "Preview",
  "membership.groups.previewGains": "People in this group will be able to: {changes}.",
  "membership.groups.previewGainsMore": "People in this group will also be able to: {changes}.",
  "membership.groups.previewLosses": "People in this group will no longer be able to: {changes}.",
  "membership.groups.previewErase": "This cannot be undone.",
  "membership.groups.previewPeopleOne": "1 person gains it.",
  "membership.groups.previewPeople": "{count} people gain it.",
  "membership.groups.previewNobody": "Nobody is in this group, so it grants nobody anything.",
  "membership.groups.selfApproval":
    "You are in this group and the change gives you a response role, or a new environment for one. With Second approval on, another Workspace administrator or a Site administrator approves it. The request lasts 7 days.",
  "membership.groups.selfApprovalNote":
    "The request is tied to the roles and environments as they are now. Approving it never grants anything added later.",
  "membership.groups.deleteTitle": "Delete {name}?",
  "membership.groups.deleteAct": "Delete {name}",
  "membership.groups.deleteEmpty": "Nobody is in this group.",
  "membership.groups.deletePeople":
    "People in this group: {count}. They lose what this group gives them. Their other groups stay.",
  "membership.groups.deleteUncoveredRole":
    "Nobody will hold {role} through any group. Access groups will show that no group covers it.",
  "membership.groups.deleteUncoveredEnvironment":
    "Environment {environment} will be covered by no group.",

  "membership.settings.heading": "Settings",
  "membership.settings.twoPerson": "Second approval in production",
  "membership.settings.twoPersonHelp":
    "One switch, three effects. A publish to production is refused for the account that froze the version; a production endpoint change takes an Approver's confirmation; and nobody can give themselves a response role, or a new environment for one - a second Workspace administrator, or a Site administrator, has to make that change. Off by default, because a site with one account cannot satisfy the rule at all.",
  "membership.settings.save": "Save settings",
  "membership.settings.saved": "The settings were saved, and the change is on the access audit.",
  "membership.settings.saveFailed": "The settings were not saved: {message}",
  "membership.settings.name": "Workspace name",
  "membership.settings.nameSave": "Save the name",
  "membership.settings.nameDiscard": "Discard",
  "membership.settings.nameEmpty": "Enter a name.",
  "membership.settings.renamed": "Renamed to {name}. The stored identifier does not change.",
  "membership.settings.renameFailed": "The workspace was not renamed: {message}",
  "membership.settings.identifier": "Stored identifier {slug}. It cannot change.",
  "membership.settings.secondApproval": "Second approval",
  /** Turning the rule on is refused where nobody else could approve, so the screen says so before the attempt. */
  "membership.settings.cannotTurnOn": "Second approval cannot be turned on here.",
  "membership.settings.cause.administrator":
    "No other Workspace administrator or Site administrator could approve.",
  "membership.settings.cause.publisher":
    "No other person with Publish forms in production could approve.",
  "membership.settings.cause.note": "An unclaimed or disabled account does not count.",
  "membership.settings.warning": "Second approval is on and nobody else could approve.",
  "membership.settings.warning.addAdministrator": "Appoint a Workspace administrator",
  "membership.settings.warning.addPublisher": "Add somebody to an access group with Publish forms",
  "membership.settings.held":
    "Turning Second approval off is waiting for an Approver: another Workspace administrator of this workspace, or a Site administrator. Nothing has changed yet.",
  "membership.settings.heldOwn": "You asked for this, so somebody else decides it.",
  "membership.settings.decided.approved":
    "Approved by {person}. Second approval is off, and the change is on the access audit.",
  "membership.settings.decided.rejected": "Rejected by {person}. Second approval stays on.",
  "membership.settings.decided.expired":
    "The last request to turn it off expired. Turn it off again to ask again.",
  "membership.settings.decided.lapsed":
    "The last request to turn it off ended undecided, because what it asked for had moved. Turn it off again to ask again.",
  "membership.settings.requestsLink": "Requests, on the Audit screen",

  "audit.sentence.someone": "Someone",
  "audit.sentence.removed": " (removed)",
  "audit.sentence.anotherWorkspace": "another workspace",
  "audit.sentence.thisWorkspace": "this workspace",
  "audit.sentence.aForm": "a form",
  "audit.sentence.aGroup": "an access group",
  "audit.sentence.inEnvironments": " in {environments}",
  "audit.sentence.approvedBy": ", approved by {approver}",
  "audit.sentence.other": "{actor} made a change this screen does not name yet",
  "audit.sentence.read": "{actor} read responses to {form}",
  "audit.sentence.export": "{actor} exported responses to {form}",
  "audit.sentence.erasure": "{actor} erased responses to {form}",
  "audit.sentence.added": "{actor} added {person} to {group}",
  "audit.sentence.heldSuspended": ", held as Suspended until re-confirmed",
  "audit.sentence.reconfirmed": "{actor} re-confirmed {person} in {group}",
  "audit.sentence.noOtherAdministrator": " (no other administrator)",
  "audit.sentence.revoked": "{actor} revoked {person} from {group}",
  "audit.sentence.removedFromWorkspace": "{actor} removed {person} from this workspace",
  "audit.sentence.appointed": "{actor} appointed {person} as {role}",
  "audit.sentence.administratorRemoved": "{actor} removed {person} as {role}",
  "audit.sentence.workspaceCreated":
    "{actor} created this workspace with its starter groups and appointed {person} as {role}",
  "audit.sentence.siteAdministratorAtInstall": "{person} was made a Site administrator at install",
  "audit.sentence.groupCreated": "{actor} created the access group {group} with ",
  "audit.sentence.groupCreatedBare": "{actor} created the access group {group}",
  "audit.sentence.groupDeleted": "{actor} deleted the access group {group}",
  "audit.sentence.groupChanged": "{actor} changed the access group {group}",
  "audit.sentence.groupRenamed": "{actor} renamed the access group {before} to {group}",
  "audit.sentence.nowGrants": ", which now grants ",
  "audit.sentence.secondApprovalOn": "{actor} turned Second approval on",
  "audit.sentence.secondApprovalOff": "{actor} turned Second approval off",
  "audit.sentence.appearanceLocked": "{actor} locked the workspace appearance",
  "audit.sentence.appearanceUnlocked": "{actor} unlocked the workspace appearance",
  "audit.sentence.workspaceRenamed": "{actor} renamed this workspace from {before} to {after}",
  "audit.sentence.workspaceArchived": "{actor} archived this workspace",
  "audit.sentence.formMovedOut": "{actor} moved {form} to {workspace}",
  "audit.sentence.formMovedIn": "{actor} moved {form} here from {workspace}",
  "audit.sentence.releaseWorkflow": "{actor} changed the release workflow",
  "audit.sentence.webhook.propose": "{actor} proposed a webhook change for {form}",
  "audit.sentence.webhook.confirm": "{actor} confirmed a webhook change for {form}",
  "audit.sentence.webhook.withdraw": "{actor} withdrew a webhook change for {form}",
  "audit.sentence.setting": "{actor} changed a workspace setting",
  "audit.sentence.libraryMarkedHere":
    "{actor} marked this workspace as the shared question library",
  "audit.sentence.libraryUnmarkedHere":
    "{actor} unmarked this workspace as the shared question library",
  "audit.sentence.logoTakedownHere": "{actor} took down a logo this workspace's themes used",
  "audit.sentence.derive": "{actor} derived a theme from {host}",
  "audit.sentence.deriveHosts": ", reading {hosts} too",
  "audit.sentence.linkMinted": "{actor} made {count} respondent links for {form}",
  "audit.sentence.linkRevoked": "{actor} revoked a respondent link for {form}",
  "audit.sentence.approval.request": "{actor} asked to {request}",
  "audit.sentence.approval.approve": "{actor} approved {requester}'s request to {request}",
  "audit.sentence.approval.reject": "{actor} rejected {requester}'s request to {request}",
  "audit.sentence.approval.lapsed":
    "{requester}'s request to {request} ended undecided, because what it asked for had moved",
  "audit.sentence.approval.expire": "{requester}'s request to {request} expired",
  "audit.sentence.request.secondApprovalOff": "turn Second approval off",
  "audit.sentence.request.selfGrant": "give themselves access",
  "audit.sentence.request.moveForm": "move {form} to another workspace",
  "audit.sentence.request.other": "make a change",
  "audit.sentence.account.create": "{actor} created an account for {person}",
  "audit.sentence.account.resend": "{actor} resent the sign-in link to {person}",
  "audit.sentence.account.claim": "{person} claimed their account",
  "audit.sentence.account.disable": "{actor} disabled the account of {person}",
  "audit.sentence.account.reactivate": "{actor} reactivated the account of {person}",
  "audit.sentence.account.reset": "{actor} reset sign-in for {person}",
  "audit.sentence.account.resetPassword": "{actor} reset the password of {person}",
  "audit.sentence.account.resetFactor": "{actor} reset the second factor of {person}",
  "audit.sentence.account.unclaimedGrant":
    "{actor} added {person} to {group} in {workspace} before the account was claimed",
  "audit.sentence.account.unclaimedAdministrator":
    "{actor} appointed {person} as {role} of {workspace} before the account was claimed",
  "audit.sentence.account.other": "{actor} changed the account of {person}",
  "audit.sentence.suspendedCount": "; {count} memberships are Suspended until re-confirmed",
  "audit.sentence.siteRole": "Site administrator",
  "audit.sentence.promoted": "{actor} promoted {person} to {role}",
  "audit.sentence.demoted": "{actor} demoted {person} from {role}",
  "audit.sentence.siteRequest.promote": "make {person} a Site administrator",
  "audit.sentence.siteRequest.demote": "demote {person}",
  "audit.sentence.siteRequest.disable": "disable the account of {person}",
  "audit.sentence.siteRequest.reset": "reset sign-in for {person}",
  "audit.sentence.libraryMarked": "{actor} marked {workspace} as the shared question library",
  "audit.sentence.libraryUnmarked": "{actor} unmarked {workspace} as the shared question library",
  "audit.sentence.logoTakedown": "{actor} took down a logo, clearing it from {count} themes",
  "audit.sentence.workspaceCreatedSite": "{actor} created the workspace {workspace}",

  "membership.audit.heading": "Audit",
  "membership.audit.tabs": "Audit",
  "membership.audit.tab.access": "Access",
  "membership.audit.tab.assistant": "Assistant",
  "membership.audit.tab.requests": "Requests",
  "membership.audit.intro":
    "Every response read, export and erasure, every grant and revoke, and every change to the settings above. It records the act and not its subject matter: no answer value, no respondent identifier and no question text.",
  "membership.audit.loadFailed": "The access audit could not be read: {message}",
  "membership.audit.none": "Nothing has been recorded in this workspace yet.",
  "membership.audit.kind.read": "Read responses",
  "membership.audit.kind.export": "Exported responses",
  "membership.audit.kind.erasure": "Erased responses",
  "membership.audit.kind.grant": "Granted",
  "membership.audit.kind.revoke": "Revoked",
  "membership.audit.kind.setting": "Changed a setting",
  "membership.audit.kind.derive": "Derived a theme from a website",
  "membership.audit.kind.group": "Changed an access group",
  "membership.audit.kind.administrator": "Changed a Workspace administrator",
  "membership.audit.kind.approval": "An approval request",
  /** The workspace audit's mirror of a site-level act on an account that held something here. */
  "membership.audit.kind.account": "An act on an account",
  "membership.audit.kind.link": "Respondent links",
  "membership.audit.mirrored": "From Site audit",
  "membership.audit.filter.kind": "Act",
  "membership.audit.filter.kindAll": "All acts",
  "membership.audit.filter.person": "Person",
  "membership.audit.filter.personAny": "Anyone",
  "membership.audit.noneMatching": "No row in this workspace's audit matches these filters.",
  /** Audit records must survive account deletion and fall back to account IDs rather than cascading away. */
  "membership.audit.unknownActor": "{actor} (account removed)",

  "membership.requests.heading": "Requests",
  "membership.requests.intro":
    "Changes held for an Approver in this workspace: turning Second approval off, a grant somebody made to themselves, and a form moved out. A held publish to production is approved on its form, not here.",
  "membership.requests.none": "Nothing is waiting for an Approver.",
  "membership.requests.loadFailed": "The approval requests could not be read: {message}",
  "membership.requests.pendingOne": "1 pending",
  "membership.requests.pending": "{count} pending",
  "membership.requests.waiting": "Needs an Approver",
  "membership.requests.expiresInOne": "Expires in 1 day.",
  "membership.requests.expiresIn": "Expires in {count} days.",
  "membership.requests.expiresToday": "Expires today.",
  "membership.requests.asked.secondApprovalOff": "{person} asked to turn Second approval off.",
  "membership.requests.asked.selfGrant":
    "{person} asked to give themselves access through {group}.",
  "membership.requests.asked.moveForm": "{person} asked to move a form out of this workspace.",
  "membership.requests.asked.other": "{person} asked for a change this screen does not name yet.",
  "membership.requests.group": "an access group",
  "membership.requests.approve": "Approve",
  "membership.requests.reject": "Reject",
  "membership.requests.approveFor": "Approve: {request}",
  "membership.requests.rejectFor": "Reject: {request}",
  "membership.requests.ownRequest": "You asked for this, so somebody else decides it.",
  "membership.requests.status.approved": "Approved by {person}.",
  "membership.requests.status.rejected": "Rejected by {person}.",
  "membership.requests.status.expired": "Expired, and can no longer be approved.",
  "membership.requests.status.lapsed":
    "Ended undecided by {person}: what the request asked for had moved, so nothing was applied. The person who asked can ask again.",
  "membership.requests.approved": "The request was approved and applied.",
  "membership.requests.rejected": "The request was rejected, and nothing was applied.",
  "membership.requests.approveFailed": "The request was not approved: {message}",
  "membership.requests.rejectFailed": "The request was not rejected: {message}",
  "membership.requests.unknownPerson": "{actor} (account removed)",

  "membership.archive.heading": "Archive workspace",
  "membership.archive.intro":
    "Archiving is the last step for a workspace: it keeps every question and audit row, takes no further change, and cannot be undone. There is no unarchive.",
  "membership.archive.cannotUndo": "Archiving {name} cannot be undone.",
  "membership.archive.blocked": "Cannot archive yet",
  "membership.archive.blocker.formsOne":
    "1 form is still in this workspace, closed and never-published ones included. Move it to another workspace first.",
  "membership.archive.blocker.forms":
    "{count} forms are still in this workspace, closed and never-published ones included. Move each to another workspace first.",
  "membership.archive.blocker.shared":
    "This is the shared question library. Unmark it, or hand the library on to another workspace, first.",
  "membership.archive.openForms": "Open Forms",
  "membership.archive.act": "Archive {name}",
  "membership.archive.working": "Archiving",
  "membership.archive.typedHint": "The button stays off until the typed name matches.",
  "membership.archive.archived":
    "{name} is archived. Nothing was deleted, and there is no unarchive.",
  "membership.archive.already": "This workspace is archived. There is no unarchive.",
  "membership.archive.failed": "The workspace was not archived: {message}",

  "membership.error.noApprover":
    "Second approval cannot be turned on here, because nobody else could approve: it needs another active Workspace administrator or Site administrator, and two active people with Publish forms in production.",
  "membership.error.requestPending":
    "You already have a request of this kind waiting for an Approver. It has to be decided first.",
  "membership.error.requestNotFound": "No such approval request.",
  "membership.error.requestNotPending": "That request has already been decided.",
  "membership.error.requestExpired":
    "That request is more than 7 days old and can no longer be approved.",
  "membership.error.ownRequest": "You cannot decide your own request.",
  "membership.error.notApprover":
    "Only another Workspace administrator of this workspace, or a Site administrator, decides this request.",
  "membership.error.requesterGone":
    "Nothing was applied: the person who asked is no longer a Workspace administrator of this workspace or a Site administrator.",
  "membership.error.groupChanged":
    "Nothing was applied: the access group's roles or environments changed after this was requested. The request has ended, and the person who asked can ask again.",
  "membership.error.groupNameTaken":
    "Nothing was applied: another access group now has the name this edit asked for. The request has ended, and the person who asked can ask again with another name.",
  "membership.error.groupGone":
    "Nothing was applied: the access group this request names no longer exists.",
  "membership.error.workspaceNotEmpty":
    "This workspace still owns forms, or it is the shared question library, so it cannot be archived yet.",
  "membership.error.workspaceArchived":
    "That workspace is archived, so it takes no further change.",

  "membership.agentAudit.intro":
    "Every step the assistant proposed and a person confirmed, newest first. Each step ran as the person who confirmed it, through the screen's own control, and each row records the act and not its subject matter.",
  "membership.agentAudit.loadFailed": "The assistant actions could not be read: {message}",
  "membership.agentAudit.none": "The assistant has confirmed nothing in this workspace yet.",
  "membership.agentAudit.table":
    "The steps the assistant proposed and a person confirmed in this workspace, newest first",
  /** The row exists because the step committed: a refused, cancelled or failed step writes none. */
  "membership.agentAudit.confirmedOnly":
    "Every step here was confirmed by a person and then succeeded. A step that was refused, cancelled or failed records nothing.",
  "membership.agentAudit.plan.one": "One step, confirmed by {actor}",
  "membership.agentAudit.plan.other": "Plan of {count} steps, confirmed by {actor}",
  "membership.agentAudit.columnWhen": "Confirmed",
  "membership.agentAudit.columnActor": "Account",
  "membership.agentAudit.columnKind": "Action",
  "membership.agentAudit.columnScreen": "Screen",
  "membership.agentAudit.columnEnvironment": "Environment",
  "membership.agentAudit.columnForm": "Form",
  "membership.agentAudit.columnDetail": "Detail",
  "membership.agentAudit.empty": "-",
  "membership.agentAudit.total": "{total} step(s)",
  "membership.agentAudit.unknownActor": "{actor} (account removed)",
  "membership.agentAudit.detail": "{label}: {value}",
  "membership.agentAudit.removed": "Removed since",
  "membership.agentAudit.formGone": "A form no longer in this workspace",
  "membership.agentAudit.screen.build": "Agent builder",
  "membership.agentAudit.screen.other": "Another screen",
  "membership.agentAudit.act.other": "An action this screen does not name yet",
  "membership.agentAudit.arg.revision": "Draft revision",
  "membership.agentAudit.act.draft.question": "Edited a question in the draft",
  "membership.agentAudit.act.draft.step": "Edited a step in the draft",
  "membership.agentAudit.act.draft.rule": "Edited a rule in the draft",
  "membership.agentAudit.act.draft.copy": "Edited the draft's wording",
  "membership.agentAudit.act.draft.appearance": "Changed the draft's appearance",
  "membership.agentAudit.act.draft.undo": "Undid an assistant edit",
  "membership.agentAudit.screen.question": "Question details",
  "membership.agentAudit.act.form.create": "Created a form",
  "membership.agentAudit.act.apply-draft": "Applied a proposed draft",
  "membership.agentAudit.act.apply-draft.adopted": "Kept a proposed draft as an own edit",
  "membership.agentAudit.act.form.saveDraft": "Saved a form's draft",
  "membership.agentAudit.act.form.publish": "Published a new form version to an environment",
  "membership.agentAudit.act.form.release": "Published an existing form version to an environment",
  "membership.agentAudit.act.form.settings": "Changed a form's abuse settings",
  "membership.agentAudit.act.form.close": "Closed a form to new responses",
  "membership.agentAudit.act.form.reopen": "Reopened a form",
  "membership.agentAudit.act.link.mint": "Created respondent links",
  "membership.agentAudit.act.link.revoke": "Revoked a respondent link",
  "membership.agentAudit.act.response.erase": "Erased a respondent's data",
  "membership.agentAudit.act.response.unflag": "Sent on a withheld submission",
  "membership.agentAudit.act.response.export": "Exported responses",
  "membership.agentAudit.act.webhook.create": "Added a delivery endpoint",
  "membership.agentAudit.act.webhook.rotate": "Rotated an endpoint's signing secret",
  "membership.agentAudit.act.webhook.retarget": "Pointed an endpoint at another URL",
  "membership.agentAudit.act.webhook.reactivate": "Put an endpoint back in service",
  "membership.agentAudit.act.webhook.deactivate": "Stopped delivering to an endpoint",
  "membership.agentAudit.act.webhook.redeliver": "Redelivered one delivery",
  "membership.agentAudit.act.question.create": "Created a question",
  "membership.agentAudit.act.question.saveDraft": "Saved a question's draft",
  "membership.agentAudit.act.question.publish": "Published a question version",
  "membership.agentAudit.act.question.deprecate": "Deprecated a question version",
  "membership.agentAudit.act.question.newVersion": "Opened a new question draft",
  "membership.agentAudit.act.access.groupCreate": "Created an access group",
  "membership.agentAudit.act.access.groupRemove": "Removed an access group",
  "membership.agentAudit.act.access.grant": "Granted an access group",
  "membership.agentAudit.act.access.revoke": "Revoked an access group",
  "membership.agentAudit.act.member.role": "Changed a member's role",
  "membership.agentAudit.act.workspace.settings": "Changed the workspace settings",

  "membership.mine.heading": "Your own access",
  "membership.mine.intro":
    "Which workspaces, roles, environments and forms you hold. Everybody can read their own grants; the membership list of a workspace is its Workspace administrators' to see.",
  "membership.mine.loadFailed": "Your access could not be read: {message}",
  "membership.mine.installationAdmin":
    "You are a Site administrator: site settings, accounts, memberships and environments, in every workspace. The role grants no response read, export or erasure anywhere.",
  "membership.mine.none": "You hold no grant in any workspace.",
  "membership.mine.archived": "Archived",
  "membership.mine.administrator.yes": "Workspace administrator: Yes",
  "membership.mine.administrator.no": "Workspace administrator: No",
  "membership.mine.groups": "Access groups: {groups}",
  "membership.mine.noAccessIn": "You have no access in {workspace}.",

  "access.explain.title": "What {person} can do in {workspace}",
  "access.explain.titleSelf": "What you can do in {workspace}",
  "access.explain.columnAction": "Action",
  "access.explain.noGroup": "No group grants this",
  "site.title": "Site configuration",
  "site.library.title": "Shared question library",
  "site.library.choose": "Workspace that holds the shared questions",
  "site.library.none": "None",
  "site.library.archivedNote": "Archived workspaces are not offered.",
  "site.library.confirmMark":
    "Everyone with Edit forms in any workspace will be able to see and pin {workspace}'s questions.",
  "site.library.confirmUnmark":
    "Question lists stop showing the Shared tag. Pins in other workspaces stay.",
  "site.library.recorded": "Recorded in the site audit and in {workspace}'s audit.",
  "site.library.oneWorkspace":
    "A shared question library matters at two or more workspaces; this installation has one.",
  "site.library.save": "Save",
  "site.library.markAct": "Mark {workspace} as the shared library",
  "site.library.unmarkAct": "Unmark {workspace}",
  "site.library.unmarkUnnamed": "Unmark the shared library",
  "site.library.saved": "Saved.",
  "site.library.failed": "The shared question library was not changed. {message}",

  "questions.shared": "Shared",

  "access.change.in": "{role} in {environments}",
  "access.change.through": "{change} through {groups}",
  "access.preview.gains": "Gains",
  "access.preview.loses": "Loses",
  "access.preview.keeps": "Keeps",
  "access.preview.noChange": "What they can do does not change.",
  "access.preview.needsApprover": "Needs an Approver",
  "access.preview.approvers": "Who can approve: {approvers}",
  "access.preview.requestApproval": "Request approval",
  "access.confirm.cancel": "Cancel",
  "access.confirm.working": "Working",
  "access.confirm.typedLabel": "Type {name} to confirm",
  "access.confirm.typedHint": "This cannot be undone.",
  "access.confirm.typedMismatch": "Type {name} exactly.",
  "access.lastAdmin.workspace": "{person} is the last Workspace administrator of {workspace}.",
  "access.lastAdmin.site": "{person} is the last active Site administrator.",
  "access.lastAdmin.remove": "Remove Workspace administrator",
  "access.lastAdmin.removeFor": "Remove Workspace administrator, {person}",
  "access.lastAdmin.demote": "Demote",
  "access.lastAdmin.demoteFor": "Demote, {person}",
  "access.lastAdmin.appointWorkspace": "Appoint another Workspace administrator",
  "access.lastAdmin.appointSite": "Promote another Site administrator",
  "access.noAccess.heading": "You do not have access to any workspace yet.",
  "access.noAccess.administrator.one":
    "Your Site administrator is {administrators}. A Workspace administrator adds you to an access group.",
  "access.noAccess.administrator.other":
    "Your Site administrators are {administrators}. A Workspace administrator adds you to an access group.",
  "access.noAccess.administrator.none": "A Workspace administrator adds you to an access group.",
  "access.noAccess.person": "{name} ({email})",
  "access.uncovered.label": "Not covered by any group",
  "access.uncovered.environment": "Environment {environment}: no group covers it yet.",
  "access.uncovered.role": "{role}: no group grants it yet.",
  "access.uncovered.add": "Add it to a group",
  "access.filter.search": "Search",
  "access.filter.searchPlaceholder": "Name or email",
  "access.filter.role": "Role",
  "access.filter.environment": "Environment",
  "access.filter.status": "Status",
  "access.filter.any": "Any",
  "access.filter.workspace": "Workspace",
  "access.status.active": "Active",
  "access.status.unclaimed": "Unclaimed",
  "access.status.suspended": "Suspended",
  "access.status.disabled": "Disabled",
  "access.results.label": "Results pages",
  "access.results.range": "{first} to {last} of {total}",
  "access.results.none": "No results",
  "access.results.previous": "Previous",
  "access.results.next": "Next",

  "site.accounts.title": "Accounts",
  "site.accounts.new": "New account",
  "site.accounts.account": "Account",
  "site.accounts.intro":
    "Every account on this site. Site administrators only. A name opens the account page. Accounts are never deleted, only disabled, so the audit keeps their names.",
  "site.accounts.loadFailed": "The accounts could not be read: {message}",
  "site.accounts.empty": "No accounts yet.",
  "site.accounts.emptyFiltered": "No account matches these filters.",
  "site.accounts.table": "Accounts",
  "site.accounts.column.name": "Name",
  "site.accounts.column.email": "Email",
  "site.accounts.column.status": "Status",
  "site.accounts.column.workspaces": "Workspaces",
  "site.accounts.column.siteAdministrator": "Site administrator",
  "site.accounts.noWorkspace": "None",
  "site.accounts.linkSent": "Link sent",
  "site.accounts.linkUndeliverable": "The message could not be delivered.",
  "site.accounts.yes": "Yes",
  "site.accounts.no": "No",
  "site.accounts.status.unclaimed": "Unclaimed: link sent",
  "site.accounts.siteAdministrator": "Site administrator",
  "site.accounts.filter.siteAdministrators": "Site administrators only",
  "site.accounts.back": "Back to Accounts",
  "site.accounts.holds.heading": "Holds",
  "site.accounts.holds.loadFailed": "What this account holds could not be read: {message}",
  "site.accounts.holds.none": "Holds nothing in any workspace.",
  "site.accounts.holds.administrator": "Workspace administrator",
  "site.accounts.holds.lastAdministrator": "(the last one)",
  "site.accounts.holds.groupIn": "{group} ({environments})",
  "site.accounts.holds.line": "{workspace}: {holds}",
  "site.accounts.holds.suspendedName": "Suspended, needs re-confirmation",
  "site.accounts.create.email": "Email",
  "site.accounts.create.name": "Name",
  "site.accounts.create.nameHint":
    "Shown in member lists and the audit. Left empty, the address is used.",
  "site.accounts.create.note":
    "QCMS emails a single-use sign-in link that lasts 72 hours. You never see it. At first sign-in the person sets a password and enrols a second factor. The account starts with no access.",
  "site.accounts.create.act": "Create account",
  "site.accounts.create.working": "Creating",
  "site.accounts.create.sent":
    "Sign-in link sent to {email}. It lasts 72 hours; you can resend it from the account page.",
  "site.accounts.create.undeliverable":
    "QCMS could not deliver the sign-in link to {email}. The account was created. Resend the link.",
  "site.accounts.create.mailNotConfigured":
    "Accounts cannot be created until email is set up for this site. The first account, made at install, is the only exception.",
  "site.accounts.create.open": "Open the account page for {name}",
  "site.accounts.resend.act": "Resend link",
  "site.accounts.resend.working": "Sending",
  "site.accounts.resend.title": "Resend the sign-in link to {name}?",
  "site.accounts.resend.body": "The earlier link stops working.",
  "site.accounts.resend.done": "Sign-in link sent. The earlier link no longer works.",
  "site.accounts.reset.open": "Reset sign-in",
  "site.accounts.reset.title": "Reset sign-in for {name}?",
  "site.accounts.reset.choice": "What to reset",
  "site.accounts.reset.password": "Password",
  "site.accounts.reset.passwordHint":
    "Emails a single-use link, valid 72 hours. A new password is set at sign-in.",
  "site.accounts.reset.factor": "Second factor",
  "site.accounts.reset.factorHint":
    "Emails a single-use link, valid 72 hours. A new second factor is enrolled at sign-in. The password stays.",
  "site.accounts.reset.effect":
    "Ends all of this account's sessions now. Its places in groups with a response role are suspended until a Workspace administrator of each workspace, or a Site administrator other than you, re-confirms them. If there is no other administrator, you can re-confirm and the audit records it.",
  "site.accounts.reset.actPassword": "Reset password",
  "site.accounts.reset.actFactor": "Reset second factor",
  "site.accounts.reset.donePassword":
    "Password reset. Every session has ended and a sign-in link was emailed.",
  "site.accounts.reset.doneFactor":
    "Second factor reset. Every session has ended and a sign-in link was emailed.",
  "site.accounts.reactivate.act": "Reactivate account",
  "site.accounts.reactivate.title": "Reactivate {name}?",
  "site.accounts.reactivate.body":
    "A new sign-in link, valid 72 hours, is emailed to set a password and enrol a second factor. The account is not a Site administrator, even if it was one.",
  "site.accounts.reactivate.suspended":
    "Places in groups with a response role stay suspended until a Workspace administrator of each workspace, or a Site administrator, re-confirms them.",
  "site.accounts.reactivate.done": "Account reactivated. A sign-in link was emailed.",
  "site.accounts.disable.act": "Disable account",
  "site.accounts.disable.title": "Disable {name}?",
  "site.accounts.disable.body":
    "Ends every session now. Groups are kept. Disabling removes Site administrator, and reactivating does not restore it.",
  "site.accounts.disable.lastAdministrator":
    "This account is the last Workspace administrator of {workspaces}. Appoint another there.",
  "site.accounts.disable.done": "Account disabled. Every session has ended.",
  "site.accounts.act.held":
    "Request sent. Waiting for another Site administrator. The request lasts 7 days.",
  "site.accounts.act.undeliverable":
    "Done, but QCMS could not deliver the sign-in link. Resend the link from this page.",
  "site.accounts.act.working": "Working",
  "site.accounts.blocked.lastDisable":
    "{person} is the last active Site administrator, who cannot be disabled.",
  "site.accounts.blocked.lastReset":
    "{person} is the last active Site administrator, whose sign-in cannot be reset here.",
  "site.accounts.blocked.own":
    "This is your own account. Change your password and second factor from My account.",
  "site.accounts.error.mailNotConfigured":
    "Email is not set up for this site, so no sign-in link can be sent.",
  "site.accounts.error.exists": "An account already uses that address.",
  "site.accounts.error.notFound": "No such account.",
  "site.accounts.error.busy":
    "Another change to this account is in progress. Try again in a moment.",
  "site.accounts.error.ownAccount": "You cannot do this to your own account.",
  "site.accounts.error.disabled": "That account is disabled. Reactivate it instead.",
  "site.accounts.error.notDisabled": "That account is not disabled.",
  "site.accounts.error.unclaimed":
    "That account has not been claimed yet, so there is nothing to reset. Resend the link instead.",
  "site.accounts.error.claimed": "That account is already claimed, so there is no link to resend.",
  "site.accounts.error.lastSiteAdministrator":
    "This is the last active Site administrator, and a site needs one.",
  "site.accounts.error.stepUpRequired": "Confirm your password and second factor first.",
  "site.accounts.error.stepUpFailed": "That password and code did not confirm you.",
  "site.accounts.error.stepUpLocked": "Too many attempts. Sign in again to try once more.",
  "site.accounts.error.requestPending":
    "A request for this is already waiting for another Site administrator.",
  "site.accounts.error.siteAdministratorsChanged":
    "The Site administrators changed while this was in progress. Try again.",
  "site.accounts.error.invalid": "Check the address and name, then try again.",
  "site.accounts.error.forbidden": "Only a Site administrator can do this.",
  "site.accounts.error.other": "That did not work. Try again.",
  "site.stepUp.intro": "Your password and a code from your second factor confirm that it is you.",
  "site.stepUp.needsApprover":
    "Needs another Site administrator's approval. The request lasts 7 days.",
  "site.stepUp.alone": "Your password and second factor are enough. The audit records it.",
  "site.stepUp.password": "Password",
  "site.stepUp.code": "Second factor code",
  "site.stepUp.codeHint": "6 digits",
  "site.stepUp.working": "Confirming",

  "site.administrators.title": "Site administrators",
  "site.administrators.intro":
    "Site administrators manage accounts, workspaces and site settings, and read no responses by the role. Promoting or demoting one asks for your password and second factor, and needs another Site administrator's approval where one could give it.",
  "site.administrators.loadFailed": "The Site administrators could not be read: {message}",
  "site.administrators.table": "Site administrators",
  "site.administrators.column.act": "Change",
  "site.administrators.blocked.last":
    "{person} is the last active Site administrator, who cannot be demoted.",
  "site.administrators.blocked.unclaimed": "Account not claimed yet",
  "site.administrators.blocked.disabled": "Account disabled",
  "site.administrators.promote.heading": "Promote an account",
  "site.administrators.promote.intro":
    "Find the account by name or address. Only an active, claimed account can be promoted.",
  "site.administrators.promote.search": "Find an account",
  "site.administrators.promote.searchHint": "Name or email address",
  "site.administrators.promote.find": "Find",
  "site.administrators.promote.none":
    "No account matches, or every match is already a Site administrator.",
  "site.administrators.promote.table": "Accounts that can be promoted",
  "site.administrators.promote.act": "Promote",
  "site.administrators.promote.title": "Confirm to promote {person}",
  "site.administrators.promote.confirm": "Promote {person}",
  "site.administrators.promote.body":
    "{person} becomes a Site administrator of the whole site. The role reads no responses.",
  "site.administrators.promote.done": "Done. Recorded in the Site audit.",
  "site.administrators.demote.act": "Demote",
  "site.administrators.demote.title": "Confirm to demote {person}",
  "site.administrators.demote.confirm": "Demote {person}",
  "site.administrators.demote.body":
    "{person} stops being a Site administrator. The account, and what it holds in workspaces, stay.",
  "site.administrators.demote.done": "Done. Recorded in the Site audit.",

  "site.requests.title": "Approval requests",
  "site.requests.intro":
    "Changes held for an approver. Site requests promote, demote, disable or reset a Site administrator. Workspace requests turn Second approval off, give somebody access they asked for themselves, or move a form. A held publish to production is approved on its form, not here. A request expires after 7 days.",
  "site.requests.noneMatching": "No request matches these filters.",
  "site.requests.unknownWorkspace": "a workspace that is no longer listed",
  "site.requests.requestedAt": "Requested",
  "site.requests.approveTitle": "Confirm to approve this request",
  "site.requests.filter.scope": "Where",
  "site.requests.kind.promote": "Make Site administrator",
  "site.requests.kind.demote": "Demote Site administrator",
  "site.requests.kind.disable": "Disable account",
  "site.requests.kind.reset": "Reset sign-in",
  "site.requests.kind.selfGrant": "Give themselves access",
  "site.requests.kind.secondApprovalOff": "Turn Second approval off",
  "site.requests.kind.moveForm": "Move a form",
  "site.requests.scope.site": "Site",
  "site.requests.scope.workspace": "Workspace",
  "site.requests.scope.workspaceNamed": "Workspace: {workspace}",
  "site.requests.blocked.own":
    "You made this request, so another Site administrator must approve it.",
  "site.requests.blocked.target":
    "You are the person this request is about, so another Site administrator approves it.",
  "site.requests.blocked.expired": "This request expired on {date} and can no longer be approved.",
  "site.requests.asked.promote": "{person} asked to make {target} a Site administrator.",
  "site.requests.asked.demote": "{person} asked to demote {target} from Site administrator.",
  "site.requests.asked.disable": "{person} asked to disable the account of {target}.",
  "site.requests.asked.reset": "{person} asked to reset sign-in for {target}.",
  "site.requests.asked.secondApprovalOff":
    "{person} asked to turn Second approval off in {workspace}.",
  "site.requests.asked.selfGrant":
    "{person} asked to give themselves access through {group} in {workspace}.",
  "site.requests.asked.moveForm": "{person} asked to move a form out of {workspace}.",
  "site.requests.status.pending": "Pending",
  "site.requests.status.approved": "Approved",
  "site.requests.status.rejected": "Rejected",
  "site.requests.status.expired": "Expired",
  "site.requests.status.lapsed": "Ended undecided",
  "site.requests.error.expired":
    "That request is more than 7 days old and can no longer be approved.",
  "site.requests.error.decided": "That request has already been decided.",
  "site.requests.error.notFound": "No such request.",

  "site.audit.title": "Site audit",
  "site.audit.intro":
    "Every account act, every Site administrator act, every workspace created and every change to the shared question library. An act that affected one workspace is also recorded in that workspace's audit.",
  "site.audit.note": "Site administrators only. Rows cannot be changed or deleted.",
  "site.audit.loadFailed": "The Site audit could not be read: {message}",
  "site.audit.none": "Nothing recorded yet.",
  "site.audit.noneMatching": "No row in the Site audit matches these filters.",
  "site.audit.table": "Site audit",
  /** The actor a row names when no person did the act, such as the sweep that expires a request. */
  "site.audit.system": "System",
  "site.audit.mirrored": "Also in {workspace} audit",
  "site.audit.mirroredUnnamed": "Also in a workspace audit",
  "site.audit.kind.account": "Accounts",
  "site.audit.kind.administrator": "Site administrators",
  "site.audit.kind.approval": "Approval requests",
  "site.audit.kind.library": "Shared question library",
  "site.audit.kind.logo": "Logo takedowns",
  "site.audit.kind.workspace": "Workspaces",

  "site.workspaces.title": "Workspaces",
  "site.workspaces.new": "New workspace",
  "site.workspaces.intro":
    "Name the workspace and its first Workspace administrator. It opens with four starter groups and no people in them.",
  "site.workspaces.name": "Workspace name",
  "site.workspaces.firstAdministrator": "First Workspace administrator",
  "site.workspaces.firstAdministratorHint":
    "The email address of an active, claimed account. Keep your own to administer it yourself.",
  "site.workspaces.note": "The stored identifier is made from the name and never changes.",
  "site.workspaces.create": "Create workspace",
  "site.workspaces.working": "Creating",
  "site.workspaces.created": "Workspace {name} created.",
  "site.workspaces.starter.heading": "Starter groups",
  "site.workspaces.starter.intro":
    "It starts with these four access groups and no people in them. They are ordinary groups: rename, change or delete any of them.",
  "site.workspaces.starter.group": "Group",
  "site.workspaces.starter.roles": "Roles",
  "site.workspaces.starter.environments": "Environments",
  "site.workspaces.starter.noEnvironment": "No environment set",
  "site.workspaces.starter.loadFailed":
    "The starter groups could not be read. Open Access groups to see them.",
  "site.workspaces.checklist.heading": "Next steps",
  "site.workspaces.checklist.members": "Add people in Members",
  "site.workspaces.checklist.groups": "Put people in the starter groups in Access groups",
  "site.workspaces.checklist.settings": "Decide on Second approval in Settings",
  "site.workspaces.error.noAccount": "No account has that address.",
  "site.workspaces.error.notClaimed": "That account is disabled or not yet claimed.",
  "site.workspaces.error.slugTaken":
    "A workspace already uses an identifier made from that name. Choose another name.",
  "site.workspaces.error.invalid":
    "Enter a name, and a valid email address for the first Workspace administrator.",
  "forms.error.appearanceLocked":
    "This workspace's appearance is locked, so a form's appearance cannot change. A Workspace administrator or a Site administrator can clear the lock in workspace Settings.",
  "forms.error.appearanceContrast":
    "Some colour pairs do not reach their minimum contrast, so this appearance was not saved.",
  "forms.error.invalidAppearance": "That appearance is not one the API accepts.",

  "appearance.drawer.heading": "Theme",
  "appearance.rail.expand": "Expand theme",
  /** The one reason every disabled control in the drawer points at, and who can clear it. */
  "appearance.locked":
    "Locked by your workspace. A Workspace administrator can unlock it in Settings.",
  "appearance.theme": "Theme",
  "appearance.theme.deployment": "Default",
  "appearance.theme.ownColours": "Custom",
  "appearance.theme.deployment.hint": "Pick a theme to change the rest.",
  "appearance.face": "Font",
  "appearance.brandName": "Brand name (optional)",
  "appearance.brandName.placeholder": "Shown before the form name",
  "appearance.face.system": "System default",
  "appearance.textSize": "Text size",
  "appearance.textSize.presets": "Text size preset",
  "appearance.textSize.small": "Small",
  "appearance.textSize.medium": "Medium",
  "appearance.textSize.large": "Large",
  /** A state the value puts the control in, so pressing it moves focus to the field. */
  "appearance.textSize.custom": "Custom",
  "appearance.textSize.unit": "px",
  "appearance.textSize.decrease": "Decrease text size",
  "appearance.textSize.increase": "Increase text size",
  "appearance.textSize.bounds": "{min} to {max} px, before the respondent's own scale.",
  "appearance.textSize.empty": "Enter a text size.",
  "appearance.textSize.notANumber": "Enter a whole number of pixels.",
  "appearance.textSize.belowFloor": "16 px is the smallest size respondents can be given.",
  "appearance.textSize.aboveCap": "24 px is the largest base size.",
  "appearance.textSize.cap": "Up to {cap} px at {scale}% zoom.",
  "appearance.density": "Density",
  "appearance.density.compact": "Compact",
  "appearance.density.comfortable": "Comfortable",
  "appearance.density.spacious": "Spacious",
  "appearance.corners": "Corners",
  "appearance.corners.sharp": "Sharp",
  "appearance.corners.subtle": "Subtle",
  "appearance.corners.rounded": "Rounded",
  "appearance.corners.pill": "Pill",
  "appearance.progress": "Progress",
  "appearance.progress.sideRail": "Side rail",
  "appearance.progress.topIndicator": "Top indicator",
  "appearance.progress.none": "None",
  "appearance.status.idle": "Changes save automatically.",
  "appearance.status.saving": "Saving...",
  "appearance.status.saved": "Saved to the draft.",
  "appearance.status.failed": "Not saved.",
  "appearance.reset": "Reset to default",
  "appearance.reset.title": "Reset to the Default theme?",
  "appearance.reset.body":
    "This form loses its own colours, font, text size, density, corners and progress setting.",
  "appearance.reset.confirm": "Reset",
  "appearance.reset.cancel": "Cancel",
  "appearance.mode.light": "Light mode",
  "appearance.mode.dark": "Dark mode",
  "appearance.mode.lightHighContrast": "Light, high contrast",
  "appearance.mode.darkHighContrast": "Dark, high contrast",
  "appearance.contrastFailure":
    "{foreground} on {background} in {mode} reaches {ratio}:1, short of {required}:1.",

  "appearance.derive.heading": "From your website",
  "appearance.import.open": "Import theme...",
  "appearance.import.or": "or",
  "appearance.import.review": "Review the imported theme",
  "appearance.import.step": "Step {step} of 2",
  "appearance.import.back": "Back",
  "appearance.import.mode": "Mode",
  "appearance.derive.logo": "Logo",
  "appearance.edit.open": "Edit theme...",
  "appearance.edit.title": "Edit theme",
  "appearance.edit.cancel": "Cancel",
  "appearance.edit.done": "Done",
  "appearance.import.logo.current": "Showing the theme's logo.",
  "appearance.import.logo.replace": "Replace...",
  "appearance.import.logo.remove": "Remove",
  "appearance.import.logo.restore": "Restore logo",
  "appearance.import.logo.site": "Showing the logo found on the site.",
  "appearance.import.logo.own": "Showing the logo you uploaded.",
  "appearance.import.logo.none": "No logo. The header shows the name only.",
  "appearance.import.logo.upload": "Upload a logo...",
  "appearance.import.logo.help":
    "PNG, JPEG or SVG, up to {limit}. An SVG is saved as a PNG. A PNG or JPEG can be up to {side} px on a side. It shows up to 28 px tall, so one 56 px or taller stays sharp.",
  "appearance.import.logo.uploading": "Uploading...",
  "appearance.import.mode.light": "Light",
  "appearance.import.mode.dark": "Dark",
  "appearance.import.title": "Import a theme",
  "appearance.import.use": "Use this look",
  "appearance.derive.label": "From a website",
  "appearance.derive.placeholder": "https://www.example.org",
  "appearance.derive.hint": "Reads one page for its colours, heading font and logo.",
  "appearance.derive.get": "Get theme",
  "appearance.derive.working": "Reading the site",
  "appearance.derive.found": "Colours",
  "appearance.derive.row.accent": "Buttons and highlights",
  "appearance.derive.row.page": "Background",
  "appearance.derive.row.ink": "Text",
  "appearance.derive.row.face": "Heading font",
  "appearance.derive.row.tint": "Page tint",
  "appearance.derive.row.logo": "Logo",
  "appearance.derive.logo.found": "Taken from the site",
  "appearance.derive.logo.none": "None found",
  "appearance.derive.on": "On",
  "appearance.derive.off": "Off",
  "appearance.derive.stored": "Nothing from the site is stored except these values and the logo.",
  "appearance.derive.corrections.one": "One colour was moved so it stays readable.",
  "appearance.derive.corrections.other": "{count} colours were moved so they stay readable.",
  "appearance.derive.correction": "{role}: {from} became {to} in {mode}.",
  "appearance.derive.role.primary": "Main buttons",
  "appearance.derive.role.secondary": "Secondary buttons",
  "appearance.derive.role.danger": "Remove buttons",
  "appearance.derive.role.background": "Background",
  "appearance.derive.role.text": "Text",
  "appearance.derive.role.text-muted": "Help text",
  "appearance.derive.role.border-strong": "Field borders",
  "appearance.derive.role.focus-ring": "Focus outline",
  "appearance.derive.role.danger-fg": "Error messages",
  "appearance.derive.role.info-fg": "Information messages",
  "appearance.derive.role.success-fg": "Success messages",
  "appearance.derive.role.warning-fg": "Warning messages",
  "appearance.derive.tintDropped":
    "The page tint was left off where it would have made text harder to read.",
  "appearance.derive.candidates": "Other button colours from the site",
  "appearance.derive.faceCandidates": "Font",
  "appearance.derive.face.exact": "{site} is available, so the heading font is {face}.",
  "appearance.derive.face.nearest": "{site} is not available. The closest font is {face}.",
  "appearance.derive.face.chosen": "The heading font is {face}.",
  "appearance.derive.hexOf": "{role} as hex",
  "appearance.derive.adjust": "Adjust",
  "appearance.derive.adjust.done": "Done adjusting",
  "appearance.derive.adjust.hint":
    "Nothing is saved until you choose Done at the foot of the drawer.",
  "appearance.image.heading": "From a screenshot",
  "appearance.image.also": "or paste or drop one here",
  "appearance.image.headingAlone": "From a screenshot of your site",
  "appearance.image.alone": "Paste or drop a screenshot of your site",
  "appearance.image.found": "Colours",
  "appearance.image.hint":
    "Paste with Ctrl+V, drop an image here, or choose one. PNG, JPEG or WebP, up to {size} MB.",
  "appearance.image.choose": "Choose an image",
  "appearance.image.reading": "Reading the image",
  "appearance.image.unsupported": "That image is not a PNG, a JPEG or a WebP.",
  "appearance.image.tooLarge": "That image is too large. Try one under 8 MB.",
  "appearance.image.unreadable": "That image could not be read. Try another one.",
  "appearance.image.noColour": "That image holds no colour a theme could start from.",
  "appearance.derive.failed": "That did not work: {message}",
  "appearance.derive.discard": "Discard this look",
  "appearance.derive.notSaved": "Not saved",
  "appearance.derive.notSaved.hint":
    "This look is in the draft only. Save it as a workspace theme to offer it to every form here.",
  "appearance.themeSave": "Save as workspace theme",
  "appearance.themeSave.label": "Theme name",
  "appearance.themeSave.save": "Save theme",
  "appearance.themeSave.saving": "Saving",
  "appearance.themeSave.saved": "{name} is a workspace theme now.",
  "appearance.themeSave.cancel": "Cancel",
  "appearance.themeSave.failed": "That did not work: {message}",

  "themes.heading": "Appearance",
  "themes.lock": "Lock appearance",
  "themes.lock.on": "On",
  "themes.lock.off": "Off",
  "themes.lock.help": "While it is on, no form in this workspace can change its appearance.",
  "themes.lock.needs": "Needs Workspace administrator.",
  "themes.lock.set": "Appearance is locked for this workspace.",
  "themes.lock.cleared": "Appearance is unlocked for this workspace.",
  "themes.list": "Workspace themes",
  "themes.needs": "Needs Edit forms.",
  "themes.empty": "This workspace has no themes yet.",
  "themes.unavailable": "Themes are not available to you in this workspace.",
  "themes.create.note": "A theme is saved from a form's Appearance drawer in the assistant.",
  "themes.source": "From {host}",
  "themes.logo.none": "No logo",
  "themes.logo.set": "Logo set",
  "themes.logo.change": "Change logo",
  "themes.logo.input": "Logo image for {name}",
  "themes.logo.uploaded": "Logo saved to the theme.",
  "themes.logo.error.malformed": "That file could not be read. Pick the image again.",
  "themes.logo.error.empty": "That file is empty. Pick an image.",
  "themes.logo.error.notRaster": "Use a PNG, JPEG or SVG for the logo.",
  "themes.logo.error.svg": "That SVG could not be drawn. Save the logo as a PNG instead.",
  "themes.logo.error.unsupported":
    "That image type is not accepted. Save the logo as a non-interlaced PNG or a JPEG.",
  "themes.logo.error.tooLarge": "That image is over {limit}. Save a smaller one.",
  "themes.logo.error.tooManyPixels":
    "That image has too many pixels. Scale it down to {side} px on a side at most.",
  "themes.logo.error.takenDown":
    "A Site administrator took this image down, so it cannot be uploaded again.",
  "themes.logo.error.unknown": "That logo is no longer stored. Upload the image again.",
  "themes.rename": "Rename",
  "themes.rename.label": "Theme name",
  "themes.rename.save": "Save name",
  "themes.rename.cancel": "Cancel",
  "themes.renamed": "Renamed to {name}.",
  "themes.delete": "Delete",
  "themes.delete.confirm": "Delete {name}? Forms already using it keep the look they copied.",
  "themes.delete.yes": "Delete theme",
  "themes.delete.no": "Keep it",
  "themes.deleted": "Theme deleted.",
  "themes.gone": "That theme is no longer in this workspace.",
  "themes.error.nameTaken": "This workspace already has a theme with that name. Pick another one.",
  "themes.error.invalid": "That theme could not be read. Check the values and try again.",
  "themes.derive.error.refused":
    "That address could not be read for a theme. Check it is a public https page and try again.",
  "themes.derive.error.nothingFound":
    "That page was read, but it declares no colour a theme could start from.",
  "themes.failed": "That did not work: {message}",
} as const;

export type MessageKey = keyof typeof messages;

/** Pass both typed plural keys so missing forms fail at build time. Locales with more forms need a wider Intl.PluralRules selection here. */
export function tPlural(
  one: MessageKey,
  other: MessageKey,
  count: number,
  params?: Readonly<Record<string, string | number>>,
): string {
  return t(count === 1 ? one : other, { ...params, count });
}

export function t(key: MessageKey, params?: Readonly<Record<string, string | number>>): string {
  const template: string = messages[key];
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}
