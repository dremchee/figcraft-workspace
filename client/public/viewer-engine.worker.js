// Read-only engine for team and guest previews. The presentation worker keeps animating while
// Rust synchronously rasterizes the next viewport in this worker.
import init, { Viewer } from './viewer/engine.js'
import { TileCache } from './viewer-tiles.js'

const cache = new TileCache()
let viewer, control, images, scene, camera, next, queued
let revision = -1
let viewport
let id = 0
let pollTimer
const start = performance.now()

async function load() {
  const response = await fetch('/viewer/engine.wasm.bin')
  if (!response.ok || !response.body) throw Error()
  const body = response.body.pipeThrough(new DecompressionStream('gzip'))
  await init({ module_or_path: new Response(body, { headers: { 'Content-Type': 'application/wasm' } }) })
}

function stop(type) {
  cache.clear()
  clearInterval(pollTimer)
  clearTimeout(queued)
  control.postMessage({ type })
  self.close()
}

function direct(view, density, w, h) {
  const rgba = viewer.draw(view.cx, view.cy, view.zoom * density, w, h)
  const pixels = new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), w, h)
  if (!scene || scene.width !== w || scene.height !== h) scene = new OffscreenCanvas(w, h)
  scene.getContext('2d').putImageData(pixels, 0, 0)
  return { frame: scene.transferToImageBitmap(), stats: { draws: 1, updated: viewer.updated_pixels } }
}

function draw(overview = false, probe) {
  const { vw, vh, ratio } = probe?.viewport ?? viewport
  const view = { ...(probe?.camera ?? camera), vw, vh }
  const density = Math.min(overview ? 0.4 : ratio, 3072 / Math.max(vw, vh), Math.sqrt(6000000 / (vw * vh)))
  const w = Math.max(2, Math.floor(vw * density))
  const h = Math.max(2, Math.floor(vh * density))
  const began = performance.now()
  const tiled = overview ? null : cache.draw(viewer, view, density, !!probe)
  if (probe) {
    if (!tiled) return
    id = probe.id
    camera = probe.camera
    viewport = probe.viewport
  }
  const { frame, bounds, stats } = tiled ?? direct(view, density, w, h)
  images.postMessage({ type: 'frame', id, frame, view, bounds, overview }, [frame])
  const end = performance.now()
  performance.clearMeasures('raster')
  performance.measure('raster', {
    start: began,
    end,
    detail: { id, overview, w, h, view, ...stats, elapsed: end - start },
  })
}

function schedule() {
  if (queued) return
  queued = setTimeout(() => {
    queued = undefined
    if (next) {
      id = next.id
      viewport = next.viewport
      if (Number.isInteger(next.page)) {
        try {
          viewer.select_page(next.page)
          cache.clear()
          fit()
        } catch {
          return stop('failed')
        }
      } else camera = next.camera || camera
      next = undefined
    }
    try {
      draw()
    } catch {
      stop('failed')
    }
  }, 0)
}

function fit() {
  const { cx, cy, zoom, ...info } = JSON.parse(viewer.fit(viewport.vw, viewport.vh))
  camera = { cx, cy, zoom }
  control.postMessage({ type: 'document', info })
  draw(true)
}

function poll() {
  let current
  try {
    current = viewer.poll()
  } catch {
    return stop('closed')
  }
  if (current < 0 || current === revision) return
  const first = revision < 0
  revision = current
  cache.clear()
  try {
    if (first) {
      fit()
    }
    schedule()
  } catch {
    stop('failed')
  }
}

self.onmessage = async ({ data, ports }) => {
  ;[control, images] = ports
  viewport = data.viewport
  control.onmessage = ({ data }) => {
    if (data.cachedOnly) {
      if (camera && !queued && data.id > id) {
        try {
          draw(false, data)
        } catch {
          stop('failed')
        }
      }
      return
    }
    if (data.id === id) return
    next = data
    if (camera) schedule()
  }
  try {
    await load()
    viewer = data.file
      ? Viewer.archive(new Uint8Array(await data.file.arrayBuffer()), data.page || '')
      : new Viewer(data.link)
    if (!data.file) pollTimer = setInterval(poll, 80)
    poll()
  } catch {
    stop('failed')
  }
}
