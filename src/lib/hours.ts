import type { Entry } from './db'

export const hourLabel = (h: number) => (h === 0 ? '12am' : h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`)

/** The hour an entry sits under. Imported day totals have none. Older entries go by when they were added. */
export const hourOf = (e: Pick<Entry, 'hour' | 'at' | 'imported'>): number | null =>
  e.hour ?? (e.imported || !e.at ? null : new Date(e.at).getHours())

/** The hours to show: the chosen range, plus any other hour that has food in it. */
export function hoursFor(entries: Pick<Entry, 'hour' | 'at' | 'imported'>[], start: number, end: number): number[] {
  const set = new Set<number>()
  for (let h = start; h <= end; h++) set.add(h)
  for (const e of entries) { const h = hourOf(e); if (h !== null) set.add(h) }
  return [...set].sort((a, b) => a - b)
}
