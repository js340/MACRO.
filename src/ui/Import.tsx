import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileUp } from 'lucide-react'
import { applyImport, clashes, readFile, type Incoming, type Keep, type Part } from '../lib/importer'
import { signedRate, toUnit, type Settings } from '../lib/db'
import { targetFor } from '../lib/energy'
import { label } from '../lib/dates'
import { fmt } from '../lib/nutrition'
import { Choice, Screen } from './bits'

export function ImportButton({ say, units }: { say: (t: string) => void; units: 'kg' | 'lb' }) {
  const [data, setData] = useState<Incoming | null>(null)
  const [state, setState] = useState<'idle' | 'reading' | 'bad'>('idle')
  const pick = async (f?: File) => {
    if (!f) return
    setState('reading')
    try { setData(await readFile(f)); setState('idle') } catch { setState('bad') }
  }
  return (<>
    <label className="btn wide"><FileUp />{state === 'reading' ? 'Reading the file…' : 'Choose a file'}
      <input type="file" accept=".xlsx,.json,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label>
    {state === 'bad' && <p className="error" role="alert">That isn’t a MacroFactor export (.xlsx) or a backup from this app (.json). Nothing was changed.</p>}
    {data && <Review data={data} units={units} onClose={() => setData(null)} onDone={t => { setData(null); say(t) }} />}
  </>)
}

const span = (dates: string[]) => {
  const s = [...dates].sort(), o = { day: 'numeric', month: 'short', year: 'numeric' } as const
  return s.length ? `${label(s[0], o)} to ${label(s[s.length - 1], o)}` : ''
}
const many = (n: number, one: string, more = one + 's') => `${fmt(n)} ${n === 1 ? one : more}`

function Review({ data, units, onClose, onDone }: { data: Incoming; units: 'kg' | 'lb'; onClose: () => void; onDone: (t: string) => void }) {
  const mf = data.from === 'MacroFactor', s = data.settings as Settings | null
  const [parts, setParts] = useState<Record<Part, boolean>>({ weights: data.weights.length > 0, entries: data.entries.length > 0, foods: data.foods.length > 0, settings: !!s })
  const [keep, setKeep] = useState<Keep>(mf ? 'mine' : 'file')
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const clash = useLiveQuery(() => clashes(data), [data])
  const goal = s && (s.goal === 'maintain' ? 'Maintain weight' : `${s.goal === 'lose' ? 'Lose' : 'Gain'} ${fmt(toUnit(s.rate, s.units ?? units), 2)} ${s.units ?? units} a week`)
  const target = s && (s.mode === 'fixed' ? s.fixedKcal : s.burn ? targetFor(s.burn, signedRate(s)).kcal : null)
  const partial = data.entries.filter(e => e.partial).length
  const rows: [Part, string, string, boolean][] = [
    ['weights', 'Weight', `${many(data.weights.length, 'weigh-in')}, ${span(data.weights.map(w => w.date))}`, data.weights.length > 0],
    ['entries', mf ? 'Daily calories and macros' : 'Food log', mf
      ? `${many(data.entries.length, 'day')}, ${span(data.entries.map(e => e.date))}. One total per day, because this file doesn’t list each food.${partial ? ` ${many(partial, 'partly logged day')} won’t affect your calorie target.` : ''}`
      : `${many(data.entries.length, 'item')}, ${span(data.entries.map(e => e.date))}`, data.entries.length > 0],
    ['foods', mf ? 'Recipes and custom foods' : 'Saved foods', mf ? data.foods.map(f => f.name).join(', ') : many(data.foods.length, 'food'), data.foods.length > 0],
    ['settings', mf ? 'Goal and calorie target' : 'Settings', s ? `${goal}${target ? `, ${fmt(target)} kcal a day` : ''}${s.protein ? `, ${fmt(s.protein)} g protein` : ''}. Replaces what’s set now.` : '', !!s],
  ]
  const conflicts = [parts.entries && clash?.food ? many(clash.food, 'day') + ' of food' : '', parts.weights && clash?.weight ? many(clash.weight, 'weight') : ''].filter(Boolean)
  const go = async () => {
    setState('busy')
    try { await applyImport(data, parts, keep); onDone('Import finished') } catch { setState('failed') }
  }
  return (
    <Screen title={mf ? 'Import from MacroFactor' : 'Import backup'} onClose={onClose} closeLabel="Cancel">
      <p>Choose what to bring in.</p>
      <ul className="checks">
        {rows.filter(r => r[3]).map(([k, name, detail]) => (
          <li key={k}><label><input type="checkbox" checked={parts[k]} onChange={e => setParts({ ...parts, [k]: e.target.checked })} /><span><b>{name}</b><small>{detail}</small></span></label></li>
        ))}
      </ul>
      {conflicts.length > 0 && <>
        <h2>Already in the app: {conflicts.join(' and ')}</h2>
        <Choice label="For days in both" value={keep} onChange={setKeep} options={[['mine', 'Keep the app’s'], ['file', 'Use the file’s']]} />
      </>}
      {state === 'failed' && <p className="error" role="alert">The import didn’t work and nothing was changed. Try again.</p>}
      <button className="primary wide gap" disabled={state === 'busy' || !Object.values(parts).some(Boolean)} onClick={go}>{state === 'busy' ? 'Importing…' : 'Import'}</button>
      <p className="hint">Everything else in the app stays as it is.</p>
    </Screen>
  )
}
