'use strict'
const fs = require('node:fs')
const path = require('node:path')
const cloud = require('../app/cloud.cjs')
const source = require('bangumi-data')
const at = path.resolve(__dirname, '../app/data')
const version = require('bangumi-data/package.json').version
const read = (name) =>
  fs.existsSync(path.join(at, name)) ? JSON.parse(fs.readFileSync(path.join(at, name), 'utf8')) : {}
const write = (name, data) => fs.writeFileSync(path.join(at, name), JSON.stringify(data))
const meta = read('meta.json')
const resources = read('episodes.json')
const covers = path.join(at, 'covers')
fs.mkdirSync(covers, { recursive: true })
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function enrich() {
  const records = source.items
    .filter(
      (i) =>
        i.begin >= '2025-09-30' ||
        /葬送的芙莉莲|孤独摇滚|鬼灭之刃|进击的巨人|迷宫饭|间谍过家家|擅长逃跑|夏目友人帐|咒术回战|胆大党|紫罗兰永恒花园|你的名字。|重启人生|我推的孩子|药屋少女|蓝色监狱|莉可丽丝|轻音少女|吹响！|命运石之门|凉宫春日的忧郁|跃动青春/.test(
          i.titleTranslate['zh-Hans']?.[0],
        ),
    )
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.begin) - Date.parse('2026-10-09')) -
        Math.abs(Date.parse(b.begin) - Date.parse('2026-10-09')),
    )
  let count = 0
  async function worker() {
    while (records.length) {
      const row = records.shift()
      const id = row.sites.find((s) => s.site === 'bangumi')?.id
      if (!cloud.numeric(id)) continue
      const out = path.join(covers, id + '.jpg')
      if (!meta[id] || !fs.existsSync(out) || process.argv.includes('--refresh')) {
        try {
          meta[id] = await cloud.subject(id)
          if (meta[id].cover) fs.writeFileSync(out, await cloud.poster(meta[id].cover))
        } catch (e) {
          console.warn('Bangumi', id, e.message)
        }
        await pause(750)
      }
      for (const s of row.sites.filter((s) => ['gamer', 'bilibili'].includes(s.site))) {
        if (!cloud.numeric(s.id)) continue
        const key = s.site + ':' + s.id
        if (resources[key] && !process.argv.includes('--refresh')) continue
        try {
          const items = await cloud.episodes(s.site, s.id)
          if (items.length) resources[key] = items
        } catch (e) {
          console.warn(key, e.message)
        }
        await pause(500)
      }
      if (++count % 20 === 0) {
        console.log(count, 'done', Object.keys(resources).length, 'with episodes')
        write('meta.json', meta)
        write('episodes.json', resources)
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  write('meta.json', meta)
  write('episodes.json', resources)
  console.log(
    count,
    'subjects checked',
    Object.keys(meta).length,
    'metadata',
    Object.keys(resources).length,
    'episode lists',
  )
}
async function communityEpisodes() {
  const index = read('community.json')
  const { rules } = require('../app/community.cjs')
  let count = 0
  for (const entry of Object.values(index)) {
    for (const [kind, id] of Object.entries(entry)) {
      const key = kind + ':' + id
      if (
        !Object.hasOwn(rules, kind) ||
        !cloud.numeric(id) ||
        (!process.argv.includes('--refresh') && resources[key])
      )
        continue
      try {
        const episodes = await cloud.episodes(kind, id)
        if (episodes.length) {
          resources[key] = episodes
          count++
        }
        if (count % 10 === 0) write('episodes.json', resources)
      } catch (e) {
        console.warn(key, e.message)
      }
      await pause(1100)
    }
  }
  write('episodes.json', resources)
  console.log('Added', count, 'public episode lists')
}
if (process.argv.includes('--community'))
  communityEpisodes().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
else if (process.argv.includes('--enrich'))
  enrich().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
else {
  const { normalize } = require('../app/catalog.cjs')
  const data = normalize(source)
  write('catalog.json', { version, data })
  console.log(version, data.length, 'records')
}
