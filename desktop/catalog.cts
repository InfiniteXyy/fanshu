import type { Entry, Meta, Route, Site, Episode } from '../src/contracts'
import { collectionLink } from './collections.cjs'
type CatalogSite = { site: string; id: string; url?: string }
type RawTitle = {
  title: string
  type: string
  sites: CatalogSite[]
  titleTranslate?: Record<string, string[]>
  begin: string
  end?: string
  broadcast?: string
}
export type Catalog = { items: RawTitle[] }
const { createHash } = require('node:crypto')
import { text, numeric } from './cloud.cjs'
import * as community from './community.cjs'
import { biliVideo } from './security.cjs'

// Upstream supplies metadata, never an executable template or an unverified destination.
const platforms: Record<string, [string, string | null, Site]> = {
  bilibili: ['哔哩哔哩', 'www.bilibili.com/bangumi/media/md@/', 'bilibili'],
  bilibili_hk_mo_tw: ['哔哩哔哩 · 港澳台', 'www.bilibili.com/bangumi/media/md@/', 'bilibili'],
  bilibili_hk_mo: ['哔哩哔哩 · 港澳', 'www.bilibili.com/bangumi/media/md@/', 'bilibili'],
  bilibili_tw: ['哔哩哔哩 · 台湾', 'www.bilibili.com/bangumi/media/md@/', 'bilibili'],
  gamer: ['巴哈姆特动画疯', 'acg.gamer.com.tw/acgDetail.php?s=@', 'gamer'],
  gamer_hk: ['动画疯 · 香港', 'acg.gamer.com.tw/acgDetail.php?s=@', 'gamer'],
  muse_tw: ['木棉花 TW', null, 'youtube'],
  muse_hk: ['木棉花 HK', null, 'youtube'],
  ani_one: ['Ani-One 中文', null, 'youtube'],
  ani_one_asia: ['Ani-One Asia', null, 'youtube'],
  mighty: ['曼迪', null, 'youtube'],
  tropics: ['回归线娱乐', null, 'youtube'],
  youtube: ['YouTube', null, 'youtube'],
}
const order = Object.keys(platforms)
function youtubeLink(id: string, url?: string) {
  if (typeof url === 'string' && url.length < 512 && URL.canParse(url)) {
    const u = new URL(url)
    if (u.origin === 'https://www.youtube.com' && !u.username && !u.password) {
      const v = u.searchParams.get('v')
      if (u.pathname === '/watch' && /^[\w-]{11}$/.test(v || ''))
        return 'https://www.youtube.com/watch?v=' + v
      if (u.pathname === '/show/VL' + id) {
        const clean = new URL('https://www.youtube.com/show/VL' + id)
        for (const p of ['season', 'sbp']) {
          const value = u.searchParams.get(p)
          if (/^[\w%=-]{1,250}$/.test(value || '')) clean.searchParams.set(p, value!)
        }
        return clean.href
      }
    }
  }
  return 'https://www.youtube.com/playlist?list=' + id
}
function routes(sites: CatalogSite[]): Route[] {
  const items = []
  const added = new Set()
  for (const entry of sites
    .filter((e) => order.includes(e?.site))
    .sort((a, b) => order.indexOf(a.site) - order.indexOf(b.site))) {
    const { site, id } = entry
    if (typeof id !== 'string' || !(site === 'qq' ? /^[a-z\d]\/[\w-]{1,90}$/ : /^[\w-]{1,100}$/).test(id))
      continue
    const [label, template, kind] = platforms[site]
    if (['bilibili', 'gamer'].includes(kind) && !numeric(id)) continue
    const url = kind === 'youtube' ? youtubeLink(id, entry.url) : 'https://' + template!.replace('@', id)
    if (added.has(url)) continue
    added.add(url)
    items.push({ site, id, label, kind, url })
  }
  return items
}
function normalize(raw: Catalog): Entry[] {
  if (!Array.isArray(raw?.items) || raw.items.length > 50000) throw Error('Invalid catalog')
  const result = [],
    seen = new Set()
  for (const i of raw.items) {
    const title = text(i?.title, 240)
    if (
      !title ||
      !['tv', 'movie', 'ova', 'web'].includes(i.type) ||
      !Array.isArray(i.sites) ||
      i.sites.length > 100 ||
      typeof i.begin !== 'string' ||
      !/^(19|20)\d\d-/.test(i.begin) ||
      !Number.isFinite(Date.parse(i.begin))
    )
      continue
    const names = (lang: string) =>
      Array.isArray(i.titleTranslate?.[lang])
        ? i.titleTranslate[lang]
            .slice(0, 10)
            .map((x) => text(x, 200))
            .filter(Boolean)
        : []
    const aliases = [...new Set([...names('zh-Hans'), ...names('zh-Hant'), title, ...names('en')])]
    const bgm = i.sites.find((s) => s?.site === 'bangumi' && numeric(s.id))
    const id = bgm ? String(bgm.id) : ''
    let key = id
    const seasonID = text(i.sites.find((s) => s?.site === 'tmdb')?.id)
    if (!key || seen.has(key))
      key =
        'x' +
        createHash('sha256')
          .update(title + i.begin + i.type + seasonID)
          .digest('hex')
          .slice(0, 16)
    if (seen.has(key)) continue
    seen.add(key)
    const media = routes(i.sites)
    const begin = Date.parse(i.begin)
    const end = typeof i.end === 'string' ? Date.parse(i.end) : NaN
    // A recurring broadcast can move to a new weekday long after its premiere.
    const repeat = typeof i.broadcast === 'string' && /^R\d*\/([^/]+)\/P7D$/.exec(i.broadcast)
    const weeklyAt = repeat ? Date.parse(repeat[1]) : NaN
    result.push({
      key,
      id,
      title,
      aliases,
      english: names('en')[0],
      type: i.type,
      begin,
      end: Number.isFinite(end) && end >= begin ? end : null,
      weeklyAt: Number.isFinite(weeklyAt) ? weeklyAt : undefined,
      media,
    })
  }
  return result
}
function publicRecord({ media, ...item }: Entry, meta?: Meta) {
  return {
    ...item,
    name: item.aliases[0],
    providers: [...new Set(media.map((x) => x.site))],
    score: meta?.score || 0,
    total: meta?.total || 0,
    popularity: meta?.popularity || 0,
  }
}
function destination(route: Route, episode?: Episode | null) {
  if (!episode) return route.url
  if (route.kind === 'bilibili' && route.id.startsWith('BV')) return collectionLink(episode.id)
  if (!numeric(episode.id)) throw Error('Invalid episode')
  if (route.kind === 'gamer') return 'https://ani.gamer.com.tw/animeVideo.php?sn=' + episode.id
  if (route.kind === 'bilibili') return 'https://www.bilibili.com/bangumi/play/ep' + episode.id
  if (route.kind === 'iyfn') return route.url
  if (route.kind === 'giri')
    return 'https://bg.girigirilove.com/playGV' + route.id + '-' + route.line + '-' + episode.id + '/'
  throw Error('No episode for this source')
}
function searchURL(item: Entry, site: string) {
  if (site === 'bilibili')
    return 'https://search.bilibili.com/bangumi?keyword=' + encodeURIComponent(item.aliases[0])
  if (site === 'gamer')
    return 'https://ani.gamer.com.tw/search.php?keyword=' + encodeURIComponent(item.title)
  throw Error('No search for this source')
}
// A pasted link is only a source for a platform ID. Never retain query tokens,
// fragments, tracking parameters or redirect destinations.
function fromLink(input: unknown): Route | null {
  if (typeof input !== 'string' || input.length > 1024 || /[\s\\]/.test(input)) return null
  const u = URL.parse(input)
  if (!u || u.protocol !== 'https:' || u.username || u.password || u.port) return null
  const host = u.hostname,
    path = u.pathname
  const extra = community.fromPage(u)
  if (extra) return extra
  const video = biliVideo(u)
  if (video)
    return {
      ...video,
      kind: 'bilibili',
      site: 'bilibili',
      one: false,
      label: '哔哩哔哩' + (video.part === '1' ? '' : ' P' + video.part),
    }
  let match
  if (host === 'www.bilibili.com') {
    match = path.match(/^\/bangumi\/play\/(ep|ss)([1-9]\d{0,9})\/?$/)
    if (match) {
      const [, type, id] = match
      return {
        kind: 'bilibili',
        site: 'bilibili',
        id: type + id,
        one: type === 'ep',
        label: '哔哩哔哩',
        url: 'https://www.bilibili.com/bangumi/play/' + type + id,
      }
    }
    match = path.match(/^\/bangumi\/media\/md([1-9]\d{0,9})\/?$/)
    if (match) return routes([{ site: 'bilibili', id: match[1] }])[0]
  }
  const sn = u.searchParams.get('sn')
  if (host === 'ani.gamer.com.tw' && path === '/animeVideo.php' && sn && numeric(sn)) {
    return {
      kind: 'gamer',
      site: 'gamer',
      id: 'sn' + sn,
      one: true,
      label: '动画疯',
      url: 'https://ani.gamer.com.tw/animeVideo.php?sn=' + sn,
    }
  }
  if (host === 'acg.gamer.com.tw' && path === '/acgDetail.php' && numeric(u.searchParams.get('s'))) {
    return routes([{ site: 'gamer', id: u.searchParams.get('s')! }])[0]
  }
  if (['youtube.com', 'www.youtube.com', 'youtu.be'].includes(host)) {
    const v = host === 'youtu.be' ? path.slice(1) : path === '/watch' ? u.searchParams.get('v') : ''
    if (/^[\w-]{11}$/.test(v || ''))
      return {
        kind: 'youtube',
        site: 'youtube',
        id: v!,
        label: 'YouTube',
        one: true,
        url: 'https://www.youtube.com/watch?v=' + v,
      }
    const playlist = u.searchParams.get('list')
    if (path === '/playlist' && /^[\w-]{10,80}$/.test(playlist || ''))
      return routes([{ site: 'youtube', id: playlist! }])[0]
  }
  return null
}
export { normalize, publicRecord, platforms, routes, destination, searchURL, fromLink }
