import { strFromU8, unzipSync } from 'fflate'

export type Cell = string | number | null
export type Sheets = Map<string, Record<string, Cell>[]>
type Parse = (xml: string) => Document

const kids = (el: Element | Document, tag: string) => [...el.getElementsByTagName(tag)]
const column = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

/** Reads the named sheets of an .xlsx file. The first row of each sheet gives the keys. */
export function readXlsx(bytes: Uint8Array, want: string[], parse: Parse = x => new DOMParser().parseFromString(x, 'application/xml')): Sheets {
  const zip = unzipSync(bytes)
  const xml = (path: string) => (zip[path] ? parse(strFromU8(zip[path])) : null)
  const book = xml('xl/workbook.xml'), rels = xml('xl/_rels/workbook.xml.rels')
  if (!book || !rels) throw new Error('not a spreadsheet')
  const strings = kids(xml('xl/sharedStrings.xml') ?? parse('<sst/>'), 'si').map(si => kids(si, 't').map(t => t.textContent ?? '').join(''))
  const target = new Map(kids(rels, 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']))
  const out: Sheets = new Map()
  for (const s of kids(book, 'sheet')) {
    const name = s.getAttribute('name') ?? ''
    if (!want.includes(name)) continue
    const path = (target.get(s.getAttribute('r:id')) ?? '').replace(/^\//, '')
    const doc = xml(path.startsWith('xl/') ? path : 'xl/' + path)
    if (!doc) continue
    const rows = kids(doc, 'row').map(row => {
      const cells: Cell[] = []
      kids(row, 'c').forEach((c, i) => {
        const ref = c.getAttribute('r'), type = c.getAttribute('t')
        const raw = type === 'inlineStr' ? kids(c, 't').map(t => t.textContent ?? '').join('') : kids(c, 'v')[0]?.textContent ?? ''
        cells[ref ? column(ref) : i] = raw === '' ? null : type === 's' ? strings[Number(raw)] ?? null : type === 'inlineStr' || type === 'str' || type === 'd' ? raw : Number(raw)
      })
      return cells
    })
    const head = (rows.shift() ?? []).map(h => String(h ?? '').trim())
    out.set(name, rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? null]))))
  }
  return out
}

/** Excel day numbers, dd/mm/yyyy and yyyy-mm-dd all become yyyy-mm-dd. */
export function asDay(v: Cell | undefined): string | null {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((Math.floor(v) - 25569) * 86400000)).toISOString().slice(0, 10) : null
  const s = String(v ?? ''), uk = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  const day = uk ? `${uk[3]}-${uk[2].padStart(2, '0')}-${uk[1].padStart(2, '0')}` : s.slice(0, 10)
  return /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(day) ? day : null
}
