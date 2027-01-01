/** null means the source doesn't give a value, which is different from zero. */
export interface Nutrients {
  kcal: number; protein: number | null; fat: number | null
  carbs: number | null; sugar: number | null; fiber: number | null
}
export const KEYS = ['kcal', 'protein', 'fat', 'carbs', 'sugar', 'fiber'] as const
export type Key = (typeof KEYS)[number]
export const NAMES: Record<Key, string> = { kcal: 'Calories', protein: 'Protein', fat: 'Fat', carbs: 'Carbs', sugar: 'Sugar', fiber: 'Fibre' }

export interface Portion { label: string; grams: number }
export interface Ingredient { foodId: string; name: string; brand: string; amount: number; portion: string; grams: number; n: Nutrients }
export interface Food {
  id: string; name: string; brand: string; barcode?: string
  per100: Nutrients
  unit: 'g' | 'ml'
  portions: Portion[]
  source: 'off' | 'basic' | 'custom' | 'recipe'
  /** Recipes made in the app keep what went into them, so they can be changed later. */
  ingredients?: Ingredient[]; servings?: number
  /** True when only per-serving values exist, so grams can't be offered. */
  servingOnly?: boolean
  edited?: boolean
  lastUsed?: number; lastAmount?: number; lastPortion?: string
}

export const scale = (n: Nutrients, grams: number): Nutrients =>
  Object.fromEntries(KEYS.map(k => [k, n[k] === null ? null : (n[k] as number) * grams / 100])) as unknown as Nutrients

export interface Totals { sum: Record<Key, number>; missing: Key[] }
export function total(list: Nutrients[]): Totals {
  const sum = { kcal: 0, protein: 0, fat: 0, carbs: 0, sugar: 0, fiber: 0 }
  const missing = new Set<Key>()
  for (const n of list) for (const k of KEYS) { if (n[k] === null) missing.add(k); else sum[k] += n[k] as number }
  return { sum, missing: KEYS.filter(k => missing.has(k)) }
}

/** Catches database mistakes such as kilojoules entered as calories. */
export function looksWrong(n: Nutrients): boolean {
  if (n.kcal > 905) return true
  if ((n.protein ?? 0) + (n.fat ?? 0) + (n.carbs ?? 0) > 105) return true
  if (n.protein === null || n.fat === null || n.carbs === null) return false
  const est = n.protein * 4 + n.carbs * 4 + n.fat * 9
  return est > 40 && (n.kcal > est * 2.5 || n.kcal < est / 2)
}

export const num = (v: unknown): number | null => {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(typeof v === 'string' ? v.trim().replace(',', '.') : v)
  return Number.isFinite(n) ? n : null
}
export const fmt = (n: number, dp = 0) => n.toLocaleString('en-GB', { maximumFractionDigits: dp })
export const grams = (n: number | null) => (n === null ? 'n/a' : `${fmt(n, n < 10 ? 1 : 0)} g`)
