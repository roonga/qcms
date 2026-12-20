# syntax=docker/dockerfile:1.20
# check=skip=SecretsUsedInArgOrEnv
# The action key is recoverable from the server manifest; published images must receive no shared key.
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

# A stable action key preserves held no-JS forms across deploys.
# Next embeds the key in the server manifest: treat images as secrets and never share it in public images.
# See docs/deploy-ingress.md for the operator procedure.
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=""
RUN NEXT_SERVER_ACTIONS_ENCRYPTION_KEY="${NEXT_SERVER_ACTIONS_ENCRYPTION_KEY}" \
    pnpm --filter qcms-portal... build

FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS runtime

ARG VERSION=dev
LABEL org.opencontainers.image.title="qcms-portal" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.source="https://github.com/roonga/qcms"

WORKDIR /app
ENV NODE_ENV=production
# The standalone server reads its bind configuration from the environment, not command-line flags.
ENV HOSTNAME=0.0.0.0 \
    PORT=3000
# The workspace tracing root preserves monorepo paths while copying only the server dependency closure.
COPY --from=build --chown=node:node /workspace/apps/portal/.next/standalone ./
# Standalone tracing omits static assets for CDN deployments; this server must carry them itself.
COPY --from=build --chown=node:node /workspace/apps/portal/.next/static ./apps/portal/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=6 CMD node -e "fetch('http://127.0.0.1:3000/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "apps/portal/server.js"]
