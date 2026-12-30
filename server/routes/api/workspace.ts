import { fail } from '../../src/errors.ts'
import { defineHandler } from 'nitro'
import { loggedRequest } from '../../src/log.ts'
import { config } from '../../src/runtime.ts'

export default defineHandler(async event => {
  event.res.headers.set('Cache-Control', 'no-store')
  return loggedRequest(async context => {
    if (!config.origin) return fail(503, 'errors.setup')
    const { api } = await import('../../src/teams/api.ts')
    return api(event.req, context)
  })
})
