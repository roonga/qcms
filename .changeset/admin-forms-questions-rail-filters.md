---
"create-qcms-app": minor
---

The scaffolded admin filters Forms and Questions from the rail again.

- Those two lists' filters are the area's primary controls, so they sit in the rail under a `role="search"` form named "Filters", with Apply and the state in the URL.
- Forms and Questions have no rail rows; the top bar and the breadcrumb are the way to their lists.
- New form and New question draw no rail, keeping their breadcrumb row.
- Every other list keeps the content-column filter row.
