import { zipSync, unzipSync } from 'fflate'
import { readFileSync, readdirSync, unlinkSync } from 'node:fs'
import assert from 'node:assert/strict'
import { buildBlankFigcraftArchive } from '../../server/src/adapters/figcraft/blank.ts'
import { execFileSync } from 'node:child_process'
import { request } from 'playwright'
const base = 'http://127.0.0.1:4181'
async function client() {
  const agent = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } })
  const call = async (data, status = 200) => {
    const response = data ? await agent.post('/api/workspace', { data }) : await agent.get('/api/workspace')
    const result = await response.json()
    assert.equal(response.status(), status, (data?.action || 'catalog') + ' ' + (result.error || response.status()))
    return result
  }
  call.image = url => agent.get(url)
  call.upload = async (projectId, name, buffer) =>
    agent.post('/api/workspace', {
      multipart: { projectId, file: { name, mimeType: 'application/octet-stream', buffer } },
    })
  return call
}
function sql(query) {
  return execFileSync(
    'docker',
    [
      'compose',
      '--project-directory',
      process.cwd() + '/deploy',
      '-f',
      process.env.QA_DIR + '/compose.yaml',
      'exec',
      '-T',
      'db',
      'psql',
      '-U',
      'workspace',
      '-Atc',
      query,
    ],
    { encoding: 'utf8' },
  ).trim()
}
const owner = await client()
assert.equal((await owner()).user, null)
await owner({
  action: 'login',
  email: 'owner@workspace.local',
  password: readFileSync(process.env.QA_DIR + '/private/owner.password', 'utf8').trim(),
})
const feed = async who => (await who.image('/api/workspace?notifications=list')).json()
const badge = async who => (await (await who.image('/api/workspace?notifications=count')).json()).unread
const markRead = (who, ...ids) => who({ action: 'readNotifications', ids })
assert.equal(await badge(owner), 0)
const initial = await owner()
assert.equal(initial.teams.length, 1)
console.log('First owner signed in')
const teamId = initial.teams[0].id
const projectId = initial.projects[0].id
const second = (await owner({ action: 'project', teamId, name: 'Private' })).id
const otherTeam = (await owner({ action: 'team', name: 'Independent' })).id
const third = (await owner({ action: 'project', teamId: otherTeam, name: 'Other' })).id
const create = async (projectId, name) => (await owner({ action: 'create', projectId, name })).id
const fileId = await create(projectId, 'Test')
const file2 = await create(projectId, 'Another')
const hidden = await create(second, 'Hidden')
const separate = await create(third, 'Independent')
await owner({ action: 'create', name: 'TEST', projectId }, 409)
const email = 'member@example.org'
const password = crypto.randomUUID()
const member = await client()
const tokenOf = grant => new URL(grant.url).hash.slice(1)
const invite = (projectId, role = 'editor') => owner({ action: 'invite', projectId, email, role })
const expired = await invite(projectId)
sql('update invitations set "expiresAt" = now() - interval \'1 minute\'')
await member({ action: 'lookup', token: tokenOf(expired) }, 410)
const canceled = await invite(projectId)
await owner({ action: 'cancel', id: canceled.id })
await member({ action: 'lookup', token: tokenOf(canceled) }, 410)
const token = tokenOf(await invite(projectId))
await member({ action: 'register', token, password, name: 'Member' })
assert.equal((await member()).projects.length, 0)
await owner({ action: 'accept', token }, 403)
await member({ action: 'accept', token })
await member({ action: 'accept', token }, 410)
const joined = await feed(owner)
assert.equal(joined.items.length, 1)
assert.equal(joined.items[0].kind, 'joined')
assert.equal(joined.items[0].member, 'Member')
assert.equal(joined.items[0].projectId, projectId)
assert.ok(!JSON.stringify(joined).includes(token))
const received = await feed(member)
assert.equal(received.items[0].kind, 'granted')
assert.equal(received.items[0].role, 'editor')
await markRead(member, joined.items[0].id)
assert.equal(await badge(owner), 1)
assert.equal(await badge(member), 1)
await markRead(owner, joined.items[0].id)
await markRead(owner, joined.items[0].id)
assert.equal(await badge(owner), 0)
await owner({ action: 'readNotifications', ids: [] }, 400)
const info = await member()
const userId = info.user.id
assert.deepEqual(
  info.projects.map(p => p.id),
  [projectId],
)
assert.deepEqual(info.documents.map(d => d.id).sort(), [fileId, file2].sort())
assert.equal(info.members.length, 0)
await member({ action: 'project', teamId, name: 'Escalate' }, 403)
await member({ action: 'invite', projectId, email: 'somebody@example.org', role: 'editor' }, 403)
await member({ action: 'create', projectId: second, name: 'Not allowed' }, 404)
await member({ action: 'rename', fileId: hidden, name: 'Forbidden' }, 404)
await member({ action: 'open', fileId: hidden, editor: 'preview' }, 404)
await member({ action: 'open', fileId: separate, editor: 'desktop' }, 404)
await member({ action: 'open', fileId, editor: 'web' }, 400)
await member({ action: 'open', fileId, editor: 'desktop', role: 'owner' }, 400)
await member({ action: 'move', fileId, projectId: second }, 404)
await member({ action: 'rename', fileId, name: 'Renamed' })
await member({ action: 'accept', token: tokenOf(await invite(third, 'commenter')) })
console.log('Scoped catalog, revoked, mismatched and replayed invitations checked')

