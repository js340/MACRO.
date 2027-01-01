import { useState } from 'react'
import { KEYS, NAMES, num, looksWrong, type Food, type Key, type Nutrients } from '../lib/nutrition'
import { Choice, Screen } from './bits'

/** Create a food, or correct one. Saved corrections win over the database from then on. */
export function FoodForm({ from, barcode, onSave, onClose }: { from?: Partial<Food>; barcode?: string; onSave: (f: Food) => void; onClose: () => void }) {
  const first = from?.portions?.[0]
  const [v, set] = useState<Record<string, string>>({
    name: from?.name ?? '', brand: from?.brand ?? '', serving: from?.servingOnly ? '' : first ? String(first.grams) : '',
    ...Object.fromEntries(KEYS.map(k => [k, !from?.per100 || from.servingOnly || from.per100[k] === null ? '' : String(Math.round(from.per100[k]! * 10) / 10)])),
  })
  const [error, setError] = useState('')
  const [checked, setChecked] = useState(false)
  const [unit, setUnit] = useState<'g' | 'ml'>(from?.unit ?? 'g')
  const field = (k: string, label: string, wide = false) => (
    <div className={'field' + (wide ? ' full' : '')} key={k}><label htmlFor={'f-' + k}>{label}</label>
      <input id={'f-' + k} inputMode={k === 'name' || k === 'brand' ? 'text' : 'decimal'} autoComplete="off" value={v[k]} onChange={e => { set({ ...v, [k]: e.target.value }); setChecked(false); setError('') }} /></div>
  )
  const save = () => {
    if (!v.name.trim()) return setError('Give the food a name.')
    const n = {} as Record<Key, number | null>
    for (const k of KEYS) {
      n[k] = num(v[k])
      if (v[k].trim() && (n[k] === null || n[k]! < 0)) return setError(`${NAMES[k]} needs to be a number.`)
    }
    if (n.kcal === null) return setError('Enter the calories. Use the kcal number, not kJ.')
    const serving = num(v.serving)
    if (v.serving.trim() && (serving === null || serving <= 0 || serving > 5000)) return setError(`Serving size needs to be a number of ${unit === 'g' ? 'grams' : 'ml'}.`)
    if (looksWrong(n as Nutrients) && !checked) { setChecked(true); return setError('Calories and macros don’t add up. Check you used kcal and the per 100 column, or tap save again to keep them.') }
    const rest = (from?.servingOnly ? [] : from?.portions ?? []).filter(p => p !== first)
    const keep = serving && first && Math.abs(first.grams - serving) < 0.01 ? first : serving ? { label: 'serving', grams: serving } : null
    onSave({
      ...from, id: from?.id ?? (barcode ? 'off:' + barcode : 'custom:' + crypto.randomUUID()), barcode: barcode ?? from?.barcode,
      name: v.name.trim(), brand: v.brand.trim(), per100: n as Nutrients, unit, portions: [...(keep ? [keep] : []), ...rest],
      source: from?.source ?? 'custom', servingOnly: false, edited: true, lastAmount: undefined, lastPortion: undefined,
    } as Food)
  }
  return (
    <Screen title={from?.id ? 'Fix numbers' : 'New food'} onClose={onClose} closeLabel="Cancel">
      <form className="grid" onSubmit={e => { e.preventDefault(); save() }}>
        {field('name', 'Name', true)}{field('brand', 'Brand (optional)', true)}
        <div className="full"><Choice label="Measured in" value={unit} onChange={setUnit} options={[['g', 'Grams'], ['ml', 'ml (drinks)']]} /></div>
        <p className="full hint">Copy the <b>per 100 {unit}</b> column from the package. Leave anything missing blank.</p>
        {KEYS.map(k => field(k, k === 'kcal' ? 'Calories (kcal)' : `${NAMES[k]} (g)`))}
        {field('serving', `One serving, in ${unit} (optional)`, true)}
        {error && <p className="error full" role="alert">{error}</p>}
        <button className="primary wide full">Save food</button>
      </form>
    </Screen>
  )
}
