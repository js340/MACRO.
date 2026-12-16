import { lazy, Suspense, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db, toKg, toUnit, type Settings } from '../lib/db'
import { trendLine, weeklyChange } from '../lib/trend'
import { addDays, friendly, label } from '../lib/dates'
import { fmt, num } from '../lib/nutrition'
import { Choice, GearButton } from './bits'
const WeightChart = lazy(() => import('./WeightChart'))

export function WeightPage({ today, settings, say, onSettings }: { onSettings: () => void; today: string; settings: Settings; say: (t: string) => void }) {
  const u = settings.units
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), [])
  const [date, setDate] = useState(today), [text, setText] = useState(''), [error, setError] = useState('')
  const [range, setRange] = useState<number>(30), [all, setAll] = useState(false)
  const trend = useMemo(() => trendLine(weights ?? []), [weights])
  const change = useMemo(() => weeklyChange(weights ?? []), [weights])
  if (!weights) return <header className="top"><h1>Weight</h1><GearButton onClick={onSettings} /></header>
  const show = (kg: number) => `${toUnit(kg, u).toFixed(1)} ${u}`
  const existing = weights.find(w => w.date === date)
  const now = trend.at(-1)

  const save = async () => {
    const v = num(text)
    if (v === null) return setError('Enter your weight as a number.')
    const kg = toKg(v, u)
    if (kg < 25 || kg > 350) return setError(`That doesn’t look right in ${u}.`)
    if (!date || date > today) return setError('Pick today or an earlier day.')
    const near = now && Math.abs(kg - now.kg) / now.kg > 0.1
    if (near && !confirm(`${show(kg)} is a big jump from ${show(now.kg)}. Save it anyway?`)) return
    await db.weights.put({ date, kg })
    setText(''); setError(''); setDate(today); say('Weight saved')
  }
  const byDate = new Map(trend.map(t => [t.date, t.kg]))
  const list = [...weights].reverse()

  return (
    <>
      <header className="top"><h1>Weight</h1><GearButton onClick={onSettings} /></header>
      <form className="weigh" onSubmit={e => { e.preventDefault(); void save() }}>
        <div className="field"><label htmlFor="w-kg">Weight ({u})</label><input id="w-kg" inputMode="decimal" autoComplete="off" placeholder={existing ? fmt(toUnit(existing.kg, u), 1) : ''} value={text} onChange={e => { setText(e.target.value); setError('') }} /></div>
        <div className="field"><label htmlFor="w-day">Day</label><input id="w-day" type="date" max={today} value={date} onChange={e => setDate(e.target.value)} /></div>
        <button className="primary wide full">{existing ? `Replace ${friendly(date).toLowerCase() === 'today' ? 'today’s' : 'this'} weight` : 'Save weight'}</button>
        {error && <p className="error full" role="alert">{error}</p>}
      </form>

      {now ? <>
        <dl className="stats">
          <div><dt>Trend weight</dt><dd>{show(now.kg)}</dd></div>
          <div><dt>Change per week</dt><dd className={change === null ? 'none' : undefined}>{change === null ? 'Needs a few more weigh-ins' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${fmt(Math.abs(toUnit(change, u)), 2)} ${u}`}</dd></div>
        </dl>
        <Choice label="Time range" value={range} onChange={setRange} options={[[30, '1 month'], [90, '3 months'], [365, '1 year'], [0, 'All']]} />
        <Suspense fallback={<div className="chart" />}>
          <WeightChart weights={weights} trend={trend} from={range ? addDays(today, -range) : ''} unit={u} />
        </Suspense>
        <section><h2>History</h2>
          <table className="history"><thead><tr><th>Day</th><th>Weight</th><th>Trend</th><th><span className="sr">Delete</span></th></tr></thead>
            <tbody>{(all ? list : list.slice(0, 14)).map(w => <tr key={w.date}><td>{label(w.date, { day: 'numeric', month: 'short', year: '2-digit' })}</td><td>{show(w.kg)}</td><td>{show(byDate.get(w.date)!)}</td>
              <td><button className="icon small" aria-label={`Delete weight for ${label(w.date)}`} onClick={async () => { if (confirm(`Delete ${show(w.kg)} from ${label(w.date)}?`)) await db.weights.delete(w.date) }}><Trash2 /></button></td></tr>)}</tbody></table>
          {!all && list.length > 14 && <button className="wide" onClick={() => setAll(true)}>Show all {list.length}</button>}
        </section>
      </> : <p className="empty">Add your weight each morning and your graph will build up here.</p>}
    </>
  )
}
