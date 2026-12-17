import type { WebContents, Session, IpcMainInvokeEvent } from 'electron'
import type { Box, Preferences, VideoStatus } from '../src/contracts'
const securePreferences = Object.freeze({
  sandbox: true,
  nodeIntegration: false,
  contextIsolation: true,
  webSecurity: true,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  allowRunningInsecureContent: false,
  webviewTag: false,
  navigateOnDragDrop: false,
  disableDialogs: true,
  plugins: false,
  devTools: false,
  spellcheck: false,
  safeDialogs: true,
})
const loginURLs = new Map([
  ['bilibili', 'https://passport.bilibili.com/login'],
  ['gamer', 'https://user.gamer.com.tw/login.php'],
])
const roots: Record<string, string[]> = {
  bilibili: [
    'bilibili.com',
    'bilivideo.com',
    'bilivideo.cn',
    'hdslb.com',
    'biliimg.com',
    'biliapi.net',
    'biliapi.com',
    'biligame.com',
    'geetest.com',
    'gtimg.com',
  ],
  gamer: [
    'gamer.com.tw',
    'bahamut.com.tw',
    'gamer-cds.cdn.hinet.net',
    'ajax.googleapis.com',
    'cdnjs.cloudflare.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'www.gstatic.com',
    'www.google.com',
    'www.recaptcha.net',
    'imasdk.googleapis.com',
    'securepubads.g.doubleclick.net',
    'pubads.g.doubleclick.net',
    'googleads.g.doubleclick.net',
  ],
  youtube: [
    'youtube.com',
    'youtube-nocookie.com',
    'ytimg.com',
    'googlevideo.com',
    'ggpht.com',
    'www.gstatic.com',
    'youtubei.googleapis.com',
    'fonts.gstatic.com',
  ],
}
function secureURL(raw: unknown, socket = false) {
  if (typeof raw !== 'string' || raw.length > 16384 || /[\x00-\x20\\]/.test(raw)) return null
  try {
    const u = new URL(raw)
    if (
      !(u.protocol === 'https:' || (socket && u.protocol === 'wss:')) ||
      u.port ||
      u.username ||
      u.password
    )
      return null
    return u
  } catch {
    return null
  }
}
function biliVideo(u: URL) {
  if (
    !u ||
    u.protocol !== 'https:' ||
    !['www.bilibili.com', 'm.bilibili.com', 'bilibili.com'].includes(u.hostname)
  )
    return null
  const id = u.pathname.match(/^\/video\/(BV[A-Za-z0-9]{10})\/?$/)?.[1]
  const parts = u.searchParams.getAll('p')
  const part = parts[0] ?? '1'
  if (!id || parts.length > 1 || !/^[1-9]\d{0,3}$/.test(part)) return null
  return {
    id,
    part,
    url: 'https://www.bilibili.com/video/' + id + '/' + (part === '1' ? '' : '?p=' + part),
  }
}
function isGamerGooglePopup(raw: string) {
  const u = secureURL(raw)
  return (
    !!u &&
    u.hostname === 'user.gamer.com.tw' &&
    u.pathname === '/social_login_auth.php' &&
    u.searchParams.getAll('platform').length === 1 &&
    u.searchParams.get('platform') === 'google'
  )
}
function isGiriPlayer(raw: string) {
  const u = secureURL(raw)
  return !!u && u.hostname === 'pl.girigirilove.com' && u.pathname === '/addons/aplyer/atom.php'
}
function allowMain(kind: string, raw: string, login = false) {
  const u = secureURL(raw)
  if (!u) return false
  const { hostname: host, pathname: path } = u
  if (login) {
    if (kind === 'bilibili')
      return (
        host === 'passport.bilibili.com' &&
        /^\/(?:login|h5-app\/passport|account|web\/login)(?:\/|$)/.test(path)
      )
    return (
      kind === 'gamer' &&
      host === 'user.gamer.com.tw' &&
      /^\/(?:login|login_verify|twoStepAuth|check_login)\.php$/.test(path)
    )
  }
  if (kind === 'bilibili')
    return (
      host === 'www.bilibili.com' &&
      (/^\/bangumi\/(?:play\/(?:ep|ss)|media\/md)\d+\/?$/.test(path) || !!biliVideo(u))
    )
  if (kind === 'giri')
    return (
      host === 'bg.girigirilove.com' &&
      !u.search &&
      !u.hash &&
      /^\/playGV[1-9]\d{0,9}-[1-9]-[1-9]\d{0,3}\/$/.test(path)
    )
  if (kind === 'iyfn')
    return host === 'www.iyfn.cc' && !u.search && !u.hash && /^\/vod\/[1-9]\d{0,9}$/.test(path)
  if (kind === 'gamer')
    return (
      (host === 'ani.gamer.com.tw' &&
        /^\/animeVideo\.php$/.test(path) &&
        /^\d+$/.test(u.searchParams.get('sn') || '')) ||
      (host === 'acg.gamer.com.tw' &&
        path === '/acgDetail.php' &&
        /^\d+$/.test(u.searchParams.get('s') || ''))
    )
  return (
    kind === 'youtube' &&
    host === 'www.youtube.com' &&
    /^\/(?:watch|playlist|show\/VL[\w-]+|embed\/[\w-]+)\/?$/.test(path)
  )
}
function allowFrame(kind: string, raw: string) {
  const u = secureURL(raw)
  if (!u) return false
  if (kind === 'giri')
    return (
      isGiriPlayer(raw) ||
      (u.hostname === 'danmu1.girigirilove.com' && u.pathname === '/html/prestrain.html')
    )
  if (kind === 'bilibili')
    return [
      'passport.bilibili.com',
      'www.bilibili.com',
      'player.bilibili.com',
      'static.geetest.com',
      'api.geetest.com',
      'gcaptcha4.geetest.com',
    ].includes(u.hostname)
  if (kind === 'gamer')
    return [
      'www.google.com',
      'www.recaptcha.net',
      'www.gstatic.com',
      'imasdk.googleapis.com',
      'ani.gamer.com.tw',
      'user.gamer.com.tw',
    ].includes(u.hostname)
  return kind === 'youtube' && ['www.youtube.com', 'www.youtube-nocookie.com'].includes(u.hostname)
}
// Additional resources required by the animation player's pre-roll and video.
// Never grant the same access to login windows, other sites, or arbitrary scripts.
function gamerPlaybackResource(type: string, u: URL) {
  if (u.protocol !== 'https:') return false
  if (u.hostname === 'bahamut.akamaized.net') return ['xhr', 'media'].includes(type)
  if (u.hostname === 's0.2mdn.net') return type === 'script' && u.pathname === '/instream/video/client.js'
  if (u.hostname === 'pagead2.googlesyndication.com')
    return type === 'script' && /^\/omsdk\/releases\/live\/omweb-v\d+\.js$/.test(u.pathname)
  return (
    type === 'xhr' &&
    ['ads.aralego.com', 'ssp.tenmax.io', '3h6dq-j4b72.ads.tremorhub.com'].includes(u.hostname)
  )
}
function allowRequest(kind: string, type: string, raw: string, isPlayer = false) {
  if (type === 'mainFrame') return allowMain(kind, raw) || allowMain(kind, raw, true)
  if (type === 'subFrame') return allowFrame(kind, raw)
  if (['object', 'ping', 'cspReport'].includes(type)) return false
  const u = secureURL(raw, type === 'webSocket')
  if (!u) return false
  if (kind === 'iyfn') {
    if (u.hostname === 'cdnjs.cloudflare.com')
      return (
        (type === 'stylesheet' && u.pathname === '/ajax/libs/bootstrap/4.6.2/css/bootstrap.min.css') ||
        /^(?:\/ajax\/libs\/dplayer\/1\.25\.1\/DPlayer\.min\.(?:js|css)|\/ajax\/libs\/hls\.js\/1\.1\.5\/hls\.min\.js)$/.test(
          u.pathname,
        )
      )
    if (u.hostname === 'www.iyfn.cc') return ['image', 'stylesheet', 'xhr', 'font', 'other'].includes(type)
    return (
      ['v.fengbao15.com', 'v.fengbao14.com', 'fengbao13.com'].includes(u.hostname) &&
      ['xhr', 'media'].includes(type)
    )
  }
  if (kind === 'gamer' && isPlayer && gamerPlaybackResource(type, u)) return true
  if (kind === 'youtube' && isPlayer) {
    if (u.hostname === 'www.google.com')
      return type === 'script' && /^\/js\/th\/[\w-]+\.js$/.test(u.pathname)
    if (u.hostname === 'fonts.googleapis.com') return type === 'stylesheet'
    if (u.hostname === 'googleads.g.doubleclick.net') return type === 'xhr'
  }
  if (kind === 'giri') {
    if (['akua.girigirilove.com', 'm3u8.girigirilove.com'].includes(u.hostname))
      return ['xhr', 'media'].includes(type)
    if (u.hostname === 'bg.girigirilove.com' && type === 'script')
      return /^\/(?:template\/dsn2\/static\/js\/(?:jquery|swiper\.min|script|zh)|static\/(?:js\/player(?:config)?|player\/parse))\.js$/.test(
        u.pathname,
      )
    return ['bg.girigirilove.com', 'pl.girigirilove.com', 'danmu1.girigirilove.com'].includes(u.hostname)
  }
  return (
    !!u &&
    Object.hasOwn(roots, kind) &&
    roots[kind].some((host) => u.hostname === host || u.hostname.endsWith('.' + host))
  )
}
function denyCapabilities(
  ses: Session,
  canFullscreen: (
    wc: WebContents | null,
    origin: string | undefined,
    needsGesture: boolean,
  ) => boolean = () => false,
) {
  // Only a live player may use gesture-based fullscreen. Never authorize automatic-fullscreen.
  ses.setPermissionCheckHandler(
    (wc, permission, origin) => permission === 'fullscreen' && canFullscreen(wc, origin, false),
  )
  ses.setPermissionRequestHandler((wc, permission, done, details) =>
    done(permission === 'fullscreen' && canFullscreen(wc, details?.requestingUrl, true)),
  )
  ses.setDevicePermissionHandler(() => false)
  ses.setDisplayMediaRequestHandler((_request, done) => done({}))
  ses.on('will-download', (e) => e.preventDefault())
}
function optionsForVideo(input: Preferences, episode?: string | null) {
  return {
    dm: input?.dm !== false,
    ai: input?.ai === true,
    speed: [0.75, 1, 1.25, 1.5, 1.75, 2].includes(input?.speed) ? input.speed : 1,
    opacity: Number.isFinite(input?.opacity) ? Math.max(10, Math.min(100, Math.round(input.opacity))) : 100,
    episode: typeof episode === 'string' && /^[1-9]\d{0,3}$/.test(episode) ? Number(episode) : 0,
  }
}
const statuses = new Set([
  'off',
  'waiting',
  'loading',
  'active',
  'protected',
  'unsupported',
  'large',
  'changed',
  'failed',
  'ad',
])
function videoStatus(value: VideoStatus | null) {
  if (!value || !statuses.has(value.ai)) return null
  const dimension = (n: number) => (Number.isInteger(n) && n > 0 && n <= 16384 ? n : 0)
  return {
    ai: value.ai,
    dm: typeof value.dm === 'boolean' ? value.dm : null,
    width: dimension(value.width),
    height: dimension(value.height),
    speed: Number.isFinite(value.speed) && value.speed >= 0.1 && value.speed <= 16 ? value.speed : 1,
    episode: value.episode === true,
    failed: value.failed === true,
  }
}
function lockWebContents(wc: WebContents, kind?: string, login = false) {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-attach-webview', (e) => e.preventDefault())
  wc.on('will-prevent-unload', (e) => e.preventDefault())
  wc.on('select-bluetooth-device', (e, _devices, done) => {
    e.preventDefault()
    done('')
  })
  const guard = (event: { isMainFrame: boolean; url: string; preventDefault(): void }) => {
    if (!kind || !(event.isMainFrame ? allowMain(kind, event.url, login) : allowFrame(kind, event.url)))
      event.preventDefault()
  }
  wc.on('will-frame-navigate', guard)
  wc.on('will-redirect', guard)
}
function localSender(event: IpcMainInvokeEvent, wc: WebContents, entry: string) {
  return (
    !!wc &&
    !wc.isDestroyed() &&
    event.sender === wc &&
    !!event.senderFrame &&
    event.senderFrame === wc.mainFrame &&
    event.senderFrame.url === entry
  )
}
function playerBounds(box: Box | null, area: { width: number; height: number }) {
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite)) return null
  const x = Math.max(0, Math.round(box.x)),
    y = Math.max(56, Math.round(box.y))
  const width = Math.min(area.width - x, Math.round(box.width)),
    height = Math.min(area.height - y, Math.round(box.height))
  if (width < 100 || height < 55) return null
  return { x, y, width, height }
}
export {
  securePreferences,
  loginURLs,
  allowMain,
  allowFrame,
  allowRequest,
  denyCapabilities,
  lockWebContents,
  localSender,
  playerBounds,
  optionsForVideo,
  videoStatus,
  biliVideo,
  isGiriPlayer,
  isGamerGooglePopup,
}
