---
"create-qcms-app": patch
---

Streamed screens in the scaffolded admin hydrate the list the server sent rather than rendering a second copy beside it.

- The closed assistant no longer measures the window on load, and its conversation wraps the panel alone, so nothing above the page changes before a streamed section hydrates.
- The combobox focus ring uses the defined focus ring token.
