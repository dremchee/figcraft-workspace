# FigCraft Workspace

[![CI](https://github.com/dremchee/figcraft-workspace/actions/workflows/ci.yml/badge.svg)](https://github.com/dremchee/figcraft-workspace/actions/workflows/ci.yml)

A self-hosted team catalog for FigCraft. Sign in on the web, organize designs into projects, share read-only links and collaborate in FigCraft Web or Desktop. The client uses Vue, UI SDK and UnoCSS. The Nitro API uses Better Auth, Drizzle and PostgreSQL. FigCraft Server stores the documents.

[Run locally](#run-locally) · [Roadmap](PLAN.md) · [Architecture](docs/architecture.md) · [Verification](docs/verification.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Get started

Use Node.js 24+ and pnpm 10.34.10. If you use nvm, run `nvm install` in the repository to select Node.js 24. The fast checks run without Docker, Rust or FigCraft.

```sh
git clone https://github.com/dremchee/figcraft-workspace.git
cd figcraft-workspace
pnpm install --frozen-lockfile
pnpm check:fast
```

## Run locally

After installing dependencies, start Docker with Compose and free up port 4180. The scripts use Bash, curl, tar, gzip, unzip, shasum and OpenSSL. Docker must support arm64 or amd64 Linux containers. Install FigCraft Desktop 0.21.0 only if you want to open designs in the native app.

The first build downloads and compiles the viewer and thumbnail modules. Allow several minutes and install Python 3 and rustup first. Subsequent builds reuse artifacts in `client/public/viewer/` and `.local/release/thumbnails/`. If you already have compatible prebuilt artifacts in both directories, skip the rustup command.

```sh
rustup toolchain install 1.99.1 --profile minimal --target wasm32-unknown-unknown
pnpm local:up
pnpm workspace doctor
```

The startup script downloads the [official FigCraft 0.21.0 releases](https://github.com/storytold/figcraft/releases/tag/v0.21.0), verifies SHA-256 checksums and starts the stack. The internal `node /app/manage.mjs init` command runs migrations and creates the owner, team and project once. Set `OWNER_EMAIL` before the first run to change the initial address. Subsequent runs preserve user data and settings.

Open [Workspace](http://127.0.0.1:4180/) and sign in as `owner@workspace.local` by default. Read the initial password from `.local/private/owner.password`. On macOS, copy it from the project root.

```sh
pbcopy < .local/private/owner.password
```

Run `pnpm local:up` again after source changes to rebuild and restart the stack. For a restart without rebuilding, use `pnpm workspace stop` and `pnpm workspace start`. The standalone `pnpm dev` command starts Vite and Nitro without the database or authentication setup. Use the Docker stack for sign-in and collaboration.

When upgrading from stage 2, Workspace imports `.local/runtime/catalog.json` into the first project, preserving document IDs and leaving FigCraft files in place. Legacy sessions and role codes are disabled. The original JSON stays on disk. Subsequent changes go to PostgreSQL.

## Language

Workspace follows the browser’s preferred languages and falls back to English. Choose a language on the sign-in page or under **Profile → Settings → Language**. The browser remembers the choice on this device. Choose **Browser default** to reset it.

The interface supports English, Russian, Spanish, French, German, Brazilian Portuguese, Simplified Chinese and Japanese. Changing languages preserves user content and stored project names. FigCraft Web and Desktop have their own settings.

To edit a translation, open the matching [dictionary](shared/src/locales/). Use stable keys such as `auth.signIn` and `access.inviteTo`. Keep the same named placeholders in every language. Translate complete sentences so translators can move placeholders. The English dictionary defines the keys and parameter types. Run `pnpm typecheck` and `pnpm test` to check coverage, interpolation and plural forms.

## Manage the stack

Run `pnpm workspace` from the repository root after installing dependencies. Each command accepts `--help`. The [citty](https://github.com/unjs/citty) CLI targets local Docker Compose by default.

| Command                                                  | Purpose                                                                                                                                                              |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm workspace init`                                    | Build and start the local stack on first use. On a running stack, repeat initialization while preserving the owner.                                                  |
| `pnpm workspace status`                                  | List containers, states and ports.                                                                                                                                   |
| `pnpm workspace start` / `stop`                          | Start or stop existing containers and keep their data.                                                                                                               |
| `pnpm workspace doctor`                                  | Check Compose, configuration, database connectivity, schema, owner, file access, thumbnail module, FigCraft Server and API. Any failure returns a nonzero exit code. |
| `pnpm workspace logs --follow`                           | Follow API logs. Omit `--follow` for the latest 50 lines.                                                                                                            |
| `pnpm workspace config check`                            | Validate JSON and environment variables without Docker. Use `--file path.json` to select a file.                                                                     |
| `pnpm workspace db migrate`                              | Apply migrations and move legacy thumbnails on a running stack.                                                                                                      |
| `pnpm workspace thumbnails rebuild`                      | Render all thumbnails sequentially. Add `--file ID` for one design, using its 16-character ID from the URL.                                                          |
| `pnpm workspace backup --confirm`                        | Take a consistent snapshot while briefly stopping the API and FigCraft Server.                                                                                       |
| `pnpm workspace restore DIRECTORY --port 4183 --confirm` | Verify a trusted backup and restore it to a separate local stack.                                                                                                    |

### Backup and restore

Wait for edits to sync and notify the team before starting. **Backup disconnects active editors.** It requires the bundled PostgreSQL instance and shared Compose data directory. The CLI restarts the API and FigCraft Server even if writing the backup fails.

```sh
pnpm workspace doctor
pnpm workspace backup --output .local/before-upgrade --confirm
pnpm workspace restore .local/before-upgrade --port 4183 --confirm
```

Without `--output`, the CLI creates a new directory under `.local/backups/`. It refuses to overwrite an existing directory. Backups include a PostgreSQL dump, FigCraft designs and edit logs, thumbnails and configuration for Workspace, Caddy and FigCraft Server. Completed backups have a `manifest.json` with SHA-256 checksums. **Backups are unencrypted** and contain private data and password hashes. Restrict access and restore only from trusted sources.

Restore requires local builds and a free port. It creates a separate Compose project and a `.local/restore-…` directory. Caddy and FigCraft settings are regenerated for the new port from project templates. The original settings remain in the backup for comparison. Designs, roles and user passwords carry over. Service secrets are regenerated and sessions, invitations and access links are cleared. Sign in with an account and password from the backup.

To manage the restored stack, substitute the Compose file path printed by `restore` in `WORKSPACE_COMPOSE_FILE=PATH pnpm workspace doctor`. The same prefix works with `status`, `stop` and `start`. The original stack keeps its port.

## Server configuration

The API and migration command read [deploy/workspace.config.json](deploy/workspace.config.json) once per process via [c12](https://github.com/unjs/c12). Compose mounts it read-only and sets `WORKSPACE_CONFIG`. Outside Compose, set that path explicitly or place `workspace.config.json` in the working directory. Without a file, set `WORKSPACE_ORIGIN`.

Process environment variables take precedence over JSON. Built-in defaults fill missing fields. Unknown keys and invalid values stop startup. Automatic script, remote config and `.env` loading through c12 are disabled.

| Field        | Environment                                | Purpose                                                                                                                    |
| ------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `origin`     | `WORKSPACE_ORIGIN`                         | External origin without a path. Use HTTPS, or HTTP on loopback for local development. Match Caddy and `server.local.toml`. |
| `postgres`   | `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` | Database host, port, user and database for the API and migrations.                                                         |
| `ownerEmail` | `OWNER_EMAIL`                              | Initial owner address. Existing accounts keep their addresses.                                                             |
| `logLevel`   | `CONSOLA_LEVEL`                            | Logging level from 0 to 5.                                                                                                 |

Local Compose forwards `OWNER_EMAIL` and `CONSOLA_LEVEL` from the host. Keep secrets separate from JSON. `PGPASSWORD_FILE` and `BETTER_AUTH_SECRET_FILE` take precedence over `PGPASSWORD` and `BETTER_AUTH_SECRET`. The initial owner password comes from `OWNER_PASSWORD_FILE` or `/run/private/owner.password`.

After editing JSON, recreate just the API to apply changes without rebuilding.

```sh
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f deploy/compose.local.yaml up -d --wait --no-deps --force-recreate api
```

## Server logs

Run `pnpm workspace logs --follow` from the project root. [consola](https://github.com/unjs/consola) writes one JSON event per line. Match the `X-Request-Id` response header from `/api/workspace` to `requestId`. Events include the operation, HTTP status and duration in milliseconds. They omit request and response bodies, cookies, links and exception text.

The default `CONSOLA_LEVEL=3` logs commands, warnings and errors. Level `4` adds successful catalog and thumbnail reads, including health checks. Level `1` keeps warnings and errors. Level `0` keeps only errors. Enable verbose logs with the command below and repeat with level `3` to return to normal.

```sh
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) CONSOLA_LEVEL=4 docker compose -f deploy/compose.local.yaml up -d --wait --no-deps api
```

## Work with a team

1. Open the team menu in the header or the project menu in the catalog title. Choose **New team** or **New project**. The owner has access to every project in the team.
2. Open a project, choose **Members** beside its title, then **Invite**. Enter an email address, select a role and create the invitation. Copy the link immediately and send it privately. Email delivery is pending.
3. Open the invitation in a separate browser profile. New members set a name and a password of at least 12 characters. Existing users sign in with the invited account. Each link works once within 48 hours.
4. Under **Project access**, change a member’s role, select **No access**, or remove them from the entire team. The server revokes affected connections. Team managers can see the number of pending revocations.
5. Choose **Share** on a design card. **Copy viewing link** defaults to project members. Team managers can select **Anyone with the link**, choose a duration and click **Create link**. Anyone with the guest link can view that one design without signing in. Revoke the link from the same dialog.
6. Scan the QR code or download it as SVG. It contains the URL shown in the field. Save guest codes before closing the dialog. Revoking or expiring a link also disables its QR code. A phone needs a reachable address. Loopback links only work on the originating computer.

| Role            | Permissions                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Workspace admin | Manage all teams, projects and designs. Suspend and reactivate accounts.                                               |
| Team owner      | Manage the team, appoint team admins and transfer ownership.                                                           |
| Team admin      | Rename the team, manage projects, ordinary members, invitations, access, moves and guest links. Edit all team designs. |
| Editor          | Edit and rename designs. A project editor can also create and import designs.                                          |
| Commenter       | View and comment                                                                                                       |
| Viewer          | View                                                                                                                   |

### Manage teams and users

Use the team menu to **Rename team** or **Manage team**. On mobile, use the section menu. The management page lists the projects and people in this team. Follow a project name to manage project roles and invitations. Choose a member’s **•••** menu to manage their team role. Only the owner and Workspace admin can appoint team admins or transfer ownership. The previous owner remains a team admin. Removing the admin role restores the person’s underlying project and design permissions.

The initial account is also the Workspace admin. Existing installations assign this role to the owner of the original team during migration. Use the profile menu to open **Administration** at `/admin`. Search teams by name or owner, or switch to **Users** to search accounts by name or email. Suspension ends the account’s sessions, queues its design connections for revocation and prevents sign-in until reactivation. It preserves team memberships and does not invalidate anonymous guest links.

### Share individual designs

From the design menu, choose **Share → Design access**. For an existing team member, select **Inherit**, a role or **No access**. A design role can raise or lower the project role for that design alone. A member with only design access sees the parent project and the shared designs within it. Team managers always have editing access. Anonymous guest links are separate and must be revoked explicitly.

Setting project access to **No access** clears that person’s design overrides in the project. Removing a member clears all of their overrides in that team. Moving a design clears its overrides and guest links. The destination project's permissions then apply.

## Notifications

Open the bell beside your profile to see updates across your teams. Owners receive a notification when someone accepts an invitation. Members receive notifications when they gain or lose project access, change roles or leave a team through removal.

Select **Unread** to filter the list. Use the dot beside a notification to mark it as read, or the double check mark to mark all displayed unread items as read. Opening a notification marks it as read and takes you to the project or its members if you still have access.

Workspace stores the latest 100 notifications per account, including read status. The bell refreshes every 30 seconds in a visible catalog tab and when you open the panel or return to the tab. Notifications start with events after the database upgrade. Invitations still require sharing the invitation link manually.

## Catalog and preview

Switch between **Recent**, **All designs** and **Projects** from the title menu. Recent shows up to 18 designs last opened or added in the selected team. Search all accessible projects in that team with ⌘K or Ctrl+K. **Create** offers a new design or project and includes import on mobile.

Click a cover or open a search result to choose **Preview**, **In browser** or **FigCraft Desktop**. Preview always opens read-only. The browser option uses FigCraft Web with your project permissions. Choose **Remember my choice** to skip this dialog on this device. To restore it, select **Settings → Open designs in → Ask every time**. The browser may still ask for permission to launch Desktop. The browser also saves the theme and catalog layout. The card’s **•••** menu includes **Preview**, **Open in browser** for Web and **Open in FigCraft Desktop** for the system `figcraft://join` handler. Closing a tab preserves the Desktop connection. Signing out revokes links for the current session.

**Preview**, `/view/<id>` and guest links use the FigCraft engine in a worker. Drag, use the trackpad, hold Ctrl/⌘ while scrolling or use the zoom controls. The viewer shows an overview first, refines details and reuses tiles in tab memory. Unsupported browsers or startup failures fall back to FigCraft Web with the same view permission. Add `?engine=web` before the URL fragment to force this mode.

Uploads are limited to 50 MiB. Complex files can exceed server snapshot or available memory limits. Opening or refreshing the catalog checks design revisions. Cards use the designated FigCraft cover or the first visible frame, including frames in sections. Tall pages show the top portion. A fresh thumbnail replaces the cached one as soon as it renders. Edits still waiting to sync appear on a later check. Thumbnails live under `.local/runtime/thumbnails/` with relative paths in PostgreSQL. API startup migrates old thumbnails automatically. Renaming only changes the catalog name.

The local stack is accessible only from this computer. Public deployment still requires HTTPS/WSS, email verification and operational preparation. See [deployment](deploy/README.md).

## Local files

After signing in, use the [local viewer](http://127.0.0.1:4180/viewer) to open a .figcraft file from disk without publishing it. This requires worker support. See [viewer internals](viewer/README.md) and [viewer benchmarks](docs/verification.md).

## Verification

Run `pnpm check:fast` before pushing. [GitHub Actions](.github/workflows/ci.yml) runs the same checks on pull requests and pushes to `main`, then bundles the Vue client, API and management CLI. You can also start CI from the Actions tab. CI skips the Rust build and Docker integration tests. Run `pnpm check` locally to include the WebAssembly viewer.

ESLint checks Vue templates, TypeScript and JavaScript. Prettier handles those files plus CSS, HTML, Markdown, JSON and YAML. Both respect `.gitignore`. Prettier also skips the pnpm lockfile and generated Drizzle migrations. Run `pnpm lint:fix` before `pnpm format` when applying automatic fixes.

| Command                                                                   | Coverage                                                                                                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint` / `pnpm lint:fix`                                             | Check code or apply ESLint fixes                                                                                                            |
| `pnpm format:check` / `pnpm format`                                       | Check formatting or rewrite files with Prettier                                                                                             |
| `pnpm check:fast`                                                         | Lint, formatting, type checks, unit tests and Workspace configuration validation                                                            |
| `pnpm check`                                                              | Fast checks plus client, WebAssembly viewer, API and management builds                                                                      |
| `pnpm test`                                                               | Offline unit tests                                                                                                                          |
| `FIGCRAFT_SERVER_BIN="$PWD/.local/release/figcraft-server" pnpm test:cli` | Official CLI in Docker with temporary data and networking disabled                                                                          |
| `pnpm test:admin`                                                         | Workspace CLI, consistent backups, corrupt backup rejection and restored access                                                             |
| `pnpm test:teams`                                                         | Permissions and invitations with PostgreSQL, FigCraft Server and Chrome                                                                     |
| `pnpm test:workspace`                                                     | Chrome sync with a temporary FigCraft Desktop profile on macOS                                                                              |
| `TEST_DOCUMENT=<ID> node tests/integration/preview.mjs`                   | Scroll, zoom and pan measurements in Chrome against an existing design on the primary local stack. Replace `<ID>` with the ID from its URL. |
| `pnpm --filter @workspace/server db:generate`                             | Generate migrations after Drizzle schema changes                                                                                            |

Run `pnpm local:up` before integration tests. Browser tests require Chrome. Desktop tests also require Python 3 and FigCraft. Run stack tests sequentially. Each uses an isolated Compose project with temporary data on port 4181. Restore tests also need port 4183.
