import { useLiveQuery } from 'dexie-react-hooks'
import { db, toUnit, type Checkin, type Settings } from '../lib/db'
import { estimateBurn } from '../lib/energy'
import { dailyKcal } from '../lib/check'
import { addDays, dayNum, label } from '../lib/dates'
import { fmt } from '../lib/nutrition'
import { Screen } from './bits'

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function CheckinCard({ c, units }: { c: Checkin; units: 'kg' | 'lb' }) {
  const u = units, moved = c.after - c.before
  const speed = c.goal === 'maintain' ? 'Maintain weight' : `${c.goal === 'lose' ? 'Lose' : 'Gain'} ${fmt(toUnit(c.rate, u), 2)} ${u} a week`
  return (
    <article className="card checkin">
      <header><h3>{label(c.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</h3>
        <span className={moved ? 'tag' : 'tag dim'}>{moved ? `${moved > 0 ? '+' : '−'}${fmt(Math.abs(moved))} kcal` : 'No change'}</span></header>
      <dl>
        <div><dt>Daily target</dt><dd>{moved ? <>{fmt(c.before)} → <b>{fmt(c.after)}</b></> : <b>{fmt(c.after)}</b>} kcal</dd></div>
        <div><dt>Eaten</dt><dd>{c.avgKcal === null ? 'Nothing logged' : `${fmt(c.avgKcal)} kcal a day`} <small>({c.logged} of 7 days)</small></dd></div>
        <div><dt>Trend weight</dt><dd>{c.trendKg === null ? 'No weigh-ins' : `${toUnit(c.trendKg, u).toFixed(1)} ${u}`}{c.change !== null && <small> ({c.change > 0 ? '+' : c.change < 0 ? '−' : ''}{fmt(Math.abs(toUnit(c.change, u)), 2)} {u})</small>}</dd></div>
        <div><dt>Burn estimate</dt><dd>{fmt(c.burn)} kcal{c.burn !== c.burnBefore && <small> (was {fmt(c.burnBefore)})</small>}</dd></div>
        <div><dt>Goal</dt><dd>{speed}</dd></div>
      </dl>
      {c.mode === 'fixed' && <p className="hint">You set your own target, so it wasn’t changed.</p>}
      {!c.ready && c.need && <p className="hint">The burn estimate needs {c.need} before it can update.</p>}
    </article>
  )
}

/** Every weekly check, newest first. */
export function Checkins({ settings, today, onClose }: { settings: Settings; today: string; onClose: () => void }) {
  const list = useLiveQuery(() => db.checkins.orderBy('date').reverse().toArray(), [])
  const progress = useLiveQuery(async () => estimateBurn(await db.weights.toArray(), await dailyKcal(), settings.burn, settings.since, today), [settings.burn, settings.since, today])
  const next = addDays(settings.checked, 7)
  const due = dayNum(next) <= dayNum(today)
  return (
    <Screen title="Weekly check-ins" onClose={onClose}>
      <p className="hint first">Each week the app compares what you ate with how your weight moved, updates your burn estimate and adjusts your daily target{settings.goalKg ? ' to keep you on course for your goal date' : ''}. It moves at most 200 kcal a week.</p>
      <p className="next">{settings.mode === 'auto' && progress && !progress.ready
        ? `Next check-in once there’s ${progress.need}. So far: ${many(progress.loggedDays, 'day')} of food and ${many(progress.weighIns, 'weigh-in')}.`
        : due ? 'Next check-in: the next time you open the app.' : `Next check-in: ${label(next)}.`}</p>
      {list?.map(c => <CheckinCard key={c.date} c={c} units={settings.units} />)}
      {list?.length === 0 && <p className="empty">No check-ins yet.</p>}
    </Screen>
  )
}
