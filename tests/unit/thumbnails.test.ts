import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, onTestFinished } from 'bun:test'
import { zipSync } from 'fflate'
import { thumbnailDisk } from '../../server/src/documents/thumbnail-storage.ts'
import { archiveThumbnail, cardRevision, createThumbnails } from '../../server/src/documents/thumbnails.ts'

const id = '0123456789abcdef'
const png = Buffer.from('89504e470d0a1a0a00', 'hex')
const legacy = 'data:image/png;base64,' + png.toString('base64')

test('archive thumbnails are optional and limited to 512 KiB', () => {
  const extract = (bytes: Uint8Array) => archiveThumbnail(zipSync({ 'thumbnail.png': bytes }))
  assert.deepEqual(Buffer.from(extract(png)!), png)
  assert.equal(extract(Buffer.from('not a PNG')), null)
  assert.equal(extract(Buffer.concat([png, Buffer.alloc(512 * 1024)])), null)
  assert.equal(archiveThumbnail(zipSync({ 'other.png': png })), null)
})

test('thumbnail migration is repeatable and confines access to the matching document', async () => {
  const root = await mkdtemp(join(tmpdir(), 'workspace-previews-'))
  onTestFinished(() => rm(root, { force: true, recursive: true }))
  const { migrateThumbnail, loadThumbnail, saveThumbnail, discardThumbnail } = createThumbnails(
    thumbnailDisk(join(root, 'thumbnails')),
  )
  const path = await migrateThumbnail(id, legacy)
  assert.equal(path, 'thumbnails/' + id + '.png')
  assert.equal(await migrateThumbnail(id, legacy), path)
  assert.deepEqual(await readdir(join(root, 'thumbnails')), [id + '.png'])
  assert.deepEqual(await loadThumbnail(id, path), { mime: 'image/png', bytes: png })
  assert.equal(await loadThumbnail(id, '../' + path), null)
  assert.equal(await loadThumbnail('fedcba9876543210', path), null)
  await assert.rejects(saveThumbnail('../index', png))
  await assert.rejects(migrateThumbnail(id, legacy + '!'))
  await assert.rejects(migrateThumbnail(id, legacy.replace('png', 'jpeg')))
  assert.throws(() => discardThumbnail(id, '../index'))
  await discardThumbnail(id, path)
  assert.equal(await loadThumbnail(id, path), null)
})

test('revisioned PNGs are scoped to one document and coexist with legacy images', async () => {
  const root = await mkdtemp(join(tmpdir(), 'workspace-previews-'))
  onTestFinished(() => rm(root, { force: true, recursive: true }))
  const { saveThumbnail, loadThumbnail, discardThumbnail } = createThumbnails(thumbnailDisk(join(root, 'thumbnails')))
  const initial = await saveThumbnail(id, png)
  const zero = await saveThumbnail(id, png, 0)
  assert.equal(cardRevision(zero), 0)
  assert.equal(cardRevision('thumbnails/' + id + '.21.png'), null)
  assert.deepEqual((await loadThumbnail(id, zero))?.bytes, png)
  assert.throws(() => discardThumbnail(id, zero.replace('.0.', '.00.')))
  await discardThumbnail(id, zero)
  const next = await saveThumbnail(id, png, 21)
  assert.equal(cardRevision(initial), null)
  assert.equal(cardRevision(next), 21)
  assert.deepEqual((await loadThumbnail(id, next))?.bytes, png)
  assert.equal(await loadThumbnail('fedcba9876543210', next), null)
  await assert.rejects(saveThumbnail(id, png, -1))
  await discardThumbnail(id, initial)
  assert.deepEqual(await readdir(join(root, 'thumbnails')), [id + '.card.21.png'])
})

test('the in-memory driver uses the same keys, validation and raw binary format', async () => {
  const store = createThumbnails()
  const wrapped = Buffer.concat([Buffer.from('before'), png, Buffer.from('after')])
  const path = await store.saveThumbnail(id, wrapped.subarray(6, 6 + png.length), 9)
  assert.equal(path, 'thumbnails/' + id + '.card.9.png')
  assert.deepEqual(await store.loadThumbnail(id, path), { mime: 'image/png', bytes: png })
  for (const unsafe of [path + '?ignored', path.replace('/', ':'), path.replace('/', '/./')]) {
    assert.equal(await store.loadThumbnail(id, unsafe), null)
    assert.throws(() => store.discardThumbnail(id, unsafe))
  }
  await store.discardThumbnail(id, path)
  assert.equal(await store.loadThumbnail(id, path), null)
})

test('the disk driver reads pre-existing thumbnails without rewriting them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-previews-'))
  onTestFinished(() => rm(dir, { force: true, recursive: true }))
  const store = createThumbnails(thumbnailDisk(dir))
  for (const [suffix, mime, bytes] of [
    ['jpg', 'image/jpeg', Buffer.from('ffd8ff00', 'hex')],
    ['webp', 'image/webp', Buffer.from('RIFF0000WEBP')],
    ['7.png', 'image/png', png],
    ['card.7.png', 'image/png', png],
  ] as const) {
    const name = id + '.' + suffix
    const file = join(dir, name)
    await writeFile(file, bytes)
    const original = await stat(file)
    assert.deepEqual(await store.loadThumbnail(id, 'thumbnails/' + name), { bytes, mime })
    assert.equal((await stat(file)).mtimeMs, original.mtimeMs)
  }
  await writeFile(join(dir, id + '.jpg'), png)
  assert.equal(await store.loadThumbnail(id, 'thumbnails/' + id + '.jpg'), null)
})

test('competing writes leave a single complete private file and no temporary files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'workspace-previews-'))
  onTestFinished(() => rm(root, { force: true, recursive: true }))
  const dir = join(root, 'thumbnails')
  const store = createThumbnails(thumbnailDisk(dir))
  const versions = [1, 2, 3].map(n => Buffer.concat([png, Buffer.alloc(n * 16384, n)]))
  await Promise.all(versions.map(value => store.saveThumbnail(id, value)))
  const name = id + '.png'
  const output = await readFile(join(dir, name))
  assert.ok(versions.some(version => version.equals(output)))
  assert.deepEqual(await readdir(dir), [name])
  if (process.platform !== 'win32') {
    assert.equal((await stat(dir)).mode & 0o777, 0o700)
    assert.equal((await stat(join(dir, name))).mode & 0o777, 0o600)
  }
  await store.discardThumbnail(id, 'thumbnails/' + name)
  await store.discardThumbnail(id, 'thumbnails/' + name)
})
