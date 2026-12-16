import { asDay, type Cell, type Sheets } from './xlsx.ts'
import { looksWrong, scale, type Food, type Nutrients } from './nutrition.ts'

export const SHEETS = ['Calories & Macros', 'Micronutrients', 'Scale Weight', 'Weight Trend', 'Expenditure', 'Recipes', 'Custom Foods', 'Partial Logging', 'Nutrition Program Settings', 'Weight Goals']
const LB = 0.45359237
type Row = Record<string, Cell>

export interface MacroFactorData {
  days: { date: string; n: Nutrients; partial: boolean }[]
  weights: { date: string; kg: number }[]
  foods: Food[]
  plan: { goal: 'lose' | 'maintain' | 'gain'; rate: number; burn?: number; protein?: number; units: 'kg' | 'lb' } | null
}

const n = (v: Cell | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** Finds a column by its name, whatever unit is in the brackets: "Weight" matches "Weight (kg)". */
const col = (r: Row, name: string) => Object.keys(r).find(k => k.replace(/\s*\([^)]*\)$/, '') === name)
const get = (r: Row, name: string) => { const k = col(r, name); return k ? n(r[k]) : null }
const kcal = (r: Row) => { const k = col(r, 'Calories'), v = k ? n(r[k]) : null; return v === null ? null : /kJ/i.test(k!) ? v / 4.184 : v }
const isLb = (r: Row | undefined, name: string) => !!r && /\((lb|lbs)\)/i.test(col(r, name) ?? '')

const nutrients = (r: Row, extra: Row = r): Nutrients => ({ kcal: kcal(r) ?? 0, protein: get(r, 'Protein'), fat: get(r, 'Fat'), carbs: get(r, 'Carbs'), sugar: get(extra, 'Sugars'), fiber: get(extra, 'Fiber') })

export function readMacroFactor(s: Sheets): MacroFactorData {
  const rows = (name: string) => s.get(name) ?? []
  if (!s.has('Calories & Macros') && !s.has('Scale Weight')) throw new Error('not MacroFactor')

  const micro = new Map(rows('Micronutrients').map(r => [asDay(r.Date), r]))
  const partial = new Set(rows('Partial Logging').filter(r => r['Partial Logging'] === 'Yes').map(r => asDay(r.Date)))
  const days = rows('Calories & Macros').flatMap(r => {
    const date = asDay(r.Date)
    // Zero-calorie days are days nothing was logged.
    return date && (kcal(r) ?? 0) > 0 ? [{ date, n: nutrients(r, micro.get(date) ?? {}), partial: partial.has(date) }] : []
  })

  const unit = isLb(rows('Scale Weight')[0], 'Weight') ? LB : 1
  const weights = rows('Scale Weight').flatMap(r => {
    const date = asDay(r.Date), v = get(r, 'Weight'), kg = v === null ? 0 : v * unit
    return date && kg >= 25 && kg <= 350 ? [{ date, kg }] : []
  })

  const foods = new Map<string, Food>()
  const food = (name: string, per: Nutrients, grams: number | null, label: string): Food => {
    const base = { id: 'mf:' + name, name, brand: 'MacroFactor', unit: 'g' as const, source: 'custom' as const }
    const per100 = grams ? scale(per, 10000 / grams) : null
    return per100 && !looksWrong(per100) ? { ...base, per100, portions: [{ label, grams }] as Food['portions'] }
      : { ...base, per100: per, servingOnly: true, portions: [{ label, grams: 100 }] }
  }
  for (const r of rows('Recipes')) {
    const name = String(r['Recipe Name'] ?? '').trim()
    if (name && kcal(r)) foods.set(name, food(name, nutrients(r), get(r, 'Total Weight'), 'whole recipe'))
  }
  for (const r of rows('Custom Foods')) {
    const name = String(r['Food Name'] ?? '').trim()
    // Recipes are listed here too, with a made-up 100 g weight, so the recipe sheet wins.
    if (name && kcal(r) && !foods.has(name)) foods.set(name, food(name, nutrients(r), get(r, 'Serving Weight'), String(r['Serving Size'] ?? 'serving')))
  }

  const goals = rows('Weight Goals'), g = goals.find(r => r.Status === 'In Progress')
  const burn = rows('Expenditure').map(r => n(r.Expenditure)).filter(v => v !== null).at(-1)
  const protein = rows('Nutrition Program Settings').map(r => get(r, 'Protein')).filter(v => v !== null).at(-1)
  const trend = rows('Weight Trend').at(-1), now = trend ? (get(trend, 'Trend Weight') ?? 0) * (isLb(trend, 'Trend Weight') ? LB : 1) : weights.at(-1)?.kg ?? 0
  const kind: 'lose' | 'maintain' | 'gain' = /loss/i.test(String(g?.Goal)) ? 'lose' : /gain/i.test(String(g?.Goal)) ? 'gain' : 'maintain'
  const pace = Math.round((n(g?.['Goal Rate per Week (%)']) ?? 0) * now) / 100 // the sheet gives % of body weight
  const plan = g || burn ? { goal: pace > 0 ? kind : 'maintain', rate: pace > 0 && kind !== 'maintain' ? pace : 0.5, units: unit === 1 ? 'kg' as const : 'lb' as const,
    ...(burn && burn >= 1000 && burn <= 7000 ? { burn: Math.round(burn) } : {}), ...(protein && protein >= 20 ? { protein: Math.round(protein) } : {}) } : null
  return { days, weights, foods: [...foods.values()], plan }
}
