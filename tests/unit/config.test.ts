import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { loadWorkspaceConfig, secret } from '../../server/src/config.ts'

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-config-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return join(dir, 'workspace.config.json')
}

test('environment overrides individual JSON settings and preserves nested defaults', async t => {
  const file = await fixture(t)
  await writeFile(
    file,
    JSON.stringify({
      origin: 'https://design.example.org/',
      ownerEmail: 'Owner@Example.org',
      logLevel: 1,
      postgres: { host: 'postgres.local', port: 5433 },
    }),
  )
  const base = await loadWorkspaceConfig({ WORKSPACE_CONFIG: file })
  assert.equal(base.origin, 'https://design.example.org')
  assert.equal(base.ownerEmail, 'owner@example.org')
  assert.equal(base.logLevel, 1)
  const config = await loadWorkspaceConfig({
    WORKSPACE_CONFIG: file,
    WORKSPACE_ORIGIN: 'http://127.0.0.1:4182',
    CONSOLA_LEVEL: '0',
    OWNER_EMAIL: 'admin@example.org',
    PGHOST: 'test-db',
  })
  assert.equal(config.origin, 'http://127.0.0.1:4182')
  assert.equal(config.logLevel, 0)
  assert.equal(config.ownerEmail, 'admin@example.org')
  assert.deepEqual(config.postgres, { host: 'test-db', port: 5433, user: 'workspace', database: 'workspace' })
})

test('environment-only startup keeps secrets out of the settings', async () => {
  const config = await loadWorkspaceConfig({
    WORKSPACE_ORIGIN: 'http://localhost:4180',
    PGPASSWORD: 'private',
    BETTER_AUTH_SECRET: 'private',
    PGPORT: '5434',
    PGUSER: 'user',
    PGDATABASE: 'catalog',
  })
  assert.equal(config.origin, 'http://localhost:4180')
  assert.deepEqual(config.postgres, { host: 'db', port: 5434, user: 'user', database: 'catalog' })
  assert.ok(!JSON.stringify(config).includes('private'))
})

test('reject invalid origins, invalid environment values and malformed configuration without leaking input', async t => {
  for (const value of [
    'http://example.org',
    'https://name:secret@example.org',
    'https://example.org/view',
    'https://example.org?token=secret',
    'https://example.org/#secret',
    'file:///etc',
  ]) {
    await assert.rejects(loadWorkspaceConfig({ WORKSPACE_ORIGIN: value }), /configuration: origin$/)
  }
  await assert.rejects(loadWorkspaceConfig({ CONSOLA_LEVEL: 'verbose' }), /logLevel/)
  await assert.rejects(loadWorkspaceConfig({ PGPORT: '65536' }), /postgres.port/)
  const file = await fixture(t)
  const load = () => loadWorkspaceConfig({ WORKSPACE_CONFIG: file })
  await assert.rejects(load(), /Cannot read/)
  await assert.rejects(loadWorkspaceConfig({ WORKSPACE_CONFIG: file + '.js' }), /JSON file/)
  await writeFile(file, '{"secret": unquoted}')
  await assert.rejects(load(), { message: 'Cannot read Workspace JSON configuration' })
  for (const bad of [
    { postgres: 2 },
    { postgres: { port: null } },
    { postgres: { password: 'secret' } },
    { extends: './other.json' },
    { loglevel: 4 },
  ]) {
    await writeFile(file, JSON.stringify({ origin: 'https://design.example.org', ...bad }))
    await assert.rejects(load(), /configuration: (root|postgres|postgres.port)$/)
  }
})

test('secret files take precedence and fail closed when empty or missing', async t => {
  const file = await fixture(t)
  const env = { PGPASSWORD: 'fallback', PGPASSWORD_FILE: file }
  assert.equal(secret('PGPASSWORD', { PGPASSWORD: 'fallback' }), 'fallback')
  assert.throws(() => secret('PGPASSWORD', env), /Cannot read PGPASSWORD_FILE/)
  await writeFile(file, '  \n')
  assert.throws(() => secret('PGPASSWORD', env), /Missing PGPASSWORD/)
  await writeFile(file, 'mounted\n')
  assert.equal(secret('PGPASSWORD', env), 'mounted')
  assert.equal(secret('OWNER_PASSWORD', { OWNER_PASSWORD_FILE: file }), 'mounted')
})
