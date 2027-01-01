import { useRef, useState } from 'react'
import { CalendarDays, ChefHat, ChevronLeft, ChevronRight, Copy, Flame, Plus, Utensils, Zap } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, HOURS, type Entry, type Settings } from '../lib/db'
import { targetsOf } from '../lib/check'
import { addDays, friendly, label } from '../lib/dates'
import { hourLabel, hourOf, hoursFor } from '../lib/hours'
import { fmt, NAMES, total } from '../lib/nutrition'
import { Bar, GearButton, Screen } from './bits'
import { AddFood } from './AddFood'
import { Portion } from './Portion'
import { QuickAdd } from './QuickAdd'
import { MACROS } from './Summary'

/** How far ahead food can be planned. */
export const AHEAD = 60

export const amountText = (e: Pick<Entry, 'amount' | 'portion' | 'quick'>) =>
  e.quick ? 'Quick add' : e.portion === 'g' || e.portion === 'ml' ? `${fmt(e.amount, 1)} ${e.portion}` : `${fmt(e.amount, 2)} × ${e.portion}`

const dayName = (d: string) => (friendly(d) === 'Today' ? 'today' : friendly(d))

/** Monday to Sunday around a day. */
const weekOf = (day: string) => { const back = (new Date(day + 'T12:00').getDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => addDays(day, i - back)) }
const g0 = (v: number | null) => (v === null ? '–' : fmt(Math.round(v)))
const iconFor = (e: Entry) => (e.quick ? Zap : e.foodId.startsWith('recipe:') ? ChefHat : e.imported ? CalendarDays : Utensils)

function Week({ day, today, settings, setDay }: { day: string; today: string; settings: Settings; setDay: (d: string) => void }) {
  const days = weekOf(day), last = addDays(today, AHEAD)
  const eaten = useLiveQuery(async () => {
    const m = new Map<string, number>()
    await db.entries.where('date').between(days[0], days[6], true, true).each(e => m.set(e.date, (m.get(e.date) ?? 0) + e.n.kcal))
    return m
  }, [days[0]])
  const target = targetsOf(settings).kcal
  const canNext = addDays(days[6], 1) <= last
  const prev = () => setDay(addDays(day, -7))
  const next = () => canNext && setDay(addDays(day, 7) > last ? last : addDays(day, 7))

  // Slide the new week in from the side it came from.
  const [seen, setSeen] = useState({ start: days[0], slide: '' })
  if (seen.start !== days[0]) setSeen({ start: days[0], slide: days[0] > seen.start ? ' in-next' : ' in-prev' })

  // Swipe sideways to change week. A tap still picks a day; an up or down drag still scrolls the page.
  const press = useRef<{ x: number; y: number; on: boolean } | null>(null)
  const swiped = useRef(false)
  const [drag, setDrag] = useState<number | null>(null)
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current
    if (!p) return
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    if (!p.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) press.current = null
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return
      p.on = swiped.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    setDrag(dx < 0 && !canNext ? dx / 4 : dx)
  }
  const up = (e: React.PointerEvent) => {
    const p = press.current
    press.current = null
    setDrag(null)
    if (!p?.on) return
    const dx = e.clientX - p.x
    if (dx < -50) next()
    else if (dx > 50) prev()
  }

  return (
    <nav className="week" aria-label="Week">
      <button className="icon arrow" aria-label="Previous week" onClick={prev}><ChevronLeft /></button>
      <div className="daysclip">
        <div key={days[0]} className={'days' + seen.slide} style={drag === null ? undefined : { transform: `translateX(${drag}px)`, transition: 'none' }}
          onPointerDown={e => { press.current = { x: e.clientX, y: e.clientY, on: false }; swiped.current = false }}
          onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; setDrag(null) }}
          onClickCapture={e => { if (swiped.current) { e.stopPropagation(); e.preventDefault(); swiped.current = false } }}>
          {days.map(d => {
            const pct = Math.min(100, ((eaten?.get(d) ?? 0) / target) * 100)
            return (
              <button key={d} className={'dayring' + (d === today ? ' now' : '')} aria-pressed={d === day} disabled={d > last} onClick={() => setDay(d)}
                aria-label={`${d === today ? 'Today, ' : ''}${label(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmt(eaten?.get(d) ?? 0)} kcal`}>
                <svg viewBox="0 0 40 60" aria-hidden="true"><rect className="track" x="1.5" y="1.5" width="37" height="57" rx="18.5" />{pct > 0 && <rect className="fill" x="1.5" y="1.5" width="37" height="57" rx="18.5" pathLength="100" strokeDasharray={`${pct} 100`} />}</svg>
                <b>{Number(d.slice(8))}</b><small>{label(d, { weekday: 'short' }).slice(0, 2)}</small>
              </button>
            )
          })}
        </div>
      </div>
      <button className="icon arrow" aria-label="Next week" disabled={!canNext} onClick={next}><ChevronRight /></button>
    </nav>
  )
}

