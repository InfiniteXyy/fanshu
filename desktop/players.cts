import type { Session, WebContents, WebFrameMain, Input, Event } from 'electron'
import type { Site, Box, Preferences, PlayerEvent, Language } from '../src/contracts'
import type { Library } from './library.cjs'
interface Player {
  view: WebContentsView
  kind: Site
  url: string
  gesture: number
  full: boolean
  html: boolean
  episode: string | null
  ready: boolean
  attached: boolean
  options: ReturnType<typeof optionsForVideo>
  frame?: WebFrameMain | null
  attaching?: boolean
  box?: Box | null
  leaving?: ReturnType<typeof setTimeout> | null
  byApp?: boolean
}
import { BrowserWindow, WebContentsView, session, shell } from 'electron'
import {
  securePreferences,
  loginURLs,
  allowMain,
  allowRequest,
  denyCapabilities,
  lockWebContents,
  playerBounds,
  optionsForVideo,
  videoStatus,
  isGamerGooglePopup,
  isGiriPlayer,
} from './security.cjs'
const helper = require('node:fs').readFileSync(require('node:path').join(__dirname, 'guest.js'), 'utf8')
const activeViews = new WeakMap<WebContents, Player>()
const temporary = (kind: Site) => kind === 'iyfn' || kind === 'giri'
const inPlayer = (wc: WebContents, code: string, gesture = false) =>
  wc.executeJavaScriptInIsolatedWorld(411, [{ code }], gesture)
const fullscreenSelector = {
  bilibili: '.bpx-player-container',
  gamer: '#ani_video',
  youtube: '#movie_player',
  giri: '.MacPlayer',
  iyfn: '#dp2',
}
// A cross-origin iframe has its own DOM. Only run the bundled, unprivileged video helper
// on the known player frame. It has no IPC, credentials or Electron bindings.
async function mediaWorld(p: Player, code: string) {
  const wc = p.view.webContents
  if (wc.isDestroyed() || !allowMain(p.kind, wc.getURL())) return null
  if (p.kind !== 'giri') return inPlayer(wc, code)
  const f = p.frame
  if (!f || f.isDestroyed() || f.detached || !isGiriPlayer(f.url)) return null
  return f.executeJavaScript(code)
}

const partitions = new Map<Site, Session>()
function platformSession(kind: Site): Session {
  if (!['bilibili', 'gamer', 'youtube', 'iyfn', 'giri'].includes(kind)) throw Error('Unknown site')
  if (!partitions.has(kind)) {
    const ses = session.fromPartition((loginURLs.has(kind) ? 'persist:' : '') + 'platform-' + kind, {
      cache: !temporary(kind),
    })
    denyCapabilities(ses, (wc, request, needsGesture) => {
      if (!wc) return false
      const p = activeViews.get(wc)
      if (
        !p ||
        p.kind !== kind ||
        wc.isDestroyed() ||
        !p.view.getVisible() ||
        !allowMain(kind, wc.getURL())
      )
        return false
      if (needsGesture && Date.now() - p.gesture > 1800) return false
      if (!request || !URL.canParse(request)) return false
      const origin = new URL(request).origin
      return (
        origin === new URL(wc.getURL()).origin ||
        (kind === 'giri' && origin === 'https://pl.girigirilove.com')
      )
    })
    ses.webRequest.onBeforeRequest((d, done) => {
      const player = d.webContents && activeViews.get(d.webContents)
      done({ cancel: !allowRequest(kind, d.resourceType, d.url, player?.kind === kind) })
    })
    ses.on('select-hid-device', (e) => e.preventDefault())
    ses.on('select-serial-port', (e) => e.preventDefault())
    ses.on('select-usb-device', (e) => e.preventDefault())
    partitions.set(kind, ses)
  }
  return partitions.get(kind)!
}

