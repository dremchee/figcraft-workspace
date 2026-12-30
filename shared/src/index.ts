import { z } from 'zod'
export * from './roles.ts'
export * from './workspace.ts'
export { editorDestination, readInvitation, type Editor } from './editor.ts'
export const serviceHealth = z.strictObject({ status: z.literal('ok') })
