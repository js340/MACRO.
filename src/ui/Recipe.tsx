import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { KEYS, fmt, grams as g, num, total, type Food, type Ingredient, type Nutrients } from '../lib/nutrition'
import { today } from '../lib/dates'
import { holdKeyboard, Screen } from './bits'
import { AddFood } from './AddFood'
import { amountText } from './Food'

/** Several foods saved as one, with servings. Logged like any other food afterwards. */
export function RecipeBuilder({ from, onSave, onClose, onDelete }: { from?: Food; onSave: (f: Food) => void | Promise<void>; onClose: () => void; onDelete?: () => void }) {
  const [name, setName] = useState(from?.name ?? '')
  const [servings, setServings] = useState(String(from?.servings ?? 1))
  const [items, setItems] = useState<Ingredient[]>(from?.ingredients ?? [])
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const count = num(servings)
  const { sum, missing } = total(items.map(i => i.n))
  const weight = items.reduce((a, i) => a + i.grams, 0)
  const each = count && count > 0 ? sum.kcal / count : null

  const save = async () => {
    if (!name.trim()) return setError('Give the recipe a name.')
    if (!items.length) return setError('Add at least one ingredient.')
    if (count === null || count <= 0 || count > 100) return setError('Servings needs to be a number from 1 to 100.')
    // Whatever an ingredient doesn't list stays unknown for the whole recipe.
    const per100 = Object.fromEntries(KEYS.map(k => [k, k !== 'kcal' && missing.includes(k) ? null : sum[k] * 100 / weight])) as unknown as Nutrients
    const portions = [...(count === 1 ? [] : [{ label: 'serving', grams: weight / count }]), { label: 'whole recipe', grams: weight }]
    await onSave({
      ...(from ?? {}), id: from?.id ?? 'recipe:' + crypto.randomUUID(), name: name.trim(), brand: 'Recipe', unit: 'g',
      source: 'recipe', per100, portions, ingredients: items, servings: count, edited: true, servingOnly: false, lastAmount: undefined, lastPortion: undefined,
    })
  }

  if (picking) return <AddFood day={today()} onClose={() => setPicking(false)}
    onPick={(food, p) => { setItems([...items, { foodId: food.id, name: food.name, brand: food.brand, ...p }]); setPicking(false); setError('') }} />

  return (
    <Screen title={from ? 'Edit recipe' : 'New recipe'} onClose={onClose} closeLabel="Cancel">
      <form className="grid" onSubmit={e => { e.preventDefault(); void save() }}>
        <div className="field full"><label htmlFor="r-name">Name</label><input id="r-name" autoComplete="off" value={name} onChange={e => { setName(e.target.value); setError('') }} /></div>
        <div className="field full"><label htmlFor="r-serv">Servings it makes</label><input id="r-serv" inputMode="decimal" autoComplete="off" value={servings} onChange={e => { setServings(e.target.value); setError('') }} /></div>
      </form>
      <h2>Ingredients</h2>
      {items.length === 0 ? <p className="hint">Add each ingredient and how much of it goes in.</p>
        : <ul className="rows">{items.map((i, n) => (
          <li key={n} className="removable"><span className="what"><b>{i.name}</b><small>{amountText(i)}{i.brand && `, ${i.brand}`}</small></span>
            <span className="kcal">{fmt(i.n.kcal)}<small> kcal</small></span>
            <button className="icon small" aria-label={`Remove ${i.name}`} onClick={() => setItems(items.filter((_, k) => k !== n))}><X /></button></li>
        ))}</ul>}
      <button className="wide" onClick={() => { holdKeyboard(); setPicking(true) }}><Plus />Add ingredient</button>
      {items.length > 0 && <dl className="stats">
        <div><dt>Whole recipe</dt><dd>{fmt(sum.kcal)} kcal</dd></div>
        <div><dt>Per serving</dt><dd>{each === null ? 'n/a' : `${fmt(each)} kcal`}</dd></div>
        {count && count > 0 ? <div className="full"><dt>Per serving</dt><dd className="none">P {g(missing.includes('protein') ? null : sum.protein / count)} · C {g(missing.includes('carbs') ? null : sum.carbs / count)} · F {g(missing.includes('fat') ? null : sum.fat / count)}</dd></div> : null}
      </dl>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary wide" onClick={save}>Save recipe</button>
      {onDelete && <button className="wide danger" onClick={() => confirm(`Delete the recipe ${from?.name}? Food you’ve logged stays.`) && onDelete()}>Delete recipe</button>}
    </Screen>
  )
}
