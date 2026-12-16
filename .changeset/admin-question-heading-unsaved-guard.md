---
"create-qcms-app": patch
---

Head the admin question page with the question's label, and warn before unsaved edits are lost.

- The question page heading is the selected version's label, with the question ID and version beside it; a blank label falls back to the ID.
- The form builder, the rules screen and the question editor ask before a link leaves them with edits that are not stored, and the browser asks before a tab close or reload does.
