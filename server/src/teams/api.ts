import { fail } from '../errors.ts'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { command } from '@workspace/shared'
import type { RequestContext } from '../log.ts'
import { auth, db, locked, origin } from '../db/index.ts'
import { links, session, user } from '../db/schema.ts'
import { checkMultipartLength, checkUpload, checkUploadSize, importName, InvalidArchive } from '../documents/files.ts'
import { ImportBusy, SnapshotTooLarge } from '../adapters/figcraft/bridge.ts'
import { catalog, Failure, thumbnail, type Actor } from './access.ts'
import { inbox, readNotifications } from './notifications.ts'
import { create } from './create.ts'
import { change, lookup, register } from './manage.ts'
import { drain, guest, mark, open } from './links.ts'

function cookies(result: Response, body: object) {
  const response = Response.json(body)
  for (const cookie of result.headers.getSetCookie()) response.headers.append('Set-Cookie', cookie)
  return response
}

const attempts = new Map<string, { count: number; until: number }>()
async function login(email: string, password: string, headers: Headers) {
  const now = Date.now()
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key)
  const entry = attempts.get(email) ?? { count: 0, until: now + 60_000 }
  if (++entry.count > 10 || attempts.size > 2000) throw new Failure(429, 'errors.rateLimit')
  attempts.set(email, entry)
  const response = await auth.api.signInEmail({ body: { email, password }, headers, asResponse: true })
  if (!response.ok) throw new Failure(401, 'errors.credentials')
  const [account] = await db.select({ id: user.id, suspended: user.suspended }).from(user).where(eq(user.email, email))
  if (!account || account.suspended) {
    if (account) await db.delete(session).where(eq(session.userId, account.id))
    throw new Failure(401, 'errors.credentials')
  }
  attempts.delete(email)
  return cookies(response, { ok: true })
}
async function logout(actor: Actor, headers: Headers) {
  const response = await auth.api.signOut({ headers, asResponse: true })
  await locked(async tx => {
    await tx.delete(session).where(eq(session.id, actor.sessionId))
    await mark(tx, eq(links.sessionId, actor.sessionId))
  })
  await drain()
  const pending = await db.select({ id: links.id }).from(links).where(eq(links.sessionId, actor.sessionId))
  return cookies(response, { pending: pending.length })
}
async function dispatch(req: Request, context: RequestContext) {
  if (req.method !== 'GET' && (req.method !== 'POST' || req.headers.get('origin') !== origin)) {
    throw new Failure(403, 'errors.rejected')
  }
  const current = await auth.api.getSession({ headers: req.headers })
  const actor = current && {
    userId: current.user.id,
    email: current.user.email,
    name: current.user.name,
    sessionId: current.session.id,
  }
  if (req.method === 'GET') {
    const params = new URL(req.url).searchParams
    if (params.has('notifications')) {
      context.action = 'notifications'
      if (!actor) throw new Failure(401, 'errors.signIn')
      return inbox(actor, params.get('notifications') === 'list')
    }
    const id = params.get('thumbnail')
    const refresh = params.get('refresh') === '1'
    context.action = id === null ? 'catalog' : refresh ? 'refresh' : 'thumbnail'
    if (id === null) return actor ? catalog(actor) : { user: null }
    if (!actor) throw new Failure(401, 'errors.signIn')
    return thumbnail(actor, id, refresh)
  }
  const content = req.headers.get('content-type') || ''
  if (content.startsWith('multipart/form-data')) {
    context.action = 'import'
    if (!actor) throw new Failure(401, 'errors.signIn')
    checkMultipartLength(req.headers.get('content-length'))
    const form = await req.formData()
    const file = form.get('file')
    const projectId = z.uuid().parse(form.get('projectId'))
    if (!(file instanceof File) || !/\.figcraft$/i.test(file.name)) throw new Failure(400, 'errors.extension')
    checkUploadSize(file.size)
    const bytes = new Uint8Array(await file.arrayBuffer())
    checkUpload(bytes)
    return create(actor, projectId, importName(file.name), bytes)
  }
  if (!content.startsWith('application/json') || Number(req.headers.get('content-length')) > 8192) {
    throw new Failure(400, 'errors.format')
  }
  const data = command.parse(await req.json())
  context.action = data.action
  if (data.action === 'open') context.editor = data.editor
  if (data.action === 'lookup') return lookup(data.token)
  if (data.action === 'guest') return guest(data.token)
  if (data.action === 'login' || data.action === 'register') {
    if (actor) throw new Failure(409, 'errors.signOut')
    const email = data.action === 'login' ? data.email : await register(data)
    return login(email, data.password, req.headers)
  }
  if (!actor) throw new Failure(401, 'errors.signIn')
  if (data.action === 'readNotifications') return readNotifications(actor, data.ids)
  if (data.action === 'logout') return logout(actor, req.headers)
  if (data.action === 'create') return create(actor, data.projectId, data.name)
  if (data.action === 'open') return open(actor, data.fileId, data.editor)
  const result = await change(actor, data)
  if (
    ['admin', 'transfer', 'fileRole', 'suspend', 'remove', 'role', 'move', 'disconnect', 'unshare'].includes(
      data.action,
    )
  )
    await drain()
  return result
}

export async function api(req: Request, context: RequestContext) {
  try {
    const result = await dispatch(req, context)
    return result instanceof Response ? result : Response.json(result)
  } catch (e) {
    if (e instanceof Failure) return fail(e.status, e.code)
    if (e instanceof SyntaxError || e instanceof z.ZodError) return fail(400, 'errors.input')
    if (e instanceof ImportBusy) return fail(429, 'errors.importBusy')
    if (e instanceof SnapshotTooLarge) return fail(413, 'errors.snapshot')
    if (e instanceof RangeError) return fail(413, 'errors.size')
    if (e instanceof InvalidArchive) return fail(400, 'errors.archive')
    const code = (e as { cause?: { code?: string } })?.cause?.code
    if (code === '23505') return fail(409, 'errors.duplicate')
    throw e
  }
}
