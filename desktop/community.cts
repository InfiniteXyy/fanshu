import type { Entry, Route, Episode } from '../src/contracts'
export type Supplemental = Record<string, Record<string, string>>
// Index only names, numeric site identifiers and links to regular playback pages.
const rules = Object.freeze({
  iyfn: { label: '爱壹帆', origin: 'https://www.iyfn.cc', listing: '/list/anime' },
  giri: { label: 'girigiri', origin: 'https://bg.girigirilove.com', listing: '/' },
})
const isID = (id: unknown) => typeof id === 'string' && /^[1-9]\d{0,9}$/.test(id)
function createRoute(site: string, id: string, line = '1'): Route | null {
  if ((site !== 'giri' && site !== 'iyfn') || !isID(id) || !/^[1-9]$/.test(line)) return null
  const { label, origin } = rules[site]
  const route = site === 'iyfn' ? '/vod/' + id : '/playGV' + id + '-' + line + '-1/'
  return {
    site,
    kind: site,
    id,
    line,
    label: label + (line === '1' ? '' : ' ' + line),
    url: origin + route,
  }
}
function fromPage(u: URL) {
  if (u.origin === rules.iyfn.origin) {
    const m = u.pathname.match(/^\/vod\/([1-9]\d{0,9})\/?$/)
    if (m) return createRoute('iyfn', m[1])
  }
  if (u.origin === rules.giri.origin) {
    const m = u.pathname.match(/^\/(?:playGV([1-9]\d{0,9})-([1-9])-[1-9]\d{0,3}|GV([1-9]\d{0,9}))\/?$/)
    if (m) return createRoute('giri', m[1] || m[3], m[2])
  }
  return null
}
function seriesURL(kind: string, id: string, line?: string) {
  const route = createRoute(kind, id, line)
  if (!route) throw Error('Bad series')
  return route.url
}
function parseEpisodes(site: string, id: string, html: string, line = '1'): Episode[] {
  if (!isID(id) || !Object.hasOwn(rules, site)) return []
  const out = new Map()
  const matches =
    site === 'giri'
      ? html.matchAll(/href=["']\/playGV([1-9]\d{0,9})-([1-9])-([1-9]\d{0,3})\/["']/g)
      : html.matchAll(/<li\b[^>]{0,300}\bonclick="gotof\('ep([1-9]\d{0,3})',\s*'([^'<>]{1,42})'\)/gi)
  for (const m of matches) {
    if (site === 'giri' && (m[1] !== id || m[2] !== line)) continue
    const n = site === 'giri' ? m[3] : m[1]
    out.set(n, { id: n, label: n })
    if (out.size >= 1500) break
  }
  return [...out.values()].sort((a, b) => Number(a.id) - Number(b.id))
}
const simplify = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .replace(/第([一二三四五六七八九\d])(?:期|季)/g, (_, n) =>
      String('一二三四五六七八九'.indexOf(n) + 1 || n),
    )
function matchIndex(items: Entry[], pages: Record<string, string>) {
  const map = new Map()
  for (const item of items) {
    if (item.begin < Date.UTC(2024, 0, 1)) continue
    for (const name of item.aliases) {
      const n = simplify(name)
      if (n.length < 2) continue
      map.set(n, map.has(n) && map.get(n) !== item.key ? null : item.key)
    }
  }
  const result: Supplemental = {}
  for (const [site, text] of Object.entries(pages)) {
    const found =
      site === 'giri'
        ? text.matchAll(/href="\/GV(\d+)\/"\s+title="([^"<>]{2,200})"/g)
        : text.matchAll(/href="\/vod\/(\d+)">\s*<h3[^>]*>([^<>]{2,200})<\/h3>/g)
    for (const [, id, name] of found) {
      const key = map.get(simplify(name))
      if (key && isID(id)) (result[key] ??= {})[site] = id
    }
  }
  return result
}
function supplement(record: Entry, index: Supplemental) {
  const media = record.media.filter((r) => ['bilibili', 'gamer', 'youtube'].includes(r.kind))
  const extra = index[record.key]
  if (extra) {
    for (const site of ['iyfn', 'giri']) {
      const route = createRoute(site, extra[site])
      if (route) media.push(route)
    }
  }
  return { ...record, media }
}
export { rules, fromPage, createRoute, seriesURL, parseEpisodes, matchIndex, supplement }
