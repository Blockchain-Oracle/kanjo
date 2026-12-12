# syntax=docker/dockerfile:1
# Kanjo landing page and docs: Fumadocs static export served by unprivileged nginx.
# Build context: the repo root.
FROM node:26-alpine AS build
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
RUN npm ci --workspace @kanjo/site --ignore-scripts
COPY apps/site apps/site
ARG NEXT_PUBLIC_KANJO_APP_URL
RUN npm run build --workspace @kanjo/site

FROM nginxinc/nginx-unprivileged:1.31-alpine AS runtime
COPY apps/site/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/site/out /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
