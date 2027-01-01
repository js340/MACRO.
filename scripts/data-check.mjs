// Checks export and import end to end, with made-up data:
//   1. a backup exported from the app imports on a fresh phone with nothing lost,
//   2. importing it again adds no duplicates,
//   3. a MacroFactor .xlsx imports, and importing it twice adds no duplicates.
//   npm run build && npx vite preview --port 4173
//   node scripts/data-check.mjs [http://localhost:4173]
import { chromium } from 'playwright-core'
import { strToU8, zipSync } from 'fflate'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const url = process.argv[2] ?? 'http://localhost:4173'
const dir = mkdtempSync(join(tmpdir(), 'macro-data-'))
const pad = n => String(n).padStart(2, '0')
const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const n = (kcal, protein, fat, carbs) => ({ kcal, protein, fat, carbs, sugar: null, fiber: null })

// A small made-up backup with one of everything.
const foods = [
  { id: 'custom:toast', name: 'Toast', brand: 'Test Bakery', per100: n(260, 9, 3, 48), unit: 'g', portions: [{ label: 'slice', grams: 40 }], source: 'custom' },
  { id: 'recipe:abc', name: 'Test stew', brand: 'Recipe', per100: n(90, 7, 3, 8), unit: 'g', portions: [{ label: 'serving', grams: 400 }, { label: 'whole recipe', grams: 1600 }], source: 'recipe', servings: 4,
    ingredients: [{ foodId: 'custom:toast', name: 'Toast', brand: '', amount: 1, portion: 'slice', grams: 40, n: n(104, 3.6, 1.2, 19.2) }] },
]
const entries = [], weights = []
for (let i = 20; i >= 1; i--) {
  weights.push({ date: ago(i), kg: 80 - i * 0.05 })
  entries.push({ date: ago(i), at: Date.now() - i * 864e5, hour: 13, foodId: 'custom:toast', name: 'Toast', brand: 'Test Bakery', amount: 2, portion: 'slice', grams: 80, n: n(208, 7.2, 2.4, 38.4) })
  entries.push({ date: ago(i), at: Date.now() - i * 864e5 + 1, hour: 19, foodId: 'quick', name: 'Dinner out', brand: '', amount: 1, portion: 'serving', grams: 0, quick: true, n: n(1500, 60, null, 150) })
}
const settings = [{ id: 'main', done: true, units: 'kg', goal: 'lose', rate: 0.5, mode: 'auto', fixedKcal: 2000, burn: 2500, since: ago(20), checked: ago(3), protein: 140, goalKg: 75, goalDate: ago(-100), goalStartKg: 80, diet: 'lowcarb', startHour: 11, endHour: 21, look: 'dark' }]
const checkins = [{ date: ago(3), ready: true, logged: 7, avgKcal: 1700, trendKg: 79.2, change: -0.35, burnBefore: 2480, burn: 2500, before: 1940, after: 1960, goal: 'lose', rate: 0.5, mode: 'auto' }]
const backup = join(dir, 'made-up-backup.json')
writeFileSync(backup, JSON.stringify({ app: 'macro-tracker', version: 2, saved: new Date().toISOString(), foods, entries, weights, settings, checkins }))

