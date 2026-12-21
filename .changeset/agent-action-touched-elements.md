---
"@roonga/qcms-db": minor
"create-qcms-app": patch
---

The publish comparison marks the rows the assistant changed.

Migration 0021 adds `control.agent_actions.touched_elements`, a nullable `text[]` of the draft
elements a draft-changing assistant step touched: `title`, `step:<id>`, `question:<id>` or
`rule:<id>`, identifiers only. `writeAgentActionRow` takes them as `touchedElements` and the
package's agent action reads return them. The publish wizard's read returns them per change, and the
comparison marks each matching row **Assistant**. A step that marks no row shown, an appearance
edit, an undone edit or one recorded before the migration, is still listed beside the comparison.
