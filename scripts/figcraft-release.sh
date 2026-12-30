#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/release
cd .local/release
version=0.21.0
base="https://github.com/storytold/figcraft/releases/download/v$version"
case "${TARGETARCH:-$(docker info --format '{{.Architecture}}')}" in
  aarch64|arm64) arch=aarch64; digest=92f32026f94d6c948eb83111d92d155d9d32d796568e4d35f532b482485002bb ;;
  x86_64|amd64) arch=x86_64; digest=d230a13172be97f50bbc8f9324f81b5a0162c6ad52b9f18d35be052a0eb61469 ;;
  *) echo "Unsupported Docker architecture" >&2; exit 1 ;;
esac
fetch_release() {
  local asset="$1" hash="$2"
  if [[ ! -s "$asset" ]]; then
    curl -fsSL --retry 3 "$base/$asset" -o "$asset.part"
    mv "$asset.part" "$asset"
  fi
  echo "$hash  $asset" | shasum -a 256 -c -
}
server="figcraft-server-$version-linux-$arch"
web="figcraft-web-$version"
fetch_release "$server.tar.gz" "$digest"
fetch_release "$web.zip" d67f3efca648206a0c986edb2a23f1fecb8cab4ec7539682abadf1acdad20be9
tar xzf "$server.tar.gz"
unzip -oq "$web.zip"
# Use the private local service as the default in this copy of the editor.
sed '/<head>/a\
  <meta name="figcraft-server" content="ws://127.0.0.1:4180/ws/">
' "$web/index.html" > "$web/index.local"
mv "$web/index.local" "$web/index.html"
sed 's|</head>|<script src="/preview-bridge.js"></script></head>|' "$web/index.html" > "$web/preview.html"
cp "$server/figcraft-server" ./figcraft-server.new
mv ./figcraft-server.new ./figcraft-server
