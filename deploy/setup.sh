#!/bin/sh
# The two application containers run unprivileged with the same numeric IDs.
set -eu
umask 077
owner="$LOCAL_UID:$LOCAL_GID"
for dir in /run/private /state; do
  if [ -z "$(ls -A "$dir")" ]; then
    chown "$owner" "$dir"
    chmod 700 "$dir"
  fi
done
for key in database.password auth.secret owner.password; do
  file="/run/private/$key"
  if [ ! -e "$file" ]; then
    tmp=$(mktemp /run/private/.generated.XXXXXX)
    openssl rand -hex 24 > "$tmp"
    chown "$owner" "$tmp"
    mv "$tmp" "$file"
  fi
  test -s "$file"
done
# Only expose the database password to PostgreSQL.
install -m 600 /run/private/database.password /run/db/database.password
