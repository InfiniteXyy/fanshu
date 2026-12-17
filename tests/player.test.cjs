'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseEpisodes, matchIndex, seriesURL, supplement } = require('../app/community.cjs')
const { fromLink, destination } = require('../app/catalog.cjs')
const { parseSeason, parseGamer } = require('../app/cloud.cjs')
const {
  allowRequest,
  allowMain,
  optionsForVideo,
  denyCapabilities,
  videoStatus,
  isGamerGooglePopup,
  isGiriPlayer,
} = require('../app/security.cjs')
const { weekFor, firstWeekForDay, inQuarter, selectionForDate } = require('../src/calendar.ts')
const examples = {
  iyfn: 'https://www.iyfn.cc/vod/2026198329',
  giri: 'https://bg.girigirilove.com/playGV27203-1-1/',
}
test('Bilibili video links retain the BV ID and part, dropping tracking and other destinations', () => {
  const url = 'https://www.bilibili.com/video/BV1aB2cD3eF4/'
  const route = fromLink(url)
  assert.equal(route.kind, 'bilibili')
  assert.equal(route.one, false)
  assert.equal(destination(route, null), url)
  for (const h of ['m.bilibili.com', 'www.bilibili.com', 'bilibili.com']) {
    const r = fromLink('https://' + h + '/video/BV1aB2cD3eF4?from=search&p=12&url=other#frag')
    assert.equal(r.url, url + '?p=12')
    assert.ok(allowMain('bilibili', r.url))
    assert.ok(!allowMain('bilibili', r.url, true))
  }
  for (const bad of [
    url + '?p=1&p=2',
    url + '?p=0',
    url + '?p=-2',
    url + '?p=1%26url',
    url + 'jump',
    url.replace('.com/', '.com.example/'),
    url.replace('https', 'http'),
    url.replace('BV1a', 'BV'),
  ])
    assert.equal(fromLink(bad), null)
})
test('only approved playback requests use additional media and player resources', () => {
  for (const [site, type, url] of [
    ['gamer', 'media', 'https://bahamut.akamaized.net/sample.ts'],
    ['gamer', 'script', 'https://s0.2mdn.net/instream/video/client.js'],
    ['gamer', 'xhr', 'https://ads.aralego.com/vast'],
    ['youtube', 'script', 'https://www.google.com/js/th/test-123.js'],
    ['youtube', 'xhr', 'https://googleads.g.doubleclick.net/pagead/id'],
  ]) {
    assert.equal(allowRequest(site, type, url, true), true)
    assert.equal(allowRequest(site, type, url, false), false)
    assert.equal(allowRequest(site, type, url.replace('https', 'http'), true), false)
    assert.equal(allowRequest(site, 'mainFrame', url, true), false)
    assert.equal(allowRequest('iyfn', type, url, true), false)
  }
  assert.equal(allowRequest('youtube', 'script', 'https://www.google.com/unrelated.js', true), false)
  assert.equal(allowRequest('gamer', 'script', 'https://s0.2mdn.net/other.js', true), false)
  assert.equal(allowRequest('iyfn', 'script', 'https://v.fengbao14.com/test', true), false)
  assert.equal(allowRequest('iyfn', 'media', 'https://v.fengbao14.com/test', true), true)
})
test('Google handoff is limited to the official popup and never becomes a login navigation', () => {
  const u = 'https://user.gamer.com.tw/social_login_auth.php?platform=google'
  assert.equal(isGamerGooglePopup(u + '&mode=login'), true)
  assert.equal(allowMain('gamer', u, true), false)
  for (const bad of [
    u + '&platform=google',
    u.replace('user.', ''),
    u.replace('.tw/', '.tw.example/'),
    u.replace('https', 'http'),
    u.replace('google', 'facebook'),
    u.replace('user.', 'fake@user.'),
  ])
    assert.equal(isGamerGooglePopup(bad), false)
})
test('only the designated video frame can supply limited playback status', () => {
  assert.ok(isGiriPlayer('https://pl.girigirilove.com/addons/aplyer/atom.php?video=1'))
  assert.ok(!isGiriPlayer('https://pl.girigirilove.com.example/addons/aplyer/atom.php'))
  assert.equal(videoStatus({ ai: 'invalid' }), null)
  assert.deepEqual(
    videoStatus({
      ai: 'ad',
      dm: [],
      width: Infinity,
      height: 720,
      speed: 80,
      episode: 1,
      failed: true,
      url: 'x',
    }),
    { ai: 'ad', dm: null, width: 0, height: 720, speed: 1, episode: false, failed: true },
  )
})
test('weekly selector uses Monday, actual dates, time zones and quarter edges', () => {
  const now = Date.parse('2026-12-16T16:01:00Z')
  const current = weekFor(8107, 8, 0, now)
  assert.deepEqual(
    current.map((d) => d.date),
    [14, 15, 16, 17, 18, 19, 20],
  )
  assert.deepEqual(
    current.map((d) => d.day),
    [0, 1, 2, 3, 4, 5, 6],
  )
  assert.equal(weekFor(8107, 8, -1, now)[0].date, 7)
  assert.equal(weekFor(8107, 8, 2, now)[4].full, '2027-01-01')
  assert.equal(firstWeekForDay(8107, 8, 6, Date.parse('2026-12-31T13:00:00Z')), -1)
  assert.equal(firstWeekForDay(8107, 8, 0, Date.parse('2026-10-01T12:00:00Z')), 1)
  assert.equal(inQuarter(weekFor(8107, 8, 3, now), 8107), false)
  assert.equal(selectionForDate('2026-02-31', 8, now), null)
  for (const iso of ['2026-09-30', '2026-10-01', '2026-11-26', '2026-12-17', '2026-12-31', '2027-01-01']) {
    const { quarter, day, week } = selectionForDate(iso, 8, now)
    assert.equal(weekFor(quarter, 8, week, now)[day].full, iso)
  }
})
test('both supplied links have cached lists, strip tracking, and validate site and episode identity', () => {
  const routes = supplement(
    { key: '554779', media: [{ kind: 'external' }] },
    require('../app/data/community.json'),
  ).media
  for (const r of routes) {
    assert.equal(r.url, examples[r.kind])
    assert.equal(fromLink(r.url + '?token=secret#test').url, r.url)
    assert.ok(allowMain(r.kind, r.url))
    assert.ok(!allowMain(r.kind, r.url, true))
    const eps = require('../app/data/episodes.json')[r.kind + ':' + r.id]
    assert.ok(eps.length >= 10)
    for (const ep of eps) assert.ok(allowMain(r.kind, destination(r, ep)))
  }
  assert.equal(routes.length, 2)
  assert.equal(seriesURL('giri', '27203', '2'), 'https://bg.girigirilove.com/playGV27203-2-1/')
  assert.throws(() => seriesURL('giri', '27203', '/../../'))
  for (const link of [
    'http://www.iyfn.cc/vod/42',
    'https://www.iyfn.cc.example/vod/42',
    'https://bg.girigirilove.com@other.host/playGV27203-1-1/',
    'https://bg.girigirilove.com/playGV27203-1-a/',
    'https://www.iyfn.cc/vod/0',
    'https://www.netflix.com/title/123',
  ])
    assert.equal(fromLink(link), null)
})
test('public episode parsers constrain IDs, remove duplicates, ignore unrelated seasons and anchors', () => {
  const html = ['22-1-3', '22-1-1', '22-1-1', '23-1-2', '22-2-4']
    .map((i) => '<a href="/playGV' + i + '/"></a>')
    .join('')
  assert.deepEqual(
    parseEpisodes('giri', '22', html).map((x) => x.id),
    ['1', '3'],
  )
  assert.deepEqual(
    parseEpisodes('iyfn', '42', `<li onclick="gotof('ep2', '2')"><li onclick="gotof('ep1','1')">`).map(
      (x) => x.id,
    ),
    ['1', '2'],
  )
  const initial = parseGamer(
    '<a href="//ani.gamer.com.tw/animeVideo.php?sn=1">1</a><a href="//ani.gamer.com.tw/animeVideo.php?sn=2">更多</a>',
  )
  assert.equal(initial.length, 1)
  const list =
    '<section class="season"><a href="?sn=1" data-ani-video-sn="1">1</a><a href="?sn=2" data-ani-video-sn="2">2</a></section>'
  assert.equal(parseSeason(list, initial).length, 2)
  assert.deepEqual(parseSeason(list, [{ id: '8', label: '8' }]), [{ id: '8', label: '8' }])
  const title = { key: '1', begin: Date.UTC(2026, 1), aliases: ['冬季动画'] }
  const page = { giri: '<a href="/GV19/" title="冬季动画">' }
  assert.deepEqual(matchIndex([title], page), { 1: { giri: '19' } })
  assert.deepEqual(matchIndex([title, { ...title, key: '2' }], page), {})
})
test('player preferences never pass URLs, scripts, property names or unbounded values into an isolated world', () => {
  assert.deepEqual(
    optionsForVideo({ ai: '1', dm: 'no', speed: '1);go()', opacity: Infinity, ref: 'file:///' }, '0;run()'),
    { ai: false, dm: true, speed: 1, opacity: 100, episode: 0 },
  )
  assert.deepEqual(optionsForVideo({ ai: true, dm: false, speed: 1.25, opacity: -5 }, '7'), {
    ai: true,
    dm: false,
    speed: 1.25,
    opacity: 10,
    episode: 7,
  })
})
test('community sessions exclude other sites, request types, tracking scripts and unapproved frames', () => {
  for (const site of Object.keys(examples)) {
    for (const url of [
      'file:///test',
      'fanke://app/index.html',
      'https://localhost/',
      'https://passport.bilibili.com/login',
      'https://127.0.0.1/',
      'https://tracker.example/',
    ])
      for (const key of ['mainFrame', 'subFrame', 'media', 'script', 'xhr', 'webSocket'])
        assert.equal(allowRequest(site, key, url), false)
  }
  assert.ok(allowRequest('giri', 'subFrame', 'https://pl.girigirilove.com/addons/aplyer/atom.php?vid=1'))
  assert.ok(!allowRequest('giri', 'subFrame', 'https://pl.girigirilove.com/foo'))
  assert.ok(!allowRequest('giri', 'script', 'https://bg.girigirilove.com/banner.js'))
  assert.ok(allowRequest('iyfn', 'media', 'https://fengbao13.com/test.mp4'))
  assert.ok(!allowRequest('iyfn', 'script', 'https://fengbao13.com/t.js'))
})
test('fullscreen is gesture scoped, no automatic-fullscreen or other permissions', () => {
  const ses = { on() {} }
  for (const k of [
    'setPermissionCheckHandler',
    'setPermissionRequestHandler',
    'setDevicePermissionHandler',
    'setDisplayMediaRequestHandler',
  ])
    ses[k] = (fn) => (ses[k] = fn)
  const active = {}
  denyCapabilities(ses, (wc, url, gesture) => wc === active && url === 'https://example.com' && gesture)
  function request(wc, name) {
    let value
    ses.setPermissionRequestHandler(wc, name, (b) => (value = b), { requestingUrl: 'https://example.com' })
    return value
  }
  assert.equal(request(active, 'fullscreen'), true)
  assert.equal(request({}, 'fullscreen'), false)
  for (const key of [
    'automatic-fullscreen',
    'display-capture',
    'media',
    'keyboardLock',
    'openExternal',
    'usb',
    'camera',
  ])
    assert.equal(request(active, key), false)
})
