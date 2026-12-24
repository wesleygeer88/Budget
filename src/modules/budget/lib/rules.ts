import type { Rule, Txn, TxnKind } from './model'
import { wholePurchases } from './split'

/**
 * Reduce a bank description to a stable merchant key:
 * "SQ *VISAGGIOS #1234 HARRISBURG PA 01/09" -> "visaggios harrisburg"
 */
export function merchantKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/^(sq|tst|pos|ach|dbt|purchase|debit card purchase|recurring)\s*\*?\s*/g, '')
    .replace(/[#*]/g, ' ')
    .replace(/\b\d[\d/.-]*\b/g, ' ')
    .replace(/[^a-z& ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .slice(0, 2)
    .join(' ')
}

/** Best matching rule for a description: the longest pattern found in it. */
export function matchRule(rules: Rule[], description: string, kind?: TxnKind): Rule | undefined {
  const d = description.toLowerCase()
  let best: Rule | undefined
  for (const r of rules) {
    if (kind && r.kind !== kind) continue
    if (r.pattern && d.includes(r.pattern) && (!best || r.pattern.length > best.pattern.length)) best = r
  }
  return best
}

/** Remember that this description belongs to this category. Returns a new rules array. */
export function learnRule(rules: Rule[], description: string, categoryId: string, kind: TxnKind): Rule[] {
  const pattern = merchantKey(description)
  if (!pattern) return rules
  const rest = rules.filter((r) => !(r.pattern === pattern && r.kind === kind))
  return [...rest, { pattern, categoryId, kind }]
}

/** Same day, same amount, same merchant = probably the same transaction. */
export function duplicateKey(t: Pick<Txn, 'date' | 'amount' | 'description'>): string {
  return `${t.date}|${t.amount.toFixed(2)}|${merchantKey(t.description)}`
}

export function findDuplicates<T extends Pick<Txn, 'date' | 'amount' | 'description'>>(
  existing: Txn[],
  incoming: T[],
): Set<T> {
  const keys = new Set([...existing, ...wholePurchases(existing)].map(duplicateKey))
  const dupes = new Set<T>()
  for (const t of incoming) {
    const k = duplicateKey(t)
    if (keys.has(k)) dupes.add(t)
    else keys.add(k)
  }
  return dupes
}

/**
 * Build rules from already-categorized transactions (e.g. an old budget sheet):
 * for each merchant seen at least twice, use the category it was most often given.
 * Existing rules win.
 */
export function learnFromHistory(rules: Rule[], txns: Txn[]): Rule[] {
  const counts = new Map<string, Map<string, number>>()
  for (const t of txns) {
    if (!t.categoryId) continue
    const k = `${t.kind}|${merchantKey(t.description)}`
    if (k.endsWith('|')) continue
    const m = counts.get(k) ?? new Map<string, number>()
    m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1)
    counts.set(k, m)
  }
  const have = new Set(rules.map((r) => `${r.kind}|${r.pattern}`))
  const out = [...rules]
  for (const [k, m] of counts) {
    if (have.has(k)) continue
    const [best, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0]
    if (n < 2) continue
    const [kind, pattern] = k.split('|') as [TxnKind, string]
    out.push({ pattern, categoryId: best, kind })
  }
  return out
}
