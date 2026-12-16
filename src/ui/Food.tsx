import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Entry, type Settings } from '../lib/db'
import { addDays, friendly, label } from '../lib/dates'
import { fmt, grams, NAMES, total } from '../lib/nutrition'
import { Bar, GearButton } from './bits'
import { AddFood } from './AddFood'
import { Portion } from './Portion'

export const amountText = (e: Pick<Entry, 'amount' | 'portion'>) =>
  e.portion === 'g' || e.portion === 'ml' ? `${fmt(e.amount, 1)} ${e.portion}` : `${fmt(e.amount, 2)} × ${e.portion}`

export function FoodPage({ day, today, setDay, settings, target, say, onSettings }: { onSettings: () => void; day: string; today: string; setDay: (d: string) => void; settings: Settings; target: number; say: (t: string) => void }) {
  const entries = useLiveQuery(() => db.entries.where('date').equals(day).sortBy('at'), [day])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Entry | null>(null)
  const { sum, missing } = total((entries ?? []).map(e => e.n))
  const left = target - sum.kcal, protein = settings.protein - sum.protein
  const history = !!entries?.length && entries.every(e => e.imported)
  const gaps = missing.filter(k => k !== 'kcal')

  return (
    <>
      <header className="top">
        <nav className="days" aria-label="Day">
          <button className="icon" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></button>
          <label className="day"><h1>{friendly(day)}</h1><input type="date" aria-label="Pick a day" max={today} value={day} onChange={e => e.target.value && e.target.value <= today && setDay(e.target.value)} /></label>
          <button className="icon" aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}><ChevronRight /></button>
        </nav>
        {day !== today && <button className="pill" aria-label="Go to today" onClick={() => setDay(today)}>Today</button>}
        <GearButton onClick={onSettings} />
      </header>

      {settings.note && day === today && (
        <div className="notice"><p>{settings.note}</p><button className="plain" onClick={() => db.settings.update('main', { note: '' })}>OK</button></div>
      )}

      <section className="summary" aria-label="Totals">
        {history ? <>
          {/* Today's target says nothing about a day tracked elsewhere, so just show what was eaten. */}
          <p className="big"><b>{fmt(sum.kcal)}</b> kcal eaten</p>
          <div className="line"><span><b>{fmt(sum.protein)} g</b> protein</span></div>
        </> : <>
          <p className="big"><b>{fmt(Math.abs(Math.round(left)))}</b> kcal {left < -0.5 ? 'over' : 'left'}</p>
          <Bar value={sum.kcal} max={target} label={`${fmt(sum.kcal)} of ${fmt(target)} calories`} />
          <p className="sub">{fmt(sum.kcal)} eaten of {fmt(target)}</p>
          <div className="line"><span><b>{fmt(sum.protein)} g</b> protein of {fmt(settings.protein)} g</span><span>{protein > 0.5 ? `${fmt(protein)} g to go` : 'Goal reached'}</span></div>
          <Bar value={Math.min(sum.protein, settings.protein)} max={settings.protein} label={`${fmt(sum.protein)} of ${fmt(settings.protein)} grams of protein`} />
        </>}
        <dl className="macros">
          {(['carbs', 'sugar', 'fat', 'fiber'] as const).map(k => <div key={k}><dt>{NAMES[k]}</dt><dd>{fmt(sum[k])} g</dd></div>)}
        </dl>
        {gaps.length > 0 && <p className="hint">Some foods don’t list {gaps.map(k => NAMES[k].toLowerCase()).join(' or ')}, so the real total may be higher.</p>}
      </section>

      <section aria-label="Foods logged">
        {entries?.length === 0 && <p className="empty">Nothing logged {day === today ? 'yet today' : `on ${label(day, { day: 'numeric', month: 'long' })}`}.</p>}
        <ul className="rows">
          {entries?.map(e => (
            <li key={e.id}><button onClick={() => setEditing(e)}>
              <span className="what"><b>{e.name}</b><small>{e.imported ? (e.partial ? 'Imported, partly logged day' : 'Imported') : amountText(e)}{e.brand && `, ${e.brand}`}</small><small>P {grams(e.n.protein)} · C {grams(e.n.carbs)} · F {grams(e.n.fat)}</small></span>
              <span className="kcal">{fmt(e.n.kcal)}<small> kcal</small></span>
            </button></li>
          ))}
        </ul>
      </section>
      <div className="dock"><button className="primary" onClick={() => setAdding(true)}><Plus />Add food</button></div>

      {adding && <AddFood day={day} onClose={() => setAdding(false)} onAdded={t => { setAdding(false); say(t) }} />}
      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} say={say} />}
    </>
  )
}

function EditEntry({ entry, onClose, say }: { entry: Entry; onClose: () => void; say: (t: string) => void }) {
  // Rebuild the food from the entry itself, so old entries keep the numbers they were logged with.
  const saved = useLiveQuery(async () => (await db.foods.get(entry.foodId)) ?? null, [entry.foodId])
  if (saved === undefined) return null
  const k = entry.grams ? 100 / entry.grams : 0
  const per100 = Object.fromEntries(Object.entries(entry.n).map(([key, v]) => [key, v === null ? null : v * k])) as unknown as Entry['n']
  const portions = saved?.portions ?? []
  const own = entry.portion === 'g' || entry.portion === 'ml' || portions.some(p => p.label === entry.portion) ? portions : [...portions, { label: entry.portion, grams: entry.grams / entry.amount }]
  const food = { id: entry.foodId, name: entry.name, brand: entry.brand, source: 'custom' as const, unit: saved?.unit ?? 'g' as const, servingOnly: saved?.servingOnly ?? entry.imported, per100, portions: own }
  return <Portion food={food} start={{ amount: entry.amount, portion: entry.portion }} action="Save" onClose={onClose}
    onSubmit={async r => { await db.entries.update(entry.id!, r); onClose() }}
    onDelete={async () => { await db.entries.delete(entry.id!); onClose(); say(`${entry.name} removed`) }} />
}
