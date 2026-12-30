import { fail } from '../../src/errors.ts'
import { defineHandler } from 'nitro'
import { loggedRequest } from '../../src/log.ts'
import { config } from '../../src/runtime.ts'

export default defineHandler(async event => {
  event.res.headers.set('Cache-Control', 'no-store')
  // FigCraft can also queue link requests behind a large publication or cold open.
  if (event.req.method === 'POST') {
    event.req.runtime?.bun?.server.timeout(event.req, 150)
  } else if (event.url.searchParams.get('refresh') === '1') {
    event.req.runtime?.bun?.server.timeout(event.req, 90)
  }
  return loggedRequest(async context => {
    if (!config.origin) return fail(503, 'errors.setup')
    const { api } = await import('../../src/teams/api.ts')
    return api(event.req, context)
  })
})
