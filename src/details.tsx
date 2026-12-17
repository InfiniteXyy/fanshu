import type { FormEvent } from 'react'
import type { Item, Episode, Source, Meta, Watch } from './contracts'
type Props = {
  item: Item
  liked?: number
  toggle: () => void
  history?: Watch
  record: (key: string, source: string, label: string) => void
  provider: string
  changeProviders: (key: string, media: Source[]) => void
  blocked: boolean
  browserGamer: boolean
}
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, Heart, Play, Plus, RefreshCw, Trash2, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { airingStatus } from './schedule'
import { useStrings } from './i18n'
import { api, IconButton, Rating, Poster, HeartButton, Busy, Modal, ErrorLine, Action } from './shared'
import { Playback } from './player/Playback'

function Manual({
  item,
  close,
  onChange,
  remove,
  index,
  route,
}: {
  item: Item
  close: () => void
  onChange: (list: Source[], index: number) => void
  remove: boolean
  index: number
  route?: Source
}) {
  const { en, t, source } = useStrings()
  const [error, report] = useState(''),
    [busy, wait] = useState(false)
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    wait(true)
    try {
      const data = remove
        ? await api.remove(item.key, index)
        : await api.add(item.key, String(new FormData(e.currentTarget).get('link') || '').trim())
      if ('error' in data) return report(data.error)
      onChange(data.media, remove ? 0 : data.media.length - 1)
      close()
    } catch {
      report('线路保存失败')
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={remove ? t('移除') + ' ' + source(route?.label || '') + (en ? '?' : '？') : t('添加线路')}
      close={close}
    >
      <form onSubmit={save}>
        {!remove && (
          <>
            <Input
              type="url"
              name="link"
              autoFocus
              id="manual-url"
              aria-label={t('播放链接')}
              maxLength={1024}
              placeholder={t('粘贴播放页链接')}
              className="h-10 rounded-lg shadow-none focus-visible:ring-2 focus-visible:ring-ring/20"
              required
            />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {['爱壹帆', 'girigiri', '哔哩哔哩', '动画疯', 'YouTube'].map((site) => (
                <Badge variant="secondary" key={site}>
                  {t(site)}
                </Badge>
              ))}
            </div>
          </>
        )}
        {error && (
          <div className="invalid mt-3 text-sm text-destructive" id="manual-msg" role="alert">
            {t(error)}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Action onClick={close}>{t('取消')}</Action>
          <Action
            type="submit"
            disabled={busy}
            data-action={remove ? 'remove-link-ok' : 'save-link'}
            danger={remove}
            primary={!remove}
          >
            {t(remove ? '移除' : '添加')}
          </Action>
        </div>
      </form>
    </Modal>
  )
}
function Overview({
  item,
  meta,
  liked,
  toggle,
  summary,
  show,
  play,
  ep,
  resume,
  ready,
  external,
}: Pick<Props, 'item' | 'liked' | 'toggle'> & {
  meta: Meta | null
  summary?: string
  show: () => void
  play: () => void
  ep: Episode | null
  resume: boolean
  ready: boolean
  external: boolean
}) {
  const { en, t, types, schedule, count, progress } = useStrings()
  const total = meta?.total || item.total
  const score = meta?.score || item.score
  return (
    <section className="overview flex items-center gap-7">
      <Poster
        item={item}
        lazy={false}
        className="w-[clamp(130px,13.4vw,190px)] self-start aspect-[5/7] rounded-xl"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <h1
            className="line-clamp-2 text-[clamp(21px,2vw,30px)] leading-tight font-semibold tracking-tight"
            title={item.name}
          >
            {item.name}
          </h1>
        </div>
        {item.name !== item.title && (
          <div className="mt-1.5 truncate text-sm text-muted-foreground">{item.title}</div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <Rating score={score} />
          <span>{types[item.type]}</span>
          {total > 0 && <span>{count(total)}</span>}
          <span>
            {en ? 'Premiere · ' : ''}
            {item.date.full}
            {en ? '' : ' 首播'}
          </span>
          {airingStatus(item) === 'airing' && (
            <>
              <Badge className="bg-violet-soft text-brand" variant="secondary">
                {t('连载中')}
              </Badge>
              <span>
                {!en && item.weeklyAt != null ? '每' : ''}
                {schedule(item)}
              </span>
            </>
          )}
        </div>
        {summary && (
          <button
            onClick={show}
            className="mt-3.5 flex w-full items-center gap-3 text-left text-[14px] leading-6 text-muted-foreground hover:text-foreground"
            title={t('查看简介')}
          >
            <span className="line-clamp-2">{summary}</span>
            <ChevronRight size={16} className="shrink-0" />
          </button>
        )}
        <div className="mt-5 flex items-center gap-3">
          <Action
            primary
            size="md"
            className="min-w-32"
            onClick={play}
            disabled={!ready}
            data-action="play"
            icon={external ? <ExternalLink /> : <Play fill="currentColor" />}
            iconPosition="start"
          >
            {t(external ? '浏览器播放' : resume ? '继续播放' : '播放') + (ep ? ' ' + progress(ep) : '')}
          </Action>
          <Action
            size="md"
            className={cn('heart', liked && 'text-brand')}
            onClick={toggle}
            icon={<Heart fill={liked ? 'currentColor' : 'none'} />}
            iconPosition="start"
          >
            {t(liked ? '已追番' : '追番')}
          </Action>
        </div>
      </div>
    </section>
  )
}
export function Details({
  item,
  liked,
  toggle,
  history,
  record,
  provider,
  changeProviders,
  blocked,
  browserGamer,
}: Props) {
  const { t, en, progress, count, source } = useStrings()
  const [media, setMedia] = useState<Source[] | null>(null),
    [meta, setMeta] = useState<Meta | null>(null)
  const [index, choose] = useState(0)
  const [episodes, setEpisodes] = useState<Episode[]>([]),
    [ep, setEp] = useState<Episode | null>(null)
  const [pending, busy] = useState(true),
    [loading, loadingSet] = useState(false)
  const [playing, playSet] = useState(false),
    [modal, dialog] = useState('')
  const [error, report] = useState('')
  const request = useRef(0)
  const want = useRef(history?.label)
  const route = media?.[index]
  const summary = meta?.summary?.split('[简介原文]')[0]?.trim()
  const close = () => dialog('')
  function start(n: number, next: Source, episode: Episode | null) {
    if (browserGamer && next.kind === 'gamer') {
      playSet(false)
      api.openInBrowser(item.key, n, episode?.id ?? null).catch(() => report('打开浏览器失败'))
    } else playSet(true)
    record(item.key, next.label, episode?.label || '')
  }
  function play(episode: Episode | null) {
    if (!route) return
    report('')
    setEp(episode)
    want.current = episode?.label
    start(index, route, episode)
  }
  const stop = () => playSet(false)
  async function load(list: Source[], n: number, auto = false, manual = false) {
    const token = ++request.current
    const next = list[n]
    choose(n)
    report('')
    busy(true)
    loadingSet(true)
    if (!manual) {
      setEpisodes([])
      setEp(null)
      playSet(false)
    }
    if (!next) {
      loadingSet(false)
      busy(false)
      return
    }
    const canRefresh = ['gamer', 'bilibili', 'iyfn', 'giri'].includes(next.kind) && !next.one
    let done = false
    function accept(rows: Episode[], final = false) {
      if (token !== request.current) return
      if (rows.length) setEpisodes(rows)
      if (done || (!rows.length && !final)) return
      const matching = rows.find((i) => i.label === want.current)
      if (!matching && want.current && !final) return
      done = true
      const chosen =
        matching ||
        rows.find((row) => row.selected) ||
        rows.find((row) => row.label === next.part) ||
        rows[0] ||
        null
      setEp(chosen)
      busy(false)
      if (auto) {
        if (want.current && !matching && canRefresh) {
          report(
            en
              ? 'Episode ' + want.current + ' is unavailable here'
              : '这条线路暂未找到第 ' + want.current + ' 集',
          )
          return
        }
        start(n, next, chosen)
      }
    }
    let cached: Episode[] = []
    try {
      cached = await api.episodes(item.key, n)
      if (token !== request.current) return
      accept(cached, !canRefresh)
      if (canRefresh) {
        const rows = await api.refreshEpisodes(item.key, n, manual)
        if (token !== request.current) return
        if (!Array.isArray(rows)) throw Error('Unavailable')
        accept(rows.length ? rows : cached, true)
      }
    } catch {
      if (token !== request.current) return
      accept(cached, true)
      if (manual || (!cached.length && canRefresh))
        report(cached.length ? '更新失败，已保留原选集' : '暂时无法读取选集')
    } finally {
      if (token === request.current) loadingSet(false)
    }
  }
  useEffect(() => {
    let active = true
    api
      .info(item.key)
      .then(({ media: list, meta: initial }) => {
        if (!active) return
        setMedia(list)
        setMeta(initial)
        const n = list.findIndex((r) => (provider ? r.site === provider : r.label === history?.source))
        load(list, Math.max(n, 0))
        if (item.id)
          api
            .subject(item.key)
            .then((v) => {
              if (active && v) setMeta(v)
            })
            .catch(() => {})
      })
      .catch(() => {
        if (active) report('加载失败')
      })
    return () => {
      active = false
      request.current++
    }
  }, [item.key])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !blocked && !modal && playing) {
        e.preventDefault()
        stop()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [blocked, modal, playing])
  const path = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!playing) return
    path.current
      ?.querySelector('.ep[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [ep, playing])
  if (!media) return <div className="m-auto">{error ? <ErrorLine message={error} /> : <Busy />}</div>
  return (
    <main
      className={cn('details min-w-0 flex-1', playing ? 'playing flex min-h-0 flex-col' : 'overflow-auto')}
    >
      {playing && route && (
        <Playback
          item={item}
          route={route}
          index={index}
          ep={ep}
          hidden={!!modal || blocked}
          close={stop}
          onError={() => {
            stop()
            report('播放失败，请重试或切换线路')
          }}
        />
      )}
      <div
        ref={path}
        className={playing ? 'player-bottom min-h-0 flex-1 overflow-y-auto' : 'details-inner'}
      >
        {playing ? (
          <div className="mb-1 flex items-center gap-3">
            <h1 className="truncate text-lg font-semibold">{item.name}</h1>
            <span className="shrink-0 text-sm text-muted-foreground">{progress(ep)}</span>
            <HeartButton className="ml-auto" liked={liked} toggle={toggle} />
          </div>
        ) : (
          <Overview
            item={item}
            meta={meta}
            liked={liked}
            toggle={toggle}
            ep={ep}
            ready={!!route && !pending}
            external={browserGamer && route?.kind === 'gamer'}
            summary={summary}
            show={() => dialog('about')}
            play={() => play(ep)}
            resume={history?.source === route?.label && !!history?.label && history?.label === ep?.label}
          />
        )}
        <section className={cn(!playing && 'mt-8 border-t pt-6')}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-3 text-[15px] font-semibold">{t('线路')}</h2>
            {!media.length && <span className="muted">{t('暂无线路')}</span>}
            {media.map((r, n) => (
              <Button
                key={n}
                size="sm"
                title={r.host}
                data-action="route"
                data-value={n}
                className={cn(
                  'source rounded-lg px-3.5',
                  n === index
                    ? 'bg-violet-soft text-brand ring-1 ring-inset ring-brand/30 hover:bg-violet-soft'
                    : 'text-muted-foreground',
                )}
                variant="secondary"
                aria-pressed={n === index}
                onClick={() => {
                  if (n !== index) load(media, n, playing)
                }}
              >
                {source(r.label)}
                {browserGamer && r.kind === 'gamer' && <ExternalLink />}
              </Button>
            ))}
            <IconButton
              title={t('添加线路')}
              className="border border-dashed"
              data-action="add-link"
              onClick={() => dialog('add')}
            >
              <Plus />
            </IconButton>
            {route?.added && (
              <IconButton title={t('移除线路')} data-action="remove-link" onClick={() => dialog('remove')}>
                <Trash2 />
              </IconButton>
            )}
          </div>
          <ErrorLine message={error} />
        </section>
        {route && (!playing || episodes.length > 0) && (
          <section id="episodes" aria-label={t('选集')} className={playing ? 'mt-2' : 'mt-7'}>
            {!playing && (
              <div className="mb-2.5 flex min-h-8 items-center gap-2.5">
                <h2 className="text-[15px] font-semibold">{t('选集')}</h2>
                {episodes.length > 0 && (
                  <span className="text-sm text-muted-foreground">{count(episodes.length)}</span>
                )}
                {loading ? (
                  <Busy />
                ) : (
                  !route.one &&
                  route.kind !== 'youtube' &&
                  !playing && (
                    <IconButton title={t('刷新选集')} onClick={() => load(media, index, false, true)}>
                      <RefreshCw className="size-3.5" />
                    </IconButton>
                  )
                )}
              </div>
            )}
            <div
              className={
                playing
                  ? 'flex gap-2 overflow-x-auto py-1'
                  : 'grid grid-cols-[repeat(auto-fill,minmax(65px,1fr))] gap-2.5'
              }
            >
              {episodes.map((row) => (
                <Button
                  key={row.id}
                  aria-pressed={row.id === ep?.id}
                  title={[progress(row), row.title].filter(Boolean).join(' · ')}
                  className={cn(
                    'ep h-10 rounded-lg tabular-nums',
                    row.id === ep?.id &&
                      'bg-violet-soft text-brand ring-1 ring-brand/25 hover:bg-violet-soft',
                  )}
                  variant="secondary"
                  onClick={() => play(row)}
                >
                  <span className="truncate">{row.label}</span>
                </Button>
              ))}
            </div>
            {!episodes.length && !pending && (
              <Button className="rounded-lg" variant="secondary" onClick={() => play(null)}>
                <Play />
                {t(route.one ? '播放本集' : '站内播放')}
              </Button>
            )}
          </section>
        )}
      </div>
      {modal === 'about' && (
        <Modal wide title={item.name} close={close}>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {[meta?.studio, ...(meta?.tags || [])].filter(Boolean).map((t) => (
              <Badge key={t} variant="secondary">
                {t}
              </Badge>
            ))}
          </div>
          <p className="max-h-[60vh] overflow-y-auto text-sm leading-7 whitespace-pre-line text-foreground/80">
            {summary}
          </p>
        </Modal>
      )}
      {['add', 'remove'].includes(modal) && (
        <Manual
          close={close}
          item={item}
          route={route}
          index={index}
          remove={modal === 'remove'}
          onChange={(list, n) => {
            want.current = undefined
            setMedia(list)
            changeProviders(item.key, list)
            load(list, n)
          }}
        />
      )}
    </main>
  )
}
