# Workspace architecture

Caddy serves Vue and official FigCraft Web assets, proxies HTTP to Nitro and routes WebSockets to FigCraft Server. The local stack binds its external port to loopback. The client and API share types and Zod schemas in `shared/src`.

## Import memory

FigCraft 0.21.0 stores shared vector paths and instance overrides compactly in an archive. Publication expands them into individual layer changes. The [Workspace patch](../scripts/compact-kind.patch) holds each created node’s kind in the original binary protocol’s JSON text representation. Copies share the string. FigCraft still validates incoming JSON and decodes each kind when applying the change. Desktop needs no modification. The same code reads existing snapshots and journals.

An API process runs one archive publication at a time. An overlapping upload returns HTTP 429. Publication failures release the slot, and oversized snapshots return HTTP 413. POST requests and thumbnail refreshes use longer Bun idle timeouts. Link issuance can wait behind a cold load of a large document.

## Browser navigation

[Vue Router](../client/src/router.ts) uses browser history. Caddy falls back to `index.html` for direct visits to Workspace pages. The API, WebSocket and FigCraft Web handlers take precedence.

- `/teams/:teamId`, `/teams/:teamId/all` and `/teams/:teamId/projects` show recent designs, all designs and the project list. The corresponding shortcuts `/`, `/all` and `/projects` use the first available team.
- `/projects/:projectId` opens a project. Its `/members` page requires management rights. Team managers use `/teams/:teamId/manage`. The Workspace administrator has a separate `/admin` interface. Old catalog links with `project`, `team` or `section` query parameters redirect to the matching path.
- `/settings` and `/profile` keep the previous catalog selection in the browser history entry. Opening either URL directly uses the first available team. The client checks the selection against the signed-in user's catalog.
- `/view/:id` and `/viewer` load shared and local previews on demand. Guest links open outside the authenticated catalog. Invitation and guest tokens remain in URL fragments.

## Authentication and permissions

`GET /api/workspace` returns the caller’s accessible catalog. `POST /api/workspace` accepts a strict command from `shared/src/workspace.ts` or multipart data containing a file and project ID. Responses bypass caches. Mutations require a matching Origin.

