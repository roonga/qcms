/** Auth refusals must stay opaque across every screen to prevent enumeration. Recovery copy must never promise redisplay: only regeneration can produce another set. */

export const messages = {
  /** Name the rail subject without repeating the navigation role a screen reader already announces. */
  "rail.sections": "{subject} sections",

  "filters.title": "Filters",
  "filters.active": "{count, plural, one {{count} active} other {{count} active}}",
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

  "app.title": "{product}",
  "app.description": "Author questionnaires, publish forms, and review responses.",

  /** Put the page name first because tab strips truncate the right; keep the product name for bookmarks and history. */
  "app.pageTitle": "{page} - {product}",
  /** Name the form, not its id: the read behind the name is the one the screen already makes. */
  "title.formSection": "{section}: {subject}",
  "title.workspaceSection": "{section}: {workspace}",
  "title.builder": "Assistant: {subject}",

  /** The admin requires JavaScript; name enabling it and reloading as the actionable remedy. */
  "requiresJs.title": "JavaScript is required",
  "requiresJs.body":
    "{product} needs JavaScript to run. Turn on JavaScript in your browser settings, then reload this page.",

  /** Offer the reload rather than taking it: a replacement worker must not interrupt an edit in progress. */
  "appUpdate.available": "A new version of {product} is available.",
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
    "{product} could not confirm which environment this tab is showing, so nothing changed. Reload to try again.",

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
  "shell.mode.builder.exit": "Exit the assistant",
  "shell.mode.builder.exitText": "Exit",
  "shell.mode.builder.announce": "Assistant.",
  "shell.leave.title": "Leave Operations?",
  "shell.leave.goes": "This link opens {area}, outside Operations.",
  "shell.leave.environment":
    "The {environment} environment you selected in Operations does not apply there.",
  "shell.leave.environmentUnknown":
    "The environment you selected in Operations does not apply there.",
  "shell.leave.area.elsewhere": "another part of {product}",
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
  "shell.error.title": "Could not load this screen",
  "shell.error.body": "{product} could not be reached, or it answered with an error.",
  "shell.error.retry": "Try again",

  "notFound.title": "This page could not be found",
  "notFound.body": "The address may be mistyped, or the page may have moved.",
  "notFound.home": "Go to the start page",

  /** Missing grants and missing data must remain indistinguishable in table cells. */
  "operations.table": "Forms you have access to",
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
  "operations.loading": "Loading the forms you have access to…",

  "operations.environmentUnknown":
    "Could not load the environment list, so these forms cannot be shown for one. Reload to try again.",
  "operations.loadFailed": "Could not load the forms. {message}",
  "operations.empty.title": "No forms to show here",
  "operations.empty.body":
    "You do not have access to any form in this environment. Ask a Workspace administrator of the workspace you need to add you to one of its access groups.",
  "operations.empty.filtered": "No forms match these filters.",
  "operations.filter.search": "Search",
  "operations.filter.searchHint": "Search by title or short name.",
  "operations.filter.intake": "Availability",
  "operations.filter.intakeAll": "Any",
  "operations.filter.sort": "Sort by",
  "operations.filter.sort.slug-asc": "Short name, A to Z",
  "operations.filter.sort.slug-desc": "Short name, Z to A",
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

  "signIn.title": "Sign in to {product}",
  "signIn.email": "Email",
  "signIn.password": "Password",
  /** Wrong password, unknown email, wrong TOTP and wrong recovery code must share one failure message. */
  "signIn.error": "Those details did not match. Please try again.",
  "signIn.throttled": "Too many attempts. Please try again later.",
  "signIn.expired": "Your session expired. Please sign in again.",

  /** Explain why a provisioning password must change without exposing operator commands or variable names to the administrator. */
  "forcedPassword.title": "Choose your own password",
  "forcedPassword.intro":
    "This account's password was set for you, so it is temporary. Choose one only you know before you continue.",
  "forcedPassword.current": "Temporary password",
  "forcedPassword.new": "New password",
  "forcedPassword.confirm": "Confirm new password",
  /** Specific mismatch feedback discloses only submitted values, not account state. */
  "forcedPassword.mismatch": "The two new passwords did not match. Please type them again.",

  /** The emailed single-use link lands here; the person has no password yet, only the link. */
  "claim.title": "Set up your sign-in",
  "claim.intro":
    "You opened your emailed sign-in link. It works once, for 72 hours. Set your password, then set up two-step verification.",
  /** One screen, four states: the link says which act sent it, and the copy follows that. */
  "claim.resetTitle": "Set a new password",
  "claim.resetIntro":
    "Your password was reset. Choose a new one, then set up two-step verification. This link works once, for 72 hours.",
  "claim.factorTitle": "Set up two-step verification again",
  "claim.factorIntro":
    "Your two-step verification was reset. Confirm the password you already have, then set up a new authenticator app. This link works once, for 72 hours.",
  "claim.reactivatedTitle": "Set up your sign-in again",
  "claim.reactivatedIntro":
    "Your account has been reactivated. Set a new password, then set up two-step verification. This link works once, for 72 hours.",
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

  "enroll.title": "Set up two-step verification",
  "enroll.intro":
    "Scan this code with your authenticator app, then enter the six-digit code it shows.",
  "enroll.manualLabel": "Setup key (use this if you cannot scan the code)",
  "enroll.codeLabel": "Six-digit code from your app",
  "enroll.copyKey": "Copy setup key",
  "enroll.keyCopied": "Setup key copied.",
  "enroll.keyCopyFailed":
    "Could not copy automatically. Select the key above and copy it yourself.",
  "enroll.replaceTitle": "Set up your new authenticator app",
  "enroll.replaceIntro":
    "Scan this code with the app you want to use from now on, then enter the six-digit code it shows and your password. The app you use now keeps working until you do, so nothing is lost if you stop here.",
  "enroll.replacePasswordLabel": "Your password",
  "enroll.replacePasswordDescription":
    "Needed only to create your new recovery codes. The code above is what switches the app, so a wrong password costs you only the new codes: the ones you saved before keep working, and you can ask for a new set from My account.",

  "recovery.title": "Save your recovery codes",
  "recovery.intro":
    "Each code signs you in once if you lose your authenticator. This is the only time they are shown.",
  "recovery.listLabel": "Recovery codes",
  /** Both absent and denied clipboard access require the same manual-copy remedy; do not expose browser jargon. */
  "recovery.copy": "Copy codes",
  "recovery.copied": "Codes copied.",
  "recovery.copyFailed":
    "Could not copy automatically. Select the codes above and copy them yourself.",
  "recovery.confirm": "I have saved these codes",

  "challenge.title": "Two-step verification",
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
  "settings.lostFactor":
    "Lost your authenticator app? A Site administrator can reset your sign-in.",
  "settings.passwordTitle": "Change password",
  "settings.passwordIntro":
    "Changing your password signs you out everywhere else, on every device.",
  "settings.currentPassword": "Current password",
  "settings.newPassword": "New password",
  "settings.passwordChanged": "Password changed. You have been signed out everywhere else.",
  /** Breach-corpus feedback may be specific because it says nothing about the account. */
  "settings.passwordCompromised":
    "That new password appears in public breach data, so it was not accepted. Choose a different password.",
  "settings.twoFactorTitle": "Two-step verification",
  "settings.twoFactorOn": "Two-step verification is set up for this account.",
  "settings.twoFactorOff": "Two-step verification is not set up for this account.",
  "settings.recoveryCodesTitle": "Recovery codes",
  "settings.recoveryCodesIntro":
    "Your saved codes cannot be shown again. If you have lost them, generate a new set: the codes you have now will stop working.",
  "settings.recoveryCodesPassword": "Your password",
  /** The same, where the codes call was throttled rather than refused. */
  "settings.recoveryCodesAfterReplaceThrottled":
    "Your new authenticator app is in place. Too many requests came in just then, so no new recovery codes were created: the codes you saved before still work, and you can generate a new set here in a moment.",
  /** After a replacement whose password was wrong: the factor did change, only the codes did not. */
  "settings.recoveryCodesAfterReplace":
    "Your new authenticator app is in place. Your password did not match, so no new recovery codes were created: the codes you saved before still work, and you can generate a new set here.",
  "settings.recoveryCodesAction": "Generate new recovery codes",
  /** The rule is stated where a password is chosen, so a refusal is never the first the operator hears of it. */
  "settings.passwordRules":
    "Use at least {min} characters and a password you have not used elsewhere. Passwords found in public breach data are refused.",
  "settings.twoFactorReplaceIntro":
    "Switch this account to a new authenticator app, for a new phone or a new app. The app you use now keeps working until you enter a code from the new one, and you then get a new set of recovery codes.",
  "settings.twoFactorReplaceAction": "Change authenticator app",
  "settings.goToPassword": "Change your password",
  "settings.goToTwoFactor": "Manage two-step verification",
  "settings.sessionsTitle": "Sessions",
  "settings.sessionsIntro": "Signs this account out everywhere except here.",
  "settings.sessionsAction": "Sign out other sessions",
  "settings.sessionsSignedOut": "This account was signed out everywhere except here.",

  /** Confirmations teach immutable versions and permanent IDs; refusal copy names the rule and remedy without blaming the author. */
  "questions.title": "Questions",
  "questions.new": "New question",

  "questions.filter.search": "Search",
  "questions.filter.searchHint": "Search by short name or question text.",
  "questions.filter.status": "Status",
  "questions.filter.statusAll": "Any status",
  "questions.filter.type": "Type",
  "questions.filter.typeAll": "Any type",
  "questions.filter.clear": "Clear filters",

  "questions.table.label": "Question library",
  "questions.paging": "Question library pages",
  "questions.total": "{count, plural, one {{count} question} other {{count} questions}}",
  "questions.open": "Open question {questionId}",
  "questions.column.id": "Question ID",
  "questions.column.label": "Label",
  "questions.column.type": "Type",
  "questions.column.typeUnknown": "Unknown",
  "questions.column.version": "Latest",
  "questions.column.status": "Status",
  "questions.column.created": "Created",

  "questions.empty.title": "No questions yet",
  "questions.empty.body": "Create a question, then publish it so you can add it to a form.",
  "questions.empty.filtered": "No question matches this search.",

  "questions.status.draft": "Draft",
  "questions.status.published": "Published",
  "questions.status.deprecated": "Retired",

  "questions.type.shortText": "Short answer",
  "questions.type.longText": "Longer answer",
  "questions.type.number": "Number",
  "questions.type.date": "Date",
  "questions.type.boolean": "Yes or no",
  "questions.type.singleChoice": "Choose one",
  "questions.type.multiChoice": "Choose several",

  "questions.create.title": "New question",
  "questions.create.slug": "Short name",
  "questions.create.slugHint":
    "Lower-case words joined by hyphens, like at-fault-accident. It cannot be changed later.",
  "questions.create.id": "Question ID",
  "questions.create.idPending": "Enter a short name to see the question's ID.",
  "questions.create.idNote": "Made from the short name. It never changes.",
  "questions.create.type": "Type",
  "questions.create.typeNote":
    "You cannot change the type later. For a different type, create a new question.",
  "questions.create.submit": "Create draft",
  "questions.create.submitting": "Creating the draft…",
  "questions.create.publish": "Create and publish",
  "questions.create.publishing": "Creating and publishing…",
  "questions.create.publishTitle": "Create and publish version 1?",
  "questions.create.publishBody":
    "Once published, forms can use it. To make changes later, you create version 2. Forms using version 1 will not change.",
  "questions.create.publishConfirm": "Create and publish",
  "questions.create.publishRefused":
    "Saved as a draft but not published. Publish it here when it is ready.",

  "questions.create.manualModel":
    "This page does not save automatically. Leaving it discards what you have written.",

  "questions.editor.label": "Label",
  "questions.editor.help": "Help text",
  "questions.editor.required": "An answer is required",
  "questions.editor.consent": "Must be agreed to",
  "questions.editor.consentNote":
    "Respondents see one checkbox they must tick to continue. Only agreement is saved. To record a No, use a Yes or no question.",
  "questions.editor.save": "Save draft",
  "questions.editor.saving": "Saving…",
  "questions.editor.manualModel":
    "This page does not save automatically. Leaving it discards unsaved changes.",
  "questions.editor.saved": "Draft saved.",
  "questions.editor.constraints": "Answer limits",
  "questions.editor.frozen": "This version cannot be edited. Create a new version to make changes.",

  "questions.constraint.minLength": "Fewest characters",
  "questions.constraint.maxLength": "Most characters",
  "questions.constraint.pattern": "Pattern",
  "questions.constraint.patternHint":
    "A regular expression the answer must match. Only a safe subset is allowed.",
  "questions.constraint.patternSample": "Sample answer to try",
  "questions.constraint.patternMatch": "The sample matches this pattern.",
  "questions.constraint.patternNoMatch": "The sample does not match this pattern.",
  "questions.constraint.patternUnreadable": "This is not a readable expression yet.",
  /** HTML pattern compilation has stricter syntax; offer equivalent normalized text before persistence. */
  "questions.constraint.patternVSuggestion":
    "Browsers read a pattern more strictly than this and ignore this one, so it is not checked while typing. Written as {suggestion}, it works in every browser.",
  "questions.constraint.patternVUnsafe":
    "Browsers read a pattern more strictly than this and ignore this one, so answers are not checked while typing. They are still checked when the step is submitted.",
  "questions.constraint.format": "Checked format",
  "questions.constraint.formatHint":
    "Sets the pattern, length and message for you. You can edit them after.",
  "questions.constraint.formatPlaceholder": "Choose a format",
  "questions.constraint.formatExample": "Accepts values like {example}.",
  "questions.constraint.formatApply": "Use this format",
  "questions.constraint.formatApplied":
    "{label} applied: Pattern and Most characters are filled in, and its message is under Validation messages.",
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
  "questions.constraint.decimalPlacesHint": "Up to six. Setting it clears Whole numbers only.",
  "questions.constraint.earliest": "Earliest date",
  "questions.constraint.latest": "Latest date",
  /** Each bound's controls repeat, so every name carries the end it belongs to or the two ends are indistinguishable. */
  "questions.constraint.boundControl": "{bound}: {control}",
  "questions.constraint.boundMode": "How it is set",
  "questions.constraint.boundModeNone": "No limit",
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
  "questions.constraint.boundHint": "Dates set from today update every day.",
  /** Engine refusals that land on a constraint field. One code reads differently per question type. */
  "questions.issue.dateMinAboveMax": "The earliest date must not be after the latest date.",
  "questions.issue.numberMinAboveMax": "The smallest value must not be above the largest value.",
  "questions.issue.dateOffsetZero": "Enter a number other than 0, or choose Today.",
  "questions.issue.dateOffsetAboveCap": "That is too far from today.",
  "questions.issue.boundExceedsDecimalPlaces":
    "This value has more digits after the decimal point than Decimal places allows.",
  "questions.issue.decimalPlacesWithInteger":
    "Decimal places cannot be combined with Whole numbers only. Clear one of them.",
  "questions.issue.minLengthAboveMaxLength": "Fewest characters must not be above Most characters.",
  "questions.issue.minSelectedAboveMaxSelected":
    "Fewest selections must not be above Most selections.",
  "questions.issue.minSelectedAboveOptionCount":
    "Fewest selections is more than the options that can be selected together.",
  "questions.issue.maxSelectedAboveOptionCount":
    "Most selections is more than the options that can be selected together.",
  "questions.constraint.minSelected": "Fewest selections",
  "questions.constraint.maxSelected": "Most selections",

  /** Default constraint messages and boolean labels mirror respondent copy across the BFF boundary. Change both copies together or the placeholder promises wording respondents never see. */
  "questions.editor.messages": "Validation messages",
  "questions.message.note": "Optional. Leave blank to use the default shown.",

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
  "questions.message.label.exclusive": "Message when an only-answer option is picked with others",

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
    "Required. Write it in the respondent's words, like “I agree to the terms of service”.",
  "questions.consentLabel.yes": "Wording beside the checkbox",
  "questions.booleanLabel.note":
    "Optional. Leave blank to show Yes or No. Answers are still saved as Yes or No.",
  "questions.booleanLabel.yes": "Yes label",
  "questions.booleanLabel.no": "No label",
  "questions.booleanLabel.defaultYes": "Yes",
  "questions.booleanLabel.defaultNo": "No",

  /** Rail labels must reuse their panel names; digests are catalog phrases so translations can reorder bounds. */
  "questions.panel.content": "Content",
  "questions.panel.contentRequired": "Required",
  "questions.panel.contentConsent": "Must be agreed to",
  "questions.panel.contentOptional": "Optional",
  "questions.panel.optionsDigest": "{count, plural, one {{count} option} other {{count} options}}",
  "questions.panel.messagesDigest":
    "{count, plural, one {{count} message} other {{count} messages}}",
  "questions.panel.constraintsNone": "None set",
  "questions.panel.consentLabelNone": "Not written yet",
  "questions.panel.constraintMin": "min {value}",
  "questions.panel.constraintMax": "max {value}",

  "questions.panel.constraintFrom": "from {value}",
  "questions.panel.constraintTo": "to {value}",
  "questions.panel.constraintBoundToday": "today",
  "questions.panel.constraintBoundBefore": "{interval} before today",
  "questions.panel.constraintBoundAfter": "{interval} after today",
  "questions.panel.constraintUnitDays": "{count, plural, one {{count} day} other {{count} days}}",
  "questions.panel.constraintUnitMonths":
    "{count, plural, one {{count} month} other {{count} months}}",
  "questions.panel.constraintUnitYears":
    "{count, plural, one {{count} year} other {{count} years}}",
  "questions.panel.constraintPattern": "pattern",
  "questions.panel.constraintInteger": "whole numbers",
  "questions.panel.constraintDecimalPlaces":
    "{count, plural, one {{count} decimal place} other {{count} decimal places}}",

  "questions.panel.previewDigest": "As a respondent sees it",

  "questions.options.legend": "Options",
  "questions.options.note": "Tip: paste a list, one option per line, to add several at once.",
  "questions.options.headLabel": "Label",
  "questions.options.headId": "ID",
  "questions.options.idPending": "Pending",
  "questions.options.idPendingTitle": "The ID is made when you name the option.",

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
  "questions.options.pasted":
    "{count, plural, one {{count} option added from the pasted list.} other {{count} options added from the pasted list.}}",
  "questions.options.errorFor": "Option {position}: {message}",

  "questions.options.headStandsAlone": "Only answer",
  "questions.options.standsAlone": "{row} is an only answer",
  "questions.options.standsAloneNote":
    "Use this for an option like “None of these”. Picking it clears the others. It moves to the end of the list.",
  "questions.options.standsAloneMoved": "{row} is now an only answer, moved to the end.",
  "questions.options.standsAloneCleared": "{row} is no longer an only answer.",

  "questions.preview.title": "Preview",
  "questions.preview.note": "This is what respondents see. Nothing you type here is saved.",
  "questions.preview.unavailable": "Could not show the preview. {message}",
  /** Preview compiles stored content and cannot show unsaved edits. */
  "questions.preview.stale": "Save to see your latest changes here.",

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
  "questions.detail.slug": "Short name",
  "questions.detail.type": "Type",
  "questions.detail.created": "Created",

  "questions.detail.deprecatedNote":
    "This version is retired. Published forms keep it in the steps where they have it, but no form can add it anywhere new, including a draft that has not published it yet.",

  "questions.rail.digest":
    "{count, plural, one {{count} version, v{version} published} other {{count} versions, v{version} published}}",
  "questions.rail.digestNone":
    "{count, plural, one {{count} version, none published} other {{count} versions, none published}}",

  "questions.rail.panels": "Editor panels",
  "questions.rail.question": "Question",
  "questions.rail.issues": "{count, plural, one {{count} issue} other {{count} issues}}",

  "questions.action.publish": "Publish version {version}",
  "questions.action.newVersion": "New version",
  "questions.action.deprecate": "Retire version {version}",
  "questions.action.cancel": "Cancel",
  "questions.confirm.publishTitle": "Publish version {version}?",
  "questions.confirm.publishBody":
    "Once published, forms can use it. Later changes go in version {next}, and forms using this one will not change.",
  "questions.confirm.publishConfirm": "Publish",
  "questions.confirm.newVersionTitle": "Create version {next}?",
  "questions.confirm.newVersionBody":
    "Version {next} starts as a copy of version {version}. Forms keep using version {version} until you switch them.",
  "questions.confirm.newVersionConfirm": "Create draft",
  "questions.confirm.deprecateTitle": "Retire version {version}?",
  "questions.confirm.deprecateBody":
    "Published forms keep using it in the steps where they have it, and their answers are not affected. No form can add it anywhere new, and that includes a draft that added it but has not published yet: it has to choose another version before it can publish. Nothing is deleted.",
  "questions.confirm.deprecateConfirm": "Retire",

  "questions.error.invalidId": "That is not a valid question ID.",
  "questions.error.invalidDefinition": "This draft has problems. See the fields below.",
  "questions.error.idMismatch": "This draft belongs to a different question. Reload the page.",
  "questions.error.idReused": "That short name was used before. Choose another.",
  "questions.error.slugTaken": "Another question already uses that short name.",
  "questions.error.notFound": "That question does not exist.",
  "questions.error.versionNotFound": "That version does not exist.",
  "questions.error.versionImmutable":
    "This version cannot be edited. Create a new version to change it.",
  "questions.error.invalidVersionState": "You cannot do that to this version.",
  "questions.error.unauthorized": "Your session is no longer valid. Sign in again.",
  "questions.error.rateLimited": "Too many requests just now. Try again shortly.",
  "questions.error.internal": "Something went wrong. Try again.",
  "questions.error.unknown": "Something went wrong ({code}). Try again.",
  "questions.error.listFailed": "Could not load the library. {message}",

  /** Copy must teach that a question version changes on a form only by hand, forward-only targets, set equality versus containment, and deployment-dependent challenges; none may imply protection or upgrades the API does not provide. */
  "forms.title": "Forms",
  "forms.mode.label": "How to edit this form",
  "forms.mode.hand": "Editor",
  "forms.mode.builder": "Assistant",
  "forms.new": "New form",

  "builder.newForm": "New form",
  "builder.new.introHeading": "Describe the form to the assistant",
  "builder.new.intro":
    "Say what the form is for and what it should ask. The assistant drafts it and shows a card for you to confirm; nothing is created until you do. The preview appears here once the form exists.",
  "builder.new.back": "Back to New form",
  "builder.heading": "Assistant: {name}",
  "builder.publish": "Publish",
  "builder.panes": "Builder panes",
  "builder.pane.assistant": "Assistant",
  "builder.pane.preview": "Preview",
  "builder.pane.width": "Pane width",
  "builder.assistant.subject": "Editing {name}",
  "builder.assistant.subjectNew": "Creating a new form",
  "builder.assistant.empty":
    "Say what this form should ask. The assistant edits the draft, and a card asks you to confirm anything it cannot undo.",
  "builder.assistant.emptyNew":
    "Describe the form you need: what it is for and what it should ask. The assistant drafts it, and nothing is created until you confirm.",
  "builder.assistant.emptyNoDraft":
    "No draft is open. Ask about version {version} or to publish it. A change you ask for starts a new draft from version {version}.",
  "builder.preview.empty": "The draft's preview appears here.",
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
  "builder.edit.undoFailed": "Could not undo this edit. {message}",
  "builder.edit.failed": "Could not apply this edit. {message}",
  "builder.edit.notRun": "An earlier edit was not applied, so this one was not tried.",
  "builder.edit.listLabel": "Edits the assistant applied",
  "builder.edit.announce.applied": "The assistant's edits are in the draft.",
  "builder.edit.announce.failed": "An edit was not applied.",
  "builder.edit.announce.undone": "The edit is undone.",
  "builder.held.badge": "Proposed",
  "builder.held.listLabel": "Proposed questions",
  "builder.held.card.place":
    "{count, plural, one {Add {count} question to the question library and place it in step {step}} other {Add {count} questions to the question library and place them in step {step}}}",
  "builder.held.card.placeSteps":
    "{count, plural, one {Add {count} question to the question library and place it on its step} other {Add {count} questions to the question library and place them on their steps}}",
  "builder.held.card.note":
    "Nothing is saved until you confirm. The preview shows each one marked Proposed.",
  "builder.held.row.step": "Goes in step {step}",
  "builder.held.row.repin": "Changes the version the form uses",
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
  "builder.held.save":
    "{count, plural, one {Save {count} question to the library} other {Save {count} questions to the library}}",
  "builder.held.preparing": "Preparing the card",
  "builder.held.discardAll": "Discard all",
  "builder.held.keep": "Keep in this tab",
  "builder.held.cancel": "Cancel",
  "builder.held.cardTitle":
    "{count, plural, one {Save {count} question to the question library} other {Save {count} questions to the question library}}",
  "builder.held.notPlaced":
    "{count, plural, one {{count} question is in the question library but was not placed on the form. Ask the assistant to place it.} other {{count} questions are in the question library but were not placed on the form. Ask the assistant to place them.}}",
  "builder.held.publish.title": "Save the proposed questions first?",
  "builder.held.publish.body":
    "Proposed questions are not in the question library yet, so the publish screen does not include them. Save them first, or discard them and publish the draft as it is.",
  "builder.held.leave.title": "Leave with proposed questions?",
  "builder.held.leave.body":
    "Proposed questions are kept in this browser tab only, until you close the tab or sign out. Save them to the question library, keep them here for when you come back in this tab, or discard them.",
  "builder.held.announce.held": "Proposed questions are in the preview.",
  "builder.held.announce.discarded": "The proposed question is discarded.",
  "builder.held.announce.discardedAll": "The proposed questions are discarded.",
  "builder.held.previewFailed": "Could not preview the proposed questions. {message}",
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
  "builder.preview.loading": "Loading the preview…",
  "builder.preview.unavailable": "The preview is unavailable until these are fixed:",
  "builder.preview.noSteps": "Add a step to preview this form.",
  "builder.preview.failed": "Could not load the preview. {message}",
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
  /** The portal's wording for a refused answer, so the preview reads as a respondent would see it. */
  "builder.preview.answer.invalidNumber": "Answer must be a finite number",
  "builder.preview.answer.invalidDate": "Answer must be a real calendar date in YYYY-MM-DD form",
  "builder.preview.answer.lengthBelowMin":
    "Answer must be at least {limit, plural, one {{limit} character} other {{limit} characters}}",
  "builder.preview.answer.lengthAboveMax":
    "Answer must be at most {limit, plural, one {{limit} character} other {{limit} characters}}",
  "builder.preview.answer.patternMismatch": "Answer does not match the required format",
  "builder.preview.answer.valueBelowMin": "Answer must be at least {limit}",
  "builder.preview.answer.valueAboveMax": "Answer must be at most {limit}",
  "builder.preview.answer.dayBelowMin": "Answer must be no earlier than {day}",
  "builder.preview.answer.dayAboveMax": "Answer must be no later than {day}",
  "builder.preview.answer.notAnInteger": "Answer must be a whole number",
  "builder.preview.answer.tooManyDecimalPlaces":
    "Answer must have at most {limit, plural, one {{limit} decimal place} other {{limit} decimal places}}",
  "builder.preview.answer.mustBeTrue": "You must agree to continue.",
  "builder.preview.answer.tooFewSelected":
    "Select at least {limit, plural, one {{limit} option} other {{limit} options}}",
  "builder.preview.answer.tooManySelected":
    "Select at most {limit, plural, one {{limit} option} other {{limit} options}}",
  "builder.preview.answer.exclusiveCombined": "That option has to be selected on its own",
  "builder.preview.answer.exclusiveCombinedNamed": '"{option}" has to be selected on its own',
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
  "builder.newDraft.starting": "Starting the draft…",
  "builder.newDraft.failed": "Could not start the draft. {message}",

  "forms.table.label": "Form library",
  "forms.paging": "Form library pages",
  "forms.total": "{count, plural, one {{count} form} other {{count} forms}}",
  /** Built from the painted name so speech input can activate the text the operator sees. */
  "forms.open": "Open form {name}",
  /** Name the row's own form: a column of triggers is otherwise a column of identical names. */
  "forms.rowActions": "Actions for form {name}",
  "forms.menu.agentBuilder": "Edit with the agent builder",
  "forms.column.form": "Form",
  "forms.column.locale": "Language",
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
  "forms.filter.searchHint": "Search by title or short name.",
  "forms.filter.status": "Availability",
  "forms.filter.statusAll": "Any",
  "forms.filter.sort": "Sort by",
  "forms.filter.sort.slug-asc": "Short name, A to Z",
  "forms.filter.sort.slug-desc": "Short name, Z to A",
  "forms.filter.sort.published-desc": "Newest published",
  "forms.filter.sort.published-asc": "Oldest published",
  "forms.filter.clear": "Clear filters",
  /** Keep counted phrases in catalog plural forms; do not append an English s in code. */

  "forms.empty.title": "No forms yet",
  "forms.empty.body": "Create a form, then add published questions to its steps.",
  "forms.empty.filtered": "No form matches this search.",
  "forms.empty.noAccess": "No forms you can see in {workspace}",
  "forms.empty.noAccessBody": "Ask a Workspace administrator to add you to a group.",
  "forms.empty.suspended": "Your access in {workspace} is suspended",
  "forms.empty.suspendedBody":
    "A Workspace administrator needs to re-confirm it. See My access for details.",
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
    "Describe the form and the assistant drafts it. Nothing is saved until you confirm.",
  "forms.create.formTitle": "Title",
  "forms.create.titleHint": "The form's name, shown to respondents. You can change it later.",
  "forms.create.slug": "Short name",
  "forms.create.slugHint":
    "Filled in from the title; edit it if you need to. Lower-case words joined by hyphens, like vehicle-insurance. It cannot be changed later.",
  "forms.create.slugInvalid": "Use at least one letter or digit in the short name.",
  "forms.create.id": "Form ID",
  "forms.create.idPending": "None yet",
  "forms.create.idNote": "Made from the short name. It never changes.",
  "forms.create.locale": "Language",
  "forms.create.localeHint":
    "The language the form is written in, as a language code like en or fr-CA.",
  "forms.create.localeNamed":
    "Written in {language}. For another language, use its code, like fr or fr-CA.",
  "forms.create.submit": "Create form",
  "forms.create.submitting": "Creating the form…",

  "forms.builder.status": "Availability",
  "forms.builder.draftSource.open": "Editing the saved draft.",
  "forms.builder.draftSource.seeded":
    "Started from the newest version. Nothing is stored until the first save.",
  "forms.builder.draftSource.none": "Nothing has been drafted or published for this form yet.",
  "forms.builder.formTitle": "Form title",
  "forms.builder.concurrent":
    "If someone else edits this form at the same time, the last save wins. Agree who edits first.",
  "forms.save.flash": "Saved",
  "forms.builder.concurrentDismiss": "Got it",
  "forms.builder.saveFailed": "Could not save this draft. {message}",
  "forms.builder.assistantChangeRefused":
    "The assistant's change could not be saved, so saving is paused. Undo it, or keep it as your own edit.",
  "forms.builder.assistantChangeUndo": "Undo the assistant change",
  "forms.builder.assistantChangeKeep": "Keep it as my edit",
  "forms.builder.closed": "This form is closed to new responses. You can still edit and publish.",

  "forms.save.model": "This draft saves automatically as you edit.",
  "forms.save.modelLabel": "How does this screen save?",
  "forms.save.idle": "Not saved yet",
  "forms.save.saving": "Saving…",
  "forms.save.saved": "Last saved {time}",
  "forms.save.failed": "The last save failed.",
  "forms.save.pausedNoSteps": "Not saving yet: add a step.",
  "forms.save.pausedEmptyStep": "Not saving yet: every step needs a question.",
  /** An empty new group is temporarily unparseable, not merely inconsistent. */
  "forms.save.pausedEmptyGroup": "Not saving yet: every repeating group needs a question.",
  "forms.save.pausedNoTarget": "Not saving yet: every rule needs something to show.",

  "forms.validation.title": "Validation",
  "forms.validation.none": "No issues. Ready to publish.",
  "forms.validation.count":
    "{count, plural, one {{count} issue to fix before publishing.} other {{count} issues to fix before publishing.}}",
  "forms.validation.checking": "Checking the draft…",
  /** A failed check must not fall through to an all-clear. */
  "forms.validation.unchecked": "Could not check the draft. This count may be out of date.",
  /** Unchecked is distinct from failed and from an empty successful verdict. */
  "forms.validation.notChecked": "Not checked yet. The check runs on your first change.",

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
  "forms.steps.issues": "{count, plural, one {{count} issue} other {{count} issues}}",
  "forms.steps.untitled": "Untitled step",
  "forms.steps.confirmRemoveTitle": "Remove step {title}?",
  "forms.steps.confirmRemoveBody":
    "Its questions are removed from the form. Rules that use this step will show an issue.",
  "forms.steps.confirmRemove": "Remove step",

  "forms.step.heading": "Step: {title}",
  "forms.step.pins": "Questions on this step",
  "forms.step.empty": "No questions on this step yet.",
  "forms.step.addQuestion": "Add question from library",
  "forms.step.pinNote":
    "Each question uses the version shown. A newer version will not appear here until you change it.",
  /** Accessible names must contain the painted version label for speech input and identify the pin among repeated controls. */
  "forms.step.movePin": "{versionLabel}, change version of {questionId}",
  "forms.step.movePinTo": "Use version {version}",
  "forms.step.movePinNone": "No other versions",
  "forms.step.movePinUnknown": "Could not load other versions",
  "forms.step.removePin": "Remove {questionId}",
  "forms.step.pinUp": "Move {questionId} up",
  "forms.step.pinDown": "Move {questionId} down",
  "forms.step.pinDeprecated": "Retired version",
  "forms.step.pinDraft": "Not published yet",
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
  "forms.step.labelMissing": "No question text",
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
    "Its questions are removed from the form. Rules that use this group will show an issue.",
  "forms.group.confirmRemove": "Remove group",
  "forms.group.heading": "Repeating group: {label}",
  "forms.group.note": "Respondents answer these questions once for each entry.",
  "forms.group.name": "Group name",
  "forms.group.nameHint":
    "What this set of questions is, in the plural: Passengers, Income sources.",
  "forms.group.idLabel": "Group ID",
  "forms.group.members": "Questions in this group",
  "forms.group.membersEmpty": "No questions in this group yet.",
  "forms.group.membersEmptyBody": "Add at least one question from the library.",
  "forms.group.addQuestion": "Add question from library",
  "forms.group.memberCount": "{count, plural, one {{count} question} other {{count} questions}}",

  "forms.group.countLegend": "How many entries",
  "forms.group.count.fixed": "Always the same number",
  "forms.group.count.fixedHint": "Every respondent fills in this many entries.",
  "forms.group.count.fromAnswer": "From an earlier answer",
  "forms.group.count.fromAnswerHint":
    "An earlier Number question, outside any group, sets how many entries appear.",
  "forms.group.count.open": "The respondent adds and removes",
  "forms.group.count.openHint": "Respondents add and remove entries themselves.",
  "forms.group.fixedCount": "Number of entries",
  "forms.group.countQuestion": "Question that sets the number",
  "forms.group.countQuestionNone": "Add a Number question before this group to use this.",
  "forms.group.min": "Fewest entries",
  "forms.group.max": "Most entries",
  /** A bounded group maximum is security-relevant: no installation-wide ceiling bounds respondent-created instances. */
  "forms.group.maxRequired":
    "Required. It is the only limit on how many entries a respondent can add.",
  "forms.group.maxMissing": "Set a maximum before publishing.",
  "forms.group.instanceLabel": "Heading for each entry",
  "forms.group.instanceLabelHint": "Use {n} for the number, like Passenger {n}.",
  "forms.group.instanceLabelPreview": "A respondent reads",
  "forms.group.instanceLabelPreviewEmpty": "Nothing yet: type a heading above.",

  "forms.group.presentationLegend": "Layout",
  "forms.group.presentation.stacked": "All on one page",
  "forms.group.presentation.stackedHint": "Entries appear one after another.",
  "forms.group.presentation.perInstanceStep": "One page per entry",
  "forms.group.presentation.perInstanceStepHint":
    "The step repeats for each entry. Only one group per step can do this.",
  "forms.group.paginationTaken":
    "Only one group per step can have a page per entry, and {group} already does.",
  "forms.group.countRequired": "Enter a number.",
  "forms.group.countWhole": "Enter a whole number, such as 3.",
  "forms.group.countAtLeast": "Enter {floor} or more.",
  "forms.group.presentation.table": "A table",
  "forms.group.presentation.tableHint": "Each entry is a row and each question a column.",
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
  "forms.picker.tableLabel": "Questions",
  "forms.picker.hint": "The form keeps using the version you pick until you change it.",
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
  "forms.picker.statePinnable": "Can be added",
  "forms.picker.stateDeprecated": "Retired",
  "forms.picker.statePinned": "Already in this form",
  "forms.picker.stateChosen": "Chosen to add",
  /** Explain the selected sibling version because the hidden checkbox no longer explains itself. */
  "forms.picker.stateOtherVersionChosen": "Version {version} of this question is chosen",

  "forms.picker.chosenHeading": "Chosen ({count})",
  "forms.picker.chosenEmpty": "Nothing chosen yet.",
  /** Choose a plural form with substitution; zero has its own disabled-action message. */
  "forms.picker.commitNone": "Add questions to step",
  "forms.picker.commit":
    "{count, plural, one {Add {count} question to step} other {Add {count} questions to step}}",
  "forms.picker.empty": "No published question version matches this search.",
  "forms.picker.loadFailed": "Could not load the question library. Reload the page to try again.",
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
    "Table columns can be {types}. For Longer answer or Choose several, use All on one page or One page per entry.",
  /** Keep unsupported existing members visible so authors can repair the publish refusal. */
  "forms.columns.refused": "Not allowed as a column",
  "forms.columns.refusedHint": "This type cannot be a column. Remove it, or change the layout.",

  "forms.rules.title": "Rules",
  "forms.rules.add": "Add rule",
  "forms.rules.empty": "No rules yet. A rule shows questions or steps when its condition matches.",

  "forms.rules.lensNote": "Rules that use questions on this form.",
  "forms.rules.lensCount": "{count, plural, one {{count} rule} other {{count} rules}}",

  "forms.rules.editAll": "Edit rules",
  "forms.rules.needPin": "Add a question to the form first.",
  "forms.rules.column.rule": "Rule",
  "forms.rules.column.issues": "Issues",
  "forms.rules.edit": "Edit",
  "forms.rules.remove": "Remove",
  "forms.rules.editRow": "Edit rule: {rule}",
  "forms.rules.removeRow": "Remove rule: {rule}",
  "forms.rules.confirmRemoveTitle": "Remove this rule? {rule}",
  "forms.rules.confirmRemoveBody": "Versions already published keep this rule.",
  "forms.rules.confirmRemove": "Remove rule",
  "forms.rules.emptyTitle": "No rules yet",
  "forms.rules.emptyBody": "A rule shows questions or steps when its condition matches.",

  "forms.rules.editTitle": "Edit rule: {rule}",
  "forms.rules.newTitle": "New rule",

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
  "forms.rule.when": "When",
  "forms.rule.show": "Show",
  /** Name each combobox by its field so repeated condition controls remain distinguishable. */
  "forms.combobox.toggle": "Show all options for {label}",
  "forms.combobox.noMatch": "No match.",
  "forms.rule.op": "Condition type",
  "forms.rule.question": "Question",
  "forms.rule.questionInStep": "{question} ({step})",
  "forms.rule.questionAt": "{question} (step {step}, question {position})",
  "forms.rule.value": "Value",
  "forms.rule.branchAdd": "Add condition",
  "forms.rule.branchRemove": "Remove condition {position}",
  "forms.rule.branchHeading": "Condition {position}",
  "forms.rule.depthReached":
    "Conditions can be nested {max} levels deep, and this one has reached the limit.",
  "forms.rule.targetsEligible": "Comes after this condition",
  "forms.rule.targetsIneligible": "Comes before this condition",
  "forms.rule.targetsNone": "There is nothing after these questions to show.",
  "forms.rule.targetStep": "All of {step}",

  "forms.rule.targetsFilter": "Search what to show",
  "forms.rule.targetsFilterHint": "Search by question or step.",
  "forms.rule.targetsShowing": "Showing {shown} of {total}.",
  "forms.rule.targetsNoMatch": "No matches.",
  /** Never narrow the selected-target summary with the search filter or selected choices become invisible. */
  "forms.rule.targetsSelected": "Selected: {targets}",
  "forms.rule.targetsSelectedNone": "Nothing selected yet. This rule would show nothing.",

  "forms.rule.targetsHelpLabel": "Why can I not pick these?",
  "forms.rule.targetsHelpDetail":
    "A rule can only show things that come after the questions it checks.",
  "forms.rule.backwardWarning":
    "{targets} comes before the questions this rule checks. Remove it to publish.",
  "forms.rule.issues": "Issues with this rule",

  /** Scope is derived, not authored; show the instance scope because condition syntax alone does not reveal it. */
  "forms.rule.scopePerInstance": "checked for each {noun} entry",
  "forms.rule.scopeNote":
    "This rule is checked separately for each {noun} entry. A question it reads from the same group uses that entry's own answer.",

  "forms.rule.scopeSpanning":
    "A rule can only show things in one place: outside repeating groups, or inside one group. Split it into two rules.",

  "forms.rule.group": "Group",
  "forms.rule.instanceCompare": "Comparison",
  /** Distinguish the condition comparison from the group count field so speech input can address each one. */
  "forms.rule.instanceValue": "Number of entries",
  "forms.rule.compare.equals": "is exactly",
  "forms.rule.compare.gt": "is more than",
  "forms.rule.compare.gte": "is at least",
  "forms.rule.compare.lt": "is fewer than",
  "forms.rule.compare.lte": "is at most",

  "forms.rule.groupBranch": "For one entry in {group}",
  /** State the non-vacuous empty-group reading where the operator is chosen. */
  "forms.rule.everyInstanceReading": "If there are no entries, this is false.",

  "forms.op.answered": "has been answered",
  "forms.op.equals": "is exactly (the whole answer)",
  "forms.op.notEquals": "is not exactly (the whole answer)",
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

  "forms.op.anyInstance": "any entry in a group",
  "forms.op.everyInstance": "every entry in a group",
  "forms.op.instanceCount": "number of entries in a group",

  "forms.op.needsGroup":
    "The conditions on entries in a group become available once this form has a repeating group.",

  /** Keep whole sentence frames and placeholders in the catalog so clause order remains translatable. */
  "forms.sentence.frame": "When {condition}, show {targets}",

  "forms.sentence.frameNoTargets": "When {condition}, show nothing",

  "forms.sentence.group": "({condition})",
  "forms.sentence.not": "not ({condition})",
  "forms.sentence.listComma": "{left}, {right}",
  "forms.sentence.listAnd": "{left} and {right}",
  "forms.sentence.listOr": "{left} or {right}",
  /** Malformed empty branches must render an explicit admission rather than disappear into an apparently complete sentence. */
  "forms.sentence.noBranches": "a group with no conditions",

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
  "forms.sentence.op.unknown": "a condition that cannot be shown here",

  "forms.operand.true": "Yes",
  "forms.operand.false": "No",
  "forms.operand.item": "Value {position}",
  "forms.operand.add": "Add value",
  "forms.operand.remove": "Remove value {position}",
  "forms.operand.noOptions": "This question has no options.",
  "forms.operand.optionAt": "{option} (option {position})",
  "forms.operand.unsupported": "This condition does not work with this question type.",

  "forms.json.label": "Rule code for rule {ruleId}",
  "forms.json.parseError": "This code is not valid yet. The rule above has not changed.",
  "forms.json.shapeError": "This code is not a condition the editor understands.",

  "forms.bench.title": "Try a rule",
  "forms.bench.rule": "Rule",
  "forms.bench.noRules": "Add a rule to try it here.",
  "forms.bench.note": "Try answers to see what the rule shows. Nothing is saved.",
  "forms.bench.answers": "Test answers",
  /** The bench must vary group rosters as well as answers and make the zero-instance case discoverable. */
  "forms.bench.instances": "Test entries",
  "forms.bench.instancesNote": "Set how many entries each group has. Try 0 too.",
  "forms.bench.instanceCount": "Entries in {group}",
  "forms.bench.instanceSuffix": " (entry {position})",
  "forms.bench.instanceMatch": "Entry {position}: matches",
  "forms.bench.instanceNoMatch": "Entry {position}: does not match",
  "forms.bench.noInstances": "There are no entries, so nothing matches.",
  "forms.bench.run": "Try it",
  "forms.bench.noReferences": "This condition reads no question yet.",
  "forms.bench.unpinned": "{question} is not on this form, so it counts as unanswered.",
  "forms.bench.match": "Matches: these would be shown.",
  "forms.bench.noMatch": "Does not match: these stay hidden.",
  "forms.bench.unavailable": "Could not check this rule.",
  "forms.bench.reason.unparseableDraft": "Fix the draft's issues to try rules.",
  "forms.bench.reason.ruleNotFound": "That rule is no longer in the draft.",
  "forms.bench.reason.noTarget": "This rule shows nothing, so there is no outcome to preview.",
  "forms.bench.reason.unresolvedAnswers": "One of the test answers cannot be used.",
  "forms.bench.failed": "Could not run the test. {message}",

  "forms.bench.digest.noRules": "No rules to try",
  "forms.bench.digest": "Reads {questions}",
  "forms.bench.digest.question":
    "{count, plural, one {{count} question} other {{count} questions}}",

  "forms.settings.title": "Form settings",
  "forms.settings.note":
    "Spam protection for this form. Changes take effect straight away, without publishing.",
  "forms.settings.challengeRequired": "Require a bot check before answering",
  "forms.settings.challengeHint":
    "Respondents must pass this site's bot check before they can start the form.",
  /** Describe deployment behavior without exposing provider flags. */
  "forms.settings.challengeUnenforceable":
    "This site has no bot check set up, so this setting does nothing until one is.",
  "forms.settings.minSubmitDefault": "Use this site's minimum time",
  "forms.settings.minSubmit": "Minimum time from start to submit (milliseconds)",
  "forms.settings.minSubmitHint":
    "A response submitted faster than this is flagged as possible spam. Keep it well under the time a person needs.",

  "forms.settings.failed": "Could not save the settings. {message}",

  "forms.settings.digest": "{challenge}, {minSubmit}",
  "forms.settings.digest.challengeOn": "Bot check on",
  "forms.settings.digest.challengeOff": "No bot check",
  "forms.settings.digest.minSubmitDefault": "site minimum time",
  "forms.settings.digest.minSubmitValue": "minimum time {ms} ms",

  "forms.action.cancel": "Cancel",

  "forms.issue.danglingQuestion":
    "This uses a question that is not on the form. Add it, or change this.",
  "forms.issue.danglingOption":
    "This uses an option that this version of the question does not have.",
  "forms.issue.danglingStep": "This uses a step that no longer exists.",
  "forms.issue.unpublishedPin":
    "This question version is not published yet. Publish it, or choose a published one.",
  "forms.issue.localeIncomplete": "This needs text in the form's language.",

  "forms.issue.backwardTarget":
    "A rule can only show things that come after the questions it checks.",
  "forms.issue.cycle": "These rules depend on each other in a loop.",
  "forms.issue.depthExceeded": "This rule has too many levels.",
  "forms.issue.typeMismatch": "This condition does not work with this question type.",
  "forms.issue.duplicateQuestion": "This question is on the form twice. Remove one.",
  "forms.issue.duplicateStep": "Two steps have the same ID.",
  "forms.issue.deprecatedPin":
    "This question version is retired, so it cannot be added or moved here. Choose a version that is not retired.",
  /** Existing pins keep working; only new pins are subject to the workspace rule. */
  "forms.issue.foreignWorkspacePin":
    "This question belongs to another workspace. Use one from this workspace or the shared library.",
  "forms.issue.onStep": "On {step}",
  "forms.issue.invalidDefinition": "Part of this draft cannot be read.",
  "forms.issue.unknown": "There is a problem with this draft ({code}).",

  "forms.issue.blankText": "This text is blank. Type something or remove it.",

  "forms.issue.duplicateGroup": "Two repeating groups have the same ID.",
  "forms.issue.danglingGroup": "This rule uses a group that no longer exists.",
  /** A bounded group maximum is required because it is the only declared respondent instance ceiling. */
  "forms.issue.repeatMaxMissing": "Set the most entries for this group.",
  "forms.issue.repeatMinAboveMax": "Fewest entries is more than Most entries.",
  "forms.issue.repeatNesting": "A repeating group cannot go inside another.",
  "forms.issue.repeatCountBackward":
    "The question that sets the number must come before the group.",
  "forms.issue.repeatCountNotANumber": "Only a Number question can set the number of entries.",
  "forms.issue.repeatCountInsideGroup":
    "The question that sets the number cannot be inside a group.",
  "forms.issue.instanceLabelPlaceholder": "The heading can only use {n}.",
  "forms.issue.repeatOperatorNesting":
    "Put these group conditions side by side, not one inside the other.",
  "forms.issue.readsGroupWithoutOperator":
    "This question is in a repeating group. Use “any entry” or “every entry”.",
  /** Split scope-spanning rules into separate rules with the same condition; each retains its meaning. */
  "forms.issue.targetsSpanScopes":
    "This rule shows things in more than one place ({scopes}). Split it into two rules.",
  "forms.issue.targetsSpanScopesBare":
    "This rule shows things in more than one place. Split it into two rules.",

  "forms.issue.scopeForm": "outside every repeating group",
  /** The evaluation budget limits cross-group work, not either group maximum; copy must not prescribe shrinking unrelated groups. */
  "forms.issue.budgetExceeded":
    "This rule checks too many combinations to run. Show it outside {targetGroup}, or make it read less of {readGroup}.",
  "forms.issue.tableColumnType": "This type cannot be a column. Change the layout or the question.",
  "forms.issue.consentLabelMissing":
    "This question must be agreed to and has no wording beside its checkbox. Write the question's Agreement.",
  "forms.issue.consentColumn": "Agreement questions cannot be columns. Change the layout.",

  /** Warnings do not block publication; keep that distinction from refusal issues. */
  "forms.warning.heading": "Worth a look",
  "forms.warning.count":
    "{count, plural, one {{count} thing to check.} other {{count} things to check.}}",
  "forms.warning.multiChoiceSameStep":
    "Questions this answer shows on the same step appear once the respondent moves past it, not as they tick.",
  "forms.warning.patternClassSet":
    "This pattern may be checked differently while typing and on submit.",
  "forms.warning.dateBoundsNotComparable":
    "These dates cannot be compared until the day of answering. Check that the earliest comes before the latest.",
  "forms.warning.consentConditionNeverMatches":
    "Agreement questions are never answered No. Check that it is not answered instead.",

  "forms.error.invalidId": "That is not a valid form ID.",
  "forms.error.invalidLocale": "That language is not supported.",
  "forms.error.idTaken": "That short name is taken. Choose another.",
  "forms.error.notFound": "That form does not exist.",
  "forms.error.idMismatch": "This draft belongs to a different form. Reload the page.",
  "forms.error.invalidDefinition": "This draft has problems. See Validation.",
  "forms.error.ruleNotFound": "That rule is no longer in the draft.",
  "forms.error.invalidSettings": "Those settings were not accepted.",
  "forms.error.unauthorized": "Your session is no longer valid. Sign in again.",
  "forms.error.rateLimited": "Too many requests just now. Try again shortly.",
  "forms.error.internal": "Something went wrong. Try again.",
  /** A refused accept stores nothing; name the offending question so a multi-question card can be repaired. */
  "forms.error.proposedQuestionRefused":
    "Nothing was saved. The question \u201c{question}\u201d that the assistant proposed was refused: {reason}",
  "forms.error.proposedQuestionIdReused":
    "Nothing was saved. “{question}” was used before. Ask the assistant for another name.",
  "forms.error.proposedQuestionSlugTaken":
    "Nothing was saved. Another question is already called “{question}”. Ask the assistant for another name.",
  "forms.error.unknownEnvironment":
    "That environment does not exist. Pick one from the environment menu.",
  "forms.error.unknown": "Something went wrong ({code}). Try again.",
  "forms.error.proposedRefused":
    "A proposed question no longer fits the question library, so the preview shows the saved draft. Ask the assistant to propose it again.",
  "forms.error.heldRefused":
    "The proposed questions no longer fit the question library or the draft, so nothing was saved. Ask the assistant to propose them again.",

  "forms.error.sourceNotServing":
    "This version is no longer live in the environment it was coming from. Refresh and publish from where it is live now.",
  "forms.error.alreadyLive": "This version is already live there. Nothing changed.",
  "forms.error.approverIsAuthor":
    "You created this version, so someone else with Publish forms in production has to publish it.",
  "forms.error.approverUnknownAuthor":
    "This version does not record who created it, so Second approval cannot be checked. Publish the draft again and use the new version.",
  "forms.error.unknownCreate": "Could not create the form. Try again.",
  "forms.error.listFailed": "Could not load the form library. {message}",
  "forms.error.libraryFailed": "Could not load the question library. {message}",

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
    "The form keeps its current appearance. If {destination} has an appearance lock, later changes to the appearance are refused there.",
  "forms.move.gains":
    "{count, plural, one {Gains access: {count} person} other {Gains access: {count} people}}",
  "forms.move.loses":
    "{count, plural, one {Loses access: {count} person} other {Loses access: {count} people}}",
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
    "Waiting for an approver. The request expires in 7 days, and an approver acts on it under Requests on the workspace's Audit screen.",
  "forms.move.failed": "Could not move the form. {message}",
  "forms.move.error.sameWorkspace":
    "This form is already in that workspace, so there is nothing to move.",
  "forms.move.error.leftSource":
    "This form had already left the workspace it was moving from, so nothing was applied. You can move it again from where it is now.",
  "forms.move.error.moverLostEditForms":
    "The person who asked no longer holds Edit forms in both workspaces, so nothing was applied and the request has ended.",
  "forms.move.error.destinationArchived":
    "The destination workspace was archived after this was requested, so nothing was applied and the request has ended.",
  // The per-form Operations screen, named for what it carries rather than for the acts on
  // it: what the selected environment serves, and whether it is taking responses.
  "forms.tab.availability": "Availability",
  "forms.tab.erase": "Erase",

  /** Pluralize each count separately; a single sentence cannot choose the correct form for three independent numbers. */
  "forms.publish.freezes": "Publishes {steps}, {pins}, {rules}.",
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
    "Shows every change, by anyone. Rows marked Assistant are changes the assistant made.",
  "forms.publish.changes.assistant": "Other changes the assistant made",
  "forms.publish.changes.assistantNote":
    "These are not in the list above: they changed something it does not show, such as the appearance, or were made before changes were marked.",
  "forms.publish.changes.unread": "Could not load the changes since the last publish.",
  "forms.publish.changes.step.draft.question": "Changed a question",
  "forms.publish.changes.step.draft.step": "Changed a step",
  "forms.publish.changes.step.draft.rule": "Changed a rule",
  "forms.publish.changes.step.draft.copy": "Changed the wording",
  "forms.publish.changes.step.draft.appearance": "Changed the appearance",
  "forms.publish.changes.step.draft.undo": "Undid an edit",
  "forms.publish.changes.step.form.saveDraft": "Saved the whole draft",
  "forms.publish.changes.step.apply-draft": "Applied a proposed draft",
  "forms.publish.changes.step.apply-draft.adopted": "Kept the assistant's draft as your own edit",
  "forms.publish.changes.step.other": "Changed the draft",
  "forms.publish.freezes.steps": "{count, plural, one {{count} step} other {{count} steps}}",
  "forms.publish.freezes.pins": "{count, plural, one {{count} question} other {{count} questions}}",
  "forms.publish.freezes.rules": "{count, plural, one {{count} rule} other {{count} rules}}",
  "forms.publish.immutable":
    "A version never changes. Your next edit starts a new draft from this one.",
  "forms.publish.blocked": "This draft cannot be published yet.",
  "forms.publish.blockedCount": "{count} issues block publishing. Each one links to its cause.",

  "forms.publish.blockedAnnounce":
    "{count, plural, one {Publish blocked: {count} issue to fix, listed below.} other {Publish blocked: {count} issues to fix, listed below.}}",

  /** Closing targets one environment; title, body and confirm control must not imply a global stop. */
  "forms.lifecycle.close": "Close to new responses in {environment}",
  "forms.lifecycle.reopen": "Reopen in {environment}",
  "forms.lifecycle.closeTitle": "Close {slug} to new responses in {environment}?",
  "forms.lifecycle.closeBody":
    "No one new can start this form in {environment}. People already filling it in can finish, on the version they started. Other environments are not affected.",
  "forms.lifecycle.reopenTitle": "Reopen {slug} in {environment}?",
  "forms.lifecycle.reopenBody":
    "New responses can start in {environment} again, on the version live there.",
  "forms.lifecycle.confirmClose": "Close it in {environment}",
  "forms.lifecycle.confirmReopen": "Reopen it in {environment}",
  "forms.lifecycle.cancel": "Cancel",
  "forms.lifecycle.pending": "Working…",
  "forms.lifecycle.failed": "Could not change the availability. {message}",
  "forms.lifecycle.closedNote":
    "Closed to new responses in {environment}. People already filling it in can finish, and other environments are not affected.",
  "forms.lifecycle.notReleasedHere":
    "Nothing is live in this environment, so there is nothing to close or reopen. Publish a version here first.",
  "forms.lifecycle.alreadyClosedHere": "This form is already closed here. Nothing changed.",
  "forms.lifecycle.alreadyOpenHere": "This form is already open here. Nothing changed.",

  "forms.releases.currentHeading": "Live now",
  "forms.releases.currentTable": "The version live in each environment",
  "forms.releases.column.environment": "Environment",
  "forms.releases.column.version": "Version",
  "forms.releases.column.releasedAt": "Published",
  "forms.releases.column.releasedBy": "Published by",
  "forms.releases.column.fromEnvironment": "Published from",
  "forms.releases.column.approvedBy": "Approved by",
  "forms.releases.column.actions": "Actions",
  "forms.releases.unread": "Could not load",
  "forms.releases.historyUnread":
    "Could not load the publish history, so what is live where is not shown. Reload to try again.",
  "forms.releases.none": "None",
  "forms.releases.noSource": "Published directly",
  "forms.releases.noApproval": "No approval recorded",
  "forms.releases.historyHeading": "Publish history",
  "forms.releases.historyTable": "Every publish of this form",
  "forms.releases.emptyTitle": "Not live anywhere",
  "forms.releases.empty":
    "This form is not live anywhere yet. Publish it to an environment to put it in front of respondents.",
  "forms.releases.notPublished":
    "Nothing is published yet. Publish the draft first, then that version can go to other environments.",

  "forms.releases.rollback": "Earlier version",
  "forms.releases.rollbackFrom": "Back from v{replaced}",
  "forms.releases.replaced": "Replaced v{replaced}",
  "forms.releases.first": "First here",
  "forms.releases.action": "Publish a version…",
  "forms.releases.dialogTitle": "Publish version {version} to {environment}?",
  "forms.releases.dialogBody":
    "Respondents who start in {environment} from now on get this version. People already filling it in stay on the version they started, and every earlier publish stays in the history.",
  "forms.releases.rollbackWarning":
    "This goes back: {environment} had version {version} before and has version {current} now.",
  /** Second approval compares two accounts, not job titles. */
  "forms.releases.twoPersonSelf":
    "You created version {version}, so someone else with Publish forms in {environment} has to publish it.",
  "forms.releases.twoPersonSecond":
    "Second approval is on for {environment}. You did not create this version, so you can publish it, and you will be recorded as the approver.",
  "forms.releases.twoPersonUnknown":
    "Version {version} does not record who created it, so Second approval cannot be checked. Publish the draft again and use the new version.",
  "forms.releases.version": "Version to publish",
  "forms.releases.fromEnvironment": "Published from (optional)",
  "forms.releases.fromNone": "Nowhere: publish it directly",
  "forms.releases.confirm": "Publish to {environment}",
  "forms.releases.cancel": "Cancel",
  "forms.releases.pending": "Publishing…",
  "forms.releases.released": "Version {version} is now live in {environment}.",
  "forms.releases.failed": "Nothing was published. {message}",
  "forms.releases.rollbackDone": "Version {version} is live in {environment} again.",

  /** Live in means serving now; historical destinations must not appear live. */
  "forms.versions.availableIn": "Live in",
  "forms.versions.availableNowhere": "Nowhere",
  "forms.versions.publishedBy": "Created by",
  "forms.versions.publisherUnknown": "Not recorded",
  "forms.account.notFound": "Account not found",
  "forms.versions.review": "Review",

  "forms.versions.reviewVersion": "Review version {version}",
  "forms.versions.summaryHeading": "Live in each environment",
  "forms.versions.column.intake": "Availability",
  "forms.versions.publishEntry": "Publish…",

  "forms.publish.intro":
    "Choose what to publish and where. Nothing changes until you confirm, and then it publishes to every destination or to none of them.",
  "forms.publish.step.source": "What to publish",
  "forms.publish.step.destinations": "Where it goes",
  "forms.publish.step.review": "Review and confirm",
  "forms.publish.step.announce": "Step: {step}",
  "forms.publish.source.draft": "The shared draft",
  "forms.publish.source.draftHint": "Turns the draft into the next version and makes it live.",
  "forms.publish.source.version": "An existing version",
  "forms.publish.source.versionLabel": "Version to publish",
  "forms.publish.source.noDraft": "There is no saved draft to publish.",
  "forms.publish.source.noVersions": "No version of this form has been published yet.",
  "forms.publish.source.publishedBy": "Created by {publisher}.",
  "forms.publish.destinations.hint":
    "Only the environments you may publish this form to are listed.",
  "forms.publish.destinations.none":
    "You do not have Publish forms for this form in any environment.",
  "forms.publish.destinations.serving": "Live: v{version}",
  "forms.publish.destinations.unreleased": "Nothing live here",
  "forms.publish.destinations.closedNote":
    "This form is closed here, and publishing leaves it closed.",
  "forms.publish.destinations.protected": "Production",
  "forms.publish.destinations.prodFloor":
    "Production only takes a version that has already been live in another environment. This cannot be turned off.",
  "forms.publish.destinations.prodOnly":
    "This site only has Production, so a draft is published straight to it.",
  "forms.publish.destinations.rollbackNote": "This moves {environment} back from v{current}.",
  "forms.publish.destinations.evidence":
    "Allowed: version {version} has been live in {environment}.",
  "forms.publish.review.source":
    "Published from {environment}, where version {version} is live now.",
  "forms.publish.review.otherEnvironment":
    "You are working in {current}, and this publishes to {environments}.",
  "forms.publish.destinations.pickOne": "Choose at least one destination.",
  "forms.publish.workflow.default": "This site uses the standard publishing rules.",
  "forms.publish.workflow.configured": "This site uses its own publishing rules.",
  "forms.publish.blocked.priorRelease":
    "Not yet: this version has to be live in {environments} first.",
  "forms.publish.blocked.draftNotAllowedProd":
    "A draft cannot go straight to {environment}. Publish it to another environment first, then publish that version here.",
  "forms.publish.blocked.draftNotAllowed":
    "This site's publishing rules do not let a draft go straight to {environment}. Publish it to another environment first, then publish that version here.",
  "forms.publish.blocked.draftNotAllowedOnly":
    "This site's publishing rules do not let a draft go straight to {environment}, and there is no other environment to publish it to first. Ask a Site administrator to change the rules.",
  "forms.publish.blocked.alreadyReleased": "Already live here.",
  "forms.publish.blocked.approverIsAuthor":
    "You created this version, so someone else with Publish forms in {environment} has to publish it.",
  /** Only where a draft publish to production is refused under Second approval; on a production-only site it is held instead. */
  "forms.publish.blocked.draftSecondApproval":
    "Second approval is on for production, so a draft cannot be published there. Publish an existing version instead.",
  "forms.publish.blocked.approverUnknownAuthor":
    "This version does not record who created it, so Second approval cannot be checked.",
  "forms.publish.blocked.other": "Cannot publish here: {code}.",
  "forms.publish.review.sourceDraft": "The shared draft becomes a new version.",
  "forms.publish.review.sourceVersion": "Version {version} goes live. No new version is created.",
  "forms.publish.review.transition": "{environment}: v{current} becomes v{version}",
  "forms.publish.review.transitionFirst": "{environment}: nothing live becomes v{version}",
  "forms.publish.review.transitionDraft": "{environment}: v{current} becomes the new version",
  "forms.publish.review.transitionDraftFirst":
    "{environment}: nothing live becomes the new version",
  "forms.publish.review.secondPerson":
    "Second approval is on for {environment}. You will be recorded as the approver.",
  "forms.publish.wizardConfirm": "Publish to {environments}",
  "forms.publish.wizardPending": "Publishing…",
  "forms.publish.next": "Continue",
  "forms.publish.back": "Back",
  "forms.publish.wizardCancel": "Cancel",
  "forms.publish.refresh": "Refresh",
  "forms.publish.reviewing": "Loading the review…",
  "forms.publish.reviewFailed":
    "Could not load the review, so nothing can be confirmed. Try again.",
  "forms.publish.stale":
    "Nothing was published: this form changed while you were reviewing. Refresh and confirm again.",
  "forms.publish.uncertain":
    "No reply came back, so it may have published. Check the result before trying again. Trying again never creates a second version.",
  "forms.publish.held": "Nothing is published until it is approved.",
  "forms.publish.held.waiting": "Waiting for an approver",
  "forms.publish.held.expiresIn":
    "{count, plural, one {Expires in {count} day.} other {Expires in {count} days.}}",
  "forms.publish.held.expiresToday": "Expires today.",
  "forms.publish.held.requestHeading": "Publish draft to {environment}",
  "forms.publish.held.requestNote":
    "Someone else with Publish forms in {environment} approves it. Nothing is published until then.",
  "forms.publish.held.request": "Request publish to {environment}",
  "forms.publish.held.requesting": "Requesting…",
  "forms.publish.requests.label": "Draft publish to {environment}",
  "forms.publish.requests.approver": "Approver",
  "forms.publish.requests.summary": "{subject}, requested {time}",
  "forms.publish.requests.subject": "{form}, {questions}, {changes}",
  "forms.publish.requests.subjectFirst": "{form}, {questions}",
  "forms.publish.requests.changes":
    "{count, plural, one {{count} change since version {version}} other {{count} changes since version {version}}}",
  "forms.publish.requests.questions":
    "{count, plural, one {{count} question} other {{count} questions}}",
  "forms.publish.requests.summaryUnread": "Requested {time}",
  "forms.publish.requests.own":
    "You asked for this, so someone else with Publish forms in {environment} has to approve it.",
  "forms.publish.requests.approve": "Approve and publish",
  "forms.publish.requests.reject": "Reject",
  "forms.publish.requests.approving": "Approving…",
  "forms.publish.requests.rejecting": "Rejecting…",
  "forms.publish.requests.changed":
    "This draft has changed since publishing was requested. Request publishing again.",
  "forms.publish.requests.expired": "This request expired and can no longer be approved.",
  "forms.publish.requests.requesterCannot":
    "Not applied: {person} no longer holds Edit forms and Publish forms for {environment} in {workspace}.",
  "forms.publish.requests.someone": "the person who asked",
  "forms.publish.requests.badDecision": "Something went wrong. Nothing was published.",
  "forms.publish.requests.you": "you",
  "forms.publish.requests.leftWorkspace":
    "Not applied: the form has moved out of the workspace this publish was requested in.",
  "forms.publish.requests.decided":
    "That request has already been decided. Reload the screen to see where it stands.",
  "forms.publish.requests.failed": "Nothing was published. {message}",
  "forms.publish.requests.approved":
    "Version {version} is live in {environment}. Requested by {requester}, approved by {approver}.",
  "forms.publish.requests.approvedUnread": "Approved and live in {environment}.",
  "forms.publish.requests.rejected": "Rejected. Nothing was published.",
  "forms.publish.lookup": "Check the result",
  "forms.publish.lookupNothing": "It did not publish. You can confirm again.",
  "forms.publish.result.heading": "Done",
  "forms.publish.result.version": "Version {version} is published.",
  "forms.publish.result.released": "Version {version} is live.",
  "forms.publish.result.replayed":
    "This is the result of the confirmation you already sent. Nothing was published twice.",
  "forms.publish.result.releasedIn": "Live in {environment}",
  "forms.publish.result.rolledBackIn": "Live in {environment} again",
  "forms.publish.result.noRelease": "Not live anywhere.",
  "forms.publish.result.unserved":
    "Links for {environment} will not open yet, because the portal does not serve {environment}. Ask whoever runs your site to add it.",
  "forms.publish.result.operations": "Open {environment} operations",
  "forms.publish.result.versions": "Back to versions",
  "forms.publish.result.backToBuilder": "Back to the assistant",
  "forms.publish.result.backToForm": "Back to the form",
  "forms.publish.wizardFailed": "Nothing was published. {message}",
  "forms.publish.wizardBlockedCount":
    "{count, plural, one {{count} issue to fix before publishing. It is listed on Form details.} other {{count} issues to fix before publishing. They are listed on Form details.}}",
  "forms.publish.wizardBlockedLink": "Fix issues",
  "forms.publish.blockers.heading":
    "{count, plural, one {{count} issue blocks publishing the draft} other {{count} issues block publishing the draft}}",
  "forms.publish.blockers.questions":
    "{count, plural, one {{count} question on the draft is not published yet. A form can only use published questions.} other {{count} questions on the draft are not published yet. A form can only use published questions.}}",
  "forms.publish.blockers.question": "{label}, v{version}",
  "forms.publish.blockers.publishQuestions":
    "{count, plural, one {Publish this question} other {Publish these {count} questions}}",
  "forms.publish.blockers.publishing": "Publishing…",
  "forms.publish.blockers.confirmTitle":
    "{count, plural, one {Publish {count} question?} other {Publish {count} questions?}}",
  "forms.publish.blockers.confirmBody":
    "Once a question is published, it cannot be edited. To change it later, you create a new version.",
  "forms.publish.blockers.failed": "{published} published before one was refused. {message}",
  "forms.publish.blockers.builderLink": "Fix issues",
  "forms.publish.blockers.next":
    "You can publish the draft once nothing blocks it. You can still publish an existing version now.",

  "forms.workflow.release": "Publish version {version} to {environment}",
  "forms.workflow.publishedForm": "Published form",
  "forms.workflow.sourceCandidate":
    "Published from {environment}, where version {version} is live now.",
  "forms.workflow.firstRelease":
    "Version {version} will be the first version live in {environment}.",
  "forms.workflow.replacesVersion":
    "Version {version} will replace version {current} in {environment}.",
  "forms.workflow.reviewLoading": "Loading version {version}…",
  "forms.workflow.reviewFailed": "Could not load the version. Close this and try again.",
  "forms.workflow.alreadyReleased": "Version {version} is already live in {environment}.",
  "forms.workflow.noPublishPermission":
    "Publishing a draft needs Edit forms and Publish forms in this workspace.",
  "forms.workflow.noReleasePermission":
    "Needs Publish forms in {environment}. The Publishers group carries it; ask a Workspace administrator.",
  "forms.workflow.noCandidate":
    "No version can go to {environment} yet. Publish a version to another environment first.",
  "forms.workflow.reviewVersion": "Review version {version}",
  "forms.workflow.testRequired":
    "Publish this version to another environment first, then switch to production and publish it there.",
  "forms.workflow.noEditPermission":
    "You do not have permission to edit form drafts in this workspace.",
  "forms.workflow.noReleasedVersion":
    "Nothing is live in this environment yet. Pick a version on Versions to review and publish it.",
  "forms.workflow.reviewCurrent": "Live now: v{version}",

  "forms.preview.heading": "Preview",
  "forms.preview.banner": "Draft preview",

  "forms.preview.frame": "Respondent view",
  "forms.preview.explain":
    "This is what respondents see. Try answers to test your rules. Nothing is saved.",
  "forms.preview.stepOf": "Step {index} of {total}: {title}",

  "forms.preview.stepOfInstance": "Step {index} of {total}: {title}, {instance}",
  "forms.preview.previous": "Previous step",
  "forms.preview.next": "Next step",

  "forms.preview.instances": "Entries in {group}",
  "forms.preview.reset": "Reset answers",
  "forms.preview.loading": "Loading preview…",
  "forms.preview.unavailable": "This draft cannot be previewed yet.",
  "forms.preview.unavailableHint": "Fix these to see the preview.",

  "forms.preview.unavailableAnnounce":
    "{count, plural, one {Preview unavailable: {count} issue to fix, listed below.} other {Preview unavailable: {count} issues to fix, listed below.}}",
  "forms.preview.failed": "Could not load the preview. {message}",
  "forms.preview.emptyStep": "Nothing on this step is visible for the answers so far.",
  "forms.preview.noSteps": "This draft has no steps to preview yet.",
  "forms.preview.needsEdit":
    "Previewing this draft needs Edit forms in this workspace. Edit forms comes from {group}.",
  "forms.preview.complete": "Every required question on every visible step is answered.",
  "forms.preview.stamps": "Compiler {compilerVersion} · A2UI spec {a2uiSpecVersion}",

  "forms.history.intro": "Every version, exactly as respondents saw it.",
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
  "forms.history.stored": "Exactly as respondents on version {version} saw it.",
  "forms.history.readOnly": "Read only. A version never changes.",

  "forms.history.frame": "Respondent view",
  "forms.history.backToHistory": "Back to version history",
  "forms.history.stepOf": "Step {index} of {total}: {title}",
  "forms.history.dateBoundsAsWritten": "Allowed dates, as written: {bounds}.",
  "forms.history.failed": "Could not load that version. {message}",
  "forms.history.compare": "Compare",
  "forms.history.clearCompare": "Clear comparison",
  "forms.history.olderLabel": "Older version",
  "forms.history.newerLabel": "Newer version",
  "forms.history.compareNone": "Pick two versions to compare.",
  "forms.history.compareHeading": "v{older} compared with v{newer}",
  "forms.history.compareIdentical": "No differences.",
  "forms.history.compareCounts": "{added}, {removed}.",
  "forms.history.compareAdded":
    "{count, plural, one {{count} line added} other {{count} lines added}}",
  "forms.history.compareRemoved":
    "{count, plural, one {{count} line removed} other {{count} lines removed}}",
  "forms.history.compareTooLarge": "Too many changes to show here.",
  "forms.history.compareRowAdded": "Added",
  "forms.history.compareRowRemoved": "Removed",
  "forms.history.compareRowSame": "Unchanged",

  "forms.links.heading": "Secure links",
  "forms.links.needsPublish":
    "Publish this form before creating links. A link opens the version that is live in its environment, and there is not one yet.",
  /** Also the screen and card copy for the API's FORM_NOT_RELEASED, so it has to stand alone. */
  "forms.links.notLiveHere":
    "This form is not live in this environment, so a link here would lead nowhere. Publish a version here first.",
  "forms.links.mint": "Create links",
  /** Restate the environment in title and confirmation because links determine where respondent answers land. */
  "forms.links.mintTitle": "Create secure links for {environment}",
  "forms.links.mintEnvironment":
    "These links open the form in {environment} only. A link for any environment other than Production shows the environment's name in its address.",
  "forms.links.expiresAt": "Expires",
  /** Link expiry is end-of-day UTC; operator-local table display must not change that promise. */
  "forms.links.expiresAtHint": "The link stops working at the end of this day, UTC, used or not.",
  "forms.links.oneTime": "One-time (stops working after the first use)",
  "forms.links.count": "How many",
  "forms.links.countHint": "Up to {max} at a time.",
  "forms.links.confirmMint": "Create for {environment}",
  "forms.links.pending": "Creating…",
  "forms.links.cancel": "Cancel",
  "forms.links.mintFailed": "No links were created. {message}",
  "forms.links.mintedTitle":
    "{count, plural, one {{count} link created} other {{count} links created}}",
  "forms.links.mintedOnce": "Copy these now. You will not be able to see them again.",
  "forms.links.mintedEnvironment": "These links are for {environment}.",
  /** Never announce bearer URLs aloud; announce success and the one-time opportunity to copy them. */
  "forms.links.mintedAnnounce":
    "{count, plural, one {{count} secure link created. It is listed below and cannot be shown again.} other {{count} secure links created. They are listed below and cannot be shown again.}}",
  "forms.links.copy": "Copy link",
  "forms.links.copyNumbered": "Copy link {number}",
  "forms.publicLink.heading": "Public form link",
  "forms.publicLink.copy": "Copy link",
  "forms.publicLink.opensNewTab": "(opens in a new tab)",
  "forms.publicLink.helpLabel": "What is this link?",

  "forms.publicLink.hintOpen":
    "Anyone with this link can start a response while the form is published and open. It never expires and can be used any number of times, unlike the secure links below.",
  "forms.publicLink.hintClosed":
    "This form is closed, so anyone opening this link is told so. The address stays the same and works again if you reopen the form.",
  "forms.links.copied": "Link copied to the clipboard.",
  "forms.links.copyFailed": "Could not copy the link. Select the text and copy it yourself.",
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
    "The link stops working straight away and cannot be restored. Anyone who already started with it can finish.",
  "forms.links.confirmRevoke": "Revoke it in {environment}",
  "forms.links.revoked": "That link is revoked.",
  "forms.links.revokeFailed": "Could not revoke the link. {message}",
  "forms.links.noPublicAddress":
    "{environment} has no public form link. It is reached through secure links only, which keeps its versions off the open internet.",
  "forms.links.environmentScope":
    "Showing links for {environment}. A link for another environment is listed, and can be revoked, under that environment.",
  "forms.links.listFailed": "Could not load the links. {message}",

  "forms.error.invalidLinkId": "That is not a valid link.",
  "forms.error.linkNotFound": "That link no longer exists, or it is already revoked.",
  "forms.error.linkExpiryInvalid": "Pick an expiry in the future.",
  "forms.error.invalidLinkBatch": "Ask for between 1 and {max} links.",
  "forms.error.noDraft": "There is no draft to publish.",
  "forms.error.publishRejected": "The draft cannot be published yet. The reasons are listed below.",
  "forms.error.previewRejected": "The draft cannot be previewed yet. The reasons are listed below.",

  "forms.error.previewUnavailable": "Could not update the preview. Reset answers to start again.",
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
  "agent.context.form.webhooks": "Form {subject}: webhooks, without message contents",
  "agent.context.form.responses": "Form {subject}: response details, no answers",
  "agent.context.form.response": "Form {subject}: response {session}, details only, no answers",
  "agent.context.form.availability": "Form {subject}: availability in this environment",
  "agent.context.form.erase": "Form {subject}: erasure by response ID, no answers",
  "agent.context.questions": "The question library",
  "agent.context.questions.new": "A new question, nothing saved yet",
  "agent.context.question": "Question {subject}",
  "agent.context.access": "Your own access",
  "agent.context.operations": "Forms and their state",
  "agent.context.responses": "Response details across forms, no answers",
  "agent.context.erasures": "Erasure requests and their state",
  "agent.context.settings": "Workspace settings",
  "agent.context.site.library": "Shared question library",
  "agent.context.webhooks": "Webhooks and their deliveries, without message contents",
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
  "agent.trimmed":
    "This conversation reached its length limit, so the oldest messages were dropped.",
  "agent.sidebar.shown": "Showed the sidebar and closed the assistant.",
  "forms.assist.step.project_draft": "Trying the draft out",
  "forms.assist.step.other": "Working on your request",
  "forms.assist.step.test_rule": "Trying a rule out",
  "forms.assist.step.diff_form_versions": "Comparing two versions",
  "forms.assist.step.count_links": "Counting the links",
  "forms.assist.step.list_responses": "Listing the responses",
  "forms.assist.step.count_responses": "Counting the responses",
  "forms.assist.step.delivery_status": "Checking the deliveries",
  "forms.assist.step.count_dead_letters": "Counting the failed deliveries",
  "forms.assist.step.diff_question_versions": "Comparing two question versions",
  "forms.assist.step.search_forms": "Searching the forms",
  "forms.assist.step.list_questions": "Listing the question library",
  "forms.assist.step.read_question": "Reading a question",
  "forms.assist.step.read_form": "Reading a form",
  "forms.assist.step.list_form_versions": "Listing the versions",
  "forms.assist.step.list_releases": "Checking where this form is live",
  "forms.assist.step.list_links": "Listing the links",
  "forms.assist.step.list_webhooks": "Listing the webhooks",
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
  "forms.assist.newQuestionsGroup":
    "{count, plural, one {publish the question that is not published yet, from the question library.} other {publish the {count} questions that are not published yet, from the question library.}}",
  "forms.assist.definition.type": "Type",
  "forms.assist.definition.label": "Label",
  "forms.assist.definition.help": "Help text",
  /** The question editor's own sentence, so the card and the editor read the same. */
  "forms.assist.definition.requiredYes": "An answer is required",
  "forms.assist.definition.requiredNo": "An answer is optional",
  "forms.assist.definition.constraints": "Answer limits",
  "forms.assist.definition.messages": "Validation messages",
  "forms.assist.definition.options": "Options",
  "forms.assist.definition.other": "Other fields",
  /** A constraint and the message beside it are named for the reader, never by their field. */
  "forms.assist.definition.field.minLength": "Fewest characters",
  "forms.assist.definition.field.maxLength": "Most characters",
  "forms.assist.definition.field.pattern": "Pattern",
  /** The shape itself is a regular expression, which is not a thing to read and confirm, so the card only says one is set. */
  "forms.assist.definition.patternSet": "Checked against a pattern",
  "forms.assist.definition.field.integer": "Whole numbers only",
  "forms.assist.definition.field.decimalPlaces": "Decimal places",
  "forms.assist.definition.field.min": "Smallest value",
  "forms.assist.definition.field.max": "Largest value",
  "forms.assist.definition.field.dateMin": "Earliest date",
  "forms.assist.definition.field.dateMax": "Latest date",
  "forms.assist.definition.field.minSelected": "Fewest selections",
  "forms.assist.definition.field.maxSelected": "Most selections",
  "forms.assist.definition.field.exclusive":
    "Message when an only-answer option is picked with others",
  "forms.assist.definition.optionStandsAlone": "only answer",
  "forms.assist.definition.field.required": "Has to be answered",
  "forms.assist.definition.field.yesLabel": "Wording of the yes answer",
  "forms.assist.definition.field.noLabel": "Wording of the no answer",
  "forms.assist.newQuestionFromStep":
    "{question} is a new question, added to the library by step {step} of this plan and not published yet. Publish it from the question library before you publish this form.",

  /** Action-card consequences must mirror ordinary dialog consequences and come only from registered catalog templates, never model prose. */
  "agent.card.planTitle":
    "{count, plural, one {{subject}: {count} step} other {{subject}: {count} steps}}",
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
  "forms.assist.definition.questionId": "ID",
  "agent.card.question.publishMany.version": "{question} (version {version})",
  "agent.card.question.publish.consequence":
    "Publishes this version's wording, which then never changes, so forms can use it.",
  "agent.card.question.deprecate.title": "Retire version {version} of the question {question}",
  "agent.card.question.deprecate.consequence":
    "Published forms keep it in the steps where they have it. No form can add it anywhere new, including a draft that added it but has not published yet.",
  "agent.card.question.newVersion.title": "Start a new version of the question {question}",
  "agent.card.question.newVersion.consequence":
    "Starts a new version copied from the latest one, not published yet.",
  "agent.card.form.create.title": "Create the {form} form",
  "agent.card.form.create.consequence":
    "Creates the form with an empty draft. Its short name cannot be changed afterwards.",
  "agent.card.form.publish.title": "Publish {form} to {environment}",
  "agent.card.form.publish.consequence":
    "Publishes the draft as a new version and makes it live in {environment} for anyone starting from now.",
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
    "Spam protection for this form. Changes take effect straight away, without publishing.",
  "agent.card.form.close.title": "Close {form} to new responses in {environment}",
  "agent.card.form.close.consequence":
    "No new responses can start in {environment}. Responses already in progress carry on.",
  "agent.card.form.reopen.title": "Reopen {form} in {environment}",
  "agent.card.form.reopen.consequence":
    "New responses can start in {environment} again, on the version live there.",
  "agent.card.webhook.create.title": "Add a webhook at {url}",
  "agent.card.webhook.create.consequence":
    "This form's responses are sent to that address in {environment}, signed with a secret.",
  "agent.card.webhook.create.secret":
    "The signing secret is shown here once and never reaches the assistant.",
  "agent.card.webhook.rotate.title": "Replace the signing secret of webhook {webhookId}",
  "agent.card.webhook.rotate.consequence":
    "Every receiving system still checking with the old secret starts rejecting messages as soon as the next one is signed.",
  "agent.card.webhook.retarget.title": "Change webhook {webhookId} to {url}",
  "agent.card.webhook.retarget.consequence":
    "Messages waiting for this webhook go to the new address on their next attempt. Only one being sent right now still goes to the old address.",
  "agent.card.webhook.reactivate.title": "Reactivate webhook {webhookId}",
  "agent.card.webhook.reactivate.consequence":
    "Responses are sent to that webhook again in {environment}.",
  "agent.card.webhook.deactivate.title": "Stop sending to webhook {webhookId}",
  "agent.card.webhook.deactivate.consequence":
    "The webhook and its delivery history stay. A message already on its way keeps its own retries.",
  "agent.card.webhook.redeliver.title": "Send {deliveryId} again",
  "agent.card.webhook.redeliver.consequence":
    "The delivery is queued again and tried on the next delivery round.",
  "agent.card.link.mint.title": "Create test links for {form}",
  "agent.card.link.mint.title.counted":
    "{count, plural, one {Create {count} test link for {form}} other {Create {count} test links for {form}}}",
  "agent.card.link.mint.title.prod": "Create secure links for {form}",
  "agent.card.link.mint.title.prod.counted":
    "{count, plural, one {Create {count} secure link for {form}} other {Create {count} secure links for {form}}}",
  "agent.card.link.mint.consequence":
    "Anyone holding a link can open this form and answer it. The addresses are shown once, on this card.",
  "agent.card.response.erase.title": "Erase response {sessionId}",
  "agent.card.response.erase.consequence":
    "The answers and the submission are deleted. There is no undo, no archive and no restore.",
  "agent.card.response.erase.tombstone":
    "An erasure record stays: the response ID, the form, the version, when it was erased and why. It holds no answers. The audit records who erased it.",
  "agent.card.response.unflag.title": "Send the held-back response {sessionId} to webhooks",
  "agent.card.response.unflag.consequence":
    "The held-back response is sent to this form's webhooks. The response itself does not change.",
  "agent.card.response.export.title": "Export this form's responses as {format}",
  "agent.card.response.export.consequence":
    "The file is built from the responses these filters match and downloads in your browser.",
  "agent.card.response.export.handOff":
    "Confirm opens the export dialog with these filters. You press Export, and no part of the file is returned to the assistant.",
  "agent.card.theme.derive.title": "Read a website for a theme",
  "agent.card.theme.derive.consequence":
    "{product} reads that one page once and takes its colours, heading font and logo. No theme is saved and the form does not change.",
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
    "The address {product} will read, in full. It must start with https://",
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
    "This switch decides whether publishing to production, a production webhook change and giving yourself access to responses need a second person.",
  "agent.card.link.revoke.title": "Revoke link {linkId}",
  "agent.card.link.revoke.consequence":
    "The link stops working from now on. Anyone already filling in the form with it can finish.",

  "agent.card.environment.production":
    "This is production. Real respondents get this from the moment you confirm, and what they have already sent is untouched.",
  /** Every other production step: the environment is worth naming, a warning about the form is not. */
  "agent.card.environment.prodNote": "This is production, where real respondents answer.",
  "agent.card.environmentLabel": "Environment",
  "agent.card.usesStep": "Uses what step {step} makes",

  "agent.card.fromStepShort": "step {step}'s {field}",

  "agent.card.openCreated": "Open what this created",
  "agent.card.arg.formId": "Form",
  "agent.card.arg.slug": "Short name",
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
  "agent.card.arg.url": "Webhook address",
  "agent.card.arg.active": "Delivering",
  "agent.card.arg.webhookId": "Webhook",
  "agent.card.arg.deliveryId": "Delivery",
  "agent.card.arg.sessionId": "Response ID",
  "agent.card.arg.reason": "Reason",
  "agent.card.arg.format": "File format",
  "agent.card.arg.shape": "CSV layout",
  "agent.card.arg.from": "From day",
  "agent.card.arg.to": "To day",
  "agent.card.arg.challengeRequired": "Require a bot check before answering",
  "agent.card.arg.minSubmitMs": "Minimum time from start to submit (milliseconds)",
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
  "agent.card.arg.unset": "This site's own setting",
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
  "agent.card.reveal.links":
    "{count, plural, one {{count} address, shown once} other {{count} addresses, shown once}}",
  "agent.card.reveal.links.note":
    "Copy or download these now. Only a link's state is stored, never its address, so they cannot be shown again.",
  /** Number the control, never name the address: this label is read aloud and a bearer address must not be. */
  "agent.card.reveal.copy": "Copy link",
  "agent.card.reveal.copyNumbered": "Copy link {number}",
  "agent.card.reveal.csv":
    "{count, plural, one {Download the link as CSV} other {Download all as CSV}}",
  "agent.card.reveal.dismiss": "Hide",
  "agent.card.reveal.dismissHint":
    "{count, plural, one {Hiding this clears it from the card, and it cannot be shown again.} other {Hiding these clears them from the card, and they cannot be shown again.}}",
  "agent.card.reveal.dismissAsk":
    "{count, plural, one {Hide this? It cannot be shown again.} other {Hide these? They cannot be shown again.}}",
  "agent.card.reveal.dismissKeep": "Keep showing",
  "agent.card.reveal.dismissFinal": "Hide for good",
  "agent.card.typed.label": "Type the last 8 characters of the response ID to confirm",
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
  "agent.card.expiresIn":
    "{count, plural, one {This card expires in {count} minute} other {This card expires in {count} minutes}}",
  "agent.card.expiredAsk": "This card expired - ask again",
  "agent.card.handOffHint":
    "This step finishes on the screen itself. Confirm opens that control with these values filled in.",

  "agent.card.result.done":
    "{count, plural, one {Done. The step ran, confirmed by you.} other {Done. All {count} steps ran, confirmed by you.}}",
  "agent.card.result.stopped": "Stopped at step {step}. {ran} of {count} ran; nothing was retried.",
  "agent.card.result.stoppedByYou": "Stopped by you. {ran} of {count} ran.",
  "agent.card.result.held": "Held at step {step} for an approver. {ran} of {count} ran.",
  "agent.card.result.cancelled": "Cancelled by you. Nothing was sent.",
  "agent.card.result.expired": "Expired. Ask again for a fresh proposal.",
  "agent.card.live.running": "Step {step} of {count} running",

  "agent.card.note.unresolvedReference": "This step needed a value an earlier step did not report.",
  "agent.card.note.unreachable": "The request did not reach {product}.",
  "agent.card.note.acceptUndecided":
    "The builder is waiting for a decision about the assistant's last change.",
  "agent.card.note.stale": "This proposal is more than ten minutes old. Ask the assistant again.",
  "agent.card.note.heldForApprover":
    "Nothing has changed yet. An approver has to approve this before it takes effect.",
  "agent.card.note.draftMoved":
    "This form's saved draft has changed since the plan was proposed. Ask the assistant again.",
  "agent.card.note.notWired": "This screen's control is not connected to the assistant yet.",
  "agent.card.note.noBuilder":
    "This draft can only be applied from the form's own screen, with the builder open.",
  "agent.card.note.unknownRole": "That is not a role a member of this workspace can have.",
  "agent.card.note.noDraftToPublish":
    "There is no draft to publish into that environment any more. Read the form again and ask for a fresh proposal.",
  "agent.card.note.noVersionToPublish":
    "That version cannot be published to that environment any more. Read the form again and ask for a new proposal.",

  /** The marker links to the existing card and must never become another Confirm action. */
  "agent.marker.text": "proposed · Review",
  "agent.marker.description":
    "Moves focus to the assistant's card for {summary}. Nothing runs from here.",

  "agent.launcher.toReview": "1 action to review",

  /** Never expose provider messages, error codes, URLs or keys; retry guidance comes from the upstream retryability classification. */
  "forms.assist.error.PROVIDER_ERROR": "The assistant is unavailable right now. Try again shortly.",
  "forms.assist.error.PROVIDER_REJECTED":
    "The model provider refused this request, and trying again will not help. Check the provider account and the assistant settings for this site.",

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
  "ops.common.copyFailed": "Could not copy that. Select the text and copy it yourself.",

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
  "ops.responses.filter.ignored":
    "{count, plural, one {{count} filter in the address was not applied, because {fields} has a value it does not accept.} other {{count} filters in the address were not applied, because {fields} have values they do not accept.}}",
  "ops.responses.table": "Submitted responses",
  "ops.responses.column.sessionId": "Response ID",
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
  "ops.responses.reason.HONEYPOT": "A hidden spam-trap field was filled in",
  "ops.responses.reason.MIN_TIME": "Submitted faster than the minimum time",
  "ops.responses.reason.RATE_ANOMALY": "Submitted at an unusual rate",
  "ops.responses.reason.unknown": "Flagged as {reason}",

  "ops.responses.emptyTitle": "No responses yet",
  "ops.responses.empty": "Nothing has been submitted to this form in {environment} yet.",
  "ops.responses.environmentScope":
    "Showing responses submitted in {environment}. Responses from another environment are listed under that environment.",
  "ops.responses.filteredEmpty": "No responses match these filters.",
  "ops.responses.total": "{count, plural, one {{count} response} other {{count} responses}}",
  /** The accessible name must include the painted abbreviation for speech input and the complete ID for unambiguous identification. */
  "ops.responses.open": "{shownId}, open response {sessionId}",
  "ops.responses.listFailed": "Could not load the responses. {message}",

  "ops.export.open": "Export",
  "ops.export.title": "Export responses",
  "ops.export.format": "Format",
  "ops.export.csv": "CSV",
  "ops.export.json": "JSON",
  "ops.export.version": "Version",
  "ops.export.pickVersion": "Choose a version",
  "ops.export.versionRequired":
    "A CSV has one column per question of one version, so choose a version.",
  "ops.export.versionIgnored":
    "Each JSON record says which version it answered, so no version is needed.",
  /** Wide CSV headers depend on the frozen version maximum; consumers need a pinned version. Long shape avoids that changing-width contract. */
  "ops.export.shape": "CSV layout",
  "ops.export.shapeLong": "Repeating groups in separate files (default)",
  "ops.export.shapeWide": "Repeating groups in numbered columns",
  "ops.export.shapeLongHint":
    "Each repeating group gets its own file beside the main one, downloaded together as a zip. The columns are the questions, so they stay the same when a later version allows more entries.",
  "ops.export.shapeWideHint":
    "One file, with a repeating group's answers in numbered columns such as q_passport__1. There are as many columns as this version allows entries, so a later version with a higher maximum has more columns. Export the same version each time if another system reads the file.",
  "ops.export.shapeIgnored":
    "JSON keeps repeated answers inside each record, so it has one layout.",
  "ops.export.from": "Submitted from",
  "ops.export.to": "Submitted to",
  "ops.export.dayHint": "Whole days, in {zone}.",
  "ops.export.download": "Download",
  "ops.export.environmentChanged":
    "Nothing was exported, because the export was asked for in a different environment from the one you are in now, {environment}. Export again from this page.",
  "ops.export.environmentUnconfirmed":
    "Nothing was exported, because this page could not confirm which environment to export from. Reload the page and export again.",
  "ops.export.noVersions": "This form has no version to export from.",
  "ops.export.versionsUnknown":
    "Could not load this form's versions, so a version cannot be chosen. A JSON export still works: each record says which version it answered.",
  /** Empty CSV contains a header; empty JSON is an empty array. State the selected format rather than promising one shape for both. */
  "ops.export.emptyNote.csv": "If nothing matches, the CSV has only its header row.",
  "ops.export.emptyNote.json": "If nothing matches, the JSON is an empty list.",

  "ops.detail.heading": "Response {sessionId}",
  "ops.detail.moreActions": "More actions",
  "ops.detail.back": "Back to responses",
  "ops.detail.optionValue": "{label} ({optionId})",
  "ops.detail.answers": "Submitted answers",
  "ops.detail.answersIntro":
    "The answers as submitted, each under the question wording this form version used.",
  "ops.detail.ledger": "Answer history",
  "ops.detail.ledgerIntro":
    "Every change the respondent made, oldest first. A change is added as a new entry; earlier entries are never rewritten.",
  "ops.detail.ledgerEmpty": "No changes are recorded for this response.",
  "ops.detail.ledgerRetracted": "cleared",
  "ops.detail.ledgerAnswered": "answered",
  "ops.detail.submittedAt": "Submitted",
  "ops.detail.version": "Form version",
  "ops.detail.access": "Access",
  "ops.detail.contentHash": "Answer fingerprint",
  "ops.detail.contentHashHint":
    "Worked out from the submitted answers. Working it out again and getting the same value proves the answers have not changed.",
  "ops.detail.noAnswer": "Not answered",
  "ops.detail.emptyAnswer": "Answered with an empty value",

  "ops.detail.secureLinkNote":
    "This response came in through a secure link. The link itself is on the form's Links screen.",
  "ops.detail.secureLinkGo": "Open the Links screen",
  "ops.detail.flagged": "Flagged: {reason}",
  "ops.detail.flaggedNote":
    "The response is saved, but it is not sent to this form's webhooks until somebody sends it on.",
  "ops.detail.unflag": "Send to webhooks",
  "ops.detail.unflagTitle": "Send this response to this form's webhooks?",
  "ops.detail.unflagBody":
    "The response is queued to be sent to this form's webhooks. Once a receiving system has it, it cannot be recalled.",
  "ops.detail.confirmUnflag": "Send it",
  "ops.detail.unflagged": "Queued to be sent to this form's webhooks.",
  "ops.detail.unflagNoop": "This response is not held back, so there was nothing to send on.",
  "ops.detail.unflagFailed": "Could not send it on. {message}",
  "ops.detail.loadFailed": "Could not load this response. {message}",
  "ops.detail.labelsFailed":
    "Could not load the question wording, so each answer is shown under its question ID.",

  "ops.erase.button": "Erase respondent data…",
  "ops.erase.moreAction": "Erase responses",
  "ops.erase.title": "Erase this response from {environment}?",
  "ops.erase.irreversible":
    "Every answer in this response and its submission are deleted. This cannot be undone, and nothing on this screen can restore it.",
  "ops.erase.tombstoneStays":
    "An erasure record stays: the response ID, the form, the version, when it was erased and why. It holds no answers.",
  /** Delivered events belong to the consumer. Erasure cancels undelivered events and redacts retained outbox answers; copy must not imply they may still send. */
  "ops.erase.consumersUnaffected":
    "Anything already sent to a webhook stays with the receiving system, which is responsible for erasing its own copy. Anything not sent yet is cancelled and never sent, and {product}'s own queued copy of the answers is removed.",
  "ops.erase.reason": "Reason",
  "ops.erase.reason.subject_request": "Request from the respondent",
  "ops.erase.reason.retention_policy": "Retention policy",
  "ops.erase.reason.operator_error": "Entered in error",
  "ops.erase.confirmLabel": "Type the last 8 characters of the response ID to confirm",
  "ops.erase.token": "Response ID {sessionId}, ending {token}",
  "ops.erase.confirmHint": "Type {token} exactly: the highlighted end of the response ID.",
  "ops.erase.mismatch":
    "That does not match the end of the response ID, so it cannot be erased yet.",
  "ops.erase.confirm": "Erase permanently from {environment}",
  "ops.erase.done": "Response {sessionId} has been erased.",
  "ops.erase.alreadyErased": "That response was already erased. Nothing changed.",
  "ops.erase.failed": "Nothing was erased. {message}",
  "ops.bulkErase.select": "Select {sessionId}",
  "ops.bulkErase.selectPage": "Select every response on this page",
  "ops.bulkErase.selected":
    "{count, plural, one {{count} response selected} other {{count} responses selected}}",
  "ops.bulkErase.open": "Erase responses…",
  "ops.bulkErase.clear": "Clear selection",
  "ops.bulkErase.title":
    "{count, plural, one {Erase {count} response from {environment}?} other {Erase {count} responses from {environment}?}}",
  "ops.bulkErase.irreversible":
    "Every answer in each selected response and its submission are deleted. This cannot be undone, and nothing on this screen can restore them.",
  "ops.bulkErase.tombstonesStay":
    "An erasure record stays for each one: the response ID, the form, the version, when it was erased and why. It holds no answers.",
  "ops.bulkErase.consumersUnaffected":
    "Anything already sent to a webhook stays with the receiving system, which is responsible for erasing its own copy. Anything not sent yet is cancelled and never sent.",
  "ops.bulkErase.confirmLabel": "Type the form's short name, {name}, to confirm",
  "ops.bulkErase.mismatch":
    "That does not match the form's short name, so they cannot be erased yet.",
  "ops.bulkErase.confirm":
    "{count, plural, one {Erase {count} response permanently from {environment}} other {Erase {count} responses permanently from {environment}}}",
  "ops.bulkErase.done":
    "{count, plural, one {{count} response was erased.} other {{count} responses were erased.}}",

  /** Cross-environment erasure is a navigation offer, never an automatic action or a claim that erasure already occurred. */
  "ops.erase.elsewhere.title": "This response ID is also in another environment",
  "ops.erase.elsewhere.body":
    "Erasing here erases nothing in any other environment. To finish an erasure request, go to each environment below and erase it there. Each one asks you to confirm again, and names its own environment.",
  "ops.erase.elsewhere.go": "Go to {environment}",
  "ops.erase.elsewhere.done": "{environment}: already erased there",
  "ops.erase.elsewhere.pending": "{environment}: not erased there yet",

  "ops.erase.known.intro":
    "Erase one response in {environment} by its response ID. Responses are not listed here, so the ID comes from the erasure request.",
  "ops.erase.known.denied":
    "Erasing responses in {environment} needs Erase responses there, which {group} gives. Erasing does not need View responses.",
  "ops.erase.known.deniedNoGroup":
    "Erasing responses in {environment} needs Erase responses there. Ask a Workspace administrator. Erasing does not need View responses.",
  "ops.unavailable.availability": "Needs Publish forms in {environment}.",
  "ops.unavailable.responsesHeading": "Responses are not available in {environment}",
  "ops.unavailable.responsesElsewhere":
    "You have View responses in {environments} only. {group} gives it in {environment}.",
  "ops.unavailable.responsesSuspended":
    "Your View responses in {environment} is suspended until a Workspace administrator re-confirms it.",
  "ops.unavailable.myAccess": "My access",
  "ops.unavailable.responsesNone":
    "View responses in {environment} comes from {group}. Ask a Workspace administrator.",
  "ops.erase.known.sessionLabel": "Response ID",
  "ops.erase.known.find": "Find this response",
  "ops.erase.known.required": "Enter a response ID.",
  "ops.erase.known.missing": "There is no response {sessionId} for this form in {environment}.",
  "ops.erase.known.found": "Found response {sessionId} in {environment}.",
  "ops.erase.known.lookupFailed": "Could not look up that response. {message}",

  "ops.tombstone.title": "Erased",
  "ops.tombstone.body":
    "This response's answers were erased. What remains is the erasure record below.",
  "ops.tombstone.sessionId": "Response ID",
  "ops.tombstone.formVersion": "Form version",
  "ops.tombstone.erasedAt": "Erased",
  "ops.tombstone.reason": "Reason",
  /** Quote unfamiliar stored reasons inside catalog prose; never present raw database tokens as authored sentences. */
  "ops.erase.reason.unknown": "Recorded as {reason}",

  "ops.erasures.title": "Erasure log",
  "ops.erasures.table": "Erasure records",
  "ops.erasures.column.sessionId": "Response ID",
  "ops.erasures.column.formId": "Form",
  "ops.erasures.column.formVersion": "Version",
  "ops.erasures.column.erasedAt": "Erased",
  "ops.erasures.column.reason": "Reason",
  "ops.erasures.emptyTitle": "No erasures recorded",
  "ops.erasures.empty": "Nothing has been erased in {environment}.",
  "ops.erasures.environmentScope":
    "Showing erasures made in {environment}. Erasures made in another environment are listed under that environment.",
  "ops.erasures.total": "{count, plural, one {{count} erasure} other {{count} erasures}}",
  "ops.erasures.loadFailed": "Could not load the erasure log. {message}",

  "ops.webhooks.heading": "Webhooks",
  /** Flagged submissions withhold webhook events until an operator sends them on; never promise delivery for every submission. */
  "ops.webhooks.intro":
    "Each active webhook is sent a signed message for every submitted response, except a flagged one, which is held back until somebody sends it on from the response.",
  "ops.webhooks.add": "Add webhook",
  "ops.webhooks.addTitle": "Add a webhook",
  "ops.webhooks.url": "Webhook address",
  "ops.webhooks.urlHint": "Must start with https://, unless this site allows private addresses.",
  "ops.webhooks.maskedNote":
    "The part after ? is hidden. Edit forms and Publish forms see the whole address.",
  "ops.webhooks.activeNow": "Start sending to it straight away",
  "ops.webhooks.create": "Save webhook",
  "ops.webhooks.table": "This form's webhooks",
  "ops.webhooks.column.webhookId": "Webhook",
  "ops.webhooks.column.url": "Address",
  "ops.webhooks.column.state": "State",
  "ops.webhooks.column.secret": "Secret",
  "ops.webhooks.column.createdAt": "Created",
  "ops.webhooks.column.actions": "Actions",
  "ops.webhooks.state.active": "Active",
  "ops.webhooks.state.inactive": "Inactive",
  "ops.webhooks.secretStored": "Saved, cannot be shown",
  "ops.webhooks.emptyTitle": "No webhooks yet",
  "ops.webhooks.empty": "This form has no webhooks in {environment}.",
  "ops.webhooks.environmentScope":
    "Showing webhooks for {environment}. A webhook for another environment is listed, and managed, under that environment.",
  "ops.webhooks.createFailed": "Could not add the webhook. {message}",
  "ops.webhooks.listFailed": "Could not load the webhooks. {message}",
  "ops.webhooks.secretTitle": "Copy this secret now",
  "ops.webhooks.secretOnce":
    "This is the only time this secret is shown. It is stored encrypted and cannot be shown again, so if you lose it, replace it with a new one.",
  "ops.webhooks.secretLabel": "Signing secret for {webhookId}",
  /** Missing create/rotate secrets indicate a contract failure; show the recovery rather than an empty reveal. */
  "ops.webhooks.secretMissing":
    "No secret came back for this webhook. Replace the secret to get one.",
  "ops.webhooks.secretDismiss": "I have copied it",
  "ops.webhooks.rotate": "Replace secret",
  "ops.webhooks.rotateTitle": "Replace the secret for {url} in {environment}?",
  "ops.webhooks.rotateRow": "Replace secret for {url}",
  "ops.webhooks.rotateBody":
    "The next message is signed with the new secret, so a receiving system still checking with the old one starts rejecting it. The new secret is shown once.",
  "ops.webhooks.confirmRotate": "Replace it in {environment}",
  "ops.webhooks.rotateFailed": "Could not replace the secret. {message}",
  "ops.webhooks.deactivate": "Deactivate",
  "ops.webhooks.deactivateTitle": "Stop sending to {url} in {environment}?",
  "ops.webhooks.deactivateRow": "Deactivate {url}",
  "ops.webhooks.deactivateBody":
    "New responses stop being sent to it. Its history stays, and messages already waiting to be sent keep their own retries.",
  "ops.webhooks.confirmDeactivate": "Deactivate it in {environment}",
  "ops.webhooks.deactivateFailed": "Could not deactivate the webhook. {message}",
  "ops.webhooks.reactivate": "Reactivate",
  "ops.webhooks.reactivateRow": "Reactivate {url}",
  "ops.webhooks.reactivateFailed": "Could not reactivate the webhook. {message}",
  "ops.webhooks.retarget": "Change address",
  "ops.webhooks.retargetTitle": "Change the address of {url} in {environment}",
  "ops.webhooks.retargetRow": "Change address of {url}",
  "ops.webhooks.retargetBody":
    "Messages already waiting for this webhook go to the new address on their next attempt, including ones sent again.",
  "ops.webhooks.confirmRetarget": "Save the address in {environment}",
  "ops.webhooks.retargetFailed": "Could not change the address. {message}",

  /** Distinguish applied production changes from changes waiting for a second account; retrying alone cannot clear approval refusals. */
  "ops.error.proposerCannotConfirm":
    "You proposed this change, so you cannot confirm it. Another approver with production access has to.",
  "ops.error.endpointChangePending":
    "This webhook already has a change waiting for approval. Confirm or withdraw that one first.",
  "ops.error.endpointProposalNotFound":
    "That change is no longer waiting in this environment. Reload to see what is waiting.",
  "ops.error.endpointProposalNotPending":
    "That change has already been confirmed or withdrawn. Reload to see where it got to.",
  "ops.proposals.stored":
    "Saved as a change waiting for approval. Nothing has changed in {environment} yet: another approver has to confirm it first.",
  "ops.proposals.heading": "Changes waiting for approval",
  "ops.proposals.intro":
    "Second approval is on for production in this workspace. None of the changes below has taken effect: each webhook still works exactly as before. An approver other than the one who proposed a change can confirm it, and either of them can withdraw it.",
  "ops.proposals.table": "Webhook changes waiting for approval",
  "ops.proposals.column.endpoint": "Webhook",
  "ops.proposals.column.change": "Proposed change",
  "ops.proposals.column.proposedBy": "Proposed by",
  "ops.proposals.column.state": "State",
  "ops.proposals.column.actions": "Actions",
  "ops.proposals.kind.create": "Add this webhook",
  "ops.proposals.kind.update": "Change this webhook",
  "ops.proposals.kind.deactivate": "Stop sending to this webhook",
  "ops.proposals.rotates": "Confirming this also replaces the signing secret.",
  "ops.proposals.state.waiting": "Waiting for an approver",
  /** Confirmed with no applied write is not live. Retrying completes application without another confirmation. */
  "ops.proposals.state.unapplied": "Confirmed, but not finished. Confirm again to finish it.",
  "ops.proposals.confirm": "Confirm",
  "ops.proposals.confirmTitle": "Confirm this webhook change in {environment}?",
  "ops.proposals.confirmIn": "Confirm it in {environment}",
  /** Consequences depend on change kind: deactivation stops delivery, while secret-only updates name no new URL. */
  "ops.proposals.confirmBody.create":
    "A new webhook in {environment} starts being sent responses at {url} as soon as you confirm.",
  "ops.proposals.confirmBody.retarget":
    "The webhook in {environment} starts sending to {url} as soon as you confirm, and stops sending to its current address.",
  "ops.proposals.confirmBody.update":
    "The webhook in {environment} keeps its current address and takes the rest of this change as soon as you confirm.",
  "ops.proposals.confirmBody.deactivate":
    "The webhook in {environment} stops being sent responses as soon as you confirm. It and its delivery history are kept.",
  "ops.proposals.confirmWarning":
    "You cannot confirm a change you proposed yourself. If this is yours, ask another approver.",
  "ops.proposals.confirmFailed": "Could not confirm that change. {message}",
  "ops.proposals.withdraw": "Withdraw",
  "ops.proposals.withdrawTitle": "Withdraw this webhook change?",
  "ops.proposals.withdrawBody":
    "The change is discarded and the webhook in {environment} stays exactly as it is. Proposing it again starts over.",
  /** Withdrawing an unapplied confirmed proposal releases the endpoint for a fresh change; nothing live needs undoing. */
  "ops.proposals.withdrawBodyConfirmed":
    "This change was confirmed but never took effect, so there is nothing live to undo. Withdrawing it frees the webhook in {environment} for a new change.",
  "ops.proposals.withdrawFailed": "Could not withdraw that change. {message}",

  "ops.deliveries.heading": "Recent deliveries",
  "ops.deliveries.intro":
    "One row per event and webhook, showing the most recent attempt to send it.",
  "ops.deliveries.table": "Recent webhook deliveries",
  "ops.deliveries.column.event": "Event",
  "ops.deliveries.column.target": "Webhook",
  "ops.deliveries.column.status": "Status",
  "ops.deliveries.column.attempts": "Failed attempts",
  "ops.deliveries.column.latency": "Time taken",
  "ops.deliveries.column.lastAttempt": "Last attempt",
  "ops.deliveries.status.delivered": "Delivered",
  "ops.deliveries.status.deadLettered": "Failed",
  "ops.deliveries.status.pending": "Pending",
  "ops.deliveries.status.cancelled": "Cancelled",
  /** Keep cancelled deliveries visible with a reason so disappearance cannot hide their outcome. */
  "ops.deliveries.cancelled.session_erased":
    "Cancelled: the response was erased, so this was never sent and its stored copy of the answers was removed.",
  "ops.deliveries.cancelled.unknown": "Cancelled. Recorded reason: {reason}.",
  "ops.deliveries.cancelledAt": "Cancelled",
  "ops.deliveries.attemptsHint":
    "Attempts that failed. A delivery that succeeded first time shows zero.",
  "ops.deliveries.latency": "{ms} ms",
  /** Redelivery clears the whole last-attempt record; absence does not prove a delivery was never tried. */
  "ops.deliveries.noAttempt":
    "No attempt yet: nothing has been sent since this delivery was queued. Sending again clears the last attempt, so a delivery queued again looks the same as one never tried.",
  "ops.deliveries.showDetail": "Show request and response for {event}",
  "ops.deliveries.hideDetail": "Hide request and response for {event}",

  "ops.deliveries.digest": "{status}, {attempts}",
  "ops.deliveries.digest.withLatency": "{status}, {attempts}, {latency}",
  "ops.deliveries.digest.attempt":
    "{count, plural, one {{count} failed attempt} other {{count} failed attempts}}",
  "ops.deliveries.attemptSummary": "This delivery",
  "ops.deliveries.requestHeaders": "Request headers",
  "ops.deliveries.signatureMasked":
    "The signature is hidden before it is stored, so this record never held it.",
  "ops.deliveries.responseCode": "Status code",
  /** The API exposes only a bounded stored prefix; do not promise a length this app cannot verify. */
  "ops.deliveries.responseBody": "Reply body (first part, as stored)",
  "ops.deliveries.noResponse": "No reply came back: {error}",
  "ops.deliveries.emptyBody": "The reply body was empty.",
  /** Erasure and retention both remove snippets; cause-free wording remains true for both. */
  "ops.deliveries.redactedBody": "The stored reply body was removed on {when}.",
  "ops.deliveries.lastError": "Last error",
  "ops.deliveries.emptyTitle": "No deliveries yet",
  "ops.deliveries.empty": "Nothing has been sent for this form yet.",
  "ops.deliveries.loadFailed": "Could not load the deliveries. {message}",

  "ops.deadLetters.heading": "Failed deliveries",
  "ops.deadLetters.intro":
    "Deliveries that failed every retry. Fix the webhook, then send them again: each one is sent on the next delivery round.",
  "ops.deadLetters.table": "Deliveries that failed every retry",
  "ops.deadLetters.column.event": "Event",
  "ops.deadLetters.column.form": "Form",
  "ops.deadLetters.column.target": "Webhook",
  "ops.deadLetters.column.attempts": "Attempts",
  "ops.deadLetters.column.lastError": "Last error",
  "ops.deadLetters.column.deadLetteredAt": "Failed",
  "ops.deadLetters.emptyTitle": "No failed deliveries",
  "ops.deadLetters.empty": "There are no failed deliveries in {environment}.",
  "ops.deadLetters.environmentScope":
    "Showing failed deliveries in {environment}. A delivery that failed in another environment is listed under that environment.",
  "ops.deadLetters.total":
    "{count, plural, one {{count} failed delivery} other {{count} failed deliveries}}",
  "ops.deadLetters.redeliver": "Send again",
  "ops.deadLetters.redeliverOne": "Send {event} to {target} again",
  "ops.deadLetters.redeliverAll": "Send all again",
  "ops.deadLetters.redeliverAllTitle": "Send every failed delivery in {environment} again?",
  "ops.deadLetters.redeliverAllBody":
    "Each one is tried again on the next delivery round. If its webhook still fails, it ends up back here.",
  "ops.deadLetters.confirmRedeliverAll": "Send them all again in {environment}",
  "ops.deadLetters.queued":
    "{count, plural, one {{count} delivery will be sent on the next round.} other {{count} deliveries will be sent on the next round.}}",
  "ops.deadLetters.redeliverFailed": "Nothing was sent again. {message}",
  "ops.deadLetters.redeliverPartial":
    "{queued} will be sent again, {failed} were refused. The refused ones are still listed below.",
  "ops.deadLetters.loadFailed": "Could not load the failed deliveries. {message}",

  "ops.error.invalidQuery": "One of those filters has a value that is not accepted.",
  "ops.error.invalidSessionId": "That is not a valid response ID.",
  "ops.error.responseNotFound": "There is no such response for this form. It may have been erased.",
  "ops.error.sessionNotFound": "There is no such response.",
  "ops.error.submissionNotFound": "That response has not been submitted.",
  "ops.error.webhookNotFound": "That webhook no longer exists on this form.",
  /** Describe the deployment target policy without naming flags: private targets may be allowed by operator configuration. */
  "ops.error.webhookUrlRejected":
    "That address cannot be used. A webhook address must be a full address and, unless this site allows private addresses, must start with https:// and not point at a private or reserved address.",
  /** Select catalog copy only from closed SSRF reason codes. Never echo API error messages or expose deployment flag values; unknown reasons use general copy. */
  "ops.error.webhookUrlNotAbsolute":
    "That address cannot be used. A webhook address must be complete, like https://example.com/hook.",
  "ops.error.webhookUrlScheme":
    "That address cannot be used. A webhook address must start with http:// or https://.",
  "ops.error.webhookUrlHttpsRequired":
    "That address cannot be used. This site only sends to addresses that start with https://.",
  "ops.error.webhookUrlPrivateHost":
    "That address cannot be used. It points at a private or reserved address, which this site does not send to.",
  "ops.error.deliveryNotFound": "That delivery no longer exists.",
  /** Never render thrown values: transport errors can carry URLs, headers or body fragments. */
  "ops.error.unexpected":
    "That did not get through, so nothing changed. Check your connection and try again.",
  /** Missing retained payload can result from erasure races or ordinary retention expiry. Both must refuse redelivery; do not narrow the message to erasure. */
  "ops.error.deliveryNotRedeliverable":
    "The response this delivery carries is no longer stored, so it will not be sent again.",
  /** Validate closed erasure reasons before recording them on tombstones that outlive respondent data. */
  "ops.error.invalidErasureReason":
    "That is not one of the erasure reasons on the list, so nothing was erased.",

  "forms.rail.steps": "Steps",
  "forms.rail.screens": "Form",
  "forms.rail.noSteps": "No steps yet",

  "forms.rail.stepPosition": "{position}.",

  /** Test response grants are grants on personal data, including real respondents. Access-group names are labels; role and scope fields alone authorize. */
  /** One workspace is the common installation, and the plural promises a choice it does not have. */
  "membership.area.titleOne": "Workspace",
  "membership.area.noWorkspaces":
    "You do not manage any workspace. Your own access is on My access, in the account menu.",
  "membership.area.loadFailed": "Could not load the workspaces. {message}",
  "membership.workspace.notFound": "There is no such workspace, or you do not manage it.",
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
  "membership.allWorkspaces.none": "There is no workspace you can open.",

  /** Plain role names, each with one line on what it allows; the wire id never reaches the screen. */
  "membership.role.formsViewer.name": "View forms",
  "membership.role.formsViewer.description":
    "Reads the workspace's questions, forms, publish history, links and webhook settings. Changes nothing.",
  "membership.role.formsEditor.name": "Edit forms",
  "membership.role.formsEditor.description":
    "Drafts and edits forms and questions, adds shared questions to forms and previews them. Publishing a draft also needs Publish forms.",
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
    "Who is in this workspace, and which access groups each person is in. Only this workspace's Workspace administrators and a Site administrator can see this list.",
  "membership.members.loadFailed": "Could not load the member list. {message}",

  "membership.members.table": "Members of this workspace and the access groups each holds",
  "membership.audit.table": "The access audit for this workspace, newest first",
  "membership.members.columnGroups": "Access groups",
  "membership.members.noGroups": "None",

  "membership.members.roleFailed": "Could not change this member. {message}",
  "membership.members.none": "Nobody has access yet.",
  "membership.members.noneHint":
    "Add a person by exact email address. Accounts are created by a Site administrator.",
  "membership.members.noMatch": "No members match these filters.",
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
    "Suspended, and giving you nothing, until a Workspace administrator re-confirms it: {groups}.",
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
  "membership.person.reconfirmFailed": "Could not re-confirm the membership. {message}",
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
    "Add a person to an access group by their exact email address. Workspace administrators cannot browse the list of accounts.",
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
    "This gives you access to responses. With Second approval on, an approver has to agree: another Workspace administrator or a Site administrator. The request lasts 7 days.",
  "membership.held.requested":
    "Request sent. It is waiting for an approver: another Workspace administrator or a Site administrator. The request lasts 7 days.",
  "membership.held.refused":
    "This gives you access to responses while Second approval is on, so an approver has to make this change: another Workspace administrator or a Site administrator.",
  "membership.refusal.notAddable":
    "No active account can be added with that address. Check it, or ask a Site administrator.",
  "membership.refusal.lastAdministrator":
    "This is the last Workspace administrator of this workspace. Appoint another one first. A Site administrator cannot remove the last one either.",
  "membership.refusal.reconfirmOwn":
    "Nobody re-confirms their own membership. Another Workspace administrator or a Site administrator does.",
  "membership.refusal.reconfirmByPerformer":
    "You reset or reactivated this account, so another administrator has to re-confirm its memberships.",
  "membership.refusal.notSuspended": "That membership is not suspended any more.",
  "membership.refusal.nameTaken": "This workspace already has an access group with that name.",
  "membership.refusal.alreadyGranted": "That person is already in this group.",
  "membership.refusal.accountBusy":
    "Another change to this account is in progress. Try again in a moment.",

  "membership.groups.heading": "Access groups",
  "membership.groups.intro":
    "People get their access by being in a group, so a group with nobody in it gives nobody anything.",
  "membership.groups.loadFailed": "Could not load the access groups. {message}",
  "membership.groups.scope": "{roles}, in {environments}",
  "membership.groups.everyEnvironment": "every environment",
  "membership.groups.columnRoles": "Roles",
  "membership.groups.columnEnvironments": "Environments",
  "membership.groups.columnHolders": "People in this group",
  "membership.groups.createName": "Name",
  "membership.groups.createEnvironments": "Environments",
  "membership.groups.environmentsHelp":
    "Choose every environment this group applies in. There is no choice meaning all of them, so an environment added later is not covered by any group until somebody adds it to one.",
  "membership.groups.environmentsEmpty": "Choose environments",
  /** The trigger draws chips, so its accessible name repeats their text (WCAG 2.5.3). */
  "membership.groups.environmentsChosen": "Environments: {environments}",
  "membership.groups.environmentsNone": "Choose environments, none chosen",
  "membership.groups.environmentsMenu": "Environments this group applies in",
  "membership.groups.noEnvironmentPicker": "This group applies in every environment.",
  "membership.groups.createSubmit": "Create group",
  "membership.groups.created":
    "Created the access group {name}. It gives nobody anything until somebody is in it.",
  "membership.groups.createFailed": "Could not create the access group. {message}",
  "membership.groups.removed":
    "The group was deleted, and everybody in it lost what it gave them. Each removal is in the access audit.",
  "membership.groups.removeFailed": "Could not delete the group. {message}",
  "membership.groups.holderAdded": "{email} is now in {name}.",
  "membership.groups.holderFailed": "Could not add them to the group. {message}",
  "membership.groups.removeHolder": "Revoke",
  /** The accessible revoke name includes its visible word and the person's email; keep the email out of the painted button to preserve narrow layouts. */
  "membership.groups.removeHolderFor": "Revoke this access group from {email}",
  "membership.groups.holderRemoved": "Removed from the group. The removal is in the access audit.",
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
  "membership.groups.updateFailed": "Could not change the access group. {message}",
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
  "membership.groups.previewPeople":
    "{count, plural, one {{count} person gains it.} other {{count} people gain it.}}",
  "membership.groups.previewNobody": "Nobody is in this group, so it gives nobody anything yet.",
  "membership.groups.selfApproval":
    "You are in this group, and this change gives you access to responses, or to responses in another environment. With Second approval on, another Workspace administrator or a Site administrator has to approve it. The request lasts 7 days.",
  "membership.groups.selfApprovalNote":
    "The request covers the roles and environments as they are now. Approving it never gives anything added later.",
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
    "One switch, three effects in production. Whoever published a version first cannot be the one to publish it to production. A webhook change needs an approver to confirm it. And nobody can give themselves access to responses, or to responses in another environment: another Workspace administrator, or a Site administrator, has to make that change. It is off by default, because a site with one account cannot meet it.",
  "membership.settings.save": "Save settings",
  "membership.settings.saved": "Settings saved. The change is in the access audit.",
  "membership.settings.saveFailed": "Could not save the settings. {message}",
  "membership.settings.name": "Workspace name",
  "membership.settings.nameSave": "Save the name",
  "membership.settings.nameDiscard": "Discard",
  "membership.settings.nameEmpty": "Enter a name.",
  "membership.settings.renamed": "Renamed to {name}. The short name does not change.",
  "membership.settings.renameFailed": "Could not rename the workspace. {message}",
  "membership.settings.identifier": "Short name: {slug}. It cannot be changed.",
  "membership.settings.secondApproval": "Second approval",
  /** Turning the rule on is refused where nobody else could approve, so the screen says so before the attempt. */
  "membership.settings.cannotTurnOn": "Second approval cannot be turned on here.",
  "membership.settings.cause.administrator":
    "No other Workspace administrator or Site administrator could approve.",
  "membership.settings.cause.publisher":
    "No other person with Publish forms in production could approve.",
  "membership.settings.cause.note":
    "An account that is not set up yet, or is disabled, does not count.",
  "membership.settings.warning": "Second approval is on and nobody else could approve.",
  "membership.settings.warning.addAdministrator": "Appoint a Workspace administrator",
  "membership.settings.warning.addPublisher": "Add somebody to an access group with Publish forms",
  "membership.settings.held":
    "Turning Second approval off is waiting for an approver: another Workspace administrator of this workspace, or a Site administrator. Nothing has changed yet.",
  "membership.settings.heldOwn": "You asked for this, so somebody else decides it.",
  "membership.settings.decided.approved":
    "Approved by {person}. Second approval is off, and the change is in the access audit.",
  "membership.settings.decided.rejected": "Rejected by {person}. Second approval stays on.",
  "membership.settings.decided.expired":
    "The last request to turn it off expired. Turn it off again to ask again.",
  "membership.settings.decided.lapsed":
    "The last request to turn it off ended without a decision, because what it asked for had changed. Turn it off again to ask again.",
  "membership.settings.requestsLink": "Requests, on the Audit screen",

  "audit.sentence.someone": "Someone",
  "audit.sentence.removed": " (removed)",
  "audit.sentence.anotherWorkspace": "another workspace",
  "audit.sentence.thisWorkspace": "this workspace",
  "audit.sentence.aForm": "a form",
  "audit.sentence.aGroup": "an access group",
  "audit.sentence.inEnvironments": " in {environments}",
  "audit.sentence.approvedBy": ", approved by {approver}",
  "audit.sentence.other": "{actor} made a change this screen cannot name yet",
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
  "audit.sentence.releaseWorkflow": "{actor} changed the publishing rules",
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
  "audit.sentence.linkMinted.one": "{actor} created a secure link for {form}",
  "audit.sentence.linkMinted": "{actor} created {count} secure links for {form}",
  "audit.sentence.linkRevoked": "{actor} revoked a secure link for {form}",
  "audit.sentence.approval.request": "{actor} asked to {request}",
  "audit.sentence.approval.approve": "{actor} approved {requester}'s request to {request}",
  "audit.sentence.approval.reject": "{actor} rejected {requester}'s request to {request}",
  "audit.sentence.approval.lapsed":
    "{requester}'s request to {request} ended without a decision, because what it asked for had changed",
  "audit.sentence.approval.expire": "{requester}'s request to {request} expired",
  "audit.sentence.request.secondApprovalOff": "turn Second approval off",
  "audit.sentence.request.selfGrant": "give themselves access",
  "audit.sentence.request.moveForm": "move {form} to another workspace",
  "audit.sentence.request.other": "make a change",
  "audit.sentence.account.create": "{actor} created an account for {person}",
  "audit.sentence.account.resend": "{actor} resent the sign-in link to {person}",
  "audit.sentence.account.claim": "{person} finished setting up their account",
  "audit.sentence.account.disable": "{actor} disabled the account of {person}",
  "audit.sentence.account.reactivate": "{actor} reactivated the account of {person}",
  "audit.sentence.account.reset": "{actor} reset sign-in for {person}",
  "audit.sentence.account.resetPassword": "{actor} reset the password of {person}",
  "audit.sentence.account.resetFactor": "{actor} reset two-step verification for {person}",
  "audit.sentence.account.unclaimedGrant":
    "{actor} added {person} to {group} in {workspace} before they had set up their account",
  "audit.sentence.account.unclaimedAdministrator":
    "{actor} appointed {person} as {role} of {workspace} before they had set up their account",
  "audit.sentence.account.other": "{actor} changed the account of {person}",
  "audit.sentence.suspendedCount.one": "; 1 membership is Suspended until re-confirmed",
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
  "audit.sentence.logoTakedown.one": "{actor} took down a logo, clearing it from 1 theme",
  "audit.sentence.logoTakedown": "{actor} took down a logo, clearing it from {count} themes",
  "audit.sentence.workspaceCreatedSite": "{actor} created the workspace {workspace}",

  "membership.audit.heading": "Audit",
  "membership.audit.tabs": "Audit",
  "membership.audit.tab.access": "Access",
  "membership.audit.tab.assistant": "Assistant",
  "membership.audit.tab.requests": "Requests",
  "membership.audit.intro":
    "Every response read, export and erasure, every grant and revoke, and every change to the settings above. Each row records what was done, never its content: no answer, nothing that identifies a respondent and no question text.",
  "membership.audit.loadFailed": "Could not load the access audit. {message}",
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
  "membership.audit.kind.link": "Secure links",
  "membership.audit.mirrored": "From Site audit",
  "membership.audit.filter.kind": "Act",
  "membership.audit.filter.kindAll": "All acts",
  "membership.audit.filter.person": "Person",
  "membership.audit.filter.personAny": "Anyone",
  "membership.audit.noneMatching": "No rows in this workspace's audit match these filters.",
  /** Audit records must survive account deletion and fall back to account IDs rather than cascading away. */
  "membership.audit.unknownActor": "{actor} (account removed)",

  "membership.requests.heading": "Requests",
  "membership.requests.intro":
    "Changes waiting for an approver in this workspace: turning Second approval off, access somebody gave themselves, and a form moved out. A held publish to production is approved on its form, not here.",
  "membership.requests.none": "Nothing is waiting for an approver.",
  "membership.requests.loadFailed": "Could not load the approval requests. {message}",
  "membership.requests.pending": "{count, plural, one {{count} pending} other {{count} pending}}",
  "membership.requests.waiting": "Needs an approver",
  "membership.requests.expiresIn":
    "{count, plural, one {Expires in {count} day.} other {Expires in {count} days.}}",
  "membership.requests.expiresToday": "Expires today.",
  "membership.requests.asked.secondApprovalOff": "{person} asked to turn Second approval off.",
  "membership.requests.asked.selfGrant":
    "{person} asked to give themselves access through {group}.",
  "membership.requests.asked.moveForm": "{person} asked to move a form out of this workspace.",
  "membership.requests.asked.other": "{person} asked for a change this screen cannot name yet.",
  "membership.requests.group": "an access group",
  "membership.requests.approve": "Approve",
  "membership.requests.reject": "Reject",
  "membership.requests.approveFor": "Approve: {request}",
  "membership.requests.rejectFor": "Reject: {request}",
  "membership.requests.ownRequest": "You asked for this, so somebody else decides it.",
  "membership.requests.status.approved": "Approved by {person}.",
  "membership.requests.status.rejected": "Rejected by {person}.",
  "membership.requests.status.expired": "Expired, so it cannot be approved any more.",
  "membership.requests.status.lapsed":
    "Ended without a decision by {person}: what the request asked for had changed, so nothing was applied. The person who asked can ask again.",
  "membership.requests.approved": "The request was approved and applied.",
  "membership.requests.rejected": "The request was rejected, and nothing was applied.",
  "membership.requests.approveFailed": "Could not approve the request. {message}",
  "membership.requests.rejectFailed": "Could not reject the request. {message}",
  "membership.requests.unknownPerson": "{actor} (account removed)",

  "membership.archive.heading": "Archive workspace",
  "membership.archive.intro":
    "Archiving is the last step for a workspace. It keeps every question and audit row, accepts no further changes, and cannot be undone: there is no unarchive.",
  "membership.archive.cannotUndo": "Archiving {name} cannot be undone.",
  "membership.archive.blocked": "Cannot archive yet",
  "membership.archive.blocker.forms":
    "{count, plural, one {{count} form is still in this workspace, closed and never-published ones included. Move it to another workspace first.} other {{count} forms are still in this workspace, closed and never-published ones included. Move each to another workspace first.}}",
  "membership.archive.blocker.shared":
    "This is the shared question library. Unmark it, or hand the library on to another workspace, first.",
  "membership.archive.openForms": "Open Forms",
  "membership.archive.act": "Archive {name}",
  "membership.archive.working": "Archiving",
  "membership.archive.typedHint": "The button stays off until the typed name matches.",
  "membership.archive.archived":
    "{name} is archived. Nothing was deleted, and there is no unarchive.",
  "membership.archive.already": "This workspace is archived. There is no unarchive.",
  "membership.archive.failed": "Could not archive the workspace. {message}",

  "membership.error.noApprover":
    "Second approval cannot be turned on here, because nobody else could approve: it needs another active Workspace administrator or Site administrator, and two active people with Publish forms in production.",
  "membership.error.requestPending":
    "You already have a request like this waiting for an approver. It has to be decided first.",
  "membership.error.requestNotFound": "There is no such approval request.",
  "membership.error.requestNotPending": "That request has already been decided.",
  "membership.error.requestExpired":
    "That request is more than 7 days old, so it cannot be approved any more.",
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
    "That workspace is archived, so it accepts no further changes.",

  "membership.agentAudit.intro":
    "Every step the assistant proposed and a person confirmed, newest first. Each step ran as the person who confirmed it, through the screen's own control, and each row records what was done, not its content.",
  "membership.agentAudit.loadFailed": "Could not load the assistant's actions. {message}",
  "membership.agentAudit.none": "The assistant has confirmed nothing in this workspace yet.",
  "membership.agentAudit.table":
    "The steps the assistant proposed and a person confirmed in this workspace, newest first",
  /** The row exists because the step committed: a refused, cancelled or failed step writes none. */
  "membership.agentAudit.confirmedOnly":
    "Every step here was confirmed by a person and then succeeded. A step that was refused, cancelled or failed records nothing.",
  "membership.agentAudit.plan":
    "{count, plural, one {One step, confirmed by {actor}} other {Plan of {count} steps, confirmed by {actor}}}",
  "membership.agentAudit.columnWhen": "Confirmed",
  "membership.agentAudit.columnActor": "Account",
  "membership.agentAudit.columnKind": "Action",
  "membership.agentAudit.columnScreen": "Screen",
  "membership.agentAudit.columnEnvironment": "Environment",
  "membership.agentAudit.columnForm": "Form",
  "membership.agentAudit.columnDetail": "Detail",
  "membership.agentAudit.empty": "-",
  "membership.agentAudit.total": "{count, plural, one {{count} step} other {{count} steps}}",
  "membership.agentAudit.unknownActor": "{actor} (account removed)",
  "membership.agentAudit.detail": "{label}: {value}",
  "membership.agentAudit.removed": "Removed since",
  "membership.agentAudit.formGone": "A form no longer in this workspace",
  "membership.agentAudit.screen.build": "Assistant",
  "membership.agentAudit.screen.other": "Another screen",
  "membership.agentAudit.act.other": "An action this screen cannot name yet",
  "membership.agentAudit.arg.revision": "Draft revision",
  "membership.agentAudit.act.draft.question": "Edited a question in the draft",
  "membership.agentAudit.act.draft.step": "Edited a step in the draft",
  "membership.agentAudit.act.draft.rule": "Edited a rule in the draft",
  "membership.agentAudit.act.draft.copy": "Edited the draft's wording",
  "membership.agentAudit.act.draft.appearance": "Changed the draft's appearance",
  "membership.agentAudit.act.draft.undo": "Undid an assistant edit",
  "membership.agentAudit.screen.question": "Question details",
  "membership.agentAudit.act.form.create": "Created a form",
  "membership.agentAudit.act.apply-draft": "Applied the assistant's draft",
  "membership.agentAudit.act.apply-draft.adopted": "Kept the assistant's draft as their own edit",
  "membership.agentAudit.act.form.saveDraft": "Saved a form's draft",
  "membership.agentAudit.act.form.publish": "Published a new form version to an environment",
  "membership.agentAudit.act.form.release": "Published an existing form version to an environment",
  "membership.agentAudit.act.form.settings": "Changed a form's spam protection",
  "membership.agentAudit.act.form.close": "Closed a form to new responses",
  "membership.agentAudit.act.form.reopen": "Reopened a form",
  "membership.agentAudit.act.link.mint": "Created secure links",
  "membership.agentAudit.act.link.revoke": "Revoked a secure link",
  "membership.agentAudit.act.response.erase": "Erased a response",
  "membership.agentAudit.act.response.unflag": "Sent a held-back response to webhooks",
  "membership.agentAudit.act.response.export": "Exported responses",
  "membership.agentAudit.act.webhook.create": "Added a webhook",
  "membership.agentAudit.act.webhook.rotate": "Replaced a webhook's signing secret",
  "membership.agentAudit.act.webhook.retarget": "Changed a webhook's address",
  "membership.agentAudit.act.webhook.reactivate": "Reactivated a webhook",
  "membership.agentAudit.act.webhook.deactivate": "Deactivated a webhook",
  "membership.agentAudit.act.webhook.redeliver": "Sent one delivery again",
  "membership.agentAudit.act.question.create": "Created a question",
  "membership.agentAudit.act.question.saveDraft": "Saved a question's draft",
  "membership.agentAudit.act.question.publish": "Published a question version",
  "membership.agentAudit.act.question.deprecate": "Retired a question version",
  "membership.agentAudit.act.question.newVersion": "Opened a new question draft",
  "membership.agentAudit.act.access.groupCreate": "Created an access group",
  "membership.agentAudit.act.access.groupRemove": "Removed an access group",
  "membership.agentAudit.act.access.grant": "Granted an access group",
  "membership.agentAudit.act.access.revoke": "Revoked an access group",
  "membership.agentAudit.act.member.role": "Changed a member's role",
  "membership.agentAudit.act.workspace.settings": "Changed the workspace settings",

  "membership.mine.heading": "Your own access",
  "membership.mine.intro":
    "Which workspaces, roles, environments and forms you have access to. Everybody can see their own access; a workspace's member list is for its Workspace administrators to see.",
  "membership.mine.loadFailed": "Could not load your access. {message}",
  "membership.mine.installationAdmin":
    "You are a Site administrator: site settings, accounts, memberships and environments, in every workspace. The role does not let you read, export or erase responses anywhere.",
  "membership.mine.none": "You do not have access to anything in any workspace.",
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
    "Everyone with Edit forms in any workspace can see and use {workspace}'s questions.",
  "site.library.confirmUnmark":
    "Other workspaces cannot add these questions any more. A form keeps one only where the version it last published already has it; adding or moving one blocks the next publish.",
  "site.library.recorded": "Recorded in the site audit and in {workspace}'s audit.",
  "site.library.oneWorkspace": "You need two or more workspaces to share questions.",
  "site.library.save": "Save",
  "site.library.markAct": "Mark {workspace} as the shared library",
  "site.library.unmarkAct": "Unmark {workspace}",
  "site.library.unmarkUnnamed": "Unmark the shared library",
  "site.library.saved": "Saved.",
  "site.library.failed": "Could not change the shared question library. {message}",

  "questions.shared": "Shared",

  "access.change.in": "{role} in {environments}",
  "access.change.through": "{change} through {groups}",
  "access.preview.gains": "Gains",
  "access.preview.loses": "Loses",
  "access.preview.keeps": "Keeps",
  "access.preview.noChange": "What they can do does not change.",
  "access.preview.needsApprover": "Needs an approver",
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
  "access.noAccess.administrator":
    "{count, plural, one {Your Site administrator is {administrators}. A Workspace administrator can add you to an access group.} other {Your Site administrators are {administrators}. A Workspace administrator can add you to an access group.}}",
  "access.noAccess.administrator.none": "A Workspace administrator can add you to an access group.",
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
  "access.status.unclaimed": "Not set up yet",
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
    "Every account on this site. Site administrators only. Select a name to open the account. Accounts are never deleted, only disabled, so the audit keeps their names.",
  "site.accounts.loadFailed": "Could not load the accounts. {message}",
  "site.accounts.empty": "No accounts yet.",
  "site.accounts.emptyFiltered": "No accounts match these filters.",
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
  "site.accounts.status.unclaimed": "Not set up yet: link sent",
  "site.accounts.siteAdministrator": "Site administrator",
  "site.accounts.filter.siteAdministrators": "Site administrators only",
  "site.accounts.back": "Back to Accounts",
  "site.accounts.holds.heading": "Holds",
  "site.accounts.holds.loadFailed": "Could not load what this account holds. {message}",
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
    "{product} emails them a sign-in link that works once, for 72 hours. You never see it. At first sign-in they set a password and set up two-step verification. The account starts with no access.",
  "site.accounts.create.act": "Create account",
  "site.accounts.create.working": "Creating",
  "site.accounts.create.sent":
    "Sign-in link sent to {email}. It lasts 72 hours; you can resend it from the account page.",
  "site.accounts.create.undeliverable":
    "{product} could not deliver the sign-in link to {email}. The account was created. Resend the link.",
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
    "Emails a sign-in link that works once, for 72 hours. They set a new password when they sign in.",
  "site.accounts.reset.factor": "Two-step verification",
  "site.accounts.reset.factorHint":
    "Emails a sign-in link that works once, for 72 hours. They set up a new authenticator app when they sign in. Their password stays.",
  "site.accounts.reset.effect":
    "Signs this account out everywhere now. Its places in groups with View responses or Erase responses are suspended until a Workspace administrator of each workspace, or a Site administrator other than you, re-confirms them. If there is no other administrator, you can re-confirm, and the audit records it.",
  "site.accounts.reset.actPassword": "Reset password",
  "site.accounts.reset.actFactor": "Reset two-step verification",
  "site.accounts.reset.donePassword":
    "Password reset. Every session has ended and a sign-in link was emailed.",
  "site.accounts.reset.doneFactor":
    "Two-step verification reset. Every session has ended and a sign-in link was emailed.",
  "site.accounts.reactivate.act": "Reactivate account",
  "site.accounts.reactivate.title": "Reactivate {name}?",
  "site.accounts.reactivate.body":
    "A new sign-in link, valid for 72 hours, is emailed so they can set a password and set up two-step verification. The account is not a Site administrator, even if it was one.",
  "site.accounts.reactivate.suspended":
    "Its places in groups with View responses or Erase responses stay suspended until a Workspace administrator of each workspace, or a Site administrator, re-confirms them.",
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
    "Done, but {product} could not deliver the sign-in link. Resend the link from this page.",
  "site.accounts.act.working": "Working",
  "site.accounts.blocked.lastDisable":
    "{person} is the last active Site administrator, who cannot be disabled.",
  "site.accounts.blocked.lastReset":
    "{person} is the last active Site administrator, whose sign-in cannot be reset here.",
  "site.accounts.blocked.own":
    "This is your own account. Change your password and two-step verification from My account.",
  "site.accounts.error.mailNotConfigured":
    "Email is not set up for this site, so no sign-in link can be sent.",
  "site.accounts.error.exists": "An account already uses that address.",
  "site.accounts.error.notFound": "There is no such account.",
  "site.accounts.error.busy":
    "Another change to this account is in progress. Try again in a moment.",
  "site.accounts.error.ownAccount": "You cannot do this to your own account.",
  "site.accounts.error.disabled": "That account is disabled. Reactivate it instead.",
  "site.accounts.error.notDisabled": "That account is not disabled.",
  "site.accounts.error.unclaimed":
    "That account is not set up yet, so there is nothing to reset. Resend the link instead.",
  "site.accounts.error.claimed": "That account is already set up, so there is no link to resend.",
  "site.accounts.error.lastSiteAdministrator":
    "This is the last active Site administrator, and a site needs one.",
  "site.accounts.error.stepUpRequired": "Confirm your password and authenticator code first.",
  "site.accounts.error.stepUpFailed": "That password and code did not confirm it is you.",
  "site.accounts.error.stepUpLocked": "Too many attempts. Sign in again to try once more.",
  "site.accounts.error.requestPending":
    "A request for this is already waiting for another Site administrator.",
  "site.accounts.error.siteAdministratorsChanged":
    "The Site administrators changed while this was in progress. Try again.",
  "site.accounts.error.invalid": "Check the address and name, then try again.",
  "site.accounts.error.forbidden": "Only a Site administrator can do this.",
  "site.accounts.error.other": "That did not work. Try again.",
  "site.stepUp.intro": "Your password and a code from your authenticator app confirm it is you.",
  "site.stepUp.needsApprover":
    "Needs another Site administrator's approval. The request lasts 7 days.",
  "site.stepUp.alone": "Your password and authenticator code are enough. The audit records it.",
  "site.stepUp.password": "Password",
  "site.stepUp.code": "Authenticator code",
  "site.stepUp.codeHint": "6 digits",
  "site.stepUp.working": "Confirming",

  "site.administrators.title": "Site administrators",
  "site.administrators.intro":
    "Site administrators manage accounts, workspaces and site settings, and the role does not let them read responses. Promoting or demoting one asks for your password and authenticator code, and needs another Site administrator's approval where one could give it.",
  "site.administrators.loadFailed": "Could not load the Site administrators. {message}",
  "site.administrators.table": "Site administrators",
  "site.administrators.column.act": "Change",
  "site.administrators.blocked.last":
    "{person} is the last active Site administrator, who cannot be demoted.",
  "site.administrators.blocked.unclaimed": "Account not set up yet",
  "site.administrators.blocked.disabled": "Account disabled",
  "site.administrators.promote.heading": "Promote an account",
  "site.administrators.promote.intro":
    "Find the account by name or address. Only an active account that has been set up can be promoted.",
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
    "Changes waiting for an approver. Site requests promote, demote, disable or reset a Site administrator. Workspace requests turn Second approval off, give somebody access they asked for themselves, or move a form. A held publish to production is approved on its form, not here. A request expires after 7 days.",
  "site.requests.noneMatching": "No requests match these filters.",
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
    "You are the person this request is about, so another Site administrator has to approve it.",
  "site.requests.blocked.expired":
    "This request expired on {date}, so it cannot be approved any more.",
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
  "site.requests.status.lapsed": "Ended without a decision",
  "site.requests.error.expired":
    "That request is more than 7 days old, so it cannot be approved any more.",
  "site.requests.error.decided": "That request has already been decided.",
  "site.requests.error.notFound": "There is no such request.",

  "site.audit.title": "Site audit",
  "site.audit.intro":
    "Every account act, every Site administrator act, every workspace created and every change to the shared question library. An act that affected one workspace is also recorded in that workspace's audit.",
  "site.audit.note": "Site administrators only. Rows cannot be changed or deleted.",
  "site.audit.loadFailed": "Could not load the Site audit. {message}",
  "site.audit.none": "Nothing recorded yet.",
  "site.audit.noneMatching": "No rows in the Site audit match these filters.",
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
    "The email address of an active account that has been set up. Keep your own to administer it yourself.",
  "site.workspaces.note": "Its short name is made from the name and never changes.",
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
    "Could not load the starter groups. Open Access groups to see them.",
  "site.workspaces.checklist.heading": "Next steps",
  "site.workspaces.checklist.members": "Add people in Members",
  "site.workspaces.checklist.groups": "Put people in the starter groups in Access groups",
  "site.workspaces.checklist.settings": "Decide on Second approval in Settings",
  "site.workspaces.error.noAccount": "No account has that address.",
  "site.workspaces.error.notClaimed": "That account is disabled or has not been set up yet.",
  "site.workspaces.error.slugTaken":
    "A workspace already has a short name made from that name. Choose another name.",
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
  "appearance.status.saving": "Saving…",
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
  "appearance.import.open": "Import theme…",
  "appearance.import.or": "or",
  "appearance.import.review": "Review the imported theme",
  "appearance.import.step": "Step {step} of 2",
  "appearance.import.back": "Back",
  "appearance.import.mode": "Mode",
  "appearance.derive.logo": "Logo",
  "appearance.edit.open": "Edit theme…",
  "appearance.edit.title": "Edit theme",
  "appearance.edit.cancel": "Cancel",
  "appearance.edit.done": "Done",
  "appearance.import.logo.current": "Showing the theme's logo.",
  "appearance.import.logo.replace": "Replace…",
  "appearance.import.logo.remove": "Remove",
  "appearance.import.logo.restore": "Restore logo",
  "appearance.import.logo.site": "Showing the logo found on the site.",
  "appearance.import.logo.own": "Showing the logo you uploaded.",
  "appearance.import.logo.none": "No logo. The header shows the name only.",
  "appearance.import.logo.upload": "Upload a logo…",
  "appearance.import.logo.help":
    "PNG, JPEG or SVG, up to {limit}. An SVG is saved as a PNG. A PNG or JPEG can be up to {side} px on a side. It shows up to 28 px tall, so one 56 px or taller stays sharp.",
  "appearance.import.logo.uploading": "Uploading…",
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
  "appearance.derive.corrections":
    "{count, plural, one {One colour was moved so it stays readable.} other {{count} colours were moved so they stay readable.}}",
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
  "appearance.image.unreadable": "Could not read that image. Try another one.",
  "appearance.image.noColour": "That image holds no colour a theme could start from.",
  "appearance.derive.failed": "That did not work. {message}",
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
  "appearance.themeSave.failed": "That did not work. {message}",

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
  "themes.logo.error.malformed": "Could not read that file. Pick the image again.",
  "themes.logo.error.empty": "That file is empty. Pick an image.",
  "themes.logo.error.notRaster": "Use a PNG, JPEG or SVG for the logo.",
  "themes.logo.error.svg": "Could not draw that SVG. Save the logo as a PNG instead.",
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
  "themes.error.invalid": "Could not read that theme. Check the values and try again.",
  "themes.derive.error.refused":
    "Could not read a theme from that address. Check it is a public https page and try again.",
  "themes.derive.error.nothingFound":
    "That page was read, but it declares no colour a theme could start from.",
  "themes.failed": "That did not work. {message}",
} as const;

export type MessageKey = keyof typeof messages;
