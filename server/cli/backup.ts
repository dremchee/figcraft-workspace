import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  closeSync,
  copyFileSync,
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { AdminError, checkConfig, compose, composeFor, mount, run, runningServices } from './stack.ts'

const db = ['exec', '-T', 'db']
const database = ['-U', 'workspace', '-d', 'workspace']
const manifest = 'manifest.json'

function copyTree(from: string, to: string) {
  cpSync(from, to, {
    recursive: true,
    force: false,
    errorOnExist: true,
    filter(path) {
      const stat = lstatSync(path)
      if (!stat.isFile() && !stat.isDirectory())
        throw new AdminError('В копии допускаются только обычные файлы и каталоги')
      return true
    },
  })
}

// Hash in bounded chunks even for multi-gigabyte catalogs.
async function inventory(root: string) {
  const files: Record<string, string> = Object.create(null)
  async function visit(dir: string) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const name = join(dir, entry.name)
      if (name === manifest) continue
      if (entry.isDirectory()) await visit(name)
      else if (entry.isFile()) {
        const hash = createHash('sha256')
        for await (const chunk of createReadStream(join(root, name))) hash.update(chunk)
        files[name] = hash.digest('hex')
      } else throw new AdminError('Недопустимый тип файла в копии')
    }
  }
  await visit('')
  return { version: 1, files: { ...files } }
}

export async function backup(output?: string) {
  const running = runningServices()
  if (!['api', 'db', 'figcraft', 'gateway'].every(service => running.has(service))) {
    throw new AdminError('Перед копированием запустите все сервисы и проверьте workspace doctor')
  }
  const state = realpathSync(mount('api', '/state'))
  const config = mount('api', '/etc/workspace.config.json')
  const toml = mount('figcraft', '/opt/server.toml')
  const caddy = mount('gateway', '/etc/caddy/Caddyfile')
  const { postgres } = await checkConfig(config, {})
  if (
    state !== realpathSync(mount('figcraft', '/state')) ||
    postgres.host !== 'db' ||
    postgres.port !== 5432 ||
    postgres.user !== 'workspace' ||
    postgres.database !== 'workspace'
  ) {
    throw new AdminError('Копирование поддерживается для встроенной PostgreSQL и общего каталога данных')
  }
  const dest = resolve(output || '.local/backups/' + new Date().toISOString().replaceAll(':', '-'))
  if (!output) mkdirSync('.local/backups', { recursive: true, mode: 0o700 })
  if (existsSync(dest)) throw new AdminError('Укажите новый каталог. Существующие копии не перезаписываются.')
  const lock = join(state, '.backup-lock')
  if (existsSync(lock)) throw new AdminError('Каталог данных уже заблокирован для копирования')
  mkdirSync(lock, { mode: 0o700 })
  // Keep the finally block alive if the terminal interrupts a Compose child.
  let interrupted = false
  const interrupt = () => {
    interrupted = true
  }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', interrupt)
  try {
    mkdirSync(dest, { mode: 0o700 })
    if (realpathSync(dest).startsWith(state + '/')) throw new AdminError('Копия должна храниться вне каталога данных')
    copyFileSync(config, join(dest, 'workspace.config.json'))
    copyFileSync(toml, join(dest, 'server.toml'))
    copyFileSync(caddy, join(dest, 'Caddyfile'))
    console.log('Приостанавливаю API и FigCraft Server')
    try {
      compose(['stop', 'api'])
      compose(['stop', 'figcraft'])
      const fd = openSync(join(dest, 'postgres.dump'), 'wx', 0o600)
      try {
        compose([...db, 'pg_dump', '-Fc', ...database], { output: fd })
      } finally {
        closeSync(fd)
      }
      copyTree(join(state, 'figcraft/files'), join(dest, 'files'))
      if (existsSync(join(state, 'thumbnails'))) copyTree(join(state, 'thumbnails'), join(dest, 'thumbnails'))
    } finally {
      compose(['start', '--wait', 'figcraft', 'api'])
    }
    const contents = await inventory(dest)
    if (interrupted) throw new AdminError('Копирование прервано')
    writeFileSync(join(dest, manifest), JSON.stringify(contents, null, 2), { flag: 'wx', mode: 0o600 })
    console.log('Резервная копия: ' + dest)
  } finally {
    process.off('SIGINT', interrupt)
    process.off('SIGTERM', interrupt)
    rmSync(lock, { recursive: true })
  }
}

// Never point a restore at the running project or execute archived Compose configuration.
export async function restore(directory: string, port: string) {
  const source = resolve(directory)
  const marker = join(source, manifest)
  if (!existsSync(marker) || !lstatSync(marker).isFile()) throw new AdminError('Не найден манифест завершённой копии')
  if (!isDeepStrictEqual(JSON.parse(readFileSync(marker, 'utf8')), await inventory(source))) {
    throw new AdminError('Контрольные суммы не совпадают. Восстановление отменено.')
  }
  const config = await checkConfig(join(source, 'workspace.config.json'), {})
  const project = 'workspace-restore-' + randomUUID()
  const dir = mkdtempSync(resolve('.local/restore-'))
  const file = join(dir, 'compose.yaml')
  const target = composeFor(file, project)
  console.log('Каталог восстановления: ' + dir)
  run('bash', ['scripts/isolated-stack.sh', dir, port, project])
  const local = JSON.parse(readFileSync(join(dir, 'workspace.config.json'), 'utf8'))
  writeFileSync(
    join(dir, 'workspace.config.json'),
    JSON.stringify(
      {
        ...config,
        origin: local.origin,
        postgres: local.postgres,
      },
      null,
      2,
    ),
  )
  const files = join(dir, 'runtime/figcraft/files')
  copyTree(join(source, 'files'), files)
  if (existsSync(join(source, 'thumbnails'))) copyTree(join(source, 'thumbnails'), join(dir, 'runtime/thumbnails'))
  // FigCraft 0.21 stores all join grants as an array. Invalidate them before serving any document.
  for (const id of readdirSync(files)) {
    if (!/^[a-f0-9]{16}$/.test(id)) throw new AdminError('Неизвестный каталог макета')
    writeFileSync(join(files, id, 'links.json'), '[]')
  }
  try {
    target(['up', '-d', '--wait', 'db'])
    const fd = openSync(join(source, 'postgres.dump'), 'r')
    try {
      target([...db, 'pg_restore', '--single-transaction', '--no-owner', '--no-acl', ...database], { input: fd })
    } finally {
      closeSync(fd)
    }
    target(
      [
        ...db,
        'psql',
        ...database,
        '-X',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `
      BEGIN;
      DELETE FROM issued_links;
      DELETE FROM guest_passes;
      DELETE FROM invitations;
      DELETE FROM "session";
      DELETE FROM verification;
      COMMIT;`,
      ],
      { quiet: true },
    )
    target(['up', '-d', '--wait'])
  } catch (error) {
    target(['down', '-v'])
    throw error
  }
  console.log('Стенд восстановлен: http://127.0.0.1:' + port)
  console.log('WORKSPACE_COMPOSE_FILE=' + file)
}
