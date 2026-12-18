---
"create-qcms-app": patch
---

Accessibility fixes in the scaffolded portal.

- A step change is spoken once, by the flow's announcer: the progress indicator is no longer a live region. An answer that changes how many steps the form has adds `This form now has {n} steps.` to the announcement.
- The page title names the step (`About you - Step 1 of 3 - {brand}`) and follows it without a reload; the completion, closed-form, link-error and session screens carry their own titles.
- The Appearance panel closes on a press outside it and when focus leaves it, so it no longer covers the field a respondent moved to.
- An unmatched address gets a branded 404 page that names no environment.
- On the scripted path a blank required field is marked with its own message as well as listed in the error summary, as on the no-JS path; on the no-JS path the summary takes focus when the refused step is served again.
- The entry page no longer promises a duration.
