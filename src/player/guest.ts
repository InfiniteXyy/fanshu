import { start } from './upscale'

type Options = { dm: boolean; opacity: number; ai: boolean; speed: number; episode: number }
type VideoStatus = {
  ai: string
  dm: boolean | null
  width: number
  height: number
  speed: number
  episode: boolean
  failed: boolean
}
type Scope = typeof globalThis & {
  fankeVideo?: { apply: (o: Options) => void; read: () => VideoStatus; dispose: () => void }
}
const scope = globalThis as Scope
const site = location.hostname
const b = site === 'www.bilibili.com'
const g = site === 'ani.gamer.com.tw'
const i = site === 'www.iyfn.cc'
const atom = site === 'pl.girigirilove.com'
const yt = site === 'www.youtube.com'
const dmSelector = b ? '.bpx-player-render-dm-wrap' : atom ? '.atom-danmuku' : '.vjs-danmu, #danmu'
const inputSelector = b ? '.bpx-player-dm-switch input.bui-danmaku-switch-input' : '#danmu-show'
const videoSelector = b
  ? '.bpx-player-video-wrap video'
  : g
    ? '#ani_video_html5_api'
    : i
      ? '#dp2 video'
      : atom
        ? '.atom-video video'
        : '#movie_player video'
let options: Options | undefined
let current: HTMLVideoElement | null = null,
  started: HTMLVideoElement | null = null
let lastToggle: HTMLInputElement | null = null,
  lastSpeed: number | null = null,
  selected = false
let stop: (() => void) | null = null
let ai = 'off'
const init = performance.now()
function cancel() {
  stop?.()
  stop = null
  started = null
  ai = 'off'
}

// These media servers explicitly allow anonymous CORS playback. Ask Chromium to use
// that mode on new video elements so WebGPU can use the frames when the site permits it.
const prepared = new WeakSet<HTMLVideoElement>()
function prepare() {
  const v = document.querySelector<HTMLVideoElement>('#dp2 video')
  if (v && options?.episode && !selected) selectEpisode(options.episode)
  if (!v || prepared.has(v) || v.crossOrigin !== null || !v.src) return
  const server = URL.parse(v.src)
  if (
    !server ||
    server.protocol !== 'https:' ||
    !['v.fengbao14.com', 'v.fengbao15.com', 'fengbao13.com'].includes(server.host)
  )
    return
  prepared.add(v)
  v.addEventListener(
    'error',
    () => {
      if (v.crossOrigin !== 'anonymous' || !v.isConnected) return
      v.removeAttribute('crossorigin')
      v.load()
    },
    { once: true },
  )
  v.crossOrigin = 'anonymous'
  if (v.networkState !== HTMLMediaElement.NETWORK_EMPTY && v.readyState === 0) v.load()
}
const watch = i ? new MutationObserver(prepare) : null
if (watch) {
  watch.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  })
  prepare()
}
function selectEpisode(n: number) {
  // The site first creates a player for its default episode. Wait for that initial
  // request so its response cannot overwrite the episode selected in the app.
  if (!document.querySelector('#dp2 video') && performance.now() - init < 2500) return
  const button = [...document.querySelectorAll<HTMLElement>('#myeps li[onclick]')].find(
    (el) => el.getAttribute('onclick')?.match(/^gotof\('ep([1-9]\d{0,3})',/)?.[1] === String(n),
  )
  if (!button) return
  selected = true
  const active = document.querySelector('#show_name_d')?.textContent?.match(/\d+/)?.[0]
  if (!active || Number(active) !== n) button.click()
}
function sync(): VideoStatus {
  const o = options!
  if (i && !selected && o.episode > 0) {
    selectEpisode(o.episode)
    if (!selected)
      return {
        ai: o.ai ? 'waiting' : 'off',
        dm: null,
        width: 0,
        height: 0,
        speed: 1,
        episode: false,
        failed: false,
      }
  }
  let dm: boolean | null = null
  if (b || g || atom) {
    const toggle = atom ? null : document.querySelector<HTMLInputElement>(inputSelector)
    const targets = document.querySelectorAll<HTMLElement>(dmSelector)
    if (toggle && toggle !== lastToggle) {
      lastToggle = toggle
      if (o.dm && !toggle.checked) toggle.click()
    }
    for (const node of targets) {
      node.style.setProperty('opacity', String(o.dm ? o.opacity / 100 : 0), 'important')
      if (!o.dm) node.style.setProperty('visibility', 'hidden', 'important')
      else node.style.removeProperty('visibility')
    }
    if (targets.length) dm = o.dm && (!toggle || toggle.checked)
  }
  const video = document.querySelector<HTMLVideoElement>(videoSelector)
  const ad = !!(
    (g && document.querySelector('#ani_video[class*="-ad-playing"]')) ||
    (yt && document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting'))
  )
  const failed =
    !!video?.error ||
    !!(yt && document.querySelector('.ytp-error-content-wrap')?.textContent?.trim()) ||
    !!(g && /廣告播放錯誤|影片播放錯誤/.test(document.querySelector('#video-container')?.textContent || ''))
  if (current !== video) {
    cancel()
    current = video
    lastSpeed = null
  }
  if (ad) {
    cancel()
    lastSpeed = null
  } else {
    if (video && video.readyState >= 2 && lastSpeed !== o.speed) {
      lastSpeed = o.speed
      video.playbackRate = o.speed
    }
    if (!o.ai || failed) cancel()
    else if (!video || video.readyState < 2 || !video.videoWidth) {
      if (!started) ai = 'waiting'
    } else if (!started) {
      started = video
      stop = start(video, (status) => {
        ai = status
        if (status === 'changed') {
          started = null
          stop = null
        }
      })
    }
  }
  return {
    ai: ad && o.ai ? 'ad' : ai,
    dm,
    width: video?.videoWidth || 0,
    height: video?.videoHeight || 0,
    speed: video?.playbackRate || 1,
    episode: !i || !o.episode || selected,
    failed,
  }
}
function dispose() {
  watch?.disconnect()
  cancel()
}
if (b || g || i || yt || atom) {
  scope.fankeVideo = {
    apply(next) {
      if (options?.dm !== next.dm) lastToggle = null
      if (options?.speed !== next.speed) lastSpeed = null
      if (options?.episode !== next.episode) selected = false
      options = next
      sync()
    },
    read: sync,
    dispose,
  }
  window.addEventListener('pagehide', dispose, { once: true })
}
