import type { FigcraftAccess } from '@workspace/shared'
import type { Invitations } from './ports.ts'

type Grant = { fileId: string; expiresAt: Date } & (
  { userId: string; sessionId: string; access: FigcraftAccess } | { guestId: string; access: 'view' }
)
type Receipt = Grant & { id: string }

// Persist a reference only. The token must stay out of both transaction callbacks.
export async function issueInvitation<T>(
  cli: Invitations,
  grant: Grant,
  commit: (receipt: Receipt) => Promise<T>,
  retry: (receipt: Receipt) => Promise<void>,
) {
  const expiry = Math.floor(grant.expiresAt.getTime() / 1000) * 1000
  if (!(expiry > Date.now())) throw Error('Invitation expired')
  const expiresAt = new Date(expiry)
  const expiresIso = expiresAt.toISOString().replace('.000Z', 'Z')
  const { fileId, access } = grant
  const { linkId, joinUrl } = await cli.createLink({
    figcraftFileId: fileId,
    access,
    expiresIso,
    label: 'guestId' in grant ? 'Guest' : 'Workspace',
  })
  const receipt = { ...grant, id: linkId, expiresAt }
  try {
    if (expiry <= Date.now()) throw Error('Invitation expired')
    const result = await commit(receipt)
    return { result, access, expiresAt: expiresIso, joinUrl }
  } catch (error) {
    await cli.revokeLink(fileId, linkId).catch(() => retry(receipt))
    throw error
  }
}
