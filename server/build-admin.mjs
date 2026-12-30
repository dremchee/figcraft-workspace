import { existsSync } from 'node:fs'
import { build } from 'esbuild'
import { cp } from 'node:fs/promises'
await build({
  entryPoints: ['src/db/manage.ts'],
  outfile: '.output/manage.mjs',
  banner: {
    js: "import { createRequire as createAdminRequire } from 'node:module'; const require = createAdminRequire(import.meta.url)",
  },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  external: ['pg-native', 'giget', 'jiti'],
})
await cp('drizzle', '.output/drizzle', { recursive: true })
await cp('render-thumbnail.cjs', '.output/render-thumbnail.cjs')
const renderer = '../.local/release/thumbnails'
if (existsSync(renderer + '/engine_bg.wasm')) {
  await cp(renderer, '.output/thumbnails', { recursive: true })
}
