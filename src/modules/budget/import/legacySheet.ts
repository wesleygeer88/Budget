import type { WorkSheet } from 'xlsx'
import type { Category, CategoryKind, Txn } from '../lib/model'
import { parseAmount, parseDate, type Cell } from './statement'
import { newId } from '../lib/id'
import { spreadsheets } from './spreadsheets'

/**
 * Reads the family's old Google Sheets budget (2023–2026 layout):
 * - a "Defined" tab with the category lists
 * - one tab per month with spending in columns O–S and income in U–X
 * - optionally a "%avings" tab with goals and bank allocations
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const COL = { cat: 14, desc: 15, date: 16, amt: 17, incCat: 20, incDesc: 21, incDate: 22, incAmt: 23 }

const str = (c: Cell | undefined) => (c === null || c === undefined ? '' : String(c).trim())
const pad = (n: number) => String(n).padStart(2, '0')

export interface LegacyImport {
  year: number
  months: string[]
  categories: Category[]
  txns: Txn[]
  warnings: string[]
}

/**
 * @param overwrite when true, the sheet's amounts, shares and goals replace the existing setup,
 *   and existing categories the sheet never mentions are archived.
 */
export async function readLegacyWorkbook(buf: ArrayBuffer, year: number, existing: Category[], overwrite = false): Promise<LegacyImport> {
  const XLSX = await spreadsheets()
  const grid = (ws: WorkSheet) => XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: true })
  const wb = XLSX.read(buf, { type: 'array', cellDates: true })
  const warnings: string[] = []
  const categories: Category[] = existing.map((c) => ({ ...c }))
  const byName = (name: string) => categories.find((c) => c.name.toLowerCase() === name.toLowerCase())
  const seen = new Set<string>()
  const ensure = (name: string, kind: CategoryKind): Category => {
    let c = byName(name)
    if (!c) {
      c = { id: newId(), name, kind }
      categories.push(c)
    }
    if (overwrite && !seen.has(c.id)) {
      // Take the sheet's word for this category: reset what the sheet is about to set.
      c.kind = kind
      c.archived = false
      delete c.amount
      delete c.percentOfIncome
      delete c.sharePct
      delete c.cap
      delete c.target
      delete c.startMonth
      delete c.endMonth
      delete c.isDefault
      delete c.past
    }
    seen.add(c.id)
    return c
  }

  // ---- setup tab ----
  const defined = wb.Sheets['Defined']
  if (defined) {
    const g = grid(defined)
    for (let r = 1; r < Math.min(g.length, 40); r++) {
      const row = g[r] ?? []
      const fixedName = str(row[0])
      if (fixedName) {
        const c = ensure(fixedName, 'fixed')
        const amt = parseAmount(row[1] ?? null)
        if (amt !== null && c.amount === undefined) c.amount = amt
      }
      const semiName = str(row[3])
      if (semiName) {
        const c = ensure(semiName, 'semi')
        const amt = parseAmount(row[4] ?? null)
        if (/tith/i.test(semiName) && c.percentOfIncome === undefined && c.amount === undefined) c.percentOfIncome = 10
        else if (amt !== null && c.amount === undefined) c.amount = amt
      }
      if (str(row[6])) ensure(str(row[6]), 'bank')
      if (str(row[8])) ensure(str(row[8]), 'goal')
      if (str(row[10])) ensure(str(row[10]), 'income')
    }
  } else {
    warnings.push('No "Defined" tab found, so categories were created from the month tabs only.')
  }

  // ---- goals and bank allocations ----
  const sav = wb.Sheets['%avings']
  if (sav) {
    const g = grid(sav)
    const allocations: { c: Category; perMonth: number }[] = []
    for (let r = 2; r < Math.min(g.length, 40); r++) {
      const row = g[r] ?? []
      const goalName = str(row[0])
      const target = parseAmount(row[1] ?? null)
      if (goalName && target) {
        const c = ensure(goalName, 'goal')
        const start = parseDate(row[3] ?? null)
        const end = parseDate(row[4] ?? null)
        c.target ??= target
        c.openingBalance ??= parseAmount(row[2] ?? null) ?? 0
        if (start) c.startMonth ??= start.slice(0, 7)
        // The sheet's finish date is the first day after the goal period.
        if (end) {
          const [y, m] = end.split('-').map(Number)
          const prev = m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`
          c.endMonth ??= prev
        }
      }
      const bankName = str(row[10])
      if (bankName && bankName.toLowerCase() !== 'total') {
        const c = ensure(bankName, 'bank')
        const full = parseAmount(row[11] ?? null)
        if (full && c.cap === undefined) c.cap = full
        const perMonth = parseAmount(row[12] ?? null)
        if (perMonth) allocations.push({ c, perMonth })
      }
    }
    // Turn $/month allocations into % shares of the leftover.
    const total = allocations.reduce((s, a) => s + a.perMonth, 0)
    if (total > 0 && (overwrite || !categories.some((c) => c.kind === 'bank' && c.sharePct))) {
      for (const a of allocations) a.c.sharePct = Math.round((a.perMonth / total) * 1000) / 10
    }
  }
  const general = categories.find((c) => c.kind === 'bank' && /general/i.test(c.name))
  if (general && !categories.some((c) => c.isDefault)) general.isDefault = true

  // ---- month tabs ----
  const txns: Txn[] = []
  const months: string[] = []
  const batchId = newId()
  for (const sheetName of wb.SheetNames) {
    const mi = MONTHS.indexOf(sheetName.trim().slice(0, 3).toLowerCase())
    if (mi < 0) continue
    const fallbackDate = `${year}-${pad(mi + 1)}-01`
    const inMonth = (d: string | null) => (d && d.startsWith(`${year}-${pad(mi + 1)}`) ? d : fallbackDate)
    const g = grid(wb.Sheets[sheetName])
    let count = 0
    for (let r = 3; r < g.length; r++) {
      const row = g[r] ?? []
      const amt = parseAmount(row[COL.amt] ?? null)
      const catName = str(row[COL.cat])
      if (amt !== null && amt !== 0 && (catName || str(row[COL.desc]))) {
        const cat = catName ? ensure(catName, 'bank') : undefined
        txns.push({
          id: newId(),
          date: inMonth(parseDate(row[COL.date] ?? null)),
          amount: Math.round(amt * 100) / 100,
          description: str(row[COL.desc]) || catName,
          kind: 'expense',
          categoryId: cat?.id,
          source: 'legacy',
          batchId,
        })
        count++
      }
      const inc = parseAmount(row[COL.incAmt] ?? null)
      const incName = str(row[COL.incCat])
      if (inc !== null && inc !== 0) {
        const cat = incName ? ensure(incName, 'income') : undefined
        txns.push({
          id: newId(),
          date: inMonth(parseDate(row[COL.incDate] ?? null)),
          amount: Math.round(inc * 100) / 100,
          description: str(row[COL.incDesc]) || incName || 'Income',
          kind: 'income',
          categoryId: cat?.id,
          source: 'legacy',
          batchId,
        })
        count++
      }
    }
    if (count) months.push(sheetName)
  }
  if (overwrite) {
    for (const c of categories) if (!seen.has(c.id)) c.archived = true
  }
  if (!months.length) warnings.push('No month tabs with transactions were found.')
  return { year, months, categories, txns, warnings }
}
