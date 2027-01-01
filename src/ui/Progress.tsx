import { lazy, Suspense, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarCheck, Trash2 } from 'lucide-react'
import { db, toKg, toUnit, type Settings } from '../lib/db'
import { trendLine, weeklyChange, type Weigh } from '../lib/trend'
import { burnSeries } from '../lib/energy'
import { dailyKcal } from '../lib/check'
import { addDays, friendly, label } from '../lib/dates'
import { fmt, num } from '../lib/nutrition'
import { Choice, GearButton } from './bits'
import { Checkins } from './Checkins'
const WeightChart = lazy(() => import('./Charts').then(m => ({ default: m.WeightChart })))
const BurnChart = lazy(() => import('./Charts').then(m => ({ default: m.BurnChart })))

export const showKg = (kg: number, u: 'kg' | 'lb') => `${toUnit(kg, u).toFixed(1)} ${u}`
export const signed = (v: number, dp: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v), dp)}`

/** Checks a typed weight and saves it. Returns an error to show, or '' once saved. */
export async function saveWeight(text: string, date: string, today: string, u: 'kg' | 'lb', trend: Weigh[]): Promise<string> {
  const v = num(text)
  if (v === null) return 'Enter your weight as a number.'
  const kg = toKg(v, u)
  if (kg < 25 || kg > 350) return `That doesn’t look right in ${u}.`
  if (!date || date > today) return 'Pick today or an earlier day.'
  const now = trend.at(-1)
  if (now && Math.abs(kg - now.kg) / now.kg > 0.1 && !confirm(`${showKg(kg, u)} is a big jump from ${showKg(now.kg, u)}. Save it anyway?`)) return 'Not saved.'
  await db.weights.put({ date, kg })
  return ''
}

export function ProgressPage({ today, settings, say, onSettings }: { onSettings: () => void; today: string; settings: Settings; say: (t: string) => void }) {
  const u = settings.units
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), [])
  const days = useLiveQuery(dailyKcal, [])
  const [date, setDate] = useState(addDays(today, -1)), [text, setText] = useState(''), [error, setError] = useState('')
  const [range, setRange] = useState<number>(90), [all, setAll] = useState(false), [checkins, setCheckins] = useState(false)
  const trend = useMemo(() => trendLine(weights ?? []), [weights])
  const change = useMemo(() => weeklyChange(weights ?? []), [weights])
  const series = useMemo(() => (weights && days ? burnSeries(weights, days, today) : []), [weights, days, today])
  if (!weights || !days) return <header className="top"><h1>Progress</h1><GearButton onClick={onSettings} /></header>
  const show = (kg: number) => showKg(kg, u)
  const existing = weights.find(w => w.date === date)
  const now = trend.at(-1), burn = series.at(-1)
  const from = range ? addDays(today, -range) : ''
  const week = days.filter(d => d.date < today && d.date >= addDays(today, -7) && d.kcal > 0)
  const avg = week.length ? week.reduce((a, d) => a + d.kcal, 0) / week.length : null

  const save = async () => {
    const e = await saveWeight(text, date, today, u, trend)
    setError(e)
    if (!e) { setText(''); say('Weight saved') }
  }
  const byDate = new Map(trend.map(t => [t.date, t.kg]))
  const list = [...weights].reverse()

  return (
    <>
      <header className="top"><h1>Progress</h1><GearButton onClick={onSettings} /></header>
      <Choice label="Time range" value={range} onChange={setRange} options={[[30, '1M'], [90, '3M'], [180, '6M'], [365, '1Y'], [0, 'All']]} />

      <section className="card">
        <h2>Weight</h2>
        {now ? <>
          <dl className="stats flat">
            <div><dt>Trend weight</dt><dd>{show(now.kg)}</dd></div>
            <div><dt>Change per week</dt><dd className={change === null ? 'none' : undefined}>{change === null ? 'Needs a few more weigh-ins' : `${signed(toUnit(change, u), 2)} ${u}`}</dd></div>
          </dl>
          <Suspense fallback={<div className="chart" />}><WeightChart weights={weights} trend={trend} from={from} unit={u} /></Suspense>
        </> : <p className="empty">Weigh in each morning and your graph will build up here.</p>}
      </section>

      <section className="card">
        <h2>Daily burn</h2>
        {burn ? <>
          <dl className="stats flat">
            <div><dt>Estimated burn</dt><dd>{fmt(Math.round(burn.kcal / 10) * 10)} kcal</dd><dd className="none">likely {fmt(Math.round(burn.lo / 10) * 10)} to {fmt(Math.round(burn.hi / 10) * 10)}</dd></div>
            <div><dt>Eaten, last 7 days</dt><dd className={avg === null ? 'none' : undefined}>{avg === null ? 'Nothing logged' : `${fmt(avg)} kcal`}</dd>{avg !== null && <dd className="none">average of {week.length} day{week.length === 1 ? '' : 's'}</dd>}</div>
          </dl>
          <Suspense fallback={<div className="chart" />}><BurnChart series={series} days={days} from={from} /></Suspense>
          <p className="hint">Worked out from what you eat and how your weight moves. The shaded band narrows as you log more days.</p>
        </> : <p className="empty">Once you’ve logged food for about 10 days and weighed in 5 times, your daily burn shows here.</p>}
      </section>

      <button className="wide" onClick={() => setCheckins(true)}><CalendarCheck />Weekly check-ins</button>

      <section><h2>Add a past weight</h2>
        <form className="weigh" onSubmit={e => { e.preventDefault(); void save() }}>
          <div className="field"><label htmlFor="w-day">Day</label><input id="w-day" type="date" max={today} value={date} onChange={e => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="w-kg">Weight ({u})</label><input id="w-kg" inputMode="decimal" autoComplete="off" placeholder={existing ? fmt(toUnit(existing.kg, u), 1) : ''} value={text} onChange={e => { setText(e.target.value); setError('') }} /></div>
          <button className="wide full">{existing ? `Replace ${friendly(date) === 'Today' ? 'today’s' : 'this'} weight` : 'Save weight'}</button>
          {error && <p className="error full" role="alert">{error}</p>}
        </form>
      </section>

      {list.length > 0 && <section><h2>History</h2>
        <table className="history"><thead><tr><th>Day</th><th>Weight</th><th>Trend</th><th><span className="sr">Delete</span></th></tr></thead>
          <tbody>{(all ? list : list.slice(0, 14)).map(w => <tr key={w.date}><td>{label(w.date, { day: 'numeric', month: 'short', year: '2-digit' })}</td><td>{show(w.kg)}</td><td>{show(byDate.get(w.date)!)}</td>
            <td><button className="icon small" aria-label={`Delete weight for ${label(w.date)}`} onClick={async () => { if (confirm(`Delete ${show(w.kg)} from ${label(w.date)}?`)) await db.weights.delete(w.date) }}><Trash2 /></button></td></tr>)}</tbody></table>
        {!all && list.length > 14 && <button className="wide" onClick={() => setAll(true)}>Show all {list.length}</button>}
      </section>}
      {checkins && <Checkins settings={settings} today={today} onClose={() => setCheckins(false)} />}
    </>
  )
}
