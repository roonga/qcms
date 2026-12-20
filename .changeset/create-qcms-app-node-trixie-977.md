---
"create-qcms-app": patch
---

Move the scaffolded Dockerfiles from `node:26-bookworm-slim` to `node:26-trixie-slim`,
pinned at `sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e`, in
step with the monorepo images. Debian 13 clears the glibc critical the bookworm base
carried with no fix. Node moves from 26.15.0 to 26.15.1 with the new digest; OpenSSL
3.5.10 and npm 11.21.3 are unchanged, and nothing else the scaffold produces changes.
