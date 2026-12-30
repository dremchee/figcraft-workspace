#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export LOCAL_UID=$(id -u) LOCAL_GID=$(id -g)
if [[ "${1:-}" = up ]]; then
  bash scripts/figcraft-release.sh
  engine=.local/release/thumbnails/engine_bg.wasm
  if [[ ! -s "$engine" || ! -s .local/release/thumbnails/engine.js || viewer/src/thumbnails.rs -nt "$engine" || viewer/Cargo.lock -nt "$engine" ]]; then
    bash scripts/build-viewer.sh thumbnails
  fi
  mkdir -p .local/runtime
  chmod 700 .local/runtime
  mkdir -p .local/private
  chmod 700 .local/private
  for key in database.password auth.secret owner.password; do
    file=".local/private/$key"
    if [[ ! -s "$file" ]]; then
      (umask 077; openssl rand -hex 24 > "$file")
    fi
  done
  bun run build
  set -- up -d --wait --force-recreate
fi
docker compose -f deploy/compose.local.yaml "$@"
