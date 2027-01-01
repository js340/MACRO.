import { useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, Ellipsis, Plus } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, HOURS, type Entry, type Settings } from '../lib/db'
import { targetsOf } from '../lib/check'
import { addDays, friendly } from '../lib/dates'
import { hourLabel, hourOf, hoursFor } from '../lib/hours'
import { fmt, grams, total } from '../lib/nutrition'
import { GearButton, Screen } from './bits'
import { AddFood } from './AddFood'
import { Portion } from './Portion'
import { QuickAdd } from './QuickAdd'
import { MacroSummary } from './Summary'

/** How far ahead food can be planned. */
export const AHEAD = 60

export const amountText = (e: Pick<Entry, 'amount' | 'portion' | 'quick'>) =>
  e.quick ? 'Quick add' : e.portion === 'g' || e.portion === 'ml' ? `${fmt(e.amount, 1)} ${e.portion}` : `${fmt(e.amount, 2)} × ${e.portion}`

const dayName = (d: string) => (friendly(d) === 'Today' ? 'today' : friendly(d))

export function FoodPage({ day, today, setDay, settings, say, onSettings }: { onSettings: () => void; day: string; today: string; setDay: (d: string) => void; settings: Settings; say: (t: string) => void }) {
  const entries = useLiveQuery(() => db.entries.where('date').equals(day).sortBy('at'), [day])
  const [adding, setAdding] = useState<number | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const [meal, setMeal] = useState<{ hour: number | null; list: Entry[]; whole: boolean } | null>(null)
  const list = entries ?? []
  const history = list.length > 0 && list.every(e => e.imported)
  const [start, end] = HOURS(settings)
  const hours = hoursFor(list, start, end)
  const untimed = list.filter(e => hourOf(e) === null)
  const own = list.filter(e => !e.imported)
  const last = addDays(today, AHEAD)

  const row = (e: Entry) => (
    <li key={e.id}><button onClick={() => setEditing(e)}>
      <span className="what"><b>{e.name}</b><small>{e.imported ? (e.partial ? 'Imported, partly logged day' : 'Imported day total') : amountText(e)}{e.brand && `, ${e.brand}`}</small><small className="pcf">P {grams(e.n.protein)} · C {grams(e.n.carbs)} · F {grams(e.n.fat)}</small></span>
      <span className="kcal">{fmt(e.n.kcal)}<small> kcal</small></span>
    </button></li>
  )
  const slot = (h: number | null, items: Entry[]) => {
    const t = total(items.map(e => e.n)).sum
    const name = h === null ? 'No time' : hourLabel(h)
    return (
      <section className={'hour' + (items.length ? '' : ' none')} key={h ?? 'none'} aria-label={name}>
        <div className="hourhead">
          <h2>{name}</h2>
          {items.length > 0 && <small>{fmt(t.kcal)} kcal · {fmt(t.protein)} g protein</small>}
          {items.length > 0 && <button className="icon small" aria-label={`Copy or remove ${name} foods`} onClick={() => setMeal({ hour: h, list: items, whole: false })}><Ellipsis /></button>}
          {h !== null && <button className="icon add" aria-label={`Add food at ${name}`} onClick={() => setAdding(h)}><Plus /></button>}
        </div>
        {items.length > 0 && <ul className="rows">{items.map(row)}</ul>}
      </section>
    )
  }

  return (
    <>
      <header className="top">
        <nav className="days" aria-label="Day">
          <button className="icon" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></button>
          <label className="day"><h1>{friendly(day)}</h1><input type="date" aria-label="Pick a day" max={last} value={day} onChange={e => e.target.value && e.target.value <= last && setDay(e.target.value)} /></label>
          <button className="icon" aria-label="Next day" disabled={day >= last} onClick={() => setDay(addDays(day, 1))}><ChevronRight /></button>
        </nav>
        {day !== today && <button className="pill" aria-label="Go to today" onClick={() => setDay(today)}>Today</button>}
        <GearButton onClick={onSettings} />
      </header>

      {settings.note && day === today && (
        <div className="notice"><p>{settings.note}</p><button className="plain" onClick={() => db.settings.update('main', { note: '' })}>OK</button></div>
      )}

      {/* A day tracked elsewhere says nothing about today's targets, so just show what was eaten. */}
      <MacroSummary totals={total(list.map(e => e.n))} targets={history ? null : targetsOf(settings)} />

      <div className="timeline">
        {untimed.length > 0 && slot(null, untimed)}
        {hours.map(h => slot(h, list.filter(e => hourOf(e) === h)))}
      </div>
      {own.length > 0 && <button className="wide quiet" onClick={() => setMeal({ hour: null, list: own, whole: true })}><Copy />Copy this day</button>}

      {adding !== null && <AddFood day={day} hour={adding} onClose={() => setAdding(null)} onAdded={t => { setAdding(null); say(t) }} />}
      {editing && <EditEntry entry={editing} settings={settings} onClose={() => setEditing(null)} say={say} />}
      {meal && <MealMenu day={day} today={today} settings={settings} {...meal} onClose={() => setMeal(null)} say={say} />}
    </>
  )
}

