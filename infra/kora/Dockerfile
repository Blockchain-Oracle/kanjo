# syntax=docker/dockerfile:1
# Kanjo's Kora fee-payer node. Build context: the repo root. KORA_CLUSTER picks the config.
# Config files hold no secrets; keys and credentials come from the environment at runtime.
FROM ghcr.io/solana-foundation/kora:v3.1.0
ARG KORA_CLUSTER=devnet
COPY infra/kora/${KORA_CLUSTER}/kora.toml /app/kora.toml
COPY infra/kora/${KORA_CLUSTER}/signers.toml /app/signers.toml
WORKDIR /app
EXPOSE 8080
CMD ["kora", "--config", "/app/kora.toml", "rpc", "start", "--signers-config", "/app/signers.toml"]