const open = (who, fileId, editor = 'desktop') => who({ action: 'open', fileId, editor })
const count = async (id, condition = 'true') => {
  assert.match(id, /^[a-f0-9]{16}$/)
  return Number(sql(`select count(*) from issued_links where "fileId" = '${id}' and ${condition}`))
}
assert.equal((await open(member, fileId)).access, 'edit')
assert.equal((await open(member, fileId, 'preview')).access, 'view')
assert.ok((await member()).documents.find(d => d.id === fileId).openedAt)
assert.equal((await owner()).documents.find(d => d.id === fileId).openedAt, null)
assert.equal((await open(owner, fileId)).access, 'edit')
assert.equal((await open(member, separate)).access, 'comment')
assert.equal(await count(fileId), 3)
// Simulate a crash after a successful CLI revoke but before the DB acknowledgement.
sql(`insert into issued_links (id, "fileId", "expiresAt", access, pending)
     values ('0000000000000000', '${fileId}', now() + interval '1 minute', 'view', true)`)
await owner({ action: 'role', userId, projectId, role: 'viewer' })
const changed = (await feed(member)).items[0]
assert.equal(changed.kind, 'changed')
assert.equal(changed.role, 'viewer')
await owner({ action: 'role', userId, projectId, role: 'viewer' })
assert.equal(await badge(member), 3)
assert.equal(await count(fileId, 'pending'), 0)
assert.equal(await count(fileId), 1)
assert.equal(await count(separate), 1)
await member({ action: 'rename', fileId, name: 'Forbidden' }, 403)
await member({ action: 'create', projectId, name: 'Forbidden' }, 403)
assert.equal((await open(member, fileId, 'desktop')).access, 'view')
assert.equal((await open(member, file2)).access, 'view')
await owner({ action: 'remove', userId, teamId })
assert.equal(await count(fileId), 1)
assert.equal(await count(file2), 0)
assert.equal(await count(separate), 1)
await member({ action: 'open', fileId, editor: 'desktop' }, 404)
assert.deepEqual(
  (await member()).projects.map(p => p.id),
  [third],
)
console.log('Role downgrade and removal across two files preserve unrelated sessions')

