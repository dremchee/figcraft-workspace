import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { request } from 'playwright'

const dir = process.env.QA_DIR
assert.ok(dir && process.env.COMPOSE_PROJECT_NAME.startsWith('workspace-qa-'))
assert.equal(process.env.WORKSPACE_COMPOSE_FILE, dir + '/compose.yaml')
const backup = dir + '/copy'
const cli = (...args) => execFileSync(process.execPath, ['server/cli/index.ts', ...args], { encoding: 'utf8' })
function refuse(...args) {
  const result = spawnSync(process.execPath, ['server/cli/index.ts', ...args], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  return result.stderr
}
const owner = {
  action: 'login',
  email: 'owner@workspace.local',
  password: readFileSync(dir + '/private/owner.password', 'utf8').trim(),
}
async function client(port) {
  const origin = 'http://127.0.0.1:' + port
  const http = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } })
  return async (data, status = 200) => {
    const response = data ? await http.post('/api/workspace', { data }) : await http.get('/api/workspace')
    assert.equal(response.status(), status, data?.action)
    return response.json()
  }
}
assert.match(cli('--help'), /doctor/)
assert.match(cli('config', 'check', '--file', dir + '/workspace.config.json'), /корректна/)
assert.match(refuse('backup'), /--confirm/)
assert.match(refuse('restore', backup, '--port', '4183'), /--confirm/)
assert.match(refuse('thumbnails', 'rebuild', '--fiel', 'bad'), /Лишние/)
cli('init')
assert.match(cli('status'), /figcraft/)
assert.match(cli('logs'), /database.ready/)
cli('stop')
cli('start')
cli('db', 'migrate')
cli('doctor')
const api = await client(4181)
await api(owner)
const [{ id: projectId }] = (await api()).projects
const { id } = await api({ action: 'create', projectId, name: 'Recovery test' })
const reader = { action: 'login', email: 'recovery@example.org', password: crypto.randomUUID() }
const invitation = await api({ action: 'invite', projectId, email: reader.email, role: 'viewer' })
const inviteToken = new URL(invitation.url).hash.slice(1)
const member = await client(4181)
await member({ action: 'register', token: inviteToken, name: 'Reader', password: reader.password })
await member({ action: 'accept', token: inviteToken })
const { url } = await api({ action: 'share', fileId: id, hours: 1 })
const token = new URL(url).hash.slice(1)
await api({ action: 'open', fileId: id, editor: 'desktop' })
assert.match(cli('thumbnails', 'rebuild', '--file', id), /1 из 1/)
console.log('Help, argument checks, init, doctor, migration and rebuild passed')
cli('backup', '--output', backup, '--confirm')
assert.equal(statSync(backup).mode & 0o077, 0)
assert.match(refuse('backup', '--output', backup, '--confirm'), /перезаписываются/)
const marker = backup + '/Caddyfile'
const original = readFileSync(marker)
writeFileSync(marker, 'damaged')
assert.match(refuse('restore', backup, '--port', '4183', '--confirm'), /суммы/)
writeFileSync(marker, original)
await api({ action: 'rename', fileId: id, name: 'After snapshot' })
console.log('Consistent backup, service restart and corruption rejection passed')
const result = cli('restore', backup, '--port', '4183', '--confirm')
const file = result.match(/^WORKSPACE_COMPOSE_FILE=(.*)$/m)?.[1]
assert.ok(file?.startsWith(resolve('.local/restore-')))
const env = { ...process.env, WORKSPACE_COMPOSE_FILE: file }
delete env.COMPOSE_PROJECT_NAME
try {
  execFileSync(process.execPath, ['server/cli/index.ts', 'doctor'], { env })
  const restored = await client(4183)
  await restored({ action: 'guest', token }, 404)
  await restored(owner)
  const data = await restored()
  assert.equal(data.documents.find(d => d.id === id).name, 'Recovery test')
  assert.equal(data.guests.length, 0)
  assert.deepEqual(
    JSON.parse(readFileSync(dirname(file) + '/runtime/figcraft/files/' + id + '/links.json', 'utf8')),
    [],
  )
  assert.equal((await restored({ action: 'open', fileId: id, editor: 'desktop' })).access, 'edit')
  const viewer = await client(4183)
  await viewer(reader)
  assert.equal((await viewer({ action: 'open', fileId: id, editor: 'desktop' })).access, 'view')
  await viewer({ action: 'rename', fileId: id, name: 'Forbidden' }, 403)
  assert.equal((await api()).documents.find(d => d.id === id).name, 'After snapshot')
  console.log('Isolated restore, invalidation of old grants, reader permissions and intact source passed')
} finally {
  execFileSync('docker', ['compose', '--project-directory', resolve('deploy'), '-f', file, 'down', '-v'], {
    env,
    stdio: 'pipe',
  })
  rmSync(dirname(file), { recursive: true })
}
