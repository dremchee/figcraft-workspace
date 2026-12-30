#!/bin/bash
# Called only with a new private directory from mktemp/mkdtemp.
set -euo pipefail
dir=$1
port=$2
project=$3
[[ "$port" =~ ^[0-9]+$ && "$project" =~ ^[a-z0-9-]+$ ]]
mkdir -m 700 "$dir/private" "$dir/runtime"
for key in database.password auth.secret owner.password; do
  (umask 077; openssl rand -hex 24 > "$dir/private/$key")
done
sed "s/4180/$port/g" deploy/Caddyfile.local > "$dir/Caddyfile"
sed "s/4180/$port/g" deploy/server.local.toml > "$dir/server.toml"
sed "s/4180/$port/g" deploy/workspace.config.json > "$dir/workspace.config.json"
sed -e "s/4180/$port/g" -e "s/^name: .*/name: $project/" -e "s|../.local/private|$dir/private|g" -e "s|../.local/runtime|$dir/runtime|g" \
    -e "s|\./workspace.config.json:|$dir/workspace.config.json:|g" \
    -e "s|./Caddyfile.local|$dir/Caddyfile|g" -e "s|./server.local.toml|$dir/server.toml|g" \
    deploy/compose.local.yaml > "$dir/compose.yaml"
