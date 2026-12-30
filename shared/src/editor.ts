import { z } from 'zod'

export const editor = z.enum(['web', 'desktop', 'preview'])
export type Editor = z.infer<typeof editor>

export function readInvitation(value: string) {
  const invalid = () => Error('Invalid FigCraft invitation')
  if (!/^figcraft:\/\/join\?[^#\s]+$/.test(value)) throw invalid()
  const url = URL.parse(value)
  if (!url) throw invalid()
  const single = (key: string) => {
    const values = url.searchParams.getAll(key)
    if (values.length !== 1 || !values[0]) throw invalid()
    return values[0]
  }
  const file = single('file')
  const token = single('token')
  if (!/^[0-9a-f]{16}$/.test(file) || !/^[\w-]+$/.test(token)) throw invalid()
  return { file, token }
}

const viewers = { web: '/figcraft/', preview: '/figcraft/embed' }

export function editorDestination(target: Editor, invitation: string) {
  readInvitation(invitation)
  if (target === 'desktop') return invitation
  // Fragments stay local to the browser.
  return viewers[target] + '#join=' + encodeURIComponent(invitation)
}
