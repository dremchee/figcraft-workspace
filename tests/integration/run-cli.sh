#!/bin/bash
# Mount an official Linux figcraft-server and only disposable test data in Docker.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${FIGCRAFT_SERVER_BIN:?Set FIGCRAFT_SERVER_BIN to the absolute path of a Linux 0.21.0 binary matching the Docker architecture}"
[[ "$FIGCRAFT_SERVER_BIN" = /* && -x "$FIGCRAFT_SERVER_BIN" ]] || exit 1
scratch=$(mktemp -d /tmp/workspace-cli.XXXXXXXX)
trap 'rm -r "$scratch"' EXIT
export TMPDIR="$scratch/data"
export LINUX_BIN="$FIGCRAFT_SERVER_BIN"
mkdir "$TMPDIR"
cat > "$scratch/cli" <<'SCRIPT'
#!/bin/bash
set -euo pipefail
exec docker run --rm --network none --read-only --cap-drop=ALL --user "$(id -u):$(id -g)" \
  -v "$LINUX_BIN:/opt/server:ro" -v "$TMPDIR:$TMPDIR" debian:12.13-slim /opt/server "$@"
SCRIPT
chmod +x "$scratch/cli"
FIGCRAFT_SERVER_BIN="$scratch/cli" bun test --timeout 120000 ./tests/integration/cli.test.ts
