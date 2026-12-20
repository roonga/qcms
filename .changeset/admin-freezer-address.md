---
"create-qcms-app": patch
---

The scaffolded admin names the account that froze a version by its address on the Versions
table and in the publish review, as it already does for releasers and approvers. The
scaffolded API carries the address as `publishedByEmail` on the form read and the release
review, and takes the form lock explicitly in the combined publish and release.
