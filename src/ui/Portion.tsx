import { useId, useState, type ReactNode } from 'react'
import { fmt, grams as g, KEYS, NAMES, num, scale, looksWrong, type Food } from '../lib/nutrition'
import { Choice, Screen } from './bits'

export interface Picked { amount: number; portion: string; grams: number; n: ReturnType<typeof scale> }

export function Portion({ food, start, action, onSubmit, onClose, onDelete, onEdit, extra, title }: {
  food: Food; start?: { amount: number; portion: string }; action: string
  onSubmit: (p: Picked) => void | Promise<void>; onClose: () => void; onDelete?: () => void; onEdit?: () => void
  extra?: ReactNode; title?: string
}) {
  const units = [...(food.servingOnly ? [] : [{ label: food.unit as string, grams: 1 }]), ...food.portions]
  const usual = food.portions.find(p => !/^whole (pack|recipe)$/.test(p.label))
  const initial = start && units.some(u => u.label === start.portion) ? start
    : food.servingOnly || food.source === 'recipe' ? { amount: 1, portion: units[0].label }
    : { amount: usual ? Math.round(usual.grams) : 100, portion: food.unit as string }
  const [portion, setPortion] = useState(initial.portion)
  const [text, setText] = useState(String(initial.amount))
  const [busy, setBusy] = useState(false)
  const id = useId()
  const unit = units.find(u => u.label === portion) ?? units[0]
  const weigh = unit.grams === 1 && (unit.label === 'g' || unit.label === 'ml')
  const amount = num(text)
  const total = (amount ?? 0) * unit.grams
  const ok = amount !== null && amount > 0 && total <= 10000
  const n = scale(food.per100, ok ? total : 0)

  const change = (next: string) => {
    const to = units.find(u => u.label === next)!
    setPortion(next)
    // Keep the same quantity when switching to grams; start at one when switching to a portion.
    setText(to.grams === 1 && ok && !weigh ? String(Math.round(total)) : to.grams === 1 ? '100' : '1')
  }
  const submit = async () => {
    if (!ok || busy) return
    setBusy(true)
    try { await onSubmit({ amount: amount!, portion: unit.label, grams: total, n }) } finally { setBusy(false) }
  }

  return (
    <Screen title={title ?? (onDelete ? 'Edit food' : 'How much?')} onClose={onClose} closeLabel="Cancel">
      <h2 className="foodname">{food.name}</h2>
      {food.brand && <p className="sub">{food.brand}</p>}
      {!food.servingOnly && !onDelete && looksWrong(food.per100) && <p className="warn">These numbers look off. Check them against the package.</p>}
      <form onSubmit={e => { e.preventDefault(); void submit() }}>
        {units.length > 1 && <Choice wrap label="Measure in" value={unit.label} onChange={change}
          options={units.map(u => [u.label, u.grams === 1 ? (u.label === 'ml' ? 'ml' : 'grams') : food.servingOnly ? u.label : /\d\s*(g|ml)\b/i.test(u.label) ? u.label : `${u.label} (${fmt(u.grams, 1)} ${food.unit})`])} />}
        <div className="field">
          <label htmlFor={id}>{weigh ? `Amount in ${unit.label === 'ml' ? 'ml' : 'grams'}` : unit.label === 'whole recipe' ? 'How much? 1 is the whole recipe' : 'How many?'}</label>
          <input id={id} className="amount" inputMode="decimal" autoComplete="off" value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} aria-invalid={!ok} />
          {!ok && text !== '' && <p className="error">Enter an amount above 0{total > 10000 ? ' and under 10 kg' : ''}.</p>}
        </div>
        {extra}
        <table className="label">
          <thead><tr><th>Nutrition</th><th>This amount</th><th>{food.servingOnly ? (unit.label === 'whole recipe' ? 'Whole recipe' : 'Per serving') : `Per 100 ${food.unit}`}</th></tr></thead>
          <tbody>{KEYS.map(k => <tr key={k} className={k}><th>{NAMES[k]}</th><td>{k === 'kcal' ? fmt(n.kcal) : g(n[k])}</td><td>{k === 'kcal' ? fmt(food.per100.kcal) : g(food.per100[k])}</td></tr>)}</tbody>
        </table>
        <button className="primary wide" disabled={!ok || busy}>{action}</button>
      </form>
      <div className="pair">
        {onEdit && <button onClick={onEdit}>Fix these numbers</button>}
        {onDelete && <button className="danger" onClick={onDelete}>Remove</button>}
      </div>
    </Screen>
  )
}
