import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { designName } from '@workspace/shared'
import { checkUpload } from '../../documents/files.ts'
import type { CreateLink } from '../../sessions/ports.ts'
import { buildBlankFigcraftArchive } from './blank.ts'
import { checkedId, clientLink, initialLinks, issuedLink, publicEndpoint, publishedId } from './links.ts'

export class SnapshotTooLarge extends Error {}
export class ImportBusy extends Error {}
class FigcraftCommandError extends Error {
  readonly code = 'FIGCRAFT_CLI'
}

type Settings = { binPath: string; dataDir: string; wsPublicUrl: string }
type Operation = 'files add' | 'files remove' | 'links create' | 'links revoke'
type Run = (operation: Operation, ...args: string[]) => Promise<string>
const execute = promisify(execFile)

export function createCliBridge({ binPath, dataDir, wsPublicUrl }: Settings) {
  const server = publicEndpoint(wsPublicUrl)
  const flags = ['--data', dataDir, '--public-url', server]
  return figcraftCommands(server, async (operation, ...args) => {
    try {
      const command = [...flags, ...operation.split(' '), ...args]
      const result = await execute(binPath, command, { timeout: 120_000, maxBuffer: 256 * 1024 })
      return result.stdout
    } catch (e) {
      // Only a definitive CLI reply qualifies as a completed retry.
      const stderr = e instanceof Error && 'stderr' in e && typeof e.stderr === 'string' ? e.stderr.trim() : ''
      if (operation === 'links revoke' && stderr === 'figcraft-server: that file has no such link') return ''
      if (
        operation === 'files add' &&
        /message too large|this server keeps files up to|materialized memory budget/i.test(stderr)
      ) {
        throw new SnapshotTooLarge()
      }
      throw new FigcraftCommandError('FigCraft command failed (' + operation + ')')
    }
  })
}

export function figcraftCommands(server: string, run: Run) {
  let importing = false
  async function revokeLink(file: string, link: string) {
    await run('links revoke', checkedId(file), checkedId(link))
  }
  async function removeFile(file: string) {
    await run('files remove', checkedId(file))
  }
  async function publish(title: string, archive: Uint8Array) {
    const dir = await mkdtemp(join(tmpdir(), 'workspace-'))
    const path = join(dir, 'design.figcraft')
    let file: string | undefined
    try {
      try {
        await writeFile(path, archive, { mode: 0o600 })
        const output = await run('files add', path, '--name', title)
        file = publishedId(output)
        for (const id of initialLinks(file, output)) await revokeLink(file, id)
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
      return file
    } catch (error) {
      if (file) await removeFile(file)
      throw error
    }
  }
  return {
    addBlankFile(name: string) {
      const title = designName.parse(name)
      return publish(title, buildBlankFigcraftArchive(title))
    },
    async addArchiveFile(name: string, archive: Uint8Array) {
      checkUpload(archive)
      // Even small archives can expand into very large collaboration snapshots.
      if (importing) throw new ImportBusy()
      importing = true
      try {
        return await publish(designName.parse(name), archive)
      } finally {
        importing = false
      }
    },
    removeFile,
    revokeLink,
    async createLink({ figcraftFileId, access, label, expiresIso }: CreateLink) {
      const file = checkedId(figcraftFileId)
      const output = await run('links create', file, '--access', access, '--expires', expiresIso, '--label', label)
      const issued = issuedLink(output, file)
      try {
        return { linkId: issued.linkId, joinUrl: clientLink(issued, access, server, file) }
      } catch (error) {
        await revokeLink(file, issued.linkId)
        throw error
      }
    },
  }
}
