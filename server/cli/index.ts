import { defineCommand, runMain, showUsage, type ArgsDef, type ParsedArgs } from 'citty'
import { AdminError, checkConfig, compose, doctor, manage, run, runningServices } from './stack.ts'

function command<const T extends ArgsDef>(
  name: string,
  description: string,
  args: T,
  action: (args: ParsedArgs<T>) => unknown,
) {
  return defineCommand({
    meta: { name, description },
    args,
    async run(ctx) {
      try {
        const unexpected = Object.keys(ctx.args).filter(key => key !== '_' && !Object.hasOwn(args, key))
        const count = Object.values(args).filter(arg => arg.type === 'positional').length
        if (unexpected.length || ctx.args._.length > count) throw new AdminError('Лишние аргументы. См. --help.')
        if (ctx.args.confirm && !ctx.rawArgs.includes('--confirm'))
          throw new AdminError('Укажите --confirm без значения')
        for (const [key, def] of Object.entries(args)) {
          const value = ctx.args[key]
          if (value !== undefined && def.type === 'string' && (typeof value !== 'string' || !value.trim())) {
            throw new AdminError('Укажите значение --' + key)
          }
        }
        await action(ctx.args)
      } catch (error) {
        console.error(
          error instanceof AdminError
            ? error.message
            : 'Операция не выполнена. Проверьте конфигурацию и права доступа.',
        )
        process.exitCode = 1
      }
    },
  })
}

const cli = defineCommand({
  meta: { name: 'bun run workspace', description: 'Управление FigCraft Workspace' },
  subCommands: {
    init: command('init', 'Подготовить локальный стенд или повторно проверить инициализацию', {}, () => {
      const services = runningServices()
      if (services.has('api')) manage('init')
      else if (services.size || process.env.WORKSPACE_COMPOSE_FILE) compose(['up', '-d', '--wait'])
      else run('bash', ['scripts/local.sh', 'up'])
      console.log('Workspace готов')
    }),
    status: command('status', 'Показать состояние контейнеров и порты', {}, () => compose(['ps', '--all'])),
    start: command('start', 'Запустить остановленный стенд без пересборки', {}, () => {
      if (!compose(['ps', '--all', '-q', 'api'], { quiet: true }))
        throw new AdminError('Сначала выполните bun run workspace init')
      compose(['start', '--wait'])
    }),
    stop: command('stop', 'Остановить стенд с сохранением данных', {}, () => compose(['stop'])),
    logs: command(
      'logs',
      'Показать последние события API',
      {
        follow: { type: 'boolean', description: 'Продолжать вывод новых событий' },
      },
      ({ follow }) => compose(['logs', '--no-log-prefix', '--tail', '50', ...(follow ? ['--follow'] : []), 'api']),
    ),
    doctor: command('doctor', 'Проверить сервисы, БД и доступ к файлам', {}, doctor),
    config: defineCommand({
      meta: { name: 'config', description: 'Конфигурация сервера' },
      subCommands: {
        check: command(
          'check',
          'Проверить настройки без Docker',
          {
            file: { type: 'string', description: 'Путь к JSON' },
          },
          async ({ file }) => {
            await checkConfig(file || process.env.WORKSPACE_CONFIG || 'deploy/workspace.config.json')
            console.log('Конфигурация корректна')
          },
        ),
      },
    }),
    db: defineCommand({
      meta: { name: 'db', description: 'База данных' },
      subCommands: {
        migrate: command('migrate', 'Применить миграции без создания владельца', {}, () => {
          manage('migrate')
          console.log('Миграции применены')
        }),
      },
    }),
    thumbnails: defineCommand({
      meta: { name: 'thumbnails', description: 'Миниатюры макетов' },
      subCommands: {
        rebuild: command(
          'rebuild',
          'Пересобрать миниатюры всех макетов или одного по ID',
          {
            file: { type: 'string', description: 'ID макета' },
          },
          ({ file }) => {
            if (file !== undefined && !/^[a-f0-9]{16}$/.test(file)) throw new AdminError('Некорректный ID макета')
            manage('rebuild', ...(file ? [file] : []))
          },
        ),
      },
    }),
    backup: command(
      'backup',
      'Сохранить согласованную копию БД, макетов и настроек',
      {
        output: { type: 'string', description: 'Новый каталог для копии' },
        confirm: { type: 'boolean', description: 'Разрешить временную остановку API и FigCraft Server' },
      },
      async ({ confirm, output }) => {
        if (confirm !== true) throw new AdminError('Копирование отключит текущие подключения. Добавьте --confirm.')
        const { backup } = await import('./backup.ts')
        await backup(output)
      },
    ),
    restore: command(
      'restore',
      'Развернуть доверенную копию в отдельном локальном стенде',
      {
        directory: { type: 'positional', required: true, description: 'Каталог резервной копии' },
        port: { type: 'string', required: true, description: 'Свободный локальный порт' },
        confirm: { type: 'boolean', description: 'Подтвердить доверие к источнику резервной копии' },
      },
      async ({ directory, port, confirm }) => {
        if (confirm !== true) throw new AdminError('Используйте только доверенную копию. Добавьте --confirm.')
        if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
          throw new AdminError('Укажите порт 1024–65535')
        const { restore } = await import('./backup.ts')
        await restore(directory, port)
      },
    ),
  },
})

process.env.LOCAL_UID = String(process.getuid!())
process.env.LOCAL_GID = String(process.getgid!())
await runMain(cli, {
  rawArgs: process.argv.length > 2 ? process.argv.slice(2) : ['--help'],
  showUsage(cmd, parent) {
    if (!parent || parent === cli) return showUsage(cmd, parent)
    return showUsage(cmd, { meta: { name: 'bun run workspace ' + process.argv[2] } })
  },
})
