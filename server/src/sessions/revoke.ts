import type { Invitations } from './ports.ts'

type Pending = { fileId: string; id: string }

// Acknowledge only successful operations, in bounded batches. Replaying a
// successful CLI revoke after an interrupted DB transaction is safe.
export async function revokePending(
  cli: Pick<Invitations, 'revokeLink'>,
  rows: readonly Pending[],
  acknowledge: (ids: string[]) => Promise<void>,
) {
  const batchSize = 64
  let pending = 0
  for (let i = 0; i < rows.length; i += batchSize) {
    const confirmed: string[] = []
    for (const { fileId, id } of rows.slice(i, i + batchSize)) {
      try {
        await cli.revokeLink(fileId, id)
        confirmed.push(id)
      } catch {
        pending++
      }
    }
    if (confirmed.length) await acknowledge(confirmed)
  }
  return pending
}
