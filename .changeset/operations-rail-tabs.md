---
"create-qcms-app": patch
---

No sub-menus in the Operations rail (`plan/admin-design-contracts.md` §7.03, Code Owner
2026-12-01; issue #1460).

- The rail lists Delivery failures, Erasure log and the current workspace's forms, plus Filters,
  on every Operations screen. Inside one form it is the same rail with that form's row marked
  current, so the area never swaps its rail for a drill-down list.
- Responses, Links, Webhooks, Availability and Erase are tabs at the top of that form's
  Operations screens, carrying the horizontal selected-row mark the Audit tabs already draw.
  Erase shows only to a holder of Erase responses, and the screen being served is always
  offered.
- The rail keeps no "All forms" back row, because it lists the forms; the top bar's Operations
  title is the way back to the list.
- The rail's filters select the area's rows, so Apply lands on the list from any Operations
  screen, as Clear filters already did. Routes and accessible names are unchanged.
