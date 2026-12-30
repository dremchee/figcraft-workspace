# FigCraft Workspace

**First release goal** — teams manage projects and access in a web catalog. Members preview designs in the browser and edit or comment in the stock FigCraft Desktop app. The workflow requires no helper, VPN or manual server address configuration.

## Team workflow

1. The owner signs into Workspace in a browser, creates a team and project, invites colleagues and assigns project roles.
2. Members sign in or register on the web to accept invitations. They see only accessible projects and documents.
3. An owner or editor creates a design or imports a `.figcraft` file into a project. Workspace links the catalog record to a FigCraft Server document ID.
4. A member clicks **Open in FigCraft Desktop**. The server checks the web session and current permissions and issues a temporary `figcraft://join` link for that document. The browser asks to launch Desktop. **Preview** opens a read-only view in the browser.
5. In a deployed stack Desktop connects directly over WSS. Members can close the catalog tab and continue editing in Desktop. To reopen a document, return to the catalog for a fresh link.
6. Share a regular Workspace HTTPS page URL with colleagues. Each recipient passes their own access check. The owner invites new members.

A personalized Online tab, device enrollment and direct publishing from Desktop are outside the first release. The [Desktop 0.21.0 investigation](tests/desktop-auth/README.md) records the constraints.

## Teams and permissions

Teams own projects. A person can join multiple teams. The Workspace administrator manages all teams and accounts. Owners can delegate team administration. Ordinary members inherit project roles unless a design has an explicit per-user role or denial. Team membership alone grants no project access.

| Role              | Actions                                                                                 | FigCraft access |
| ----------------- | --------------------------------------------------------------------------------------- | --------------- |
| Workspace admin   | Manage accounts, all teams and all designs through a separate administration interface. | `edit`          |
| Team admin        | Manage projects, designs and ordinary members in the assigned team.                     | `edit`          |
| Team owner        | Manage members, projects, roles and design moves. Edit every team design.               | `edit`          |
| Project editor    | Create, import, rename and edit designs                                                 | `edit`          |
| Project commenter | View designs and join discussions                                                       | `comment`       |
| Project viewer    | View designs                                                                            | `view`          |

## Web authentication and links

