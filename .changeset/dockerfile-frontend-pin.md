---
"create-qcms-app": patch
---

Pin the scaffolded Dockerfiles' BuildKit frontend to `docker/dockerfile:1.20`.

- The three `docker/*.Dockerfile.tmpl` templates carried `# syntax=docker/dockerfile:1`, which resolves to whatever the latest stable frontend is on the day of the build.
- `1.20` is the minimum Dockerfile version upstream gives for `COPY --parents`, which the templates use.
- A scaffolded repository now takes a newer frontend only when it edits that line.
