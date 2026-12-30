import { fail } from './errors.ts'
import { createConsola } from 'consola/core'
import type { Command, Editor } from '@workspace/shared'
import { config } from './runtime.ts'

export const log = createConsola({
  level: config.logLevel,
  throttle: 0,
  reporters: [
    {
      log({ date, type, args: [event, fields = {}] }) {
        // Only emit operational metadata, never serialize a request, error or CLI output.
        const { requestId, action, editor, status, durationMs, reason, pending } = fields
        const line = JSON.stringify({
          time: date,
          level: type,
          event,
          requestId,
          action,
          editor,
          status,
          durationMs,
          reason,
          pending,
        })
        const stream = type === 'warn' || type === 'error' ? process.stderr : process.stdout
        stream.write(line + '\n')
      },
    },
  ],
})

const codes = new Set([
  'FIGCRAFT_CLI',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOENT',
  'EACCES',
  'ENOSPC',
  '23503',
  '23505',
  '40001',
  '40P01',
  '42P01',
  '53300',
  '57P01',
])

export function failureReason(error: unknown) {
  for (const cause of [error, error instanceof Error ? error.cause : null]) {
    if (
      cause &&
      typeof cause === 'object' &&
      'code' in cause &&
      typeof cause.code === 'string' &&
      codes.has(cause.code)
    )
      return cause.code
  }
  if (error instanceof SyntaxError) return 'SyntaxError'
  if (error instanceof TypeError) return 'TypeError'
  return 'unknown'
}

export interface RequestContext {
  action: Command['action'] | 'workspace' | 'catalog' | 'notifications' | 'thumbnail' | 'refresh' | 'import'
  editor?: Editor
}

export async function loggedRequest(run: (context: RequestContext) => Promise<Response>) {
  const start = performance.now()
  const requestId = crypto.randomUUID()
  const context: RequestContext = { action: 'workspace' }
  let response: Response
  let reason: string | undefined
  try {
    response = await run(context)
  } catch (error) {
    reason = failureReason(error)
    response = fail(502, 'errors.service')
  }
  response.headers.set('X-Request-Id', requestId)
  const { status } = response
  const read = ['catalog', 'notifications', 'thumbnail', 'refresh'].includes(context.action)
  const severity = status >= 500 ? 'error' : status >= 400 ? 'warn' : read ? 'debug' : 'info'
  log[severity]('workspace.request', {
    requestId,
    ...context,
    status,
    durationMs: Math.round(performance.now() - start),
    reason,
  })
  return response
}
