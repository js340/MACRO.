// Screenshots of every main screen, filled with made-up data. Nothing personal.
//   npm run build && npx vite preview --port 4173
//   node scripts/screens.mjs [http://localhost:4173] [out-folder]
// Uses playwright-core; set CHROMIUM to a Chrome or Chromium binary if it can't find one.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const url = process.argv[2] ?? 'http://localhost:4173'
const out = process.argv[3] ?? join(tmpdir(), 'macro-screens')
mkdirSync(out, { recursive: true })

let seed = 3
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const noise = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
const pad = n => String(n).padStart(2, '0')
const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return dayOf(d) }

const n = (kcal, protein, fat, carbs, sugar = null, fiber = null) => ({ kcal, protein, fat, carbs, sugar, fiber })
const foods = [
  { id: 'custom:oats', name: 'Porridge oats', brand: 'Test Mill', per100: n(375, 11, 8, 60, 1, 9), unit: 'g', portions: [{ label: 'bowl', grams: 50 }], source: 'custom' },
  { id: 'custom:chicken', name: 'Chicken breast', brand: '', per100: n(120, 24, 2, 0, 0, 0), unit: 'g', portions: [], source: 'custom' },
  { id: 'custom:rice', name: 'Basmati rice, cooked', brand: '', per100: n(130, 3, 0.4, 28, 0, 0.4), unit: 'g', portions: [], source: 'custom' },
  { id: 'custom:yog', name: 'Greek yoghurt', brand: 'Example Dairy', per100: n(95, 9, 5, 4, 4, 0), unit: 'g', portions: [{ label: 'pot', grams: 150 }], source: 'custom' },
]
const meals = [
  [12, foods[0], 60], [12, foods[3], 150], [15, foods[1], 180], [15, foods[2], 200], [19, foods[1], 150], [19, foods[2], 150],
]
const entries = [], weights = []
let kg = 84, id = 1
for (let i = 70; i >= 1; i--) {
  const date = ago(i)
  if (rnd() > 0.1) weights.push({ date, kg: Math.round((kg + noise() * 0.5) * 10) / 10 })
  let day = 0
  for (const [hour, f, g] of meals) {
    const grams = g * (0.8 + rnd() * 0.5), k = grams / 100
    const e = { date, at: Date.now() - i * 864e5, hour, foodId: f.id, name: f.name, brand: f.brand, amount: Math.round(grams), portion: 'g', grams: Math.round(grams), n: Object.fromEntries(Object.entries(f.per100).map(([key, v]) => [key, v === null ? null : v * k])) }
    entries.push({ id: id++, ...e }); day += e.n.kcal
  }
  entries.push({ id: id++, date, at: 0, hour: 20, foodId: 'quick', name: 'Dinner out', brand: '', amount: 1, portion: 'serving', grams: 0, quick: true, n: n(500 + rnd() * 300, 25, 20, 50) })
  kg += (day + 650 - 2700) / 7700
}
// Today: breakfast and lunch logged, dinner planned ahead.
for (const [hour, f, g] of meals.slice(0, 4)) entries.push({ id: id++, date: ago(0), at: Date.now(), hour, foodId: f.id, name: f.name, brand: f.brand, amount: g, portion: 'g', grams: g, n: Object.fromEntries(Object.entries(f.per100).map(([key, v]) => [key, v === null ? null : v * g / 100])) })
const goalDay = (() => { const d = new Date(); d.setDate(d.getDate() + 120); return dayOf(d) })()
const settings = [{ id: 'main', done: true, units: 'kg', goal: 'lose', rate: 0.5, mode: 'auto', fixedKcal: 2000, burn: 2650, since: ago(70), checked: ago(2), protein: 150, goalKg: 74, goalDate: goalDay, goalStartKg: 84, diet: 'balanced', startHour: 12, endHour: 20 }]
const checkins = [1, 2, 3].map(w => ({ date: ago(w * 7 - 5), ready: true, logged: 7, avgKcal: 2080 - w * 10, trendKg: 80 + w * 0.5, change: -0.5, burnBefore: 2600 + w * 20, burn: 2620 + w * 20, before: 2030 + w * 20, after: 2050 + w * 20, goal: 'lose', rate: 0.55, mode: 'auto' }))
const file = join(out, 'made-up-backup.json')
writeFileSync(file, JSON.stringify({ app: 'macro-tracker', version: 2, saved: new Date().toISOString(), foods, entries, weights, settings, checkins }))

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => m.type() === 'error' && errors.push(m.text()))
const shot = async (name, full = true) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, name + '.png'), fullPage: full }) }
// The page scrolls inside .pane, so grow it to show everything in one picture.
const tall = async (name) => {
  const h = await page.evaluate(() => { const p = document.querySelector('.screen .body') ?? document.querySelector('.pane'); return p.scrollHeight + 200 })
  await page.setViewportSize({ width: 390, height: Math.min(4000, Math.max(844, h)) })
  await shot(name, false)
  await page.setViewportSize({ width: 390, height: 844 })
}

const top = () => page.locator('.screen').last()
await page.goto(url)
await page.locator('input[type=file]').setInputFiles(file)
await page.getByRole('button', { name: 'Import', exact: true }).click()
await page.getByRole('button', { name: 'Dashboard' }).waitFor()
await tall('1-dashboard')
await page.getByRole('button', { name: 'Food', exact: true }).click()
await tall('2-food')
await page.getByRole('button', { name: 'Add food at 19:00' }).click()
await shot('3-add-food', false)
await top().getByRole('button', { name: 'Quick add calories' }).click()
await shot('4-quick-add', false)
await top().getByRole('button', { name: 'Cancel' }).click()
await top().getByRole('button', { name: 'Create a recipe' }).click()
await top().getByLabel('Name').fill('Overnight oats')
await top().getByLabel('Servings it makes').fill('2')
await top().getByRole('button', { name: 'Add ingredient' }).click()
await top().getByRole('button', { name: /Porridge oats/ }).click()
await top().getByRole('button', { name: 'Add to recipe' }).click()
await top().getByRole('button', { name: 'Add ingredient' }).click()
await top().getByRole('button', { name: /Greek yoghurt/ }).click()
await top().getByRole('button', { name: 'Add to recipe' }).click()
await shot('5-recipe', false)
await top().getByRole('button', { name: 'Save recipe' }).click()
await top().getByRole('button', { name: /^Add$/ }).click()
await page.getByRole('button', { name: 'Select 12:00 foods' }).click()
await shot('6-selected', false)
await page.getByRole('button', { name: 'Copy to…' }).click()
await shot('6-copy', false)
await top().getByRole('button', { name: 'Cancel' }).click()
await page.getByRole('button', { name: 'Progress' }).click()
await page.locator('.recharts-surface').nth(1).waitFor()
await tall('7-progress')
await page.getByRole('button', { name: 'Weekly check-ins' }).click()
await tall('8-checkins')
await top().getByRole('button', { name: 'Close' }).click()
await page.getByRole('button', { name: 'Settings' }).first().click()
await tall('9-settings')

await browser.close()
console.log(errors.length ? 'Errors on the page:\n' + errors.join('\n') : 'No errors on the page.')
console.log('Screenshots in', out)
