import type { ComponentProps, ReactNode } from 'react'
import type { Item, Choices } from './contracts'
import { useEffect, useState } from 'react'
import { Heart, Star, X, Film, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useStrings } from './i18n'
import { cn } from '@/lib/utils'
export const api = window.fanke
export const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function useStored<T>(key: string, fallback: T) {
  const [value, set] = useState(() => read(key, fallback))
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, set] as const
}
export function IconButton({
  title,
  children,
  className,
  active = false,
  ...rest
}: ComponentProps<typeof Button> & { title: string; active?: boolean }) {
  return (
    <Button
      type="button"
      title={title}
      aria-label={title}
      size="icon-sm"
      variant="ghost"
      className={cn(
        'rounded-lg text-muted-foreground [&_svg]:size-[17px]',
        active && 'bg-violet-soft text-brand hover:text-brand',
        className,
      )}
      {...rest}
    >
      {children}
    </Button>
  )
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const { t } = useStrings()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        data-fanke-modal=""
        aria-describedby={undefined}
        showCloseButton={false}
        className={cn(
          'max-h-[90vh] gap-5 rounded-2xl pt-5 shadow-xl',
          wide ? 'sm:max-w-[540px]' : 'sm:max-w-[430px]',
        )}
      >
        <div className="flex min-w-0 items-center justify-between gap-3">
          <DialogTitle className="truncate leading-6">{title}</DialogTitle>
          <IconButton title={t('关闭')} data-action="dismiss" className="-mr-1" onClick={close}>
            <X />
          </IconButton>
        </div>
        <div className="min-h-0 min-w-0">{children}</div>
      </DialogContent>
    </Dialog>
  )
}
export function Action({
  className,
  primary,
  danger,
  children,
  icon,
  iconPosition,
  size,
  ...props
}: Omit<ComponentProps<typeof Button>, 'size'> & {
  iconPosition?: 'start' | 'end'
  icon?: ReactNode
  size?: 'md' | 'sm'
  primary?: boolean
  danger?: boolean
}) {
  return (
    <Button
      type="button"
      size={size === 'md' ? 'lg' : 'sm'}
      variant={danger ? 'destructive' : primary ? 'default' : 'secondary'}
      className={cn('min-w-18 rounded-lg', className)}
      {...props}
    >
      {iconPosition === 'start' && icon}
      {children}
      {iconPosition !== 'start' && icon}
    </Button>
  )
}
export function Choice({
  id,
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  id: string
  label: string
  value: string | number
  options: [string | number, string][]
  onChange: (v: string) => void
  compact?: boolean
}) {
  const { t } = useStrings()
  return (
    <div id={id} className="field">
      <label className={compact ? 'sr-only' : ''} htmlFor={id + '-trigger'}>
        {t(label)}
      </label>
      <Select value={String(value) || '__all__'} onValueChange={(v) => onChange(v === '__all__' ? '' : v)}>
        <SelectTrigger
          id={id + '-trigger'}
          className={cn('rounded-lg shadow-none', compact ? 'w-26 text-base font-medium' : 'w-48')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" sideOffset={4} className="max-h-72 rounded-lg">
          {options.map(([k, n]) => (
            <SelectItem key={k} value={String(k) || '__all__'}>
              {t(n)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
export function Segments({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: Choices
}) {
  const { t } = useStrings()
  return (
    <Tabs value={value} onValueChange={onChange}>
      <TabsList aria-label={label}>
        {options.map(([k, name]) => (
          <TabsTrigger key={k} value={k} data-value={k} className="px-3 text-[13px]">
            {t(name)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
export function Poster({
  item,
  className,
  lazy = true,
}: {
  item: Item
  className?: string
  lazy?: boolean
}) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn(
        'poster grid shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground',
        className,
      )}
    >
      {item.id && !failed ? (
        <img
          className="h-full w-full object-cover"
          alt=""
          loading={lazy ? 'lazy' : 'eager'}
          draggable={false}
          src={`poster/${item.id}.jpg`}
          onError={() => setFailed(true)}
        />
      ) : (
        <Film size={23} opacity={0.45} />
      )}
    </span>
  )
}
export function Rating({ score }: { score: number }) {
  return score > 0 ? (
    <span className="inline-flex items-center gap-1 font-medium tabular-nums text-foreground/75">
      <Star size={13} fill="currentColor" strokeWidth={1} className="text-amber-500" />
      {score.toFixed(1)}
    </span>
  ) : null
}
export function HeartButton({
  liked,
  toggle,
  className,
}: {
  liked?: boolean | number
  toggle: () => void
  className?: string
}) {
  const { t } = useStrings()
  const title = liked ? '取消追番' : '追番'
  return (
    <IconButton
      title={t(title)}
      className={cn('heart', liked ? 'text-rose-500 hover:text-rose-500' : '', className)}
      aria-pressed={!!liked}
      onClick={toggle}
    >
      <Heart fill={liked ? 'currentColor' : 'none'} />
    </IconButton>
  )
}
export function Busy() {
  const { t } = useStrings()
  return (
    <LoaderCircle
      aria-label={t('加载中')}
      size={18}
      className="i-Loader animate-spin text-muted-foreground"
    />
  )
}
export function ErrorLine({ message }: { message: string }) {
  const { t } = useStrings()
  return message ? (
    <div role="alert" className="my-2 text-sm text-destructive">
      {t(message)}
    </div>
  ) : null
}
