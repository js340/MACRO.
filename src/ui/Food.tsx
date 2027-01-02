import { useEffect, useRef, useState } from 'react'
import { CalendarCheck, CalendarDays, CheckCheck, ChefHat, ChevronLeft, ChevronRight, Circle, CircleCheck, Copy, Flame, MoveRight, Plus, Trash2, Utensils, UtensilsCrossed, Zap } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, HOURS, type Entry, type Settings } from '../lib/db'
import { targetsOf } from '../lib/check'
import { addDays, friendly, label } from '../lib/dates'
import { hourLabel, hourOf, hoursFor } from '../lib/hours'
import { fmt, KEYS, NAMES, total, type Nutrients } from '../lib/nutrition'
import { Bar, Choice, GearButton, holdKeyboard, Screen } from './bits'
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
              <button key={d} className={'dayring' + (d === today ? ' now' : '') + (eaten?.has(d) ? ' has' : '')} aria-pressed={d === day} disabled={d > last} onClick={() => setDay(d)}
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
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [send, setSend] = useState<'copy' | 'move' | null>(null)
  const list = (entries ?? []).filter(e => !e.fast)
  const fast = entries?.find(e => e.fast)
  const history = list.length > 0 && list.every(e => e.imported)
  const [start, end] = HOURS(settings)
  const hours = hoursFor(list, start, end)
  const untimed = list.filter(e => hourOf(e) === null)
  const own = list.filter(e => !e.imported)
  // Food logged on a fasting day means it wasn't one.
  useEffect(() => { if (fast && list.length) db.entries.delete(fast.id!) }, [fast, list.length])
  const markFast = () => db.entries.add({ date: day, at: Date.now(), foodId: 'fast', name: 'Fasting', brand: '', amount: 1, portion: 'day', grams: 0, n: Object.fromEntries(KEYS.map(k => [k, 0])) as unknown as Nutrients, fast: true })
  const last = addDays(today, AHEAD)
  const nowHour = day === today ? new Date().getHours() : -1

  // Picking foods: tap a food's icon, or press and hold the food. Then taps add or remove foods.
  useEffect(() => setPicked(new Set()), [day])
  const chosen = own.filter(e => picked.has(e.id!))
  const picking = chosen.length > 0
  const toggle = (items: Entry[], on = !items.every(e => picked.has(e.id!))) => {
    const next = new Set(picked)
    for (const e of items) on ? next.add(e.id!) : next.delete(e.id!)
    setPicked(next)
  }
  const hold = useRef({ timer: 0, x: 0, y: 0, held: false })
  const press = (e: Entry) => ({
    onPointerDown: (ev: React.PointerEvent) => {
      const h = hold.current
      Object.assign(h, { x: ev.clientX, y: ev.clientY, held: false })
      clearTimeout(h.timer)
      h.timer = window.setTimeout(() => { h.held = true; toggle([e], true) }, 450)
    },
    onPointerMove: (ev: React.PointerEvent) => { if (Math.hypot(ev.clientX - hold.current.x, ev.clientY - hold.current.y) > 8) clearTimeout(hold.current.timer) },
    onPointerUp: () => clearTimeout(hold.current.timer), onPointerCancel: () => clearTimeout(hold.current.timer),
    onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
    onClick: () => { if (hold.current.held) hold.current.held = false; else if (picking) toggle([e]); else setEditing(e) },
  })
  const copyHere = async (to: string) => {
    await sendFoods(chosen, to, null, false)
    say(`${many(chosen.length)} copied to ${dayName(to)}`); setPicked(new Set())
  }
  const remove = async () => {
    if (!confirm(`Delete ${many(chosen.length)}?`)) return
    await db.entries.bulkDelete(chosen.map(e => e.id!))
    say(`${many(chosen.length)} deleted`); setPicked(new Set())
  }

  const card = (e: Entry) => {
    const Icon = iconFor(e)
    return (
      <li key={e.id}><div className={'fcard' + (picked.has(e.id!) ? ' on' : '')}>
        {e.imported ? <span className="fsel"><Icon /></span>
          : <button className="fsel" aria-label={`Select ${e.name}`} aria-pressed={picked.has(e.id!)} onClick={() => toggle([e])}>{picked.has(e.id!) ? <CircleCheck /> : picking ? <Circle /> : <Icon />}</button>}
        <button className="fmain" {...(e.imported ? { onClick: () => setEditing(e) } : press(e))}>
        <span className="what"><b>{e.name}{e.brand && <span className="by"> by {e.brand}</span>}</b>
          <small><i className="tp">{g0(e.n.protein)}P</i> <i className="tc">{g0(e.n.carbs)}C</i> <i className="tf">{g0(e.n.fat)}F</i> · {e.imported ? (e.partial ? 'imported, partly logged' : 'imported day total') : amountText(e)}</small></span>
        <span className="fk">{fmt(e.n.kcal)}<Flame aria-label="kcal" /></span>
      </button></div></li>
    )
  }
  const slot = (h: number | null, items: Entry[]) => {
    const t = total(items.map(e => e.n)).sum
    const name = h === null ? 'No time' : hourLabel(h)
    const pill = <>{name}{h === nowHour && <i className="nowdot" aria-label="now" />}</>
    return (
      <section className={'tslot' + (items.length ? '' : ' none')} key={h ?? 'none'} aria-label={name}>
        <div className="thead">
          {items.some(e => !e.imported) ? <button className="tpill" aria-label={`Select ${name} foods`} onClick={() => toggle(items.filter(e => !e.imported))}>{pill}</button> : <span className="tpill">{pill}</span>}
          {h !== null && <button className="tplus" aria-label={`Add food at ${name}`} onClick={() => { holdKeyboard(); setAdding(h) }}><Plus /></button>}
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
      {fast && <div className="fastday"><UtensilsCrossed /><b>Fasting day</b><button className="plain" onClick={() => db.entries.delete(fast.id!)}>Undo</button></div>}

      <div className="tl">
        {untimed.length > 0 && slot(null, untimed)}
        {hours.map(h => slot(h, list.filter(e => hourOf(e) === h)))}
      </div>
      {own.length > 0 && !picking && <button className="wide quiet" onClick={() => toggle(own, true)}><CheckCheck />Select all</button>}
      {!list.length && !fast && <button className="wide quiet small" onClick={markFast}><UtensilsCrossed />Mark as a fasting day</button>}
      {picking && <div className="selbar" role="region" aria-label="Selected foods">
        <div className="selhead"><b>{many(chosen.length)} selected</b><span className="dim">{fmt(total(chosen.map(e => e.n)).sum.kcal)} kcal</span><button className="plain" onClick={() => setPicked(new Set())}>Cancel</button></div>
        <div className="selacts">
          {day !== today && <button onClick={() => copyHere(today)}><CalendarCheck />Copy to today</button>}
          <button onClick={() => setSend('copy')}><Copy />Copy to…</button>
          <button onClick={() => setSend('move')}><MoveRight />Move to…</button>
          <button className="del" onClick={remove}><Trash2 />Delete</button>
        </div>
      </div>}

      {adding !== null && <AddFood day={day} hour={adding} onClose={() => setAdding(null)} onAdded={t => { setAdding(null); say(t) }} />}
      {editing && <EditEntry entry={editing} settings={settings} onClose={() => setEditing(null)} say={say} />}
      {send && picking && <SendTo move={send === 'move'} list={chosen} day={day} today={today} settings={settings} onClose={() => setSend(null)}
        done={t => { setSend(null); setPicked(new Set()); say(t) }} />}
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

const many = (n: number) => `${n} food${n === 1 ? '' : 's'}`

/** Copies or moves foods to a day: at the hours they were at, or all at one hour. */
async function sendFoods(list: Entry[], to: string, hour: number | null, move: boolean) {
  const at = (e: Entry) => hour ?? hourOf(e) ?? undefined
  if (move) await db.transaction('rw', db.entries, () => Promise.all(list.map(e => db.entries.update(e.id!, { date: to, hour: at(e) }))))
  else { const now = Date.now(); await db.entries.bulkAdd(list.map(({ id: _, ...e }, i) => ({ ...e, date: to, hour: at(e), at: now + i }))) }
}

function SendTo({ move, list, day, today, settings, onClose, done }: { move: boolean; list: Entry[]; day: string; today: string; settings: Settings; onClose: () => void; done: (t: string) => void }) {
  const [to, setTo] = useState(day === today ? addDays(today, 1) : today)
  const [same, setSame] = useState(true)
  const [h, setH] = useState(hourOf(list[0]) ?? HOURS(settings)[0])
  const verb = move ? 'Move' : 'Copy'
  const go = async () => {
    await sendFoods(list, to, same ? null : h, move)
    done(`${many(list.length)} ${move ? 'moved' : 'copied'} to ${dayName(to)}${same ? '' : ` at ${hourLabel(h)}`}`)
  }
  return (
    <Screen title={`${verb} ${many(list.length)}`} onClose={onClose} closeLabel="Cancel">
      <ul className="rows compact">{list.map(e => <li key={e.id}><span className="what"><b>{e.name}</b><small>{hourOf(e) === null ? '' : hourLabel(hourOf(e)!) + ' · '}{amountText(e)}</small></span><span className="kcal">{fmt(e.n.kcal)}<small> kcal</small></span></li>)}</ul>
      <div className="grid">
        <div className="field full"><label htmlFor="send-day">Day</label><input id="send-day" type="date" max={addDays(today, AHEAD)} value={to} onChange={e => e.target.value && e.target.value <= addDays(today, AHEAD) && setTo(e.target.value)} /></div>
      </div>
      <Choice label="Time" value={same ? 'same' : 'one'} onChange={v => setSame(v === 'same')} options={[['same', list.length === 1 ? 'Same time' : 'Same times'], ['one', 'Pick a time']]} />
      {!same && <div className="grid"><HourPick value={h} onChange={setH} settings={settings} /></div>}
      <button className="primary wide" disabled={move && same && to === day} onClick={go}>{move ? <MoveRight /> : <Copy />}{verb} to {dayName(to)}</button>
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