/** Calories, protein, carbs and fat in one row, each with its own coloured bar. */
function Totals({ entries, settings, targets }: { entries: Entry[]; settings: Settings; targets: boolean }) {
  const { sum, missing } = total(entries.map(e => e.n))
  const t = targetsOf(settings)
  const gaps = missing.filter(k => k !== 'kcal')
  return (<>
    <div className="macrorow" aria-label="Totals">
      {MACROS.map(([k, name, , tone]) => (
        <div key={k} className={'mr ' + tone}>
          <span className="mt">{k === 'kcal' ? <Flame aria-label={name} /> : <i aria-label={name}>{name[0]}</i>}<b>{Math.round(sum[k])}</b>{targets && <small> / {Math.round(t[k])}</small>}</span>
          {targets && <Bar value={sum[k]} max={t[k]} tone={tone} over={k === 'protein' ? false : undefined} label={`${fmt(sum[k])} of ${fmt(t[k])} ${name.toLowerCase()}`} />}
        </div>
      ))}
    </div>
    {gaps.length > 0 && <p className="hint">Some foods don’t list {gaps.map(k => NAMES[k].toLowerCase()).join(' or ')}, so the real total may be higher.</p>}
  </>)
}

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
  const nowHour = day === today ? new Date().getHours() : -1

  const card = (e: Entry) => {
    const Icon = iconFor(e)
    return (
      <li key={e.id}><button className="fcard" onClick={() => setEditing(e)}>
        <span className="ficon"><Icon /></span>
        <span className="what"><b>{e.name}{e.brand && <span className="by"> by {e.brand}</span>}</b>
          <small><i className="tp">{g0(e.n.protein)}P</i> <i className="tc">{g0(e.n.carbs)}C</i> <i className="tf">{g0(e.n.fat)}F</i> · {e.imported ? (e.partial ? 'imported, partly logged' : 'imported day total') : amountText(e)}</small></span>
        <span className="fk">{fmt(e.n.kcal)}<Flame aria-label="kcal" /></span>
      </button></li>
    )
  }
  const slot = (h: number | null, items: Entry[]) => {
    const t = total(items.map(e => e.n)).sum
    const name = h === null ? 'No time' : hourLabel(h)
    const pill = <>{name}{h === nowHour && <i className="nowdot" aria-label="now" />}</>
    return (
      <section className={'tslot' + (items.length ? '' : ' none')} key={h ?? 'none'} aria-label={name}>
        <div className="thead">
          {items.length ? <button className="tpill" aria-label={`Copy or remove ${name} foods`} onClick={() => setMeal({ hour: h, list: items, whole: false })}>{pill}</button> : <span className="tpill">{pill}</span>}
          {h !== null && <button className="tplus" aria-label={`Add food at ${name}`} onClick={() => setAdding(h)}><Plus /></button>}
          {items.length > 0 && <span className="badges">
            <span>{fmt(t.kcal)}<i className="bk"><Flame /></i></span><span>{Math.round(t.protein)}<i className="bp">P</i></span><span>{Math.round(t.carbs)}<i className="bc">C</i></span><span>{Math.round(t.fat)}<i className="bf">F</i></span>
          </span>}
        </div>
        {items.length > 0 && <ul className="fcards">{items.map(card)}</ul>}
      </section>
    )
  }

  return (
    <>
      <header className="logtop">
        <h1 className="bigdate">{label(day, { weekday: 'short', day: 'numeric', month: 'short' })}</h1>
        {day !== today && <button className="pill" aria-label="Go to today" onClick={() => setDay(today)}>Today</button>}
        <label className="icon roundbtn" aria-label="Pick a day"><CalendarDays /><input type="date" max={last} value={day} onChange={e => e.target.value && e.target.value <= last && setDay(e.target.value)} /></label>
        <GearButton onClick={onSettings} />
      </header>
      <Week day={day} today={today} settings={settings} setDay={setDay} />

      {settings.note && day === today && (
        <div className="notice"><p>{settings.note}</p><button className="plain" onClick={() => db.settings.update('main', { note: '' })}>OK</button></div>
      )}

      {/* A day tracked elsewhere says nothing about today's targets, so just show what was eaten. */}
      <Totals entries={list} settings={settings} targets={!history} />

      <div className="tl">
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
