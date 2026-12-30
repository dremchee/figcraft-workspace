import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { zipSync } from 'fflate'
import { chromium } from 'playwright'

const qa = process.env.QA_DIR
assert.ok(qa && process.env.COMPOSE_PROJECT_NAME.startsWith('workspace-qa-'))
const origin = 'http://127.0.0.1:4181'
const endpoint = '/api/workspace'

// Each shared path in the archive expands once per layer in a 0.21 server snapshot.
// Keep it off the opening page to separate the import check from canvas paint performance.
function fixture() {
  const count = 3200
  const vertices = Array.from({ length: 1024 }, (_, i) => ({ x: i, y: i % 2, radius: 0 }))
  const segments = vertices.slice(1).map((_, i) => ({ a: i, b: i + 1, ta: [0, 0], tb: [0, 0] }))
  const vectors = Array.from({ length: 96 }, (_, i) => ({
    vertices: vertices.map(v => ({ ...v, x: v.x + (i + 1) / 128 })),
    segments,
    regions: [],
  }))
  const paths = Array.from({ length: count }, (_, i) => i + 4)
  const nodes = {
    1: { id: 1, type: 'page', width: 0, height: 0, name: 'First', children: [3] },
    2: { id: 2, type: 'page', width: 0, height: 0, name: 'Paths', children: paths },
    3: { id: 3, type: 'frame', name: 'Cover', parent: 1, width: 100, height: 100 },
  }
  for (const id of paths) {
    nodes[id] = { id, type: 'vector', vectorRef: id % vectors.length, name: 'Path', parent: 2, width: 1024, height: 1 }
  }
  const doc = {
    format: 'figcraft',
    version: 1,
    name: 'Large',
    nodes,
    vectors,
    pages: [1, 2],
    current_page: 1,
    next_id: count + 4,
  }
  return Buffer.from(zipSync({ 'document.json': Buffer.from(JSON.stringify(doc)) }))
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ baseURL: origin })
  const api = page.request
  const headers = { origin }
  const password = readFileSync(qa + '/private/owner.password', 'utf8').trim()
  const login = await api.post(endpoint, {
    headers,
    data: { action: 'login', email: 'owner@workspace.local', password },
  })
  assert.equal(login.status(), 200)
  const projectId = (await (await api.get(endpoint)).json()).projects[0].id
  const source = process.env.TEST_ARCHIVE
  const buffer = source ? readFileSync(source) : fixture()
  const file = { name: 'Large.figcraft', mimeType: 'application/octet-stream', buffer }
  const upload = () => api.post(endpoint, { headers, multipart: { projectId, file }, timeout: 150_000 })
  const start = Date.now()
  const result = await upload()
  assert.equal(result.status(), 200, await result.text())
  const { id } = await result.json()
  assert.match(id, /^[0-9a-f]{16}$/)
  const dir = qa + '/runtime/figcraft/files/' + id
  const bytes = statSync(dir + '/snapshot.bin').size
  console.log('Uploaded %d bytes, snapshot %d bytes, %d ms', buffer.length, bytes, Date.now() - start)
  if (!source) assert.ok(bytes > 256 * 1024 ** 2)
  assert.deepEqual(JSON.parse(readFileSync(dir + '/links.json', 'utf8')), [])
  assert.equal((await upload()).status(), 409)
  const refreshed = await api.get(endpoint + '?thumbnail=' + id + '&refresh=1', { timeout: 90_000 })
  assert.equal(refreshed.status(), 200)
  const { thumbnail } = await refreshed.json()
  assert.match(thumbnail, /&v=0$/)
  assert.equal((await (await api.get(thumbnail)).body()).toString('hex', 0, 8), '89504e470d0a1a0a')
  await page.goto('/view/' + id)
  await page.locator('.pan').waitFor({ timeout: 120_000 })
  assert.equal(await page.locator('iframe').count(), 0)
  console.log('Default links revoked, duplicate rejected, thumbnail rendered and live preview opened')
} finally {
  await browser.close()
}
