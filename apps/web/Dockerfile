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
COPY packages/tokens/package.json packages/tokens/
# The API's dependencies too: the API client's types are compiled from the API's routes.
RUN npm ci --workspace @kanjo/web --workspace @kanjo/api-client --workspace @kanjo/api --ignore-scripts
COPY packages/domain packages/domain
COPY packages/solana packages/solana
COPY packages/tokens packages/tokens
COPY packages/api-client packages/api-client
COPY apps/api apps/api
COPY apps/web apps/web
RUN npm run build --workspace @kanjo/api-client
# Public build-time setting only (bundled into the browser); never a key.
ARG VITE_MWA_REMOTE_HOST_AUTHORITY=
ARG VITE_KANJO_SITE_URL=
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
