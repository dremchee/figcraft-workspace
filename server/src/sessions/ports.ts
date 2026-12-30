import type { FigcraftAccess } from '@workspace/shared'

export type CreateLink = {
  figcraftFileId: string
  access: FigcraftAccess
  label: 'Guest' | 'Workspace'
  expiresIso: string
}

export interface Invitations {
  createLink(request: CreateLink): Promise<{ linkId: string; joinUrl: string }>
  revokeLink(fileId: string, id: string): Promise<void>
}