const stranger = await client()
assert.equal((await stranger.image('/api/workspace?notifications=list')).status(), 401)
await stranger({ action: 'readNotifications', ids: [changed.id] }, 401)
const history = await feed(member)
assert.equal(history.items[0].kind, 'removed')
assert.ok(history.items.every(item => !item.projectId || item.projectId === third))
await markRead(member, ...history.items.map(item => item.id))
assert.equal(await badge(member), 0)
assert.equal(await badge(owner), 1)
console.log('Notification recipients, no-op role updates, read isolation and stale destinations checked')
const timed = await owner({ action: 'share', fileId, hours: 1 })
sql('update guest_passes set "expiresAt" = now() - interval \'1 minute\'')
await stranger({ action: 'guest', token: tokenOf(timed) }, 404)
const share = await owner({ action: 'share', fileId, hours: 2 })
const guest = { action: 'guest', token: tokenOf(share) }
assert.equal((await stranger(guest)).access, 'view')
await stranger({ action: 'open', fileId, editor: 'preview' }, 401)
await stranger({ ...guest, editor: 'desktop' }, 400)
await owner({ action: 'unshare', id: share.id })
await stranger(guest, 404)
assert.equal(await count(fileId), 1)
const share2 = await owner({ action: 'share', fileId, hours: 1 })
await owner({ action: 'move', fileId, projectId: third }, 403)
await owner({ action: 'move', fileId, projectId: second })
assert.equal(await count(fileId), 0)
await stranger({ action: 'guest', token: tokenOf(share2) }, 404)
const otherSession = await client()
await otherSession({ action: 'login', email, password })
await open(otherSession, separate)
await member({ action: 'logout' })
assert.equal(await count(separate), 1)
assert.equal((await member()).user, null)
await otherSession({ action: 'logout' })
assert.equal(await count(separate), 0)
console.log('Guest scope, revocation, project moves and isolated logout checked')

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const buffer = Buffer.from(zipSync({ ...unzipSync(buildBlankFigcraftArchive('Imported')), 'thumbnail.png': png }))
assert.equal((await member.upload(second, 'Blocked.figcraft', buffer)).status(), 401)
assert.equal((await owner.upload(second, 'Imported.figcraft', buffer)).status(), 200)
assert.equal((await owner.upload(second, 'Copy.figcraft', buffer)).status(), 409)
assert.equal((await owner.upload(second, 'Invalid.figcraft', Buffer.from('not a zip'))).status(), 400)
const concurrent = await Promise.all([0, 1].map(() => owner.upload(third, 'Twin.figcraft', buffer)))
assert.deepEqual(concurrent.map(r => r.status()).sort(), [200, 409])
assert.equal((await owner()).documents.filter(d => d.name === 'Twin').length, 1)
console.log('Expired invitation, import validation and concurrent duplicate protection passed')

const imported = (await owner()).documents.find(d => d.name === 'Imported')
assert.match(imported.id, /^[a-f0-9]{16}$/)
assert.equal(imported.thumbnail, '/api/workspace?thumbnail=' + imported.id)
const filePath = 'thumbnails/' + imported.id + '.png'
const root = process.env.QA_DIR + '/runtime/'
const dbPath = () => sql(`select thumbnail from documents where id = '${imported.id}'`)
assert.equal(dbPath(), filePath)
assert.deepEqual(readFileSync(root + filePath), png)
assert.equal(readdirSync(root + 'thumbnails').length, 2)
const image = await owner.image(imported.thumbnail)
assert.equal(image.status(), 200)
assert.equal(image.headers()['content-type'], 'image/png')
assert.match(image.headers()['cache-control'], /no-store/)
assert.deepEqual(await image.body(), png)
assert.equal((await stranger.image(imported.thumbnail)).status(), 401)
await member({ action: 'login', email, password })
assert.equal((await member.image(imported.thumbnail)).status(), 404)
assert.equal((await member.image(imported.thumbnail + '&refresh=1')).status(), 404)
assert.deepEqual(await (await owner.image(imported.thumbnail + '&refresh=1')).json(), { thumbnail: imported.thumbnail })
const accessible = (await member()).documents.find(d => d.name === 'Twin')
assert.deepEqual(await (await member.image(accessible.thumbnail)).body(), png)
await owner({ action: 'remove', userId, teamId: otherTeam })
assert.equal((await member.image(accessible.thumbnail)).status(), 404)
assert.equal((await owner.image('/api/workspace?thumbnail=' + fileId)).status(), 404)

