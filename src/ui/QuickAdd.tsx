import { useState, type ReactNode } from 'react'
import { num, type Nutrients } from '../lib/nutrition'
import type { Entry } from '../lib/db'
import { Screen } from './bits'

export interface Quick { name: string; n: Nutrients }

/** Calories and macros typed straight in, for meals out or anything without a label. */
export function QuickAdd({ start, onSave, onClose, onDelete, extra }: { start?: Pick<Entry, 'name' | 'n'>; onSave: (q: Quick) => void | Promise<void>; onClose: () => void; onDelete?: () => void; extra?: ReactNode }) {
  const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Math.round(v * 10) / 10))
  const [v, set] = useState({ name: start?.name === 'Quick add' ? '' : start?.name ?? '', kcal: show(start?.n.kcal), protein: show(start?.n.protein), carbs: show(start?.n.carbs), fat: show(start?.n.fat) })
  const [error, setError] = useState('')
  const field = (k: keyof typeof v, label: string, wide = false) => (
    <div className={'field' + (wide ? ' full' : '')} key={k}><label htmlFor={'q-' + k}>{label}</label>
      <input id={'q-' + k} inputMode={k === 'name' ? 'text' : 'decimal'} autoComplete="off" value={v[k]} onChange={e => { set({ ...v, [k]: e.target.value }); setError('') }} /></div>
  )
  const save = async () => {
    const kcal = num(v.kcal)
    if (kcal === null || kcal <= 0 || kcal > 10000) return setError('Enter the calories, from 1 to 10,000.')
    const g: Record<'protein' | 'carbs' | 'fat', number | null> = { protein: null, carbs: null, fat: null }
    for (const k of ['protein', 'carbs', 'fat'] as const) {
      g[k] = num(v[k])
      if (v[k].trim() && (g[k] === null || g[k]! < 0 || g[k]! > 1000)) return setError(`${k[0].toUpperCase() + k.slice(1)} needs to be a number of grams.`)
    }
    // Blank macros are unknown, not zero, so totals can say they're incomplete.
    await onSave({ name: v.name.trim() || 'Quick add', n: { kcal, ...g, sugar: null, fiber: null } })
  }
  return (
    <Screen title={onDelete ? 'Edit quick add' : 'Quick add'} onClose={onClose} closeLabel="Cancel">
      <form className="grid" onSubmit={e => { e.preventDefault(); void save() }}>
        {field('name', 'Name (optional)', true)}
        {field('kcal', 'Calories (kcal)', true)}
        {field('protein', 'Protein (g)')}{field('carbs', 'Carbs (g)')}{field('fat', 'Fat (g)')}
        {extra}
        {error && <p className="error full" role="alert">{error}</p>}
        <button className="primary wide full">{onDelete ? 'Save' : 'Add'}</button>
      </form>
      {onDelete && <button className="wide danger" onClick={onDelete}>Remove</button>}
    </Screen>
  )
}
