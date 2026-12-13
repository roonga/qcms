---
"create-qcms-app": patch
---

A refused proposal reaches the assistant panel as refused, not as a finished step.

- `toolOutcomeEvent` reads `proposed: false` as a refusal alongside `accepted: false`, so a
  refused `propose_plan` settles its timeline row as failed.
- `stored`, `saved` and `projected` stay outside that set: they are false on results that
  succeeded or are the kernel's own answer about a draft.
