import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadConfig } from 'c12'
import { z } from 'zod'

const origin = z
  .string()
  .trim()
  .refine(value => {
    const url = URL.parse(value)
    if (!url || !/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(value)) return false
    return url.protocol === 'https:' || ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  })
  .transform(value => new URL(value).origin)

const settings = z.strictObject({
  origin: origin.optional(),
  ownerEmail: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  logLevel: z.int().min(0).max(5),
  postgres: z.strictObject({
    host: z.string().trim().min(1),
    port: z.int().min(1).max(65535),
    user: z.string().min(1),
    database: z.string().min(1),
  }),
})
const fileSettings = settings.partial().extend({ postgres: settings.shape.postgres.partial().optional() })

function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.') || 'root')
    throw Error('Invalid Workspace configuration: ' + fields.join(', '))
  }
  return result.data
}

export async function loadWorkspaceConfig(env: NodeJS.ProcessEnv = process.env) {
  const file = resolve(env.WORKSPACE_CONFIG || 'workspace.config.json')
  if (!file.endsWith('.json')) throw Error('WORKSPACE_CONFIG must point to a JSON file')
  const { config, layers } = await loadConfig({
    configFile: file,
    configFileRequired: Boolean(env.WORKSPACE_CONFIG),
    rcFile: false,
    dotenv: false,
    envName: false,
    extend: false,
    giget: false,
    import: async () => {
      throw Error('Executable configuration is disabled')
    },
    defaults: {
      ownerEmail: 'owner@workspace.local',
      logLevel: 3,
      postgres: { host: 'db', port: 5432, user: 'workspace', database: 'workspace' },
    },
    overrides: {
      origin: env.WORKSPACE_ORIGIN || undefined,
      ownerEmail: env.OWNER_EMAIL || undefined,
      logLevel: env.CONSOLA_LEVEL ? Number(env.CONSOLA_LEVEL) : undefined,
      postgres: {
        host: env.PGHOST || undefined,
        port: env.PGPORT ? Number(env.PGPORT) : undefined,
        user: env.PGUSER || undefined,
        database: env.PGDATABASE || undefined,
      },
    },
  }).catch(() => {
    throw Error('Cannot read Workspace JSON configuration')
  })
  // Defaults can otherwise conceal a malformed postgres block or null values.
  const source = layers?.find(layer => layer.configFile === file)
  if (source || env.WORKSPACE_CONFIG) validate(fileSettings, source?.config)
  const result = validate(settings, config)
  if (env.WORKSPACE_CONFIG && !result.origin) throw Error('Missing Workspace origin')
  return result
}

// Keep credentials out of c12 layers. An explicitly mounted secret always wins.
export function secret(
  key: 'PGPASSWORD' | 'BETTER_AUTH_SECRET' | 'OWNER_PASSWORD',
  env: NodeJS.ProcessEnv = process.env,
) {
  const path = env[key + '_FILE'] || (key === 'OWNER_PASSWORD' ? '/run/private/owner.password' : undefined)
  let value = env[key]
  if (path) {
    try {
      value = readFileSync(path, 'utf8').trim()
    } catch {
      throw Error('Cannot read ' + key + '_FILE')
    }
  }
  if (!value) throw Error('Missing ' + key)
  return value
}
