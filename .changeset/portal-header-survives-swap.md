---
"create-qcms-app": patch
---

The portal flow page keeps its header when the scripted step replaces the server-rendered one, so an Appearance panel opened before the page finished loading stays open, and a choice made in it is applied rather than lost.
