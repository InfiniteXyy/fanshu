import type { Episode, Item, Preferences, Source, VideoStatus } from '../contracts'
import { useStrings } from '../i18n'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Maximize, RotateCw, ExternalLink, SlidersHorizontal, X } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { api, IconButton, useStored, Busy, Modal } from '../shared'
function Toggle({
  name,
  label,
  checked,
  onChange,
  title,
}: {
  name: string
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  title?: string
}) {
  return (
    <label
      data-control={name}
      className="cursor-pointer gap-2 text-[13px] font-medium whitespace-nowrap"
      title={title}
    >
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-label={label}
        className="data-[state=unchecked]:bg-muted-foreground/35"
      />
      {label}
    </label>
  )
}
const boxOf = (el: HTMLDivElement) => {
  const { x, y, width, height } = el.getBoundingClientRect()
  return { x, y, width, height }
}
const info: Record<string, string> = {
  ad: '等待正片',
  waiting: '等待画面',
  loading: '模型加载中',
  protected: '受保护 · 原画',
  large: '高分辨率 · 原画',
  unsupported: '设备不支持 · 原画',
  failed: '超分失败 · 原画',
  changed: '切换中',
}
export function Playback({
  item,
  route,
  index,
  ep,
  hidden,
  close,
  onError,
}: {
  item: Item
  route: Source
  index: number
  ep: Episode | null
  hidden: boolean
  close: () => void
  onError: () => void
}) {
  const { t } = useStrings()
  const ref = useRef<HTMLDivElement>(null)
  const [prefs, put] = useStored('playerPreferences', { dm: true, opacity: 85, ai: false, speed: 1 })
  const set = (data: Partial<Preferences>) => put((v) => ({ ...v, ...data }))
  const [stats, update] = useState<Partial<VideoStatus> | null>(null)
  const [loading, busy] = useState(true)
  const [settings, show] = useState(false)
  const kind = route.kind
  const danmaku = ['bilibili', 'gamer', 'giri'].includes(kind)
  const obscured = hidden || settings
  const ui = useRef({ close, onError, obscured })
  ui.current = { close, onError, obscured }
  useLayoutEffect(() => {
    let cancelled = false,
      checking = false
    const off = api.onPlayer((event) => {
      if (event === 'ready') busy(false)
      if (event === 'failed') ui.current.onError()
      if (event === 'escape') ui.current.close()
    })
    busy(true)
    update(null)
    const el = ref.current!
    api.play(item.key, index, ep?.id ?? null, boxOf(el), prefs).catch(() => {
      if (!cancelled) ui.current.onError()
    })
    const sync = () => {
      if (!cancelled) api.bounds(ui.current.obscured ? null : boxOf(el))
    }
    const change = new ResizeObserver(sync)
    change.observe(el)
    window.addEventListener('resize', sync)
    const timer = setInterval(async () => {
      if (checking || cancelled) return
      checking = true
      try {
        const result = await api.status()
        if (!cancelled) update(result)
      } catch {
      } finally {
        checking = false
      }
    }, 850)
    return () => {
      cancelled = true
      off()
      clearInterval(timer)
      change.disconnect()
      window.removeEventListener('resize', sync)
      api.close()
    }
  }, [item.key, index, ep?.id])
  useLayoutEffect(() => {
    api.bounds(obscured ? null : boxOf(ref.current!))
  }, [obscured])
  useEffect(() => {
    api.tune(prefs)
  }, [prefs])
  const resolution = stats?.failed
    ? '加载失败'
    : stats?.ai === 'active'
      ? `${(stats.width || 0) * 2} × ${(stats.height || 0) * 2}`
      : prefs.ai
        ? info[stats?.ai || ''] || '等待画面'
        : stats?.width
          ? stats.width + ' × ' + stats.height
          : ''
  return (
    <>
      <div
        id="player-box"
        ref={ref}
        className="relative grid w-full place-items-center bg-[#101116] text-white"
      >
        {loading ? <Busy /> : null}
      </div>
      <div className="player-tools flex shrink-0 items-center gap-3.5 border-b bg-background px-5 py-2">
        {danmaku && (
          <Toggle name="dm" label={t('弹幕')} checked={prefs.dm} onChange={(dm) => set({ dm })} />
        )}
        {danmaku && (
          <IconButton title={t('弹幕设置')} className="-ml-2" onClick={() => show(true)}>
            <SlidersHorizontal />
          </IconButton>
        )}
        <Toggle
          name="ai"
          label={t('AI 超分')}
          title="Anime4K · CNN ×2"
          checked={prefs.ai}
          onChange={(ai) => set({ ai })}
        />
        <span role="status" className="min-w-0 truncate text-xs tabular-nums text-muted-foreground">
          {t(resolution)}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <select
            aria-label={t('倍速')}
            className="speed rounded-md text-[13px] font-medium"
            value={prefs.speed}
            onChange={(e) => set({ speed: Number(e.target.value) })}
          >
            {[0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
          {['gamer', 'youtube'].includes(kind) && (
            <IconButton
              title={t('在浏览器中打开')}
              data-action="browser"
              onClick={() =>
                api.openInBrowser(item.key, index, ep?.id ?? null).catch(() => update({ failed: true }))
              }
            >
              <ExternalLink />
            </IconButton>
          )}
          <IconButton title={t('刷新网页')} data-action="refresh" onClick={() => api.reload()}>
            <RotateCw />
          </IconButton>
          <IconButton
            title={t('全屏播放 (F11)，按 Esc 退出')}
            className="text-foreground"
            data-action="fullscreen"
            onClick={() => api.fullscreen()}
          >
            <Maximize />
          </IconButton>
          <IconButton title={t('关闭播放器')} data-action="exit-play" onClick={close}>
            <X />
          </IconButton>
        </div>
      </div>
      {settings && (
        <Modal title={t('弹幕设置')} close={() => show(false)}>
          <div className="flex items-center gap-6 py-3">
            <span className="shrink-0 text-sm">{t('不透明度')}</span>
            <Slider
              min={10}
              max={100}
              step={5}
              value={[prefs.opacity]}
              onValueChange={([opacity]) => set({ opacity })}
              aria-label={t('不透明度')}
            />
            <span className="w-11 text-right text-sm tabular-nums">{prefs.opacity}%</span>
          </div>
        </Modal>
      )}
    </>
  )
}
