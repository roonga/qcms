---
"@roonga/qcms-core": patch
---

`validateAnswer` wording and a stored definition without constraints.

- The built-in messages count in words: "1 decimal place", "2 options", "1 character", never "(s)".
- `EXCLUSIVE_OPTION_COMBINED` names the standalone option: `"None of these" has to be selected on its own`.
- A question definition read from storage without a parse, and so without the `constraints` member the schema prefaults, validates as unconstrained instead of throwing.
