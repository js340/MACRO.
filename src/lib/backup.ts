import { db } from './db'
import { KEYS, NAMES, total } from './nutrition'

const cell = (v: unknown) => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(Math.round(v * 100) / 100)
  const s = String(v)
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s // stop Excel running a food name as a formula
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
const csv = (rows: unknown[][]) => '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')

export async function foodCsv() {
  const rows = (await db.entries.toArray()).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
  return csv([['Date', 'Food', 'Brand', 'Amount', 'Portion', ...KEYS.map(k => (k === 'kcal' ? 'Calories' : NAMES[k] + ' (g)'))],
    ...rows.map(e => [e.date, e.name, e.brand, e.amount, e.portion, ...KEYS.map(k => e.n[k])])])
}
export async function dailyCsv() {
  const [entries, weights] = await Promise.all([db.entries.toArray(), db.weights.toArray()])
  const kg = new Map(weights.map(w => [w.date, w.kg]))
  const days = [...new Set([...entries.map(e => e.date), ...kg.keys()])].sort()
  return csv([['Date', 'Weight (kg)', ...KEYS.map(k => (k === 'kcal' ? 'Calories' : NAMES[k] + ' (g)'))],
    ...days.map(d => { const list = entries.filter(e => e.date === d); const t = total(list.map(e => e.n)).sum; return [d, kg.get(d), ...KEYS.map(k => (list.length ? t[k] : null))] })])
}
export async function backupJson() {
  const [foods, entries, weights, settings, checkins] = await Promise.all([db.foods.toArray(), db.entries.toArray(), db.weights.toArray(), db.settings.toArray(), db.checkins.toArray()])
  return JSON.stringify({ app: 'macro-tracker', version: 2, saved: new Date().toISOString(), foods, entries, weights, settings, checkins })
}

export interface Backup { foods: any[]; entries: any[]; weights: any[]; settings: any[]; checkins?: any[]; saved: string }
export function parseBackup(raw: string): Backup {
  const d = JSON.parse(raw)
  const day = /^\d{4}-\d{2}-\d{2}$/
  if (d?.app !== 'macro-tracker' || ![d.foods, d.entries, d.weights, d.settings].every(Array.isArray)) throw new Error('not a backup')
  if (!d.entries.every((e: any) => day.test(e.date) && typeof e.n?.kcal === 'number') || !d.weights.every((w: any) => day.test(w.date) && typeof w.kg === 'number') || !d.foods.every((f: any) => typeof f.id === 'string' && f.per100)) throw new Error('damaged')
  // Backups from before weekly check-ins were kept don't have them.
  return { ...d, checkins: Array.isArray(d.checkins) ? d.checkins.filter((c: any) => day.test(c?.date)) : [] }
}
/** The share sheet is the reliable way to save a file from an iPhone home screen app. */
export async function saveFile(name: string, text: string, type: string) {
  const file = new File([text], name, { type })
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as DOMException).name === 'AbortError') return }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
