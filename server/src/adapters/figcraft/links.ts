import { readInvitation, type FigcraftAccess } from '@workspace/shared'

const loopback = new Set(['[::1]', '127.0.0.1', 'localhost'])
const linkHeader = /^New (view|comment|edit) link ([0-9a-f]{16}) for file ([0-9a-f]{16}):$/

// Parse the configured origin once. Never route a client via a host from stdout.
export function publicEndpoint(input: string): string {
  const url = URL.parse(input)
  if (
    url &&
    /^wss?:\/\//i.test(input) &&
    !url.username &&
    !url.password &&
    !/[?#\\\s]/.test(input) &&
    /^\/[\w./~-]*$/.test(url.pathname) &&
    (url.protocol === 'wss:' || (url.protocol === 'ws:' && loopback.has(url.hostname)))
  ) {
    return url.href
  }
  throw Error('Invalid public FigCraft WebSocket endpoint')
}

export function checkedId(value: string) {
  if (!/^[a-f0-9]{16}$/.test(value)) throw Error('Invalid FigCraft identifier')
  return value
}

// Keep the resource ID available for rollback even if the remaining lines
// cannot be decoded. Protocol output can include secrets and is never logged.
export function publishedId(output: string) {
  const id = /^Added file ([0-9a-f]{16})\b/.exec(output)?.[1]
  if (!id) throw Error('Missing publication ID')
  return id
}

export function initialLinks(fileId: string, output: string) {
  const ids = new Set<string>()
  const required = new Set(['edit', 'view'])
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith('New ')) continue
    const match = linkHeader.exec(line)
    if (!match || match[3] !== fileId || !required.delete(match[1]!)) throw Error('Invalid publication links')
    ids.add(match[2]!)
  }
  if (ids.size !== 2) throw Error('Incomplete publication')
  return ids
}

export function issuedLink(output: string, fileId: string) {
  const [header = '', invitation] = output.split(/\r?\n/, 2)
  const match = linkHeader.exec(header)
  if (!match || match[3] !== fileId) throw Error('Missing invitation ID')
  return { linkId: match[2]!, role: match[1], invitation: invitation?.trim() }
}

export function clientLink(
  issued: ReturnType<typeof issuedLink>,
  expected: FigcraftAccess,
  server: string,
  file: string,
) {
  const { invitation, role } = issued
  if (!invitation || role !== expected) throw Error('Unexpected invitation')
  const parsed = readInvitation(invitation)
  if (parsed.file !== file) throw Error('Unexpected invitation file')
  return 'figcraft://join?' + new URLSearchParams({ server, ...parsed })
}
