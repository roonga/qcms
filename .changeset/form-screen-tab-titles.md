---
"create-qcms-app": patch
---

Name the form in every form screen's tab title (issue #1419).

- The Forms area's tabs name the draft's title, else the slug; Operations names the
  slug, as its own rail and trail do. A refused form read keeps the route id.
- The read behind the name is the one the screen already makes: React cache shares one
  form read across `generateMetadata`, the page and the rail slot.
