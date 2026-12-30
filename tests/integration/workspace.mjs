import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

const qa = process.env.QA_DIR
const base = qa ? 'http://127.0.0.1:4181' : 'http://127.0.0.1:4180'
const admin = {
  email: process.env.OWNER_EMAIL || 'owner@workspace.local',
  password: readFileSync((qa || '.local') + '/private/owner.password', 'utf8').trim(),
}
if (!qa && !process.env.TEST_DOCUMENT) throw Error('Use bun run test:workspace or set TEST_DOCUMENT')
const chrome = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const child = spawn('python3', ['-B', 'tests/desktop-auth/figcraft_profile.py'], { stdio: ['pipe', 'pipe', 'inherit'] })
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
async function desktop(command, params = {}) {
  child.stdin.write(JSON.stringify([command, params]) + '\n')
  const { value, done } = await lines.next()
  if (done) throw Error('Desktop closed')
  const reply = JSON.parse(value)
  if (reply.error) throw Error(reply.error)
  return reply.result
}
async function until(test, what) {
  for (let i = 0; i < 120; i++) {
    if (await test()) return
    await sleep(250)
  }
  throw Error('Timeout: ' + what)
}
async function login(role, owner, projectId) {
  const context = await chrome.newContext({ locale: 'ru-RU' })
  const page = await context.newPage()
  await page.goto(base)
  if (role === 'owner') {
    await page.locator('#email').fill(admin.email)
    await page.locator('#password').fill(admin.password)
    await page.getByText('Войти', { exact: true }).click()
  } else {
    const { url } = await (
      await post(owner, { action: 'invite', email: role + '@example.org', role, projectId })
    ).json()
    const token = new URL(url).hash.slice(1)
    assert.ok((await post(page, { action: 'register', token, name: role, password: crypto.randomUUID() })).ok())
    assert.ok((await post(page, { action: 'accept', token })).ok())
    await page.reload()
  }
  await page.locator('.profile').waitFor()
  return page
}
async function preview(page, id) {
  await page.goto(base + '/view/' + id + '?engine=web')
  await page.locator('.pan').waitFor()
  const frame = await (await page.locator('iframe').elementHandle()).contentFrame()
  const call = (name, params = {}) =>
    frame.evaluate(([name, params]) => window.figcraft.execute(name, params), [name, params])
  await until(async () => (await call('collab.peers')).status === 'live', 'preview join')
  assert.equal((await call('collab.peers')).access, 'view')
  return call
}
const rectangle = { x: 30, y: 30, width: 120, height: 85 }
const marker = 'sync-' + Date.now()
const post = (page, data) =>
  page.request.post(base + '/api/workspace', {
    headers: { origin: base },
    data,
  })
