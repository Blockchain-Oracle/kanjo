# syntax=docker/dockerfile:1
# Kanjo web: the Vite build plus a small Hono server (app shell, share links, .well-known).
# Build context: the repo root.
ARG NODE_IMAGE=node:26-alpine

FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY apps/site/package.json apps/site/
COPY packages/domain/package.json packages/domain/
COPY packages/solana/package.json packages/solana/
COPY packages/api-client/package.json packages/api-client/
RUN npm ci --workspace @kanjo/web --ignore-scripts
COPY packages/domain packages/domain
COPY apps/web apps/web
# Public build-time setting only (bundled into the browser); never a key.
ARG VITE_MWA_REMOTE_HOST_AUTHORITY=
RUN npm run build --workspace @kanjo/web

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /app/apps/web/dist dist
COPY --from=build /app/apps/web/dist-server dist-server
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "dist-server/index.js"]