`client/src/api.ts` uses [ofetch](https://unjs.io/packages/ofetch/) with retries disabled and a 30-second timeout for catalog reads. Cards cancel thumbnail checks when unmounted or switched to another design. Access loss hides the image. Transient errors preserve the last available version. File imports use an XMLHttpRequest transport with progress reporting and cancellation.

`server/src/db/index.ts` configures [Better Auth](https://better-auth.com/docs/authentication/email-password) and the Drizzle adapter. The server calls sign-in and registration methods directly, returns an HttpOnly cookie scoped to /api and validates the session server-side. Web sessions last 12 hours. The management command creates the initial account. Registration has no public endpoint and requires an active invitation bound to a normalized email address and a specific project. Invitations are delivered manually. Independent email ownership checks are pending.

- `teams.ownerId` identifies the single owner, who can see all team projects.
- `user.workspaceAdmin` grants server-wide access. The server checks the session and database role in the authorization transaction. Only the Workspace administrator can read the account directory or suspend ordinary users. Suspension deletes all sessions and queues the user’s connections for revocation.
- `members.admin` grants administrative access within one team. Owners and the Workspace administrator control team admin assignments and ownership transfers. Each team retains one owner.
- `grants` supplies the default project role for an ordinary team member. A `file_grants` row takes precedence for one design. A null role explicitly blocks access. Removing the row restores inheritance. The catalog returns the effective role on every visible design. A null project role means only explicitly shared designs are available. Creation and import still require project-level permissions.
- `invitations` stores a token hash, address, project, role and timestamps. Registration alone grants no permissions. Acceptance, membership and role assignment share one transaction. Reissuing an invitation for the same project replaces the previous one.
- `documents` maps a project to a FigCraft Server ID. Uploads pass size and signature checks before CLI validation. For a blank design, Workspace creates a single-page archive using FigCraft page defaults. After publishing, the API validates the ID and requires exactly two distinct initial links with edit and view access. Both are revoked before catalog insertion. If verification or revocation fails with a known file ID, the API requests deletion of the created file. Case-insensitive names and import fingerprints are unique per project. On a database write failure, the API tries to delete the newly created document. A crash between CLI and PostgreSQL operations requires separate reconciliation.
- `documents.thumbnail` stores `thumbnails/<id>.png` after import, `thumbnails/<id>.card.<revision>.png` after rendering, or `NULL`. The API extracts `thumbnail.png` up to 512 KiB into `/state/thumbnails/`. The catalog returns `/api/workspace?thumbnail=<id>`. Before reading a file the server checks the session and current project access. Caddy keeps the directory private.
- `recent` stores the last Desktop or preview link issue time per user and document. Guests leave history unchanged. The catalog selects the current user’s history only for accessible documents. `documents.bytes` records the original import size.
- `guest_passes` grants access to one design without exposing the catalog. Guest and invitation tokens travel in URL fragments and POST bodies. The database stores their hashes. Owners can grant guest access for an hour to a week.

## Notification center

Access changes and invitation acceptance write recipient-specific events to `notifications` in the same PostgreSQL transaction as the change. Each inbox keeps the newest 100 events across all teams. The client formats event kinds and roles using the active dictionary. Events preserve team and project names at the time of the change and never include invitation tokens or guest URLs.

The authenticated `GET /api/workspace?notifications=count` request only returns the account ID and unread count. Use `notifications=list` for the feed. Project destinations depend on current membership and grants. The `readNotifications` command accepts up to 100 event IDs and only updates unread entries belonging to the caller. A batch read leaves events that arrived after the feed loaded unread.

## Localization

The browser chooses a supported language from `navigator.languages` unless the device has a saved `workspace:language` preference. The Vue client updates the document language, translations, date and number formatting, plural rules and name sorting. [Dictionaries](../shared/src/locales/) contain complete messages with named parameters. API failures carry a stable `code` and an English `error` for older consumers. The client translates known error codes locally. New installations seed English names. Changing the UI language leaves stored names intact.

## Thumbnail refresh

The API and migration command share an [unstorage](https://unstorage.unjs.io/guide/) store from `server/src/documents/thumbnails.ts`. The `fs-lite` driver uses `/state/thumbnails/`. Keys contain only validated filenames. PostgreSQL stores relative paths prefixed with `thumbnails/`. `getItemRaw` and `setItemRaw` transfer binary data.

The `thumbnail-storage.ts` disk adapter writes a new file in the same directory with mode `0600`, flushes it to disk and atomically replaces the target. To change storage, pass a driver to `createThumbnails` and migrate objects under the same keys. Omitting the driver selects in-memory storage for tests.

Cards show cached images and request `GET /api/workspace?thumbnail=<id>&refresh=1`. The server checks permissions before and after processing and returns the current URL. Unchanged documents skip rendering. Refresh is request-driven.

For FigCraft Server 0.21.0, revisions come from `meta.json` and accepted edits in `log.bin`. Connection events do not count as edits. A server module built from the same version validates the snapshot and log, replays edits and renders a 752 × 428 PNG. An explicit FigCraft cover takes priority. Otherwise the renderer chooses the first visible frame in reading order, including frames inside sections. It skips empty pages. With no frames, it fits the artwork on the first populated page. The first successful render replaces older thumbnails lacking a `.card.` marker, even at revision 0.

The renderer has read-only access to inputs. Requests for the same document coalesce. A single child process runs at a time with a 60-second timeout. Errors or edits during rendering preserve the previous preview until the next request.

## FigCraft sessions

`server/src/teams` checks access and writes changes to PostgreSQL. A transaction-level advisory lock serializes permission checks and changes. The server chooses the link permission. It checks session, role and project membership before calling the CLI and again when recording issuance. The CLI runs outside the lock. A single SQL query reads project membership and role for a file. If permissions change during issuance, the server revokes the new link. Members and guests use the same issuance sequence. Failed revocations trigger an attempt to persist a retry job.

`issued_links` stores revocation IDs without connection tokens. Member links last an hour. Guest connections are bounded by the guest pass. Expiration prevents new connections. Active sessions require explicit revocation.

Role changes and removal mark affected links for revocation in the same transaction. Team managers can move designs within the team, clearing file overrides and invalidating all connections and guest passes for the document. Logout affects one web session. Confirmed revocations are removed in batches of up to 64 rows. If the process stops between revocation and row removal, an exact CLI response reporting that specific link missing also counts as confirmation. Failed revocations remain in the database. Every 15 seconds the API retries them and handles expired guest passes and web sessions. Previously issued links may work until revocation is confirmed.

## Clients

- Legacy `/edit/<id>` links redirect to `/view/<id>`. The open command accepts `desktop` and `preview`. Only Desktop requests can receive edit or comment permissions.
- `/view/<id>` and `/guest#…` start the [viewer](../viewer/README.md). `Canvas.vue` passes a view link to `viewer-engine.worker.js`. The engine verifies the effective session permission and receives WebSocket updates. The viewer removes the canvas on session closure.
- `PreviewControls.vue` forwards camera movements to `paint.worker.ts` at most once per frame. The paint worker receives images and coordinates only. The engine prepares tiles separately and transfers the assembled frame through MessageChannel.
- Unsupported browsers, worker startup failures and `?engine=web` use the [FigCraft Web embed](https://github.com/storytold/figcraft/blob/v0.21.0/docs/server.md#embedding-a-file-in-another-page). Fallback reuses the original link. Local iframe isolation uses localhost with 127.0.0.1 as the allowed parent. Same-origin embedding is available when isolation is unavailable. Revocation ends the session in every mode.
- Desktop receives a temporary link on demand and connects directly through `/ws/`. Browsers cannot determine whether the system handled the external protocol, so the interface offers retry and preview actions.

[Verification results and limitations](verification.md)
