import { dayNum, fromNum } from './dates.ts'

export interface Weigh { date: string; kg: number }

/** Discourages steep slopes until there is enough data to support them. Units: days². */
const CALM = 36
const SPREAD = 10 // days

/** A smooth line of best fit: around each day, fit a straight line that favours nearby weigh-ins. */
export function trendLine(weights: Weigh[]): Weigh[] {
  if (!weights.length) return []
  const pts = weights.map(w => [dayNum(w.date), w.kg]).sort((a, b) => a[0] - b[0])
  const out: Weigh[] = []
  for (let t = pts[0][0]; t <= pts[pts.length - 1][0]; t++) {
    let s = 0, sx = 0, sy = 0
    const w = pts.map(([x, y]) => { const k = Math.exp(-(((x - t) / SPREAD) ** 2) / 2) + 1e-12; s += k; sx += k * (x - t); sy += k * y; return k })
    const mx = sx / s, my = sy / s
    let sxx = 0, sxy = 0
    pts.forEach(([x, y], i) => { const d = x - t - mx; sxx += w[i] * d * d; sxy += w[i] * d * (y - my) })
    out.push({ date: fromNum(t), kg: my - (sxy / (sxx + CALM)) * mx })
  }
  return out
}

/** Straight-line slope in kg per day, with how spread out the weigh-ins are. */
export function slope(weights: Weigh[]): { perDay: number; spread: number } {
  const n = weights.length
  if (n < 2) return { perDay: 0, spread: 0 }
  const xs = weights.map(w => dayNum(w.date))
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = weights.reduce((a, w) => a + w.kg, 0) / n
  let sxx = 0, sxy = 0
  weights.forEach((w, i) => { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (w.kg - my) })
  return { perDay: sxx ? sxy / sxx : 0, spread: sxx }
}

/** Recent change per week, or null until there are enough weigh-ins to mean anything. */
export function weeklyChange(weights: Weigh[]): number | null {
  if (!weights.length) return null
  const last = dayNum(weights.reduce((a, w) => (w.date > a ? w.date : a), ''))
  const recent = weights.filter(w => dayNum(w.date) > last - 28)
  const days = recent.map(w => dayNum(w.date))
  if (recent.length < 4 || Math.max(...days) - Math.min(...days) < 7) return null
  const { perDay, spread } = slope(recent)
  return perDay * (spread / (spread + CALM)) * 7
}
