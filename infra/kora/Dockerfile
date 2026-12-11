# syntax=docker/dockerfile:1
# Kanjo's Kora fee-payer node. Build context: the repo root. KORA_CLUSTER picks the config.
# Config files hold no secrets; keys and credentials come from the environment at runtime.
FROM ghcr.io/solana-foundation/kora:v3.1.0
ARG KORA_CLUSTER=devnet
# curl for the health check (the base image has neither curl nor wget); run unprivileged.
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --system --uid 10001 --no-create-home kora
COPY infra/kora/${KORA_CLUSTER}/kora.toml /app/kora.toml
COPY infra/kora/${KORA_CLUSTER}/signers.toml /app/signers.toml
WORKDIR /app
USER kora
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/liveness || exit 1
CMD ["kora", "--config", "/app/kora.toml", "rpc", "start", "--signers-config", "/app/signers.toml"]
