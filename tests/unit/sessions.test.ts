import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { issueInvitation } from '../../server/src/sessions/open.ts'
import { revokePending } from '../../server/src/sessions/revoke.ts'
import type { Invitations } from '../../server/src/sessions/ports.ts'
import { editorDestination } from '../../shared/src/index.ts'

const fileId = '1234567890abcdef'
const joinUrl = 'figcraft://join?server=wss://example.test/ws/&file=' + fileId + '&token=private'
const expiresAt = new Date(Date.now() + 600_000)
const team = { fileId, access: 'comment', sessionId: 'session', userId: 'member', expiresAt } as const
const guest = { fileId, access: 'view', guestId: 'pass', expiresAt } as const
const unexpected = async () => assert.fail('Unexpected callback')

test('a ticket is delivered only after a token-free receipt is committed', async () => {
  for (const grant of [team, guest]) {
    const cli: Invitations = {
      async createLink(request) {
        assert.equal(request.access, grant.access)
        assert.equal(request.label, grant === guest ? 'Guest' : 'Workspace')
        assert.equal(Date.parse(request.expiresIso), Math.floor(+expiresAt / 1000) * 1000)
        return { linkId: 'issued', joinUrl }
      },
      revokeLink: unexpected,
    }
    const output = await issueInvitation(
      cli,
      grant,
      async receipt => {
        assert.deepEqual(receipt, { ...grant, id: 'issued', expiresAt: new Date(Math.floor(+expiresAt / 1000) * 1000) })
        return 'committed'
      },
      unexpected,
    )
    assert.equal(output.result, 'committed')
    assert.equal(output.joinUrl, joinUrl)
  }
})

test('expired passes never reach FigCraft', async () => {
  const cli = { createLink: unexpected, revokeLink: unexpected }
  await assert.rejects(issueInvitation(cli, { ...guest, expiresAt: new Date(0) }, unexpected, unexpected), /expired/)
})

test('losing authorization while the CLI is running revokes the ticket or queues a durable retry', async () => {
  for (const offline of [true, false]) {
    const actions: string[] = []
    const cli: Invitations = {
      async createLink() {
        return { linkId: 'unused', joinUrl }
      },
      async revokeLink(file, id) {
        actions.push(file, id)
        if (offline) throw Error('unavailable')
      },
    }
    await assert.rejects(
      issueInvitation(
        cli,
        team,
        async () => {
          throw Error('grant changed')
        },
        async receipt => {
          actions.push('retry', receipt.id)
        },
      ),
      /grant changed/,
    )
    assert.deepEqual(actions, offline ? [fileId, 'unused', 'retry', 'unused'] : [fileId, 'unused'])
  }
})

test('acknowledge only confirmed revocations in bounded batches', async () => {
  const rows = Array.from({ length: 130 }, (_, i) => ({ id: String(i), fileId }))
  const batches: string[][] = []
  const pending = await revokePending(
    {
      async revokeLink(_, id) {
        if (id === '2') throw Error('busy')
      },
    },
    rows,
    async batch => {
      batches.push(batch)
    },
  )
  assert.equal(pending, 1)
  assert.deepEqual(
    batches.map(batch => batch.length),
    [63, 64, 2],
  )
  assert.deepEqual(
    batches.flat(),
    rows.map(row => row.id).filter(id => id !== '2'),
  )
})

test('desktop opens the deep link and browser URLs carry the ticket only in a fragment', () => {
  assert.equal(editorDestination('desktop', joinUrl), joinUrl)
  for (const target of ['web', 'preview'] as const) {
    const url = new URL(editorDestination(target, joinUrl), 'https://app.test')
    assert.equal(url.pathname, target === 'web' ? '/figcraft/' : '/figcraft/embed')
    assert.equal(url.search, '')
    assert.equal(new URLSearchParams(url.hash.slice(1)).get('join'), joinUrl)
  }
  assert.throws(() => editorDestination('desktop', joinUrl.replace('figcraft:', 'https:')))
})
