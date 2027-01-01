import { useMemo } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { toUnit } from '../lib/db'
import type { Weigh } from '../lib/trend'
import type { BurnPoint, DayKcal } from '../lib/energy'
import { dayNum, fromNum, label } from '../lib/dates'
import { fmt } from '../lib/nutrition'

export function WeightChart({ weights, trend, from, unit }: { weights: Weigh[]; trend: Weigh[]; from: string; unit: 'kg' | 'lb' }) {
  const { data, ticks, ys, long } = useMemo(() => {
    const actual = new Map(weights.map(w => [w.date, w.kg]))
    let days = trend.filter(t => t.date >= from)
    if (!days.length) days = trend.slice(-1)
    const data = days.map(t => ({ x: dayNum(t.date), trend: toUnit(t.kg, unit), actual: actual.has(t.date) ? toUnit(actual.get(t.date)!, unit) : undefined }))
    const vals = data.flatMap(d => (d.actual === undefined ? [d.trend] : [d.trend, d.actual]))
    const lo = Math.min(...vals), hi = Math.max(...vals), step = [0.5, 1, 2, 5, 10, 20, 50].find(s => (hi - lo) / s <= 5) ?? 100
    const ys: number[] = []
    for (let y = Math.floor(lo / step) * step; y <= Math.ceil(hi / step) * step + 1e-9; y += step) ys.push(y)
    if (ys.length < 2) ys.push(ys[0] + step)
    const a = data[0].x, b = data[data.length - 1].x, n = Math.min(4, b - a)
    const ticks = n < 1 ? [a] : [...new Set(Array.from({ length: n + 1 }, (_, i) => Math.round(a + ((b - a) * i) / n)))]
    return { data, ticks, ys, long: b - a > 300 }
  }, [weights, trend, from, unit])
  const few = data.length < 100

  return (
    <figure className="chart">
      <figcaption><span><i className="k-trend" />Trend</span><span><i className="k-actual" />Actual weight ({unit})</span></figcaption>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="x" type="number" domain={data.length > 1 ? ['dataMin', 'dataMax'] : [data[0].x - 1, data[0].x + 1]} ticks={ticks} interval="preserveStartEnd" tickFormatter={x => label(fromNum(x), long ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' })} tick={{ fill: 'var(--dim)', fontSize: 12 }} axisLine={{ stroke: 'var(--line)' }} tickLine={false} />
          <YAxis domain={[ys[0], ys[ys.length - 1]]} ticks={ys} width={44} tickFormatter={v => fmt(v, 1)} tick={{ fill: 'var(--dim)', fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--dim)' }} content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload
            return p ? <div className="tip"><b>{label(fromNum(p.x))}</b><span>Trend {p.trend.toFixed(1)} {unit}</span>{p.actual !== undefined && <span>Actual {p.actual.toFixed(1)} {unit}</span>}</div> : null
          }} />
          <Line dataKey="actual" type="linear" connectNulls isAnimationActive={false} stroke="var(--actual)" strokeWidth={few ? 1 : 0.75} dot={few ? { r: 2.5, fill: 'var(--actual)', stroke: 'none' } : false} activeDot={{ r: 4, fill: 'var(--actual)', stroke: 'var(--bg)' }} />
          <Line dataKey="trend" type="monotone" isAnimationActive={false} stroke="var(--accent)" strokeWidth={3} dot={data.length === 1 ? { r: 4, fill: 'var(--accent)' } : false} activeDot={{ r: 5, fill: 'var(--accent)', stroke: 'var(--bg)' }} />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  )
}

/** Round numbers for the y axis, about five lines. */
function axis(vals: number[], steps: number[]) {
  const lo = Math.min(...vals), hi = Math.max(...vals), step = steps.find(s => (hi - lo) / s <= 5) ?? steps[steps.length - 1]
  const ys: number[] = []
  for (let y = Math.floor(lo / step) * step; y <= Math.ceil(hi / step) * step + 1e-9; y += step) ys.push(y)
  if (ys.length < 2) ys.push(ys[0] + step)
  return ys
}
function dayTicks(a: number, b: number) {
  const n = Math.min(4, b - a)
  return n < 1 ? [a] : [...new Set(Array.from({ length: n + 1 }, (_, i) => Math.round(a + ((b - a) * i) / n)))]
}

/** Estimated daily burn with its likely range, and what was eaten each day. */
export function BurnChart({ series, days, from }: { series: BurnPoint[]; days: DayKcal[]; from: string }) {
  const { data, ticks, ys, long } = useMemo(() => {
    const eaten = new Map(days.map(d => [d.date, d.kcal]))
    let pts = series.filter(p => p.date >= from)
    if (!pts.length) pts = series.slice(-1)
    const data = pts.map(p => ({ x: dayNum(p.date), kcal: p.kcal, band: [p.lo, p.hi] as [number, number], eaten: eaten.get(p.date) }))
    // Fit the line and what was eaten. The first weeks' range can be very wide, so it's cut off at the edges.
    const line = data.flatMap(d => [d.kcal, ...(d.eaten ? [d.eaten] : [])])
    const lo = Math.min(...line) - 250, hi = Math.max(...line) + 250
    const ys = axis(data.flatMap(d => [Math.max(lo, d.band[0]), Math.min(hi, d.band[1]), ...(d.eaten ? [d.eaten] : [])]), [100, 200, 250, 500, 1000])
    const a = data[0].x, b = data[data.length - 1].x
    return { data, ticks: dayTicks(a, b), ys, long: b - a > 300 }
  }, [series, days, from])
  const few = data.length < 100
  return (
    <figure className="chart">
      <figcaption><span><i className="k-trend" />Burn</span><span><i className="k-band" />Likely range</span><span><i className="k-dot" />Eaten</span></figcaption>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="x" type="number" domain={data.length > 1 ? ['dataMin', 'dataMax'] : [data[0].x - 1, data[0].x + 1]} ticks={ticks} interval="preserveStartEnd" tickFormatter={x => label(fromNum(x), long ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' })} tick={{ fill: 'var(--dim)', fontSize: 12 }} axisLine={{ stroke: 'var(--line)' }} tickLine={false} />
          <YAxis domain={[ys[0], ys[ys.length - 1]]} allowDataOverflow ticks={ys} width={48} tickFormatter={v => fmt(v)} tick={{ fill: 'var(--dim)', fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--dim)' }} content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload
            return p ? <div className="tip"><b>{label(fromNum(p.x))}</b><span>Burn about {fmt(p.kcal)} kcal</span><span>Likely {fmt(p.band[0])} to {fmt(p.band[1])}</span>{p.eaten !== undefined && <span>Eaten {fmt(p.eaten)} kcal</span>}</div> : null
          }} />
          <Area dataKey="band" type="monotone" isAnimationActive={false} stroke="none" fill="var(--accent)" fillOpacity={0.16} activeDot={false} />
          {few && <Scatter dataKey="eaten" isAnimationActive={false} fill="var(--actual)" shape={(p: { cx?: number; cy?: number }) => (p.cy === undefined || p.cy === null ? <g /> : <circle cx={p.cx} cy={p.cy} r={2.5} fill="var(--actual)" />)} />}
          <Line dataKey="kcal" type="monotone" isAnimationActive={false} stroke="var(--accent)" strokeWidth={3} dot={data.length === 1 ? { r: 4, fill: 'var(--accent)' } : false} activeDot={{ r: 5, fill: 'var(--accent)', stroke: 'var(--bg)' }} />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  )
}