// A made-up MacroFactor export: just the sheets the app reads, with text cells.
const cell = (v, r, c) => typeof v === 'number' ? `<c r="${String.fromCharCode(65 + c)}${r}"><v>${v}</v></c>` : `<c r="${String.fromCharCode(65 + c)}${r}" t="inlineStr"><is><t>${v}</t></is></c>`
const sheet = rows => `<worksheet><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r + 1, c)).join('')}</row>`).join('')}</sheetData></worksheet>`
const sheets = {
  'Calories & Macros': [['Date', 'Calories (kcal)', 'Fat (g)', 'Carbs (g)', 'Protein (g)'], ...Array.from({ length: 14 }, (_, i) => [ago(30 + i), 2000 + i, 60, 200, 150])],
  'Scale Weight': [['Date', 'Weight (kg)'], ...Array.from({ length: 14 }, (_, i) => [ago(30 + i), 82 + i * 0.05])],
  Recipes: [['Recipe Name', 'Total Weight (g)', 'Calories (kcal)', 'Protein (g)', 'Fat (g)', 'Carbs (g)'], ['Test chilli', 1200, 1800, 120, 60, 150]],
  Expenditure: [['Date', 'Expenditure'], [ago(30), 2600]],
  'Weight Goals': [['Goal', 'Status', 'Goal Rate per Week (%)'], ['Weight Loss', 'In Progress', 0.5]],
}
const names = Object.keys(sheets)
const xlsx = join(dir, 'made-up-macrofactor.xlsx')
writeFileSync(xlsx, zipSync({
  'xl/workbook.xml': strToU8(`<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((s, i) => `<sheet name="${s.replace('&', '&amp;')}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
  'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${names.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
  ...Object.fromEntries(names.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(sheet(sheets[s]))])),
}))

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) })
const fresh = async () => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }); const p = await ctx.newPage(); await p.goto(url); return p }
const dump = p => p.evaluate(() => new Promise(res => {
  const r = indexedDB.open('macro-tracker')
  r.onsuccess = () => {
    const db = r.result, names = ['entries', 'weights', 'foods', 'checkins', 'settings'], t = db.transaction(names), out = {}
    let left = names.length
    for (const s of names) t.objectStore(s).getAll().onsuccess = e => { out[s] = e.target.result; if (!--left) res(out) }
  }
}))
const top = p => p.locator('.screen').last()
const importFile = async (p, file, inSettings) => {
  if (inSettings) { await p.getByRole('button', { name: 'Settings' }).first().click(); await top(p).locator('input[type=file]').setInputFiles(file) }
  else await p.locator('input[type=file]').setInputFiles(file)
  await top(p).getByRole('button', { name: 'Import', exact: true }).click()
  await p.getByText('Import finished').waitFor()
  if (inSettings) await top(p).getByRole('button', { name: 'Close' }).click()
  await p.waitForTimeout(300)
}
const plain = list => list.map(({ id: _, ...e }) => JSON.stringify(e)).sort()

// 1. Import the made-up backup, then export it from the app.
const a = await fresh()
await importFile(a, backup, false)
const before = await dump(a)
assert.equal(before.entries.length, 40); assert.equal(before.weights.length, 20); assert.equal(before.foods.length, 2); assert.equal(before.checkins.length, 1)
await a.getByRole('button', { name: 'Settings' }).first().click()
const [download] = await Promise.all([a.waitForEvent('download'), top(a).getByRole('button', { name: 'Export all data' }).click()])
const exported = join(dir, 'exported.json')
await download.saveAs(exported)
console.log('Exported', download.suggestedFilename())

// 2. A fresh phone gets exactly the same data back, and a second import adds nothing.
const b = await fresh()
await importFile(b, exported, false)
const after = await dump(b)
assert.deepEqual(plain(after.entries), plain(before.entries))
assert.deepEqual(after.weights, before.weights)
assert.deepEqual(after.foods, before.foods)
assert.deepEqual(after.checkins, before.checkins)
for (const k of ['goalKg', 'goalDate', 'diet', 'startHour', 'endHour', 'protein', 'burn', 'units']) assert.deepEqual(after.settings[0][k], before.settings[0][k], k)
console.log('Backup round trip: everything matches')
await importFile(b, exported, true)
const twice = await dump(b)
assert.equal(twice.entries.length, 40); assert.equal(twice.weights.length, 20); assert.equal(twice.foods.length, 2); assert.equal(twice.checkins.length, 1)
console.log('Importing the backup again: no duplicates')

// 3. MacroFactor export on a fresh phone, then again.
const c = await fresh()
await importFile(c, xlsx, false)
const mf = await dump(c)
assert.equal(mf.entries.length, 14); assert.ok(mf.entries.every(e => e.imported)); assert.equal(mf.weights.length, 14)
assert.equal(mf.foods.length, 1); assert.equal(mf.foods[0].name, 'Test chilli')
assert.equal(mf.settings[0].burn, 2600); assert.equal(mf.settings[0].goal, 'lose')
await importFile(c, xlsx, true)
const mf2 = await dump(c)
assert.equal(mf2.entries.length, 14); assert.equal(mf2.weights.length, 14); assert.equal(mf2.foods.length, 1)
console.log('MacroFactor import: 14 days, 14 weigh-ins, 1 recipe, goal and burn; importing again adds no duplicates')

await browser.close()
