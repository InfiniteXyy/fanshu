import type { Item, Show, ViewState, Day } from './contracts'
const pad = (n: number) => String(n).padStart(2, '0')
export function dateInfo(epoch: number, zone: number): Day {
  const d = new Date(epoch + zone * 3600000)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  return {
    q: year * 4 + Math.floor(month / 3),
    year,
    month: month + 1,
    date: d.getUTCDate(),
    day: (d.getUTCDay() + 6) % 7,
    time: pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()),
    full: year + '-' + pad(month + 1) + '-' + pad(d.getUTCDate()),
  }
}
export function normalized(s: string) {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}
export function airingStatus(show: Pick<Show, 'begin' | 'end' | 'type'>, now = Date.now()) {
  if (now < show.begin) return 'upcoming'
  if (show.end != null && now >= show.end) return 'finished'
  // An open-ended TV or web schedule can span many seasons.
  return show.type === 'tv' || show.type === 'web' ? 'airing' : 'finished'
}

export function prepare(items: Show[], zone: number, locale = 'zh'): Item[] {
  return items.map((item) => {
    const date = dateInfo(item.begin, zone)
    return Object.assign(item, {
      name: locale === 'en' ? item.english || item.title : item.aliases[0],
      date,
      slot: item.weeklyAt == null || item.weeklyAt === item.begin ? date : dateInfo(item.weeklyAt, zone),
      terms: item.aliases.map(normalized),
    })
  })
}

// Keep the weekly schedule for active titles. Older titles form a premiere archive by year.
export function timelineGroups(rows: Item[], now = Date.now(), limit = rows.length) {
  const days = Array.from({ length: 7 }, (): Item[] => [])
  const years = new Map<number, Item[]>()
  for (const item of rows) {
    if (airingStatus(item, now) !== 'finished') {
      days[item.slot.day].push(item)
      continue
    }
    const year = item.date.year
    const list = years.get(year)
    if (list) list.push(item)
    else years.set(year, [item])
  }
  const groups = [
    ...days.map((items, key) => ({ key, items, archive: false })),
    ...[...years]
      .sort(([a], [b]) => b - a)
      .map(([key, items]) => ({
        key,
        items: items.sort((a, b) => a.begin - b.begin),
        archive: true,
      })),
  ]
  // Paginate after grouping, so scrolling cannot insert older titles above the visible rows.
  return groups.flatMap((group) => {
    if (!group.items.length || limit <= 0) return []
    const items = group.items.slice(0, limit)
    limit -= items.length
    return [{ ...group, items }]
  })
}

export function select(items: Item[], state: ViewState) {
  let group: Item[]
  if (state.page === 'search') {
    const search = normalized(state.query)
    group = !search ? [] : items.filter((i) => i.terms.some((alias) => alias.includes(search)))
  } else if (state.page === 'favorites') group = items.filter((i) => state.favorites[i.key])
  else if (state.page === 'history') group = items.filter((i) => state.history[i.key])
  else group = items.filter((i) => i.date.q === state.quarter)
  const counts = Array(7).fill(0)
  const matches = group.filter((i) => {
    if (state.type && i.type !== state.type) return false
    if (state.provider && !i.providers.includes(state.provider)) return false
    counts[i.slot.day]++
    return state.day < 0 || i.slot.day === state.day
  })
  matches.sort((a, b) => {
    if (state.page === 'history') return state.history[b.key].at - state.history[a.key].at
    if (state.view === 'timeline')
      return a.slot.day - b.slot.day || a.slot.time.localeCompare(b.slot.time) || a.begin - b.begin
    if (state.page === 'favorites' && state.sort === 'added')
      return state.favorites[b.key] - state.favorites[a.key]
    if (state.sort === 'score') return b.score - a.score || b.popularity - a.popularity
    if (state.sort === 'date') return a.begin - b.begin
    if (state.sort === 'latest') return b.begin - a.begin
    if (state.sort === 'name')
      return a.name.localeCompare(b.name, state.language === 'en' ? 'en' : 'zh-Hans-CN')
    if (state.page === 'search') {
      const term = normalized(state.query)
      const weight = (i: Item) =>
        i.terms.includes(term) ? 2 : Number(i.terms.some((s) => s.startsWith(term)))
      return weight(b) - weight(a) || b.popularity - a.popularity || b.begin - a.begin
    }
    return b.popularity - a.popularity || b.providers.length - a.providers.length || a.begin - b.begin
  })
  return { matches, counts, group }
}
