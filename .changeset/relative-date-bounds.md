---
"@roonga/qcms-core": minor
"@roonga/qcms-a2ui-compiler": minor
"@roonga/qcms-ui": minor
"create-qcms-app": minor
---

A `date` question's `min` or `max` may be set relative to today (task 127, ADR-45).

`@roonga/qcms-core` widens the bound to `DateBound = ISODate | { relativeTo: "today",
offset?: { unit: "days" | "months" | "years", amount } }`. `amount` is a non-zero integer,
negative for an interval before today, capped per unit at 200 years, 2,400 months and
73,050 days (`DATE_OFFSET_AMOUNT_ZERO`, `DATE_OFFSET_ABOVE_CAP`). The kernel still reads no
clock: `validateAnswer(question, value, context?)` and `prepareSubmission(snapshot, answers,
rosters?, context?)` take the day as `ValidationContext.today` and refuse with
`TODAY_NOT_SUPPLIED` (constraint `today`) when a relative bound has no day, so a
misconfigured caller fails loudly rather than letting the bound lapse. New exports:
`DateBound`, `RelativeDateBound`, `DateOffset`, `DATE_OFFSET_UNITS`, `DATE_OFFSET_CAPS`,
`isRelativeDateBound`, `addDateOffset`, `resolveDateBound`, `dateOffsetAmount`,
`ValidationContext`. A lock judged against a relative bound records
`LockedSubmission.evaluatedOn`, inside the hashed content.

`MIN_ABOVE_MAX` is still decided at parse for two literals and for two relative bounds in
the same unit. A pair whose order depends on the day raises the new
`DATE_BOUNDS_NOT_COMPARABLE` publish warning instead.

`@roonga/qcms-a2ui-compiler` emits a relative bound in relative form, in a new `dateBounds`
wrapper prop on `DatePicker`, so a form's stored bytes are the same on any day. A literal
bound still compiles to `minValue` and `maxValue` alone, which is why every form already in
`golden/v5/` is byte-identical. `relative-date-bounds` is appended to the corpus.

`@roonga/qcms-ui` resolves `dateBounds` against a day the host passes in: `A2UIStepRenderer`
takes a `today` prop, `useQcmsToday` reads it, and a resolved relative bound wins over a
stored literal for the same end. New exports: `useQcmsToday`, `DATE_BOUNDS_PROP`,
`DateBoundsSchema`, `dateBoundsOf`, `withDateBounds`, `resolveRelativeDateBound`. The
three-box no-JS date fallback states no native bound, as ADR-27's amendment requires.

`create-qcms-app` carries the mirrored API, admin and portal wiring, and the new
`QCMS_TIME_ZONE` setting: the IANA zone id whose calendar day resolves a relative bound,
defaulting to `UTC` and validated at boot.
