---
"create-qcms-app": patch
---

Stop the scaffolded `db-roles` service leaving an unnamed Docker volume on every `up`.

The one-shot service uses the postgres image, which declares a data `VOLUME` it never
uses, so Compose created an anonymous volume each run. The service now mounts `tmpfs` over
that path. The named `qcms-pgdata` volume is unchanged.
