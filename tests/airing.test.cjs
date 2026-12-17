'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { normalize } = require('../app/catalog.cjs')
const { data } = require('../app/data/catalog.json')
const { airingStatus, prepare, select, timelineGroups } = require('../src/schedule.ts')
const { strings } = require('../src/i18n.ts')
const zh = strings('zh'),
  en = strings('en')
const item = (key, zone = 8) => prepare([{ ...data.find((v) => v.key === key) }], zone)[0]
const now = Date.parse('2026-11-20T12:00:00Z')
const label = (i, locale = zh, at = now) => locale.schedule(i, airingStatus(i, at))

test('finished shows display the premiere year in both languages', () => {
  const last = item('356774')
  assert.equal(airingStatus(last, now), 'finished')
  assert.equal(label(last), '2022年')
  assert.equal(label(last, en), '2022')
  assert.equal(label(item('525565')), '2026年')
  const acrossYears = { ...last, end: Date.parse('2023-02-14T15:30:00Z') }
  assert.equal(label(acrossYears), '2022年')
})

test('a TV show switches from premiere to airing to finished at the actual boundaries', () => {
  const show = item('525565')
  assert.equal(airingStatus(show, show.begin - 1), 'upcoming')
  assert.match(label(show, zh, show.begin - 1), /首播$/)
  assert.equal(airingStatus(show, show.begin), 'airing')
  assert.equal(airingStatus(show, show.end - 1), 'airing')
  assert.equal(airingStatus(show, show.end), 'finished')
  assert.equal(airingStatus({ ...show, type: 'movie', end: null }, now), 'finished')
})

test('later weekly slots use the selected time zone and preserve the original season', () => {
  const [show] = normalize({
    items: [
      {
        title: 'Series',
        type: 'tv',
        sites: [],
        begin: '2020-04-12T10:00:00Z',
        end: '',
        broadcast: 'R/2026-10-03T15:30:00Z/P7D',
      },
    ],
  })
  const [beijing] = prepare([{ ...show }], 8)
  const [tokyo] = prepare([{ ...show }], 9)
  assert.equal(beijing.date.year, 2020)
  assert.equal(airingStatus(beijing, now), 'airing')
  assert.equal(label(beijing), '周六 23:30')
  assert.equal(label(tokyo, en), 'Sun 00:30')
  assert.equal(select([beijing], { page: 'season', quarter: 2020 * 4 + 1, day: 5 }).matches.length, 1)
  assert.equal(label({ ...beijing, weeklyAt: undefined }), '不定期更新')
})

test('mixed watchlists group only current broadcasts by weekday and completed shows by year', () => {
  const old = item('356774'),
    newer = item('525565'),
    weekly = item('554779')
  const groups = timelineGroups([old, newer, weekly], now)
  assert.deepEqual(
    groups.map((g) => g.key),
    [5, 2026, 2022],
  )
  assert.deepEqual(
    groups.map((g) => g.archive),
    [false, true, true],
  )
  assert.deepEqual(
    timelineGroups([old, newer, weekly], now, 2).map((g) => g.key),
    [5, 2026],
  )
  assert.equal(groups.flatMap((g) => g.items).length, 3)
})
