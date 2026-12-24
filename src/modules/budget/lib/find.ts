import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { findAmong, fits, tellingWords, type Findable, type Findings, type Ranked } from '../../../core/find'
import { api } from '../../../core/server'
import { money, shortDate } from './format'
import type { CategoryKind, Txn } from './model'

interface Answer {
  /** What it's the answer to. */
  q: string
  categories: { id: string; name: string; kind: CategoryKind; archived: boolean }[]
  txns: Txn[]
  /** How many transactions fit in all; `txns` has the newest few. */
  count: number
}

const KIND: Record<CategoryKind, string> = { fixed: 'Fixed bill', semi: 'Everyday spending', bank: 'Savings bank', goal: 'Savings goal', income: 'Income' }

/** What Search finds in Budget. The budget itself isn't loaded in the other sections, so the server looks. */
export function useFindBudget(query: string): Findings {
  const navigate = useNavigate()
  const [answer, setAnswer] = useState<Answer | null>(null)
  // One letter fits nearly everything.
  const q = query.length > 1 ? tellingWords(query).join(' ') : ''
  useEffect(() => {
    let old = false
    const timer = setTimeout(
      () =>
        api<Omit<Answer, 'q'>>('GET', `/budget/find?q=${encodeURIComponent(q)}`).then(
          (a) => !old && setAnswer({ ...a, q }),
          () => !old && setAnswer((a) => ({ categories: a?.categories ?? [], txns: [], count: 0, q })),
        ),
      q ? 200 : 0,
    )
    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [q])

  const { categories, txns, count } = answer ?? { categories: [], txns: [], count: 0 }
  const places: Findable[] = categories
    .filter((c) => !c.archived)
    .map((c) => ({
      key: c.id,
      icon: '💵',
      label: c.name,
      detail: KIND[c.kind],
      text: KIND[c.kind],
      to: c.kind === 'bank' || c.kind === 'goal' ? `/budget/banks/${c.id}` : c.kind === 'income' ? `/budget/transactions?category=${c.id}` : `/budget/month?c=${c.id}`,
    }))
  const fit = fits(query)
  const spent: Ranked[] =
    answer?.q === q && q
      ? txns.map((t) => ({
          key: t.id,
          icon: t.kind === 'income' ? '💰' : '🧾',
          label: t.description || 'No description',
          detail: [money(t.amount), shortDate(t.date, true), categories.find((c) => c.id === t.categoryId)?.name].filter(Boolean).join(' · '),
          to: `/budget/month?m=${t.date.slice(0, 7)}&t=${t.id}`,
          // There can be many of them, so they come after what goes by that name.
          rank: 3 + (fit({ label: t.description }) ?? 4),
        }))
      : []
  return {
    found: [...findAmong(places, query), ...spent],
    more: spent.length && count > spent.length ? { label: `All ${count} transactions`, to: `/budget/transactions?q=${encodeURIComponent(q)}` } : undefined,
    add: [{ label: 'Add transaction', words: 'new expense purchase spent income bought paid', run: () => navigate('/budget/month?add=1') }],
    busy: !!q && answer?.q !== q,
  }
}
