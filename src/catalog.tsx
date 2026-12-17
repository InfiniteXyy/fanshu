import type { RefObject, ChangeEvent } from 'react'
import type { ViewState, Filters as FilterState, Choices, Day, Item } from './contracts'
type Choose = (key: string | null) => void
type Common = {
  s: ViewState
  quarters: number[]
  patch: (v: Partial<FilterState>) => void
  close: () => void
  today: Day
  rows: Item[]
  sources: Choices
  modal: (v: string) => void
}
import { useRef, useLayoutEffect, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Heart,
  History,
  LayoutGrid,
  ListTree,
  SearchX,
  SlidersHorizontal,
  X,
  Trash2,
} from 'lucide-react'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useStrings } from './i18n'
import { Poster, Rating, IconButton, HeartButton, Modal, Action, Choice } from './shared'
import { airingStatus, timelineGroups } from './schedule'
import { weekFor, inQuarter, firstWeekForDay, selectionForDate } from './calendar'
export const pages: [string, string, typeof Heart][] = [
  ['season', '新番表', CalendarDays],
  ['favorites', '我的追番', Heart],
  ['history', '观看历史', History],
]
export const sorts = { hot: '人气', score: '评分', date: '首播时间', latest: '最新', name: '名称' }
export function Seasons({ s, quarters, patch, close, today }: Common) {
  const { t, seasons, monthRange } = useStrings()
  const [year, set] = useState(Math.floor(s.quarter / 4))
  const years = [...new Set(quarters.map((q) => Math.floor(q / 4)))].reverse()
  const choose = (q: number) => {
    patch({ quarter: q, week: 0, day: -1 })
    close()
  }
  return (
    <Modal title={t('选择季度')} close={close}>
      <div className="mb-4 flex items-center justify-between">
        <IconButton
          title={t('上一年')}
          disabled={years.at(-1) === year}
          onClick={() => set(years[years.indexOf(year) + 1])}
        >
          <ChevronLeft />
        </IconButton>
        <Choice
          id="year"
          compact
          label={t('年份')}
          value={year}
          onChange={(v) => set(+v)}
          options={years.map((y) => [y, String(y)])}
        />
        <IconButton
          title={t('下一年')}
          disabled={years[0] === year}
          onClick={() => set(years[years.indexOf(year) - 1])}
        >
          <ChevronRight />
        </IconButton>
      </div>
      <div className="season-choices grid grid-cols-2 gap-2.5">
        {seasons.map((season, i) => {
          const q = year * 4 + i
          return (
            <Action
              key={q}
              data-action="quarter"
              data-value={q}
              disabled={!quarters.includes(q)}
              primary={s.quarter === q}
              className={cn('h-12 rounded-lg', s.quarter === q && 'active')}
              onClick={() => choose(q)}
            >
              <span className="flex items-center gap-2">
                {season} <span className="text-xs opacity-65">{monthRange(i)}</span>
              </span>
            </Action>
          )
        })}
      </div>
      {quarters.includes(today.q) && (
        <Button className="mt-4 w-full text-brand" variant="ghost" onClick={() => choose(today.q)}>
          {t('回到本季')}
        </Button>
      )}
    </Modal>
  )
}
export function Filters({ s, sources, patch, close }: Common) {
  const { t, types } = useStrings()
  const [draft, update] = useState({ sort: s.sort, type: s.type, provider: s.provider })
  const setting = (id: keyof typeof draft, label: string, options: Choices) => (
    <Choice
      id={id}
      label={label}
      options={options}
      value={draft[id]}
      onChange={(v) => update((old) => ({ ...old, [id]: v }))}
    />
  )
  function apply(e: React.FormEvent) {
    e.preventDefault()
    patch(draft)
    close()
  }
  return (
    <Modal title={t('筛选与排序')} close={close}>
      <form onSubmit={apply} className="grid gap-5">
        {s.page !== 'history' &&
          s.view !== 'timeline' &&
          setting(
            'sort',
            '排序',
            Object.entries(s.page === 'favorites' ? { added: '最近追番', ...sorts } : sorts),
          )}
        {setting('type', '类型', [['', '全部类型'], ...Object.entries(types)])}
        {setting('provider', '播放线路', [['', '全部线路'], ...sources])}
        <div className="flex justify-end gap-2">
          <Action
            type="button"
            onClick={() => {
              patch({ type: '', provider: '', sort: s.page === 'favorites' ? 'added' : 'hot' })
              close()
            }}
          >
            {t('重置')}
          </Action>
          <Action type="submit" primary data-action="apply">
            {t('应用')}
          </Action>
        </div>
      </form>
    </Modal>
  )
}
function usePageTitle(s: ViewState) {
  const { en, t, seasonName } = useStrings()
  return s.page === 'season'
    ? seasonName(s.quarter) + (en ? '' : '新番')
    : s.page === 'search'
      ? t('搜索结果')
      : t(pages.find(([key]) => s.page === key)?.[1] || '')
}
export function Toolbar({ s, patch, quarters, modal, rows, sources }: Common) {
  const { t, weekdays, types, seasonName } = useStrings()
  const title = usePageTitle(s)
  const dayOptions = [t('全部'), ...weekdays].map((name, i) => ({
    value: String(i - 1),
    label: (
      <span data-action="day" data-value={i - 1}>
        {name}
      </span>
    ),
  }))
  const qi = quarters.indexOf(s.quarter)
  const step = (n: number) => (
    <IconButton
      title={t(n > 0 ? '下一季' : '上一季')}
      data-action="step"
      data-value={n}
      disabled={!quarters[qi + n]}
      onClick={() => patch({ quarter: quarters[qi + n], day: -1, week: 0 })}
    >
      {n > 0 ? <ChevronRight /> : <ChevronLeft />}
    </IconButton>
  )
  const filter = [types[s.type], t(sources.find(([key]) => key === s.provider)?.[1] || '')]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="toolbar flex shrink-0 items-center justify-between gap-2">
      <div className="flex items-center">
        {s.page === 'season' ? (
          <>
            <button
              className="mr-2 inline-flex items-center gap-1.5 text-xl font-semibold tracking-tight"
              data-action="seasons"
              onClick={() => modal('seasons')}
            >
              {seasonName(s.quarter)}
              <ChevronDown size={17} className="text-muted-foreground" />
            </button>
            {step(-1)}
            {step(1)}
          </>
        ) : (
          <span className="flex items-center gap-3 text-xl font-semibold">
            {title}
            <Badge variant="secondary">{rows.length}</Badge>
          </span>
        )}
      </div>
      {s.page !== 'history' && (
        <GlassTabs
          aria-label={t('星期')}
          value={String(s.day)}
          className="week-tabs"
          onValueChange={(val) =>
            patch({ day: Number(val), week: firstWeekForDay(s.quarter, s.zone, +val) })
          }
          options={dayOptions}
        />
      )}
      <div className="flex items-center gap-1.5">
        {filter && (
          <button
            title={filter}
            className="flex items-center gap-1 rounded-md bg-violet-soft px-2 py-1.5 text-xs text-brand"
            data-action="unset"
            onClick={() => patch({ type: '', provider: '' })}
          >
            <span className="max-w-24 truncate">{filter}</span>
            <X size={12} />
          </button>
        )}
        <IconButton
          data-action="filter"
          title={t('筛选与排序')}
          active={!!filter || !['hot', 'added'].includes(s.sort)}
          onClick={() => modal('filter')}
        >
          <SlidersHorizontal />
        </IconButton>
        {s.page !== 'history' ? (
          <>
            <div className="mx-1 h-4 w-px bg-border" />
            {(
              [
                ['grid', '网格', LayoutGrid],
                ['timeline', '时间线', ListTree],
              ] as const
            ).map(([v, label, Icon]) => (
              <IconButton
                key={v}
                title={t(label)}
                data-value={v}
                active={s.view === v}
                onClick={() => patch({ view: v })}
              >
                <Icon />
              </IconButton>
            ))}
          </>
        ) : (
          <IconButton title={t('清空历史')} disabled={!rows.length} onClick={() => modal('clearHistory')}>
            <Trash2 />
          </IconButton>
        )}
      </div>
    </div>
  )
}
function Empty({ s }: { s: ViewState }) {
  const { t } = useStrings()
  const label =
    s.provider || s.type || s.day !== -1
      ? '没有符合条件的番剧'
      : s.page === 'favorites'
        ? '还没有追番'
        : s.page === 'history'
          ? '暂无观看历史'
          : '未找到番剧'
  const Icon = s.page === 'favorites' ? Heart : s.page === 'history' ? History : SearchX
  return (
    <div className="grid min-h-48 place-content-center justify-items-center gap-3 text-sm text-muted-foreground">
      <Icon size={26} />
      {t(label)}
    </div>
  )
}
export function Catalog({
  s,
  rows,
  selectShow,
  toggle,
  remove,
  position,
}: {
  s: ViewState
  rows: Item[]
  selectShow: Choose
  toggle: (key: string) => void
  remove: (key: string) => void
  position: RefObject<number>
}) {
  const { t, weekdays, types, progress: episodeLabel, schedule, year, count, source } = useStrings()
  const body = useRef<HTMLDivElement>(null)
  const [limit, more] = useState(120)
  const isHistory = s.page === 'history'
  const timeline = !isHistory && s.view === 'timeline'
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = position.current
    position.current = 0
  }, [s.day, s.quarter, s.page, s.view, s.type, s.provider, s.sort, s.query])
  const open = (item: Item) => {
    position.current = body.current?.scrollTop ?? 0
    selectShow(item.key)
  }
  const fav = (item: Item, cls: string) => (
    <HeartButton className={cls} liked={s.favorites[item.key]} toggle={() => toggle(item.key)} />
  )
  return (
    <div
      className="catalog-scroll min-h-0 flex-1 overflow-y-auto"
      ref={body}
      onScroll={(e) => {
        const d = e.currentTarget
        if (d.scrollTop + d.clientHeight > d.scrollHeight - 500 && limit < rows.length) more(limit + 120)
      }}
    >
      {!rows.length ? (
        <Empty s={s} />
      ) : timeline ? (
        <div className="timeline">
          {timelineGroups(rows, Date.now(), limit).map(({ key, items: list, archive }) => (
            <section key={key} className="timeline-section">
              <h2 className="flex flex-wrap items-center gap-2 self-start text-lg font-semibold">
                {archive ? year(key) : weekdays[key]}
                <span className="text-xs font-normal text-muted-foreground">{list.length}</span>
              </h2>
              <div className="track">
                {list.map((item) => (
                  <div key={item.key} className="time-row group">
                    <button
                      className="flex min-w-0 flex-1 items-center gap-5 text-left"
                      onClick={() => open(item)}
                    >
                      <time className="w-14 text-sm font-medium tabular-nums">
                        {!archive && item.weeklyAt != null
                          ? item.slot.time
                          : item.date.month + '/' + item.date.date}
                      </time>
                      <Poster item={item} className="h-[68px] w-12 rounded-md" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{item.name}</div>
                        <div className="mt-1.5 truncate text-sm text-muted-foreground">
                          {item.title === item.name ? types[item.type] : item.title}
                        </div>
                      </div>
                      <span className="muted">
                        {types[item.type]}
                        {item.total > 0 ? ' · ' + count(item.total) : ''}
                      </span>
                      <span className="w-12 text-right text-sm">
                        <Rating score={item.score} />
                      </span>
                    </button>
                    {fav(item, 'ml-5')}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="poster-grid">
          {rows.slice(0, limit).map((item) => {
            const h = s.history[item.key]
            const status = airingStatus(item)
            return (
              <article key={item.key} className="card group relative min-w-0">
                <button
                  title={item.name}
                  className="card-hit block w-full text-left"
                  data-value={item.key}
                  onClick={() => open(item)}
                >
                  <Poster className="aspect-[5/7] w-full rounded-[10px]" item={item} />
                  {status === 'airing' && (
                    <Badge
                      data-airing
                      className="pointer-events-none absolute top-2 right-2 h-6 gap-1.5 rounded-md border-white/20 bg-primary px-2 text-[11px] font-semibold text-white shadow-sm"
                    >
                      <span aria-hidden className="size-1.5 rounded-full bg-white" />
                      {t('连载中')}
                    </Badge>
                  )}
                  <div className="mt-2.5 truncate text-[15px] font-semibold leading-6 group-hover:text-brand">
                    {item.name}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[13px] text-muted-foreground">
                    <span className="truncate">
                      {isHistory
                        ? [source(h?.source || ''), episodeLabel(h)].filter(Boolean).join(' · ')
                        : schedule(item, status)}
                    </span>
                    <Rating score={item.score} />
                  </div>
                </button>
                {fav(
                  item,
                  cn(
                    'absolute top-2 rounded-full bg-black/40 text-white shadow-sm backdrop-blur-md hover:bg-black/60 hover:text-white',
                    status === 'airing' ? 'left-2' : 'right-2',
                    s.favorites[item.key]
                      ? 'text-rose-300'
                      : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                  ),
                )}
                {isHistory && (
                  <IconButton
                    title={t('移除记录')}
                    className={cn(
                      'absolute left-2 rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                      status === 'airing' ? 'top-12' : 'top-2',
                    )}
                    onClick={() => remove(item.key)}
                  >
                    <X />
                  </IconButton>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
export function Sidebar({
  s,
  patch,
  rows,
  selected,
  selectShow,
  modal,
  today,
  quarters,
}: Common & { selected: string | null; selectShow: Choose }) {
  const { t, en, weekdays, progress: episodeLabel, schedule, date, source } = useStrings()
  const title = usePageTitle(s)
  const body = useRef<HTMLDivElement>(null)
  const q = s.quarter
  const dates = weekFor(q, s.zone, s.week)
  const current = dates[s.day] ?? dates.find((d) => d.q === q) ?? dates[0]
  const chooseDate = (event: ChangeEvent<HTMLInputElement>) => {
    const next = selectionForDate(event.target.value, s.zone)
    if (next && quarters.includes(next.quarter)) patch(next)
  }
  const move = (n: number) => {
    const next = weekFor(q, s.zone, s.week + n)
    const day = s.day < 0 ? -1 : next[s.day].q === q ? s.day : next.findIndex((d) => d.q === q)
    patch({ week: s.week + n, day })
  }
  const oneDay = (day: number, week = s.week) => patch({ day, week })
  useLayoutEffect(() => {
    const target = body.current?.querySelector('[aria-current="true"]')
    if (target) target.scrollIntoView({ block: 'nearest' })
    else if (body.current) body.current.scrollTop = 0
  }, [selected, s.day, q])
  const all = s.day === -1
  return (
    <aside className="sidebar flex shrink-0 flex-col border-r bg-background">
      <div className="border-b px-4 pt-3 pb-3">
        <div className="flex items-center gap-2">
          <IconButton
            title={t('返回')}
            className="back-button -ml-1 text-foreground"
            onClick={() => selectShow(null)}
          >
            <ArrowLeft className="size-[19px]" />
          </IconButton>
          <button
            disabled={s.page !== 'season'}
            onClick={() => modal('seasons')}
            data-action="seasons"
            className="flex min-w-0 items-center gap-1 font-semibold"
          >
            <span className="truncate">{title}</span>
            {s.page === 'season' && <ChevronDown size={15} className="text-muted-foreground" />}
          </button>
          <span className="ml-auto rounded-md bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
            {rows.length}
          </span>
        </div>
        {s.page === 'season' && (
          <div className="mt-2 flex items-center gap-1">
            <button
              className={cn(
                'rounded-md px-2 py-1 text-[13px] font-medium',
                all ? 'bg-violet-soft text-brand' : 'text-muted-foreground hover:bg-muted',
              )}
              data-action="all-days"
              onClick={() => oneDay(-1)}
            >
              {t('全部')}
            </button>
            <div className="ml-auto flex items-center gap-0.5">
              <IconButton
                title={t('上一周')}
                className="size-6"
                data-action="prev-week"
                disabled={!inQuarter(weekFor(q, s.zone, s.week - 1), q)}
                onClick={() => move(-1)}
              >
                <ChevronLeft />
              </IconButton>
              <label className="relative min-w-20 rounded-md py-1 text-center text-xs tabular-nums text-muted-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-brand">
                {en && all ? 'From ' : ''}
                {date(current.month, current.date)}
                {all && !en ? '起' : ''}
                <input
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                  type="date"
                  aria-label={t('选择日期')}
                  title={t('选择日期')}
                  value={current.full}
                  onClick={(e) => e.currentTarget.showPicker?.()}
                  onChange={chooseDate}
                  min={Math.floor(quarters[0] / 4) + '-01-01'}
                  max={Math.floor(quarters[quarters.length - 1] / 4) + '-12-31'}
                />
              </label>
              <IconButton
                title={t('下一周')}
                className="size-6"
                data-action="next-week"
                disabled={!inQuarter(weekFor(q, s.zone, s.week + 1), q)}
                onClick={() => move(1)}
              >
                <ChevronRight />
              </IconButton>
            </div>
            <button
              className="ml-1 rounded-md px-2 py-1 text-[13px] text-brand hover:bg-violet-soft"
              onClick={() => patch({ quarter: today.q, week: 0, day: today.day })}
            >
              {t('今天')}
            </button>
          </div>
        )}
        {s.page !== 'history' && (
          <div className="mt-2 grid grid-cols-7 gap-1" aria-label={t('切换星期')}>
            {weekdays.map((name, i) => {
              const date = s.page === 'season' ? dates[i] : null,
                chosen = i === s.day
              return (
                <button
                  key={i}
                  data-action="side-day"
                  data-value={i}
                  title={date ? date.full + ' ' + name : name}
                  aria-pressed={chosen}
                  disabled={!!date && date.q !== q}
                  onClick={() => oneDay(chosen ? -1 : i)}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-xs tabular-nums transition-colors disabled:opacity-25',
                    chosen ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-muted',
                    date?.full === today.full && !chosen && 'bg-violet-soft text-brand',
                  )}
                >
                  {name}
                  {date && (
                    <span
                      className={cn(
                        'text-[14px] font-semibold',
                        date.full !== today.full && !chosen && 'text-foreground',
                      )}
                    >
                      {date.date}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {!rows.length ? (
          <Empty s={s} />
        ) : (
          rows.map((item) => (
            <button
              key={item.key}
              className="side-item"
              data-value={item.key}
              aria-current={item.key === selected}
              onClick={() => selectShow(item.key)}
              title={item.name}
            >
              <Poster item={item} className="h-[60px] w-[43px] rounded-md" />
              <span className="min-w-0">
                <span className="line-clamp-2 text-[14px] leading-[1.5] font-medium">{item.name}</span>
                <span className="mt-1 block truncate text-xs text-muted-foreground">
                  {s.page === 'history'
                    ? episodeLabel(s.history[item.key]) || source(s.history[item.key]?.source || '')
                    : schedule(item)}
                </span>
              </span>
            </button>
          ))
        )}
      </div>
    </aside>
  )
}
