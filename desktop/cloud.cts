import * as community from './community.cjs'
import type { Entry, Episode, Meta } from '../src/contracts'
import { parseCollection } from './collections.cjs'
const agent =
  'Fanshu/' + require('./package.json').version + ' (Windows; personal anime calendar; bangumi-data)'
const text = (v: unknown, length = 100) =>
  typeof v === 'string'
    ? v
        .slice(0, length)
        .replace(/[\u0000-\u0008\u000E-\u001F\u202A-\u202E\u2066-\u2069]/g, '')
        .trim()
    : ''
const numeric = (value: unknown) =>
  /^(?:[1-9]\d{0,9})$/.test(String(value)) && ['string', 'number'].includes(typeof value)

async function fetchBytes(url: string, limit: number, timeout = 12000) {
  // Only fixed endpoints constructed by this module, never forward browser credentials.
  const res = await fetch(url, {
    headers: { 'User-Agent': agent },
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  })
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    throw Error('Invalid response')
  }
  const pieces = []
  let size = 0
  for await (const part of res.body) {
    size += part.length
    if (size > limit) throw Error('Response too large')
    pieces.push(part)
  }
  return Buffer.concat(pieces)
}
async function json(url: string, limit = 1024 * 1024, timeout?: number) {
  return JSON.parse((await fetchBytes(url, limit, timeout)).toString('utf8'))
}
async function catalog() {
  return json('https://cdn.jsdelivr.net/npm/bangumi-data@latest/dist/data.json', 20 * 1024 * 1024, 40000)
}

const coverPattern =
  /^https:\/\/lain\.bgm\.tv\/(?:r\/(?:200|400|800)\/)?pic\/cover\/[lc]\/[a-f0-9]{2}\/[a-f0-9]{2}\/[0-9]{1,10}(?:_[A-Za-z0-9]+)?\.jpg$/i
async function subject(id: string): Promise<Meta> {
  if (!numeric(id)) throw Error('Invalid subject')
  const d = await json('https://api.bgm.tv/v0/subjects/' + id)
  if (String(d.id) !== String(id) || d.type !== 2) throw Error('Wrong subject')
  const studio = d.infobox?.find((x: { key: string }) => x.key === '动画制作')?.value
  const tags = Array.isArray(d.tags)
    ? d.tags
        .slice(0, 24)
        .map((x: { name: string }) => text(x.name, 24))
        .filter((t: string) => t && !/^(?:\d+|TV|日本|OVA|WEB|新番|动画|.*年.*月)/i.test(t))
        .slice(0, 5)
    : []
  const link = text(d.images?.common, 256)
  return {
    cover: coverPattern.test(link) ? link : '',
    score: d.rating?.total >= 10 && d.rating.score > 0 && d.rating.score <= 10 ? Number(d.rating.score) : 0,
    popularity: ['doing', 'collect', 'wish'].reduce((n, k) => n + (Number(d.collection?.[k]) || 0), 0),
    summary: text(d.summary, 1600),
    title: text(d.name_cn, 160),
    studio: text(typeof studio === 'string' ? studio : studio?.[0]?.v, 64),
    tags,
    total: Number(d.total_episodes || d.eps) || 0,
  }
}
async function poster(url: string) {
  if (!coverPattern.test(url)) throw Error('Invalid image')
  const img = await fetchBytes(url, 2 * 1024 * 1024)
  if (img[0] !== 255 || img[1] !== 216 || img[2] !== 255) throw Error('Not a JPEG')
  return img
}
function parseGamer(body: string): Episode[] {
  const episodes = new Map()
  const links =
    /href=["'](?:https:)?\/\/ani\.gamer\.com\.tw\/animeVideo\.php\?sn=([1-9]\d{0,9})["'][^>]*>\s*([^<>]{1,40})\s*<\/a>/gi
  for (const m of body.matchAll(links)) {
    if (episodes.size >= 2000) break
    const label = text(m[2], 32)
    if (label && label !== '更多') episodes.set(m[1], { id: m[1], label })
  }
  return [...episodes.values()]
}
function parseSeason(html: string, initial: Episode[]): Episode[] {
  if (!initial.length) return initial
  const section = html.match(/<section class="season">([\s\S]{1,500000}?)<\/section>/)?.[1]
  if (!section) return initial
  const rows = new Map()
  for (const [, id, title] of section.matchAll(
    /<a href="\?sn=([1-9]\d{0,9})" data-ani-video-sn="\1">([^<>]{1,40})<\/a>/g,
  )) {
    const label = text(title, 32)
    if (label && label !== '更多') rows.set(id, { id, label })
    if (rows.size >= 2000) break
  }
  return initial.every((ep) => rows.has(ep.id)) ? [...rows.values()] : initial
}
async function episodes(site: string, id: string, line?: string): Promise<Episode[]> {
  if (site === 'bilibili' && /^BV[a-zA-Z0-9]{10}$/.test(id)) {
    const result = await json('https://api.bilibili.com/x/web-interface/view?bvid=' + id, 6 * 1024 * 1024)
    if (result.code !== 0) throw Error('Collection unavailable')
    return parseCollection(result.data, id)
  }
  if (Object.hasOwn(community.rules, site)) {
    const data = await fetchBytes(community.seriesURL(site, id, line), 2 * 1024 * 1024)
    return community.parseEpisodes(site, id, data.toString('utf8'), line)
  }
  const directSeason = site === 'bilibili' && /^ss[1-9]\d{0,9}$/.test(id)
  if (!directSeason && !numeric(id)) throw Error('Invalid id')
  if (site === 'gamer') {
    const body = await fetchBytes('https://acg.gamer.com.tw/acgDetail.php?s=' + id, 4 * 1024 * 1024)
    const html = body.toString('utf8')
    const initial = parseGamer(html)
    if (initial.length && /animeVideo\.php\?sn=\d+["'][^>]*>\s*更多\s*<\/a>/.test(html)) {
      try {
        const detail = await fetchBytes(
          'https://ani.gamer.com.tw/animeVideo.php?sn=' + initial[0].id,
          3 * 1024 * 1024,
        )
        return parseSeason(detail.toString('utf8'), initial)
      } catch {}
    }
    return initial
  }
  if (site !== 'bilibili') throw Error('Invalid site')
  const season = directSeason
    ? id.slice(2)
    : (await json('https://api.bilibili.com/pgc/review/user?media_id=' + id)).result?.media?.season_id
  if (!numeric(season)) throw Error('No season')
  const data = await json(
    'https://api.bilibili.com/pgc/view/web/season?season_id=' + season,
    6 * 1024 * 1024,
  )
  if (!Array.isArray(data.result?.episodes)) throw Error('No episodes')
  return data.result.episodes
    .slice(0, 2000)
    .filter((x: { id: string }) => numeric(x.id))
    .map((x: { id: string; title: string; long_title: string }) => ({
      id: String(x.id),
      label: text(x.title, 32) || String(x.id),
      title: text(x.long_title),
    }))
}
async function listings(items: Entry[]) {
  const pages = await Promise.all(
    Object.entries(community.rules).map(async ([site, { origin, listing }]) => {
      try {
        return [site, (await fetchBytes(origin + listing, 2 * 1024 * 1024, 8000)).toString('utf8')]
      } catch {
        return [site, '']
      }
    }),
  )
  return community.matchIndex(items, Object.fromEntries(pages))
}
export { catalog, subject, poster, episodes, parseGamer, parseSeason, text, numeric, listings }
