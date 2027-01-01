import { db, signedRate, toUnit, type Settings, type Checkin } from './db'
import { estimateBurn, logged, targetFor, type DayKcal } from './energy'
import { planFor } from './goal'
import { macroTargets } from './macros'
import { trendLine, type Weigh } from './trend'
import { addDays, dayNum, label } from './dates'
import { fmt } from './nutrition'

export async function dailyKcal(): Promise<DayKcal[]> {
  const days = new Map<string, number>()
  const partial = new Set<string>(), fast = new Set<string>()
  await db.entries.each(e => { days.set(e.date, (days.get(e.date) ?? 0) + e.n.kcal); if (e.partial) partial.add(e.date); if (e.fast) fast.add(e.date) })
  return [...days].filter(([date]) => !partial.has(date)).map(([date, kcal]) => ({ date, kcal, fast: fast.has(date) }))
}

/** Today's calorie target. */
export const targetOf = (s: Settings) => (s.mode === 'fixed' ? s.fixedKcal : targetFor(s.burn, signedRate(s)).kcal)

/** Trend weight on a day, or the nearest before it. */
export function trendOn(trend: Weigh[], day: string): number | null {
  for (let i = trend.length - 1; i >= 0; i--) if (trend[i].date <= day) return trend[i].kg
  return null
}

/** With a goal weight and date, the speed that gets there. Without one, the speed that's set. */
export function withGoal(s: Settings, nowKg: number | null, today: string): Pick<Settings, 'goal' | 'rate'> {
  if (!s.goalKg || !s.goalDate || nowKg === null) return { goal: s.goal, rate: s.rate }
  const p = planFor(s.goalKg, s.goalDate, nowKg, today)
  return { goal: p.goal, rate: p.goal === 'maintain' ? s.rate : p.rate }
}

/** Run straight after the goal weight or date changes, so the target follows at once. */
export async function applyGoal(today: string) {
  await db.transaction('rw', db.settings, db.weights, async () => {
    const s = await db.settings.get('main')
    if (!s) return
    const now = trendOn(trendLine(await db.weights.toArray()), today)
    await db.settings.update('main', withGoal(s, now, today))
  })
}

/** Once a week: re-estimate daily burn, re-work the speed for a goal date, move the target and keep a record. */
export async function weeklyCheck(today: string) {
  await db.transaction('rw', [db.settings, db.weights, db.entries, db.checkins], async () => {
    const s = await db.settings.get('main')
    if (!s?.done || dayNum(today) - dayNum(s.checked) < 7) return
    const weights = await db.weights.toArray(), days = await dailyKcal()
    const e = estimateBurn(weights, days, s.burn, s.since, today)
    // Until there's enough data, try again each day rather than waiting another week.
    if (s.mode === 'auto' && !e.ready) return
    const trend = trendLine(weights.filter(w => w.date <= today))
    const now = trendOn(trend, today), then = trendOn(trend, addDays(today, -7))
    const burn = s.mode === 'auto' ? e.burn : s.burn
    const next = { ...s, burn, ...withGoal(s, now, today) }
    const before = targetOf(s), after = targetOf(next)
    const week = days.filter(d => d.date < today && d.date >= addDays(today, -7) && logged(d))

    const why: string[] = []
    if (s.mode === 'auto' && Math.abs(burn - s.burn) >= 10) why.push(`you’re burning about ${fmt(Math.round(burn / 10) * 10)} a day`)
    if (next.goal !== s.goal || Math.abs(next.rate - s.rate) >= 0.01) {
      const u = s.units
      why.push(next.goal === 'maintain' ? 'you’ve reached your goal weight' : `reaching ${fmt(toUnit(s.goalKg!, u), 1)} ${u} by ${label(s.goalDate!, { day: 'numeric', month: 'short' })} now takes ${fmt(toUnit(next.rate, u), 2)} ${u} a week`)
    }
    const note = before === after ? '' : `Your target moved from ${fmt(before)} to ${fmt(after)} kcal${why.length ? `, because ${why.join(' and ')}` : ''}.`

    const record: Checkin = {
      date: today, ready: e.ready, ...(e.ready ? {} : { need: e.need }),
      logged: week.length, avgKcal: week.length ? Math.round(week.reduce((a, d) => a + d.kcal, 0) / week.length) : null,
      trendKg: now, change: now !== null && then !== null ? now - then : null,
      burnBefore: s.burn, burn, before, after, goal: next.goal, rate: next.rate, mode: s.mode,
    }
    await db.settings.update('main', { burn, goal: next.goal, rate: next.rate, checked: today, note })
    await db.checkins.put(record)
  })
}

/** Daily targets for calories and each macro. */
export function targetsOf(s: Settings) {
  const kcal = targetOf(s)
  return { kcal, ...macroTargets(kcal, s.protein, s.diet) }
}
export type Targets = ReturnType<typeof targetsOf>
