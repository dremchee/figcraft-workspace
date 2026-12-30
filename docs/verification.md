# Web and Desktop verification

These checks used FigCraft Server, Web and Desktop 0.21.0, Google Chrome and Docker on a local Apple Silicon Mac. See the [README](../README.md) for setup.

## Desktop editing and browser preview

An editor created a design in the catalog. The Desktop action returned a link containing the document ID. A separate check in a regular Chrome window on macOS showed the system prompt to open FigCraft. Pressing Escape left the catalog available.

For reproducible testing, `bun run test:workspace` passes the same UI link to `collab.join` in a separate real FigCraft Desktop process. It creates a temporary profile, opens the document in the read-only browser preview and checks that Desktop changes reach that preview. Accepting the system prompt in the user’s primary profile remains untested. Normal launches use the `figcraft://` handler.

### Historical checks with the former Web editor

- A shape added in Web appeared on the Mac. A second shape was added on the Mac after the tab closed. Both appeared after reopening Web, were visible in preview and survived a server restart.
- A commenter could add a comment. Drawing a shape failed. A viewer received `view` and a create request returned 403. An editor opening a preview also received `view`.
- Signing out disconnected the active Desktop client. Closing a tab preserved its connection.
- Copies of the 19-page Workspace design and one page from a large test design opened simultaneously in Web and Desktop without edits to either document.

## Connection lifetime

One temporary link opened twice in Desktop before expiry. The existing connection remained active after expiry. Following a server restart, the expired link failed to reconnect. With a valid link Desktop reconnected and displayed both shapes.

Member links last one hour and web sessions last 12 hours. If a connection drops after link expiry, reopen the design from the catalog. Logout explicitly revokes links. Since stage 3, PostgreSQL stores the revocation queue. The API checks for expired guest passes and web sessions every 15 seconds.

## Import and preview

The complete five-page archive (37,915,129 bytes) passed the 50 MiB upload check. FigCraft expanded its repeated component geometry into a 296,579,118-byte collaboration snapshot. The upstream server refused the message at 256 MiB. Increasing only the limit to 512 MiB previously exhausted the roughly 7.8 GiB Docker allocation.

With [compact node kinds](../scripts/compact-kind.patch) and the 320 MiB limit, the same archive imported in 23.5 seconds on the local arm64 test host. The server and API containers together reached about 2.9 GiB in one-second samples during import. Individual cgroup memory peaks across import, thumbnail rendering and opening were 2.15 GiB for FigCraft and 1.84 GiB for the API, measured at different times. Neither container recorded an OOM kill. These are measurements from one run, not capacity guarantees.

- The import revoked both initial links. Repeating the upload returned HTTP 409. The worker preview opened all five pages.
- A stock Desktop 0.21.0 profile exported the live document before edits. All 51,987 layer IDs and names matched, as did the page structure, 243 styles, variables, six font records and per-page font references. All 342 image files matched byte for byte. The check compares font metadata and does not guarantee local font availability on every machine.
- A new test layer persisted after restarting the isolated FigCraft service and joining with a fresh Desktop profile. The catalog regenerated its card at revision 2. The original archive’s SHA-256 stayed unchanged. Earlier local versions are outside the live document.
- Run `bun run test:large` to exercise the large-snapshot path with generated repeated vectors. Set `TEST_ARCHIVE` to a trusted local file with a visible cover to repeat the upload and browser checks with that design. The export comparison and restart were separate checks.

Live preview loads document state from the server. Import extracts `thumbnail.png` when present. Opening the catalog triggers thumbnail checks. After building, run the following command to test live edits through the local CLI.

```sh
FIGCRAFT_CLI=/Applications/FigCraft.app/Contents/MacOS/figcraft-cli bash scripts/test-stack.sh api
```

An isolated headless session modifies the document, compares PNGs during the session and after closing it, checks duplicate requests and verifies that the last thumbnail survives temporary snapshot unavailability. `bun run test:teams` also checks reload and browser Back navigation.

After building, `bash scripts/test-stack.sh api` verifies import, PostgreSQL path storage, serving thumbnails from disk, access revocation and migration reruns in an isolated stack without a browser.

