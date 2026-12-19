---
"@roonga/qcms-observability": patch
"create-qcms-app": patch
---

Log every refused draft assistant tool result, and give an empty draft's preview real wording.

- The API writes one `draft assistant tool refused` line per refused tool result, with the tool, the step and the refusal reason, cut to 300 characters with control characters stripped.
- The event name joins the OTLP export vocabulary; its attributes are not allowlisted, so the reason stays on stdout.
- The builder preview and the preview screen say the draft has no steps instead of asking the API to compile an empty draft.
