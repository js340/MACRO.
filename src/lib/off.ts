import { num, type Food, type Nutrients, type Portion } from './nutrition'
import { brandQuery } from './query'

/** UPC-E is a shortened UPC-A; databases store the full number. */
export function expandUpcE(code: string): string {
  if (!/^[01]\d{7}$/.test(code)) return code
  const [n, a, b, c, d, e, f, check] = code
  const body = '012'.includes(f) ? a + b + f + '0000' + c + d + e
    : f === '3' ? a + b + c + '00000' + d + e
    : f === '4' ? a + b + c + d + '00000' + e
    : a + b + c + d + e + '0000' + f
  return n + body + check
}
export function normalise(code: string, format?: string): string {
  const full = format === 'upc_e' ? expandUpcE(code) : code
  return full.length === 12 ? '0' + full : full
}

function read(n: Record<string, unknown>, suffix: string): Nutrients | null {
  const kj = num(n['energy-kj_' + suffix]) ?? num(n['energy_' + suffix])
  const kcal = num(n['energy-kcal_' + suffix]) ?? (kj === null ? null : kj / 4.184)
  if (kcal === null) return null
  const g = (k: string) => { const v = num(n[k + '_' + suffix]); return v === null || v < 0 ? null : v }
  return { kcal, protein: g('proteins'), fat: g('fat'), carbs: g('carbohydrates'), sugar: g('sugars'), fiber: g('fiber') }
}

const text = (v: unknown): string =>
  typeof v === 'string' ? v : Array.isArray(v) ? v.filter(x => typeof x === 'string').join(', ')
  : v && typeof v === 'object' ? text((v as any).en ?? Object.values(v as object)[0]) : ''

const ML = /\d\s*(ml|cl|l)\b/i
/** Drinks are measured in ml. A serving like "30 g with 125 ml milk" is still food. */
const liquid = (p: any) => p.nutrition_data_per === '100ml' || (p.product_quantity_unit ? p.product_quantity_unit === 'ml'
  : ML.test(text(p.quantity)) || (ML.test(text(p.serving_size)) && !/\d\s*g\b/i.test(text(p.serving_size))))

/** Open Food Facts product -> Food. Returns null when there are no calories to log. */
export function toFood(p: any, code: string): Food | null {
  const n = p?.nutriments ?? {}
  const unit = liquid(p) ? 'ml' : 'g'
  const base = { id: 'off:' + code, barcode: code, name: text(p.product_name) || text(p.product_name_en) || 'Unnamed product', brand: text(p.brands).split(',')[0].trim(), source: 'off' as const, unit: unit as 'g' | 'ml' }
  const per100 = read(n, '100g')
  if (!per100) {
    const per = read(n, 'serving')
    return per && { ...base, per100: per, servingOnly: true, portions: [{ label: text(p.serving_size) || 'serving', grams: 100 }] }
  }
  const ok = (g: number | null): g is number => g !== null && g > 0 && g <= 5000
  const portions: Portion[] = []
  const serving = num(p.serving_quantity), pack = num(p.product_quantity)
  if (ok(serving)) portions.push({ label: /[a-z]{3,}/i.test(text(p.serving_size)) ? text(p.serving_size).slice(0, 40) : 'serving', grams: serving })
  if (ok(pack) && pack !== serving) portions.push({ label: 'whole pack', grams: pack })
  return { ...base, per100, portions }
}

async function getJson(url: string): Promise<{ status: number; data: any }> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 12000)
  try {
    const res = await fetch(url, { signal: stop.signal })
    if (res.status === 404) return { status: 404, data: null }
    if (!res.ok) throw new Error(String(res.status))
    return { status: 200, data: await res.json() }
  } finally { clearTimeout(timer) }
}

const FIELDS = 'code,product_name,product_name_en,brands,quantity,serving_size,serving_quantity,product_quantity,product_quantity_unit,nutrition_data_per,nutriments'

export type Lookup = { kind: 'found'; food: Food } | { kind: 'missing'; name?: string; brand?: string } | { kind: 'error' }
export async function lookup(code: string): Promise<Lookup> {
  try {
    const { status, data } = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`)
    if (status === 404 || !data?.product || data.status === 0) return { kind: 'missing' }
    const food = toFood(data.product, code)
    return food ? { kind: 'found', food } : { kind: 'missing', name: text(data.product.product_name), brand: text(data.product.brands) }
  } catch { return { kind: 'error' } }
}

export interface Hit { code: string; name: string; brand: string; kcal: number; per: string }
const toHits = (list: any[]): Hit[] => {
  const seen = new Set<string>()
  return list.flatMap(p => {
    const n = p.nutriments ?? {}, per100 = read(n, '100g'), serving = per100 ? null : read(n, 'serving')
    const kcal = (per100 ?? serving)?.kcal
    const code = String(p.code ?? ''), name = text(p.product_name)
    // Without calories there's nothing to log, so leave it out.
    if (kcal === undefined || !name || !/^\d{6,14}$/.test(code) || seen.has(code)) return []
    seen.add(code)
    return [{ code, name, brand: text(p.brands).split(',')[0].replace(/^[a-z]{2}:/, '').trim(), kcal, per: per100 ? (liquid(p) ? '100 ml' : '100 g') : 'serving' }]
  })
}

/** Branded food by name. UK products first, topped up from anywhere, then the older search if the new one is down. */
export async function searchBrands(query: string): Promise<Hit[]> {
  const q = brandQuery(query)
  if (!q) return []
  const f = 'code,product_name,brands,quantity,serving_size,nutrition_data_per,product_quantity_unit,nutriments'
  const find = async (extra: string): Promise<any[]> => (await getJson(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q + extra)}&langs=en&page_size=30&fields=${f}`)).data?.hits ?? []
  try {
    const uk = toHits(await find(' countries:"en:united-kingdom"').catch(() => []))
    if (uk.length >= 10) return uk
    const all = await find('').catch(() => [])
    const seen = new Set(uk.map(h => h.code))
    const hits = [...uk, ...toHits(all).filter(h => !seen.has(h.code))]
    if (hits.length) return hits
  } catch { /* fall through */ }
  const words = query.replace(/[^\p{L}\p{N}\s%&'-]/gu, ' ').trim()
  return toHits((await getJson(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(words)}&search_simple=1&action=process&json=1&page_size=30&fields=${f}`)).data?.products ?? [])
}
