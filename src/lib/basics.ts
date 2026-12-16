import type { Food, Nutrients } from './nutrition'

type Vals = [number, number | null, number | null, number | null, number | null, number | null]
type Common = [string, string, [string, number][], ...Vals]
type Rest = [string, ...Vals]
interface Row { food: Food; words: string; common: boolean }

const n = ([kcal, protein, fat, carbs, sugar, fiber]: Vals): Nutrients => ({ kcal, protein, fat, carbs, sugar, fiber })
let rows: Promise<Row[]> | null = null

export function loadBasics(): Promise<Row[]> {
  rows ??= import('../foods.json').then(m => {
    const d = m.default as unknown as { common: Common[]; rest: Rest[] }
    const make = (name: string, v: Vals, portions: Food['portions']): Food =>
      ({ id: 'basic:' + name, name, brand: '', per100: n(v), unit: 'g', portions, source: 'basic' })
    return [
      ...d.common.map(([name, alt, p, ...v]) => ({ food: make(name, v as Vals, p.map(([label, grams]) => ({ label, grams }))), words: `${name} ${alt}`.toLowerCase(), common: true })),
      ...d.rest.map(([name, ...v]) => ({ food: make(name, v as Vals, []), words: name.toLowerCase(), common: false })),
    ]
  }).catch(e => { rows = null; throw e })
  return rows
}

// British names for the American database.
const SWAP: [RegExp, string][] = [[/\bmince\b/, 'ground'], [/\bprawns?\b/, 'shrimp'], [/\bcourgettes?\b/, 'zucchini'], [/\baubergines?\b/, 'eggplant'], [/\bcrisps\b/, 'chips'], [/\byoghurts?\b/, 'yogurt'], [/\brocket\b/, 'arugula'], [/\bwholemeal\b/, 'whole-wheat'], [/\bsweetcorn\b/, 'corn'], [/\bbeetroot\b/, 'beets'], [/\bbiscuits?\b/, 'cookies'], [/\bporridge\b/, 'oats']]

const stem = (w: string) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^s])s$/, '$1') : w)
const split = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9%]+/).filter(Boolean).map(stem)

export function score(words: string, query: string[]): number {
  const have = split(words)
  let s = 0
  for (const q of query) {
    const i = have.findIndex(w => w === q), j = i >= 0 ? i : have.findIndex(w => w.startsWith(q))
    if (j < 0) return -1
    s += (i >= 0 ? 10 : 5) - Math.min(j, 6)
  }
  return s - have.length * 0.4
}

export async function searchBasics(query: string, limit = 30): Promise<Food[]> {
  const q = query.toLowerCase()
  const a = split(q), b = split(SWAP.reduce((t, [from, to]) => t.replace(from, to), q))
  if (!a.length) return []
  const found: { food: Food; s: number }[] = []
  for (const r of await loadBasics()) {
    const s = Math.max(score(r.words, a), score(r.words, b))
    if (s > -1) found.push({ food: r.food, s: s + (r.common ? 20 : 0) - (/[A-Z]{4}/.test(r.food.name) ? 8 : 0) })
  }
  return found.sort((x, y) => y.s - x.s).slice(0, limit).map(f => f.food)
}
export const matches = (text: string, query: string) => score(text, split(query)) > -1
