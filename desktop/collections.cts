import type { Episode } from '../src/contracts'

const video = /^BV[0-9a-zA-Z]{10}$/
const part = /^[1-9]\d{0,3}$/
type Page = { page?: number; part?: string }
type Section = { episodes?: { bvid?: string; title?: string }[] }
type VideoInfo = { bvid?: string; title?: string; pages?: Page[]; ugc_season?: { sections?: Section[] } }
const clean = (s: unknown) =>
  typeof s === 'string' ? s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/gi, '').slice(0, 120) : ''

// Only persist validated video/part identifiers. Never follow a URL supplied in a collection.
export function parseCollection(data: VideoInfo, requested: string): Episode[] {
  if (!video.test(requested) || data?.bvid !== requested) return []
  const pages = new Map<string, Episode>()
  if (Array.isArray(data.pages)) {
    for (const p of data.pages.slice(0, 2000)) {
      if (!Number.isInteger(p?.page)) continue
      const id = String(p.page)
      if (part.test(id)) pages.set(id, { id: requested + ':' + id, label: id, title: clean(p?.part) })
    }
  }
  if (pages.size > 1) return [...pages.values()].sort((a, b) => +a.label - Number(b.label))
  const videos = new Map<string, Episode>()
  const sections = data.ugc_season?.sections
  if (Array.isArray(sections))
    for (const s of sections.slice(0, 100)) {
      if (!Array.isArray(s?.episodes)) continue
      for (const row of s.episodes.slice(0, 2000)) {
        const id = row?.bvid
        if (typeof id !== 'string' || !video.test(id) || videos.has(id)) continue
        videos.set(id, {
          id: id + ':1',
          label: String(videos.size + 1),
          title: clean(row.title),
          selected: id === requested,
        })
        if (videos.size === 2000) break
      }
      if (videos.size === 2000) break
    }
  if (videos.size > 1 && videos.has(requested)) return [...videos.values()]
  return [...pages.values()]
}
export function collectionLink(id: string) {
  const [bv, p, ...other] = id.split(':')
  if (other.length || !video.test(bv) || !part.test(p)) throw Error('Bad collection item')
  return 'https://www.bilibili.com/video/' + bv + '/' + (p === '1' ? '' : '?p=' + p)
}
