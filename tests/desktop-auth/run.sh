#!/bin/bash
# Isolated macOS smoke test. Supply the official extracted Linux ARM64 server.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
cli=/Applications/FigCraft.app/Contents/MacOS/figcraft-cli
[[ $("$cli" -V) == "figcraft-cli 0.21.0" ]] || { echo "Expected FigCraft 0.21.0" >&2; exit 1; }
[[ $(docker info --format '{{.Architecture}}') == aarch64 ]] || { echo "Expected local arm64 Docker" >&2; exit 1; }
server=${1:?Pass the absolute path to the unpacked figcraft-server 0.21.0 Linux ARM64 binary}
[[ "$server" = /* && -x "$server" ]] || exit 1

dir=$(mktemp -d /tmp/figcraft-test.XXXXXXXX)
container=
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  rm -rf "$dir"
}
trap cleanup EXIT
cd "$dir"
cat > team.toml <<'CONFIG'
listen = "0.0.0.0:47900"
data = "/data/files"
team_files = "edit"
team_publish = true
CONFIG
chmod 644 team.toml
# Keep the server data in memory and leave no changes in the system trust store.
container=$(docker run --rm -d -p 127.0.0.1::47900 --read-only --cap-drop=ALL \
  --user 65532:65532 --tmpfs /data:rw,mode=1777,size=2048m \
  -v "$server:/opt/server:ro" -v "$dir/team.toml:/opt/test.toml:ro" \
  debian:12.13-slim /opt/server --config /opt/test.toml)
docker port "$container" 47900 | cut -d: -f2 > team.port
curl -fsS --retry 5 --retry-connrefused "http://127.0.0.1:$(cat team.port)/healthz"

cat > extensions.cnf <<'CONFIG'
subjectAltName=IP:127.0.0.1
extendedKeyUsage=serverAuth
basicConstraints=CA:FALSE
authorityKeyIdentifier=keyid:always
subjectKeyIdentifier=hash
keyUsage=critical,digitalSignature,keyEncipherment
CONFIG
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout ca.key -out ca.pem \
  -subj '/CN=Disposable local FigCraft test CA' -addext 'basicConstraints=critical,CA:TRUE' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' -addext 'subjectKeyIdentifier=hash' 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -keyout local.key -out local.csr -subj '/CN=127.0.0.1' 2>/dev/null
openssl x509 -req -in local.csr -CA ca.pem -CAkey ca.key -CAcreateserial \
  -out local.pem -days 1 -extfile extensions.cnf
python3 -B "$here/probe.py"
