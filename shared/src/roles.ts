import { z } from 'zod'

export const projectRole = z.enum(['viewer', 'commenter', 'editor'])
export type ProjectRole = z.infer<typeof projectRole>
export type FigcraftAccess = 'view' | 'comment' | 'edit'

export const designName = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\p{Cc}]+$/u)
