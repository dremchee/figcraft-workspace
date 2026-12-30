import { en } from '@workspace/shared/i18n'
import { designName } from '@workspace/shared'

const MiB = 1024 ** 2
export const maxUploadBytes = 50 * MiB
export const maxThumbnailBytes = 2 * MiB
const signatures = {
  zip: Buffer.from('504b0304', 'hex'),
  png: Buffer.from('89504e470d0a1a0a', 'hex'),
  jpeg: Buffer.from('ffd8ff', 'hex'),
  riff: Buffer.from('RIFF'),
  webp: Buffer.from('WEBP'),
}

function matches(bytes: Uint8Array, signature: Buffer, offset = 0) {
  return (
    bytes.length >= offset + signature.length && signature.equals(bytes.subarray(offset, offset + signature.length))
  )
}

export class InvalidArchive extends Error {}

export function checkMultipartLength(length: string | null) {
  if (length === null) return
  if (!/^[0-9]+$/.test(length)) throw new InvalidArchive()
  if (Number(length) > maxUploadBytes + MiB) throw new RangeError()
}

export function checkUploadSize(size: number) {
  if (size < 1 || size > maxUploadBytes) throw new RangeError()
}

// Signature check only. FigCraft reads the archive and validates its contents.
export function checkUpload(data: Uint8Array) {
  checkUploadSize(data.byteLength)
  if (!matches(data, signatures.zip)) throw new InvalidArchive()
}

export function importName(filename: string) {
  const stem = filename.replace(/\.figcraft$/i, '')
  return designName.parse(stem.trim() || en['defaults.design'])
}

export function thumbnailMime(data: Uint8Array) {
  if (data.byteLength > maxThumbnailBytes) throw new RangeError()
  if (matches(data, signatures.png)) return 'image/png'
  if (matches(data, signatures.jpeg)) return 'image/jpeg'
  if (matches(data, signatures.riff) && matches(data, signatures.webp, 8)) return 'image/webp'
  return null
}
