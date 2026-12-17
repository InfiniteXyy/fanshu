import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
process.chdir(path.resolve(import.meta.dirname, '..'))
mkdirSync('.work', { recursive: true })
const common = {
  bundle: true,
  jsx: 'automatic',
  target: 'es2023',
  define: { 'process.env.NODE_ENV': '"production"' },
}
const app = { ...common, format: 'iife', minify: true, legalComments: 'inline', charset: 'utf8' }
await build({
  entryPoints: readdirSync('desktop')
    .filter((name) => name.endsWith('.cts'))
    .map((name) => 'desktop/' + name),
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  charset: 'utf8',
  outdir: 'app',
  outExtension: { '.js': '.cjs' },
})
execFileSync(process.execPath, ['tools/catalog.cjs'], { stdio: 'inherit' })
await build({ ...app, entryPoints: ['src/player/guest.ts'], outfile: 'app/guest.js' })
await build({
  ...common,
  platform: 'node',
  packages: 'external',
  entryPoints: ['src/components/liquid-glass/glass-layer.tsx'],
  outfile: '.work/glass.cjs',
})
const { GLASS_CSS } = require('../.work/glass.cjs')
const hash = (css) => "'sha256-" + createHash('sha256').update(css).digest('base64') + "'"
// Only allow the local lens, Radix Select's scrollbar CSS, and the fixed scroll
// lock from react-remove-scroll-bar 2.3.9 (the app shell has no body scrollbar).
const styles = [
  hash(GLASS_CSS),
  "'sha256-441zG27rExd4/il+NvIqyL8zFx5XmyNQtE381kSkUJk='",
  "'sha256-nzTgYzXYDNe6BAHiiI7NNlfK8n/auuOAhh2t92YvuXo='",
]
writeFileSync('app/style-hashes.json', JSON.stringify(styles))
if (process.argv.includes('--guest')) process.exit(0)
const web = await build({ ...app, metafile: true, entryPoints: ['src/main.tsx'], outfile: 'app/ui/app.js' })
execFileSync(
  process.execPath,
  [
    'node_modules/@tailwindcss/cli/dist/index.mjs',
    '-i',
    'src/styles.css',
    '-o',
    'app/ui/style.css',
    '--minify',
  ],
  { stdio: 'inherit' },
)
const used = new Set([
  'src/components/ui',
  'src/components/liquid-glass',
  'node_modules/anime4k-webgpu-async',
  'node_modules/tailwindcss',
  'node_modules/tw-animate-css',
])
for (const name of Object.keys(web.metafile.inputs)) {
  const folder = name.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]
  if (folder) used.add(folder)
}
let notices = ''
for (const folder of used) {
  const file = readdirSync(folder).find((f) => /^license(\.\w+)?$/i.test(f))
  if (file)
    notices +=
      folder.replace('node_modules/', '') + '\n' + readFileSync(path.join(folder, file), 'utf8') + '\n\n'
}
writeFileSync('app/THIRD-PARTY.txt', notices)
