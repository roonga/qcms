---
"@roonga/qcms-db": minor
"create-qcms-app": patch
---

Page the admin Forms and Questions lists (issue 1585).

- `@roonga/qcms-db` adds `listFormsPage` and `listQuestionsPage`: one page of each list and the count of every match, with filters, search and sort applied before the page is cut and the workspace boundary unchanged. `listForms` and `listQuestions` are unchanged.
- `GET /admin/forms` and `GET /admin/questions` take `page` and `pageSize` (50 by default, at most 200) and answer `page`, `pageSize` and `total` beside the rows. A request naming no page gets the first page. Search now also matches the id.
- The scaffolded admin pages both lists as the Responses list does: numbered pages in the address, a filter change back to page one, a page past the end showing the last page, and the total named above the table. Callers that name forms or questions by id read every page.
- The assistant's `search_forms` and `list_questions` take a `page`.
