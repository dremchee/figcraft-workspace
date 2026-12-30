import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Driver } from 'unstorage'
import fsLite from 'unstorage/drivers/fs-lite'

// Only the filename is passed to the driver. Postgres keeps the portable
// thumbnails/<filename> reference, independent of the storage root.
export function thumbnailDisk(base: string): Driver {
  const driver = fsLite({ base, noClear: true })
  return {
    ...driver,
    // Preserve atomic replacement and owner-only permissions for private files.
    async setItemRaw(key: string, value: Uint8Array) {
      await mkdir(base, { recursive: true, mode: 0o700 })
      const tmp = join(base, randomUUID() + '.tmp')
      try {
        await writeFile(tmp, value, { flag: 'wx', mode: 0o600, flush: true })
        await rename(tmp, join(base, key))
      } finally {
        await rm(tmp, { force: true })
      }
    },
    // Missing files are already gone. Surface other failures to the caller.
    removeItem: key => rm(join(base, key), { force: true }),
  }
}
