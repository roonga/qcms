---
"create-qcms-app": patch
"@roonga/qcms-db": patch
---

`getFormBoundLogo` reads a stored logo only where its key is bound to the form: the form's
draft appearance, one of its versions' or a theme in the form's own workspace.

Scaffolded apps show a draft's own logo in the builder preview header. The admin API adds
`GET /admin/forms/{id}/logos/{key}`, a form read that serves only a key bound to that form
and answers one 404 for every other key, uncached; the admin app serves those bytes from its
own origin, so its `img-src 'self'` policy is unchanged. A logo the admin cannot read leaves
no broken image in the header (issue #1365).
