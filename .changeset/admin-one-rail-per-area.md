---
"create-qcms-app": minor
---

The scaffolded admin gives each area one rail and keeps everything else out of it.

- Every screen of an area draws the same rows; only the current-row mark moves.
- List filters sit in a row above the list, shutting into a Filters disclosure below 640px.
- The back rows are gone: the breadcrumb is the way back.
- The workspaces list and New workspace are Site configuration screens at `/site/workspaces`.
- The Operations rail is Forms, Delivery failures and Erasure log, and the forms table is the picker.
- Add step and New version moved to the screens they act on.
