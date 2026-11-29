---
"create-qcms-app": minor
---

The portal's step list shows steps only (Code Owner, 2026-11-30).

- The question links nested under the current step are gone from the portal rail and its narrow fold, along with the `onQuestion` focus and fragment-jump plumbing.
- The builder preview reuses the portal layout, so its rail drops the same entries and stays identical to the final form.
- Serve-step no longer returns per-step `questions` labels; `StepRailEntry` and the respondent OpenAPI document lose the field, which nothing else read.
