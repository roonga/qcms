---
"create-qcms-app": minor
---

The scaffolded admin's workspace access screens follow the design system.

- Both audits read each row as one sentence naming the people, groups and workspaces it records, with no ids. The workspace audit read returns a `people` list for the accounts a page's rows name, and the account list returns `mailConfigured`.
- One Audit screen with Access and Assistant tabs; the old assistant-actions address lands on the Assistant tab. The workspace rail reads Members, Access groups, Settings, Audit and Archive workspace.
- Member and access group details open in a side sheet, a bottom sheet on the phone. Forms put their act and Cancel in the heading row, and New account says up front when email is not set up.
