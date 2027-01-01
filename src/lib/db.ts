import Dexie, { type Table } from 'dexie'
import type { Food, Nutrients } from './nutrition'
import type { Diet } from './macros'
import { today } from './dates'

export interface Entry {
  id?: number; date: string; at: number
  foodId: string; name: string; brand: string
  amount: number; portion: string // portion is 'g', 'ml' or a portion label
  grams: number
  n: Nutrients
  imported?: boolean // a whole day's total from MacroFactor
  partial?: boolean  // that day wasn't fully logged, so it's left out of the burn estimate
  hour?: number      // 0-23, the hour it's logged under. Older entries go by when they were added.
  fast?: boolean     // marks a fasting day: a real 0 kcal day, unlike a day with nothing logged
  quick?: boolean    // calories and macros typed in, with no food behind them
}
export interface Weight { date: string; kg: number }

export type Look = 'dark' | 'black' | 'light'
export type Accent = 'green' | 'blue' | 'purple' | 'pink' | 'orange' | 'teal'

export interface Settings {
  id: 'main'
  done: boolean
  units: 'kg' | 'lb'
  goal: 'lose' | 'maintain' | 'gain'
  rate: number       // kg per week, always positive
  mode: 'auto' | 'fixed'
  fixedKcal: number
  burn: number       // current estimate of daily burn
  since: string      // when the estimate started
  checked: string    // last weekly check
  protein: number
  look?: Look
  accent?: Accent
  note?: string      // shown once after the target moves
  goalKg?: number    // with goalDate, the weekly rate is worked out to reach this weight by then
  goalDate?: string
  goalStartKg?: number // trend weight when the goal was set, for the progress bar
  diet?: Diet        // how calories after protein are split between carbs and fat
  startHour?: number // food log hours, 0-23
  endHour?: number
}

/** One weekly check: what the week looked like and what it did to the target. */
export interface Checkin {
  date: string
  ready: boolean; need?: string
  logged: number; avgKcal: number | null
  trendKg: number | null; change: number | null // kg over the week
  burnBefore: number; burn: number
  before: number; after: number // daily calorie target
  goal: Settings['goal']; rate: number
  mode: Settings['mode']
}

class DB extends Dexie {
  foods!: Table<Food, string>
  entries!: Table<Entry, number>
  weights!: Table<Weight, string>
  settings!: Table<Settings, string>
  checkins!: Table<Checkin, string>
  constructor() {
    super('macro-tracker')
    this.version(1).stores({
      foods: 'id, barcode, lastUsed',
      entries: '++id, date, foodId',
      weights: 'date',
      settings: 'id',
    })
    this.version(2).stores({ checkins: 'date' })
  }
}
export const db = new DB()

export const defaults = (): Settings => ({
  id: 'main', done: false, units: 'kg', goal: 'maintain', rate: 0.5, mode: 'auto',
  fixedKcal: 2000, burn: 2300, since: today(), checked: today(), protein: 140,
})
export const signedRate = (s: Settings) => (s.goal === 'maintain' ? 0 : s.goal === 'lose' ? -s.rate : s.rate)
export const LB = 0.45359237
export const toUnit = (kg: number, u: 'kg' | 'lb') => (u === 'kg' ? kg : kg / LB)
export const toKg = (v: number, u: 'kg' | 'lb') => (u === 'kg' ? v : v * LB)
export const HOURS = (s: Settings): [number, number] => [s.startHour ?? 12, s.endHour ?? 20]
