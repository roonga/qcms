---
"create-qcms-app": patch
---

Copy the workspace manifests before the source tree in the three scaffolded Dockerfiles,
so a source-only edit reuses the install layer instead of invalidating it. The install
now runs between `COPY --parents apps/*/package.json ./` and the `COPY apps ./apps` that
brings the sources in, which needs Dockerfile frontend 1.20 for `--parents`; every
`# syntax=` directive already names `docker/dockerfile:1`, which resolves to it.

The scaffolded portal also gains a `GET /healthz` beside the admin's, with the same
shape: no credential, no database read, and no version, build id or environment in the
body. Its image healthcheck dials that instead of `/`, which was a rendered page and a
larger surface than the question "is this process serving HTTP" needs. `/` still answers,
so an operator's existing probe keeps working.

The templates are generated from `docker/` and `apps/`, so this is the regenerated half
of the change rather than an edit anyone makes by hand (issue #876).
