import type { Bridge } from '../src/contracts'
import { existsSync } from 'node:fs'
import { app, BrowserWindow, session, protocol, ipcMain, Menu } from 'electron'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { securePreferences, denyCapabilities, lockWebContents, localSender } from './security.cjs'
import { Library } from './library.cjs'
import { Players } from './players.cjs'
const { productName } = require('./package.json')

app.enableSandbox()
app.setAppUserModelId('Fanshu.Desktop')
// Keep the original origin so Chromium can reopen existing favorites and history.
protocol.registerSchemesAsPrivileged([
  { scheme: 'fanke', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])
const ENTRY = 'fanke://app/index.html'
const files = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['style.css', 'text/css'],
  ['exit.html', 'text/html; charset=utf-8'],
  ['exit-en.html', 'text/html; charset=utf-8'],
  ['exit.css', 'text/css'],
  ['app.js', 'text/javascript'],
  ['logo.png', 'image/png'],
])
const headers = {
  // Liquid Glass rasterizes the local Lucide SVGs as data images for its lens.
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' " +
    require('./style-hashes.json').join(' ') +
    "; img-src 'self' data:; font-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), display-capture=()',
}
function serveUI(lib: Library) {
  const ses = session.defaultSession
  denyCapabilities(ses)
  ses.webRequest.onBeforeRequest((d, done) => done({ cancel: !d.url.startsWith('fanke://app/') }))
  ses.protocol.handle('fanke', async (request) => {
    const u = new URL(request.url)
    const file = u.pathname.slice(1)
    const missing = () => new Response(null, { status: 404 })
    if (request.method !== 'GET' || u.host !== 'app' || u.username || u.password || u.search)
      return missing()
    try {
      if (files.has(file)) {
        const body = await fs.readFile(path.join(__dirname, 'ui', file))
        return new Response(new Uint8Array(body), {
          headers: { ...headers, 'Content-Type': files.get(file)! },
        })
      }
      const poster = file.match(/^poster\/([1-9]\d{0,9})\.jpg$/)
      if (poster) {
        const body = await lib.cover(poster[1])
        return new Response(new Uint8Array(body), {
          headers: { ...headers, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' },
        })
      }
    } catch {}
    return missing()
  })
}
// Match the native Windows caption area to the same backdrop as the shadcn dialog.
export const overlay = (dark: boolean, dim = false) => ({
  color: dark ? (dim ? '#111116' : '#20212a') : dim ? '#b6b6ba' : '#ffffff',
  symbolColor: dark ? (dim ? '#808085' : '#f5f5fd') : dim ? '#1b1e29' : '#222531',
  height: 56,
})
type Handlers = {
  [K in Exclude<keyof Bridge, 'onPlayer'>]: (
    ...args: Parameters<Bridge[K]>
  ) => Awaited<ReturnType<Bridge[K]>> | ReturnType<Bridge[K]>
}
function bind(win: BrowserWindow, lib: Library, players: Players) {
  const methods = {
    snapshot: () => lib.snapshot(),
    sync: () => lib.sync(),
    info: (key) => lib.info(key),
    add: (key, input) => {
      if (typeof input !== 'string') throw Error('Invalid link')
      return lib.editLink(key, input)
    },
    remove: (key, index) => {
      if (!Number.isInteger(index)) throw Error('Invalid index')
      return lib.editLink(key, index)
    },
    subject: (key) => lib.subject(lib.get(key).id, true),
    episodes: (key, index) => lib.episodeList(key, index),
    refreshEpisodes: (key, index, force) =>
      lib.refreshEpisodes(key, index, force === true).catch(() => null),
    play: (key, index, episode, box, prefs) => players.play(key, index, episode, box, prefs),
    tune: (prefs) => players.tune(prefs),
    status: () => players.status(),
    fullscreen: () => players.toggleFullscreen(),
    close: () => players.close(),
    reload: () => players.reload(),
    gamerGoogle: () => players.openGoogle(),
    openInBrowser: (key, index, episode) => players.openInBrowser(key, index, episode),
    bounds: (box) => players.bounds(box),
    login: (kind) => players.loginWindow(kind),
    clear: (kind) => players.clear(kind),
    theme: (dark, dim, language) => {
      players.language = language === 'en' ? 'en' : 'zh'
      win.setTitleBarOverlay(overlay(dark === true, dim === true))
    },
  } satisfies Handlers
  const channels: string[] = []
  for (const [key, fn] of Object.entries(methods)) {
    const group = [
      'snapshot',
      'sync',
      'info',
      'add',
      'remove',
      'subject',
      'episodes',
      'refreshEpisodes',
    ].includes(key)
      ? 'library'
      : ['login', 'clear', 'gamerGoogle'].includes(key)
        ? 'session'
        : key === 'theme'
          ? 'window'
          : 'player'
    const name = group + ':' + (key === 'openInBrowser' ? 'browser' : key)
    channels.push(name)
    ipcMain.handle(name, async (event, ...args) => {
      if (!localSender(event, win.webContents, ENTRY)) throw Error('Access denied')
      try {
        return await Reflect.apply(fn, null, args)
      } catch {
        throw Error('Operation unavailable')
      }
    })
  }
  win.on('closed', () => {
    for (const name of channels) ipcMain.removeHandler(name)
  })
}
async function boot(options: { hidden?: boolean } = {}) {
  await app.whenReady()
  Menu.setApplicationMenu(null)
  const lib = new Library(path.join(app.getPath('userData'), 'library'))
  serveUI(lib)
  const win = new BrowserWindow({
    width: 1340,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#f8f9fc',
    title: productName,
    icon: path.join(__dirname, 'ui', 'logo.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay(false),
    webPreferences: { ...securePreferences, preload: path.join(__dirname, 'preload.cjs') },
  })
  lockWebContents(win.webContents)
  const players = new Players(win, lib)
  bind(win, lib, players)
  win.on('close', () => players.close())
  win.webContents.on('render-process-gone', () => players.close())
  win.webContents.on('did-start-navigation', (e) => {
    if (e.isMainFrame && !e.isSameDocument) players.close()
  })
  if (!options.hidden) win.once('ready-to-show', () => win.show())
  await win.loadURL(ENTRY)
  return { win, lib, players }
}
if (require.main === module) {
  // Reuse the previous profile in place. Never override an explicit or initialized profile.
  const previous = path.join(app.getPath('appData'), '番刻')
  const hasLibrary = (dir: string) => existsSync(path.join(dir, 'library'))
  if (
    !app.commandLine.hasSwitch('user-data-dir') &&
    !hasLibrary(app.getPath('userData')) &&
    hasLibrary(previous)
  ) {
    app.setPath('userData', previous)
    app.setPath('sessionData', previous)
  }
  if (!app.requestSingleInstanceLock()) app.quit()
  else {
    app.on('second-instance', () => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.getParentWindow())
      if (win) {
        if (win.isMinimized()) win.restore()
        win.show()
        win.focus()
      }
    })
    app.on('window-all-closed', () => app.quit())
    boot().catch((err) => {
      console.error(err)
      app.exit(1)
    })
  }
}
export { boot }
