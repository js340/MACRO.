import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Download } from 'lucide-react'
import { db, LB, signedRate, toKg, toUnit, type Settings } from '../lib/db'
import { backupJson, dailyCsv, foodCsv, saveFile } from '../lib/backup'
import { ACCENTS, LOOKS } from '../lib/theme'
import { estimateBurn, FLOOR, targetFor } from '../lib/energy'
import { dailyKcal } from '../lib/check'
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
    <h2>Goal</h2>
    <Choice label="Goal" value={s.goal} options={GOALS} onChange={goal => set({ goal, rate: goal === 'maintain' ? s.rate : snap(goal === s.goal ? s.rate : goal === 'lose' ? 0.5 : 0.25, goal, s.units) })} />
    {s.goal !== 'maintain' && <><p className="hint">How fast, in {s.units} per week</p><Choice label="Speed per week" value={rates(s).map(r => r[0]).reduce((a, b) => (Math.abs(b - s.rate) < Math.abs(a - s.rate) ? b : a))} options={rates(s)} onChange={rate => set({ rate })} /></>}
  </>)
}

function ThemePicker({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  return (<>
    <h2>Theme</h2>
    <Choice label="Background" value={s.look ?? 'dark'} options={LOOKS} onChange={look => set({ look })} />
    <div className="swatches" role="radiogroup" aria-label="Colour">
      {ACCENTS.map(([a, name]) => <button key={a} role="radio" aria-checked={(s.accent ?? 'green') === a} onClick={() => set({ accent: a })}><i data-accent={a}>{(s.accent ?? 'green') === a && <Check />}</i>{name}</button>)}
    </div>
  </>)
}

export function SettingsScreen({ s, today, say, onClose }: { s: Settings; today: string; say: (t: string) => void; onClose: () => void }) {
  const set = (p: Partial<Settings>) => { void db.settings.update('main', p) }
  const auto = targetFor(s.burn, signedRate(s))
  const progress = useLiveQuery(async () => estimateBurn(await db.weights.toArray(), await dailyKcal(), s.burn, s.since, today), [s.burn, s.since, today])
  const due = addDays(s.checked, 7)
  return (<Screen title="Settings" onClose={onClose}>
    <section className="group"><GoalFields s={s} set={set} /></section>

    <section className="group">
      <h2>Daily calories</h2>
      <Choice label="Calorie target" value={s.mode} options={[['auto', 'Adjust for me'], ['fixed', 'Set my own']]} onChange={mode => set(mode === 'fixed' ? { mode, fixedKcal: auto.kcal } : { mode })} />
      {s.mode === 'fixed' ? <NumField label="Calories per day" value={s.fixedKcal} unit="kcal" min={800} max={8000} onSave={v => set({ fixedKcal: Math.round(v) })} /> : <>
        <p className="big small"><b>{fmt(auto.kcal)}</b> kcal a day</p>
        {auto.floored && <p className="warn">Your goal works out lower than {fmt(FLOOR)} kcal, so the app stops there. A slower goal would fit better.</p>}
        <NumField label="Calories you burn a day" value={s.burn} unit="kcal" min={1000} max={7000} onSave={v => set({ burn: Math.round(v), since: today, checked: today })} hint="Updated weekly from your food and weight. Only change it to start over." />
        {progress && <p className="hint">{progress.ready ? (dayNum(today) >= dayNum(due) ? 'Checking now.' : `Next check ${label(due)}.`) : `To adjust, the app needs ${progress.need}.`}</p>}
      </>}
      <NumField label="Protein goal per day" value={s.protein} unit="g" min={20} max={500} onSave={v => set({ protein: Math.round(v) })} />
    </section>

    <section className="group"><ThemePicker s={s} set={set} /></section>

    <section className="group">
      <h2>Weight units</h2>
      <Choice label="Weight units" value={s.units} options={[['kg', 'kg'], ['lb', 'lb']]} onChange={units => set({ units, rate: s.goal === 'maintain' ? s.rate : snap(s.rate, s.goal, units) })} />
    </section>

    <section className="group">
      <h2>Import</h2>
      <p className="hint">A MacroFactor export or a backup from this app. You choose which parts to bring in.</p>
      <ImportButton say={say} units={s.units} />
      <h2 className="gap">Back up and export</h2>
      <p className="hint">Everything is stored only on this phone. Deleting the app icon can delete it, so save a backup now and then.</p>
      <div className="stack">
        <button onClick={async () => saveFile(`macro-backup-${today}.json`, await backupJson(), 'application/json')}><Download />Save a backup</button>
        <button onClick={async () => saveFile(`food-log-${today}.csv`, await foodCsv(), 'text/csv')}>Export food log for Excel</button>
        <button onClick={async () => saveFile(`daily-totals-${today}.csv`, await dailyCsv(), 'text/csv')}>Export daily totals and weight</button>
      </div>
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
        <GoalFields s={d} set={set} />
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
