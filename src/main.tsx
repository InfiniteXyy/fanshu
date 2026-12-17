import type { Language, LoginSite, Choices, Watch, ViewState, Filters, Snapshot, Source } from './contracts'
import { LanguageContext, useStrings } from './i18n'
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleUserRound, Search, Settings2, RefreshCw, LogIn, Trash2, ExternalLink, X } from 'lucide-react'
import { Separator } from '@/components/ui/separator'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { prepare, select, dateInfo } from './schedule'
import {
  api,
  Busy,
  IconButton,
  read,
  useStored,
  Modal,
  ErrorLine,
  Action,
  Choice,
  Segments,
} from './shared'
import { Catalog, Toolbar, Sidebar, Filters as FilterDialog, Seasons, pages } from './catalog'
import { Details } from './details'
import { productName, version } from '../app/package.json'
const system = matchMedia('(prefers-color-scheme: dark)')
const platforms: [LoginSite, string][] = [
  ['bilibili', '哔哩哔哩'],
  ['gamer', '巴哈姆特动画疯'],
]
const themes: Choices = [
  ['light', '浅色'],
  ['dark', '深色'],
  ['system', '跟随系统'],
]
const empty = { type: '', provider: '', query: '', day: -1, week: 0 }
function Accounts({
  close,
  modal,
  kind,
  confirm,
  notice,
  target,
  setTarget,
}: {
  close: () => void
  modal: string
  kind: LoginSite
  confirm: (v: LoginSite | '') => void
  notice: (v: string) => void
  target: string
  setTarget: (v: string) => void
}) {
  const { t, en } = useStrings()
  const [error, report] = useState(''),
    [pending, wait] = useState(false)
  async function clear() {
    wait(true)
    try {
      await api.clear(kind)
      close()
      notice('已清除登录信息')
    } catch {
      report('清除失败')
    } finally {
      wait(false)
    }
  }
  return modal === 'logout' ? (
    <Modal
      title={
        en
          ? 'Clear the ' + t(platforms.find(([k]) => k === kind)![1]) + ' session?'
          : '清除客户端 ' + platforms.find(([k]) => k === kind)![1] + ' 登录信息？'
      }
      close={close}
    >
      <ErrorLine message={error} />
      <div className="flex justify-end gap-2">
        <Action onClick={() => confirm('')}>{t('取消')}</Action>
        <Action disabled={pending} danger onClick={clear}>
          {t('清除')}
        </Action>
      </div>
    </Modal>
  ) : (
    <Modal title={t('平台账号')} close={close}>
      <div className="grid gap-3">
        {platforms.map(([k, name]) => (
          <div key={k} className="flex items-center gap-2">
            <span className="mr-auto text-sm font-medium">{t(name)}</span>
            {k === 'gamer' && (
              <Action
                data-action="google-login"
                title={t('在默认浏览器登录巴哈姆特并使用浏览器播放')}
                icon={<ExternalLink />}
                onClick={() => api.gamerGoogle().catch(() => report('无法打开系统浏览器'))}
              >
                Google
              </Action>
            )}
            <Action
              icon={<LogIn />}
              iconPosition="start"
              onClick={() => {
                if (k === 'gamer') setTarget('client')
                api.login(k).catch(() => report('登录窗口不可用'))
              }}
            >
              {t('登录')}
            </Action>
            <IconButton
              title={en ? 'Clear ' + t(name) + ' session' : '清除 ' + name + ' 登录信息'}
              onClick={() => confirm(k)}
            >
              <Trash2 />
            </IconButton>
          </div>
        ))}
      </div>
      <div className="field mt-5 border-t border-current/10 pt-4">
        {t('动画疯播放')}
        <Segments
          label={t('动画疯播放位置')}
          value={target}
          onChange={setTarget}
          options={[
            ['client', '客户端'],
            ['browser', '浏览器'],
          ]}
        />
      </div>
      <ErrorLine message={error} />
    </Modal>
  )
}
function Settings({
  theme,
  mode,
  s,
  patch,
  close,
  stamp,
  sync,
  waiting,
  setLanguage,
}: {
  theme: string
  mode: (v: string) => void
  s: ViewState
  patch: (v: Partial<Filters>) => void
  close: () => void
  stamp: string
  sync: () => void
  waiting: boolean
  setLanguage: (v: Language) => void
}) {
  const { t, en } = useStrings()
  return (
    <Modal title={t('设置')} close={close}>
      <div className="grid gap-5">
        <div className="field">
          {t('外观')}
          <Segments label={t('外观')} value={theme} onChange={mode} options={themes} />
        </div>
        <div className="field">
          {t('语言')}
          <Segments
            label={t('语言')}
            value={s.language}
            onChange={(v) => setLanguage(v === 'zh' ? 'zh' : 'en')}
            options={[
              ['zh', '中文'],
              ['en', 'English'],
            ]}
          />
        </div>
        <Choice
          id="timezone"
          label={t('播出时间')}
          value={s.zone}
          options={[
            [8, '北京时间'],
            [9, '日本时间'],
          ]}
          onChange={(value) => patch({ zone: +value, day: -1, week: 0 })}
        />
        <Separator />
        <div className="field">
          {t('番剧目录')} <span className="mr-auto text-xs text-muted-foreground">{stamp}</span>
          <Action
            onClick={sync}
            icon={<RefreshCw className={cn(waiting && 'animate-spin')} />}
            disabled={waiting}
          >
            {t(waiting ? '同步中' : '同步')}
          </Action>
        </div>
        <div className="flex items-center justify-between text-xs text-current/65">
          {en ? 'Fanshu' : productName} {version}
          <span>Bangumi · bangumi-data</span>
        </div>
      </div>
    </Modal>
  )
}
function Root() {
  const [language, setLanguage] = useStored<Language>(
    'language',
    navigator.language.startsWith('zh') ? 'zh' : 'en',
  )
  const locale = language === 'en' ? 'en' : 'zh'
  return (
    <LanguageContext.Provider value={locale}>
      <App setLanguage={setLanguage} />
    </LanguageContext.Provider>
  )
}
function App({ setLanguage }: { setLanguage: (v: Language) => void }) {
  const { t, en, language } = useStrings()
  const [data, showData] = useState<Snapshot | null>(null)
  const [failure, fail] = useState(''),
    [waiting, busy] = useState(false),
    [modal, dialog] = useState(''),
    [kind, chooseKind] = useState<LoginSite>('gamer')
  const [favorites, fav] = useStored<Record<string, number>>('favorites', {}),
    [history, remember] = useStored<Record<string, Watch>>('history', {})
  const [theme, mode] = useStored('theme', 'light'),
    [isDark, setDark] = useState(system.matches)
  const [target, setTarget] = useStored('gamerPlayback', 'client')
  const [filters, setFilters] = useState<Filters>(() => ({
    ...empty,
    quarter: dateInfo(Date.now(), read('zone', 8)).q,
    page: 'season',
    sort: 'hot',
    view: read('view', 'grid'),
    zone: read('zone', 8),
  }))
  const [selected, selectShow] = useState<string | null>(null)
  const [message, tell] = useState('')
  const previous = useRef(filters),
    position = useRef(0),
    query = useRef<HTMLInputElement>(null),
    timer = useRef<number>(0)
  const patch = (value: Partial<Filters>) => setFilters((old) => ({ ...old, ...value }))
  const [now, clock] = useState(Date.now())
  const today = dateInfo(now, filters.zone)
  const s = { ...filters, favorites, history, language }
  const dark = theme === 'dark' || (theme === 'system' && isDark)
  const close = () => dialog('')
  const notice = (label: string) => {
    tell(label)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => tell(''), 2400)
  }
  const go = (page: string) => {
    selectShow(null)
    patch({ ...empty, page, sort: page === 'favorites' ? 'added' : 'hot' })
  }
  const search = (value: string) => {
    selectShow(null)
    if (s.page !== 'search') previous.current = filters
    if (!value) {
      setFilters(previous.current)
      return
    }
    patch(s.page === 'search' ? { query: value } : { ...empty, page: 'search', sort: 'hot', query: value })
  }
  const load = (raw: string) => showData(JSON.parse(raw))
  useEffect(() => {
    api
      .snapshot()
      .then(load)
      .catch(() => fail('无法打开番剧目录'))
    const handle = () => setDark(system.matches)
    system.addEventListener('change', handle)
    const id = setInterval(() => clock(Date.now()), 60000)
    const off = api.onPlayer((value) => {
      if (value === 'login-error') notice('暂时无法打开登录页')
      if (value === 'gamer-browser') {
        setTarget('browser')
        close()
        notice('请在浏览器选择 Google 登录，动画疯将使用同一浏览器播放')
      }
      if (value === 'cleared') selectShow(null)
    })
    return () => {
      system.removeEventListener('change', handle)
      clearInterval(id)
      off()
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    document.title = en ? 'Fanshu' : productName
    const syncCaption = () => api.theme(dark, !!document.querySelector('[data-fanke-modal]'), language)
    const observer = new MutationObserver(syncCaption)
    observer.observe(document.body, { childList: true })
    syncCaption()
    return () => observer.disconnect()
  }, [dark, language])
  useEffect(() => {
    localStorage.setItem('view', JSON.stringify(s.view))
    localStorage.setItem('zone', JSON.stringify(s.zone))
  }, [s.zone, s.view])
  const index = useMemo(() => {
    if (!data) return null
    const items = prepare(
      data.items.map((item) => ({ ...item })),
      s.zone,
      language,
    )
    const quarters = [...new Set(items.map((i) => i.date.q))].sort((a, b) => a - b)
    return { items, quarters, byKey: new Map(items.map((i) => [i.key, i])) }
  }, [data, s.zone, language])
  useEffect(() => {
    if (index && !index.quarters.includes(s.quarter))
      patch({ quarter: index.quarters.findLast((q) => q <= today.q) ?? index.quarters[0] })
  }, [index, s.quarter, today.q])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('[data-fanke-modal]')) return
      if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        query.current?.select()
      }
      if (e.key === 'Escape' && !e.defaultPrevented && !document.getElementById('player-box')) {
        if (selected) selectShow(null)
        else if (s.query) search('')
        else query.current?.blur()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const rows = useMemo(
    () => (index ? select(index.items, s).matches : []),
    [index, filters, favorites, history],
  )
  const item = selected && index?.byKey.get(selected)
  const changeProviders = (key: string, media: Source[]) =>
    showData(
      (data) =>
        data && {
          ...data,
          items: data.items.map((i) =>
            i.key === key ? { ...i, providers: [...new Set(media.map((r) => r.site))] } : i,
          ),
        },
    )
  const sync = async () => {
    busy(true)
    try {
      const update = await api.sync()
      selectShow(null)
      load(update)
      close()
      notice('目录已更新')
    } catch {
      close()
      notice('同步失败，已保留本地目录')
    } finally {
      busy(false)
    }
  }
  const toggle = (key: string) =>
    fav((old) => {
      const next = { ...old }
      if (old[key]) delete next[key]
      else next[key] = Date.now()
      return next
    })
  const remove = (key: string) =>
    remember((old) => {
      const next = { ...old }
      delete next[key]
      return next
    })
  const record = (key: string, source: string, label: string) =>
    remember((old) =>
      Object.fromEntries(
        Object.entries({ ...old, [key]: { at: Date.now(), source, label } })
          .sort((a, b) => b[1].at - a[1].at)
          .slice(0, 300),
      ),
    )
  if (!index || !data)
    return <div className="m-auto">{failure ? <ErrorLine message={failure} /> : <Busy />}</div>
  const common = {
    s,
    patch,
    quarters: index.quarters,
    modal: dialog,
    rows,
    sources: data.sources,
    today,
    close,
  }
  return (
    <>
      <header id="top" className="flex h-14 shrink-0 items-center gap-1.5 border-b bg-background">
        <button
          className="brand flex items-center gap-2 text-xl font-bold tracking-wide"
          onClick={() => go('season')}
        >
          <img src="logo.png" alt="" width="38" height="38" draggable={false} />
          {en ? 'Fanshu' : productName}
        </button>
        <nav aria-label={t('主导航')} className="flex h-full items-stretch">
          {pages.map(([key, name, Icon]) => (
            <button
              key={key}
              data-value={key}
              aria-current={s.page === key ? 'page' : undefined}
              onClick={() => go(key)}
            >
              <Icon size={17} />
              {t(name)}
            </button>
          ))}
        </nav>
        <div className="search-box relative ml-auto mr-2 flex items-center text-muted-foreground">
          <Search className="pointer-events-none absolute left-3" size={16} />
          <Input
            id="query"
            ref={query}
            autoComplete="off"
            maxLength={100}
            aria-label={t('搜索全部季度')}
            placeholder={t('搜索番剧')}
            className="h-8 rounded-lg border-transparent bg-muted pr-12 pl-9 text-foreground shadow-none focus-visible:ring-2 focus-visible:ring-ring/20"
            value={s.query}
            onChange={(e) => search(e.target.value)}
          />
          {s.query ? (
            <IconButton
              className="absolute right-0.5 size-7"
              title={t('清空搜索')}
              onClick={() => {
                search('')
                query.current?.focus()
              }}
            >
              <X />
            </IconButton>
          ) : (
            <kbd className="pointer-events-none absolute right-3 whitespace-nowrap text-[11px]">Ctrl K</kbd>
          )}
        </div>
        <IconButton data-action="accounts" title={t('平台账号')} onClick={() => dialog('accounts')}>
          <CircleUserRound className="size-5" />
        </IconButton>
        <IconButton data-action="settings" title={t('设置')} onClick={() => dialog('settings')}>
          <Settings2 className="size-[19px]" />
        </IconButton>
      </header>
      {item ? (
        <div className="flex min-h-0 flex-1">
          <Sidebar {...common} selected={selected} selectShow={selectShow} />
          <Details
            key={item.key}
            item={item}
            liked={favorites[item.key]}
            toggle={() => toggle(item.key)}
            record={record}
            history={history[item.key]}
            provider={s.provider}
            changeProviders={changeProviders}
            blocked={!!modal}
            browserGamer={target === 'browser'}
          />
        </div>
      ) : (
        <>
          <Toolbar {...common} />
          <Catalog
            s={s}
            rows={rows}
            position={position}
            selectShow={selectShow}
            toggle={toggle}
            remove={remove}
          />
        </>
      )}
      {modal === 'filter' && <FilterDialog {...common} />}
      {modal === 'seasons' && <Seasons {...common} />}
      {modal === 'settings' && (
        <Settings
          {...common}
          setLanguage={setLanguage}
          theme={theme}
          mode={mode}
          stamp={data.stamp}
          sync={sync}
          waiting={waiting}
        />
      )}
      {['accounts', 'logout'].includes(modal) && (
        <Accounts
          close={close}
          modal={modal}
          kind={kind}
          notice={notice}
          target={target}
          setTarget={setTarget}
          confirm={(k) => {
            if (k) chooseKind(k)
            dialog(k ? 'logout' : 'accounts')
          }}
        />
      )}
      {modal === 'clearHistory' && (
        <Modal title={t('清空观看历史？')} close={close}>
          <div className="flex justify-end gap-2">
            <Action onClick={close}>{t('取消')}</Action>
            <Action
              danger
              onClick={() => {
                remember({})
                close()
              }}
            >
              {t('清空')}
            </Action>
          </div>
        </Modal>
      )}
      {message && (
        <div
          role="status"
          className="fixed bottom-7 left-1/2 z-50 -translate-x-1/2 rounded-full bg-foreground px-5 py-2.5 text-sm text-background shadow-md"
        >
          {t(message)}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
