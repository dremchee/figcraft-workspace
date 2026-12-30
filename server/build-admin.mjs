import { build } from 'bun'
import { existsSync } from 'node:fs'
import { cp } from 'node:fs/promises'
await build({
  entrypoints: ['src/db/manage.ts'],
  outdir: '.output',
  naming: 'manage.mjs',
  target: 'bun',
  external: ['pg-native', 'giget', 'jiti'],
})
await cp('drizzle', '.output/drizzle', { recursive: true })
await cp('render-thumbnail.cjs', '.output/render-thumbnail.cjs')
const renderer = '../.local/release/thumbnails'
if (existsSync(renderer + '/engine_bg.wasm')) {
  await cp(renderer, '.output/thumbnails', { recursive: true })
}
