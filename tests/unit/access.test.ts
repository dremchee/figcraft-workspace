import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { canEditFiles, canMoveFile, editorAccess, fileAccess, projectAccess } from '../../server/src/projects/access.ts'
import { command } from '../../shared/src/index.ts'

test('membership alone grants no project access and cannot override team ownership', () => {
  assert.equal(projectAccess(false, null), null)
  for (const grant of [null, 'commenter', 'viewer', 'editor'] as const) {
    assert.equal(projectAccess(true, grant), 'owner')
    assert.equal(projectAccess(false, grant), grant)
  }
})

test('every preview is read only and only managers may move a design between projects of one team', () => {
  const access = { owner: 'edit', admin: 'edit', viewer: 'view', editor: 'edit', commenter: 'comment' }
  for (const role of ['owner', 'admin', 'viewer', 'editor', 'commenter'] as const) {
    assert.equal(editorAccess(role, 'desktop'), access[role])
    assert.equal(editorAccess(role, 'preview'), 'view')
    assert.equal(canEditFiles(role), access[role] === 'edit')
    assert.equal(canMoveFile(role, 'a', 'b'), false)
    assert.equal(canMoveFile(role, 'a', 'a'), role === 'owner' || role === 'admin')
  }
})

test('the public open command cannot select permissions or a server', () => {
  const input = { action: 'open', fileId: '0123456789abcdef', editor: 'desktop' }
  assert.deepEqual(command.parse(input), input)
  assert.equal(command.safeParse({ ...input, editor: 'web' }).success, false)
  for (const field of ['role', 'server', 'access', 'token']) {
    assert.equal(command.safeParse({ ...input, [field]: 'custom' }).success, false)
  }
})

test('explicit file access overrides project roles, except for managers', () => {
  assert.equal(projectAccess(false, null, true), 'admin')
  for (const role of ['owner', 'admin', 'editor', 'commenter', 'viewer', null] as const) {
    assert.equal(fileAccess(role, undefined), role)
    for (const override of ['editor', 'commenter', 'viewer', null] as const) {
      assert.equal(fileAccess(role, override), role === 'owner' || role === 'admin' ? role : override)
    }
  }
})
