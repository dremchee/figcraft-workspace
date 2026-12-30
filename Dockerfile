FROM rust:1.99.1-bookworm AS rust
WORKDIR /src
RUN rustup target add wasm32-unknown-unknown
ENV CARGO_BUILD_JOBS=4
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    cargo install --locked --root /src/.local/viewer --version 0.2.129 wasm-bindgen-cli

FROM rust AS viewer
COPY scripts/build-viewer.sh scripts/
COPY viewer/ viewer/
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,target=/src/.local/viewer/target \
    bash scripts/build-viewer.sh && bash scripts/build-viewer.sh thumbnails

FROM rust:1.99.1-bookworm AS release
WORKDIR /src
ARG TARGETARCH
COPY scripts/figcraft-release.sh scripts/
RUN bash scripts/figcraft-release.sh && \
    mkdir /distribution && cd .local/release/figcraft-server-*-linux-*/ && \
    cp figcraft-server LICENSE-* NOTICE /distribution/

FROM oven/bun:1.4.2-slim AS deps
WORKDIR /src
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY client/package.json client/
COPY server/package.json server/
COPY shared/package.json shared/
RUN bun ci
COPY shared/ shared/

FROM deps AS catalog
COPY client/ client/
RUN bun run --filter @workspace/client build:web

FROM deps AS backend
COPY server/ server/
RUN bun run --filter @workspace/server build

FROM caddy:2.11.2-alpine AS gateway
COPY --from=release /src/.local/release/figcraft-web-0.21.0 /srv/figcraft/
COPY --from=catalog /src/client/dist /srv/catalog/
COPY --from=viewer /src/client/public/viewer /srv/catalog/viewer/

FROM debian:12.13-slim AS figcraft
COPY --from=release /distribution/ /opt/
CMD ["/opt/figcraft-server", "--config", "/opt/server.toml"]

FROM oven/bun:1.4.2-slim AS api
WORKDIR /tmp
ENV HOME=/tmp
COPY --from=release /distribution/ /opt/
COPY --from=backend /src/server/.output /app/
COPY --from=viewer /src/.local/release/thumbnails /app/thumbnails/
CMD ["sh", "-ec", "bun --no-install /app/manage.mjs init && exec bun --no-install /app/server/index.mjs"]