try {
  let page = await login('owner')
  const fixture = process.env.TEST_DOCUMENT
  let id = fixture
  if (!id) {
    await page.getByRole('button', { name: 'Создать', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Новый макет' }).click()
    await page.getByLabel('Название макета').fill(marker)
    await page.locator('form').getByRole('button', { name: 'Создать макет', exact: true }).click()
    const card = page.locator('article').filter({ hasText: marker })
    id = (await card.locator('a.cover').getAttribute('href')).split('/').pop()
  }
  assert.match(id, /^[a-f0-9]{16}$/)
  const card = page.locator('article').filter({ has: page.locator('a[href="/view/' + id + '"]') })
  await card.locator('a.cover').click()
  await page.getByRole('button', { name: 'FigCraft Desktop', exact: true }).click()
  const link = await page.getByText('Открыть ещё раз', { exact: true }).getAttribute('href')
  assert.equal(new URL(link).searchParams.get('file'), id)
  assert.equal(new URL(link).searchParams.get('server'), base.replace('http:', 'ws:') + '/ws/')
  // The macOS application receives the exact catalog invitation in a disposable profile.
  await desktop('collab.join', { link })
  await until(async () => (await desktop('collab.peers')).status === 'live', 'Desktop join')
  const previous = page
  page = await previous.context().newPage()
  await previous.close()
  await page.goto(base)
  const call = await preview(page, id)
  const state = await desktop('collab.peers')
  assert.equal(state.access, 'edit')
  assert.equal(state.fileName, (await call('collab.peers')).fileName)
  await until(async () => (await desktop('collab.peers')).peers.length > 0, 'peer presence')
  console.log('Chrome and Desktop live', id, state.pages.length, 'pages')
  if (!fixture) {
    await assert.rejects(call('shape.rectangle', { ...rectangle, name: marker }))
    await desktop('shape.rectangle', { ...rectangle, name: marker })
    await until(async () => (await call('node.find', { name: marker })).total === 1, 'Desktop to preview')
    await page.close()
    await desktop('shape.rectangle', { ...rectangle, x: 175, name: marker + '-mac' })
    const reopened = await page.context().newPage()
    await reopened.goto(base)
    const again = await preview(reopened, id)
    await until(async () => (await again('node.find', { name: marker })).total === 2, 'Desktop to web')
    console.log('Read-only preview received Desktop edits and reopened', marker)
    const catalog = await (await reopened.request.get(base + '/api/workspace')).json()
    const projectId = catalog.documents.find(d => d.id === id).projectId
    const commenter = await login('commenter', reopened, projectId)
    const grant = await post(commenter, { action: 'open', fileId: id, editor: 'desktop' })
    assert.equal((await grant.json()).access, 'comment')
    const comment = await preview(commenter, id)
    await assert.rejects(comment('shape.rectangle', rectangle))
    await assert.rejects(comment('comment.add', { x: 30, y: 30, text: marker }))
    console.log('Comments allowed in Desktop only')
    const participant = (await (await commenter.request.get(base + '/api/workspace')).json()).user
    assert.ok((await post(reopened, { action: 'role', userId: participant.id, projectId, role: 'viewer' })).ok())
    await commenter.getByText('Просмотр завершён.', { exact: false }).waitFor({ timeout: 15000 })
    assert.equal((await desktop('collab.peers')).status, 'live')
    console.log('Demotion disconnected commenter, Desktop still live')
    await post(commenter, { action: 'logout' })
    await commenter.context().close()
    const viewer = await login('viewer', reopened, projectId)
    assert.equal((await post(viewer, { action: 'create', name: marker, projectId })).status(), 403)
    assert.equal((await (await post(viewer, { action: 'open', fileId: id, editor: 'desktop' })).json()).access, 'view')
    await post(viewer, { action: 'logout' })
    await viewer.context().close()
    const previewResponse = reopened.waitForResponse(
      r => r.request().method() === 'POST' && r.url().endsWith('/api/workspace'),
    )
    await reopened.goto(base + '/view/' + id)
    assert.equal((await (await previewResponse).json()).access, 'view')
    await reopened.locator('.snapshot.standalone').waitFor()
    await reopened.locator('.pan').waitFor()
    assert.equal(await reopened.locator('iframe').count(), 0)
    assert.ok(reopened.workers().some(w => w.url().endsWith('/viewer-engine.worker.js')))
    await reopened.screenshot({ path: '.local/view.png' })
    // A missing engine should reuse this navigation's grant and open the Web embed.
    let opens = 0
    reopened.on('request', r => {
      if (r.method() === 'POST' && r.url().endsWith('/api/workspace') && r.postDataJSON().action === 'open') opens++
    })
    await reopened.route('**/viewer-engine.worker.js', route => route.abort())
    await reopened.reload()
    await reopened.locator('iframe').waitFor()
    const frame = reopened.frames()[1]
    await frame.waitForURL(base.replace('127.0.0.1', 'localhost') + '/figcraft/embed**')
    await reopened.locator('.pan').waitFor()
    const url = new URL(frame.url())
    assert.equal(url.pathname, '/figcraft/embed')
    assert.equal(new URL(new URLSearchParams(url.hash.slice(1)).get('join')).searchParams.get('file'), id)
    assert.equal(opens, 1)
    console.log('Default worker preview and single-grant Web fallback passed')
  }
  const response = await page
    .context()
    .request.post(base + '/api/workspace', { headers: { origin: base }, data: { action: 'logout' } })
  assert.equal((await response.json()).pending, 0)
  await until(async () => (await desktop('collab.peers')).status !== 'live', 'disconnect')
  console.log('Logout disconnected Desktop')
} finally {
  child.stdin.end()
  await chrome.close()
}
