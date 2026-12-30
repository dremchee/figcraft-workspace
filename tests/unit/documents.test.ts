import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  checkMultipartLength,
  checkUpload,
  checkUploadSize,
  importName,
  InvalidArchive,
  maxThumbnailBytes,
  maxUploadBytes,
  thumbnailMime,
} from '../../server/src/documents/files.ts'
import { designName } from '../../shared/src/index.ts'

test('the form may contain metadata beyond the file limit, the archive cannot', () => {
  checkMultipartLength(null)
  checkMultipartLength(String(maxUploadBytes + 100))
  checkUploadSize(maxUploadBytes)
  assert.throws(() => checkUploadSize(maxUploadBytes + 1), RangeError)
  assert.throws(() => checkUploadSize(0), RangeError)
  assert.throws(() => checkMultipartLength(String(maxUploadBytes * 2)), RangeError)
  assert.throws(() => checkMultipartLength('2e7'), InvalidArchive)
})

test('import derives a title only from the last extension and applies the same length and control rules', () => {
  assert.equal(importName('  Mock.figcraft.FIGCRAFT'), 'Mock.figcraft')
  assert.equal(importName('  .figcraft'), 'Untitled')
  for (const invalid of ['A'.repeat(121), 'bad\0name']) {
    assert.throws(() => importName(invalid + '.figcraft'))
    assert.throws(() => designName.parse(invalid))
  }
})

test('sniff the selected byte view, even on a shared backing buffer', () => {
  const data = Buffer.from('504b030489504e470d0a1a0affd8ff', 'hex')
  checkUpload(data)
  assert.throws(() => checkUpload(data.subarray(0, 3)), InvalidArchive)
  assert.equal(thumbnailMime(data), null)
  assert.equal(thumbnailMime(data.subarray(4, 12)), 'image/png')
  assert.equal(thumbnailMime(data.subarray(12)), 'image/jpeg')
  assert.equal(thumbnailMime(Buffer.from('RIFF0000WEBP')), 'image/webp')
  assert.equal(thumbnailMime(Buffer.from('RIFF0000WAVE')), null)
  assert.throws(() => thumbnailMime(new Uint8Array(maxThumbnailBytes + 1)), RangeError)
})
