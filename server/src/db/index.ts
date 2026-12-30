import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { secret } from '../config.ts'
import { config } from '../runtime.ts'
import { log } from '../log.ts'
import * as schema from './schema.ts'

if (!config.origin) throw Error('Missing Workspace origin')
export const origin = config.origin
export const pool = new Pool({
  ...config.postgres,
  password: secret('PGPASSWORD'),
  connectionTimeoutMillis: 5000,
})
export const db = drizzle(pool, { schema })
export const auth = betterAuth({
  // Auth messages can include identifiers. Request outcomes are logged by the API.
  logger: { level: 'error', log: () => log.error('auth.failure') },
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  secret: secret('BETTER_AUTH_SECRET'),
  baseURL: origin,
  trustedOrigins: [origin],
  emailAndPassword: { enabled: true, minPasswordLength: 12, autoSignIn: false },
  session: { expiresIn: 12 * 3600, disableSessionRefresh: true },
  advanced: { cookiePrefix: 'workspace', defaultCookieAttributes: { sameSite: 'lax', httpOnly: true, path: '/api' } },
})

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
// Only serialize small ACL decisions and writes. Keep the CLI outside this lock.
export function locked<T>(fn: (tx: Tx) => Promise<T>) {
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(723091)`)
    return fn(tx)
  })
}
