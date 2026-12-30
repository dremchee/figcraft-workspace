FROM rust:1.99.1-bookworm AS rust
WORKDIR /src
RUN rustup target add wasm32-unknown-unknown
ENV CARGO_BUILD_JOBS=4
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    cargo install --locked --root /src/.local/viewer --version 0.2.129 wasm-bindgen-cli

FROM rust AS viewer
COPY scripts/build-viewer.sh scripts/figcraft-source.sh scripts/compact-kind.patch scripts/
COPY viewer/ viewer/
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,target=/src/.local/viewer/target \
    bash scripts/build-viewer.sh && bash scripts/build-viewer.sh thumbnails

FROM rust:1.99.1-bookworm AS release
WORKDIR /src
COPY scripts/figcraft-release.sh scripts/
RUN bash scripts/figcraft-release.sh

FROM rust:1.99.1-bookworm AS collaboration
WORKDIR /src
COPY scripts/figcraft-source.sh scripts/compact-kind.patch scripts/
RUN bash scripts/figcraft-source.sh
WORKDIR /src/.local/viewer/figcraft-0.21.0
ENV CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 CARGO_PROFILE_RELEASE_OPT_LEVEL=2 CARGO_BUILD_JOBS=4
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,target=/src/target,id=fcserver \
    touch crates/collab/src/change.rs && \
    CARGO_TARGET_DIR=/src/target cargo build --locked --release -p figcraft-server && \
    mkdir /distribution && cp /src/target/release/figcraft-server LICENSE-* NOTICE /distribution/

FROM scratch AS server-bin
COPY --from=collaboration /distribution/ /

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
COPY --from=collaboration /distribution/ /opt/
CMD ["/opt/figcraft-server", "--config", "/opt/server.toml"]

FROM oven/bun:1.4.2-slim AS api
WORKDIR /tmp
ENV HOME=/tmp
COPY --from=collaboration /distribution/ /opt/
COPY --from=backend /src/server/.output /app/
COPY --from=viewer /src/.local/release/thumbnails /app/thumbnails/
CMD ["sh", "-ec", "bun --no-install /app/manage.mjs init && exec bun --no-install /app/server/index.mjs"]
