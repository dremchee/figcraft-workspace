import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, onTestFinished } from 'bun:test'
import { createCliBridge } from '../../server/src/adapters/figcraft/bridge.ts'

test.skipIf(!process.env.FIGCRAFT_SERVER_BIN)(
  'official CLI creates a document, revokes default links and issues all three roles',
  async () => {
    const binPath = process.env.FIGCRAFT_SERVER_BIN
    assert.ok(binPath, 'Set FIGCRAFT_SERVER_BIN to the 0.21.0 executable')
    const dataDir = await mkdtemp(join(tmpdir(), 'workspace-cli-'))
    onTestFinished(() => rm(dataDir, { recursive: true }))
    const wsPublicUrl = 'wss://workspace.invalid/ws/'
    const cli = createCliBridge({ binPath, dataDir, wsPublicUrl })
    const figcraftFileId = await cli.addBlankFile('Тест Workspace')
    assert.match(figcraftFileId, /^[0-9a-f]{16}$/)
    const countLinks = () => {
      const list = execFileSync(binPath, ['--data', dataDir, 'links', 'list', figcraftFileId], {
        encoding: 'utf8',
        timeout: 30_000,
      })
      return list.match(/^[a-f0-9]+\s+(edit|comment|view)\s/gm)?.length ?? 0
    }
    assert.equal(countLinks(), 0)
    const expiresIso = new Date(Date.now() + 3600000).toISOString().replace(/\.\d{3}Z$/, 'Z')
    for (const access of ['view', 'comment', 'edit'] as const) {
      const { joinUrl, linkId } = await cli.createLink({ figcraftFileId, access, label: 'Workspace', expiresIso })
      const link = new URL(joinUrl)
      assert.equal(link.searchParams.get('server'), wsPublicUrl)
      assert.equal(link.searchParams.get('file'), figcraftFileId)
      assert.ok(link.searchParams.get('token'))
      assert.equal(countLinks(), 1)
      await cli.revokeLink(figcraftFileId, linkId)
      await cli.revokeLink(figcraftFileId, linkId) // Retry after a lost database acknowledgement.
      assert.equal(countLinks(), 0)
    }
    await cli.removeFile(figcraftFileId)
  },
)
