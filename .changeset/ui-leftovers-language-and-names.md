---
"@roonga/qcms-ui": minor
"create-qcms-app": patch
---

Small fixes to the respondent page and the admin.

- `@roonga/qcms-ui/messages` exports `contentLanguage` and the `ContentLanguage` type, which give a form's `lang` and `dir` from its language tag.
- The completion page and the admin builder preview mark the form's own text with the form's language, as the respondent page does.
- The side rail's step count names a repeating group's entry, as the top indicator and the narrow view do.
- Try a rule names each rule by its sentence and each test answer by its question's wording, not by internal IDs.
- The admin top menu keeps each area's name on one line at narrow widths, and IDs in tables no longer wrap one character per line.
- An account that no longer exists, or a seed that never had one, shows "Account not found" in the publish history and the Versions screen, not an internal user ID.