- **Sign-in.** Better Auth manages the web session. Server checks cover catalog data, search scope, previews and design actions.
- **Opening a document.** The client sends the design ID and either `desktop` or `preview`. The server derives the role, requests a dedicated expiring link from the private `figcraft-server` and returns it only to the caller. The administrative key stays on the server.
- **Trust boundary.** Anyone holding a [FigCraft link](https://github.com/storytold/figcraft/blob/v0.21.0/docs/server.md#joining) can use it until revocation or expiry. The issuance record identifies the intended recipient. It cannot establish who actually connected. Treat links as reusable. Keep tokens out of the catalog, logs and analytics. Disable caching for responses containing links.
- **Expiry and revocation.** Test reconnects after interruption. Explicitly revoke affected links on role downgrades, member removal or moves. Logout revokes links for that web session. Closing a tab preserves the session.

## Architecture

One Nitro application contains modules for projects, documents and sessions. An adapter handles CLI calls. The client and server share contracts. The server computes permissions. Workspace builds and runs independently and uses stock FigCraft Desktop with a memory-optimized build of FigCraft Server for collaboration. See [architecture](docs/architecture.md).

## Preview links

Recipients can open a live, pannable and zoomable design in a browser. Cross-device use requires an HTTPS domain. Preview and editing share a document ID.

- Default links require sign-in and design access. Show editor actions only to authorized members.
- Owners can explicitly enable a separate guest link for a client, set its lifetime and revoke it. It opens one design without registration or catalog access.
- Preview always issues temporary `view` access, even to editors. Track every grant derived from a guest pass to end active views on revocation. Use `figcraft://` to launch Desktop.

## Proposed stack

- One TypeScript repository with Bun workspaces.
- `client/` uses Vue 3, Vite, [UI SDK](https://ui-sdk.dev/) (`@ui-sdk/vue`) and UnoCSS with presetWind4. Vue Router and TanStack Vue Query were proposed for routing and data fetching.
- `server/` uses Nitro on Bun, Better Auth, Drizzle ORM, PostgreSQL and a FigCraft adapter.
- `shared/` contains types, Zod schemas, permissions and translation dictionaries.
- `deploy/` covers Docker Compose, Caddy, configuration and backups.
- `tests/` contains unit, integration and Playwright checks.

PostgreSQL stores users, teams, memberships, projects, roles, invitations and FigCraft document mappings. Revocation records track link ID, user, web session, document, issued permission, expiry and revocation state. Design contents stay in persistent FigCraft storage.

## Milestones

### 1. Prepare Workspace modules and verify FigCraft integration

- [x] Record [third-party components and terms](THIRD_PARTY_NOTICES.md).
- [x] Isolate TypeScript modules and tests. Separate access rules and link issuance from HTTP, storage and CLI calls.
- [x] Implement the CLI adapter, access rules, file handling and unit tests.
- [x] Verify document creation, issuance and revocation at all three access levels using the official 0.21.0 CLI in an isolated directory.

**Outcome** — [setup instructions](README.md), local tests and a dedicated CLI check. Live WSS and editor connections belong to stage 2.

### 2. Open one document from the web catalog

- [x] Test separate `edit` and `view` links on a private 0.21.0 server in two Desktop profiles. Reject viewer edits and disconnect the viewer on revocation while keeping the editor connected.
- [x] Connect the CLI adapter to an isolated server. Build a catalog with local sign-in, a test project, Desktop and browser preview.
- [x] Verify the `figcraft://join` system prompt and cancellation in Chrome on macOS. Open the same link via `collab.join` in a separate Desktop profile.
- [ ] Accept the prompt in a regular profile and verify the full one-click Chrome-to-Desktop handoff.
- [x] Check bidirectional sync, closing the catalog tab, reopening and edit persistence after restart.
- [x] Verify `comment`, link reuse, expiry, explicit revocation and reconnection. Local links last one hour.
- [x] Check preview links after Desktop edits. On catalog open and reload, check revisions and refresh changed thumbnails without polling.
- [x] Open a Workspace document and one page from a large test design in both clients.
- [x] Import the entire five-page test design. Compare layers, image data and font references after a Desktop export. Reopen a Desktop edit after server restart.

See the [verification report](docs/verification.md) for results and limitations.

### 3. Implement team access and link lifecycle

- [x] Add Drizzle migrations and web authentication. Bootstrap the owner with a management command. Create teams, projects and expiring invitations. Test acceptance, revocation and replay.
- [x] Add API contracts and integration tests. Enforce roles on all operations including link issuance. Test foreign project and document IDs, search and cross-team preview access.
- [x] Adapt import, blank document creation, renaming and project moves. Prevent duplicates and handle database failures following FigCraft imports. Revoke extra links generated during publication.
- [x] Issue and track temporary links. Block grants at previous permission levels immediately after changes. Retry unconfirmed revocations and show pending status to owners.
- [x] Build team previews. Scope guest passes to one document, limit lifetime and verify revocation closes active previews.
- [x] Test removal with multiple open documents, role changes, file moves and logout. Preserve unrelated sessions and access in other teams.

**Outcome** — [local checks](docs/verification.md) passed. The catalog and editors respect the permission matrix. Confirmed revocation closes affected connections and prevents reusing the old link.

### 4. Build the Vue interface

Core catalog flows, project access, theme and opening preferences are in place. Mobile checks used Chrome emulation. Personal drafts need a separate privacy model because owners currently see all team projects.

- [x] Implement sign-in, registration by invitation, team selection and accessible project lists. Handle expired invitations, missing access and empty teams.
- [x] Build the home screen with recent designs, search and team-scoped previews. Use UI SDK for menus, dialogs and search and UnoCSS for styling.
- [x] Create and import designs with project selection, progress and errors. Respect permissions for renames and moves.
- [x] Offer Desktop and browser actions and page link copying from design cards. Offer read-only preview when Desktop is unavailable or the launch is canceled.
- [x] Add **Share → Copy viewing link** with explicit audience selection. Test mobile layouts and expired or revoked links.
- [x] Move intermediate preview rendering into a Web Worker and test pan and zoom on the large test design.
- [x] Default members and guests to the [worker-based FigCraft viewer](viewer/README.md). Test tile caching on the large test design and FigCraft Web fallback on startup failure.
- [ ] Compare remaining states with the design and test multitouch on a physical phone after HTTPS setup.
- [x] Manage members, invitations and roles per project. Show owners pending revocations.
- [x] Localize Workspace in eight languages with semantic dictionary keys, browser detection and a saved device preference.

**Outcome** — an owner invites a colleague who accepts, finds the project, opens a design and works within their role.

### 5. Verify and prepare team deployment

- [ ] Verify builds, migrations and Playwright flows. Manually launch Desktop from the browser and collaborate across two devices.
- [ ] Configure Compose, a team domain and trusted HTTPS/WSS. Route web requests through Caddy to Workspace and editor connections to FigCraft WSS. Keep the database and internal ports on the container network. Disable keyless publishing and the shared FigCraft listing.
- [ ] Test from outside the LAN without VPN. Verify Desktop uses the issued link without browser cookies and that the server address alone grants no design access.
- [x] Add a [local CLI](README.md#manage-the-stack). Check consistent backups of PostgreSQL, designs and settings, isolated restore, preserved roles and invalidated old links.
- [ ] Schedule backups on the deployment host, store copies off-host and test recovery of permissions and recent changes on an isolated stack.

**Acceptance criteria** — an editor and commenter collaborate in Desktop and see the same document in browser preview. An uninvited user from another team cannot see the design or obtain a link via API. The owner revokes the commenter’s access while the editor keeps working. Confirmed changes survive restart. The workflow requires no helper, VPN or Desktop settings changes.

## After the first release

Evaluate MCP and OAuth integrations. Separately assess version history with restoration to a new document, trash and favorites.
