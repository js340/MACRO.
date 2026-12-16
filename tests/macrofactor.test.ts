import test from 'node:test'
import assert from 'node:assert/strict'
import { readMacroFactor } from '../src/lib/macrofactor.ts'
import { asDay, type Sheets } from '../src/lib/xlsx.ts'
import { estimateBurn } from '../src/lib/energy.ts'
import { addDays } from '../src/lib/dates.ts'

test('dates', () => {
  assert.equal(asDay(45677), '2025-01-20'); assert.equal(asDay('08/11/2026'), '2026-11-08'); assert.equal(asDay('2026-12-01'), '2026-12-01')
  for (const bad of [null, 'Yes', 5, '2026-13-01']) assert.equal(asDay(bad), null)
})
test('a pounds export, recipes and odd rows', () => {
  const s: Sheets = new Map([
    ['Calories & Macros', [{ Date: 45677, 'Calories (kcal)': 2000, 'Fat (g)': 50, 'Carbs (g)': 200, 'Protein (g)': 150 }, { Date: 45678, 'Calories (kcal)': 0 }]],
    ['Scale Weight', [{ Date: 45677, 'Weight (lbs)': 200 }, { Date: 45678, 'Weight (lbs)': null }]],
    ['Recipes', [{ 'Recipe Name': 'Stew', 'Total Weight (g)': null, 'Calories (kcal)': 2400, 'Protein (g)': 100 }, { 'Recipe Name': 'Cake', 'Total Weight (g)': 500, 'Calories (kcal)': 1000, 'Protein (g)': 50 }]],
    ['Custom Foods', [{ 'Food Name': 'Stew', 'Serving Weight (g)': 100, 'Calories (kcal)': 2400 }, { 'Food Name': 'Empty' }]],
    ['Weight Goals', [{ Goal: 'Weight Gain', Status: 'In Progress', 'Goal Rate per Week (%)': 0.3 }]],
  ])
  const d = readMacroFactor(s)
  assert.equal(d.days.length, 1); assert.equal(d.weights.length, 1); assert.equal(d.weights[0].kg.toFixed(2), '90.72')
  assert.equal(d.foods.length, 2)
  assert.equal(d.foods[0].servingOnly, true); assert.equal(d.foods[0].per100.kcal, 2400)
  assert.equal(d.foods[1].per100.kcal, 200); assert.equal(d.foods[1].portions[0].grams, 500)
  assert.equal(d.plan!.goal, 'gain'); assert.equal(d.plan!.rate, 0.27); assert.equal(d.plan!.units, 'lb')
  assert.throws(() => readMacroFactor(new Map()))
})
test('burn: a long break before restarting does not block the estimate', () => {
  const T = '2026-12-31'
  const K = [{ date: addDays(T, -28), kcal: 2000 }, ...Array.from({ length: 12 }, (_, i) => ({ date: addDays(T, -12 + i), kcal: 2000 }))]
  const W = Array.from({ length: 13 }, (_, i) => ({ date: addDays(T, -12 + i), kg: 90 - i * 0.05 }))
  assert.equal(estimateBurn(W, K, 2600, T, T).ready, true)
})
