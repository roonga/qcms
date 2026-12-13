---
"create-qcms-app": patch
---

Carry the scaffolded portal's flow-failure fixes.

- A Continue, Back or step-rail jump re-posts an answer whose save failed, and stops with the notice in view if that post fails too, instead of advancing over a lost answer.
- A Submit refusal drops the values the API reports as unanswered, so a field another tab retracted can be answered again with the same value.
- The session cookie's lifetime is what is left of the session's own, not a fixed day.
- A secure link the portal could not check reports that rather than claiming the link is invalid, and a required challenge gets its own screen.
- The flow error page's Continue link lands on the session, keeping the environment prefix.
