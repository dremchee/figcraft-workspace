import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, inArray, isNull, sql, type SQL } from 'drizzle-orm'
import type { Editor } from '@workspace/shared'
import { db, locked, origin, type Tx } from '../db/index.ts'
import { documents, guests, links, recent, type LinkRow } from '../db/schema.ts'
import { createCliBridge } from '../adapters/figcraft/bridge.ts'
import { failureReason, log } from '../log.ts'
import { editorAccess } from '../projects/access.ts'
import { issueInvitation } from '../sessions/open.ts'
import { revokePending } from '../sessions/revoke.ts'
import { authorized, documentAccess, missing, type Actor } from './access.ts'

export const cli = createCliBridge({
  binPath: '/opt/figcraft-server',
  dataDir: '/state/figcraft',
  wsPublicUrl: origin.replace(/^http/, 'ws') + '/ws/',
})
export const digest = (token: string | Uint8Array) => createHash('sha256').update(token).digest('hex')
export const secret = () => randomBytes(32).toString('base64url')
export const deadline = (hours: number) => new Date(Date.now() + hours * 3600000)

export function mark(tx: Tx, condition: SQL | undefined) {
  if (!condition) throw Error('Missing revocation scope')
  return tx.update(links).set({ pending: true }).where(condition)
}

let draining: Promise<void> | undefined
export async function drain() {
  if (draining) await draining
  if (draining) return draining
  draining = sweep().finally(() => {
    draining = undefined
  })
  await draining
}

async function sweep() {
  // FigCraft keeps active clients connected even after an invite expires.
  await db.update(links).set({ pending: true }).where(sql`
    not ${links.pending} and (
      (${links.guestId} is null and not exists
        (select 1 from "session" s where s.id = ${links.sessionId} and s."expiresAt" > now()))
      or (${links.guestId} is not null and not exists
        (select 1 from guest_passes g where g.id = ${links.guestId} and g."revokedAt" is null and g."expiresAt" > now()))
    )`)
  const pending = await db.select({ fileId: links.fileId, id: links.id }).from(links).where(eq(links.pending, true))
  const remaining = await revokePending(cli, pending, async ids => {
    await db.delete(links).where(and(eq(links.pending, true), inArray(links.id, ids)))
  })
  if (remaining) log.warn('revocation.pending', { pending: remaining })
}

const retry = () => {
  drain().catch(error => log.warn('revocation.retry_failed', { reason: failureReason(error) }))
}
retry()
setInterval(retry, 15000).unref()

async function queueRetry(row: LinkRow) {
  await db
    .insert(links)
    .values({ ...row, pending: true })
    .onConflictDoUpdate({
      target: links.id,
      set: { pending: true },
    })
}

export async function open(actor: Actor, fileId: string, editor: Editor) {
  const grant = await authorized(actor, tx => documentAccess(tx, actor, fileId))
  const { userId, sessionId } = actor
  const ticket = await issueInvitation(
    cli,
    {
      fileId,
      userId,
      sessionId,
      access: editorAccess(grant.role, editor),
      expiresAt: deadline(1),
    },
    receipt =>
      authorized(actor, async tx => {
        const current = await documentAccess(tx, actor, fileId)
        if (current.projectId !== grant.projectId || current.role !== grant.role) return missing()
        await tx.insert(links).values(receipt)
        await tx
          .insert(recent)
          .values({ userId, fileId })
          .onConflictDoUpdate({
            target: [recent.userId, recent.fileId],
            set: { openedAt: new Date() },
          })
      }),
    queueRetry,
  )
  return { access: ticket.access, expiresAt: ticket.expiresAt, joinUrl: ticket.joinUrl }
}

export async function guest(token: string) {
  const hash = digest(token)
  const valid = () => and(eq(guests.digest, hash), isNull(guests.revokedAt), gt(guests.expiresAt, new Date()))
  const [pass] = await db.select().from(guests).where(valid())
  if (!pass) return missing()
  const ticket = await issueInvitation(
    cli,
    {
      guestId: pass.id,
      fileId: pass.fileId,
      access: 'view',
      expiresAt: pass.expiresAt,
    },
    receipt =>
      locked(async tx => {
        const [doc] = await tx
          .select({ name: documents.name })
          .from(guests)
          .innerJoin(documents, eq(guests.fileId, documents.id))
          .where(and(valid(), eq(guests.id, pass.id), eq(guests.fileId, pass.fileId)))
        if (!doc) return missing()
        await tx.insert(links).values(receipt)
        return doc.name
      }),
    queueRetry,
  )
  return { name: ticket.result, access: ticket.access, expiresAt: ticket.expiresAt, joinUrl: ticket.joinUrl }
}
