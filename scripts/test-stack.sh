#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
unset OWNER_EMAIL
export CONSOLA_LEVEL=3
export LOCAL_UID=$(id -u) LOCAL_GID=$(id -g)
dir=$(mktemp -d "$PWD/.local/qa.XXXXXX")
export COMPOSE_PROJECT_NAME="workspace-qa-$(basename "$dir" | tr '[:upper:].' '[:lower:]-')"
bash scripts/isolated-stack.sh "$dir" 4181 "$COMPOSE_PROJECT_NAME"
export QA_DIR=$dir
compose() { docker compose --project-directory "$PWD/deploy" -f "$dir/compose.yaml" "$@"; }
cleanup() {
  compose down -v >/dev/null 2>&1
  rm -rf "$dir"
}
trap cleanup EXIT
compose up -d --wait --wait-timeout 60 || { compose logs --tail 8 api; exit 1; }
if [[ "${1:-}" = admin ]]; then
  WORKSPACE_COMPOSE_FILE="$dir/compose.yaml" bun tests/integration/admin.mjs
elif [[ "${1:-}" = large ]]; then
  bun tests/integration/large-import.mjs
elif [[ "${1:-}" = desktop ]]; then
  bun tests/integration/workspace.mjs
else
  bun tests/integration/teams.mjs
  if [[ -n "${FIGCRAFT_CLI:-}" ]]; then bun tests/integration/thumbnail-refresh.mjs; fi
  if [[ "${1:-}" != api ]]; then bun tests/integration/team-ui.mjs; fi
fi
