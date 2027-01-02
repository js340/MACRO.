import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChefHat, ScanBarcode, Search, Zap } from 'lucide-react'
import { db } from '../lib/db'
import { lookup, searchBrands, type Hit } from '../lib/off'
import { drinkInMl, matches, searchBasics } from '../lib/basics'
import { fmt, type Food } from '../lib/nutrition'
import { Screen } from './bits'
import { Portion, type Picked } from './Portion'
import { FoodForm } from './FoodForm'
import { QuickAdd } from './QuickAdd'
import { RecipeBuilder } from './Recipe'
const ScanView = lazy(() => import('./ScanView'))

type Step = { at: 'list' } | { at: 'scan' } | { at: 'amount'; food: Food } | { at: 'form'; from?: Partial<Food>; barcode?: string }
  | { at: 'wait'; code: string } | { at: 'missing'; code: string; from?: Partial<Food> } | { at: 'error'; code: string }
  | { at: 'quick' } | { at: 'recipe'; from?: Food }

/** Find a food and log it at an hour. With onPick, the food and amount are handed back instead, for a recipe. */
export function AddFood({ day, hour, onClose, onAdded, onPick }: { day: string; hour?: number; onClose: () => void; onAdded?: (text: string) => void; onPick?: (food: Food, p: Picked) => void }) {
  const [step, setStep] = useState<Step>({ at: 'list' })
  const [query, setQuery] = useState('')
  // Ready to type straight away. The + tap held the keyboard open for this.
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => { search.current?.focus(); document.querySelectorAll('.kb-hold').forEach(i => i.remove()) }, [])
  const [basics, setBasics] = useState<Food[]>([])
  const [brands, setBrands] = useState<{ q: string; state: 'loading' | 'done' | 'failed'; hits: Hit[] } | null>(null)
  const asked = useRef(0)
  const saved = useLiveQuery(() => db.foods.toArray().then(l => l.sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0))), [])
  // Basic drinks saved on the phone before drinks were measured in ml.
  useEffect(() => { db.foods.toArray().then(l => { const fix = l.flatMap(f => drinkInMl(f) ?? []); if (fix.length) db.foods.bulkPut(fix) }) }, [])
  const q = query.trim()

  useEffect(() => {
    let live = true
    if (q.length < 2) { setBasics([]); return }
    const t = setTimeout(() => searchBasics(q).then(r => live && setBasics(r), () => live && setBasics([])), 120)
    return () => { live = false; clearTimeout(t) }
  }, [q])

  const back = () => { asked.current++; setStep({ at: 'list' }) }

  /** Foods already on the phone, including corrected ones, always win over the online database. */
  const byCode = async (code: string) => {
    const mine = ++asked.current
    const own = await db.foods.where('barcode').equals(code).first()
    if (mine !== asked.current) return
    if (own) return setStep({ at: 'amount', food: own })
    setStep({ at: 'wait', code })
    const r = await lookup(code)
    if (mine !== asked.current) return
    setStep(r.kind === 'found' ? { at: 'amount', food: r.food } : r.kind === 'missing' ? { at: 'missing', code, from: { name: r.name, brand: r.brand } } : { at: 'error', code })
  }

  const add = async (food: Food, p: Picked) => {
    await db.transaction('rw', db.foods, db.entries, async () => {
      await db.foods.put({ ...food, lastUsed: Date.now(), lastAmount: p.amount, lastPortion: p.portion })
      if (!onPick) await db.entries.add({ date: day, at: Date.now(), foodId: food.id, name: food.name, brand: food.brand, ...p, ...(hour === undefined ? {} : { hour }) })
    })
    if (onPick) onPick(food, p)
    else onAdded?.(`${food.name} added`)
  }
  const quick = async (q: { name: string; n: Food['per100'] }) => {
    await db.entries.add({ date: day, at: Date.now(), foodId: 'quick', name: q.name, brand: '', amount: 1, portion: 'serving', grams: 0, n: q.n, quick: true, ...(hour === undefined ? {} : { hour }) })
    onAdded?.(`${q.name} added`)
  }

  const online = async (text = q) => {
    const mine = { q: text, state: 'loading' as const, hits: [] }
    setBrands(mine)
    const done = await searchBrands(text).then(hits => ({ q: text, state: 'done' as const, hits }), () => ({ q: text, state: 'failed' as const, hits: [] }))
    setBrands(now => (now === mine ? done : now))
  }

  /** Search online once typing pauses. */
  useEffect(() => {
    if (q.length < 2 || brands?.q === q) return
    const t = setTimeout(() => void online(q), 600)
    return () => clearTimeout(t)
  }, [q])

  switch (step.at) {
    case 'scan': return <Suspense fallback={<Screen title="Scan barcode" onClose={back}><p>Loading scanner…</p></Screen>}><ScanView onCode={byCode} onClose={back} /></Suspense>
    case 'amount': return <Portion food={step.food} action={onPick ? 'Add to recipe' : 'Add'} onClose={back}
      start={step.food.lastAmount && step.food.lastPortion ? { amount: step.food.lastAmount, portion: step.food.lastPortion } : undefined}
      onSubmit={p => add(step.food, p)} onEdit={() => setStep(step.food.source === 'recipe' ? { at: 'recipe', from: step.food } : { at: 'form', from: step.food })} />
    case 'quick': return <QuickAdd onClose={back} onSave={quick} />
    case 'recipe': return <RecipeBuilder from={step.from} onClose={() => (step.from ? setStep({ at: 'amount', food: step.from }) : back())}
      onSave={async food => { await db.foods.put(food); setStep({ at: 'amount', food }) }}
      onDelete={step.from ? async () => { await db.foods.delete(step.from!.id); back() } : undefined} />
    case 'form': return <FoodForm from={step.from} barcode={step.barcode} onClose={() => (step.from?.id ? setStep({ at: 'amount', food: step.from as Food }) : back())}
      onSave={async food => { if (food.lastUsed) await db.foods.put(food); setStep({ at: 'amount', food }) }} />
    case 'wait': return <Screen title="Scan barcode" onClose={back}><p role="status">Looking up {step.code}…</p></Screen>
    case 'missing': return <Screen title="Not found" onClose={back}>
      <p>Barcode {step.code} isn’t in the database, or has no calories listed. Add it once from the package and it’ll be here next time you scan it.</p>
      <div className="pair"><button className="primary" onClick={() => setStep({ at: 'form', from: step.from, barcode: step.code })}>Add this food</button><button onClick={() => setStep({ at: 'scan' })}>Scan again</button></div></Screen>
    case 'error': return <Screen title="Lookup failed" onClose={back}>
      <p>Couldn’t reach the food database. Check your connection and try again.</p>
      <div className="pair"><button className="primary" onClick={() => byCode(step.code)}>Try again</button><button onClick={() => setStep({ at: 'form', barcode: step.code })}>Enter it myself</button></div></Screen>
  }

  const unused = q.length < 2 ? (saved ?? []).filter(f => !f.lastUsed) : []
  const mine = (saved ?? []).filter(f => q.length < 2 ? f.lastUsed : matches(`${f.name} ${f.brand}`, q)).slice(0, q.length < 2 ? 40 : 8)
  const ids = new Set(mine.map(f => f.id))
  const row = (f: Food) => (
    <li key={f.id}><button onClick={() => setStep({ at: 'amount', food: f })}>
      <span className="what"><b>{f.name}</b>{f.brand && <small>{f.brand}</small>}</span>
      <span className="kcal">{fmt(f.per100.kcal)}<small> kcal/{f.servingOnly ? (f.portions[0]?.label === 'whole recipe' ? 'recipe' : 'serving') : `100 ${f.unit}`}</small></span></button></li>
  )
  return (
    <Screen title={onPick ? 'Add ingredient' : 'Add food'} onClose={onClose}>
      <button className="primary wide" onClick={() => setStep({ at: 'scan' })}><ScanBarcode />Scan barcode</button>
      <form className="search" role="search" onSubmit={e => { e.preventDefault(); if (q.length > 1 && brands?.q !== q) void online(); (document.activeElement as HTMLElement)?.blur() }}>
        <Search /><input ref={search} type="search" enterKeyHint="search" aria-label="Search foods" placeholder="Search, e.g. banana" autoComplete="off" autoCorrect="off" value={query} onChange={e => setQuery(e.target.value)} />
      </form>
      {mine.length > 0 && <section><h2>{q.length < 2 ? 'Recent' : 'Your foods'}</h2><ul className="rows">{mine.map(row)}</ul></section>}
      {unused.length > 0 && <section><h2>Saved foods and recipes</h2><ul className="rows">{unused.map(row)}</ul></section>}
      {q.length < 2 && mine.length + unused.length === 0 && saved && <p className="empty">Foods you log will show here, so you can add them again quickly.</p>}
      {q.length >= 2 && <>
        {basics.length > 0 && <section><h2>Basic foods</h2><ul className="rows">{basics.filter(f => !ids.has(f.id)).map(row)}</ul></section>}
        <section><h2>Branded foods</h2>
          {brands?.q !== q || brands.state === 'loading' ? <p role="status">Searching…</p>
            : brands.state === 'failed' ? <><p>Brand search isn’t responding. Scan the barcode, or try again.</p><button className="wide" onClick={() => online()}>Try again</button></>
            : brands.hits.length === 0 ? <p>No branded foods found for “{q}”.</p>
            : <ul className="rows">{brands.hits.map(h => <li key={h.code}><button onClick={() => byCode(h.code)}><span className="what"><b>{h.name}</b>{h.brand && <small>{h.brand}</small>}</span><span className="kcal">{fmt(h.kcal)}<small> kcal/{h.per}</small></span></button></li>)}</ul>}
        </section>
      </>}
      <div className="stack gap">
        {!onPick && <button onClick={() => setStep({ at: 'quick' })}><Zap />Quick add calories</button>}
        <button onClick={() => setStep({ at: 'form', from: q ? { name: q } : undefined })}>Create a food</button>
        {!onPick && <button onClick={() => setStep({ at: 'recipe' })}><ChefHat />Create a recipe</button>}
      </div>
    </Screen>
  )
}
