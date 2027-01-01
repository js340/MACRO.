import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download } from 'lucide-react'
import { db, HOURS, LB, signedRate, toKg, toUnit, type Settings } from '../lib/db'
import { backupJson, dailyCsv, foodCsv, saveFile } from '../lib/backup'
import { LOOKS } from '../lib/theme'
import { estimateBurn, FLOOR, targetFor } from '../lib/energy'
import { applyGoal, dailyKcal, targetOf, trendOn } from '../lib/check'
import { planFor, weeksAt } from '../lib/goal'
import { DIETS, macroTargets } from '../lib/macros'
import { trendLine } from '../lib/trend'
import { hourLabel } from '../lib/hours'
import { addDays, dayNum, label } from '../lib/dates'
import { fmt, num } from '../lib/nutrition'
import { Choice, NumField, Screen } from './bits'
import { ImportButton } from './Import'

const GOALS: [Settings['goal'], string][] = [['lose', 'Lose'], ['maintain', 'Maintain'], ['gain', 'Gain']]
const presets = (goal: Settings['goal'], u: 'kg' | 'lb'): number[] =>
  u === 'kg' ? (goal === 'lose' ? [0.25, 0.5, 0.75, 1] : [0.1, 0.25, 0.5]) : (goal === 'lose' ? [0.5, 1, 1.5, 2] : [0.25, 0.5, 1]).map(r => Math.round(r * LB * 1000) / 1000)
const snap = (rate: number, goal: Settings['goal'], u: 'kg' | 'lb') => presets(goal, u).reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a))
/** The usual speeds, plus your own when it was imported and sits between them. */
const rates = (s: Settings): [number, string][] => {
  const list = presets(s.goal, s.units)
  if (!list.some(r => Math.abs(r - s.rate) < 0.005)) list.push(s.rate)
  return list.sort((a, b) => a - b).map(r => [r, fmt(toUnit(r, s.units), 2)])
}

