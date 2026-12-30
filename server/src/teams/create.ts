import { and, eq, or, sql } from 'drizzle-orm'
import { archiveThumbnail, discardThumbnail, saveThumbnail } from '../documents/thumbnails.ts'
import { documents } from '../db/schema.ts'
import { canEditFiles } from '../projects/access.ts'
import { authorized, denied, Failure, permission, type Actor } from './access.ts'
import { cli, digest } from './links.ts'

export async function create(actor: Actor, projectId: string, name: string, bytes?: Uint8Array) {
  const fingerprint = bytes ? digest(bytes) : null
  await authorized(actor, async tx => {
    if (!canEditFiles((await permission(tx, actor, projectId)).role)) denied()
    const [existing] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.projectId, projectId),
          or(
            sql`lower(${documents.name}) = lower(${name})`,
            fingerprint ? eq(documents.fingerprint, fingerprint) : undefined,
          ),
        ),
      )
    if (existing) throw new Failure(409, 'errors.duplicate')
  })
  const id = bytes ? await cli.addArchiveFile(name, bytes) : await cli.addBlankFile(name)
  let thumbnailPath: string | null = null
  try {
    const preview = bytes && archiveThumbnail(bytes)
    if (preview) thumbnailPath = await saveThumbnail(id, preview)
    await authorized(actor, async tx => {
      if (!canEditFiles((await permission(tx, actor, projectId)).role)) denied()
      await tx.insert(documents).values({ id, name, projectId, fingerprint, bytes: bytes?.byteLength, thumbnailPath })
    })
    return { id }
  } catch (error) {
    await Promise.all([cli.removeFile(id), thumbnailPath && discardThumbnail(id, thumbnailPath)])
    throw error
  }
}
