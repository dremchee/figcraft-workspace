import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { failureReason, log, loggedRequest } from '../../server/src/log.ts'

test('only known operational error codes can reach logs', () => {
  const unexpected = Object.assign(new Error('private query'), { code: 'private value', name: 'another secret' })
  assert.equal(failureReason(unexpected), 'unknown')
  assert.equal(failureReason({ code: 'ENOENT' }), 'ENOENT')
  assert.equal(failureReason(new Error('database', { cause: { code: '40P01' } })), '40P01')
})

test('concurrent requests keep independent IDs and never forward raw errors or responses', async () => {
  const entries: string[] = []
  log.level = 4
  log.setReporters([{ log: entry => entries.push(JSON.stringify(entry)) }])
  const [read, failure] = await Promise.all([
    loggedRequest(async context => {
      context.action = 'thumbnail'
      return new Response('private image')
    }),
    loggedRequest(async context => {
      context.action = 'share'
      throw new Error('private parameters', { cause: { code: 'ECONNREFUSED' } })
    }),
  ])
  assert.equal(await read.text(), 'private image')
  assert.equal(failure.status, 502)
  assert.ok(!(await failure.text()).includes('private'))
  assert.notEqual(read.headers.get('x-request-id'), failure.headers.get('x-request-id'))
  assert.equal(entries.length, 2)
  assert.ok(!entries.join('').includes('private'))
  const entry = (res: Response) =>
    entries.map(line => JSON.parse(line)).find(row => row.args[1].requestId === res.headers.get('x-request-id'))
  assert.equal(entry(read).type, 'debug')
  assert.equal(entry(read).args[1].action, 'thumbnail')
  assert.equal(entry(failure).type, 'error')
  assert.equal(entry(failure).args[1].reason, 'ECONNREFUSED')
})
