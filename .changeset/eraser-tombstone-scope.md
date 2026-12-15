---
"@roonga/qcms-db": patch
"create-qcms-app": patch
---

An eraser reopening an erased response sees its tombstone: the erasure scope read returns the selected environment's tombstone, read through the new `findTombstone` query, so the response screen no longer needs the Site administrator erasure log.
