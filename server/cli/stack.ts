import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { loadWorkspaceConfig } from '../src/config.ts'

export class AdminError extends Error {}

type IO = { input?: number; output?: number; quiet?: boolean }

export function run(program: string, args: string[], io: IO = {}) {
  const result = spawnSync(program, args, {
    encoding: 'utf8',
    stdio: [io.input ?? 'ignore', io.output ?? (io.quiet ? 'pipe' : 'inherit'), io.quiet ? 'pipe' : 'inherit'],
  })
  if (result.status !== 0)
    throw new AdminError(
      result.error && 'code' in result.error && result.error.code === 'ENOENT'
        ? 'Команда не найдена: ' + program
        : 'Сбой команды ' + program + ' ' + args[0],
    )
  return result.stdout?.trim() ?? ''
}

export function composeFor(file: string, project?: string) {
  return (args: string[], io?: IO) =>
    run(
      'docker',
      [
        'compose',
        ...(project ? ['-p', project] : []),
        '--project-directory',
        resolve(file) === resolve('compose.yaml') ? process.cwd() : resolve('deploy'),
        '-f',
        resolve(file),
        ...args,
      ],
      io,
    )
}

export const compose = composeFor(process.env.WORKSPACE_COMPOSE_FILE || 'deploy/compose.local.yaml')

export function manage(...args: string[]) {
  compose(['exec', '-T', 'api', 'bun', '/app/manage.mjs', ...args])
}

export function runningServices() {
  return new Set(compose(['ps', '--services', '--status', 'running'], { quiet: true }).split('\n').filter(Boolean))
}

export function mount(service: string, target: string) {
  const id = compose(['ps', '-q', service], { quiet: true })
  if (!id) throw new AdminError('Сервис не запущен: ' + service)
  const mounts: { Source: string; Destination: string; Type: string }[] = JSON.parse(
    run('docker', ['inspect', '--format', '{{json .Mounts}}', id], { quiet: true }),
  )
  const binding = mounts.find(m => m.Destination === target && m.Type === 'bind')
  if (!binding) throw new AdminError('Не найден локальный каталог или файл ' + target)
  return binding.Source
}

export async function checkConfig(file: string, env: NodeJS.ProcessEnv = process.env) {
  try {
    return await loadWorkspaceConfig({ ...env, WORKSPACE_CONFIG: file })
  } catch (error) {
    // The configuration loader reports field names only.
    throw new AdminError(error instanceof Error ? error.message : 'Ошибка конфигурации')
  }
}

export async function doctor() {
  let failed = 0
  async function check(name: string, probe: () => unknown) {
    try {
      await probe()
      console.log('✓ ' + name)
    } catch {
      console.error('✗ ' + name)
      failed++
    }
  }
  await check('Docker Compose', () => compose(['config', '--quiet']))
  await check('Конфигурация Workspace', () => checkConfig(mount('api', '/etc/workspace.config.json'), {}))
  await check('PostgreSQL, схема, владелец, хранилище и модуль миниатюр', () => manage('doctor'))
  await check('FigCraft Server', () =>
    compose(['exec', '-T', 'figcraft', '/opt/figcraft-server', '--config', '/opt/server.toml', 'healthcheck'], {
      quiet: true,
    }),
  )
  await check('API каталога', () =>
    compose(
      [
        'exec',
        '-T',
        'api',
        'bun',
        '-e',
        "fetch('http://127.0.0.1:3000/api/workspace',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1))",
      ],
      { quiet: true },
    ),
  )
  if (failed) throw new AdminError('Не пройдено проверок: ' + failed)
}
