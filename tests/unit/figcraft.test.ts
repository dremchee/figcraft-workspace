import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { figcraftCommands, ImportBusy } from '../../server/src/adapters/figcraft/bridge.ts'
import { publicEndpoint } from '../../server/src/adapters/figcraft/links.ts'

const endpoint = 'wss://design.example.test/live/'
const file = 'a'.repeat(16)
const edit = 'b'.repeat(16)
const view = 'c'.repeat(16)
const added = 'Added file ' + file + ' (Design)'
const editHeader = 'New edit link ' + edit + ' for file ' + file + ':'
const viewHeader = 'New view link ' + view + ' for file ' + file + ':'
const request = {
  figcraftFileId: file,
  label: 'Workspace',
  access: 'view',
  expiresIso: '2034-01-01T00:00:00Z',
} as const

test('new design round trips a Unicode title and points to one live page, then removes staging data', async () => {
  let staged = ''
  const revoked: string[][] = []
  const cli = figcraftCommands(endpoint, async (op, ...args) => {
    if (op === 'files add') {
      staged = args[0]!
      const entries = unzipSync(readFileSync(staged))
      const doc = JSON.parse(new TextDecoder().decode(entries['document.json']))
      assert.equal(doc.name, 'Мой «дом»')
      assert.equal(args.at(-1), doc.name)
      assert.deepEqual(doc.pages, [doc.current_page])
      assert.equal(doc.nodes[doc.current_page].type, 'page')
      assert.ok(doc.next_id > doc.current_page)
      return [added, editHeader, viewHeader].join('\r\n')
    }
    assert.equal(op, 'links revoke')
    revoked.push(args)
    return ''
  })
  assert.equal(await cli.addBlankFile('  Мой «дом»  '), file)
  assert.deepEqual(revoked, [
    [file, edit],
    [file, view],
  ])
  assert.equal(existsSync(staged), false)
})

test('incomplete or inconsistent publication removes only the newly created file', async () => {
  for (const header of ['', editHeader, viewHeader.replace(file, view), viewHeader.replace(view, edit), viewHeader]) {
    const removed: string[] = []
    const cli = figcraftCommands(endpoint, async (op, id) => {
      if (op === 'files add') return [added, editHeader, header].join('\n')
      if (op === 'links revoke') throw Error('unavailable')
      if (op === 'files remove') removed.push(id)
      return ''
    })
    await assert.rejects(cli.addBlankFile('Rollback'))
    assert.deepEqual(removed, [file])
  }
})

const uri = 'figcraft://join?host=private.example&file=' + file + '&token=opaque_12'
test('connection information comes from server configuration, only the ticket comes from CLI', async () => {
  const cli = figcraftCommands(endpoint, async () => viewHeader + '\n  ' + uri)
  const { linkId, joinUrl } = await cli.createLink(request)
  assert.equal(linkId, view)
  assert.deepEqual(Object.fromEntries(new URL(joinUrl).searchParams), { file, server: endpoint, token: 'opaque_12' })
})

test('refuse ambiguous CLI results and withdraw any identifiable new invitation', async () => {
  for (const address of [
    '',
    uri + '&file=' + file,
    uri + '&token=again',
    uri.replace(file, edit),
    uri + '#extra',
    uri.replace('join?', 'other?'),
    uri.replace('opaque_12', ''),
  ]) {
    const calls: string[] = []
    const cli = figcraftCommands(endpoint, async (op, ...args) => {
      if (op === 'links create') return viewHeader + '\n  ' + address
      calls.push(op, ...args)
      return ''
    })
    await assert.rejects(cli.createLink(request), (e: Error) => !e.message.includes('opaque_12'))
    assert.deepEqual(calls, ['links revoke', file, view])
  }
})

test('unrelated identifiers are never used for cleanup', async () => {
  const ops: string[] = []
  const cli = figcraftCommands(endpoint, async op => {
    ops.push(op)
    return viewHeader.replace(file, edit) + '\n  ' + uri
  })
  await assert.rejects(cli.createLink(request))
  await assert.rejects(cli.removeFile('--help'))
  assert.deepEqual(ops, ['links create'])
})

test('accept secure endpoints and local development sockets only', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(publicEndpoint('ws://' + host), 'ws://' + host + '/')
  }
  assert.equal(publicEndpoint(endpoint), endpoint)
  for (const invalid of [
    'ws://remote.test',
    'http://localhost',
    'wss://me@remote.test',
    endpoint + '#',
    endpoint + '?',
  ]) {
    assert.throws(() => publicEndpoint(invalid))
  }
})

test('only one archive expands at a time and a failed import releases its slot', async () => {
  const archive = Buffer.from('504b0304', 'hex')
  const ready = Promise.withResolvers<void>()
  const pending = Promise.withResolvers<string>()
  let attempts = 0
  const cli = figcraftCommands(endpoint, async op => {
    if (op === 'links revoke') return ''
    assert.equal(op, 'files add')
    if (++attempts === 1) {
      ready.resolve()
      return pending.promise
    }
    return [added, editHeader, viewHeader].join('\n')
  })
  const first = cli.addArchiveFile('First', archive)
  await ready.promise
  await assert.rejects(cli.addArchiveFile('Second', archive), ImportBusy)
  assert.equal(attempts, 1)
  pending.reject(Error('Invalid snapshot'))
  await assert.rejects(first, /Invalid snapshot/)
  assert.equal(await cli.addArchiveFile('Retry', archive), file)
  assert.equal(attempts, 2)
})