// Simulate an existing database, including the owner marker, then run initialization twice.
sql(`update documents set thumbnail = 'data:image/png;base64,${png.toString('base64')}' where id = '${imported.id}'`)
unlinkSync(root + filePath)
for (let i = 0; i < 2; i++) {
  execFileSync('docker', [
    'compose',
    '--project-directory',
    process.cwd() + '/deploy',
    '-f',
    process.env.QA_DIR + '/compose.yaml',
    'exec',
    '-T',
    'api',
    'bun',
    '/app/manage.mjs',
    'init',
  ])
  assert.equal(dbPath(), filePath)
  assert.deepEqual(readFileSync(root + filePath), png)
}
assert.equal(sql("select count(*) from documents where thumbnail like 'data:%'"), '0')
console.log('Disk thumbnails, migration, duplicate cleanup and permission checks passed')

// Inspect the running API's actual output, including authentication and invalid input.
const probe = crypto.randomUUID()
const failed = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base, 'X-Request-Id': probe } })
const denied = await failed.post('/api/workspace?probe=' + probe, { data: { action: 'login', email, password: probe } })
assert.equal(denied.status(), 401)
const requestId = denied.headers()['x-request-id']
assert.match(requestId, /^[0-9a-f-]{36}$/)
assert.notEqual(requestId, probe)
assert.equal((await failed.post('/api/workspace', { data: { action: probe } })).status(), 400)
await failed.dispose()
const output = execFileSync(
  'docker',
  [
    'compose',
    '--project-directory',
    process.cwd() + '/deploy',
    '-f',
    process.env.QA_DIR + '/compose.yaml',
    'logs',
    '--no-log-prefix',
    '--no-color',
    'api',
  ],
  { encoding: 'utf8' },
)
for (const sensitive of [password, email, token, guest.token, probe, 'figcraft://', 'Imported.figcraft']) {
  assert.ok(!output.includes(sensitive), 'Unexpected sensitive data in API logs')
}
const logs = output
  .split('\n')
  .filter(line => line.startsWith('{'))
  .map(line => JSON.parse(line))
const entry = logs.find(row => row.requestId === requestId)
assert.ok(entry && entry.level === 'warn' && entry.action === 'login' && entry.status === 401)
assert.ok(Number.isInteger(entry.durationMs) && entry.durationMs >= 0)
assert.ok(logs.some(row => row.event === 'database.ready'))
assert.ok(logs.some(row => row.action === 'open' && row.editor === 'preview' && row.level === 'info'))
assert.ok(!logs.some(row => row.action === 'catalog' && row.status === 200))
console.log('Server request correlation, log levels and sensitive data checks passed')

// Separate the server administrator from owners and delegated team administrators.
assert.equal(initial.user.workspaceAdmin, true)
await member({ action: 'directory' }, 403)
await owner({ action: 'suspend', userId: initial.user.id, suspended: true }, 403)
const localTeam = (await member({ action: 'team', name: 'Local owner' })).id
const localProject = (await member({ action: 'project', teamId: localTeam, name: 'Studio' })).id
const sandbox = (await member({ action: 'project', teamId: localTeam, name: 'Separate' })).id
await owner({ action: 'renameTeam', teamId: localTeam, name: 'Renamed' })
assert.equal((await member()).teams.find(t => t.id === localTeam).name, 'Renamed')
assert.equal((await owner()).projects.find(p => p.id === localProject).role, 'admin')
await member({ action: 'renameTeam', teamId, name: 'Forbidden' }, 403)
const addPerson = async name => {
  const who = await client()
  const email = name + '@example.org'
  const token = tokenOf(await member({ action: 'invite', projectId: localProject, email, role: 'viewer' }))
  const password = crypto.randomUUID()
  await who({ action: 'register', token, password, name })
  await who({ action: 'accept', token })
  return { who, id: (await who()).user.id, email, password }
}
const lead = await addPerson('Lead')
const artist = await addPerson('Artist')
const promote = { action: 'admin', teamId: localTeam, userId: lead.id, admin: true }
await lead.who(promote, 403)
await member(promote)
await lead.who({ ...promote, userId: artist.id }, 403)
await lead.who({ action: 'remove', teamId: localTeam, userId }, 403)
await lead.who({ action: 'directory' }, 403)
await lead.who({ action: 'transfer', teamId: localTeam, userId: artist.id }, 403)
await lead.who({ action: 'renameTeam', teamId: localTeam, name: 'Studio' })
await lead.who({ action: 'project', teamId: localTeam, name: 'Admin project' })
const first = await create(sandbox, 'One')
const sibling = await create(sandbox, 'Two')
const override = (role, status = 200) =>
  lead.who({ action: 'fileRole', fileId: first, userId: artist.id, role }, status)
