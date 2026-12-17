import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { listPackage, extractFile } from '@electron/asar'
import { packager } from '@electron/packager'
import {
  FuseVersion,
  FuseV1Options as fuses,
  flipFuses,
  getCurrentFuseWire,
  FuseState,
} from '@electron/fuses'

const require = createRequire(import.meta.url)
const source = path.resolve(import.meta.dirname, '../app')
const dist = path.resolve(import.meta.dirname, '../dist')
const { productName: name, version } = require('../app/package.json')
assert.equal(version, require('../package.json').version, 'Versions must match')
// Package only the runtime. Local artwork, profiles and metadata caches stay on this machine.
const runtime = new Set([
  'package.json',
  'guest.js',
  'style-hashes.json',
  'NOTICE.txt',
  'LICENSE-lucide.txt',
  'THIRD-PARTY.txt',
  'catalog.cjs',
  'cloud.cjs',
  'collections.cjs',
  'community.cjs',
  'library.cjs',
  'main.cjs',
  'players.cjs',
  'preload.cjs',
  'security.cjs',
  'ui/index.html',
  'ui/exit.html',
  'ui/exit-en.html',
  'ui/exit.css',
  'ui/app.js',
  'ui/style.css',
  'ui/logo.ico',
  'ui/logo.png',
  'data/catalog.json',
  'data/community.json',
  'data/episodes.json',
  'data/ratings.json',
])
const [folder] = await packager({
  dir: source,
  name,
  out: path.join(dist, 'v' + version),
  platform: 'win32',
  arch: 'x64',
  ignore: (file) => !['', '/', '/ui', '/data'].includes(file) && !runtime.has(file.replace(/^\//, '')),
  icon: path.join(source, 'ui/logo.ico'),
  executableName: name,
  electronVersion: require('electron/package.json').version,
  download: { checksums: require('electron/checksums.json') },
  appVersion: version,
  buildVersion: version,
  win32metadata: { CompanyName: 'Fanshu', FileDescription: name + ' · 季度番剧与追番时间表' },
  overwrite: true,
  prune: false,
  asar: true,
})
const archive = path.join(folder, 'resources', 'app.asar')
const payload = listPackage(archive)
  .map((p) => p.replaceAll('\\', '/').replace(/^\//, ''))
  .filter((p) => !['ui', 'data'].includes(p))
assert.deepEqual(new Set(payload), runtime, 'Unexpected packaged files')
for (const file of payload) {
  if (file === 'package.json') {
    const { private: _, ...published } = require('../app/package.json')
    assert.deepEqual(JSON.parse(extractFile(archive, file)), published)
  } else assert.ok(fs.readFileSync(path.join(source, file)).equals(extractFile(archive, file)), file)
}
fs.copyFileSync(path.join(source, '../LICENSE'), path.join(folder, 'LICENSE-Fanshu.txt'))
console.log('Verified', payload.length, 'runtime files')
const exe = path.join(folder, name + '.exe')
const config = {
  [fuses.RunAsNode]: false,
  [fuses.EnableNodeOptionsEnvironmentVariable]: false,
  [fuses.EnableNodeCliInspectArguments]: false,
  [fuses.EnableCookieEncryption]: true,
  [fuses.OnlyLoadAppFromAsar]: true,
  [fuses.EnableEmbeddedAsarIntegrityValidation]: true,
  [fuses.GrantFileProtocolExtraPrivileges]: false,
}
await flipFuses(exe, { version: FuseVersion.V1, ...config })
const wire = await getCurrentFuseWire(exe)
for (const [key, value] of Object.entries(config))
  assert.equal(wire[key], value ? FuseState.ENABLE : FuseState.DISABLE)
fs.copyFileSync(path.join(source, 'NOTICE.txt'), path.join(folder, 'NOTICE.txt'))
fs.copyFileSync(path.join(source, 'THIRD-PARTY.txt'), path.join(folder, 'THIRD-PARTY.txt'))
console.log('Checked', Object.keys(config).length, 'Electron fuses for', exe)
