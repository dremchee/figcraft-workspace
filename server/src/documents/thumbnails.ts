import { createStorage, type Driver } from 'unstorage'
import { thumbnailDisk } from './thumbnail-storage.ts'
import { unzipSync } from 'fflate'
import { maxThumbnailBytes, thumbnailMime } from './files.ts'

const formats = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const
const prefix = 'thumbnails/'

export function archiveThumbnail(archive: Uint8Array) {
  try {
    const png = unzipSync(archive, {
      filter: f => f.name === 'thumbnail.png' && f.originalSize <= 512 * 1024,
    })['thumbnail.png']
    if (png && thumbnailMime(png) === 'image/png') return png
  } catch {
    /* Optional metadata. FigCraft validates the document. */
  }
  return null
}

// A marker distinguishes catalog crops from older page thumbnails at the same revision.
// Unversioned files come from an archive or a migrated database record.
export function cardRevision(path: string | null) {
  const match = path?.match(/\.card\.(0|[1-9]\d*)\.png$/)
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null
}

function validPath(id: string, path: string) {
  if (!/^[a-f0-9]{16}$/.test(id)) return false
  const base = prefix + id + '.'
  if (!path.startsWith(base)) return false
  const suffix = path.slice(base.length)
  if (/^(?:png|webp|jpg|[1-9]\d*\.png)$/.test(suffix)) return true
  const revision = cardRevision(path)
  return revision !== null && suffix === 'card.' + revision + '.png'
}

export function createThumbnails(driver?: Driver) {
  const storage = createStorage({ driver })

  async function saveThumbnail(id: string, bytes: Uint8Array, revision?: number) {
    const mime = thumbnailMime(bytes)
    if (!mime) throw Error('Invalid thumbnail')
    if (!/^[a-f0-9]{16}$/.test(id)) throw Error('Invalid thumbnail ID')
    if (revision !== undefined && (mime !== 'image/png' || !Number.isSafeInteger(revision) || revision < 0)) {
      throw Error('Invalid thumbnail revision')
    }
    const suffix = revision === undefined ? formats[mime] : 'card.' + revision + '.png'
    const key = id + '.' + suffix
    await storage.setItemRaw(key, bytes)
    return prefix + key
  }

  async function migrateThumbnail(id: string, value: string) {
    const header = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(value)
    if (!header || value.length > Math.ceil(maxThumbnailBytes / 3) * 4 + header[0].length) {
      throw Error('Invalid legacy thumbnail')
    }
    const encoded = value.slice(header[0].length)
    const bytes = Buffer.from(encoded, 'base64')
    if (bytes.toString('base64') !== encoded || thumbnailMime(bytes) !== header[1]) {
      throw Error('Invalid legacy thumbnail data')
    }
    return saveThumbnail(id, bytes)
  }

  async function loadThumbnail(id: string, path: string) {
    if (!validPath(id, path)) return null
    const raw = await storage.getItemRaw<unknown>(path.slice(prefix.length))
    if (raw === null || raw === undefined) return null
    if (raw instanceof Error) throw raw
    if (!(raw instanceof Uint8Array)) throw Error('Unexpected thumbnail storage format')
    const mime = thumbnailMime(raw)
    if (!mime || !path.endsWith('.' + formats[mime])) return null
    // Keep the exact byte range when a driver returns a view into a larger buffer.
    const bytes =
      raw.buffer instanceof ArrayBuffer ? Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength) : Buffer.from(raw)
    return { bytes, mime }
  }

  function discardThumbnail(id: string, path: string) {
    if (!validPath(id, path)) throw Error('Invalid thumbnail path')
    return storage.removeItem(path.slice(prefix.length))
  }

  return { saveThumbnail, migrateThumbnail, loadThumbnail, discardThumbnail }
}

export const { saveThumbnail, migrateThumbnail, loadThumbnail, discardThumbnail } = createThumbnails(
  thumbnailDisk('/state/thumbnails'),
)
