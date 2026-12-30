import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, renameSync, statSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { request } from 'playwright'

const qa = process.env.QA_DIR
assert.ok(qa && process.env.FIGCRAFT_CLI)
const baseURL = 'http://127.0.0.1:4181'
const api = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } })
async function call(data) {
  const response = data ? await api.post('/api/workspace', { data }) : await api.get('/api/workspace')
  assert.equal(response.status(), 200)
  return response.json()
}
await call({
  action: 'login',
  email: 'owner@workspace.local',
  password: readFileSync(qa + '/private/owner.password', 'utf8').trim(),
})
const projectId = (await call()).projects[0].id
const { id } = await call({ action: 'create', projectId, name: 'Thumbnail ' + crypto.randomUUID() })
const { joinUrl } = await call({ action: 'open', fileId: id, editor: 'desktop' })
const folder = mkdtempSync(qa + '/session-')
const cli = spawn(process.env.FIGCRAFT_CLI, [
  'mcp',
  '--headless',
  '--automation-read-root',
  folder,
  '--automation-write-root',
  folder,
  '--automation-allow-server',
  'ws://127.0.0.1:4181/ws/',
])
const lines = createInterface({ input: cli.stdout })[Symbol.asyncIterator]()
let seq = 0
async function rpc(method, params) {
  cli.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++seq, method, params }) + '\n')
  for (;;) {
    const { value, done } = await lines.next()
    if (done) throw Error('FigCraft CLI closed')
    const result = JSON.parse(value)
    if (result.id === seq) return result.result
  }
}
async function run(command, params = {}) {
  const result = await rpc('tools/call', { name: 'run_command', arguments: { command, params } })
  if (!result || result.isError) throw Error('CLI failed: ' + command)
  return JSON.parse(result.content[0].text)
}
async function refresh() {
  const response = await api.get('/api/workspace?thumbnail=' + id + '&refresh=1')
  assert.equal(response.status(), 200)
  return (await response.json()).thumbnail
}
async function until(fn) {
  for (let i = 0; i < 50; i++) {
    await sleep(200)
    if (await fn()) return
  }
  throw Error('Timed out waiting for collaboration')
}
try {
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'qa', version: '1' } })
  cli.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  await run('collab.join', { link: joinUrl })
  await until(async () => (await run('collab.peers')).status === 'live')
  assert.equal(await refresh(), null)
  const log = qa + '/runtime/figcraft/files/' + id + '/log.bin'
  async function change(command, params) {
    const size = statSync(log).size
    const result = await run(command, params)
    await until(async () => {
      await run('collab.peers')
      return statSync(log).size > size
    })
    return result
  }
  const edit = x => change('shape.rectangle', { x, y: 30, width: 120, height: 85 })
  await edit(30)
  const [first, duplicate] = await Promise.all([refresh(), refresh()])
  assert.match(first, /&v=1$/)
  assert.equal(first, duplicate)
  const png = await (await api.get(first)).body()
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  await edit(180)
  const second = await refresh()
  assert.match(second, /&v=2$/)
  assert.notDeepEqual(await (await api.get(second)).body(), png)
  await edit(340)
  await run('collab.leave')
  await until(async () => statSync(log).size === 13)
  // The test session has closed. Simulate a temporarily unreadable snapshot.
  const snapshot = qa + '/runtime/figcraft/files/' + id + '/snapshot.bin'
  renameSync(snapshot, snapshot + '.offline')
  try {
    assert.equal(await refresh(), second)
    assert.equal((await api.get(second)).status(), 200)
  } finally {
    renameSync(snapshot + '.offline', snapshot)
  }
  const third = await refresh()
  assert.match(third, /&v=3$/)
  assert.notDeepEqual(await (await api.get(third)).body(), png)
  const file = qa + '/runtime/thumbnails/' + id + '.card.3.png'
  const mtime = statSync(file).mtimeMs
  await sleep(500)
  assert.equal(await refresh(), third)
  assert.equal(statSync(file).mtimeMs, mtime)
  assert.equal((await call()).documents.find(d => d.id === id).thumbnail, third)
  console.log('Live edits, immediate render, deduplication and unchanged thumbnail verified')
  const expected = readFileSync(file)
  renameSync(file, file + '.old')
  execFileSync(process.execPath, ['server/cli/index.ts', 'thumbnails', 'rebuild', '--file', id], {
    env: { ...process.env, WORKSPACE_COMPOSE_FILE: qa + '/compose.yaml' },
  })
  assert.deepEqual(readFileSync(file), expected)
  console.log('CLI regenerated a missing thumbnail at the same revision')

  // Reopen the QA document. Adding another artboard must not shrink the first one.
  await run('collab.join', { link: joinUrl })
  await until(async () => (await run('collab.peers')).status === 'live')
  const frame = (x, fill) =>
    change('node.create', {
      type: 'frame',
      x,
      y: 240,
      width: 390,
      height: 844,
      props: { fill },
    })
  const picture = async () => (await api.get(await refresh())).body()
  await frame(0, '#ff4444')
  const firstFrame = await picture()
  assert.equal(firstFrame.readUInt32BE(16), 752)
  assert.equal(firstFrame.readUInt32BE(20), 428)
  const other = await frame(460, '#2222cc')
  assert.deepEqual(await picture(), firstFrame)
  await change('object.setThumbnail', { id: other.id })
  assert.notDeepEqual(await picture(), firstFrame)
  await run('collab.leave')
  console.log('First frame, fixed card aspect and explicit cover override verified')
} finally {
  cli.stdin.end()
  await api.dispose()
}
