import { dayNum } from './dates.ts'

export interface Plan { goal: 'lose' | 'maintain' | 'gain'; rate: number; capped: boolean; reached: boolean; passed: boolean; weeks: number }

/** Safe limits per week, as a share of body weight. */
const MAX_LOSS = 0.01
const MAX_GAIN = 0.005

/** The weekly rate needed to get from the current trend weight to the goal by its date. rate is kg per week, always positive. */
export function planFor(goalKg: number, goalDate: string, nowKg: number, today: string): Plan {
  const weeks = (dayNum(goalDate) - dayNum(today)) / 7
  const diff = goalKg - nowKg
  const none = { capped: false, reached: false, passed: false, weeks: Math.max(0, weeks) }
  if (Math.abs(diff) < 0.3) return { ...none, goal: 'maintain', rate: 0, reached: true }
  if (weeks <= 0) return { ...none, goal: 'maintain', rate: 0, passed: true }
  const max = nowKg * (diff < 0 ? MAX_LOSS : MAX_GAIN)
  const need = Math.abs(diff) / weeks
  return { ...none, goal: diff < 0 ? 'lose' : 'gain', rate: Math.max(0.01, Math.round(Math.min(need, max) * 100) / 100), capped: need > max }
}

/** Weeks to the goal at a given rate. */
export const weeksAt = (goalKg: number, nowKg: number, rate: number) => (rate > 0 ? Math.abs(goalKg - nowKg) / rate : Infinity)
