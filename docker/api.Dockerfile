# syntax=docker/dockerfile:1.20
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS build

WORKDIR /workspace
# Node 26 images ship no Corepack, so install the exact pnpm that packageManager pins.
COPY package.json ./
RUN npm install --global "pnpm@$(node -p "require('./package.json').packageManager.replace(/^pnpm@/, '').split('+')[0]")"

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
# Manifests before the source tree, so a source-only change reuses the install layer below.
# A frozen install needs every workspace member's, which is pnpm-workspace.yaml's own globs.
COPY --parents apps/*/package.json packages/*/package.json tooling/*/package.json ./

RUN pnpm install --frozen-lockfile

COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts
RUN pnpm --filter qcms-api... build
# --prod retains tooling supplied as optional peers; --no-optional keeps it out.
# Non-legacy deploy requires a workspace injection mode this repository does not use.
RUN pnpm --filter qcms-api deploy --legacy --prod --no-optional /opt/qcms

FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS runtime

ARG VERSION=dev
LABEL org.opencontainers.image.title="qcms-api" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.source="https://github.com/roonga/qcms"

WORKDIR /app
ENV NODE_ENV=production
# Append dependency bins so they cannot shadow system binaries used by the image or healthcheck.
ENV PATH="${PATH}:/app/node_modules/.bin"
COPY --from=build --chown=node:node /opt/qcms ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=6 CMD node -e "fetch('http://127.0.0.1:3000/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist/serve.js"]
