import { dayNum, addDays, fromNum } from './dates.ts'
import { slope, type Weigh } from './trend.ts'

export const KCAL_PER_KG = 7700
/** Auto targets never go below this. A fixed target can. */
export const FLOOR = 1500
const WINDOW = 28      // days looked back
const SCALE_NOISE = 0.6 // kg a weigh-in typically bounces around the true weight
const MAX_STEP = 200   // most the estimate can move in one weekly check
const BAND = 1.28      // the real figure should sit inside the band about 80% of the time

export interface DayKcal { date: string; kcal: number }
export interface Measure { ready: boolean; need: string; loggedDays: number; weighIns: number; burn: number; error: number }
export interface Estimate { ready: boolean; burn: number; loggedDays: number; weighIns: number; need: string }
export interface BurnPoint { date: string; kcal: number; lo: number; hi: number }

const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)

/**
 * What food and weight say about daily burn, up to but not including `today`:
 *   burn = average eaten - (weight change per day x 7700)
 * error is one standard deviation, from scale noise and day-to-day eating.
 */
export function measure(weights: Weigh[], days: DayKcal[], today: string): Measure {
  const logged = days.filter(d => d.date < today && d.kcal > 0).sort(byDate)
  const earliest = addDays(today, -WINDOW)
  // Only use the latest unbroken stretch of logging, so a long break doesn't count as missed days.
  let i = logged.length - 1
  while (i > 0 && logged[i - 1].date >= earliest && dayNum(logged[i].date) - dayNum(logged[i - 1].date) <= 4) i--
  const first = logged[i]?.date >= earliest ? logged[i].date : undefined
  const from = first ?? today
  const eaten = logged.filter(d => d.date >= from)
  const weighed = weights.filter(w => w.date >= from && w.date <= today)
  const length = dayNum(today) - dayNum(from)
  const span = weighed.length ? Math.max(...weighed.map(w => dayNum(w.date))) - Math.min(...weighed.map(w => dayNum(w.date))) : 0
  const base = { burn: 0, error: 0, loggedDays: eaten.length, weighIns: weighed.length }

  if (eaten.length < 10) return { ...base, ready: false, need: `${10 - eaten.length} more full day${eaten.length === 9 ? '' : 's'} of food` }
  if (eaten.length < length * 0.7) return { ...base, ready: false, need: 'fewer missed days of food' }
  if (weighed.length < 5 || span < 9) return { ...base, ready: false, need: 'more weigh-ins' }

  const { perDay, spread } = slope(weighed)
  const mean = eaten.reduce((a, d) => a + d.kcal, 0) / eaten.length
  const sd = Math.sqrt(eaten.reduce((a, d) => a + (d.kcal - mean) ** 2, 0) / (eaten.length - 1))
  const error = Math.hypot(KCAL_PER_KG * SCALE_NOISE / Math.sqrt(spread), sd / Math.sqrt(eaten.length))
  return { ...base, ready: true, need: '', burn: mean - perDay * KCAL_PER_KG, error }
}

/** The weekly update: short or noisy data barely moves the current figure; a full month mostly replaces it. */
export function estimateBurn(weights: Weigh[], days: DayKcal[], current: number, startDate: string, today: string): Estimate {
  const m = measure(weights, days, today)
  const base = { ready: m.ready, need: m.need, loggedDays: m.loggedDays, weighIns: m.weighIns, burn: current }
  if (!m.ready) return base
  const doubt = 250 * (1 + (dayNum(today) - dayNum(startDate)) / 28)
  const trust = doubt ** 2 / (doubt ** 2 + m.error ** 2)
  const move = (m.burn - current) * trust
  return { ...base, burn: Math.round(current + Math.max(-MAX_STEP, Math.min(MAX_STEP, move))) }
}

/** Burn as it looked on each day, with a range. Days without enough data around them are left out. */
export function burnSeries(weights: Weigh[], days: DayKcal[], today: string): BurnPoint[] {
  const logged = days.filter(d => d.date < today && d.kcal > 0).sort(byDate)
  const weighed = [...weights].sort(byDate)
  if (!logged.length) return []
  const out: BurnPoint[] = []
  for (let t = dayNum(logged[0].date) + 9; t < dayNum(today); t++) {
    const next = fromNum(t + 1)
    const m = measure(weighed, logged, next)
    if (m.ready) out.push({ date: fromNum(t), kcal: Math.round(m.burn), lo: Math.round(Math.max(0, m.burn - BAND * m.error)), hi: Math.round(m.burn + BAND * m.error) })
  }
  return out
}

/** rate is kg per week: negative to lose, positive to gain. */
export function targetFor(burn: number, rate: number): { kcal: number; floored: boolean } {
  const raw = Math.round((burn + rate * KCAL_PER_KG / 7) / 10) * 10
  return { kcal: Math.max(FLOOR, raw), floored: raw < FLOOR }
}
