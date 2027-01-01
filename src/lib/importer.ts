import { db, defaults, type Checkin, type Entry, type Settings, type Weight } from './db'
import type { Food } from './nutrition'
import { parseBackup } from './backup'
import { applyGoal } from './check'
import { today } from './dates'

export interface Incoming {
  from: 'MacroFactor' | 'backup'
  entries: Omit<Entry, 'id'>[]; weights: Weight[]; foods: Food[]; settings: Partial<Settings> | null
  checkins?: Checkin[]
}
export type Part = 'weights' | 'entries' | 'foods' | 'settings'
export type Keep = 'mine' | 'file'

export async function readFile(file: File): Promise<Incoming> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) { // not a zip, so not a spreadsheet
    const b = parseBackup(new TextDecoder().decode(bytes))
    const s = b.settings[0]
    return { from: 'backup', entries: b.entries.map(({ id: _, ...e }) => e), weights: b.weights, foods: b.foods, settings: s ? { ...defaults(), ...s } : null, checkins: b.checkins }
  }
  const [{ readXlsx }, { readMacroFactor, SHEETS }] = await Promise.all([import('./xlsx'), import('./macrofactor')])
  const d = readMacroFactor(readXlsx(bytes, SHEETS))
  return {
    from: 'MacroFactor', weights: d.weights, foods: d.foods,
    settings: d.plan && { ...d.plan, mode: 'auto', since: today(), checked: today() },
    entries: d.days.map(x => ({ date: x.date, at: 0, foodId: 'mf-day', name: 'MacroFactor daily total', brand: '', amount: 1, portion: 'day', grams: 100, n: x.n, imported: true, ...(x.partial ? { partial: true } : {}) })),
  }
}

/** Days that hold something you logged in this app. Earlier imports don't count: a new import replaces them. */
export async function clashes(d: Incoming) {
  const days = new Set(d.entries.map(e => e.date)), kg = new Map(d.weights.map(w => [w.date, w.kg]))
  const food = new Set((await db.entries.filter(e => !e.imported && days.has(e.date)).toArray()).map(e => e.date))
  const weight = (await db.weights.toArray()).filter(w => kg.has(w.date) && Math.abs(kg.get(w.date)! - w.kg) > 0.001).length
  return { food: food.size, weight }
}

/** Nothing outside the days in the file is touched. Adds the chosen parts, then re-works the speed for a goal date against the weights now in the app. */
export async function applyImport(d: Incoming, parts: Record<Part, boolean>, keep: Keep) {
  await addParts(d, parts, keep)
  if (parts.settings || parts.weights) await applyGoal(today())
}
const addParts = (d: Incoming, parts: Record<Part, boolean>, keep: Keep) => db.transaction('rw', [db.foods, db.entries, db.weights, db.settings, db.checkins], async () => {
  if (parts.entries && d.entries.length) {
    const days = new Set(d.entries.map(e => e.date))
    const here = await db.entries.filter(e => days.has(e.date)).toArray()
    const own = new Set(keep === 'mine' ? here.filter(e => !e.imported).map(e => e.date) : [])
    await db.entries.bulkDelete(here.filter(e => !own.has(e.date)).map(e => e.id!))
    await db.entries.bulkAdd(d.entries.filter(e => !own.has(e.date)) as Entry[])
  }
  if (parts.weights) {
    const here = new Set(keep === 'mine' ? (await db.weights.toCollection().primaryKeys()) : [])
    await db.weights.bulkPut(d.weights.filter(w => !here.has(w.date)))
  }
  if (parts.foods) {
    const here = new Map((await db.foods.toArray()).map(f => [f.id, f]))
    await db.foods.bulkPut(d.foods.filter(f => !here.has(f.id) || (keep === 'file' && !here.get(f.id)!.edited)))
  }
  if (parts.settings && d.settings) {
    const now = (await db.settings.get('main')) ?? defaults()
    await db.settings.put({ ...now, ...d.settings, id: 'main', done: true, note: '' })
    if (d.checkins?.length) {
      const here = new Set(keep === 'mine' ? await db.checkins.toCollection().primaryKeys() : [])
      await db.checkins.bulkPut(d.checkins.filter(c => !here.has(c.date)))
    }
  }
})
