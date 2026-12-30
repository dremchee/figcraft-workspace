# Third-party notices

## Document viewer and thumbnails

`viewer/` builds against [FigCraft 0.21.0](https://github.com/storytold/figcraft/tree/v0.21.0) and [craft-fonts](https://github.com/storytold/craft-fonts/tree/24784f1552471dad877558495d2f3acfc50430c5). The local copy of figcraft-collab-net adapts timer access and the page protocol check for WorkerGlobalScope. The build copies the original FigCraft licenses, NOTICE and font information to `client/public/viewer/` for the browser and `.local/release/thumbnails/` for the thumbnail service. The server module reads snapshots and edit logs using `figcraft-server/src/disk.rs`. Rust dependencies are pinned in `viewer/Cargo.lock`.

## Interface font

The client ships Inter from `@fontsource-variable/inter`. Copyright 2020 The Inter Project Authors. [SIL Open Font License 1.1](client/public/Inter-LICENSE.txt).