class Players {
  win: BrowserWindow
  lib: Library
  current: Player | null
  login: BrowserWindow | null
  language: Language = 'zh'
  exitButton: WebContentsView | null = null
  exitTimeout?: ReturnType<typeof setTimeout>
  constructor(win: BrowserWindow, lib: Library) {
    this.win = win
    this.lib = lib
    this.current = null
    this.login = null
    win.on('resize', () => {
      if (this.current?.full) this.fit()
    })
    win.on('leave-full-screen', () => {
      if (this.current?.full) this.fullscreen(false)
    })
    win.webContents.on('before-input-event', (e, input) => this.shortcut(e, input))
  }
  event(type: PlayerEvent) {
    if (!this.win.isDestroyed()) this.win.webContents.send('player:event', type)
  }
  async openGoogle() {
    // The browser must initiate the complete OAuth flow, including its own state and opener.
    // Do not forward the popup URL or import credentials from another browser profile.
    await shell.openExternal(loginURLs.get('gamer')!)
    this.event('gamer-browser')
  }
  async openInBrowser(key: string, index: number, episode: string | null) {
    const { kind } = this.lib.route(key, index)
    if (!['gamer', 'youtube'].includes(kind)) throw Error('Not an external destination')
    let url = this.lib.link(key, index, episode)
    if (!allowMain(kind, url)) throw Error('Invalid destination')
    // A YouTube playlist navigates to a watch page in place. Only carry the video ID.
    const p = this.current
    if (kind === 'youtube' && p?.url === url && !p.view.webContents.isDestroyed()) {
      const current = URL.parse(p.view.webContents.getURL())
      if (current?.origin === 'https://www.youtube.com' && current.pathname === '/watch') {
        const id = current.searchParams.get('v')
        if (/^[\w-]{11}$/.test(id || '')) url = 'https://www.youtube.com/watch?v=' + id
      }
    }
    await shell.openExternal(url)
  }
  loginWindow(kind: Site) {
    const url = loginURLs.get(kind)
    if (!url || !allowMain(kind, url, true)) throw Error('Unsupported login')
    if (this.login && !this.login.isDestroyed()) {
      this.login.focus()
      return
    }
    const title = (this.language === 'en' ? 'Sign in  ·  ' : '平台登录  ·  ') + new URL(url).origin
    const auth = new BrowserWindow({
      parent: this.win,
      modal: true,
      title,
      width: 990,
      height: 700,
      minWidth: 620,
      minHeight: 520,
      show: false,
      autoHideMenuBar: true,
      fullscreenable: false,
      webPreferences: { ...securePreferences, session: platformSession(kind) },
    })
    this.login = auth
    const wc = auth.webContents
    auth.setMenu(null)
    auth.on('page-title-updated', (e) => e.preventDefault())
    lockWebContents(wc, kind, true)
    if (kind === 'gamer') {
      let gesture = 0
      wc.on('before-mouse-event', (_e, input) => {
        if (input.type === 'mouseDown' && input.button === 'left') gesture = Date.now()
      })
      wc.on('before-input-event', (_e, input) => {
        if (input.type === 'keyDown' && ['Enter', ' '].includes(input.key)) gesture = Date.now()
      })
      wc.setWindowOpenHandler(({ url, frameName }) => {
        if (
          this.login === auth &&
          Date.now() - gesture < 1800 &&
          allowMain('gamer', wc.getURL(), true) &&
          frameName === 'social_login' &&
          isGamerGooglePopup(url)
        ) {
          gesture = 0
          setImmediate(() =>
            this.openGoogle().then(
              () => {
                if (!auth.isDestroyed()) auth.destroy()
              },
              () => this.event('login-error'),
            ),
          )
        }
        return { action: 'deny' }
      })
    }
    // A successful sign-in may redirect to the provider home page. Never load it here.
    const leave = (e: { isMainFrame: boolean; url: string; preventDefault(): void }) => {
      if (!e.isMainFrame || allowMain(kind, e.url, true) || auth.isDestroyed()) return
      if (
        ['https://www.bilibili.com/', 'https://www.gamer.com.tw/', 'https://ani.gamer.com.tw/'].includes(
          e.url,
        )
      ) {
        e.preventDefault()
        setImmediate(() => {
          if (!auth.isDestroyed()) auth.destroy()
        })
      }
    }
    wc.on('will-frame-navigate', leave)
    wc.on('will-redirect', leave)
    auth.once('closed', () => {
      this.login = null
      this.event('login-closed')
    })
    auth.once('ready-to-show', () => {
      if (!auth.isDestroyed() && this.win.isVisible()) auth.show()
    })
    wc.loadURL(url).catch(() => {
      if (!auth.isDestroyed()) {
        auth.destroy()
        this.event('login-error')
      }
    })
  }
  async clear(kind: Site) {
    if (!loginURLs.has(kind)) throw Error('Unknown platform')
    if (this.login && !this.login.isDestroyed()) this.login.destroy()
    if (this.current?.kind === kind) {
      this.close()
      this.event('cleared')
    }
    const ses = platformSession(kind)
    await ses.closeAllConnections()
    await ses.clearData()
    await ses.clearAuthCache()
    await ses.clearCache()
    await ses.cookies.flushStore()
  }
  bounds(box: Box | null) {
    if (!this.current || this.win.isDestroyed()) return
    this.current.box = box
    if (!box && this.current.full) this.fullscreen(false)
    this.fit()
  }
  fit() {
    if (!this.current || this.win.isDestroyed()) return
    const { view, full, box } = this.current
    const { width, height } = this.win.getContentBounds()
    const bounds = full ? { x: 0, y: 0, width, height } : playerBounds(box ?? null, { width, height })
    if (bounds) view.setBounds(bounds)
    if (full && this.exitButton) {
      const w = this.language === 'en' ? 178 : 150
      this.exitButton.setBounds({ x: Math.round((width - w) / 2), y: 16, width: w, height: 38 })
    }
    view.setVisible(!!bounds && (!temporary(this.current.kind) || !!this.current.ready))
  }
  // A trusted, script-free control above the remote view. It is independent of site chrome.
  showExit() {
    if (!this.current?.full || this.win.isDestroyed()) return
    if (!this.exitButton) {
      const view = (this.exitButton = new WebContentsView({
        webPreferences: { ...securePreferences, javascript: false, transparent: true },
      }))
      const wc = view.webContents
      lockWebContents(wc)
      view.setBackgroundColor('#00000000')
      this.win.contentView.addChildView(view)
      wc.on('before-mouse-event', (e, input) => {
        if (input.type === 'mouseDown' && input.button === 'left') {
          e.preventDefault()
          this.fullscreen(false)
        }
        if (input.type === 'mouseMove') this.showExit()
      })
      wc.on('before-input-event', (e, input) => this.shortcut(e, input))
      wc.loadURL('fanke://app/' + (this.language === 'en' ? 'exit-en.html' : 'exit.html')).catch(() => {})
    }
    this.fit()
    this.exitButton.setVisible(true)
    clearTimeout(this.exitTimeout)
    this.exitTimeout = setTimeout(() => this.exitButton?.setVisible(false), 2100)
  }
  dismissExit() {
    clearTimeout(this.exitTimeout)
    if (!this.exitButton) return
    const view = this.exitButton
    this.exitButton = null
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view)
    if (!view.webContents.isDestroyed())
      setImmediate(() => {
        if (!view.webContents.isDestroyed()) view.webContents.close()
      })
  }
  shortcut(e: Event, input: Input, guest = false) {
    const p = this.current
    if (!p || input.type !== 'keyDown' || input.isAutoRepeat || !p.view.getVisible()) return
    if (input.key === 'F11' || (input.key === 'Escape' && p.full)) {
      e.preventDefault()
      this.toggleFullscreen()
    } else if (guest && input.key === 'Escape') {
      e.preventDefault()
      this.event('escape')
    }
  }
  async toggleFullscreen() {
    const p = this.current
    if (!p || !p.view.getVisible() || this.win.isDestroyed()) return
    if (p.full) return this.fullscreen(false)
    const wc = p.view.webContents
    if (wc.isDestroyed() || !allowMain(p.kind, wc.getURL())) return
    p.gesture = Date.now()
    p.byApp = true
    // Use the site's player element, without rewriting its layout. A playlist without a
    // video element may still be shown in a full-window view.
    const selector = JSON.stringify(fullscreenSelector[p.kind])
    try {
      if (p.kind === 'youtube') {
        // The desktop watch page sizes the video in its own fullscreen handler.
        const clicked = await inPlayer(
          wc,
          `(()=>{
          const button=document.querySelector('#movie_player .ytp-fullscreen-button')
          if(!button||!button.getClientRects().length||button.disabled)return false
          button.click()
          return true
        })()`,
          true,
        )
        if (clicked) {
          await new Promise((resolve) => setTimeout(resolve, 320))
          if (this.current !== p || p.full || !p.byApp) return
        }
      }
      const requested = await inPlayer(
        wc,
        `(async()=>{
        const el=document.querySelector(${selector})
        if(!el||!el.getClientRects().length)return false
        await el.requestFullscreen()
        return true
      })()`,
        true,
      )
      if (requested) return
    } catch {}
    if (p === this.current && !p.full && p.byApp) this.fullscreen(true)
  }
  fullscreen(enabled: boolean, immediate = false) {
    const p = this.current
    if (!p || this.win.isDestroyed() || enabled === p.full || (enabled && !p.view.getVisible())) return
    const wc = p.view.webContents
    // Finish DOM fullscreen before resizing the Windows frame, even on repeated toggles.
    if (!enabled && p.html && !immediate && !wc.isDestroyed()) {
      if (p.leaving) return
      const finish = () => {
        if (this.current === p && p.leaving) this.fullscreen(false, true)
      }
      p.leaving = setTimeout(finish, 900)
      inPlayer(wc, 'document.fullscreenElement ? document.exitFullscreen() : false').then(finish, finish)
      return
    }
    if (p.leaving) clearTimeout(p.leaving)
    p.leaving = null
    if (!enabled) {
      p.html = false
      p.byApp = false
    }
    p.full = enabled
    if (this.win.isFullScreen() !== enabled) this.win.setFullScreen(enabled)
    this.fit()
    if (enabled && (!p.html || p.byApp)) this.showExit()
    else this.dismissExit()
    if (!wc.isDestroyed()) wc.focus()
    this.event(enabled ? 'fullscreen' : 'windowed')
  }
  async tune(prefs: Preferences) {
    const p = this.current
    if (!p) return
    p.options = optionsForVideo(prefs, p.episode)
    if (!p.attached) return
    await mediaWorld(p, 'void globalThis.fankeVideo?.apply(' + JSON.stringify(p.options) + ')').catch(
      () => {},
    )
  }
  async status() {
    const p = this.current
    if (!p?.ready) return null
    if (p.kind === 'giri') await this.attachFrame(p)
    if (!p.attached) return null
    const result = await mediaWorld(p, 'globalThis.fankeVideo?.read()').catch(() => null)
    if (this.current === p) {
      if (p.kind === 'giri' && result == null) p.attached = false
      return videoStatus(result)
    }
    return null
  }
  async attachFrame(p: Player) {
    const wc = p.view.webContents
    if (this.current !== p || wc.isDestroyed() || p.attaching) return
    const frame = wc.mainFrame.framesInSubtree.find((f) => !f.detached && isGiriPlayer(f.url))
    if (!frame || (frame === p.frame && p.attached)) return
    p.frame = frame
    p.attaching = true
    p.attached = false
    try {
      await mediaWorld(p, helper + '\n;void 0')
      if (this.current !== p || frame !== p.frame || frame.detached) return
      p.attached = true
      await this.tune(p.options)
    } catch {
    } finally {
      p.attaching = false
    }
  }
  reload() {
    const p = this.current
    if (!p) return
    const wc = p.view.webContents
    if (wc.isDestroyed() || !allowMain(p.kind, wc.getURL())) return
    if (p.full) this.fullscreen(false, true)
    wc.reloadIgnoringCache()
  }
  close() {
    if (!this.current) return
    const { view } = this.current
    if (this.current.full) this.fullscreen(false, true)
    activeViews.delete(view.webContents)
    this.current = null
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view)
    if (!view.webContents.isDestroyed()) view.webContents.close({ waitForBeforeUnload: false })
  }
  play(key: string, index: number, episode: string | null, box: Box, prefs: Preferences) {
    const { kind } = this.lib.route(key, index)
    const url = this.lib.link(key, index, episode)
    if (!allowMain(kind, url)) throw Error('Refusing navigation')
    this.close()
    const view = new WebContentsView({
      webPreferences: { ...securePreferences, session: platformSession(kind) },
    })
    const wc = view.webContents
    const state: Player = {
      view,
      kind,
      url,
      gesture: 0,
      full: false,
      html: false,
      episode,
      ready: false,
      attached: false,
      options: optionsForVideo(prefs, episode),
    }
    this.current = state
    activeViews.set(wc, state)
    const active = () => this.current === state && !wc.isDestroyed()
    view.setBackgroundColor('#101019')
    lockWebContents(wc, kind)
    // The site's own playlist can request a new tab. Keep valid episode links in the same sandbox.
    wc.setWindowOpenHandler(({ url: next }) => {
      if (!temporary(kind) && active() && allowMain(kind, next))
        setImmediate(() => {
          if (active()) wc.loadURL(next).catch(() => {})
        })
      return { action: 'deny' }
    })
    const fail = () => {
      if (!active()) return
      this.close()
      this.event('failed')
    }
    wc.on('render-process-gone', fail)
    wc.on('did-fail-load', (_e, code, _desc, _url, main) => {
      if (main && code !== -3) fail()
    })
    wc.on('did-start-navigation', (e) => {
      if (active() && e.isMainFrame && !e.isSameDocument) {
        state.attached = false
        state.frame = null
        state.ready = false
        if (temporary(kind)) view.setVisible(false)
      }
    })
    wc.on('did-frame-finish-load', (_e, main) => {
      if (!main && active() && kind === 'giri' && state.ready) this.attachFrame(state).catch(() => {})
    })
    wc.on('dom-ready', async () => {
      if (!active() || !allowMain(kind, wc.getURL())) return
      state.ready = true
      this.fit()
      this.event('ready')
      if (kind === 'giri') return this.attachFrame(state).catch(() => {})
      try {
        await inPlayer(wc, helper)
        if (!active()) return
        state.attached = true
        await this.tune(state.options)
      } catch {}
    })
    wc.on('enter-html-full-screen', () => {
      if (!active()) return
      state.html = true
      this.fullscreen(true)
    })
    wc.on('leave-html-full-screen', () => {
      if (!active()) return
      state.html = false
      this.fullscreen(false)
    })
    wc.on('before-mouse-event', (_e, input) => {
      if (input.type === 'mouseDown' || input.type === 'mouseUp') state.gesture = Date.now()
      if (
        state.full &&
        (!state.html || state.byApp) &&
        input.type === 'mouseMove' &&
        input.y <= 8 &&
        active()
      )
        this.showExit()
    })
    wc.on('before-input-event', (e, input) => {
      if (!active()) return
      if (input.type === 'keyDown') state.gesture = Date.now()
      this.shortcut(e, input, true)
    })
    view.setVisible(false)
    this.win.contentView.addChildView(view)
    this.bounds(box)
    wc.loadURL(url).catch((e) => {
      if (e.code !== 'ERR_ABORTED') fail()
    })
  }
}
export { Players, platformSession }
