'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { Library } = require('../app/library.cjs')
const { normalize, fromLink, routes } = require('../app/catalog.cjs')
const { numeric, parseGamer, poster } = require('../app/cloud.cjs')
const {
  securePreferences: p,
  allowMain,
  allowRequest,
  denyCapabilities,
  localSender,
  playerBounds,
} = require('../app/security.cjs')
const { dateInfo, select, prepare } = require('../src/schedule.ts')
const { data } = require('../app/data/catalog.json')
const media = data.flatMap((i) => i.media)
const work = path.resolve(__dirname, '../.work')
fs.mkdirSync(work, { recursive: true })
function lib() {
  return new Library(fs.mkdtempSync(path.join(work, 'library-')))
}

test('packaged catalog contains every record and no duplicate internal keys', () => {
  assert.equal(data.length, require('bangumi-data').items.length)
  assert.equal(new Set(data.map((i) => i.key)).size, data.length)
  assert.ok(data.every((i) => Number.isFinite(i.begin) && i.aliases.length))
  assert.ok(data.every((i) => i.media.length === new Set(i.media.map((r) => r.url)).size))
  const available = normalize(require('bangumi-data')).flatMap((i) => i.media)
  assert.equal(media.length, available.length)
  assert.ok(media.length > 7200 && media.every((r) => allowMain(r.kind, r.url)))
  assert.deepEqual(
    routes([
      { site: 'netflix', id: '123' },
      { site: 'disneyplus', id: '123' },
    ]),
    [],
  )
})
test('calendar respects local midnight, quarter and Monday boundaries', () => {
  const now = Date.parse('2026-09-30T16:30:00Z')
  assert.equal(dateInfo(now, 8).q, 2026 * 4 + 3)
  assert.equal(dateInfo(now, 8).time, '00:30')
  assert.equal(dateInfo(now, 8).day, 3)
  assert.equal(dateInfo(now - 3600000, 8).q, 2026 * 4 + 2)
  assert.equal(dateInfo(now - 3600000, 9).q, 2026 * 4 + 3)
  assert.equal(dateInfo(Date.parse('2026-10-04T16:00:00Z'), 8).day, 0)
})
test('search, favorites, filters and timeline agree with the local index', () => {
  const { items } = JSON.parse(lib().snapshot())
  prepare(items, 8)
  const s = { page: 'season', quarter: 2026 * 4 + 3, day: -1, sort: 'hot' }
  const all = select(items, s)
  assert.equal(all.matches.length, 85)
  assert.equal(
    all.counts.reduce((a, b) => a + b),
    85,
  )
  assert.equal(select(items, { ...s, day: 4 }).matches.length, all.counts[4])
  const timeline = select(items, { ...s, view: 'timeline' }).matches
  assert.ok(
    timeline.every(
      (v, i) => !i || timeline[i - 1].date.day + timeline[i - 1].date.time <= v.date.day + v.date.time,
    ),
  )
  assert.ok(select(items, { ...s, provider: 'gamer' }).matches.every((i) => i.providers.includes('gamer')))
  for (const query of ['正反対な君と僕', '正相反的你与我', 'You and I Are Polar Opposites']) {
    assert.equal(select(items, { ...s, page: 'search', query }).matches[0].key, '525565')
  }
  assert.equal(
    select(items, { ...s, page: 'favorites', favorites: { 525565: 1 } }).matches[0].key,
    '525565',
  )
  assert.equal(
    select(items, { ...s, page: 'history', history: { 525565: { at: 9 }, 554779: { at: 2 } } }).matches[0]
      .key,
    '525565',
  )
})
test('catalog URL templates, unknown sites and untrusted URL fields cannot dictate navigation', () => {
  assert.throws(() => normalize({ items: 'bad' }))
  assert.deepEqual(
    routes([
      { site: '__proto__', id: '123' },
      { site: 'qq', id: 's/../bad' },
      { site: 'bilibili', id: '@bad.host' },
      { site: 'youtube', id: 'a?url=evil' },
    ]),
    [],
  )
  const [first] = routes([
    { site: 'youtube', id: 'PL_abcd', url: 'https://www.youtube.com.evil.test/show/VLPL_abcd' },
  ])
  assert.equal(first.url, 'https://www.youtube.com/playlist?list=PL_abcd')
  assert.equal(
    routes([
      { site: 'gamer', id: '5' },
      { site: 'gamer_hk', id: '5' },
    ]).length,
    1,
  )
})
test('manual links are reconstructed from validated IDs and stripped of identifying fields', () => {
  assert.equal(
    fromLink('https://www.bilibili.com/bangumi/play/ep123?share_source=test#e').url,
    'https://www.bilibili.com/bangumi/play/ep123',
  )
  assert.equal(fromLink('https://ani.gamer.com.tw/animeVideo.php?foo=abc&sn=23').id, 'sn23')
  assert.equal(
    fromLink('https://youtu.be/1234567890A?si=abc').url,
    'https://www.youtube.com/watch?v=1234567890A',
  )
  for (const input of [
    'file:///C:/temp',
    'javascript:alert(1)',
    'https://www.youtube.com/redirect?q=123',
    'https://www.bilibili.com@bad.test/bangumi/play/ep123',
    'http://ani.gamer.com.tw/animeVideo.php?sn=123',
    'https://www.bilibili.com:444/bangumi/play/ep123',
    'https://m.test/',
    'https://www.youtube.com.evil.test/watch?v=1234567890A',
    'https://user:pass@ani.gamer.com.tw/animeVideo.php?sn=5',
    'https://www.bilibili.com/bangumi/play/ep12%2f..',
    null,
    42,
  ])
    assert.equal(fromLink(input), null)
})
test('saved links are scoped to the show, survive restart and never remove bundled routes', () => {
  const l = lib(),
    key = '554779'
  const index = l.get(key).media.length
  const input = 'https://www.bilibili.com/bangumi/play/ss123?token=tracking'
  assert.ok(l.editLink(key, input).media[index].added)
  assert.ok(l.editLink(key, input).error)
  assert.ok(!fs.readFileSync(l.linksPath, 'utf8').includes('tracking'))
  const next = new Library(l.folder)
  assert.equal(next.link(key, index), 'https://www.bilibili.com/bangumi/play/ss123')
  assert.throws(() => next.editLink(key, 0))
  assert.equal(next.editLink(key, index).media.length, index)
})
test('episode lookup is bounded to known titles, known sources and known episodes', () => {
  const l = lib(),
    key = '525565'
  const eps = l.episodeList(key, 0)
  assert.ok(eps.length === 12 && l.episodeList(key, 1).length === 12)
  assert.match(l.link(key, 0, eps[0].id), /^https:\/\/www\.bilibili\.com\/bangumi\/play\/ep\d+$/)
  assert.match(
    l.link(key, 1, l.episodeList(key, 1)[0].id),
    /^https:\/\/ani\.gamer\.com\.tw\/animeVideo\.php\?sn=\d+$/,
  )
  assert.throws(() => l.link(key, 1, '99999999999'))
  assert.throws(() => l.link(key, '__proto__'))
  assert.throws(() => l.link('https://example.org', 0))
  assert.throws(() => l.search(key, 'file:'))
  assert.throws(() => l.validate({ items: [] }))
  assert.deepEqual(
    parseGamer(
      '<a href="//ani.gamer.com.tw/animeVideo.php?sn=5">4</a><a href="//bad.test/animeVideo.php?sn=6">5</a>',
    ),
    [{ id: '5', label: '4' }],
  )
})
test('cover downloads only accept Bangumi JPEG paths', async () => {
  for (const id of [[], true, '001', '1e6', '../7', -7]) assert.equal(numeric(id), false)
  for (const url of [
    'http://lain.bgm.tv/pic/cover/l/12/34/1234.jpg',
    'https://127.0.0.1/a.jpg',
    'file:///file.jpg',
    'https://lain.bgm.tv/pic/cover/l/12/34/1234.svg',
    'https://lain.bgm.tv.example.org/pic/cover/l/12/34/1234.jpg',
  ])
    await assert.rejects(poster(url))
})
test('sessions are partitioned by service and reject lookalikes, insecure schemes and nonstandard ports', () => {
  const valid = 'https://www.bilibili.com/bangumi/play/ep2687638'
  assert.ok(allowMain('bilibili', valid))
  assert.ok(!allowMain('bilibili', valid, true))
  assert.ok(allowMain('bilibili', 'https://passport.bilibili.com/login', true))
  assert.ok(!allowMain('gamer', valid))
  assert.ok(allowRequest('bilibili', 'media', 'https://cdn.bilivideo.com/video.mp4'))
  assert.ok(!allowRequest('gamer', 'media', 'https://cdn.bilivideo.com/video.mp4'))
  for (const url of [
    'fanke://app/index.html',
    'http://www.bilibili.com/',
    'file:///c:/windows/',
    'https://www.bilibili.com.evil.test/bangumi/play/ep2687638',
    'https://www.bilibili.com:8443/bangumi/play/ep51',
    'javascript:alert(0)',
    'data:text/html,test',
    'https://www.bilibili.com@127.0.0.1',
    'https://[::1]/',
    'https://maliciousbilibili.com',
    'https://www.bilibili.com./bangumi/play/ep51',
  ]) {
    for (const type of ['mainFrame', 'subFrame', 'script', 'xhr', 'webSocket'])
      assert.equal(allowRequest('bilibili', type, url), false)
  }
})
test('no node, page privileges, device grants, screen recording or downloads', () => {
  assert.ok(p.sandbox && p.contextIsolation && p.webSecurity)
  assert.ok(
    !p.nodeIntegration &&
      !p.nodeIntegrationInWorker &&
      !p.nodeIntegrationInSubFrames &&
      !p.webviewTag &&
      !p.allowRunningInsecureContent &&
      !p.devTools,
  )
  const ses = {}
  for (const key of [
    'setPermissionCheckHandler',
    'setPermissionRequestHandler',
    'setDevicePermissionHandler',
    'setDisplayMediaRequestHandler',
  ])
    ses[key] = (fn) => {
      ses[key] = fn
    }
  ses.on = (key, fn) => {
    ses[key] = fn
  }
  denyCapabilities(ses)
  assert.equal(ses.setPermissionCheckHandler(), false)
  assert.equal(ses.setDevicePermissionHandler(), false)
  ses.setPermissionRequestHandler({}, 'openExternal', (b) => assert.equal(b, false))
  ses.setDisplayMediaRequestHandler({}, (s) => assert.deepEqual(s, {}))
  let prevented = false
  ses['will-download']({
    preventDefault: () => {
      prevented = true
    },
  })
  assert.ok(prevented)
})
test('only the local main frame may call IPC, and the player cannot cover the title bar', () => {
  const entry = 'fanke://app/index.html',
    frame = { url: entry }
  const wc = { mainFrame: frame, isDestroyed: () => false }
  assert.ok(localSender({ sender: wc, senderFrame: frame }, wc, entry))
  assert.ok(!localSender({ sender: wc, senderFrame: { url: entry } }, wc, entry))
  assert.ok(!localSender({ sender: {}, senderFrame: frame }, wc, entry))
  frame.url = 'https://www.bilibili.com'
  assert.ok(!localSender({ sender: wc, senderFrame: frame }, wc, entry))
  assert.equal(playerBounds({ x: NaN }, {}), null)
  assert.deepEqual(
    playerBounds({ x: -10, y: -20, width: 9000, height: 9000 }, { width: 960, height: 640 }),
    { x: 0, y: 56, width: 960, height: 584 },
  )
})