export function GoalFields({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  return (<>
    <Choice label="Goal" value={s.goal} options={GOALS} onChange={goal => set({ goal, rate: goal === 'maintain' ? s.rate : snap(goal === s.goal ? s.rate : goal === 'lose' ? 0.5 : 0.25, goal, s.units) })} />
    {s.goal !== 'maintain' && <><p className="hint">How fast, in {s.units} per week</p><Choice label="Speed per week" value={rates(s).map(r => r[0]).reduce((a, b) => (Math.abs(b - s.rate) < Math.abs(a - s.rate) ? b : a))} options={rates(s)} onChange={rate => set({ rate })} /></>}
  </>)
}

function ThemePicker({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  return (<>
    <h2>Theme</h2>
    <Choice label="Background" value={s.look ?? 'dark'} options={LOOKS} onChange={look => set({ look })} />
  </>)
}

/** Goal weight by a date. The weekly speed follows from it and is re-worked at each check-in. */
function GoalByDate({ s, today }: { s: Settings; today: string }) {
  const weights = useLiveQuery(() => db.weights.toArray(), [])
  const now = weights ? trendOn(trendLine(weights), today) : null
  const u = s.units
  const change = async (p: Partial<Settings>) => {
    await db.settings.update('main', { ...p, ...(p.goalKg !== undefined && now !== null ? { goalStartKg: now } : {}) })
    await applyGoal(today)
  }
  if (now === null) return <p className="hint">Add a weigh-in first, so the app knows where you’re starting from.</p>
  const plan = s.goalKg && s.goalDate ? planFor(s.goalKg, s.goalDate, now, today) : null
  return (<>
    <div className="grid">
      <NumField label="Goal weight" value={toUnit(s.goalKg ?? now, u)} dp={1} unit={u} min={toUnit(25, u)} max={toUnit(350, u)} onSave={v => void change({ goalKg: toKg(v, u) })} />
      <div className="field"><label htmlFor="g-date">By</label><input id="g-date" type="date" min={addDays(today, 7)} value={s.goalDate ?? ''} onChange={e => e.target.value > today && void change({ goalDate: e.target.value })} /></div>
    </div>
    {!s.goalKg && <p className="hint">Enter the weight you’re aiming for.</p>}
    {plan && <p className="preview">{plan.reached ? 'You’re at your goal weight, so the app will hold you steady.'
      : plan.passed ? 'That date has passed. Pick a new one.'
      : s.goal === 'maintain' ? 'Holding steady until the next check-in.'
      : <>{s.goal === 'lose' ? 'Lose' : 'Gain'} <b>{fmt(toUnit(s.rate, u), 2)} {u}</b> a week, from {toUnit(now, u).toFixed(1)} {u} now</>}</p>}
    {plan?.capped && <p className="warn">That’s faster than is safe ({plan.goal === 'lose' ? '1%' : '0.5%'} of your weight a week), so the app will use {fmt(toUnit(plan.rate, u), 2)} {u} a week. You’d get there around {label(addDays(today, Math.ceil(weeksAt(s.goalKg!, now, plan.rate) * 7)), { day: 'numeric', month: 'short', year: 'numeric' })}.</p>}
    <p className="hint">Each weekly check-in works out the speed still needed to hit the date, and moves your calories to match.</p>
  </>)
}

export function SettingsScreen({ s, today, say, onClose }: { s: Settings; today: string; say: (t: string) => void; onClose: () => void }) {
  const set = (p: Partial<Settings>) => { void db.settings.update('main', p) }
  const auto = targetFor(s.burn, signedRate(s))
  const progress = useLiveQuery(async () => estimateBurn(await db.weights.toArray(), await dailyKcal(), s.burn, s.since, today), [s.burn, s.since, today])
  const due = addDays(s.checked, 7)
  const byDate = !!s.goalDate
  const macros = macroTargets(targetOf(s), s.protein, s.diet)
  const [start, end] = HOURS(s)
  const hours = Array.from({ length: 24 }, (_, h) => h)
  return (<Screen title="Settings" onClose={onClose}>
    <section className="group">
      <h2>Your data</h2>
      <p className="hint">Everything is stored only on this phone. Deleting the app icon can delete it, so export a backup now and then.</p>
      <div className="stack">
        <button className="primary" onClick={async () => saveFile(`macro-backup-${today}.json`, await backupJson(), 'application/json')}><Download />Export all data</button>
      </div>
      <p className="hint">One file with your food log, weights, saved foods, recipes, goals, settings and check-ins. Import it here to get everything back, on this phone or another.</p>
      <h2 className="gap">Import</h2>
      <p className="hint">A backup from this app (.json) or a MacroFactor export (.xlsx). You choose which parts to bring in, and importing the same file twice won’t make duplicates.</p>
      <ImportButton say={say} units={s.units} />
      <h2 className="gap">Spreadsheets</h2>
      <div className="stack">
        <button onClick={async () => saveFile(`food-log-${today}.csv`, await foodCsv(), 'text/csv')}>Export food log for Excel</button>
        <button onClick={async () => saveFile(`daily-totals-${today}.csv`, await dailyCsv(), 'text/csv')}>Export daily totals and weight</button>
      </div>
    </section>

    <section className="group">
      <h2>Goal</h2>
      <Choice label="Plan by" value={byDate ? 'date' : 'speed'} options={[['date', 'Goal weight by a date'], ['speed', 'Steady speed']]}
        onChange={v => v === 'speed' ? set({ goalKg: undefined, goalDate: undefined, goalStartKg: undefined }) : set({ goalDate: addDays(today, 84) })} />
      {byDate ? <GoalByDate s={s} today={today} /> : <GoalFields s={s} set={set} />}
    </section>

    <section className="group">
      <h2>Daily calories</h2>
      <Choice label="Calorie target" value={s.mode} options={[['auto', 'Adjust for me'], ['fixed', 'Set my own']]} onChange={mode => set(mode === 'fixed' ? { mode, fixedKcal: auto.kcal } : { mode })} />
      {s.mode === 'fixed' ? <NumField label="Calories per day" value={s.fixedKcal} unit="kcal" min={800} max={8000} onSave={v => set({ fixedKcal: Math.round(v) })} /> : <>
        <p className="big small"><b>{fmt(auto.kcal)}</b> kcal a day</p>
        {auto.floored && <p className="warn">Your goal works out lower than {fmt(FLOOR)} kcal, so the app stops there. A slower goal would fit better.</p>}
        <NumField label="Calories you burn a day" value={s.burn} unit="kcal" min={1000} max={7000} onSave={v => set({ burn: Math.round(v), since: today, checked: today })} hint="Updated at each weekly check-in from your food and weight. Only change it to start over." />
        {progress && <p className="hint">{progress.ready ? (dayNum(today) >= dayNum(due) ? 'Checking now.' : `Next check-in ${label(due)}.`) : `To adjust, the app needs ${progress.need}.`}</p>}
      </>}
    </section>

    <section className="group">
      <h2>Macros</h2>
      <NumField label="Protein goal per day" value={s.protein} unit="g" min={20} max={500} onSave={v => set({ protein: Math.round(v) })} />
      <p className="hint">Carbs and fat share the calories left after protein.</p>
      <Choice wrap label="Diet style" value={s.diet ?? 'balanced'} options={DIETS} onChange={diet => set({ diet })} />
      <p className="preview">Carbs <b>{fmt(macros.carbs)} g</b> · Fat <b>{fmt(macros.fat)} g</b></p>
    </section>

    <section className="group">
      <h2>Food log hours</h2>
      <p className="hint">The hours shown in your food log, each with its own + to add food.</p>
      <div className="grid">
        <div className="field"><label htmlFor="h-from">From</label><select id="h-from" value={start} onChange={e => set({ startHour: Number(e.target.value), endHour: Math.max(end, Number(e.target.value)) })}>{hours.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></div>
        <div className="field"><label htmlFor="h-to">To</label><select id="h-to" value={end} onChange={e => set({ endHour: Number(e.target.value), startHour: Math.min(start, Number(e.target.value)) })}>{hours.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></div>
      </div>
    </section>

    <section className="group"><ThemePicker s={s} set={set} /></section>

    <section className="group">
      <h2>Weight units</h2>
      <Choice label="Weight units" value={s.units} options={[['kg', 'kg'], ['lb', 'lb']]} onChange={units => set({ units, rate: s.goal === 'maintain' ? s.rate : snap(s.rate, s.goal, units) })} />
    </section>

    <p className="hint credits">Packaged foods: <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a> (ODbL). Basic foods: USDA data, via <a href="https://tempolife.app" target="_blank" rel="noreferrer">TempoLife</a> (tempolife.app, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>), adapted so carbs exclude fibre, like UK labels.</p>
  </Screen>)
}

export function Setup({ s, today, say }: { s: Settings; today: string; say: (t: string) => void }) {
  const [d, setD] = useState(s)
  const [kgText, setKg] = useState(''), [burn, setBurn] = useState(''), [protein, setProtein] = useState(''), [error, setError] = useState('')
  const set = (p: Partial<Settings>) => { setD({ ...d, ...p }); setError('') }
  const v = num(kgText), kg = v === null ? null : toKg(v, d.units)
  const sane = kg !== null && kg >= 25 && kg <= 350
  const b = num(burn), guess = sane ? Math.round(kg * 31 / 50) * 50 : null, g = sane ? Math.round(kg * 1.8 / 5) * 5 : null
  const preview = b && b >= 1000 && b <= 7000 ? targetFor(b, signedRate(d)) : null
  const start = async () => {
    if (!sane) return setError(`Enter your weight in ${d.units}.`)
    if (!b || b < 1000 || b > 7000) return setError('Enter the calories you burn a day, from 1,000 to 7,000.')
    const p = protein.trim() ? num(protein) : g
    if (!p || p < 20 || p > 500) return setError('Enter a protein goal from 20 to 500 g.')
    await db.transaction('rw', db.settings, db.weights, async () => {
      await db.weights.put({ date: today, kg })
      await db.settings.put({ ...d, done: true, burn: Math.round(b), protein: Math.round(p), since: today, checked: today })
    })
    void navigator.storage?.persist?.().catch(() => {})
  }
  const box = (id: string, label: string, unit: string, value: string, on: (t: string) => void, hint?: React.ReactNode, ph = '') => (
    <div className="field"><label htmlFor={id}>{label}</label><div className="withunit"><input id={id} inputMode="decimal" autoComplete="off" placeholder={ph} value={value} onChange={e => { on(e.target.value); setError('') }} /><span>{unit}</span></div>{hint && <p className="hint">{hint}</p>}</div>
  )
  return (
    <main className="pane setup"><div className="page">
      <h1 className="pagetitle">Set up your tracker</h1>
      <p className="hint">Coming from MacroFactor, or have a backup? Import it and skip this.</p>
      <ImportButton say={say} units={d.units} />
      <form onSubmit={e => { e.preventDefault(); void start() }}>
        <h2>Weight</h2>
        <Choice label="Weight units" value={d.units} options={[['kg', 'kg'], ['lb', 'lb']]} onChange={units => set({ units, rate: d.goal === 'maintain' ? d.rate : snap(d.rate, d.goal, units) })} />
        {box('s-w', 'Your weight today', d.units, kgText, setKg)}
        <h2>Goal</h2>
        <GoalFields s={d} set={set} />
        <p className="hint">You can set a goal weight and date later, in Settings.</p>
        <h2>Calories</h2>
        {box('s-b', 'Calories you burn a day', 'kcal', burn, setBurn, 'MacroFactor calls this your expenditure. Copy it from there for the best start.')}
        {guess && <button type="button" className="plain left" onClick={() => setBurn(String(guess))}>I don’t know it, use a rough {fmt(guess)}</button>}
        {preview && <p className="preview">Your target: <b>{fmt(preview.kcal)} kcal</b> a day{preview.floored ? `, the lowest the app will set` : ''}</p>}
        <h2>Protein</h2>
        {box('s-p', 'Protein goal per day', 'g', protein, setProtein, g ? `Leave blank to use ${g} g.` : undefined, g ? String(g) : '')}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary wide">Start tracking</button>
      </form>
    </div></main>
  )
}
