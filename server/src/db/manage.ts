import { en } from '@workspace/shared/i18n'
import { accessSync, constants, existsSync, readFileSync } from 'node:fs'
import { eq, like } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { secret } from '../config.ts'
import { config } from '../runtime.ts'
import { migrateThumbnail } from '../documents/thumbnails.ts'
import { failureReason, log } from '../log.ts'
import { auth, db, locked, pool } from './index.ts'
import { documents, links, projects, setup, teams, user } from './schema.ts'

interface Legacy {
  docs: { id: string; name: string; importedAt: string; thumbnail: string | null }[]
  links: { fileId: string; linkId: string; access: string; expiresIso: string }[]
}

async function migrateDatabase() {
  await migrate(db, { migrationsFolder: '/app/drizzle' })
  // Run on existing installations too. Commit each path only after the file is in place.
  for (;;) {
    const migrated = await locked(async tx => {
      const rows = await tx
        .select({ id: documents.id, data: documents.thumbnailPath })
        .from(documents)
        .where(like(documents.thumbnailPath, 'data:%'))
        .limit(10)
      for (const { id, data } of rows) {
        const thumbnailPath = await migrateThumbnail(id, data!)
        await tx.update(documents).set({ thumbnailPath }).where(eq(documents.id, id))
      }
      return rows.length
    })
    if (!migrated) break
  }
}

async function initialize() {
  await migrateDatabase()
  await locked(async tx => {
    if ((await tx.select().from(setup).where(eq(setup.key, 'owner'))).length) return
    const email = config.ownerEmail
    let [owner] = await tx.select().from(user).where(eq(user.email, email))
    if (!owner) {
      const password = secret('OWNER_PASSWORD')
      await auth.api.signUpEmail({ body: { name: en['role.owner'], email, password } })
      ;[owner] = await tx.select().from(user).where(eq(user.email, email))
    }
    if (!owner) throw Error('Owner registration failed')
    await tx.update(user).set({ workspaceAdmin: true }).where(eq(user.id, owner.id))
    const [team] = await tx.insert(teams).values({ ownerId: owner.id, name: en['defaults.team'] }).returning()
    const [project] = await tx.insert(projects).values({ teamId: team!.id, name: en['defaults.project'] }).returning()
    const path = '/state/catalog.json'
    if (existsSync(path)) {
      const legacy: Legacy = JSON.parse(readFileSync(path, 'utf8'))
      const names = new Set<string>()
      for (const doc of legacy.docs) {
        let name = doc.name
        for (let n = 2; names.has(name.toLowerCase()); n++) name = doc.name.slice(0, 110) + ' (' + n + ')'
        names.add(name.toLowerCase())
        await tx.insert(documents).values({
          id: doc.id,
          projectId: project!.id,
          name,
          importedAt: new Date(doc.importedAt),
          thumbnailPath: doc.thumbnail ? await migrateThumbnail(doc.id, doc.thumbnail) : null,
        })
      }
      for (const link of legacy.links) {
        await tx
          .insert(links)
          .values({
            id: link.linkId,
            fileId: link.fileId,
            expiresAt: new Date(link.expiresIso),
            access: link.access,
            pending: true,
          })
          .onConflictDoNothing()
      }
    }
    await tx.insert(setup).values({ key: 'owner' })
  })
}
async function checkDatabase() {
  await pool.query('SELECT 1 FROM documents LIMIT 1')
  if (!(await db.select().from(setup).where(eq(setup.key, 'owner'))).length) throw Error('Missing owner')
  accessSync('/state', constants.W_OK | constants.X_OK)
  accessSync('/state/figcraft', constants.R_OK | constants.X_OK)
  if (existsSync('/state/thumbnails')) accessSync('/state/thumbnails', constants.W_OK | constants.X_OK)
  accessSync('/app/thumbnails/engine_bg.wasm', constants.R_OK)
}

async function rebuild(id?: string) {
  const { rebuildThumbnail } = await import('../documents/refresh.ts')
  const rows = await db
    .select({ id: documents.id })
    .from(documents)
    .where(id ? eq(documents.id, id) : undefined)
  if (id && !rows.length) throw Error('Unknown document')
  let failed = 0
  for (const row of rows) {
    try {
      await rebuildThumbnail(row.id)
    } catch (error) {
      failed++
      log.warn('thumbnail.refresh_failed', { reason: failureReason(error) })
    }
  }
  console.log(`Миниатюры обработаны: ${rows.length - failed} из ${rows.length}`)
  if (failed) process.exitCode = 1
}

const operation = process.argv[2]
try {
  switch (operation) {
    case 'init':
      await initialize()
      log.info('database.ready')
      break
    case 'migrate':
      await migrateDatabase()
      break
    case 'doctor':
      await checkDatabase()
      break
    case 'rebuild':
      await rebuild(process.argv[3])
      break
    default:
      throw Error('Unknown operation')
  }
} catch (error) {
  log.error(operation === 'init' ? 'database.init_failed' : 'admin.failed', { reason: failureReason(error) })
  process.exitCode = 1
} finally {
  await pool.end()
}
