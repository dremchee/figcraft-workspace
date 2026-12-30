// Fixed world grid per resolution. Keep RGBA pixels in this viewer only.
const size = 128
const tileBytes = size * size * 4
const capacity = (96 * 1024 * 1024) / tileBytes

// Join adjacent misses so FigCraft can traverse the scene once for a cold view.
// The Rust bridge accepts at most 4096px per axis and 8 Mi pixels per draw.
function* batches(missing, margin) {
  const max = Math.floor((4096 - 2 * margin) / size)
  const padded = n => n * size + 2 * margin
  for (const [key, { x, y }] of missing) {
    missing.delete(key)
    let cols = 1
    while (cols < max && missing.delete(`${x + cols},${y}`)) cols++
    let rows = 1
    extend: while (rows < max && padded(cols) * padded(rows + 1) <= 8388608) {
      for (let i = 0; i < cols; i++) if (!missing.has(`${x + i},${y + rows}`)) break extend
      for (let i = 0; i < cols; i++) missing.delete(`${x + i},${y + rows}`)
      rows++
    }
    yield { x, y, cols, rows, width: padded(cols), height: padded(rows) }
  }
}

export class TileCache {
  tiles = new Map()
  base = 0

  clear() {
    this.tiles.clear()
    this.base = 0
  }

  draw(viewer, view, density, cachedOnly = false) {
    if (cachedOnly && !this.tiles.size) return null
    const target = view.zoom * density
    this.base ||= target
    // Six levels per doubling. Camera motion stays continuous in paint.worker.
    const level = Math.round(6 * Math.log2(target / this.base))
    const scale = this.base * 2 ** (level / 6)
    const margin = Math.max(4, viewer.tile_margin(scale))
    // Very large glass effects need more context than a tile. Use Retained directly.
    if (margin > size) return null
    const width = Math.ceil((view.vw * scale) / view.zoom) + 2
    const height = Math.ceil((view.vh * scale) / view.zoom) + 2
    const left = Math.floor(view.cx * scale - width / 2)
    const top = Math.floor(view.cy * scale - height / 2)
    if (![left, top].every(Number.isSafeInteger) || width > 4096 || height > 4096) return null

    // Assemble at native resolution. Only the presentation worker resamples,
    // once across the whole layer, so neighbours share a single pixel boundary.
    const found = []
    const missing = new Map()
    let updated = 0,
      draws = 0
    for (let y = Math.floor(top / size); y * size < top + height; y++) {
      for (let x = Math.floor(left / size); x * size < left + width; x++) {
        const key = `${level}:${x},${y}`
        if (!this.tiles.has(key)) {
          if (cachedOnly) return null
          missing.set(`${x},${y}`, { x, y })
          continue
        }
        found.push({ key, x, y })
      }
    }
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    for (const { key, x, y } of found) {
      const tile = this.tiles.get(key)
      this.tiles.delete(key)
      this.tiles.set(key, tile)
      ctx.putImageData(tile, x * size - left, y * size - top)
    }
    const misses = missing.size
    for (const batch of batches(missing, margin)) {
      const { x, y, cols, rows, width: w, height: h } = batch
      // Retained floors the origin. Aim inside its first pixel to avoid
      // rounding into the preceding pixel at negative or fractional scales.
      const cx = (x * size - margin + w / 2 + 0.5) / scale
      const cy = (y * size - margin + h / 2 + 0.5) / scale
      const rgba = viewer.draw(cx, cy, scale, w, h)
      updated += viewer.updated_pixels
      draws++
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const tile = new ImageData(size, size)
          let offset = ((margin + j * size) * w + margin + i * size) * 4
          for (let line = 0; line < size; line++, offset += w * 4) {
            tile.data.set(rgba.subarray(offset, offset + size * 4), line * size * 4)
          }
          if (this.tiles.size === capacity) this.tiles.delete(this.tiles.keys().next().value)
          this.tiles.set(`${level}:${x + i},${y + j}`, tile)
          ctx.putImageData(tile, (x + i) * size - left, (y + j) * size - top)
        }
      }
    }
    return {
      frame: canvas.transferToImageBitmap(),
      bounds: { cx: (left + width / 2) / scale, cy: (top + height / 2) / scale, zoom: scale, vw: width, vh: height },
      stats: { level, hits: found.length, misses, draws, updated, margin, bytes: this.tiles.size * tileBytes },
    }
  }
}
