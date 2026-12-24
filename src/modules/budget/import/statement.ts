import { spreadsheets } from './spreadsheets'

export type Cell = string | number | boolean | Date | null

/** Read a CSV / XLSX / XLS file into rows of cells (first sheet). */
export async function readTable(file: File): Promise<Cell[][]> {
  const [XLSX, buf] = await Promise.all([spreadsheets(), file.arrayBuffer()])
  const wb = XLSX.read(buf, { type: 'array', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null })
  return rows.filter((r) => r.some((c) => c !== null && String(c).trim() !== ''))
}

export interface Mapping {
  headerRow: number
  date: number
  description: number
  /** Single signed amount column, or -1 when the file uses separate debit/credit columns. */
  amount: number
  debit: number
  credit: number
  /** In a single amount column, spending shows as a negative number (most banks). */
  negativeIsSpending: boolean
}

const has = (h: string, ...words: string[]) => words.some((w) => h.includes(w))

export function guessMapping(rows: Cell[][]): Mapping {
  // Header row: first row (in the first 10) that mentions a date and an amount-ish column.
  let headerRow = 0
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const hs = rows[i].map((c) => String(c ?? '').toLowerCase())
    if (hs.some((h) => has(h, 'date')) && hs.some((h) => has(h, 'amount', 'debit', 'credit', 'withdraw'))) {
      headerRow = i
      break
    }
  }
  const hs = (rows[headerRow] ?? []).map((c) => String(c ?? '').toLowerCase().trim())
  const find = (pred: (h: string) => boolean) => hs.findIndex(pred)
  const txnDate = find((h) => has(h, 'transaction date', 'trans. date', 'trans date'))
  const date = txnDate >= 0 ? txnDate : Math.max(0, find((h) => has(h, 'date')))
  const description = find((h) => has(h, 'description', 'payee', 'merchant', 'name', 'memo', 'details'))
  const amount = find((h) => has(h, 'amount'))
  const debit = find((h) => has(h, 'debit', 'withdraw', 'outflow'))
  const credit = find((h) => has(h, 'credit', 'deposit', 'inflow'))
  const split = amount < 0 && (debit >= 0 || credit >= 0)
  const amountCol = split ? -1 : amount >= 0 ? amount : 2
  // Bank downloads show spending as negative; most card downloads show purchases as positive and
  // payments/refunds as negative. Whichever sign most rows have is the spending.
  let pos = 0
  let neg = 0
  if (amountCol >= 0) {
    for (const r of rows.slice(headerRow + 1)) {
      const a = parseAmount(r[amountCol] ?? null)
      if (a !== null && a > 0) pos++
      else if (a !== null && a < 0) neg++
    }
  }
  return {
    headerRow,
    date,
    description: description >= 0 ? description : 1,
    amount: amountCol,
    debit,
    credit,
    negativeIsSpending: !(pos > neg),
  }
}

export function parseAmount(v: Cell): number | null {
  if (v === null || v === '') return null
  if (typeof v === 'number') return v
  let s = String(v).trim()
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-') || s.endsWith('-')
  s = s.replace(/[^0-9.]/g, '')
  if (!s) return null
  const n = Number(s)
  if (Number.isNaN(n)) return null
  return neg ? -n : n
}

const pad = (n: number) => String(n).padStart(2, '0')

export function parseDate(v: Cell): string | null {
  if (v === null || v === '') return null
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null
    // SheetJS dates are UTC midnight; nudge to avoid timezone day shifts.
    const d = new Date(v.getTime() + 12 * 3600 * 1000)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  if (typeof v === 'number') {
    // Excel serial date
    const d = new Date(Math.round((v - 25569) * 86400 * 1000))
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]
    return `${y}-${pad(+m[1])}-${pad(+m[2])}`
  }
  return null
}

export interface ParsedRow {
  date: string
  description: string
  /** Positive = money out, negative = money in. */
  outflow: number
}

export function applyMapping(rows: Cell[][], map: Mapping): { rows: ParsedRow[]; skipped: number } {
  const out: ParsedRow[] = []
  let skipped = 0
  for (const r of rows.slice(map.headerRow + 1)) {
    const date = parseDate(r[map.date] ?? null)
    let outflow: number | null = null
    if (map.amount >= 0) {
      const a = parseAmount(r[map.amount] ?? null)
      if (a !== null) outflow = map.negativeIsSpending ? -a : a
    } else {
      const d = map.debit >= 0 ? parseAmount(r[map.debit] ?? null) : null
      const c = map.credit >= 0 ? parseAmount(r[map.credit] ?? null) : null
      if (d !== null || c !== null) outflow = Math.abs(d ?? 0) - Math.abs(c ?? 0)
    }
    if (!date || outflow === null || outflow === 0) {
      skipped++
      continue
    }
    out.push({ date, description: String(r[map.description] ?? '').trim(), outflow: Math.round(outflow * 100) / 100 })
  }
  return { rows: out, skipped }
}
