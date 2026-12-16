import { db, signedRate } from './db'
import { estimateBurn, targetFor, type DayKcal } from './energy'
import { dayNum } from './dates'
import { fmt } from './nutrition'

export async function dailyKcal(): Promise<DayKcal[]> {
  const days = new Map<string, number>()
  const partial = new Set<string>()
  await db.entries.each(e => { days.set(e.date, (days.get(e.date) ?? 0) + e.n.kcal); if (e.partial) partial.add(e.date) })
  return [...days].filter(([date]) => !partial.has(date)).map(([date, kcal]) => ({ date, kcal }))
}

/** Once a week, when there's enough data, re-estimate daily burn and move the target. */
export async function weeklyCheck(today: string) {
  await db.transaction('rw', db.settings, db.weights, db.entries, async () => {
    const s = await db.settings.get('main')
    if (!s?.done || s.mode !== 'auto' || dayNum(today) - dayNum(s.checked) < 7) return
    const e = estimateBurn(await db.weights.toArray(), await dailyKcal(), s.burn, s.since, today)
    if (!e.ready) return
    const before = targetFor(s.burn, signedRate(s)).kcal, after = targetFor(e.burn, signedRate(s)).kcal
    await db.settings.update('main', {
      burn: e.burn, checked: today,
      note: before === after ? '' : `Your target moved from ${fmt(before)} to ${fmt(after)} kcal, because you’re burning about ${fmt(Math.round(e.burn / 10) * 10)} a day.`,
    })
  })
}
