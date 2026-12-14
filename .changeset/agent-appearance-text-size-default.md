---
"create-qcms-app": patch
---

Scaffold the appearance tool description that names the base text size default.

`edit_appearance` now says the base text size is 18 where the form has set none, so a
request for larger text reaches a value above it rather than the default. The scaffolded
prompt sources and `prompts.generated.ts` move with it, and `SYSTEM_PROMPT_VERSION` moves
to 45 (issue #1522).
