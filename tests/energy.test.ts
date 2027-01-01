import test from 'node:test'
import assert from 'node:assert/strict'
import { trendLine, weeklyChange } from '../src/lib/trend.ts'
import { estimateBurn, measure, targetFor } from '../src/lib/energy.ts'
import { addDays } from '../src/lib/dates.ts'
import { looksWrong, total, num } from '../src/lib/nutrition.ts'

let seed = 7
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const noise = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
const D0 = '2026-01-01'

test('trend: noisy steady loss is smooth and close to the truth, with no lag', () => {
  let end = 0, jump = 0, raw = 0
  for (let run = 0; run < 200; run++) {
    const w = Array.from({ length: 60 }, (_, i) => ({ date: addDays(D0, i), kg: 85 - i * 0.07 + noise() * 0.6 }))
    const t = trendLine(w)
    end += Math.abs(t[59].kg - (85 - 59 * 0.07)) / 200
    for (let i = 1; i < 60; i++) { jump = Math.max(jump, Math.abs(t[i].kg - t[i - 1].kg)); raw = Math.max(raw, Math.abs(w[i].kg - w[i - 1].kg)) }
  }
  console.log('   avg end error kg', end.toFixed(2), '| biggest daily step: trend', jump.toFixed(2), 'raw', raw.toFixed(2))
  assert.ok(end < 0.3); assert.ok(jump < 0.3)
})
test('trend: one or two weigh-ins and gaps stay sane', () => {
  assert.deepEqual(trendLine([]), [])
  assert.equal(trendLine([{ date: D0, kg: 80 }])[0].kg.toFixed(3), '80.000')
  const t = trendLine([{ date: D0, kg: 80 }, { date: addDays(D0, 1), kg: 82 }])
  assert.ok(Math.abs(t[1].kg - 81) < 0.1)
  for (const p of trendLine([{ date: D0, kg: 80 }, { date: addDays(D0, 200), kg: 70 }])) assert.ok(p.kg >= 69 && p.kg <= 81, String(p.kg))
  assert.equal(weeklyChange([{ date: D0, kg: 80 }, { date: addDays(D0, 1), kg: 82 }]), null)
})
test('burn: weekly checks converge on the real figure from a bad start', () => {
  for (const [real, start] of [[2650, 2200], [2300, 2700], [2500, 2500]]) {
    const ends: number[] = [], early: number[] = []
    for (let run = 0; run < 150; run++) {
      let burn = start, kg = 85
      const W = [], K = []
      for (let i = 0; i < 84; i++) {
        const date = addDays(D0, i)
        W.push({ date, kg: kg + noise() * 0.6 })
        if (i && i % 7 === 0) { const e = estimateBurn(W, K, burn, D0, date); if (e.ready) burn = e.burn }
        if (i === 28) early.push(burn)
        const kcal = targetFor(burn, -0.5).kcal + noise() * 200
        K.push({ date, kcal }); kg += (kcal - real) / 7700
      }
      ends.push(burn)
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
    const off = avg(ends.map(e => Math.abs(e - real)))
    console.log(`   real ${real}, start ${start}: week 4 ${avg(early).toFixed(0)}, week 12 ${avg(ends).toFixed(0)}, typical miss ${off.toFixed(0)}`)
    assert.ok(Math.abs(avg(ends) - real) < 60); assert.ok(off < 130)
  }
})
test('burn: waits for enough data, ignores today', () => {
  const K = Array.from({ length: 9 }, (_, i) => ({ date: addDays(D0, i), kcal: 2000 }))
  assert.equal(estimateBurn([], K, 2500, D0, addDays(D0, 9)).ready, false)
  assert.match(estimateBurn([], K, 2500, D0, addDays(D0, 9)).need, /1 more full day of food/)
})
test('targets: matches the worked example and has a floor', () => {
  assert.equal(targetFor(2650, -1 * 0.45359).kcal, 2150)
  assert.equal(targetFor(2650, 0).kcal, 2650)
  assert.deepEqual(targetFor(1700, -1), { kcal: 1500, floored: true })
})
test('nutrition helpers', () => {
  assert.equal(num('1,5'), 1.5); assert.equal(num(''), null); assert.equal(num('abc'), null)
  assert.deepEqual(total([{ kcal: 10, protein: 1, fat: 0, carbs: 0, sugar: null, fiber: 0 }]).missing, ['sugar'])
  assert.ok(looksWrong({ kcal: 2100, protein: 5, fat: 30, carbs: 50, sugar: 40, fiber: 1 }))
  assert.ok(looksWrong({ kcal: 500 * 4.2 / 3, protein: 2, fat: 2, carbs: 20, sugar: 4, fiber: 1 }))
  for (const ok of [[389, 33, 17, 34], [526, 7, 33, 50], [26, 1, 2.2, 0.3], [230, 0, 0, 0], [85, .1, 0, 2.6], [884, 0, 100, 0], [0, 0, 0, 0]])
    assert.ok(!looksWrong({ kcal: ok[0], protein: ok[1], fat: ok[2], carbs: ok[3], sugar: 0, fiber: 0 }), String(ok))
})

test('days with nothing logged count as average days, a fast counts as zero', () => {
  const T = '2026-12-31'
  // Logged every other day for four weeks, eating 2,400 on each, with weight flat: burn is 2,400 however many days were skipped.
  const K = Array.from({ length: 14 }, (_, i) => ({ date: addDays(T, -28 + i * 2), kcal: 2400 }))
  const W = Array.from({ length: 28 }, (_, i) => ({ date: addDays(T, -28 + i), kg: 80 }))
  const m = measure(W, K, T)
  assert.equal(m.ready, true)
  assert.equal(Math.round(m.burn), 2400)
  // Two of those days were fasts instead: the average drops, because a fast really was zero.
  const F = K.map((d, i) => (i < 2 ? { ...d, kcal: 0, fast: true } : d))
  assert.equal(Math.round(measure(W, F, T).burn), Math.round((2400 * 12) / 14))
  // An unmarked zero-calorie day is just a day with nothing logged.
  assert.equal(Math.round(measure(W, K.map((d, i) => (i < 2 ? { ...d, kcal: 0 } : d)), T).burn), 2400)
})
