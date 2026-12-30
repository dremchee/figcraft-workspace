# Deployment

## Docker Compose

From the repository root, run `docker compose up -d --build --wait`. The multi-stage Dockerfile builds the API and client with Bun. It verifies the upstream archives and builds the FigCraft Server binary and both WebAssembly targets with Rust. Use the same binary for the API’s CLI and the collaboration service. The initial Rust build can take several minutes. The final containers use the built assets. The gateway publishes only `127.0.0.1:4180`. Use `docker compose ps` to check the services and `docker compose logs api` for startup diagnostics.

The one-shot `setup` service creates missing credentials and initializes empty data directories. It exits successfully before the database and FigCraft Server start. PostgreSQL gets a separate volume containing only its password. The API waits for both services, migrates the database, and creates the initial owner once. The initial credentials are `owner@workspace.local` and the contents of `.local/private/owner.password`. Never commit these files or include them in an image.

The API and FigCraft Server use UID and GID 1000 by default. On Linux, set `LOCAL_UID` and `LOCAL_GID` in a private root `.env` file to match the owner of existing data before starting. To use your own IDs for a single command, run `LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose up -d --build --wait`.

Use `docker compose down` to stop. Keep the project name and the `pgdata` volume across upgrades. Both Compose configurations share the same local project, data, and port. Stop one before switching to the other. The development command `bun run local:up` uses `deploy/compose.local.yaml` with host build outputs and the current user's IDs. Run it before using the development restore workflow or integration tests.

For the FigCraft Web fallback, Caddy also serves `localhost` on the same loopback port. Open the catalog on 127.0.0.1. The download script creates a separate `preview.html` that loads `preview-bridge.js` in the iframe. Rebuild the stack after updating the embed or Caddy configuration.

## Large imports

Keep `max_file_mb` in `server.local.toml` at 320 for the bundled build. This bounds the expanded snapshot during publication. Caddy allows 51 MiB including multipart overhead and the API accepts 50 MiB of file data. Changing just the server limit on the upstream binary can exhaust memory. Rebuild both the API and FigCraft services together after updating the patch.

## Persistent data

- `pgdata` stores accounts, sessions, permissions, the catalog and the revocation queue. Preserve this volume during rebuilds.
- `.local/runtime/figcraft/` stores documents and FigCraft Server state. Initial setup reads the legacy `catalog.json` once. Subsequent backups need the database.
- `.local/runtime/thumbnails/` stores thumbnails via the unstorage filesystem driver. API startup leaves existing files in place, moves legacy inline images to disk and writes relative paths to PostgreSQL. Repeated runs skip migrated records.
- `.local/private/` holds the Better Auth secret, database password and initial owner password. Editing the files does not rotate existing account passwords.
- `server/drizzle/` holds versioned migrations. The management command runs before Nitro. Failed initialization blocks API startup.

Pause writes to capture a consistent backup of PostgreSQL, the FigCraft directory and thumbnails. Securely retain any service secrets needed for recovery. The [CLI restore process](../README.md#backup-and-restore) generates fresh service secrets.

## Team deployment

Team deployment is pending. Provision separate secrets, email ownership checks and a secured domain before exposing the service. The local stack binds to 127.0.0.1.

Serve the viewer from the Workspace origin, including the workers, `/viewer/engine.js` and `/viewer/engine.wasm.bin` from the client build. The worker decompresses the already gzipped binary. Preserve these bytes and omit the Content-Encoding header for the original compression layer. Outside the local stack the fallback uses a same-origin embed.

### Proposed Caddy routes on the main HTTPS domain

| Path          | Destination                                                   |
| ------------- | ------------------------------------------------------------- |
| `/api/*`      | Nitro                                                         |
| `/figcraft/*` | FigCraft Web 0.21.0 assets and read-only /figcraft/embed only |
| `/ws/*`       | WebSocket endpoint on the private figcraft-server             |
| Other paths   | Vue client, including design previews                         |

Verify CLI access to the data directory and internal server address in the deployment package. Keep PostgreSQL, the internal port and the server key private. Leave public publishing and FigCraft’s own team listing disabled.
