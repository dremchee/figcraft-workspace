#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/release
cd .local/release
version=0.21.0
base="https://github.com/storytold/figcraft/releases/download/v$version"
fetch_release() {
  local asset="$1" hash="$2"
  if [[ ! -s "$asset" ]]; then
    curl -fsSL --retry 3 "$base/$asset" -o "$asset.part"
    mv "$asset.part" "$asset"
  fi
  echo "$hash  $asset" | shasum -a 256 -c -
}
web="figcraft-web-$version"
fetch_release "$web.zip" d67f3efca648206a0c986edb2a23f1fecb8cab4ec7539682abadf1acdad20be9
unzip -oq "$web.zip"
# Use the private local service as the default in this copy of the editor.
sed '/<head>/a\
  <meta name="figcraft-server" content="ws://127.0.0.1:4180/ws/">
' "$web/index.html" > "$web/index.local"
mv "$web/index.local" "$web/index.html"
sed 's|</head>|<script src="/preview-bridge.js"></script></head>|' "$web/index.html" > "$web/preview.html"
