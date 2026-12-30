# Design viewer

`/view/<id>` and `/guest#…` use the FigCraft engine in a worker by default. Both need a view grant. If loading fails before the first frame, Workspace falls back to FigCraft Web with the same link. Revocation ends the preview. Add `?engine=web` before the URL fragment to test fallback manually. Older `?engine=worker` links still work.

Use the FigCraft editors with the appropriate permissions to edit or comment. The viewer omits frame labels, participant cursors and the comments panel.

After sign-in, the [local viewer](http://127.0.0.1:4180/viewer) opens files in the browser. File contents stay on the device. Page switches happen in memory. Select an initial page by name, e.g. `/viewer?page=Current`. Local documents do not sync.

## Build

Starting or building the client prepares the module if artifacts are missing or engine sources changed. To force a rebuild, run this from the project root.

```sh
bun run viewer:build
```

The first build requires Workspace dependencies, Python 3, rustup, Rust 1.99.1 and the wasm32-unknown-unknown target. Install the toolchain with `rustup toolchain install 1.99.1 --profile minimal --target wasm32-unknown-unknown`. Tested on Apple Silicon with Chrome. See the [main README](../README.md) for local setup.

The script downloads pinned archives into `.local/viewer`, checks SHA-256 and caches them for later builds. Cargo caches dependencies separately. The build machine needs the compiler and source code. The client build copies `client/public/viewer/` to `client/dist/viewer/`. Deploy the entire `client/dist/` directory including workers and licenses.

## Rendering

- `viewer-engine.worker.js` loads Rust/WASM. FigCraft Session receives a view grant over WebSocket or a local file inside the worker. JavaScript has no general command execution interface.
- A reduced first frame gives an overview. For detailed frames, `viewer-tiles.js` selects the nearest of six detail levels per doubling of zoom. Each 128 × 128 tile is anchored to document coordinates. Camera zoom stays continuous. Output targets at most 3072 pixels on the long edge and 6 million pixels overall.
- The worker keeps up to 96 MiB of RGBA pixels and evicts least recently used tiles. The cache belongs to one tab and clears on page or revision changes. The engine and intermediate frames use additional memory.
- Adjacent misses are merged into rectangles. FigCraft Retained renders them with margins for blur. The worker crops the margins and assembles the frame before scaling. When the margin exceeds tile width, the engine renders the full viewport.
- While the engine is busy, `paint.worker.ts` composites available images on OffscreenCanvas. MessageChannel transfers frames directly without iframe capture or PNG encoding. The worker checks the cache 24 ms after scrolling. Missing tiles trigger a render 80 ms after the gesture ends. Pointer release sends the command immediately.
- In benchmarks, `readyMs` measures time until controls respond. `renderMs` measures preparation of one image in the worker. `acknowledgedPanMs` measures time from pointer release to camera acknowledgment, including dispatch delay. Physical display latency is outside this measurement.

[Verification results and commands](../docs/verification.md)
