import { defineHandler } from 'nitro'
import { serviceHealth } from '@workspace/shared'

export default defineHandler(() => serviceHealth.parse({ status: 'ok' }))
