#!/bin/bash
# Reuse the browser engine for UI-only builds and machines with prebuilt assets.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" = --if-needed ]]; then
  wasm=client/public/viewer/engine.wasm.bin
  if [[ -s "$wasm" && -s client/public/viewer/engine.js ]]; then
    rebuild=false
    for source in viewer/src/lib.rs viewer/Cargo.toml viewer/Cargo.lock viewer/worker-transport.py scripts/build-viewer.sh; do
      if [[ "$source" -nt "$wasm" ]]; then rebuild=true; break; fi
    done
    if [[ "$rebuild" = false ]]; then exit 0; fi
  fi
fi
cache="$PWD/.local/viewer"
mkdir -p "$cache"
export RUSTUP_TOOLCHAIN=${RUSTUP_TOOLCHAIN:-1.99.1}
export CARGO_TARGET_DIR="$cache/target"
export CRAFT_FONTS_REQUIRED=1
fonts=24784f1552471dad877558495d2f3acfc50430c5
export CRAFT_FONTS_DIR="$cache/craft-fonts-$fonts"
fetch_archive() {
  local asset="$cache/$1" url="$2" hash="$3" directory="$4"
  if [[ ! -s "$asset" ]]; then
    curl -fsSL --retry 3 "$url" -o "$asset.part"
    mv "$asset.part" "$asset"
  fi
  echo "$hash  $asset" | shasum -a 256 -c -
  if [[ ! -d "$cache/$directory" ]]; then
    tar -xzf "$asset" -C "$cache"
  fi
}
fetch_archive fig.tar.gz https://codeload.github.com/storytold/figcraft/tar.gz/refs/tags/v0.21.0 \
  1a83289567de6ec860426f3020d9d572a42180b6744894024b0dc6466a112527 figcraft-0.21.0
fetch_archive fonts.tar.gz "https://codeload.github.com/storytold/craft-fonts/tar.gz/$fonts" \
  7e3f036238f9be9f11aa886b4ae067915a9d3d7fc34a9edef459c4371d0f365c "craft-fonts-$fonts"
tool=wasm-bindgen-0.2.129-aarch64-apple-darwin
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  fetch_archive bindings.tar.gz "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.129/$tool.tar.gz" \
    81d4a23d56b3c3eb8187658329116d50e0b228a93b343825fb71f70179051cd1 "$tool"
  bindgen="$cache/$tool/wasm-bindgen"
else
  bindgen="$cache/bin/wasm-bindgen"
  [[ -x "$bindgen" ]] || cargo install --locked --root "$cache" wasm-bindgen-cli --version 0.2.129
fi
if [[ "${1:-}" = thumbnails ]]; then
  cargo build --manifest-path viewer/Cargo.toml --release --locked --target wasm32-unknown-unknown --features thumbnails
  out=.local/release/thumbnails
  mkdir -p "$out"
  "$bindgen" --target nodejs --no-typescript --out-dir "$out" --out-name engine \
    "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/workspace_viewer.wasm"
  echo '{"type":"commonjs"}' > "$out/package.json"
else
  python3 viewer/worker-transport.py
  cargo build --manifest-path viewer/Cargo.toml --release --locked --target wasm32-unknown-unknown
  out=client/public/viewer
  mkdir -p "$out"
  "$bindgen" --target web --no-typescript --out-dir "$out" --out-name engine \
    "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/workspace_viewer.wasm"
  gzip -9nc "$out/engine_bg.wasm" > "$cache/engine.wasm.bin.tmp"
  mv "$cache/engine.wasm.bin.tmp" "$out/engine.wasm.bin"
  rm "$out/engine_bg.wasm"
fi
cp "$cache/figcraft-0.21.0/"{LICENSE-MIT,LICENSE-APACHE,NOTICE,ATTRIBUTION.md} "$out/"
cp "$CRAFT_FONTS_DIR/ATTRIBUTION.md" "$out/FONTS.md"
for license in "$CRAFT_FONTS_DIR"/fonts/*/OFL.txt; do
  family=$(basename "$(dirname "$license")")
  cp "$license" "$out/OFL-$family.txt"
done
