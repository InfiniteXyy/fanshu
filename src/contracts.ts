export type Site = 'gamer' | 'bilibili' | 'youtube' | 'iyfn' | 'giri'
export type LoginSite = 'gamer' | 'bilibili'
export type Language = 'zh' | 'en'
export type Box = { x: number; y: number; width: number; height: number }
export type Preferences = { dm: boolean; opacity: number; ai: boolean; speed: number }
export type VideoStatus = {
  ai: string
  dm: boolean | null
  width: number
  height: number
  speed: number
  episode: boolean
  failed: boolean
}
export type Episode = { id: string; label: string; title?: string; selected?: boolean }
export type Route = {
  id: string
  kind: Site
  site: string
  url: string
  label: string
  one?: boolean
  added?: boolean
  part?: string
  line?: string
}
export type Source = Omit<Route, 'id' | 'url' | 'line'> & { host: string }
export type Meta = {
  total: number
  score: number
  popularity: number
  studio?: string
  summary?: string
  tags?: string[]
  cover?: string
  title?: string
}
export type Entry = {
  key: string
  id: string
  title: string
  english?: string
  aliases: string[]
  type: string
  begin: number
  end: number | null
  weeklyAt?: number
  media: Route[]
}
export type Show = Omit<Entry, 'media'> & {
  name: string
  score: number
  popularity: number
  total: number
  providers: string[]
}
export type Day = {
  q: number
  year: number
  month: number
  date: number
  day: number
  time: string
  full: string
}
export type Item = Show & { date: Day; slot: Day; terms: string[] }
export type Watch = { at: number; source: string; label: string }
export type Filters = {
  type: string
  provider: string
  query: string
  day: number
  week: number
  quarter: number
  page: string
  sort: string
  view: string
  zone: number
}
export type ViewState = Filters & {
  favorites: Record<string, number>
  history: Record<string, Watch>
  language: Language
}
export type Choices = [string, string][]
export type Snapshot = { items: Show[]; stamp: string; sources: Choices }
export type Info = { media: Source[]; meta: Meta | null }
export type Edited = Info | { error: string }
export type PlayerEvent =
  | 'ready'
  | 'failed'
  | 'escape'
  | 'login-error'
  | 'login-closed'
  | 'gamer-browser'
  | 'cleared'
  | 'fullscreen'
  | 'windowed'
export interface Bridge {
  snapshot(): Promise<string>
  sync(): Promise<string>
  info(key: string): Promise<Info>
  subject(key: string): Promise<Meta | null>
  add(key: string, url: string): Promise<Edited>
  remove(key: string, index: number): Promise<Edited>
  episodes(key: string, index: number): Promise<Episode[]>
  refreshEpisodes(key: string, index: number, force?: boolean): Promise<Episode[] | null>
  play(key: string, index: number, episode: string | null, box: Box, prefs: Preferences): Promise<void>
  tune(prefs: Preferences): Promise<void>
  fullscreen(): Promise<void>
  close(): Promise<void>
  status(): Promise<VideoStatus | null>
  bounds(box: Box | null): Promise<void>
  reload(): Promise<void>
  openInBrowser(key: string, index: number, episode: string | null): Promise<void>
  gamerGoogle(): Promise<void>
  login(site: LoginSite): Promise<void>
  clear(site: LoginSite): Promise<void>
  theme(dark: boolean, dim: boolean, language: Language): Promise<void>
  onPlayer(callback: (event: PlayerEvent) => void): () => void
}
declare global {
  interface Window {
    fanke: Bridge
  }
}
