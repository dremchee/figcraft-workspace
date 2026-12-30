// Only the image data and viewport go to the worker. No credentials or editor API.
import type { Camera, RenderMessage, View } from './types.ts'
type Layer = { bitmap: ImageBitmap; view: View }
let canvas: OffscreenCanvas
let context: OffscreenCanvasRenderingContext2D
let overview: Layer | undefined
let detail: Layer | undefined
let camera: Camera | undefined
let latest = -1
let density = 1

function drawLayer({ bitmap, view }: Layer, target: Camera) {
  const scale = target.zoom * density
  const w = (view.vw / view.zoom) * scale
  const h = (view.vh / view.zoom) * scale
  const x = (canvas.width - w) / 2 + (view.cx - target.cx) * scale
  const y = (canvas.height - h) / 2 + (view.cy - target.cy) * scale
  context.drawImage(bitmap, x, y, w, h)
}
function paint() {
  if (!overview || !camera) return
  context.fillStyle = '#141414'
  context.fillRect(0, 0, canvas.width, canvas.height)
  drawLayer(overview, camera)
  if (detail) drawLayer(detail, camera)
}
async function decode(data: string) {
  const bytes = atob(data)
  const png = new Uint8Array(bytes.length)
  for (let i = 0; i < png.length; i++) png[i] = bytes.charCodeAt(i)
  return createImageBitmap(new Blob([png], { type: 'image/png' }))
}
async function receive({ data }: MessageEvent<RenderMessage>) {
  if (data.type === 'init') {
    data.images.onmessage = handleMessage
    canvas = data.canvas
    context = canvas.getContext('2d', { alpha: false })!
    if (!context) throw Error()
  } else if (data.type === 'move') {
    camera = data.camera
    density = data.density
    if (canvas.width !== data.width || canvas.height !== data.height) {
      canvas.width = data.width
      canvas.height = data.height
    }
    // The parent already coalesces input into one move per animation frame.
    paint()
  } else {
    const bitmap = data.type === 'frame' ? data.frame : await decode(data.data)
    if (data.id < latest) {
      bitmap.close()
      return
    }
    latest = data.id
    const layer = { bitmap, view: data.type === 'frame' && data.bounds ? data.bounds : data.view }
    if (!overview || (data.type === 'frame' ? data.overview : data.id === 0)) {
      detail?.bitmap.close()
      detail = undefined
      overview?.bitmap.close()
      overview = layer
    } else {
      detail?.bitmap.close()
      detail = layer
    }
    if (camera) paint()
    postMessage({ type: 'decoded', id: data.id, view: data.view, overview: data.type === 'frame' && data.overview })
  }
}
function handleMessage(event: MessageEvent<RenderMessage>) {
  receive(event).catch(() => postMessage({ type: 'failed' }))
}
self.onmessage = handleMessage
