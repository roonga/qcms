---
"create-qcms-app": major
---

Require Node 26, the current LTS, and drop Node 24.

- The CLI declares `engines.node: ">=26"`, and so does the scaffolded project.
- The scaffolded Dockerfiles move to a digest-pinned `node:26-bookworm-slim`.
- Node 26 images ship no Corepack, so each scaffolded build stage installs the exact pnpm that the project's `packageManager` field pins.
