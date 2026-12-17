import { dateInfo } from './schedule.ts'
const oneDay = 86400000
export function weekFor(q: number, zone: number, offset = 0, now = Date.now()) {
  const today = dateInfo(now, zone)
  const epoch = q === today.q ? now : Date.UTC(Math.floor(q / 4), (q % 4) * 3, 8)
  const start = epoch + (7 * offset - dateInfo(epoch, zone).day) * oneDay
  return Array.from({ length: 7 }, (_, i) => dateInfo(start + i * oneDay, zone))
}
export const inQuarter = (week: ReturnType<typeof weekFor>, q: number) => week.some((d) => d.q === q)
export function selectionForDate(iso: string, zone: number, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const t = Date.parse(iso + 'T00:00:00Z')
  if (!Number.isFinite(t)) return null
  const { q, day, full } = dateInfo(t, 0)
  if (full !== iso) return null
  const monday = weekFor(q, zone, 0, now)[0]
  const week = Math.floor((t - Date.parse(monday.full)) / (7 * oneDay))
  return { quarter: q, day, week }
}
export function firstWeekForDay(q: number, zone: number, day: number, now = Date.now()) {
  const w = weekFor(q, zone, 0, now)
  return day < 0 || w[day].q === q ? 0 : w[day].q < q ? 1 : -1
}