After the unstorage migration, all six existing thumbnails were read through the authenticated API. Response and disk file SHA-256 checksums matched the pre-migration checksums. Unit tests cover legacy PNG, JPEG and WebP files, concurrent writes, file permissions and in-memory storage.

## Team access

An isolated stack with PostgreSQL 18, Better Auth and real FigCraft Server covered two projects in one team and a project in another. See the [README](../README.md) for commands.

- Registration by invitation succeeded. Expired, revoked, mismatched and replayed invitations failed.
- Foreign projects and thumbnails stayed hidden. Requests using foreign project and document IDs, role tampering and cross-team moves failed.
- Checks covered role changes, removal with two open files, preserving access in another team and signing out of just one of two sessions.
- To simulate a crash, PostgreSQL retained a revocation record for a link already deleted by FigCraft. Retrying emptied the queue and preserved other members’ active links.
- The official CLI accepted an archive with a minimal page description. Mock CLI tests covered publication rollback on invalid initial links and revocation of an identified link with a malformed token.
- Creation, import, re-upload under another name and concurrent imports left one copy of the document in the project.
- In Chrome, an owner created a project and invitation. A new member registered, received viewer access and then editor access. Revoking a guest link closed the connection and blocked re-entry.
- In Desktop testing, the owner and commenter opened the same document. Demotion disconnected the commenter and preserved the owner’s connection. Owner logout disconnected Desktop.

## Localization

The Chrome team test cycles through eight languages on the sign-in page, checks the HTML language and submit label, reloads with a saved preference and returns to browser defaults while a sign-in error is visible. Unit tests compare every key and placeholder with English and exercise language negotiation, plural forms and literal interpolation.

## Preview performance

A two-second requestAnimationFrame measurement used 35 Ctrl+wheel events on the single-page test document in Chrome at 1250 × 800 and a device scale factor of 2. The browser invoked the callback 13 times initially and 200 times after moving gestures to CSS transforms with the same deltas. This measures browser responsiveness on this setup. Full document renders were counted separately where available. A continuous zoom scenario showed a pause of up to 910 ms during refinement. `view.get` verified final zoom and coordinates.

### Stage 4 repeated gestures

After isolating the embed and adding OffscreenCanvas, the same page was tested in a local 1250 × 800 Chrome window. Four bursts of 20 Ctrl+wheel events were separated by 480 ms pauses. The test then dragged the canvas 135 pixels right and 35 up and verified final zoom and position with `view.get`.

| Measurement                                                           | Burst 1 | Burst 2 | Burst 3 | Burst 4 |
| --------------------------------------------------------------------- | ------: | ------: | ------: | ------: |
| Maximum main-window requestAnimationFrame interval before changes, ms |     290 |    1050 |     410 |     160 |
| After changes, ms                                                     |      31 |      11 |      11 |      11 |
| Worker draws including detail refreshes                               |      20 |      20 |      22 |      21 |

Initial 2× emulation produced a 625 × 367 FigCraft viewport. After isolation, repeating those settings yielded a maximum interval of 40 ms. The final run also applied 2× scaling to the Chrome process to obtain a 1250 × 734 viewport. These measurements describe UI responsiveness in these runs only. Detailed frame times and performance on other devices can differ. The worker used five distinct images throughout the final scenario. Starting input before the first snapshot was ready also produced the expected zoom and coordinates.

Use the commands below with a local document ID. The benchmark opens a separate owner session, updates the document’s last-opened time and signs out of that session.

### Catalog and access

- History was isolated between accounts. Expired guest links failed. Revocation closed an open guest iframe and blocked re-entry.
- Touch-enabled Chrome at 390 × 844 covered menus, invalid and successful imports, list layout, team search, theme, rename and move. Guest preview covered pointer drag, zoom and fit. Physical phone testing is pending.
- Repeated checks covered sign-in, invitation, role change, bidirectional sync with a separate Desktop profile and disconnection at logout.

### Worker engine prototype

