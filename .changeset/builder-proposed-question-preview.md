---
"create-qcms-app": minor
"@roonga/qcms-observability": patch
---

Task 122: the agent builder previews proposed questions before they are saved to the question library.

- A builder turn that proposes `question.create`, `question.saveDraft` or `question.newVersion` steps holds them instead of putting up a card. The preview shows each one on its step marked Proposed, and nothing is stored: no library version, no draft change and no audit row.
- A save bar stays above the message box while questions are proposed. Save to library mints one ordinary card for every proposed question through `POST /admin/forms/{id}/draft/proposed/card`; its Confirm runs the same `question.*` routes, then places each question as a draft edit with its own Undo.
- The held proposal carries a signed hold token (`agent-hold`, `qcms/agent-hold/v1`) for the admin session's absolute lifetime. The preview route, the next turn and the card route take the held steps only under that token, for the same user and form.
- Publish, the Editor tab, Open preview and leaving the Assistant ask first while questions are proposed. The proposal lives in the browser tab and is cleared with the builder conversation and at sign-out.
- `agent hold refused` joins the exported OTLP log vocabulary; it carries the refusal code alone.
- A question create proposed on a form's own screens, the builder included, defaults to that form's workspace where the caller holds it, so an installation with several workspaces no longer refuses its Confirm. Other screens take no default.
- The builder conversation and its proposed questions are kept per account and form, so changing workspace in the switcher keeps them.