export function HourPick({ value, onChange, settings }: { value: number; onChange: (h: number) => void; settings: Settings }) {
  const [start, end] = HOURS(settings)
  const hours = hoursFor([{ hour: value, at: 0 }], start, end)
  return (
    <div className="field"><label htmlFor="hour-pick">Time</label>
      <select id="hour-pick" value={value} onChange={e => onChange(Number(e.target.value))}>{hours.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></div>
  )
}

/** Copy one hour's foods, or the whole day, to another day and time. Or remove them. */
function MealMenu({ day, today, hour, list, whole, settings, onClose, say }: { day: string; today: string; hour: number | null; list: Entry[]; whole: boolean; settings: Settings; onClose: () => void; say: (t: string) => void }) {
  const [to, setTo] = useState(day === today ? addDays(day, 1) : today)
  const [h, setH] = useState(hour ?? HOURS(settings)[0])
  const own = list.filter(e => !e.imported)
  const many = (n: number) => `${n} item${n === 1 ? '' : 's'}`
  const title = whole ? `All of ${dayName(day)}` : `${hour === null ? 'No time' : hourLabel(hour)}, ${dayName(day)}`
  const copy = async () => {
    const now = Date.now()
    // Whole days keep their hours. Foods with no time go at the first hour.
    await db.entries.bulkAdd(own.map(({ id: _, ...e }, i) => ({ ...e, date: to, at: now + i, hour: whole ? hourOf(e) ?? h : h })))
    onClose(); say(`${many(own.length)} copied to ${dayName(to)}`)
  }
  const remove = async () => {
    if (!confirm(`Remove ${many(list.length)}?`)) return
    await db.entries.bulkDelete(list.map(e => e.id!))
    onClose(); say('Removed')
  }
  return (
    <Screen title={title} onClose={onClose} closeLabel="Cancel">
      <ul className="rows compact">{list.map(e => <li key={e.id}><span className="what"><b>{e.name}</b><small>{e.imported ? 'Imported day total' : amountText(e)}</small></span><span className="kcal">{fmt(e.n.kcal)}<small> kcal</small></span></li>)}</ul>
      {own.length > 0 && <>
        <h2>Copy to</h2>
        <div className="grid">
          <div className={'field' + (whole ? ' full' : '')}><label htmlFor="copy-day">Day</label><input id="copy-day" type="date" max={addDays(today, AHEAD)} value={to} onChange={e => e.target.value && setTo(e.target.value)} /></div>
          {!whole && <HourPick value={h} onChange={setH} settings={settings} />}
        </div>
        <button className="primary wide" onClick={copy}><Copy />Copy {many(own.length)}</button>
      </>}
      {!whole && <button className="wide danger" onClick={remove}>Remove {list.length === 1 ? 'it' : `all ${list.length}`}</button>}
    </Screen>
  )
}

function EditEntry({ entry, settings, onClose, say }: { entry: Entry; settings: Settings; onClose: () => void; say: (t: string) => void }) {
  // Rebuild the food from the entry itself, so old entries keep the numbers they were logged with.
  const saved = useLiveQuery(async () => (await db.foods.get(entry.foodId)) ?? null, [entry.foodId])
  const [hour, setHour] = useState(hourOf(entry))
  const remove = async () => { await db.entries.delete(entry.id!); onClose(); say(`${entry.name} removed`) }
  const when = hour !== null && !entry.imported ? <HourPick value={hour} onChange={setHour} settings={settings} /> : null
  const moved = hour === null ? {} : { hour }
  if (entry.quick) return <QuickAdd start={entry} onClose={onClose} onDelete={remove} extra={when}
    onSave={async q => { await db.entries.update(entry.id!, { ...q, ...moved }); onClose() }} />
  if (saved === undefined) return null
  const k = entry.grams ? 100 / entry.grams : 0
  const per100 = Object.fromEntries(Object.entries(entry.n).map(([key, v]) => [key, v === null ? null : v * k])) as unknown as Entry['n']
  const portions = saved?.portions ?? []
  const own = entry.portion === 'g' || entry.portion === 'ml' || portions.some(p => p.label === entry.portion) ? portions : [...portions, { label: entry.portion, grams: entry.grams / entry.amount }]
  const food = { id: entry.foodId, name: entry.name, brand: entry.brand, source: 'custom' as const, unit: saved?.unit ?? 'g' as const, servingOnly: saved?.servingOnly ?? entry.imported, per100, portions: own }
  return <Portion food={food} start={{ amount: entry.amount, portion: entry.portion }} action="Save" onClose={onClose} extra={when}
    onSubmit={async r => { await db.entries.update(entry.id!, { ...r, ...moved }); onClose() }}
    onDelete={remove} />
}
