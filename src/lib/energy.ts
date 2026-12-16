import { dayNum, addDays } from './dates.ts'
import { slope, type Weigh } from './trend.ts'

export const KCAL_PER_KG = 7700
/** Auto targets never go below this. A fixed target can. */
export const FLOOR = 1500
const WINDOW = 28      // days looked back
const SCALE_NOISE = 0.6 // kg a weigh-in typically bounces around the true weight
const MAX_STEP = 200   // most the estimate can move in one weekly check

export interface DayKcal { date: string; kcal: number }
export interface Estimate { ready: boolean; burn: number; loggedDays: number; weighIns: number; need: string }

/**
 * Works out daily burn from what was eaten and how weight moved:
 *   burn = average eaten - (weight change per day x 7700)
 * Short or noisy data barely moves the starting figure; a full month mostly replaces it.
 */
export function estimateBurn(weights: Weigh[], days: DayKcal[], current: number, startDate: string, today: string): Estimate {
  const logged = days.filter(d => d.date < today && d.kcal > 0).sort((a, b) => (a.date < b.date ? -1 : 1))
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
  const base = { burn: current, loggedDays: eaten.length, weighIns: weighed.length }

  if (eaten.length < 10) return { ...base, ready: false, need: `${10 - eaten.length} more full day${eaten.length === 9 ? '' : 's'} of food` }
  if (eaten.length < length * 0.7) return { ...base, ready: false, need: 'fewer missed days of food' }
  if (weighed.length < 5 || span < 9) return { ...base, ready: false, need: 'more weigh-ins' }

  const { perDay, spread } = slope(weighed)
  const measured = eaten.reduce((a, d) => a + d.kcal, 0) / eaten.length - perDay * KCAL_PER_KG
  const error = KCAL_PER_KG * SCALE_NOISE / Math.sqrt(spread)
  const doubt = 250 * (1 + (dayNum(today) - dayNum(startDate)) / 28)
  const trust = doubt ** 2 / (doubt ** 2 + error ** 2)
  const move = (measured - current) * trust
  return { ...base, ready: true, need: '', burn: Math.round(current + Math.max(-MAX_STEP, Math.min(MAX_STEP, move))) }
}

/** rate is kg per week: negative to lose, positive to gain. */
export function targetFor(burn: number, rate: number): { kcal: number; floored: boolean } {
  const raw = Math.round((burn + rate * KCAL_PER_KG / 7) / 10) * 10
  return { kcal: Math.max(FLOOR, raw), floored: raw < FLOOR }
}
