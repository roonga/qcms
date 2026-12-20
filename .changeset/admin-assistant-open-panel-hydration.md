---
"create-qcms-app": patch
---

A streamed screen in the scaffolded admin loaded with the assistant panel open hydrates in
place instead of rendering its list twice: the panel's measured limit, its sheet mode and
the rail hold no longer change a shell context while the screen mounts.
