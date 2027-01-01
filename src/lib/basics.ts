import type { Food, Nutrients } from './nutrition'

type Vals = [number, number | null, number | null, number | null, number | null, number | null]
type Common = [string, string, [string, number][], ...Vals]
type Rest = [string, ...Vals]
interface Row { food: Food; words: string; common: boolean }

const n = ([kcal, protein, fat, carbs, sugar, fiber]: Vals): Nutrients => ({ kcal, protein, fat, carbs, sugar, fiber })
let rows: Promise<Row[]> | null = null

// Drinks and oils are logged in ml. The dataset is per 100 g, so convert with each one's density (g per ml).
const DENSITY: Record<string, number> = { 'Whole milk': 1.03, 'Semi-skimmed milk': 1.03, 'Skimmed milk': 1.03, 'Orange juice': 1.035, 'Coffee, black': 1, 'Tea, black': 1, Cola: 1.03, 'Lager / beer': 1.01, 'Red wine': 0.994, 'White wine': 0.989, 'Olive oil': 0.92, 'Rapeseed / vegetable oil': 0.92, 'Soy sauce': 1.07 }
const DRINK = /^(alcoholic beverage|beverages,|milk,)|^[a-z ]+ juice\b/i, DRY = /powder|\bdry\b|\bmix\b|granul|instant|leaves|beans|ground|concentrate|syrup|dehydrated/i, MADE = /prepared|diluted with|ready-to-drink/i
const densityOf = (name: string) => DENSITY[name] ?? (DRINK.test(name) && (!DRY.test(name) || MADE.test(name)) ? 1 : null)

const inMl = (f: Food, d: number): Food => ({
  ...f, unit: 'ml', per100: Object.fromEntries(Object.entries(f.per100).map(([k, v]) => [k, v === null ? null : Math.round(v * d * 100) / 100])) as unknown as Nutrients,
  portions: f.portions.map(p => ({ ...p, grams: Math.round(p.grams / d) })),
})

/** A basic drink saved on the phone before drinks were in ml, converted. Null if nothing needs changing. */
export function drinkInMl(f: Food): Food | null {
  const d = f.source === 'basic' && f.unit === 'g' && !f.edited ? densityOf(f.name) : null
  return d ? { ...inMl(f, d), lastAmount: undefined, lastPortion: undefined } : null
}

export function loadBasics(): Promise<Row[]> {
  rows ??= import('../foods.json').then(m => {
    const d = m.default as unknown as { common: Common[]; rest: Rest[] }
    const make = (name: string, v: Vals, portions: Food['portions']): Food => {
      const f: Food = { id: 'basic:' + name, name, brand: '', per100: n(v), unit: 'g', portions, source: 'basic' }
      const d = densityOf(name)
      return d ? inMl(f, d) : f
    }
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