await artist.who({ action: 'fileRole', fileId: first, userId: artist.id, role: 'editor' }, 404)
await override('editor')
const limited = await artist.who()
assert.equal(limited.projects.find(p => p.id === sandbox).role, null)
assert.deepEqual(
  limited.documents.filter(d => d.projectId === sandbox).map(d => d.id),
  [first],
)
assert.equal(limited.documents.find(d => d.id === first).role, 'editor')
const fileNotice = (await feed(artist.who)).items.find(n => n.kind === 'fileChanged' && n.fileId === first)
assert.equal(fileNotice.projectId, sandbox)
assert.equal(fileNotice.design, 'One')
assert.equal(limited.fileGrants.length, 0)
assert.equal((await open(artist.who, first, 'desktop')).access, 'edit')
await artist.who({ action: 'create', projectId: sandbox, name: 'Forbidden' }, 404)
await artist.who({ action: 'rename', fileId: first, name: 'Direct edit' })
await artist.who({ action: 'open', fileId: sibling, editor: 'preview' }, 404)
await override('commenter')
assert.equal(await count(first), 0)
assert.equal((await open(artist.who, first)).access, 'comment')
await override('inherit')
assert.equal(
  (await artist.who()).projects.some(p => p.id === sandbox),
  false,
)
const formerNotice = (await feed(artist.who)).items.find(n => n.id === fileNotice.id)
assert.equal(formerNotice.fileId, null)
assert.equal(formerNotice.projectId, null)
const grant = role => lead.who({ action: 'role', projectId: sandbox, userId: artist.id, role })
await grant('editor')
await open(artist.who, sibling)
await override('viewer')
assert.equal((await open(artist.who, first)).access, 'view')
await artist.who({ action: 'rename', fileId: first, name: 'Blocked' }, 403)
await override(null)
assert.equal(await count(first), 0)
assert.equal(await count(sibling), 1)
assert.ok(!(await artist.who()).documents.some(d => d.id === first))
assert.equal((await artist.who.image('/api/workspace?thumbnail=' + first + '&refresh=1')).status(), 404)
assert.ok(!(await feed(artist.who)).items.some(n => n.fileId === first))
await artist.who({ action: 'open', fileId: first, editor: 'desktop' }, 404)
await override('inherit')
assert.equal((await open(artist.who, first)).access, 'edit')
await override('viewer')
await grant(null)
assert.ok(!(await artist.who()).projects.some(p => p.id === sandbox))
await override('editor')
await lead.who({ action: 'move', fileId: first, projectId: localProject })
assert.equal((await open(artist.who, first)).access, 'view')
await open(lead.who, sibling)
await member({ ...promote, admin: false })
await lead.who({ action: 'open', fileId: sibling, editor: 'desktop' }, 404)
assert.equal(await count(sibling), 0)
assert.equal((await owner({ action: 'directory' })).users.filter(u => u.id === artist.id).length, 1)
await owner({ action: 'suspend', userId: artist.id, suspended: true })
assert.equal((await artist.who()).user, null)
assert.equal(await count(first), 0)
const signIn = { action: 'login', email: artist.email, password: artist.password }
await artist.who(signIn, 401)
await owner({ action: 'suspend', userId: artist.id, suspended: false })
await artist.who(signIn)
await member({ action: 'transfer', teamId: localTeam, userId: artist.id })
assert.equal((await artist.who()).teams.find(t => t.id === localTeam).owner, true)
await member(promote, 403)
await artist.who({ action: 'transfer', teamId: localTeam, userId })
assert.equal((await member()).teams.find(t => t.id === localTeam).owner, true)
console.log('Server and team administration, ownership, suspension, isolated design access and live revocations passed')
