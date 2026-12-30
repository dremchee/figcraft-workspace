#!/bin/bash
# Keep the server, viewer and snapshot reader on the same pinned FigCraft sources.
set -euo pipefail
cd "$(dirname "$0")/.."
cache="$PWD/.local/viewer"
mkdir -p "$cache"
archive="$cache/fig.tar.gz"
if [[ ! -s "$archive" ]]; then
  curl -fsSL --retry 3 https://codeload.github.com/storytold/figcraft/tar.gz/refs/tags/v0.21.0 -o "$archive.part"
  mv "$archive.part" "$archive"
fi
echo "1a83289567de6ec860426f3020d9d572a42180b6744894024b0dc6466a112527  $archive" | shasum -a 256 -c -
src="$cache/figcraft-0.21.0"
if [[ ! -f "$src/.workspace-patch" ]] || ! cmp -s scripts/compact-kind.patch "$src/.workspace-patch"; then
  tar -xzf "$archive" -C "$cache"
  patch -d "$src" -p1 < scripts/compact-kind.patch
  cp scripts/compact-kind.patch "$src/.workspace-patch"
fi
