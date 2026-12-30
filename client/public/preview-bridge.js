// Runs only on the dedicated viewer origin. Never forward a link or peer list.
const parentOrigin = 'http://127.0.0.1:' + location.port
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
// Capture the next painted canvas frame locally. A static canvas may never
// produce one. The engine screenshot below also handles that case.
async function captureFrame(canvas) {
  if (!canvas?.captureStream || !window.MediaStreamTrackProcessor) return
  let track, reader
  try {
    track = canvas.captureStream(0).getVideoTracks()[0]
    reader = new MediaStreamTrackProcessor({ track }).readable.getReader()
    track.requestFrame()
    const result = await Promise.race([reader.read(), delay(450)])
    if (!result?.value) return
    // VideoFrame cannot be transferred between the two origin clusters.
    // Send an ImageBitmap over the private channel to the paint worker.
    try {
      return await createImageBitmap(result.value)
    } finally {
      result.value.close()
    }
  } catch {
    return undefined
  } finally {
    reader?.cancel().catch(() => {})
    track?.stop()
  }
}

async function attach(event) {
  if (event.source !== parent || event.origin !== parentOrigin || event.data !== 'workspace-preview' || !event.ports[0])
    return
  removeEventListener('message', attach)
  const [port, images] = event.ports
  while (!window.figcraft) await delay(80)
  const fc = window.figcraft
  const view = async () => {
    const { cx, cy, zoom, vw, vh } = await fc.execute('view.get', {})
    return { cx, cy, zoom, vw, vh }
  }
  let connected = false
  let painting = false
  let latest
  async function render() {
    if (!connected || painting || !latest) return
    let pending
    painting = true
    try {
      while (latest) {
        const { id, camera } = latest
        latest = null
        pending = camera && captureFrame(document.getElementById('figcraft_canvas'))
        if (camera) await fc.execute('view.set', camera)
        // The embed animates its initial zoom-to-fit after joining.
        if (id === 0) await delay(240)
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const cameraNow = await view()
        if (latest) {
          pending?.then(frame => frame?.close())
          continue
        }
        // Resume the interactive embed as soon as the new camera has been applied.
        port.postMessage({ type: 'display', id, view: cameraNow })
        if (camera) {
          const frame = await pending
          if (frame) {
            try {
              if (!latest) images.postMessage({ type: 'frame', id, frame, view: cameraNow }, [frame])
              continue
            } catch {
              // Fall through to a PNG when bitmap transfer is unavailable.
            } finally {
              frame.close()
            }
          }
        }
        if (latest) continue
        const image = await fc.screenshot({})
        if (!image?.data) throw Error()
        if (latest && id !== 0) continue
        images.postMessage({ type: 'image', id, data: image.data, view: cameraNow })
      }
    } catch {
      pending?.then(frame => frame?.close())
      port.postMessage({ type: 'native' })
    } finally {
      painting = false
    }
  }
  port.onmessage = ({ data }) => {
    if (!data || !Number.isSafeInteger(data.id)) return
    const { cx, cy, zoom } = data.camera || {}
    if (data.camera && (![cx, cy, zoom].every(Number.isFinite) || zoom <= 0 || zoom > 256)) return
    latest = { id: data.id, camera: data.camera ? { cx, cy, zoom } : null }
    void render()
  }
  async function check() {
    try {
      const { status, access } = await fc.execute('collab.peers', {})
      if (status === 'failed' || (connected && status === 'off')) throw Error()
      if (!connected && status === 'live') {
        if (access !== 'view') throw Error()
        connected = true
        port.postMessage({ type: 'ready' })
        if (images) {
          latest = { id: 0 }
          void render()
        }
      }
      setTimeout(check, connected ? 3500 : 160)
    } catch {
      port.postMessage({ type: 'closed' })
    }
  }
  void check()
}
addEventListener('message', attach)
