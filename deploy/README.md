# Deployment

Run `pnpm local:up` from the repository root. `scripts/local.sh` checks builds and creates missing secrets. Compose runs Caddy, PostgreSQL 18, the API and FigCraft Server. Only 127.0.0.1:4180 is exposed. `pnpm local:down` preserves the named PostgreSQL volume.

For the FigCraft Web fallback, Caddy also serves `localhost` on the same loopback port. Open the catalog on 127.0.0.1. The download script creates a separate `preview.html` that loads `preview-bridge.js` in the iframe. When upgrading an existing stack, run `pnpm local:up` to generate the file and apply the Caddy configuration.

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

| Path          | Destination                                                  |
| ------------- | ------------------------------------------------------------ |
| `/api/*`      | Nitro                                                        |
| `/figcraft/*` | Official FigCraft Web 0.21.0 build, including the embed page |
| `/ws/*`       | WebSocket endpoint on the private figcraft-server            |
| Other paths   | Vue client, including design previews                        |

Verify CLI access to the data directory and internal server address in the deployment package. Keep PostgreSQL, the internal port and the server key private. Leave public publishing and FigCraft’s own team listing disabled.
