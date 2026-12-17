'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { parseCollection, collectionLink } = require('../app/collections.cjs')
const { Library } = require('../app/library.cjs')
const { allowMain } = require('../app/security.cjs')
const { prepare, select } = require('../src/schedule.ts')
const bvid = 'BV1aB2cD3eF4',
  second = 'BV1fE2dC3bA4'
const base = 'https://www.bilibili.com/video/' + bvid + '/'
const pages = Array.from({ length: 12 }, (_, i) => ({ page: i + 1, part: 'Part ' + (i + 1) }))

test('one BV imports twelve parts in order, even after reopening an older saved link', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fanshu-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const key = '525565'
  const first = new Library(folder)
  const index = first.get(key).media.length
  first.editLink(key, base + '?p=7&share_source=example')
  const lib = new Library(folder)
  assert.equal(lib.info(key).media[index].part, '7')
  assert.equal(lib.link(key, index, null), base + '?p=7')
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://api.bilibili.com/x/web-interface/view?bvid=' + bvid)
    return Response.json({ code: 0, data: { bvid, pages: [...pages].reverse() } })
  })
  const rows = await lib.refreshEpisodes(key, index)
  assert.equal(rows.length, 12)
  for (const [i, row] of rows.entries()) {
    assert.equal(row.label, String(i + 1))
    const url = lib.link(key, index, row.id)
    assert.equal(url, i === 0 ? base : base + '?p=' + (i + 1))
    assert.ok(allowMain('bilibili', url))
  }
  assert.throws(() => lib.link(key, index, bvid + ':13'))
  assert.throws(() => lib.link(key, index, second + ':1'))
  await lib.refreshEpisodes(key, index)
  assert.equal(fetch.mock.callCount(), 1)
  await lib.refreshEpisodes(key, index, true)
  assert.equal(fetch.mock.callCount(), 2)
})
test('multi-video collections retain section order and the pasted video, ignoring arbitrary URLs', () => {
  const first = { bvid: second, title: 'Intro', url: 'https://example.org/' }
  const video = {
    bvid,
    pages: [{ page: 1 }],
    ugc_season: { sections: [{ episodes: [first, first] }, { episodes: [{ bvid }, { bvid: '../bad' }] }] },
  }
  const rows = parseCollection(video, bvid)
  assert.deepEqual(
    rows.map((row) => row.id),
    [second + ':1', bvid + ':1'],
  )
  assert.equal(rows[1].selected, true)
  assert.equal(collectionLink(rows[0].id), 'https://www.bilibili.com/video/' + second + '/')
  assert.deepEqual(parseCollection(video, second), [])
  video.ugc_season.sections.pop()
  assert.deepEqual(
    parseCollection(video, bvid).map((x) => x.id),
    [bvid + ':1'],
  )
})
test('invalid pages cannot change the host, inject query fields or create duplicate parts', () => {
  const invalid = [0, -1, 1.2, '1&x=1', null, {}, ['2'], 10000].map((page) => ({ page }))
  assert.equal(parseCollection({ bvid, pages: [...pages, ...invalid, ...pages] }, bvid).length, 12)
  for (const id of [bvid + ':0', bvid + ':2&other', bvid + ':1:2', 'invalid:2'])
    assert.throws(() => collectionLink(id))
})
test('English titles and original titles share search terms across UI languages', () => {
  const raw = {
    key: '1',
    aliases: ['示例', '原題', 'Sample'],
    title: '原題',
    english: 'Sample',
    begin: 0,
    providers: [],
  }
  for (const language of ['en', 'zh']) {
    const rows = prepare([{ ...raw }], 8, language)
    assert.equal(rows[0].name, language === 'en' ? 'Sample' : '示例')
    for (const query of raw.aliases)
      assert.equal(select(rows, { query, page: 'search', day: -1 }).matches.length, 1)
  }
})
