---
"create-qcms-app": patch
---

Fix the scaffolded question editor's behaviour after a refused save.

- A save verdict marks its field in the ARIA encoding alone, so the browser no longer holds the refusal against the next submit and a corrected definition posts.
- The constraint panel reports an update rather than a value, so two changes landing in one tick cannot drop one of them. Applying a format pattern composes onto the live document too.
- The option grid hands on the focus an unnamed row held, reads its removal neighbour from the settled list, and states its pending-ID tooltip as one catalog string.
