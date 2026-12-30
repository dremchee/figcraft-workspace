import { defineConfig } from 'nitro'

export default defineConfig({
  serverDir: './',
  preset: 'node-server',
  builder: 'rolldown',
  // The runtime reads local JSON only. c12's remote and JS loaders stay unused.
  rolldownConfig: { external: ['giget', 'jiti'] },
  compatibilityDate: '2026-11-06',
})
