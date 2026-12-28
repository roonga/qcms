---
"create-qcms-app": patch
---

Put the scaffolded admin's responses, erasure, webhook and delivery copy into plain words.

- A respondent's record is a response with a Response ID, never a session, and an erasure leaves an erasure record rather than a tombstone.
- Webhooks are webhooks rather than endpoints; Rotate secret reads Replace secret, Redeliver reads Send again, and the dead-letter queue reads Failed deliveries.
- The response screen shows Submitted answers and Answer history, and the export calls its CSV shapes one row per answer or one row per response.
