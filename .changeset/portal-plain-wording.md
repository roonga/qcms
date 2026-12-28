---
"create-qcms-app": patch
"@roonga/qcms-ui": patch
---

Put the scaffolded portal's respondent copy into plain words, and give the renderer's Select one placeholder source.

- Respondents read "This form has timed out" and "We couldn't connect" rather than sessions and servers; a form published by an older service asks them to contact the sender so it can be published again.
- Link pages say who to ask for a new link, and each keeps its fact: the link works once, has expired, was withdrawn or couldn't be read.
- The vendored Select takes its default placeholder from the renderer's default messages, so the wording has one home.
