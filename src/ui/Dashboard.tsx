import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Minus, Plus } from 'lucide-react'
import { db, toUnit, type Settings } from '../lib/db'
import { dailyKcal, targetsOf, trendOn } from '../lib/check'
import { burnSeries } from '../lib/energy'
import { planFor, weeksAt } from '../lib/goal'
import { trendLine, weeklyChange, type Weigh } from '../lib/trend'
import { addDays, label } from '../lib/dates'
import { fmt, num, total } from '../lib/nutrition'
import { Bar, GearButton } from './bits'
import { MacroSummary } from './Summary'
import { Spark } from './Spark'
import { Checkins } from './Checkins'
import { saveWeight, showKg, signed } from './Progress'

type Tab = 'Dashboard' | 'Food' | 'Progress'

export function Dashboard({ today, settings, say, onSettings, go }: { today: string; settings: Settings; say: (t: string) => void; onSettings: () => void; go: (t: Tab) => void }) {
  const u = settings.units
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), [])
  const entries = useLiveQuery(() => db.entries.where('date').equals(today).toArray(), [today])
  const days = useLiveQuery(dailyKcal, [])
  const last = useLiveQuery(() => db.checkins.orderBy('date').last(), [])
  const [checkins, setCheckins] = useState(false)
  const trend = useMemo(() => trendLine(weights ?? []), [weights])
  const change = useMemo(() => weeklyChange(weights ?? []), [weights])
  const series = useMemo(() => (weights && days ? burnSeries(weights, days, today) : []), [weights, days, today])
  if (!weights || !entries || !days) return <header className="top"><h1>Today</h1><GearButton onClick={onSettings} /></header>

  const now = trendOn(trend, today)
  const month = trend.filter(t => t.date >= addDays(today, -30))
  const burn = series.at(-1), recent = series.filter(p => p.date >= addDays(today, -60))
  const plan = settings.goalKg && settings.goalDate && now !== null ? planFor(settings.goalKg, settings.goalDate, now, today) : null

  return (
    <>
      <header className="top"><h1>{label(today, { weekday: 'long', day: 'numeric', month: 'long' })}</h1><GearButton onClick={onSettings} /></header>

      {settings.note && <div className="notice"><p>{settings.note}</p><button className="plain" onClick={() => db.settings.update('main', { note: '' })}>OK</button></div>}

      <WeighIn today={today} units={u} weights={weights} trend={trend} say={say} />

      <div className="cardhead"><h2>Today’s food</h2><button className="plain" onClick={() => go('Food')}>Open log<ChevronRight /></button></div>
      <MacroSummary totals={total(entries.map(e => e.n))} targets={targetsOf(settings)} />

      <div className="tiles">
        <button className="card tile" onClick={() => go('Progress')}>
          <span className="ml">Trend weight</span>
          <b>{now === null ? '–' : showKg(now, u)}</b>
          <small>{change === null ? 'Needs more weigh-ins' : `${signed(toUnit(change, u), 2)} ${u} a week`}</small>
          <Spark values={month.map(t => t.kg)} />
        </button>
        <button className="card tile" onClick={() => go('Progress')}>
          <span className="ml">Daily burn</span>
          <b>{burn ? `${fmt(Math.round(burn.kcal / 10) * 10)} kcal` : '–'}</b>
          <small>{burn ? `likely ${fmt(Math.round(burn.lo / 10) * 10)}–${fmt(Math.round(burn.hi / 10) * 10)}` : 'Needs about 10 days of food'}</small>
          <Spark values={recent.map(p => p.kcal)} band={recent.map(p => [p.lo, p.hi])} />
        </button>
      </div>

      {settings.goalKg && settings.goalDate && now !== null && plan && <section className="card goal">
        <div className="cardhead inside"><h2>Goal</h2><span className="sub">{showKg(settings.goalKg, u)} by {label(settings.goalDate, { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
        <GoalBar start={settings.goalStartKg ?? now} now={now} goal={settings.goalKg} units={u} />
        <p className="sub">{plan.reached ? 'You’ve reached your goal weight. The app is holding you steady.'
          : plan.passed ? 'Your goal date has passed. Set a new one in Settings.'
          : `${showKg(Math.abs(settings.goalKg - now), u)} to go · ${settings.goal === 'maintain' ? 'holding steady' : `${settings.goal === 'lose' ? 'losing' : 'gaining'} ${fmt(toUnit(settings.rate, u), 2)} ${u} a week`}`}</p>
        {plan.capped && <p className="warn">That date needs a faster pace than is safe, so the app is using {fmt(toUnit(plan.rate, u), 2)} {u} a week. At that pace you’d get there around {label(addDays(today, Math.ceil(weeksAt(settings.goalKg, now, plan.rate) * 7)), { day: 'numeric', month: 'short', year: 'numeric' })}.</p>}
      </section>}

      <button className="card row" onClick={() => setCheckins(true)}>
        <span className="what"><b>Weekly check-in</b><small>{last ? `Last ${label(last.date)}: ${last.after === last.before ? `target stayed at ${fmt(last.after)} kcal` : `target ${fmt(last.before)} → ${fmt(last.after)} kcal`}` : `First one ${label(addDays(settings.checked, 7))}, once there’s enough data`}</small></span>
        <ChevronRight />
      </button>
      {checkins && <Checkins settings={settings} today={today} onClose={() => setCheckins(false)} />}
    </>
  )
}

function GoalBar({ start, now, goal, units }: { start: number; now: number; goal: number; units: 'kg' | 'lb' }) {
  const whole = Math.abs(goal - start), done = Math.max(0, Math.min(whole, Math.sign(goal - start) * (now - start)))
  return <Bar value={whole ? done : 1} max={whole || 1} over={false} label={`${toUnit(done, units).toFixed(1)} of ${toUnit(whole, units).toFixed(1)} ${units} done`} />
}

/** One tap each morning: yesterday's weight is already filled in, nudge it and save. */
function WeighIn({ today, units: u, weights, trend, say }: { today: string; units: 'kg' | 'lb'; weights: Weigh[]; trend: Weigh[]; say: (t: string) => void }) {
  const mine = weights.find(w => w.date === today)
  const last = weights.at(-1)
  const start = (kg?: number) => (kg === undefined ? '' : toUnit(kg, u).toFixed(1))
  const [text, setText] = useState(start(mine?.kg ?? last?.kg))
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setText(start(mine?.kg ?? last?.kg)) }, [mine?.kg, last?.kg, u])
  const step = u === 'kg' ? 0.1 : 0.2
  const nudge = (d: number) => { const v = num(text); if (v !== null) setText((Math.round((v + d) * 10) / 10).toFixed(1)); setError('') }
  const save = async () => {
    const e = await saveWeight(text, today, today, u, trend.filter(t => t.date < today))
    setError(e)
    if (!e) { setEditing(false); say('Weight saved') }
  }
  if (mine && !editing) return (
    <section className="card weighed">
      <span className="what"><span className="ml">Today’s weigh-in</span><b>{showKg(mine.kg, u)}</b></span>
      <button className="plain" onClick={() => setEditing(true)}>Change</button>
    </section>
  )
  return (
    <form className="card weighin" onSubmit={e => { e.preventDefault(); void save() }}>
      <label htmlFor="weigh-today" className="ml">Morning weigh-in</label>
      <div className="stepper">
        <button type="button" className="icon round" aria-label={`Down ${step} ${u}`} onClick={() => nudge(-step)}><Minus /></button>
        <div className="withunit"><input id="weigh-today" inputMode="decimal" autoComplete="off" value={text} placeholder={u === 'kg' ? '80.0' : '176.0'} onChange={e => { setText(e.target.value); setError('') }} onFocus={e => e.target.select()} /><span>{u}</span></div>
        <button type="button" className="icon round" aria-label={`Up ${step} ${u}`} onClick={() => nudge(step)}><Plus /></button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary wide">{mine ? 'Save' : 'Save today’s weight'}</button>
      {!mine && last && <p className="hint center">Last: {showKg(last.kg, u)} on {label(last.date)}</p>}
    </form>
  )
}
