import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { promisify } from 'node:util'
import { eq } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { documents } from '../db/schema.ts'
import { failureReason, log } from '../log.ts'
import { maxThumbnailBytes, thumbnailMime } from './files.ts'
import { discardThumbnail, saveThumbnail, cardRevision } from './thumbnails.ts'

const execute = promisify(execFile)
const renderer = '/app/render-thumbnail.cjs'
const available = existsSync('/app/thumbnails/engine_bg.wasm')
const pending = new Map<string, Promise<void>>()
const checked = new Map<string, string>()
let tail = Promise.resolve()

async function run(id: string, ...args: string[]) {
  const { stdout } = await execute(process.execPath, [renderer, id, ...args], {
    encoding: 'buffer',
    timeout: 60_000,
    maxBuffer: maxThumbnailBytes,
    env: {},
  })
  return stdout
}

async function source(id: string) {
  const dir = '/state/figcraft/files/' + id + '/'
  const [snapshot, log, metadata] = await Promise.all([
    stat(dir + 'snapshot.bin'),
    stat(dir + 'log.bin'),
    readFile(dir + 'meta.json', 'utf8'),
  ])
  const seq: number = JSON.parse(metadata).seq
  if (
    !Number.isSafeInteger(seq) ||
    seq < 0 ||
    log.size < 13 ||
    // FigCraft 0.21 caps replay logs at max_file_mb and compacted snapshots at twice that.
    log.size > 320 * 1024 ** 2 ||
    snapshot.size > 640 * 1024 ** 2
  )
    throw Error('Invalid FigCraft state')
  return { seq, logSize: log.size, stamp: [seq, snapshot.mtimeMs, log.mtimeMs, log.size].join(':') }
}

async function update(id: string, force = false) {
  const before = await source(id)
  if (!force && checked.get(id) === before.stamp) return
  const [doc] = await db.select({ path: documents.thumbnailPath }).from(documents).where(eq(documents.id, id))
  if (!doc) return
  // A 13-byte FCLG header has no records. New client IDs and refused edits are not revisions.
  const revision = before.logSize === 13 ? before.seq : Math.max(before.seq, Number(await run(id)))
  if (!Number.isSafeInteger(revision)) throw Error('Invalid revision')
  const saved = cardRevision(doc.path)
  if (force || saved === null || revision > saved) {
    const png = await run(id, String(revision))
    if (png.length && thumbnailMime(png) !== 'image/png') throw Error('Invalid thumbnail')
    if ((await source(id)).stamp !== before.stamp) {
      if (force) throw Error('Document changed during rebuild')
      return
    }
    // An empty import can still carry an intentional preview supplied by the author.
    if (png.length || (revision > 0 && doc.path && !force)) {
      const path = png.length ? await saveThumbnail(id, png, revision) : null
      await db.update(documents).set({ thumbnailPath: path }).where(eq(documents.id, id))
      if (doc.path && doc.path !== path) await discardThumbnail(id, doc.path)
    }
  }
  checked.set(id, before.stamp)
}

// Administrative rebuilds run sequentially in a separate process and report failures.
export function rebuildThumbnail(id: string) {
  if (!available || !/^[a-f0-9]{16}$/.test(id)) throw Error('Cannot render thumbnail')
  return update(id, true)
}

// Only one WASM process at once. Concurrent requests for the same document share the job.
export function refreshThumbnail(id: string) {
  if (!available || !/^[a-f0-9]{16}$/.test(id)) return Promise.resolve()
  const current = pending.get(id)
  if (current) return current
  const task = tail
    .then(() => update(id))
    .catch(error => {
      log.warn('thumbnail.refresh_failed', { reason: failureReason(error) })
    })
    .finally(() => pending.delete(id))
  pending.set(id, task)
  tail = task
  return task
}
