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
export function prepare(items: Show[], zone: number, locale = 'zh'): Item[] {
  return items.map((item) =>
    Object.assign(item, {
      name: locale === 'en' ? item.english || item.title : item.aliases[0],
      date: dateInfo(item.begin, zone),
      terms: item.aliases.map(normalized),
    }),
  )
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
    counts[i.date.day]++
    return state.day < 0 || i.date.day === state.day
  })
  matches.sort((a, b) => {
    if (state.page === 'history') return state.history[b.key].at - state.history[a.key].at
    if (state.view === 'timeline')
      return a.date.day - b.date.day || a.date.time.localeCompare(b.date.time) || a.begin - b.begin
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
