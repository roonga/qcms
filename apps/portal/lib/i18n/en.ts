/**
 * Portal shell message catalog (ADR-11), single locale.
 *
 * Shell chrome only: question and step text is resolved into the compiled A2UI at
 * publish time (ADR-18) and never appears here.
 */

export const messages = {
  // Only the fallback for a deployment that has not set `QCMS_PORTAL_BRAND_NAME`, and
  // generic on purpose: the engine's own name is not information a respondent needs.
  "brand.defaultName": "Questionnaire",
  "app.description": "Complete your questionnaire.",

  "action.skipToContent": "Skip to content",
  "action.start": "Start",
  "action.back": "Back",
  "action.continue": "Continue",
  "action.submit": "Submit",
  "action.retry": "Try again",

  "progress.step": "Step {current} of {total}",
  // The indicator counts views, so naming the instance is what keeps a paginated group's
  // pages legible as instances rather than as unrelated steps.
  "progress.stepNamed": "Step {current} of {total}: {label}",

  "rail.label": "Steps",
  "rail.done": "Done",
  // The one word for a step a rule hides, everywhere it appears.
  "rail.notNeeded": "Not needed",
  "rail.toggle": "All steps",
  "rail.hide": "Hide steps",
  "rail.show": "Show steps",
  // The collapsed rail's count, beside the full "Step N of M" read to assistive technology.
  "rail.compact": "{current}/{total}",

  "home.body": "Open your questionnaire from the link you were sent.",

  "entry.title": "You are invited to complete this form",
  // Names no duration: one sentence is shown for every form, long or short.
  "entry.startHint": "Your answers are saved as you go.",
  "entry.continue": "Continue where you left off",
  "entry.startAgain": "Start again",
  "linkChoice.title": "You have already started this form in this browser",

  "errorSummary.title": "Please fix the following before continuing",
  // One template rather than a label concatenated with a message: word order and
  // punctuation around the label are a translator's decision (WCAG 3.3.1).
  "errorSummary.missingRequiredNamed": "{label} needs an answer.",
  // The sentence body `errorSummary.positional` names, and the last-resort wording for
  // an entry with neither a label nor a place on the page. Never an entry's whole name:
  // on its own it made every label-less entry byte-identical.
  "errorSummary.missingRequired": "This question needs an answer.",
  // An unticked consent box and a posted false are one state to a respondent, so this
  // repeats the kernel's wording for the second rather than saying something new.
  "errorSummary.consentRequired": "You must agree to continue.",
  // No two questions share a position, so two label-less entries are distinct
  // structurally rather than because an author wrote distinct labels. "Question" is the
  // respondent's word for a field, matching the progress indicator's vocabulary.
  "errorSummary.positional": "Question {position}: {message}",
  // Only the separator is this catalogue's to translate; the message is the author's
  // (ADR-32) and is never modified.
  "errorSummary.namedCustom": "{label}: {message}",
  "answer.invalid": "That answer is not valid.",
  // A refused answer the author wrote no message for, worded from the engine's code. The
  // bounds arrive as typed: {limit} a number or count, {day} a YYYY-MM-DD date.
  "answer.invalidNumber": "Answer must be a finite number",
  "answer.invalidDate": "Answer must be a real calendar date in YYYY-MM-DD form",
  "answer.lengthBelowMin":
    "Answer must be at least {limit, plural, one {{limit} character} other {{limit} characters}}",
  "answer.lengthAboveMax":
    "Answer must be at most {limit, plural, one {{limit} character} other {{limit} characters}}",
  "answer.patternMismatch": "Answer does not match the required format",
  "answer.valueBelowMin": "Answer must be at least {limit}",
  "answer.valueAboveMax": "Answer must be at most {limit}",
  "answer.dayBelowMin": "Answer must be no earlier than {day}",
  "answer.dayAboveMax": "Answer must be no later than {day}",
  "answer.notAnInteger": "Answer must be a whole number",
  "answer.tooManyDecimalPlaces":
    "Answer must have at most {limit, plural, one {{limit} decimal place} other {{limit} decimal places}}",
  "answer.mustBeTrue": "You must agree to continue.",
  "answer.tooFewSelected":
    "Select at least {limit, plural, one {{limit} option} other {{limit} options}}",
  "answer.tooManySelected":
    "Select at most {limit, plural, one {{limit} option} other {{limit} options}}",
  "answer.exclusiveCombined": "That option has to be selected on its own",
  "answer.exclusiveCombinedNamed": '"{option}" has to be selected on its own',
  // One per operator (ADR-47), carrying the other side's label because a direction is
  // not something the respondent can see. Worded for numbers and dates alike: the
  // compiled check carries no type, so an author wanting the domain's words writes one.
  "comparison.equals": "This must be the same as {other}.",
  "comparison.lt": "This must be less than {other}.",
  "comparison.lte": "This must be no more than {other}.",
  "comparison.gt": "This must be more than {other}.",
  "comparison.gte": "This must be no less than {other}.",
  // The Add and Remove labels are not here: they are compiled into the stored document
  // from the compiler's lexicon, so a published form keeps the wording it was published
  // with (ADR-36's precedent).
  "errorSummary.inInstance": "{instance}: {message}",
  "repeat.maxReached": "You have added as many as this form allows.",
  "repeat.notAddable":
    "The form sets how many entries this part has, so you cannot add or remove one.",
  "repeat.failed": "We could not make that change. Please try again.",
  // Names no number, because the bound is the author's and the controls enforce it
  // either side of this round trip; what the respondent needs is to know the press was
  // refused and why.
  "repeat.countOutOfRange":
    "A section needs more entries before you can submit. Add the entries it needs and try again.",
  "repeat.countOutOfRangeNamed":
    "Not enough entries in {group} to submit. Add the entries it needs and try again.",
  "repeat.added": "{label} added.",
  // A group that paginates its step puts the new entry on a page of its own, which the
  // press cannot show without moving the respondent, so it says where it is instead.
  "repeat.addedOnNextView": "{label} added. Press Continue to fill it in.",
  "repeat.removed": "{label} removed, {count} remaining.",
  "repeat.removedLast": "{label} removed, none remaining.",
  "repeat.removeConfirm": "Remove {label} and its answers?",
  "repeat.removeConfirmAction": "Remove",
  "repeat.removeCancel": "Cancel",
  "select.placeholder": "Select an option",
  "select.clear": "Clear answer",
  // Begins with the visible text, so a speech-input user can say what they see (2.5.3).
  "select.clearNamed": "Clear answer: {label}",
  "number.decimalComma": "Use a full stop for the decimal point",
  // The flow segment's error boundary, and not the deploy-skew landing, which no page of
  // this app can be (ADR-43). The body says what survived, because a respondent arriving
  // here has no other way to know.
  "repeat.staleStep.title": "This page was out of date",
  "repeat.staleStep.body":
    "We could not show that step. Every answer you had already saved is kept. Anything you typed on this step without saving needs typing again.",
  // `step.notSaved` has to say that nothing was saved, because the respondent is looking
  // at a step that still holds everything they typed and has no other way to tell.
  "step.countOutOfRange":
    "A section needs more entries before you can submit. Add the entries it needs and try again.",
  "step.countOutOfRangeNamed":
    "Not enough entries in {group} to submit. Add the entries it needs and try again.",
  "step.notSaved":
    "We could not save your answers just now. Nothing was saved, and everything you typed is still here. Please press Continue again.",
  "flow.submitReady": "You have answered everything. Submit your responses when you are ready.",
  "session.lost.title": "Something went wrong",
  "session.lost.body": "We could not connect. Please try again.",

  // Live-region announcements: a branch change reports how many questions appeared or
  // disappeared, so it is perceivable to someone who cannot see the layout shift.
  "announce.stepChange": "Step {current} of {total}: {title}",
  "announce.stepChangeNoTitle": "Step {current} of {total}",
  "announce.branchAdded":
    "{count, plural, one {{count} question was added below.} other {{count} questions were added below.}}",
  "announce.branchRemoved":
    "{count, plural, one {{count} question was removed.} other {{count} questions were removed.}}",

  "announce.ready": "You have answered everything. You can now submit.",
  // Appended to a within-step announcement when an answer changes how many steps there
  // are: the indicator shows the new count, and nothing else would say it.
  "announce.totalChanged":
    "{total, plural, one {This form now has {total} step.} other {This form now has {total} steps.}}",

  // The step page's own title, which `title.page` then follows with the brand.
  "title.step": "{heading} - {progress}",
  "title.page": "{title} - {brand}",
  // The header's own two names, in header order, as the title's trailing segment.
  "title.brand": "{brand} - {form}",

  // Names no environment: a missing environment and a missing page read the same.
  "notFound.title": "This page could not be found",
  "notFound.body": "Check the link you were sent, or ask the sender for a new one.",

  "link.expired.title": "This link has expired",
  "link.expired.body": "Ask whoever sent it for a new one.",
  "link.consumed.title": "This link has already been used",
  "link.consumed.body": "This link works only once. Ask whoever sent it for a new one.",
  "link.revoked.title": "This link is no longer active",
  "link.revoked.body": "It has been withdrawn. Please contact whoever sent it to you.",

  "link.invalid.title": "This link is not valid",
  "link.invalid.body": "Check the link, or ask whoever sent it for a new one.",
  // Said only where the link was never checked, so it claims nothing about the link.
  "link.unavailable.title": "We could not check your link",
  "link.unavailable.body": "We could not check your link just now. Try again in a moment.",
  "link.challenge.title": "We could not confirm this request",
  "link.challenge.body":
    "This form asks for a check that could not be completed here. Please contact whoever sent you the link.",

  "formClosed.title": "This form is not accepting responses",
  "formClosed.body": "The questionnaire is closed. Please check back later or contact the sender.",
  "formUnavailable.title": "This form is not available",
  "formUnavailable.body":
    "We could not open the form. Please try again later or contact whoever sent it.",

  "formSuperseded.title": "This form cannot be filled in right now",
  "formSuperseded.body":
    "Your answers so far are safe. Please contact whoever sent you this form so they can publish it again.",

  "recovery.title": "We could not pick up where you left off",
  // Names the respondent's own way back in: a one-time link's holder has no form link to
  // start from, and this screen has no control of its own.
  "recovery.body": "Open the link you were sent again, or ask the sender for a new one.",

  "expired.title": "This form has timed out",
  // The API fixes expiry from the session's start, so nothing here promises that staying
  // active keeps a session alive.
  "expired.body":
    "For your privacy, a form you have started closes a fixed time after you start it.",

  "completion.title": "Thank you, your responses were received",
  "completion.body": "You may now close this page.",
  "completion.submittedAt": "Submitted",
  "completion.reference": "Reference",

  "appearance.title": "Appearance",
  "appearance.mode.legend": "Colour mode",
  "appearance.mode.light": "Light",
  "appearance.mode.dark": "Dark",
  "appearance.mode.hc": "High contrast",
  "appearance.font.legend": "Font",
  "appearance.font.system": "System default",
  "appearance.font.group.system": "System",
  "appearance.font.group.accessibility": "Accessibility",
  "appearance.font.group.popular": "Popular",
  "appearance.font.group.playful": "Playful & Kids",
  "appearance.font.group.traditional": "Traditional & Corporate",
  "appearance.font.group.monospace": "Monospace",
  "appearance.textSize.legend": "Text size",
  "appearance.textSize.100": "Default",
  "appearance.textSize.125": "Large",
  "appearance.textSize.150": "Larger",
  "appearance.textSize.200": "Largest",
  "appearance.note": "These choices are saved on this device.",
  // Visible only when scripting is off, so it names the action rather than the control.
  "appearance.apply": "Apply appearance",
} as const;

export type MessageKey = keyof typeof messages;
