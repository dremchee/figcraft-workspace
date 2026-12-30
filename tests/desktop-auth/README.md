# FigCraft Desktop 0.21.0 authentication

**Finding** — the stock app can connect through an external device identity mechanism. Its publish server preference sets an address. It provides no built-in Workspace sign-in through that address. Server admission and document permissions are separate checks. The current Workspace flow uses web sign-in and temporary document links. The helper experiment below is historical.

## Tests

Two installed FigCraft Desktop processes used temporary profiles and the [official control channel](https://github.com/storytold/figcraft/blob/v0.21.0/docs/control-protocol.md). Commands ran inside the app without manual clicks. Local Docker hosted version 0.21.0 servers. Documents were synthetic.

| Check                                   | Result                                                                                                                                                                                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Address with query or fragment          | `pref.publishServer` rejected `?device=…` and `#device`. It accepted paths.                                                                                                                                                                                                |
| Two paths on the same team server       | B could see and edit A’s document. The view link exposed A’s path. Keep secrets out of paths.                                                                                                                                                                              |
| Local WebSocket headers                 | Desktop sent Host, Connection, Upgrade, Sec-WebSocket-Key and Sec-WebSocket-Version. Cookie and Authorization were absent.                                                                                                                                                 |
| Private server                          | The shared listing was unavailable. Keyless publishing failed. One document had distinct edit and view links. Viewer edits failed. Revoking view disconnected the viewer and prevented re-entry. The editor stayed connected.                                              |
| Test WSS gateway with two local helpers | A request without a device session failed. A published through the configured address. B first received HTTP 403. After admission, B saw the same ID under Online and opened it. Revoking B closed B’s connections and blocked automatic reconnects. A remained connected. |

See [preference validation](https://github.com/storytold/figcraft/blob/v0.21.0/crates/engine/src/cmd/view.rs#L258-L265), [link format](https://github.com/storytold/figcraft/blob/v0.21.0/crates/collab-net/src/invite.rs), [protocol messages](https://github.com/storytold/figcraft/blob/v0.21.0/crates/collab/src/message.rs) and [team listing](https://github.com/storytold/figcraft/blob/v0.21.0/apps/figcraft-server/src/store/team.rs). The Hello name labels the cursor. A file token proves link access. OpenHosting contains document and owner-token fields but lacks a Workspace user session.

## Reproduce the gateway test

Use macOS on Apple Silicon with an active graphical session, FigCraft 0.21.0 in /Applications, local ARM64 Docker, Python 3.11+ and OpenSSL 3 or 4. The script opens two temporary windows. Use a private machine with no other local users. The Linux ARM64 [release archive](https://github.com/storytold/figcraft/releases/tag/v0.21.0) was checked against SHA-256 `92f32026f94d6c948eb83111d92d155d9d32d796568e4d35f532b482485002bb`. Pass the extracted executable’s path to the script.

```sh
bash tests/desktop-auth/run.sh /absolute/path/to/figcraft-server
```

The script repeats preference, path disclosure, shared listing and gateway admission checks. Header inspection and private-server role checks ran separately. The temporary certificate authority applies only to test processes. System trust stays unchanged. The container and profiles are removed on exit.

## Design implications

In this experiment a helper accepted Desktop connections on loopback and added a test device token to the WSS gateway connection. Issuance was simulated in memory. The experiment omitted Better Auth integration, durable storage and real account binding. Keep the script out of deployments. The local port does not authenticate the connecting process, and loopback links cannot transfer directly to another computer.

1. For full enrollment, evaluate one-time browser confirmation, Keychain storage and active connection revocation. A direct WSS address without a helper would need a separate device identity experiment, such as a managed VPN.
2. Check project boundaries. The experimental gateway admits users to one shared server. Built-in [team mode](https://github.com/storytold/figcraft/blob/v0.21.0/docs/server.md#a-workspace-for-the-team) gives admitted users edit access when team publishing is enabled. Multiple roles need server checks for listing, opening, publishing, code resolution and link management. Check existing links and owner tokens after role changes.
3. The first release authenticates users in the web catalog and opens a specific document in Desktop with a temporary link. A recipient can forward it while valid. This approach omits a personalized Online list and direct publishing from Desktop.
