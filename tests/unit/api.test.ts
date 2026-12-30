import assert from 'node:assert/strict'
import { test, onTestFinished } from 'bun:test'
import { invite, refreshThumbnail, request, uploadArchive } from '../../client/src/api.ts'

function transport(send: (url: RequestInfo | URL, options?: RequestInit) => Promise<Response>) {
  const original = globalThis.fetch
  globalThis.fetch = send as typeof fetch
  onTestFinished(() => {
    globalThis.fetch = original
  })
}

test('catalog reads bypass caching and commands use JSON on the same origin', async () => {
  const calls: RequestInit[] = []
  transport(async (url, options) => {
    assert.equal(url, '/api/workspace')
    calls.push(options!)
    return Response.json(options?.body ? { access: 'view' } : { user: null })
  })
  assert.deepEqual(await request(), { user: null })
  assert.equal((await invite('0123456789abcdef', 'preview')).access, 'view')
  assert.equal(calls.length, 2)
  assert.equal(calls[0]?.cache, 'no-store')
  assert.equal(calls[0]?.body, undefined)
  assert.ok(calls[0]?.signal)
  assert.equal(calls[1]?.method, 'POST')
  assert.equal(new Headers(calls[1]?.headers).get('content-type'), 'application/json')
  assert.deepEqual(JSON.parse(String(calls[1]?.body)), {
    action: 'open',
    fileId: '0123456789abcdef',
    editor: 'preview',
  })
})

test('login and guest failures stay on the page, expired member sessions trigger a reload', async () => {
  let reloads = 0
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: {
      reload() {
        reloads++
      },
    },
  })
  onTestFinished(() => {
    if (original) Object.defineProperty(globalThis, 'location', original)
    else Reflect.deleteProperty(globalThis, 'location')
  })
  transport(async () => Response.json({ error: 'Ошибка входа' }, { status: 401 }))
  await assert.rejects(
    request({ action: 'login', email: 'user@example.test', password: 'sample-password' }),
    /Ошибка входа/,
  )
  await assert.rejects(request({ action: 'guest', token: 'test' }), /Ошибка входа/)
  assert.equal(reloads, 0)
  await assert.rejects(request({ action: 'logout' }), /Ошибка входа/)
  assert.equal(reloads, 1)
})

test('no retries for transient errors, no raw error page or request details in messages', async () => {
  let calls = 0
  transport(async () => {
    calls++
    return new Response('<html>gateway detail</html>', { status: 503 })
  })
  await assert.rejects(request(), { message: 'Action failed' })
  await assert.rejects(request({ action: 'guest', token: 'private' }), { message: 'Action failed' })
  assert.equal(calls, 2)
})

test('thumbnail refresh keeps its cancellation signal and distinguishes lost access from a temporary failure', async () => {
  const controller = new AbortController()
  let status = 200
  transport(async (url, options) => {
    assert.equal(url, '/api/workspace?thumbnail=123&refresh=1')
    assert.equal(options?.signal, controller.signal)
    return Response.json({ thumbnail: '/image' }, { status })
  })
  const refresh = () => refreshThumbnail('123', controller.signal)
  assert.equal(await refresh(), '/image')
  for (status of [401, 403, 404]) assert.equal(await refresh(), null)
  status = 502
  await assert.rejects(refresh())
})

test('malformed success response and network timeout are actionable failures', async () => {
  let timeout = false
  transport(async () => {
    if (timeout) throw new DOMException('Internal details', 'TimeoutError')
    return new Response('<html>not an API</html>')
  })
  await assert.rejects(request(), /Invalid server response/)
  timeout = true
  await assert.rejects(request(), /timed out/)
})

test('a cancelled upload does not start a request', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    uploadArchive(new File([], 'empty.figcraft'), 'test', () => assert.fail(), controller.signal),
    { message: 'Upload cancelled' },
  )
})

test('multipart uploads report progress, propagate API errors and abort in flight', async () => {
  const controller = new AbortController()
  const file = new File(['mock'], 'example.figcraft')
  const progress: number[] = []
  const payloads: Promise<string>[] = []
  let attempts = 0
  class Upload {
    upload = { onprogress: (_event: unknown) => {}, onload: () => {} }
    status = 409
    responseText = JSON.stringify({ error: 'Дубликат макета' })
    onabort!: () => void
    onloadend!: () => void
    onload!: () => void
    open(method: string, url: string) {
      assert.equal(method, 'POST')
      assert.equal(url, '/api/workspace')
    }
    send(data: FormData) {
      attempts++
      assert.equal(data.get('projectId'), 'project')
      const uploaded = data.get('file')
      assert.ok(uploaded instanceof File)
      assert.equal(uploaded.name, file.name)
      assert.equal(uploaded.size, file.size)
      payloads.push(uploaded.text())
      this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 4 })
      if (attempts === 2) return controller.abort()
      this.upload.onload()
      this.onload()
      this.onloadend()
    }
    abort() {
      this.onabort()
      this.onloadend()
    }
  }
  Object.defineProperty(globalThis, 'XMLHttpRequest', { value: Upload, configurable: true })
  onTestFinished(() => {
    Reflect.deleteProperty(globalThis, 'XMLHttpRequest')
  })
  const upload = () => uploadArchive(file, 'project', n => progress.push(n), controller.signal)
  await assert.rejects(upload(), { message: 'Дубликат макета' })
  await assert.rejects(upload(), { message: 'Upload cancelled' })
  assert.deepEqual(await Promise.all(payloads), ['mock', 'mock'])
  assert.deepEqual(progress, [25, 100, 25])
  assert.equal(attempts, 2)
})

test('recognized API error codes take precedence over fallback text', async () => {
  transport(async () => Response.json({ code: 'errors.accessDenied', error: 'fallback' }, { status: 403 }))
  await assert.rejects(request(), { message: 'Insufficient permissions' })
})
