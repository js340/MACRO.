import test from 'node:test'
import assert from 'node:assert/strict'
import { burnSeries } from '../src/lib/energy.ts'
import { planFor } from '../src/lib/goal.ts'
import { macroTargets } from '../src/lib/macros.ts'
import { addDays } from '../src/lib/dates.ts'

let seed = 11
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const noise = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
const D0 = '2026-01-01'

test('burn series: the range holds the real figure most of the time and narrows with data', () => {
  let inside = 0, count = 0, early = 0, late = 0
  for (let run = 0; run < 60; run++) {
    const real = 2400 + noise() * 200
    let kg = 85
    const W = [], K = []
    for (let i = 0; i < 70; i++) {
      const date = addDays(D0, i), kcal = 2000 + noise() * 250
      W.push({ date, kg: kg + noise() * 0.6 }); K.push({ date, kcal })
      kg += (kcal - real) / 7700
    }
    const s = burnSeries(W, K, addDays(D0, 70))
    assert.ok(s.length > 40)
    for (const p of s.slice(20)) { count++; if (p.lo <= real && real <= p.hi) inside++ }
    early += (s[0].hi - s[0].lo) / 60; late += (s.at(-1)!.hi - s.at(-1)!.lo) / 60
  }
  console.log(`   real figure inside the range ${(100 * inside / count).toFixed(0)}% | range width first ${early.toFixed(0)}, last ${late.toFixed(0)} kcal`)
  assert.ok(inside / count > 0.7 && inside / count < 0.97)
  assert.ok(late < early / 1.5)
})
test('burn series: nothing until there is enough data', () => {
  const K = Array.from({ length: 5 }, (_, i) => ({ date: addDays(D0, i), kcal: 2000 }))
  assert.deepEqual(burnSeries([], K, addDays(D0, 5)), [])
})
test('goal by date: works out the speed, with safe limits', () => {
  assert.deepEqual(planFor(80, addDays(D0, 70), 85, D0), { goal: 'lose', rate: 0.5, capped: false, reached: false, passed: false, weeks: 10 })
  const fast = planFor(70, addDays(D0, 14), 90, D0)
  assert.equal(fast.rate, 0.9); assert.ok(fast.capped)
  assert.equal(planFor(90, addDays(D0, 70), 80, D0).rate, 0.4) // gaining is capped at 0.5% a week
  assert.equal(planFor(80.2, addDays(D0, 70), 80, D0).reached, true)
  assert.equal(planFor(75, addDays(D0, -1), 80, D0).passed, true)
})
test('macros: protein first, the rest split by diet style', () => {
  assert.deepEqual(macroTargets(2000, 150, 'balanced'), { protein: 150, carbs: 200, fat: 67 })
  assert.deepEqual(macroTargets(2000, 150, 'keto'), { protein: 150, carbs: 30, fat: 142 })
  const lo = macroTargets(2000, 150, 'lowcarb')
  assert.ok(Math.abs(lo.protein * 4 + lo.carbs * 4 + lo.fat * 9 - 2000) < 10)
  assert.deepEqual(macroTargets(500, 150, 'balanced'), { protein: 150, carbs: 0, fat: 0 })
})
