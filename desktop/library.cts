import type { Route, Entry, Episode, Meta, Info, Edited } from '../src/contracts'
import type { Catalog } from './catalog.cjs'
import type { Supplemental } from './community.cjs'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as cloud from './cloud.cjs'
import { normalize, publicRecord, destination, searchURL, platforms, fromLink } from './catalog.cjs'
const { data: bundled, version }: { data: Entry[]; version: string } = require('./data/catalog.json')
// Optional offline metadata and artwork never enter the public repository.
const baseMeta: Record<string, Meta> = readJSON(path.join(__dirname, 'data', 'meta.json')) || {}
const listing: Record<string, Meta> = require('./data/ratings.json')
const baseEpisodes: Record<string, Episode[]> = require('./data/episodes.json')
import * as community from './community.cjs'
const initialIndex = require('./data/community.json')
const episodeKey = (r: Route) => r.kind + ':' + r.id + (r.line && r.line !== '1' ? ':' + r.line : '')

class Queue {
  running = 0
  tasks: (() => Promise<void>)[] = []
  promises = new Map<string, Promise<unknown>>()
  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (this.promises.has(key)) return this.promises.get(key) as Promise<T>
    const promise = new Promise<T>((resolve, reject) => {
      if (this.tasks.length > 300) return reject(Error('Queue full'))
      this.tasks.push(() => Promise.resolve().then(fn).then(resolve, reject))
      this.start()
    }).finally(() => this.promises.delete(key))
    this.promises.set(key, promise)
    return promise
  }
  start() {
    if (!this.tasks.length || this.running >= 4) return
    this.running++
    this.tasks.shift()!().finally(() =>
      setTimeout(() => {
        this.running--
        this.start()
      }, 250),
    )
  }
}
function readJSON(file: string) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}
async function save(file: string, body: string | Buffer) {
  await fs.promises.writeFile(file + '.tmp', body)
  await fs.promises.rename(file + '.tmp', file)
}
class Library {
  folder: string
  indexPath: string
  linksPath: string
  catalogPath: string
  stamp = ''
  index: Supplemental
  records = new Map<string, Entry>()
  ids = new Set<string>()
  links: Map<string, string[]>
  queue = new Queue()
  episodes = new Map<string, { time: number; items: Episode[] }>()
  metadata = new Map<string, { time: number; value: Meta }>()
  constructor(folder: string) {
    this.folder = folder
    fs.mkdirSync(folder, { recursive: true })
    this.indexPath = path.join(folder, 'community.json')
    this.index = { ...initialIndex, ...(readJSON(this.indexPath) || {}) }
    this.linksPath = path.join(folder, 'links.json')
    const links = readJSON(this.linksPath)
    this.links = new Map(
      Array.isArray(links)
        ? links.filter((row: unknown) => Array.isArray(row) && Array.isArray(row[1]))
        : [],
    )
    this.catalogPath = path.join(folder, 'bangumi-data.json')
    this.use(bundled, 'v' + version)
    const cached = readJSON(this.catalogPath)
    if (cached?.time) {
      try {
        this.update(cached)
      } catch {
        /* fall back to the packaged index */
      }
    }
  }
  use(records: Entry[], stamp: string) {
    this.stamp = stamp
    this.records = new Map(
      records.map((item) => [item.key, this.withLinks(community.supplement(item, this.index))]),
    )
    this.ids = new Set(records.filter((x) => x.id).map((x) => x.id))
  }
  withLinks(item: Entry) {
    const base = item.media.filter((r) => !r.added)
    for (const url of (this.links.get(item.key) || []).slice(0, 12)) {
      const route = fromLink(url)
      if (route && !base.some((r) => r.url === route.url)) {
        base.push({
          ...route,
          label: route.label + ' · 自添 ' + (base.filter((r) => r.added).length + 1),
          added: true,
        })
      }
    }
    return { ...item, media: base }
  }
  editLink(key: string, input: string | number): Edited {
    const item = this.get(key)
    let links = [...(this.links.get(key) || [])]
    if (typeof input === 'string') {
      const r = fromLink(input)
      if (!r) return { error: '不支持这个链接' }
      if (item.media.some((m) => m.url === r.url)) return { error: '这条线路已在列表中' }
      if (links.length >= 12) return { error: '每部番最多添加 12 条线路' }
      links.push(r.url)
    } else {
      const route = this.route(key, input)
      if (!route.added) throw Error('Cannot remove catalog entry')
      links = links.filter((url) => url !== route.url)
    }
    const next = new Map(this.links)
    if (links.length) next.set(key, links)
    else next.delete(key)
    fs.writeFileSync(this.linksPath + '.tmp', JSON.stringify([...next]))
    fs.renameSync(this.linksPath + '.tmp', this.linksPath)
    this.links = next
    this.records.set(key, this.withLinks(item))
    return this.info(key)
  }
  validate(raw: Catalog) {
    const data = normalize(raw)
    if (data.length < bundled.length * 0.95 || !data.some((i) => i.begin >= bundled.at(-1)!.begin))
      throw Error('Incomplete index')
    return data
  }
  update({ raw, time }: { raw: Catalog; time: number }) {
    this.use(this.validate(raw), new Date(time).toISOString().slice(0, 10))
  }
  async sync() {
    return this.queue.run('sync', async () => {
      const raw = await cloud.catalog()
      const list = this.validate(raw)
      const additions = await cloud.listings(list)
      for (const [key, sources] of Object.entries(additions))
        this.index[key] = { ...this.index[key], ...sources }
      await save(this.indexPath, JSON.stringify(this.index))
      const time = Date.now()
      await save(this.catalogPath, JSON.stringify({ raw, time }))
      this.use(list, new Date(time).toISOString().slice(0, 10))
      return this.snapshot()
    })
  }
  snapshot() {
    return JSON.stringify({
      stamp: this.stamp,
      items: [...this.records.values()].map((item) =>
        publicRecord(item, this.metadata.get(item.id)?.value || baseMeta[item.id] || listing[item.id]),
      ),
      sources: [
        ...Object.entries(platforms)
          .filter(([, spec]) => spec[2])
          .map(([key, [name]]) => [key, name]),
        ...Object.entries(community.rules).map(([key, { label }]) => [key, label]),
      ],
    })
  }
  get(key: string) {
    if (!this.records.has(key)) throw Error('Unknown title')
    return this.records.get(key)!
  }
  route(key: string, index: number) {
    const item = this.get(key)
    if (!Number.isInteger(index) || !item.media[index]) throw Error('Unknown source')
    return item.media[index]
  }
  info(key: string): Info {
    const item = this.get(key)
    return {
      media: item.media.map(({ label, kind, url, one, added, site, part }) => ({
        label,
        kind,
        site,
        one,
        added,
        part,
        host: new URL(url).hostname,
      })),
      meta: this.metadata.get(item.id)?.value || baseMeta[item.id] || listing[item.id] || null,
    }
  }
  async subject(id: string, refresh = false): Promise<Meta | null> {
    if (!this.ids.has(id) || !cloud.numeric(id)) throw Error('Unknown subject')
    const file = path.join(this.folder, id + '.json')
    const cache = this.metadata.get(id) || readJSON(file)
    if (cache?.time > Date.now() - 86400000 && cache.value) {
      this.metadata.set(id, cache)
      return cache.value
    }
    if (!refresh && baseMeta[id]) return baseMeta[id]
    return this.queue.run('info-' + id, async () => {
      try {
        const value = await cloud.subject(id)
        const entry = { time: Date.now(), value }
        this.metadata.set(id, entry)
        await save(file, JSON.stringify(entry)).catch(() => {})
        return value
      } catch {
        return cache?.value || baseMeta[id] || null
      }
    })
  }
  async cover(id: string): Promise<Buffer> {
    if (!this.ids.has(id) || !cloud.numeric(id)) throw Error('Unknown cover')
    const file = path.join(this.folder, id + '.jpg')
    try {
      return await fs.promises.readFile(file)
    } catch {}
    try {
      return await fs.promises.readFile(path.join(__dirname, 'data', 'covers', id + '.jpg'))
    } catch {}
    const cover =
      this.metadata.get(id)?.value?.cover || listing[id]?.cover || (await this.subject(id))?.cover
    if (!cover) throw Error('No cover')
    const download = (url: string) =>
      this.queue.run('image-' + id, async () => {
        const bytes = await cloud.poster(url)
        await save(file, bytes).catch(() => {})
        return bytes
      })
    try {
      return await download(cover)
    } catch (error) {
      const fresh = await this.subject(id, true)
      if (!fresh?.cover || fresh.cover === cover) throw error
      return download(fresh.cover)
    }
  }
  episodeList(key: string, index: number): Episode[] {
    const r = this.route(key, index)
    const code = episodeKey(r)
    return this.episodes.get(code)?.items || baseEpisodes[code] || []
  }
  async refreshEpisodes(key: string, index: number, force = false): Promise<Episode[]> {
    const r = this.route(key, index)
    if (!['bilibili', 'gamer', 'iyfn', 'giri'].includes(r.kind) || r.one) return []
    const code = episodeKey(r)
    const cache = this.episodes.get(code)
    if (!force && cache && cache.time > Date.now() - 1800000) return cache.items
    return this.queue.run('episodes-' + code, async () => {
      const items = await cloud.episodes(r.kind, r.id, r.line)
      if (!items.length) throw Error('No available episodes')
      this.episodes.set(code, { items, time: Date.now() })
      return items
    })
  }
  link(key: string, index: number, episode: string | null) {
    const route = this.route(key, index)
    if (episode == null) return route.url
    const found = this.episodeList(key, index).find((ep) => ep.id === episode)
    if (!found) throw Error('Unknown episode')
    return destination(route, found)
  }
  search(key: string, site: string) {
    return searchURL(this.get(key), site)
  }
}
export { Library }