Chrome ran the same scenario with a 1250 × 800 window, 1250 × 734 canvas, 2× density and four bursts of 20 wheel events. Final zoom increased 4.48× with a pan of 135 and −35 pixels. The comparison used Workspace with FigCraft Web and an intermediate frame worker, the prototype on the same server document and the prototype on the full original file from disk. All showed the same page.

| Single-run metric                                                | Web preview | Worker engine | Full file in worker |
| ---------------------------------------------------------------- | ----------: | ------------: | ------------------: |
| Navigation to controls ready                                     |     6906 ms |       3376 ms |             4427 ms |
| Maximum window requestAnimationFrame interval across four bursts |       40 ms |         11 ms |               11 ms |
| Pointer release to camera acknowledgment                         |      251 ms |         33 ms |               33 ms |
| First detailed frame preparation in worker Rust/WASM and JS      |           — |       2505 ms |             2514 ms |
| Detailed frame after final zoom change                           |           — |        146 ms |              148 ms |
| Detailed frame after pan                                         |           — |         33 ms |               33 ms |

Readiness means gesture controls were available. The prototype started with a reduced frame. The full 2500 × 1468 frame was ready in the background 5.36 s after worker startup for the server copy and 6.72 s for the full file. Pan redrew 571,360 of 3,670,000 pixels. Before Retained rendering, an experimental build took 154 ms to redraw the full viewport for that step. Before tiles, zoom also required a full viewport redraw. Camera acknowledgment includes dispatch delay. Web waited 90 ms after mouse release while the prototype sent immediately. requestAnimationFrame intervals do not represent full-render FPS. Results vary by device.

The server session received view access. Checks confirmed no prototype iframe, worker shutdown on exit and correct final coordinates and zoom. The full test design opened locally with 51,987 nodes across five pages. Page switching and return worked. There were no file upload requests and the original SHA-256 stayed unchanged. Only the single-page copy was published. This prototype run did not cover live collaborative edits, mobile devices or other browsers.

### Tile cache retest

The previous scenario added a 1.284× wheel zoom, a return to the previous zoom and a further 0.5% increase. These measurements come from one Chrome run after rebuilding the prototype.

| Metric                                    | Server copy | Local file |
| ----------------------------------------- | ----------: | ---------: |
| Controls ready                            |     3383 ms |    4485 ms |
| First detailed frame                      |     2521 ms |    2514 ms |
| Final new zoom level in four bursts       |      178 ms |     182 ms |
| Composition after pan                     |       29 ms |      28 ms |
| Composition on returning to previous zoom |        2 ms |       3 ms |
| Last event to return acknowledgment       |       29 ms |      29 ms |
| Composition after small zoom increase     |        2 ms |       1 ms |

Pan reused 216 of 240 tiles. One call rendered the remaining 24. Returning to the previous zoom and the small increase reused all 240 tiles without FigCraft render calls. A new detail level needed 4,293,696 pixels including margins compared with 3,670,000, making that transition slower. Both variants recorded a maximum requestAnimationFrame interval of 11 ms across four bursts.

On the full test design, diagonal pan composition was compared with a single render of the same bounds. At each of 16.06%, 27% and 51% zoom, 217,504 pixels near tile edges were checked. The maximum difference was one unit per channel out of 255. Those areas used a four-pixel margin. Strong blur effects were outside this comparison.

### Default viewer

In Chrome with the single-page server copy, controls became available in 3453 ms with the default URL and 6474 ms with `?engine=web`. Each figure represents one local run. The isolated stack verified iframe-free default preview, guest revocation, pan and zoom on the mobile layout. Blocking the worker script triggered the fallback embed with one link issuance per navigation.

After [building the module](../viewer/README.md), run from the project root. Set `DOCUMENT_ID`, `FILE_PATH` and `PAGE_NAME` to a local document ID, archive path and exact page name in the archive.

```sh
TEST_DOCUMENT="$DOCUMENT_ID" bun tests/integration/preview.mjs
VIEWER=web TEST_DOCUMENT="$DOCUMENT_ID" bun tests/integration/preview.mjs
VIEWER_FILE="$FILE_PATH" VIEWER_PAGE="$PAGE_NAME" bun tests/integration/preview.mjs
```
