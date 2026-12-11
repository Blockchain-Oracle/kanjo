# syntax=docker/dockerfile:1
# Kanjo API and worker image. Build context: the repo root.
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
RUN npm ci --workspace @kanjo/api --ignore-scripts
COPY packages/domain packages/domain
COPY packages/solana packages/solana
COPY apps/api apps/api
RUN npm run build --workspace @kanjo/api

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY apps/site/package.json apps/site/
COPY packages/domain/package.json packages/domain/
COPY packages/solana/package.json packages/solana/
COPY packages/api-client/package.json packages/api-client/
RUN npm ci --omit=dev --workspace @kanjo/api --ignore-scripts && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/drizzle apps/api/drizzle
USER node
WORKDIR /app/apps/api
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/health || exit 1
# start.js migrates, then serves; a failed migration exits before listening.
CMD ["node", "dist/start.js"]
